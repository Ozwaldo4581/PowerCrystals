import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { describeMovementCombat, prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { checkDeployment } from '../creature-deployment.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard, dealOpeningHands, expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { acknowledgeCombat, canRoll, checkSpell, commitEquipment, commitInvasion, commitSpell, completeInvasion,
  discardCard, executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const reservedIds = ['card_29', 'card_41', 'card_241', 'card_334', 'card_396', 'card_442', 'card_446', 'card_466'];
const ordinary = readdirSync(new URL('../assets/', import.meta.url)).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file))
  .flatMap(file => validateExpansionCards(read(`../assets/${file}`)));
const availableReservedDefinitions = validateRivalOnlyCards(read('../assets/power-crystals-rival-only.json'));
const explicitReservedDefinitions = reservedIds.map(id => availableReservedDefinitions.find(card => card.id === id));
const isolatedCatalog = createPlayableCatalog(fixed, {
  ordinary, rivalOnly: explicitReservedDefinitions,
});
const { cardsById: cards } = isolatedCatalog;
const noRng = () => { throw new Error('No random selection is permitted in this fixture'); };
const foe = actor => actor === 'rival' ? 'player' : 'rival';
const stats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const pools = ({ exposedBaseHealth, suppressedBaseHealth, temporaryBonusHealth, terrainBonusHealth }) =>
  [exposedBaseHealth, suppressedBaseHealth, temporaryBonusHealth, terrainBonusHealth];

function fixture(actor, phase = PHASES.SPELL) {
  const state = createInitialState();
  Object.assign(state, { phase, activeParticipant: actor, turnOrder: [actor, foe(actor)], commandSpaces: [2] });
  state.participants[actor].position = 2;
  for (const participant of Object.values(state.participants)) participant.crystals = 600;
  return state;
}

function occupy(state, spaceId, owner, cardId = 'card_16', changes = {}) {
  const instance = createMatchCard(cardId);
  const tile = state.territories[spaceId];
  const { creature: training, ...land } = changes;
  const creature = { instance, ...stats(cards[cardId]), ...training };
  Object.assign(tile, { owner, creature, ...land });
  return creature;
}

function castQuote(state, actor, cardId, target, discardIds = []) {
  const spell = createMatchCard(cardId);
  state.participants[actor].hand.push(spell);
  const before = JSON.stringify(state);
  const quote = previewSpell(state, actor, spell.instanceId, target, cards, discardIds);
  assert(quote.ok, quote.reason);
  assert.equal(JSON.stringify(state), before);
  return { quote, spell };
}

function cast(state, actor, quote) {
  const { instance, target, discards } = quote;
  const resolved = commitSpell(state, actor, instance.instanceId, target.id, cards, quote, {
    discardInstanceIds: discards.map(copy => copy.instanceId), rng: noRng,
  });
  assert(resolved.ok, resolved.reason);
  const after = JSON.stringify(state);
  assert.equal(commitSpell(state, actor, instance.instanceId, target.id, cards, quote, { rng: noRng }).ok, false);
  assert.equal(JSON.stringify(state), after);
  return resolved.effectResult;
}

function activated(state, actor) {
  const command = { kind: 'activate', spaceId: 2, target: 'area' };
  const before = JSON.stringify(state);
  const quote = previewTerritoryCommand(state, actor, command, cards);
  assert(quote.ok, quote.reason);
  assert.equal(JSON.stringify(state), before);
  const result = executeTerritoryCommand(state, actor, command, cards, { expected: quote, rng: noRng });
  assert(result.ok, result.reason);
  assert.equal(state.participants[actor].crystals, quote.after.participants[actor].wallet);
  assert.equal(executeTerritoryCommand(state, actor, command, cards, { rng: noRng }).ok, false);
  return { quote, result };
}

function currentBattle(state, actor, invaderId, defenderId, { invaderStats, defenderStats, terrain = 'Fire', level = 1 } = {}) {
  occupy(state, 2, foe(actor), defenderId, { creature: defenderStats, element: terrain, level });
  const invader = { instance: createMatchCard(invaderId), ...stats(cards[invaderId]), ...invaderStats };
  return describeMovementCombat(state, 1, 2, actor, invader, cards);
}

