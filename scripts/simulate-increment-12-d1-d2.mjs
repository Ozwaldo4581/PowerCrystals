import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { startingDecks } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { getPrivatePileDecision, HAND_LIMIT, PHASES } from '../rules.js';
import { getParticipantStatuses } from '../shared-status.js';

const FORETELL = 'card_374';
const FATE_CUT = 'card_424';
const BONE_MAGE = 'card_172';
const VOID_HORROR = 'card_186';
const SERAPH = 'card_197';
const additions = [FORETELL, FATE_CUT, BONE_MAGE, VOID_HORROR, SERAPH];
const sides = ['player', 'rival'];
const roles = ['invader', 'defender'];
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const assets = new URL('../assets/', import.meta.url);
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById, deckCardsById } = catalog;
const bySide = fn => Object.fromEntries(sides.map(side => [side, fn(side)]));
const other = side => sides.find(candidate => candidate !== side);
const top = pile => pile.slice(-6).reverse();
const ids = copies => copies.map(copy => copy.instanceId);
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });

const supporting = [
  ['card_8', 'card_13', 'card_18', 'card_20', 'card_22', 'card_50', 'card_52', 'card_119', 'card_132',
    'card_244', 'card_295', 'card_319', 'card_394', 'card_410', 'card_479'],
  ['card_8', 'card_16', 'card_20', 'card_30', 'card_93', 'card_95', 'card_155', 'card_176', 'card_193',
    'card_233', 'card_249', 'card_281', 'card_329', 'card_410', 'card_439'],
  ['card_8', 'card_13', 'card_20', 'card_72', 'card_90', 'card_101', 'card_119', 'card_150', 'card_239',
    'card_251', 'card_293', 'card_295', 'card_410', 'card_413', 'card_475'],
];
const recipes = supporting.map(cards => Object.fromEntries([
  ...additions.map(card => [card, 4]), ...cards.map(card => [card, 2]),
]));
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((total, count) => total + count, 0), 50);
  for (const id of Object.keys(recipe)) assert(deckCardsById[id], `${id} must be an ordinary card`);
}
const pairings = recipes.flatMap(player => recipes.map(rival => ({ player, rival })));
const usage = bySide(() => ({}));
const effects = bySide(() => ({}));
const interactions = bySide(() => ({}));
const forecasts = new Set();
let battles = 0;

function count(table, side, name) {
  assert(table[side], `Unknown participant for ${name}`);
  const counts = table[side];
  counts[name] = (counts[name] ?? 0) + 1;
}

function snapshot(state) {
  return {
    active: state.activeParticipant, phase: state.phase, round: state.round, logIndex: state.log.length,
    battles: state.battleHistory.length, deathCount: state.destructionHistory.length, destructionCount: state.destructionCount,
    lastDeath: state.destructionHistory.at(-1), choices: bySide(side => getPrivatePileDecision(state, side)),
    participants: bySide(side => {
      const { drawPile, hand, spent, crystals } = state.participants[side];
      return { drawPile: [...drawPile], hand: [...hand], spent: [...spent], crystals,
        statuses: getParticipantStatuses(state.participants[side]) };
    }),
  };
}

function auditObservation(state, decision) {
  const { participantId, pileOwnerId, cards } = decision;
  const { drawPile } = state.participants[pileOwnerId];
  assert.deepEqual(cards, top(drawPile));
  assert(cards.length >= 1 && cards.length <= 6);
  assert.equal(getPrivatePileDecision(state, other(participantId)), null);
  const published = JSON.stringify(rivalPublicState(state));
  const logging = JSON.stringify(state.log.at(-1));
  for (const id of ids(cards)) {
    assert(!published.includes(`"${id}"`), 'Rival public state exposed an inspected copy');
    assert(!logging.includes(`"${id}"`), 'A pending inspection leaked into the public log');
  }
  if (cards.length < 6) count(effects, participantId, 'Short inspections');
  if (new Set(cards.map(copy => copy.cardId)).size < cards.length) count(effects, participantId, 'Inspected repeated definitions');
  if (state.participants[participantId].hand.length === HAND_LIMIT - 1 && decision.sourceCardId === FORETELL) {
    count(effects, participantId, 'Foretell cast from capacity');
  }
}

