import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { SHARE_ELEMENTS, deriveShareMarket, shareValue } from '../shares.js';
import { deriveEconomy } from '../economy.js';
import { previewExchange } from '../rules.js';
import { getParticipantStatuses } from '../shared-status.js';

const sides = ['player', 'rival'];
const opponent = side => side === 'player' ? 'rival' : 'player';
const opposingRole = role => role === 'invader' ? 'defender' : 'invader';
const RAKSHASA = 'card_175';
const TITHE_PIKE = 'card_281';
const assets = new URL('../assets/', import.meta.url);
const readJson = url => JSON.parse(readFileSync(url, 'utf8'));
const fixed = validateFixedDecks(readJson(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file))
  .flatMap(file => validateExpansionCards(readJson(new URL(file, assets))));
const catalog = createPlayableCatalog(fixed, { ordinary });

// Both sides receive four copies of each B5 addition, two unrestricted dual-affinity
// creatures and two share-grant sources. Each recipe adds different combat interactions.
const common = {
  [RAKSHASA]: 4, card_47: 4, card_247: 4, card_239: 4, card_161: 4,
  [TITHE_PIKE]: 4, card_263: 4, card_271: 2,
  card_394: 3, card_365: 3, card_345: 2, card_330: 2, card_426: 2,
};
const recipes = [
  { ...common, card_53: 2, card_209: 2, card_318: 2, card_447: 2 },
  { ...common, card_242: 2, card_115: 2, card_265: 2, card_383: 2 },
  { ...common, card_119: 2, card_139: 2, card_282: 2, card_354: 2 },
];
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((total, copies) => total + copies, 0), 50);
  for (const [id, quantity] of Object.entries(recipe)) assert(catalog.cardsById[id] && quantity > 0 && quantity <= 4, id);
}
const pairings = recipes.flatMap(player => recipes.map(rival => [player, rival]));

// Exercise tied holdings through legal Exchange visits while keeping strategy and match RNG intact.
function tieHoldingsAtExchange(state, rng) {
  const { shares, crystals } = state.participants.player;
  const target = Math.max(10, ...Object.values(shares));
  const market = deriveShareMarket(state);
  const choices = SHARE_ELEMENTS.flatMap(element => {
    const quantity = target - shares[element];
    if (quantity < 1 || quantity * market[element].price > crystals - 100) return [];
    const trade = { kind: 'buy', element, quantity };
    return previewExchange(state, 'player', state.exchangeVisit, trade).ok ? [trade] : [];
  });
  return choices[Math.floor(rng() * choices.length)] ?? null;
}

const counts = Object.fromEntries(sides.map(side => [side, {}]));
const used = Object.fromEntries(sides.map(side => [side, new Set()]));
function count(side, metric, amount = 1) {
  counts[side][metric] = (counts[side][metric] ?? 0) + amount;
}