test('The exact fixture uses an explicit Rival recipe and reserves all eight definitions from ordinary ownership and rewards', () => {
  const { rivalOnlyCardIds, deckCardsById, rewardCardIds } = isolatedCatalog;
  assert.deepEqual(rivalOnlyCardIds, reservedIds);
  const recipe = { ...fixed.decksById.rival_fixed.recipe };
  for (const id of Object.keys(recipe).slice(0, reservedIds.length)) recipe[id]--;
  for (const id of reservedIds) recipe[id] = 1;
  assert.equal(Object.values(recipe).reduce((sum, quantity) => sum + quantity, 0), 50);
  const decks = { ...fixed.decksById, rival_fixed: { ...fixed.decksById.rival_fixed, recipe } };
  const state = createInitialState();
  dealOpeningHands(state, decks, () => 0);
  for (const id of reservedIds) {
    assert(cards[id]);
    assert(!deckCardsById[id] && !rewardCardIds.includes(id));
    assert.equal(fixed.decksById.rival_fixed.recipe[id], undefined);
    assert.equal(state.participants.rival.hand.concat(state.participants.rival.drawPile).filter(copy => copy.cardId === id).length, 1);
    assert(!state.participants.player.hand.concat(state.participants.player.drawPile).some(copy => copy.cardId === id));
  }
});

