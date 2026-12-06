import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyCombatStatus, poisonDamage, resolveArmedDeathSentences, resolveHostileCombatStatuses } from '../combat-hostile-status.js';
import { expandRecipe } from '../opening-deal.js';
import { acknowledgeCombat, checkActivatedAbility, commitEquipment, commitInvasion, commitSpell, completeInvasion,
  executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const { cards: masterCards } = JSON.parse(readFileSync(new URL('../docs/catalog/cards.json', import.meta.url)));
const cards = Object.fromEntries(masterCards.map(card => [card.id, card]));
const copy = id => expandRecipe({ [id]: 1 })[0];
const statusTiming = { round: 2, phase: PHASES.LANDING };

function combatant(controller, overrides = {}) {
  return { controller, cardId: 'card_16', alive: true, permanentAttack: 10, permanentMaxHealth: 39,
    exposedBaseHealth: 11, suppressedBaseHealth: 8, temporaryBonusHealth: 9, terrainBonusHealth: 30, ...overrides };
}

function contextFor(invader, defender) {
  const events = [];
  const fighters = { invader, defender };
  return { fighters, events, statusTiming, encounter: { spaceId: 1 },
    initialStatuses: { invader: invader.combatStatus, defender: defender.combatStatus },
    emit: event => events.push(event),
    defeat(role, source, previousStats) {
      assert(fighters[role].alive);
      fighters[role].alive = false;
      events.push({ type: 'defeat', role, source, previousStats });
    } };
}

test('Poison resolves against exposed base Health for both fighters before confirming either death', () => {
  const invader = combatant('player', { combatStatus: makeStatus('poison', 'card_422', 1, 'rival', statusTiming) });
  const defender = combatant('rival', { combatStatus: makeStatus('poison', 'card_416', 1, 'player', statusTiming) });
  const context = contextFor(invader, defender);
  resolveHostileCombatStatuses(context);
  assert.deepEqual(context.events.map(({ type, role }) => [type, role]),
    [['poison', 'invader'], ['poison', 'defender'], ['defeat', 'invader'], ['defeat', 'defender']]);
  assert.deepEqual(context.events[0], { type: 'poison', role: 'invader', sourceCardId: 'card_422',
    amount: 11, dealt: 11, from: 11, to: 0, lethal: true });
  assert.deepEqual(context.events[2].source, { kind: 'status', statusId: 'poison', actor: 'rival', cardId: 'card_422' });
  assert.deepEqual(context.events[2].previousStats, { attack: 10, health: 19, maxHealth: 39 });
  for (const fighter of [invader, defender]) {
    assert.deepEqual([fighter.alive, fighter.exposedBaseHealth, fighter.suppressedBaseHealth,
      fighter.temporaryBonusHealth, fighter.terrainBonusHealth], [false, 0, 8, 9, 30]);
  }
});

test('a hit may apply Poison before the end stage and the zero-damage boundary preserves Health', () => {
  const invader = combatant('player');
  const defender = combatant('rival', { permanentMaxHealth: 3, exposedBaseHealth: 1, suppressedBaseHealth: 1 });
  const context = contextFor(invader, defender);
  assert.equal(context.initialStatuses.defender, undefined);
  assert.equal(poisonDamage(3), 0);
  assert(applyCombatStatus(context, { role: 'invader', target: 'defender', id: 'poison', sourceCardId: 'card_166' }));
  resolveHostileCombatStatuses(context);
  assert.deepEqual([context.events.length, context.events[0].amount, defender.exposedBaseHealth, defender.alive], [1, 0, 1, true]);
  defender.permanentMaxHealth = 4;
  resolveHostileCombatStatuses(context);
  assert.deepEqual([context.events[1].dealt, defender.exposedBaseHealth, defender.alive], [1, 0, false]);
});

test('Hunger Curse targets the living bearer’s controller exactly once per hostile status stage', () => {
  const hunger = makeStatus('hunger-curse', 'card_337', 1, 'player', statusTiming);
  const invader = combatant('player', { alive: false, combatStatus: hunger });
  const defender = combatant('rival', { combatStatus: hunger });
  const context = contextFor(invader, defender);
  context.destroyHandCard = (role, cardId) => {
    assert.equal(role, 'defender');
    assert.equal(cardId, 'card_337');
    return { count: 1 };
  };
  resolveHostileCombatStatuses(context);
  assert.deepEqual(context.events, [{ type: 'hunger_curse', role: 'defender', sourceCardId: 'card_337', count: 1 }]);
  assert.equal(defender.combatStatus, hunger);
});

test('only the original armed Death Sentence may resolve after slot removal or replacement', () => {
  const original = makeStatus('death-sentence', 'card_270', 1, 'player', statusTiming);
  const invader = combatant('player', { combatStatus: original });
  const defender = combatant('rival', { combatStatus: original });
  const context = contextFor(invader, defender);
  invader.combatStatus = null;
  const replacement = applyCombatStatus(context, { role: 'invader', target: 'defender', id: 'death-sentence', sourceCardId: 'card_270' });
  assert.deepEqual(replacement, original);
  assert.notEqual(replacement, original);
  resolveArmedDeathSentences(context);
  assert.equal(context.events.length, 0);
  const nextCombat = contextFor(invader, defender);
  resolveArmedDeathSentences(nextCombat);
  resolveArmedDeathSentences(nextCombat);
  assert.deepEqual(nextCombat.events.map(({ type }) => type), ['defeat', 'death_sentence']);
  assert.deepEqual(nextCombat.events[0].source, { kind: 'status', statusId: 'death-sentence', actor: 'player', cardId: 'card_270' });
  assert.equal(defender.combatStatus, null);
});

test('living Stone Giant retains its innate protection from individually directed combat statuses', () => {
  const stone = combatant('rival', { cardId: 'card_11' });
  const context = contextFor(combatant('player'), stone);
  assert.equal(applyCombatStatus(context, { role: 'invader', target: 'defender', id: 'death-sentence', sourceCardId: 'card_270' }), null);
  assert.equal(stone.combatStatus, undefined);
});

function fixture(actor) {
  const state = createInitialState();
  const enemy = actor === 'player' ? 'rival' : 'player';
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.SPELL });
  state.participants[actor].crystals = 500;
  return { state, enemy };
}