const holdingsOf = state => Object.fromEntries(sides.map(side => [side, { ...state.participants[side].shares }]));
function auditShareEffect(event, fighter, target, holdings, market, activeParticipant, pendingChoices) {
  const { controller, sourceCardId, decisionId, defeated, effect, element, options } = event;
  assert.equal(controller, fighter.controller);
  assert.equal(target.controller, opponent(controller));
  assert.equal(defeated.cardId, target.cardId);
  assert.equal(defeated.instanceId, target.instanceId);
  assert.deepEqual(defeated.affinities, target.affinities);
  assert.equal(Boolean(decisionId), options.length > 1, 'Only a tied or dual-affinity effect may require a choice.');
  assert.equal(event.optionId, element);
  const selected = options.find(option => option.id === element);
  assert(selected, 'Committed selection is not among the event options.');
  assert(options.every(option => option.id === option.element), 'Choice option identity is not its stable element.');
  if (decisionId) {
    const pending = pendingChoices.get(decisionId);
    assert(pending, 'A choice committed without an observed pending decision.');
    assert.deepEqual(pending.options, options);
    assert.equal(pending.sourceCardId, sourceCardId);
    assert.equal(pending.sourceInstanceId, event.sourceInstanceId);
    assert.equal(pending.kind, effect);
    assert.equal(pending.controller, controller);
    assert.equal(pending.targetController, target.controller);
    assert.equal(pending.eventIndex, event.eventIndex);
    assert.equal(pending.battleId, event.battleId);
    assert.deepEqual(pending.defeated, defeated);
    pendingChoices.delete(decisionId);
  }
  if (decisionId) count(controller, `${effect} choice during ${activeParticipant} turn`);
  count(controller, `${effect} with ${options.length} option(s)`);
  if (effect === 'share-loss') {
    assert.equal(sourceCardId, RAKSHASA);
    assert.equal(event.sourceInstanceId, fighter.instanceId);
    assert.equal(event.targetController, target.controller);
    const stock = holdings[target.controller];
    const highest = Math.max(...Object.values(stock));
    assert(highest > 0);
    const expected = SHARE_ELEMENTS.filter(type => stock[type] === highest).sort();
    assert.deepEqual(options.map(option => option.element).sort(), expected);
    const amount = Math.floor(3 * highest / 10);
    assert(options.every(option => option.quantity === highest && option.amount === amount && option.price === market[option.element].price));
    assert.equal(event.amount, amount);
    stock[element] -= amount;
    count(controller, 'shares destroyed', amount);
    if (!amount) count(controller, 'zero-unit losses');
  } else {
    assert.equal(sourceCardId, TITHE_PIKE);
    assert.equal(fighter.equipment?.cardId, TITHE_PIKE);
    assert.equal(event.sourceInstanceId, fighter.equipment.instanceId);
    assert.deepEqual(options.map(option => option.element).sort(),
      target.affinities.filter(affinity => SHARE_ELEMENTS.includes(affinity)).sort());
    for (const option of options) {
      assert.equal(option.price, market[option.element].price);
      assert.equal(option.priceAfter, Math.max(1, Math.floor(option.price / 2)));
    }
    assert.equal(event.price, selected.price);
    assert.equal(event.priceAfter, selected.priceAfter);
    if (selected.price === 1) count(controller, 'price already at minimum');
    if (sides.every(side => holdings[side][element] > 0)) count(controller, 'price changes with holdings on both sides');
  }
}