for (const actor of ['player', 'rival']) {
  const other = foe(actor);

  test(`${actor}: War Lion assigns Attack from the opponent's lands and separates injury, suppression and temporary Health`, () => {
    const state = fixture(actor);
    occupy(state, 13, actor, 'card_16', { element: 'Multi' });
    occupy(state, 17, actor, 'card_16', { element: 'Neutral' });
    occupy(state, 22, other, 'card_16');
    const battle = currentBattle(state, actor, 'card_29', 'card_16', { invaderStats: { attack: 90, health: 34 } });
    const prepared = prepareCombat(battle).invader;
    assert.equal(prepared.combatAttack, 20);
    assert.deepEqual(pools(prepared), [20, 14, 0, 0]);
    assert.equal(survivingHealth(prepared), 34);
    const empty = prepareCombat(currentBattle(fixture(actor), actor, 'card_29', 'card_16'));
    assert.equal(empty.invader.alive, false);
    assert.deepEqual(pools(empty.invader), [0, 40, 0, 0]);
    const defendingState = fixture(other);
    const growing = prepareCombat(currentBattle(defendingState, other, 'card_16', 'card_29', { defenderStats: { health: 4 } }));
    assert.equal(growing.defender.combatAttack, 0);
    assert.deepEqual(pools(growing.defender), [4, 0, 6, 0]);
    const scroll = createMatchCard('card_274');
    assert.equal(checkEquipment({ hand: [scroll], crystals: 600 }, 'card_29', scroll.instanceId, cards).ok, false);
  });

  test(`${actor}: Rain Nymph requires distinct owned Water and Air and uses their combined count for combat Health`, () => {
    const state = fixture(actor);
    const nymph = createMatchCard('card_241');
    state.participants[actor].hand.push(nymph);
    const tryDeploy = () => checkDeployment(state, actor, { ok: true, territory: state.territories[2] }, nymph.instanceId, cards);
    occupy(state, 7, actor, 'card_16');
    occupy(state, 9, other, 'card_16');
    occupy(state, 11, actor, 'card_16', { element: 'Multi' });
    assert.match(tryDeploy().reason, /Water, Air/);
    occupy(state, 9, actor, 'card_16');
    assert.equal(tryDeploy().cost, 90);
    const invader = prepareCombat(currentBattle(state, actor, 'card_241', 'card_16', { invaderStats: { health: 8 } })).invader;
    assert.deepEqual(invader.affinities, ['Water', 'Air']);
    assert.deepEqual(pools(invader), [8, 0, 12, 0]);
    const defender = prepareCombat(currentBattle(state, other, 'card_16', 'card_241', { terrain: 'Air', level: 3 })).defender;
    assert.deepEqual(pools(defender), [30, 0, 0, 30]);
  });

  test(`${actor}: Rain Nymph grows only its controller's unprotected creatures and raises current Health by the actual delta`, () => {
    const state = fixture(actor, PHASES.LANDING);
    const source = occupy(state, 2, actor, 'card_241');
    const nearCap = occupy(state, 3, actor, 'card_16', { creature: { health: 55, maxHealth: 98 } });
    const atCap = occupy(state, 4, actor, 'card_16', { creature: { health: 55, maxHealth: 100 } });
    const protectedCreature = occupy(state, 5, actor, 'card_17');
    const enemy = occupy(state, 7, other);
    const { quote, result } = activated(state, actor);
    assert.equal(quote.cost, 50);
    assert.deepEqual(result.effectResult.changes.map(change => change.id), [2, 3]);
    assert.deepEqual([source.health, source.maxHealth, nearCap.health, nearCap.maxHealth], [35, 35, 57, 100]);
    assert.deepEqual([atCap.health, atCap.maxHealth], [55, 100]);
    assert.deepEqual(stats(protectedCreature), stats(cards.card_17));
    assert.deepEqual(stats(enemy), stats(cards.card_16));
  });

  test(`${actor}: Doomsayer has an extra discard, one eligible 50% physical check and one surviving bank obligation`, () => {
    const state = fixture(actor);
    const doomsayer = createMatchCard('card_41');
    state.participants[actor].hand.push(doomsayer);
    const site = { ok: true, territory: state.territories[2] };
    assert.match(checkDeployment(state, actor, site, doomsayer.instanceId, cards).reason, /discarding 1 other/);
    const discard = createMatchCard('card_16');
    state.participants[actor].hand.push(discard);
    assert.equal(checkDeployment(state, actor, site, doomsayer.instanceId, cards, [discard.instanceId]).cost, 150);
    occupy(state, 7, other, 'card_26');
    assert.equal(checkDeployment(state, actor, site, doomsayer.instanceId, cards, [discard.instanceId]).cost, 300);
    const fightWith = (sample, invaderId = 'card_41', defenderId = 'card_16', invaderStats, defenderStats = { attack: 0, health: 90, maxHealth: 90 }) => {
      const battle = currentBattle(fixture(actor), actor, invaderId, defenderId, { invaderStats, defenderStats });
      let samples = 0;
      const fight = resolveCombat(prepareCombat(battle), { rng: () => { samples++; return sample; } });
      return { fight, samples };
    };
    const hit = fightWith(0.499999);
    const miss = fightWith(0.5);
    assert.equal(hit.samples, 1);
    assert.equal(miss.samples, 1);
    assert.equal(hit.fight.events.find(event => event.effect === 'instant-death').succeeded, true);
    assert.equal(miss.fight.events.find(event => event.effect === 'instant-death').succeeded, false);
    assert.deepEqual(hit.fight.obligations.map(({ amount, debtor, creditor, source }) => [amount, debtor, creditor, source.cardId]),
      [[100, actor, null, 'card_41']]);
    assert.equal(fightWith(0, 'card_41', 'card_16', { attack: 0 }).samples, 0);
    const defeated = fightWith(0.5, 'card_41', 'card_16', undefined, { attack: 60, health: 90, maxHealth: 90 });
    assert.equal(defeated.fight.invader.alive, false);
    assert.equal(defeated.fight.obligations, undefined);
    const defending = fightWith(0.5, 'card_16', 'card_41', { attack: 0 }, { attack: 0, health: 60, maxHealth: 60 });
    assert.deepEqual(defending.fight.obligations.map(({ debtor, amount }) => [debtor, amount]), [[other, 100]]);
  });

  test(`${actor}: Doomsayer follows Hush, effect-free combat and numerical scroll timing`, () => {
    const state = fixture(actor);
    const defenderStats = { attack: 0, health: 90, maxHealth: 90 };
    const bareBattle = currentBattle(state, actor, 'card_41', 'card_139', { defenderStats });
    const bare = resolveCombat(prepareCombat(bareBattle), { rng: noRng });
    assert.equal(bare.obligations, undefined);
    assert(!bare.events.some(event => event.effect === 'instant-death'));

    const scroll = createMatchCard('card_274');
    const scrollCheck = checkEquipment({ hand: [scroll], crystals: 600 }, 'card_41', scroll.instanceId, cards);
    assert(scrollCheck.ok, scrollCheck.reason);
    const scrollBattle = currentBattle(state, actor, 'card_41', 'card_16', { defenderStats });
    const scrolled = resolveCombat(prepareCombat(scrollBattle, { invader: scrollCheck.equipment }), { rng: noRng });
    assert.equal(scrolled.strikes[0].damageType, 'scroll');
    assert(!scrolled.events.some(event => event.effect === 'instant-death'));
    assert.equal(scrolled.obligations[0].amount, 100);

    occupy(state, 7, other, 'card_5');
    const hushedBattle = currentBattle(state, actor, 'card_41', 'card_16', { defenderStats });
    const hushed = resolveCombat(prepareCombat(hushedBattle), { rng: () => 0 });
    assert(hushed.events.some(event => event.effect === 'instant-death' && event.succeeded));
    assert.equal(hushed.obligations, undefined);
  });

  test(`${actor}: Doomsayer's surviving combat payment settles once through committed combat`, () => {
    const state = fixture(actor, PHASES.LANDING_DECISION);
    const { participants } = state;
    const landing = Object.freeze({ id: 1, visitor: actor, spaceId: 2 });
    Object.assign(state, { lastLanding: landing, hasRolled: true });
    const [source, discard] = [createMatchCard('card_41'), createMatchCard('card_16')];
    participants[actor].hand.push(source, discard);
    occupy(state, 2, other, 'card_16', { creature: { attack: 0, health: 90, maxHealth: 90 } });
    const invasion = commitInvasion(state, actor, landing, source.instanceId, cards, [discard.instanceId]);
    assert(invasion.ok, invasion.reason);
    assert(commitEquipment(state, actor, state.equipmentDecision, null, cards, noRng).ok);
    const equipment = commitEquipment(state, other, state.equipmentDecision, null, cards, noRng);
    assert(equipment.ok, equipment.reason);
    let calls = 0;
    assert(completeInvasion(state, equipment.encounter, { cardsById: cards, rng: () => { calls++; return 0; } }).ok);
    assert.equal(calls, 1);
    const { combatResult } = state;
    const event = combatResult.record.events.find(event => event.type === 'combat_obligation');
    assert.equal(event.paid, 100);
    assert.equal(event.obligation.source.cardId, 'card_41');
    assert.equal(participants[actor].crystals, 350);
    assert.deepEqual(participants[actor].spent, [discard]);
    assert.equal(completeInvasion(state, equipment.encounter, { cardsById: cards, rng: noRng }).ok, false);
    assert(acknowledgeCombat(state, combatResult));
    assert.equal(participants[actor].crystals, 350);
  });

  test(`${actor}: Doomsayer activation resolves a protected, ordered permanent-Max-Health damage batch before its separate death`, () => {
    const state = fixture(actor, PHASES.LANDING);
    const source = occupy(state, 2, actor, 'card_41');
    const first = occupy(state, 1, other, 'card_16', { creature: { health: 10, maxHealth: 41 } });
    const second = occupy(state, 13, actor, 'card_16', { creature: { health: 10, maxHealth: 31 } });
    const survivor = occupy(state, 7, other, 'card_16', { creature: { health: 31, maxHealth: 31 } });
    const protectedCreature = occupy(state, 9, other, 'card_17');
    const { quote, result } = activated(state, actor);
    assert.equal(quote.cost, 100);
    assert.equal(survivor.health, 16);
    assert.deepEqual(stats(protectedCreature), stats(cards.card_17));
    assert.deepEqual(state.destructionHistory.map(death => death.instance), [first.instance, second.instance, source.instance]);
    assert.deepEqual(state.destructionHistory.map(death => [death.source.kind, death.source.actor, death.source.cardId]),
      Array(3).fill(['activated-ability', actor, 'card_41']));
    assert.equal(state.destructionHistory.at(-1).previousStats.health, 30);
    assert.match(result.effectResult.summary, /Doomsayer is then destroyed/);
  });

  test(`${actor}: Doomsayer never records a second death if its own batch is already lethal`, () => {
    const state = fixture(actor, PHASES.LANDING);
    const caster = occupy(state, 2, actor, 'card_41', { creature: { health: 30 } });
    occupy(state, 7, other, 'card_16', { creature: { health: 41, maxHealth: 41 } });
    const { result } = activated(state, actor);
    assert.deepEqual(state.destructionHistory.map(death => death.instance), [caster.instance]);
    assert.doesNotMatch(result.effectResult.summary, /then destroyed/);
    assert.equal(state.territories[7].creature.health, 21);
  });

  test(`${actor}: Doomsayer damage quotes all targets before an early Ward Stone death`, () => {
    const state = fixture(actor, PHASES.LANDING);
    occupy(state, 1, other, 'card_9', { creature: { health: 5, maxHealth: 40 } });
    occupy(state, 2, actor, 'card_41');
    const survivor = occupy(state, 13, other, 'card_16', { creature: { health: 41, maxHealth: 41 } });
    activated(state, actor);
    assert.equal(state.territories[1].creature, null);
    assert.equal(survivor.health, 31);
    assert.equal(state.destructionHistory.at(-1).previousStats.health, 40);
  });

  test(`${actor}: Emberquake counts combined Fire and Earth at effect time and observes creature protections`, () => {
    const state = fixture(actor);
    for (const id of [1, 3, 5, 8]) occupy(state, id, actor);
    occupy(state, 9, actor, 'card_16', { element: 'Multi' });
    const opponent = occupy(state, 13, other, 'card_16', { creature: { health: 40, maxHealth: 40 } });
    const { quote: below, spell } = castQuote(state, actor, 'card_334', 13);
    assert.match(below.summary, /4 owned/);
    occupy(state, 10, actor);
    assert.equal(commitSpell(state, actor, spell.instanceId, 13, cards, below).ok, false, 'A changed outcome needs a fresh preview');
    const ready = previewSpell(state, actor, spell.instanceId, 13, cards);
    assert.equal(ready.cost, 100);
    cast(state, actor, ready);
    assert.equal(state.territories[13].creature, null);
    assert.equal(state.destructionHistory[0].instance, opponent.instance);
    const protectedState = fixture(actor);
    for (const id of [1, 3, 5, 8, 10]) occupy(protectedState, id, actor);
    occupy(protectedState, 13, other, 'card_17');
    const { quote } = castQuote(protectedState, actor, 'card_334', 13);
    assert.match(quote.summary, /prevents direct Health/);
    assert.equal(cast(protectedState, actor, quote).changes.length, 0);
    const belowState = fixture(actor);
    const belowTarget = occupy(belowState, 13, other, 'card_16', { creature: { health: 40, maxHealth: 40 } });
    const under = castQuote(belowState, actor, 'card_334', 13).quote;
    assert.equal(cast(belowState, actor, under).changes.length, 0);
    assert.equal(belowTarget.health, 40);
    assert.equal(belowState.participants[actor].crystals, 500);
  });

  test(`${actor}: Storm Insight uses the existing current-pile draw and mandatory overflow continuation`, () => {
    const state = fixture(actor);
    for (const id of [2, 4, 7, 9, 11]) occupy(state, id, actor);
    const yours = state.participants[actor];
    yours.hand = expandRecipe({ card_16: 3 });
    const cardsInPile = expandRecipe({ card_18: 4, card_19: 3 });
    yours.drawPile = [...cardsInPile];
    const { quote } = castQuote(state, actor, 'card_396', 'self');
    const projected = forkPublic(rivalPublicState(state));
    assert.equal(projected.participants[actor].drawPile, undefined);
    const forecast = commitSpell(projected, actor, quote.instance.instanceId, 'self', cards, undefined, { project: true, rng: noRng });
    assert.equal(forecast.effectResult.drawn, 6);
    assert.equal(projected.participants[actor].drawCount, 1);
    const committed = cast(state, actor, quote);
    assert.equal(committed.drawn, 6);
    assert.deepEqual(yours.hand.slice(3), cardsInPile.slice(1).reverse());
    assert.equal(state.phase, PHASES.DRAW);
    const { drawId } = state.pendingDiscard;
    assert.equal(discardCard(state, other, yours.hand[0].instanceId, drawId).ok, false);
    for (let count = 0; count < 3; count++) assert(discardCard(state, actor, yours.hand[0].instanceId, drawId).ok);
    assert.equal(yours.hand.length, 6);
    assert.deepEqual(yours.drawPile, [cardsInPile[0]]);
    assert(canRoll(state, actor));
  });

  test(`${actor}: Storm Insight pays for a legal cast below threshold and draws only remaining cards at threshold`, () => {
    for (const [lands, drawn] of [[4, 0], [5, 2]]) {
      const state = fixture(actor);
      for (const id of [2, 4, 7, 9, 11].slice(0, lands)) occupy(state, id, actor);
      const yours = state.participants[actor];
      yours.drawPile = expandRecipe({ card_18: 2 });
      const { quote } = castQuote(state, actor, 'card_396', 'self');
      assert.equal(cast(state, actor, quote).drawn, drawn);
      assert.equal(yours.crystals, 500);
      assert.equal(yours.drawPile.length, 2 - drawn);
    }
  });

  test(`${actor}: Half Ransom transfers floor(half the opposing spendable wallet) with one exact discard and no RNG or debt`, () => {
    const state = fixture(actor);
    const victim = state.participants[other];
    victim.crystals = 101;
    victim.shares.Fire = 30;
    const discard = createMatchCard('card_16');
    state.participants[actor].hand.push(discard);
    const { quote, spell } = castQuote(state, actor, 'card_442', other, [discard.instanceId]);
    assert.equal(checkSpell(state, actor, spell.instanceId, cards).awaitingDiscards, true);
    assert.equal(checkSpell(state, actor, spell.instanceId, cards, [spell.instanceId]).ok, false);
    assert.equal(previewSpell(state, actor, spell.instanceId, actor, cards, [discard.instanceId]).ok, false);
    assert.equal(quote.cost, 80);
    const result = cast(state, actor, quote);
    assert.equal(result.theft.amount, 50);
    assert.equal(state.participants[actor].crystals, 570);
    assert.equal(victim.crystals, 51);
    assert.equal(victim.shares.Fire, 30);
    assert.deepEqual(state.participants[actor].spent, [spell, discard]);
    assert.equal(state.tollObligation, null);
  });

  test(`${actor}: Half Ransom consumes Spell Guard after payment and steals zero from a one-crystal wallet`, () => {
    for (const guarded of [false, true]) {
      const state = fixture(actor);
      state.participants[other].crystals = guarded ? 401 : 1;
      if (guarded) applyStatus(state, makeStatus('spell-guard', 'card_248', other, other, state));
      const discard = createMatchCard('card_16');
      state.participants[actor].hand.push(discard);
      const { quote } = castQuote(state, actor, 'card_442', other, [discard.instanceId]);
      assert.equal(Boolean(quote.negated), guarded);
      cast(state, actor, quote);
      assert.equal(state.participants[actor].crystals, 520);
      assert.equal(state.participants[other].crystals, guarded ? 401 : 1);
      assert.deepEqual(state.participants[other].statuses, []);
    }
  });

  test(`${actor}: Ember Treasury gains exactly 500 C only once the Fire/Earth threshold is reached`, () => {
    for (const [count, gain] of [[4, 0], [5, 500]]) {
      const state = fixture(actor);
      for (const id of [1, 3, 5, 8, 10].slice(0, count)) occupy(state, id, actor);
      occupy(state, 13, other);
      occupy(state, 17, actor, 'card_16', { element: 'Neutral' });
      const { quote } = castQuote(state, actor, 'card_446', actor);
      if (actor === 'rival') {
        const snapshot = JSON.stringify(state);
        const action = pickRival(rivalPublicState(state), 'spell', cards);
        assert.equal(action?.type, gain ? 'spell' : 'pass');
        assert.equal(JSON.stringify(state), snapshot);
      }
      cast(state, actor, quote);
      assert.equal(state.participants[actor].crystals, 500 + gain);
    }
  });

  test(`${actor}: Storm Ruin uses the existing level protections and requires Water plus Air only for its effect`, () => {
    for (const [count, protection, level] of [[4, null, 5], [5, null, 1], [5, 'land-lock', 5], [5, 'land-ward', 5]]) {
      const state = fixture(actor);
      for (const id of [2, 4, 7, 9, 11].slice(0, count)) occupy(state, id, actor);
      const target = occupy(state, 13, other, 'card_16', { level: 5 });
      if (protection) applyStatus(state, makeStatus(protection, 'fixture',
        protection === 'land-lock' ? 'land-lock' : 13, other, state));
      if (protection === 'land-ward') {
        const spell = createMatchCard('card_466');
        state.participants[actor].hand.push(spell);
        assert.match(previewSpell(state, actor, spell.instanceId, 13, cards).reason, /Land Ward/);
      } else {
        const { quote } = castQuote(state, actor, 'card_466', 13);
        cast(state, actor, quote);
        assert.equal(state.participants[actor].crystals, 500);
      }
      assert.equal(state.territories[13].level, level);
      assert.equal(state.territories[13].creature, target);
      assert.equal(state.territories[13].owner, other);
    }
  });
}