function occupy(state, spaceId, owner, cardId = 'card_16', stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

function statusOn(state, id, target, actor) {
  const status = makeStatus(id, 'fixture', target, actor, state);
  assert(applyStatus(state, status));
  return status;
}

function cast(state, actor, cardId, target) {
  const instance = copy(cardId);
  state.participants[actor].hand.push(instance);
  const quote = previewSpell(state, actor, instance.instanceId, target, cards);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, actor, instance.instanceId, target, cards, quote);
  assert(result.ok, result.reason);
  assert(state.participants[actor].spent.includes(instance));
  return { quote, result };
}

function landAndEquip(state, actor, enemy, { cardId = 'card_16', spaceId = 1, equipment = null } = {}) {
  const landing = { id: state.battleHistory.length + 1, spaceId, visitor: actor };
  Object.assign(state, { lastLanding: landing, phase: PHASES.LANDING_DECISION, boardActionUsed: false,
    hasRolled: true, tollObligation: null });
  const participant = state.participants[actor];
  participant.position = spaceId;
  const invasion = copy(cardId);
  participant.hand.push(invasion);
  if (equipment) participant.hand.push(equipment);
  const commitment = commitInvasion(state, actor, landing, invasion.instanceId, cards);
  assert(commitment.ok, commitment.reason);
  const buyer = commitEquipment(state, actor, state.equipmentDecision, equipment?.instanceId ?? null, cards);
  assert(buyer.ok, buyer.reason);
  const defender = commitEquipment(state, enemy, state.equipmentDecision, null, cards);
  assert(defender.ok, defender.reason);
  return defender.encounter;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Growth Curse preserves injuries, observes protection, and leaves training after cleansing`, () => {
    const { state, enemy } = fixture(actor);
    const creature = occupy(state, 1, enemy, 'card_16', { health: 90, maxHealth: 95 });
    statusOn(state, 'half-toll', 1, enemy);
    const { quote } = cast(state, actor, 'card_416', 1);
    assert.match(quote.summary, /Max Health 95 → 100 and Health 90 → 95/);
    assert.deepEqual([creature.health, creature.maxHealth, state.territories[1].status.id], [95, 100, 'poison']);
    assert.equal(state.territories[1].creature, creature);
    state.phase = PHASES.SPELL;
    cast(state, actor, 'card_342', 1);
    assert.deepEqual([creature.health, creature.maxHealth, state.territories[1].status], [95, 100, undefined]);

    const warded = occupy(state, 2, actor, 'card_16', { health: 10, maxHealth: 40 });
    statusOn(state, 'sanctum', 2, actor);
    const { quote: protectedQuote } = cast(state, actor, 'card_416', 2);
    assert.match(protectedQuote.summary, /Sanctum prevents/);
    assert.deepEqual([warded.health, warded.maxHealth, state.territories[2].status.id], [10, 40, 'poison']);
    assert.equal(state.destructionCount, 0);
  });

  test(`${actor} Growth Curse rejects a stale permanent-Health quote without spending the spell`, () => {
    const { state, enemy } = fixture(actor);
    const creature = occupy(state, 1, enemy, 'card_16', { health: 27, maxHealth: 30 });
    const spell = copy('card_416');
    state.participants[actor].hand.push(spell);
    const quote = previewSpell(state, actor, spell.instanceId, 1, cards);
    assert(quote.ok, quote.reason);
    creature.health = 26;
    assert.match(commitSpell(state, actor, spell.instanceId, 1, cards, quote).reason, /changed/);
    assert.equal(state.participants[actor].crystals, 500);
    assert(state.participants[actor].hand.includes(spell));
    assert.equal(state.territories[1].status, undefined);
  });

  test(`${actor} Mass Poison ignores single-target wards and leaves occupied Health unchanged outside combat`, () => {
    const { state, enemy } = fixture(actor);
    const stone = occupy(state, 1, actor, 'card_11');
    const warded = occupy(state, 2, enemy);
    statusOn(state, 'land-ward', 1, enemy);
    statusOn(state, 'sanctum', 2, enemy);
    const ward = statusOn(state, 'curse-ward', enemy, enemy);
    const result = cast(state, actor, 'card_422', 'area');
    assert.equal(result.quote.target.statusChanges.length, 2);
    assert.deepEqual([stone.health, warded.health, state.territories[1].status.id,
      state.territories[2].status.id, state.territories[3].status], [70, 40, 'poison', 'poison', undefined]);
    assert.equal((state.participants[enemy].statuses[0] ?? null), ward);
    assert.equal(state.destructionCount, 0);
  });

  test(`${actor} casts Hunger Curse with Extra Cast, then Death Sentence arms by replacing the slot`, () => {
    const { state, enemy } = fixture(actor);
    occupy(state, 1, enemy);
    cast(state, actor, 'card_337', 1);
    assert.equal(state.phase, PHASES.SPELL);
    assert.equal(state.territories[1].status.id, 'hunger-curse');
    cast(state, actor, 'card_447', 1);
    const armed = state.territories[1].status;
    assert.deepEqual([armed.id, armed.expiry.kind, armed.appliedBy, armed.sourceCardId],
      ['death-sentence', 'combat-end', actor, 'card_447']);
    assert.equal(state.destructionCount, 0);
  });

  test(`${actor} Poison Cap pays once and applies Mass Poison to both sides through an ordinary command`, () => {
    const { state, enemy } = fixture(actor);
    const cap = occupy(state, 1, actor, 'card_188', { health: 9 });
    occupy(state, 2, enemy);
    statusOn(state, 'land-ward', 2, enemy);
    Object.assign(state, { phase: PHASES.LANDING, hasRolled: true, commandSpaces: [1] });
    const command = { kind: 'activate', spaceId: 1, target: 'area' };
    const ability = checkActivatedAbility(state, actor, 1, cards);
    assert(ability.ok, ability.reason);
    assert.equal(ability.cost, 100);
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert(quote.ok, quote.reason);
    assert.equal(state.territories[1].status, undefined);
    assert(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok);
    assert.deepEqual([state.participants[actor].crystals, cap.health, state.destructionCount], [400, 9, 0]);
    for (const id of [1, 2]) {
      const status = state.territories[id].status;
      assert.deepEqual([status.id, status.appliedBy, status.sourceCardId], ['poison', actor, 'card_188']);
    }
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok, false);
    assert.equal(state.participants[actor].crystals, 400);
  });

  for (const health of [15, 16]) {
    test(`${actor} Poison Cap at ${health} Health ${health === 15 ? 'dies before' : 'survives to'} Regenerates`, () => {
      const { state, enemy } = fixture(actor);
      state.participants[enemy].crystals = 500;
      const cap = occupy(state, 1, enemy, 'card_188', { health, attack: 5 });
      Object.assign(state.territories[1], { element: 'Earth', level: 3 });
      const status = statusOn(state, 'poison', 1, actor);
      const encounter = landAndEquip(state, actor, enemy, { cardId: 'card_18' });
      assert(completeInvasion(state, encounter).ok);
      const { record, outcome, toll } = state.combatResult;
      const poison = record.events.find(event => event.type === 'poison');
      assert.deepEqual([poison.from, poison.to, poison.amount, poison.health.defender.terrainBonusHealth], [health, health - 15, 15, 10]);
      assert.equal(state.territories[1].level, 3);
      if (health === 15) {
        assert.equal(outcome, 'captured');
        assert.equal(toll, null);
        assert.equal(state.territories[1].owner, actor);
        assert.equal(state.territories[1].status, undefined);
        assert.equal(record.events.some(event => event.type === 'regeneration'), false);
        assert.deepEqual(state.destructionHistory.map(({ instance, source }) => [instance, source]), [
          [cap.instance, { kind: 'status', statusId: 'poison', actor, cardId: status.sourceCardId }],
        ]);
      } else {
        assert.equal(outcome, 'retreat');
        assert(toll > 0);
        const regeneration = record.events.findIndex(event => event.type === 'regeneration');
        assert(regeneration > record.events.indexOf(poison));
        assert.deepEqual([record.events[regeneration].from, record.events[regeneration].to, cap.health], [1, 50, 50]);
        assert.equal(state.territories[1].status, status);
        assert.equal(state.destructionCount, 0);
      }
      assert.equal(completeInvasion(state, encounter).ok, false);
    });
  }

  test(`${actor} Wither Needle arms a surviving opponent and only the next combat settles its death`, () => {
    const { state, enemy } = fixture(actor);
    state.participants[enemy].crystals = 500;
    const defender = occupy(state, 1, enemy, 'card_16', { attack: 5, health: 110, maxHealth: 110 });
    state.territories[1].level = 3;
    const needle = copy('card_270');
    const castCombat = landAndEquip(state, actor, enemy, { equipment: needle });
    assert(completeInvasion(state, castCombat).ok);
    const first = state.combatResult;
    assert.equal(first.outcome, 'retreat');
    assert(first.toll > 0);
    assert.deepEqual([state.territories[1].owner, defender.health, state.destructionCount], [enemy, 50, 0]);
    const armed = state.territories[1].status;
    assert.deepEqual([armed?.id, armed?.appliedBy, armed?.sourceCardId], ['death-sentence', actor, 'card_270']);
    assert.equal(first.record.events.some(event => event.type === 'death_sentence'), false);
    assert(state.participants[actor].spent.includes(needle));
    assert(acknowledgeCombat(state, first));

    const next = landAndEquip(state, actor, enemy);
    assert(completeInvasion(state, next).ok);
    const second = state.combatResult;
    assert.equal(second.outcome, 'captured');
    assert.equal(second.toll, null);
    assert.deepEqual([state.territories[1].owner, state.territories[1].level, state.territories[1].status], [actor, 3, undefined]);
    const curse = second.record.events.find(event => event.type === 'death_sentence');
    assert.equal(curse.health.defender.alive, false);
    assert.deepEqual(state.destructionHistory.map(({ instance, source }) => [instance, source]), [
      [defender.instance, { kind: 'status', statusId: 'death-sentence', actor, cardId: 'card_270' }],
    ]);
    assert.equal(state.participants[actor].spent.filter(instance => instance === needle).length, 1);
  });

  test(`${actor} an armed Death Sentence does not claim a creature the attack already destroyed`, () => {
    const { state, enemy } = fixture(actor);
    const defender = occupy(state, 1, enemy, 'card_16', { health: 10 });
    cast(state, actor, 'card_447', 1);
    const encounter = landAndEquip(state, actor, enemy);
    assert(completeInvasion(state, encounter).ok);
    assert.equal(state.combatResult.outcome, 'captured');
    assert.equal(state.destructionCount, 1);
    assert.equal(state.destructionHistory[0].instance, defender.instance);
    assert.equal(state.destructionHistory[0].source.kind, 'combat-strike');
    assert.equal(state.combatResult.record.events.some(event => event.type === 'death_sentence'), false);
    assert.equal(state.territories[1].status, undefined);
  });

  test(`${actor} Hunger Curse destroys one seeded off-turn hand card without a creature death`, () => {
    const { state, enemy } = fixture(actor);
    state.participants[enemy].crystals = 500;
    occupy(state, 1, enemy, 'card_16', { attack: 5, health: 90, maxHealth: 90 });
    const hand = [copy('card_17'), copy('card_18'), copy('card_19')];
    state.participants[enemy].hand = [...hand];
    statusOn(state, 'hunger-curse', 1, actor);
    const encounter = landAndEquip(state, actor, enemy);
    let samples = 0;
    const rng = () => { samples++; return 0.6; };
    assert(completeInvasion(state, encounter, { rng }).ok);
    assert.deepEqual(state.participants[enemy].hand, [hand[0], hand[2]]);
    assert.deepEqual(state.participants[enemy].spent, [hand[1]]);
    assert.equal(state.activeParticipant, actor);
    assert.equal(state.destructionCount, 0);
    assert.equal(samples, 1);
    assert.equal(state.combatResult.record.events.find(event => event.type === 'hunger_curse')?.count, 1);
    assert.equal(state.territories[1].status.id, 'hunger-curse');
    assert.equal(completeInvasion(state, encounter, { rng }).ok, false);
    assert.equal(samples, 1);
  });
}