function auditBattle(state, battle, start, pendingChoices) {
  const { spaceId, events, fighters } = battle;
  const { encounter } = state.combatResult;
  assert.equal(start.encounter, encounter);
  const { holdings, activeParticipant } = start;
  const marketState = { territories: start.territories, marketAdjustments: { ...start.adjustments } };
  const confirmed = new Map(), awarded = new Set(), selected = new Set(), decisionIds = new Set();
  const paidResponses = [], settledResponses = [];
  const shareEffects = new Set(events.filter(event => event.effect === 'share-loss' || event.effect === 'share-price'));
  const prepareIndex = events.findIndex(event => event.type === 'prepare');
  const original = events[0].equipmentCommitments ?? [];
  let suppressed = false;
  for (const { cardId, controller } of original) {
    if (cardId === TITHE_PIKE) used[controller].add(cardId);
  }
  for (const { cardId, controller } of Object.values(fighters)) {
    if (cardId === RAKSHASA) used[controller].add(cardId);
  }

  for (const [index, event] of events.entries()) {
    const { type, effect, role, target, amount, element, decisionId } = event;
    if (type === 'combat_suppression') {
      suppressed = true;
    } else if (type === 'death_checkpoint') {
      const { controller, instanceId } = fighters[role];
      assert(!confirmed.has(role));
      const death = state.destructionHistory.filter(entry => entry.instance.instanceId === instanceId);
      assert.equal(death.length, 1);
      assert.equal(death[0].controller, controller);
      assert.deepEqual(death[0].source, event.source);
      confirmed.set(role, event);
    } else if (type === 'timed_bounty') {
      assert.equal(events[index - 1], confirmed.get(target));
      assert.equal(confirmed.get(target).source.actor, fighters[role].controller);
      assert.equal(event.instanceId, fighters[target].instanceId);
      assert.equal(amount, 200);
      assert(!awarded.has(event.instanceId));
      awarded.add(event.instanceId);
      if (shareEffects.size) count(fighters[role].controller, 'Bounty awards in share-effect battles');
    } else if (type === 'strike' && event.paidImmunity) {
      paidResponses.push([role, event.attempt, event.paidImmunity.amount, fighters[target].controller]);
    } else if (type === 'combat_obligation' && event.obligation.kind === 'combat-immunity') {
      const { trigger, amount: frozenAmount, debtor } = event.obligation;
      settledResponses.push([trigger.role, trigger.attempt, frozenAmount, debtor]);
      assert(Object.isFrozen(event.obligation));
      if (shareEffects.size) count(debtor, 'frozen combat obligations in share-effect battles');
    } else if (effect === 'territory-level') {
      marketState.territories[spaceId].level = event.to;
    } else if (type === 'victory_effect' && effect === 'share-grant') {
      holdings[fighters[role].controller][element] += amount;
    } else if (shareEffects.has(event)) {
      assert.equal(type, 'victory_effect');
      assert.equal(event.eventIndex, index - prepareIndex - 1);
      const foe = opposingRole(role);
      const fighter = fighters[role];
      assert(confirmed.has(foe) && !confirmed.has(role), 'A share effect is missing its surviving victory checkpoint.');
      assert(!encounter.effectFree && !suppressed);
      assert(!selected.has(`${role}:${effect}`), 'Victory share effect was applied twice.');
      if (decisionId) {
        assert(!decisionIds.has(decisionId));
        decisionIds.add(decisionId);
      }
      if (effect === 'share-loss') {
        assert(!selected.has(`${role}:share-price`), 'Equipment victory ran before its creature victory.');
        assert.notEqual(event.statuses?.[role]?.id, 'paralysis');
      }
      const market = deriveShareMarket(marketState);
      auditShareEffect(event, fighter, fighters[foe], holdings, market, activeParticipant, pendingChoices);
      if (effect === 'share-price') {
        marketState.marketAdjustments[element] = event.priceAfter - market[element].structuralPrice;
        if (original.some(item => item.instanceId === event.sourceInstanceId && item.controller !== fighter.controller)) {
          count(fighter.controller, 'victories with transferred Tithe Pike');
        }
      }
      if (selected.size) count(fighter.controller, 'creature then equipment share effects');
      if (decisionId && decisionIds.size > 1) count(fighter.controller, 'sequential mandatory choices');
      const source = confirmed.get(foe).source.kind;
      if (source === 'combat-reflection' || source === 'combat-recoil') count(fighter.controller, `victory after ${source}`);
      selected.add(`${role}:${effect}`);
    }
  }
  assert.equal(pendingChoices.size, 0, 'A published choice was never committed.');
  assert.deepEqual(state.destructionHistory.slice(start.destructions).map(entry => entry.instance.instanceId),
    [...confirmed.keys()].map(role => fighters[role].instanceId), 'A battle recorded destruction outside its confirmed deaths.');
  assert.deepEqual(settledResponses, paidResponses, 'Frozen paid response changed before settlement.');
  assert(events.filter(event => event.type === 'landing_toll').length <= 1);
  const expectedMarket = deriveShareMarket({ territories: state.territories, marketAdjustments: marketState.marketAdjustments });
  const economy = deriveEconomy(state);
  assert.deepEqual(holdingsOf(state), holdings, 'Settled share holdings differ from the ordered committed events.');
  assert.deepEqual(economy.market, expectedMarket, 'Settled market differs from the indicated one-element changes.');
  for (const side of sides) assert.equal(economy.participants[side].shareValue, shareValue(holdings[side], expectedMarket));
  if (shareEffects.size && !events.some(event => event.status === 'bankruptcy') &&
      !events.some(event => event.type === 'landing_toll' && event.paid > 0 && start.tollShare)) {
    const wallets = { ...start.wallets };
    for (const event of events) {
      if (event.type === 'timed_bounty') {
        wallets[fighters[event.role].controller] += event.amount;
      } else if (event.type === 'landing_toll') {
        const { controller: visitor } = fighters.invader;
        wallets[visitor] -= event.paid;
        if (event.paid) wallets[fighters.defender.controller] += event.paid;
      } else if (event.type === 'combat_obligation') {
        const { debtor, creditor } = event.obligation;
        wallets[debtor] -= event.paid;
        if (creditor) wallets[creditor] += event.paid;
      }
    }
    for (const side of sides) assert.equal(state.participants[side].crystals, wallets[side], 'Share mutation also changed the wallet.');
  }
  if (decisionIds.size) {
    for (const side of start.overflow) count(side, 'off-turn overflow in a battle with mandatory choice');
  }
  return shareEffects.size > 0;
}