function auditPrivateResolution(state, before, entry, observed) {
  const { actor, sourceCardId, sourceInstanceId, pileOwnerId, effect } = entry;
  const decision = observed.get(sourceInstanceId);
  const prior = decision?.before ?? before;
  const { drawPile, hand, spent } = state.participants[pileOwnerId];
  const previous = prior.participants[pileOwnerId];
  const remaining = new Set(ids(drawPile));
  const moved = previous.drawPile.filter(copy => !remaining.has(copy.instanceId));
  if (previous.drawPile.length) {
    assert.equal(moved.length, 1);
    const selected = moved[0];
    const index = top(previous.drawPile).indexOf(selected);
    assert(index >= 0, 'Selection was outside the authorized observation');
    assert.deepEqual(drawPile, previous.drawPile.filter(copy => copy !== selected));
    assert((effect === 'take' ? hand : spent).includes(selected));
    if (decision) assert(decision.cards.some(copy => copy.instanceId === selected.instanceId));
    assert.equal(pileOwnerId, effect === 'take' ? actor : other(actor));
    assert.equal(hand.length, previous.hand.length + Number(effect === 'take'));
    assert.equal(spent.length, previous.spent.length + Number(effect === 'destroy'));
    count(effects, actor, `${cardsById[sourceCardId].name} selections`);
    count(effects, actor, `Inspected position ${index + 1}`);
  } else {
    assert.equal(drawPile.length, 0);
    assert.equal(moved.length, 0);
    count(effects, actor, 'Empty inspections');
  }
  assert.equal(state.destructionHistory.length, prior.deathCount);
  assert.equal(state.destructionCount, prior.destructionCount);
  observed.delete(sourceInstanceId);
}

function auditForecast(state) {
  if (state.activeParticipant !== 'rival' || state.phase !== PHASES.SPELL) return;
  for (const copy of state.participants.rival.hand) {
    if (![FORETELL, FATE_CUT].includes(copy.cardId) || forecasts.has(copy.cardId)) continue;
    const visible = rivalPublicState(state);
    const guarded = { ...state, participants: bySide(side => ({
      ...state.participants[side],
      drawPile: { length: state.participants[side].drawPile.length,
        [Symbol.iterator]: () => assert.fail('Rival accessed hidden pile entries') },
    })) };
    const match = candidate => candidate.instanceId === copy.instanceId;
    const decision = pickRival(visible, 'spell', cardsById, match);
    assert.deepEqual(decision, pickRival(rivalPublicState(guarded), 'spell', cardsById, match));
    if (decision && Number.isFinite(decision.score)) forecasts.add(copy.cardId);
  }
}

function battleActor(record, role) {
  return record.fighters[role].controller;
}

function matchObserver(samples, recipes) {
  const seen = new Set();
  const observed = new Map();
  const casts = new Set();
  const revivals = new Set();
  let before;
  const mark = (side, copy, channel) => {
    if (!copy || !additions.includes(copy.cardId)) return;
    const key = `${side}/${copy.instanceId}/${channel}`;
    if (seen.has(key)) return;
    seen.add(key);
    count(usage, side, `${cardsById[copy.cardId].name} ${channel}`);
  };
  return state => {
    const current = snapshot(state);
    for (const side of sides) {
      const deckId = side === 'player' ? 'starter_fire_earth' : 'rival_fixed';
      assert.deepEqual(startingDecks(state)[deckId].recipe, recipes[side]);
      state.participants[side].hand.forEach(copy => mark(side, copy, 'in hand'));
      const decision = current.choices[side];
      if (decision && decision.id !== before?.choices[side]?.id) {
        auditObservation(state, decision);
        const cast = state.log.slice(before?.logIndex).find(entry => entry.action === 'cast' &&
          entry.actor === side && entry.sourceCardId === decision.sourceCardId);
        assert(cast, 'The private observation opened before spell commitment');
        observed.set(cast.sourceInstanceId, { cards: decision.cards, before: current });
      }
    }
    for (const { owner, creature } of Object.values(state.territories)) mark(owner, creature?.instance, 'deployed');
    if (before) {
      if (state.pendingDiscard && state.pendingDiscard !== before.pendingDiscard) {
        const { actor, resumePhase } = state.pendingDiscard;
        if (resumePhase) count(interactions, actor, 'Card-effect overflow decisions');
      }
      for (const [offset, entry] of state.log.slice(before.logIndex).entries()) {
        const { action, actor, sourceCardId, sourceInstanceId } = entry;
        const earlierSample = samples.some(sample => sample.logIndex <= before.logIndex + offset);
        if (action === 'cast' && [FORETELL, FATE_CUT].includes(sourceCardId)) {
          assert(!casts.has(sourceInstanceId), 'A private spell copy was committed twice');
          assert.equal(state.participants[actor].crystals, before.participants[actor].crystals - entry.cost);
          assert(state.participants[actor].spent.some(copy => copy.instanceId === sourceInstanceId));
          assert(!earlierSample, 'Private cast sampled live randomness');
          casts.add(sourceInstanceId);
          count(usage, actor, `${cardsById[sourceCardId].name} cast`);
          const owner = sourceCardId === FORETELL ? actor : other(actor);
          const protectedTarget = sourceCardId === FATE_CUT && before.participants[owner].statuses.some(({ id }) => id === 'spell-guard');
          if (protectedTarget || !before.participants[owner].drawPile.length) {
            assert(!current.choices[actor]);
            assert.deepEqual(current.participants[owner].drawPile, before.participants[owner].drawPile);
            count(effects, actor, protectedTarget ? 'Protected Fate Cut casts' : 'Empty inspections');
          }
        }
        if (action === 'private-pile-resolved') {
          assert(!earlierSample, 'Private choice sampled live randomness');
          auditPrivateResolution(state, before, entry, observed);
        }
        if (entry.activationCreation?.sourceCardId === BONE_MAGE) auditBoneMage(state, before, entry.activationCreation);
      }
      for (const battle of state.battleHistory.slice(before.battles)) {
        battles++;
        for (const role of roles) mark(battleActor(battle, role), battle.fighters[role], 'fought');
        auditBattle(state, before, battle, revivals);
      }
      for (const death of state.destructionHistory.slice(before.deathCount)) {
        if (revivals.delete(death.instance.instanceId)) count(interactions, death.controller, 'Subsequent death of a fresh replacement');
      }
    }
    auditForecast(state);
    before = { ...current, pendingDiscard: state.pendingDiscard };
    samples.length = 0;
  };
}

function auditBoneMage(state, before, entry) {
  const { actor, cost, card, zone } = entry;
  assert.equal(cost, 30);
  assert.equal(card.cardId, before.lastDeath.cardId);
  assert.notEqual(card.instanceId, before.lastDeath.instance.instanceId);
  assert.equal(state.destructionHistory.length, before.deathCount);
  assert.equal(state.destructionCount, before.destructionCount);
  assert.equal(state.participants[actor].crystals, before.participants[actor].crystals - cost);
  assert.equal(zone, before.participants[actor].hand.length === HAND_LIMIT ? 'spent' : 'hand');
  assert(state.participants[actor][zone].some(copy => copy.instanceId === card.instanceId));
  count(effects, actor, `Bone Mage created to ${zone}`);
}

function auditBattle(state, before, battle, revivals) {
  const { events } = battle;
  for (const [index, event] of events.entries()) {
    if (event.type === 'temporary_transformation' || event.type === 'permanent_transformation') {
      count(interactions, battleActor(battle, event.role), event.type);
    }
    if (event.type === 'death_replacement') {
      revivals.add(event.replacement.instanceId);
      count(interactions, event.controller, 'Fresh battle replacement');
    }
    if (event.type === 'hit_effect' && event.sourceCardId === VOID_HORROR && event.effect === 'instant-death') {
      assert.equal(event.chance, 70);
      assert(events.slice(0, index).some(strike => strike.type === 'strike' &&
        strike.role === event.role && strike.attempt === event.attempt && strike.damageType === 'physical' && strike.dealt >= 1));
      count(effects, battleActor(battle, event.role), event.succeeded ? 'Void Horror successful Instant Death' : 'Void Horror failed Instant Death');
    }
    if (event.type === 'victory_effect' && event.effect === 'remove-matching-copies') {
      auditVoidHorror(state, before, battle, event, index);
    }
    if (event.type === 'forced_hand_return' && event.sourceCardId === SERAPH) {
      auditSeraph(state, battle, event, index);
    }
    if (event.type === 'hit_effect' && event.sourceCardId === SERAPH && event.effect === 'forced-return') {
      assert.equal(event.chance, 60);
      assert.equal(event.succeeded, false);
      count(effects, battleActor(battle, event.role), 'Seraph failed forced-return check');
    }
    assert.notEqual(event.sourceCardId, 'card_256', 'Ordinary-only recipes yielded Chaos Blade');
  }
}