function observeMatch() {
  const pending = new Map();
  const auditedDebts = new Set();
  let start, battleIndex = 0, logIndex = 0, previousDebt;
  return state => {
    const { combatEncounter: encounter, combatChoice: choice, tollObligation: debt } = state;
    if (encounter && start?.encounter !== encounter) {
      start = { encounter, activeParticipant: state.activeParticipant,
        territories: Object.fromEntries(Object.entries(state.territories).map(([id, { element, level }]) => [id, { element, level }])),
        holdings: holdingsOf(state), adjustments: { ...state.marketAdjustments },
        wallets: Object.fromEntries(sides.map(side => [side, state.participants[side].crystals])),
        destructions: state.destructionHistory.length, overflow: new Set(),
        tollShare: sides.some(side => getParticipantStatuses(state.participants[side]).some(({ id }) => id === 'toll-share')) };
    }
    if (encounter && state.pendingDiscard && state.pendingDiscard.actor !== start.activeParticipant) {
      start.overflow.add(state.pendingDiscard.actor);
    }
    if (choice) {
      assert(encounter && !state.combatResult && choice.options.length > 1);
      assert.equal(state.territories[encounter.spaceId].creature.instance.instanceId, encounter.defender.instanceId);
      if (!pending.has(choice.id)) pending.set(choice.id, choice);
      assert.equal(pending.get(choice.id), choice);
    }
    for (; battleIndex < state.battleHistory.length; battleIndex++) {
      if (auditBattle(state, state.battleHistory[battleIndex], start, pending)) {
        if (debt?.remaining) auditedDebts.add(debt.id);
        for (const queued of state.pendingObligations) auditedDebts.add(queued.id);
      }
      start = undefined;
    }
    for (; logIndex < state.log.length; logIndex++) {
      const { text, kind } = state.log[logIndex];
      const sale = kind === 'liquidation' && /^(Player|Rival) sold (\d+) (\w+) shares at (\d+) C each \((\d+) C total\)/.exec(text);
      if (!sale || !previousDebt) continue;
      const [, name, quantity, element, price, total] = sale;
      const side = name.toLowerCase();
      assert.equal(previousDebt.debtor, side);
      assert(+quantity > 0 && +quantity <= previousDebt.holdings[element]);
      assert.equal(+price, previousDebt.prices[element].price);
      assert.equal(+total, price * quantity);
      assert.equal(state.participants[side].shares[element], previousDebt.holdings[element] - quantity);
      if (auditedDebts.has(previousDebt.id)) count(side, 'share liquidations after combat share effects');
    }
    previousDebt = debt?.remaining ? { ...debt, holdings: { ...state.participants[debt.debtor].shares }, prices: deriveShareMarket(state) } : null;
  };
}

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 240);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
for (let i = 0; i < matches; i++) {
  const [player, rival] = pairings[i % pairings.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: rival },
  };
  const matchSeed = (seed + i) >>> 0;
  const runner = simulateMatch(matchSeed, { ...catalog, decksById }, observeMatch(), { exchangePolicy: tieHoldingsAtExchange });
  let step = runner.next();
  while (!step.done) step = runner.next();
  const { failure, trace, winner, reason } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
assert(sides.every(side => used[side].has(RAKSHASA) && used[side].has(TITHE_PIKE)), 'Both participants must use both cards.');
console.log(JSON.stringify({ seed, matches, winners, endings,
  used: Object.fromEntries(sides.map(side => [side, [...used[side]].sort()])), committed: counts }, null, 2));