function auditVoidHorror(state, before, battle, event, index) {
  const { events } = battle;
  const actor = battleActor(battle, event.role);
  const target = battleActor(battle, event.target);
  const { drawPile, hand, spent } = state.participants[target];
  const death = events.slice(0, index).findLast(previous => previous.type === 'death_checkpoint' && previous.role === event.target);
  assert(death, 'Void Horror activated without a confirmed defeat');
  if (death.defeated) assert.equal(death.defeated.permanentCardId, event.cardId);
  else assert(state.combatResult.fight.defeats.some(record => record.role === event.target && record.instance.cardId === event.cardId));
  const remaining = new Set(ids(drawPile));
  const removed = before.participants[target].drawPile.filter(copy => !remaining.has(copy.instanceId) && spent.includes(copy));
  assert(removed.every(copy => copy.cardId === event.cardId));
  const priorOrder = before.participants[target].drawPile.filter(copy => remaining.has(copy.instanceId));
  assert.deepEqual(drawPile.filter(copy => priorOrder.includes(copy)), priorOrder);
  for (const copy of event.handRemoved) {
    assert.equal(copy.cardId, event.cardId);
    assert(spent.includes(copy) && !hand.includes(copy));
    assert(!state.creatureDeaths.some(death => death.instance.instanceId === copy.instanceId));
  }
  count(effects, actor, 'Void Horror victory effects');
  if (event.handRemoved.length) count(effects, actor, 'Void Horror removed hand copies');
  if (removed.length) count(effects, actor, 'Void Horror removed pile copies');
}

function auditSeraph(state, battle, event, index) {
  const { role, sourceRole, from, returnedCard, controller, to, chance } = event;
  assert.equal(chance, 60);
  assert.equal(controller, battleActor(battle, role));
  assert.equal(returnedCard.cardId, from.cardId);
  assert.notEqual(returnedCard.instanceId, from.instanceId);
  assert.deepEqual(statsOf(returnedCard), statsOf(cardsById[from.cardId]));
  assert(state.participants[controller][to].some(copy => copy.instanceId === returnedCard.instanceId));
  assert(!state.creatureDeaths.some(death => death.instance.instanceId === from.instanceId));
  assert(!battle.events.slice(index + 1).some(next => next.type === 'strike' && next.role === role));
  assert(!state.territories[battle.spaceId].creature || state.territories[battle.spaceId].creature.instance.instanceId !== from.instanceId);
  const strike = battle.events.slice(0, index).findLast(frame => frame.type === 'strike');
  assert.equal(strike.role, sourceRole);
  assert.equal(strike.target, role);
  assert.equal(strike.damageType, 'physical');
  assert(strike.dealt >= 1);
  const final = battle.events.find(frame => frame.type === 'settlement');
  assert.equal(final.owner, state.territories[battle.spaceId].owner);
  assert.equal(final.level, state.territories[battle.spaceId].level);
  if (battle.events.slice(0, index).some(frame => frame.type === 'temporary_reversion' && frame.role === role)) {
    count(effects, battleActor(battle, sourceRole), 'Seraph reverted a temporary form');
  }
  count(effects, battleActor(battle, sourceRole), `Seraph returned to ${to}`);
}

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 240);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
for (let index = 0; index < matches; index++) {
  const recipes = pairings[index % pairings.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: recipes.player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: recipes.rival },
  };
  const samples = [];
  const matchSeed = (seed + index) >>> 0;
  const run = simulateMatch(matchSeed, { cardsById, decksById }, matchObserver(samples, recipes), {
    observeMatchRandom: (value, logIndex) => samples.push({ value, logIndex }),
  });
  let step = run.next();
  while (!step.done) step = run.next();
  const { failure, winner, reason, trace } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
console.log(JSON.stringify({ seed, matches, battles, winners, endings, usage, effects, interactions, forecasts: [...forecasts] }, null, 2));
