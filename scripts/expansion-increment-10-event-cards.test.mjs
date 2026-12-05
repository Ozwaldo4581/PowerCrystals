import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  reserveSuccessfulHit, resolveAntiRegeneration, resolveArmedCreatureDestruction, resolveCreatureAfterCombat,
  resolveDefeatEffects, resolveEquipmentAfterCombat, resolveVictoryEffects,
} from '../combat-followups.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { combatChanceOutcomes } from '../combat-events.js';
import { resolveCombat } from '../combat.js';
import { commitEquipment, commitInvasion, completeInvasion, discardCard, PHASES } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const equip = (cardId, props = {}) => ({ instance: { cardId, instanceId: `copy:${cardId}` }, ...props });
const other = role => role === 'invader' ? 'defender' : 'invader';

function fighter(role, props) {
  return {
    cardId: 'card_50', controller: role === 'invader' ? 'player' : 'rival', instanceId: role, alive: true,
    permanentAttack: 30, combatAttack: 55, permanentMaxHealth: 65,
    exposedBaseHealth: 35, suppressedBaseHealth: 10, temporaryBonusHealth: 5, terrainBonusHealth: 10,
    ...props,
  };
}

function fixture(role, source = {}, recipient = {}) {
  const target = other(role);
  const actor = fighter(role, source);
  const opponent = fighter(target, recipient);
  const fighters = { [role]: actor, [target]: opponent };
  const wallets = { [role]: 120, [target]: 100 };
  const explicit = new Set(), regeneration = new Set(), events = [], deaths = [], injury = [], checks = [], draws = [];
  const context = {
    emit: event => events.push(event),
    steal: (thief, victim, amount) => {
      const taken = Math.min(wallets[victim], amount);
      wallets[thief] += taken;
      wallets[victim] -= taken;
      return taken;
    },
    credit: (payee, amount) => { wallets[payee] += amount; },
    lap: payee => payee === role ? 2 : 0,
    deployed: () => [],
    damageBase: (victim, amount, attribution) => {
      const creature = fighters[victim];
      creature.exposedBaseHealth = Math.max(0, creature.exposedBaseHealth - amount);
      if (creature.exposedBaseHealth === 0) creature.alive = false;
      injury.push({ victim, amount, attribution });
    },
    defeat: (victim, attribution) => {
      fighters[victim].alive = false;
      explicit.add(victim);
      deaths.push({ victim, attribution });
    },
    explicitlyDestroyed: victim => explicit.has(victim),
    regenerated: combatant => regeneration.has(combatant),
    checkChance: chance => { checks.push(chance); return chance === 100; },
    draw: (payee, count, sourceCardId) => { draws.push({ payee, count, sourceCardId }); return { count }; },
    attackTotals: { [role]: { received: { physical: 8, scroll: 11, reflection: 5, recoil: 3 } } },
  };
  return { actor, opponent, target, context, wallets, explicit, events, injuries: injury, deaths, checks, draws, regeneration,
    reserve: overrides => reserveSuccessfulHit(fighters, { role, target, attempt: 1, damageType: 'physical', dealt: 1, ...overrides }, context),
    afterCreature: () => resolveCreatureAfterCombat(fighters, role, context),
    afterEquipment: () => resolveEquipmentAfterCombat(fighters, role, context),
    onDefeat: () => resolveDefeatEffects(fighters, role, context),
    onVictory: () => resolveVictoryEffects(fighters, role, context),
    antiRegeneration: () => resolveAntiRegeneration(fighters, role, context),
    armed: () => resolveArmedCreatureDestruction(fighters, role, context),
  };
}

for (const role of ['invader', 'defender']) {
  test(`${role} Highwayman steals only twice actual physical damage, capped by spendable cash`, () => {
    const f = fixture(role, { cardId: 'card_4' });
    f.reserve({ outgoing: 80, dealt: 0, immunity: true })();
    f.reserve({ damageType: 'scroll', dealt: 20 })();
    assert.deepEqual(f.wallets, { [role]: 120, [f.target]: 100 });
    f.reserve({ outgoing: 80, dealt: 24 })();
    f.reserve({ attempt: 2, dealt: 40 })();
    assert.deepEqual(f.wallets, { [role]: 220, [f.target]: 0 });
    assert.deepEqual(f.events.map(({ attempt, amount }) => [attempt, amount]), [[1, 48], [2, 52]]);
  });

  test(`${role} River Raider reads completed laps when its current equipment is not an item`, () => {
    const f = fixture(role, { cardId: 'card_105', equipment: equip('card_252') });
    f.reserve()();
    assert.equal(f.events.length, 0);
    f.actor.equipment = equip('card_33', { equipmentCreature: true });
    f.reserve()();
    assert.equal(f.events.at(-1).amount, 40);
    f.actor.equipment = null;
    f.context.lap = () => 0;
    f.reserve()();
    assert.equal(f.events.length, 1);
  });

  test(`${role} Pumpkin Head reads only exposed base Health after the reserve`, () => {
    const f = fixture(role, { cardId: 'card_244' });
    const apply = f.reserve();
    f.actor.exposedBaseHealth = 3;
    apply();
    assert.equal(f.events[0].amount, 6);
    f.actor.exposedBaseHealth = 0;
    f.reserve()();
    assert.equal(f.events.length, 1);
  });

  for (const [cardId, name] of [['card_187', 'Blood Noble'], ['card_239', 'Blood Vine']]) {
    test(`${role} ${name} reserves actual physical drain and can repair provisional zero`, () => {
      const f = fixture(role, { cardId, permanentMaxHealth: 20, suppressedBaseHealth: 10 });
      const apply = f.reserve({ dealt: 12, outgoing: 80 });
      Object.assign(f.actor, { alive: false, exposedBaseHealth: 0, temporaryBonusHealth: 0 });
      apply();
      assert.deepEqual([f.actor.exposedBaseHealth, f.actor.temporaryBonusHealth], [10, 2]);
      assert.equal(f.actor.alive, true);
      assert.equal(f.events[0].amount, 12);
      f.explicit.add(role);
      f.reserve()();
      f.reserve({ damageType: 'scroll' })();
      assert.equal(f.events.length, 1);
    });
  }

  const instantDeathCards = [
    ['card_46', 'Headsman', 60, { currentMaxHealth: 30 }, { currentMaxHealth: 31 }],
    ['card_58', 'Banshee', 50, {}, null],
    ['card_138', 'Exorcist', 80, { affinities: ['Neutral'] }, { affinities: ['Fire'] }],
    ['card_148', 'Snow Beast', 60, { affinities: ['Fire', 'Earth'] }, { affinities: ['Neutral'] }],
    ['card_149', 'Mantrap', 80, { permanentMaxHealth: 30 }, { permanentMaxHealth: 31 }],
    ['card_199', 'Dusk Hunter', 60, { affinities: ['Earth', 'Fire'] }, { affinities: ['Water'] }],
  ];
  for (const [cardId, name, chance, match, miss] of instantDeathCards) {
    test(`${role} ${name} checks ${chance}% only on matching damaging physical hits`, () => {
      const f = fixture(role, { cardId }, match);
      f.reserve({ dealt: 0 })();
      f.reserve({ damageType: 'scroll' })();
      assert.deepEqual(f.checks, []);
      f.reserve()();
      assert.deepEqual(f.checks, [chance]);
      assert.equal(f.events[0].succeeded, false);
      if (miss) {
        Object.assign(f.opponent, miss);
        f.reserve()();
        assert.deepEqual(f.checks, [chance]);
        Object.assign(f.opponent, match);
      }
      f.context.checkChance = () => true;
      f.reserve()();
      assert.equal(f.deaths[0].victim, f.target);
      assert.equal(f.deaths[0].attribution.actor, f.actor.controller);
      assert.equal(f.deaths[0].attribution.cardId, cardId);
    });
  }

  test(`${role} Siege Horn tests the current Defensive form, after the creature's Hit check`, () => {
    const f = fixture(role, { cardId: 'card_46', equipment: equip('card_253') }, { permanentMaxHealth: 30 });
    const apply = f.reserve();
    f.opponent.cardId = 'card_17';
    apply();
    assert.deepEqual(f.checks, [60, 100]);
    assert.equal(f.deaths[0].attribution.equipmentInstanceId, 'copy:card_253');
    const alreadyDestroyed = fixture(role, { cardId: 'card_58', equipment: equip('card_253') }, { cardId: 'card_17' });
    alreadyDestroyed.context.checkChance = chance => { assert.equal(chance, 50); return true; };
    alreadyDestroyed.reserve()();
    assert.equal(alreadyDestroyed.deaths.length, 1);
    assert.equal(alreadyDestroyed.deaths[0].attribution.cardId, 'card_58');
  });

  test(`${role} Mad Hare uses permanent Attack and B+S, and a zero-Attack swap destroys the opponent`, () => {
    const f = fixture(role, { cardId: 'card_37' });
    f.afterCreature();
    assert.deepEqual(f.events[0].after, { attack: 45, health: 30, maxHealth: 30 });
    assert.equal(f.events[0].target, f.target);
    assert.deepEqual([f.opponent.temporaryBonusHealth, f.opponent.terrainBonusHealth], [5, 10]);
    f.opponent.permanentAttack = 0;
    f.afterCreature();
    assert.equal(f.deaths[0].victim, f.target);
    assert.equal(f.deaths[0].attribution.actor, f.actor.controller);
    assert.deepEqual(f.events.at(-1).after, { attack: 30, health: 0, maxHealth: 0 });
  });

  test(`${role} Sulfur Wisp resolves before its Spite Rune and both affect only exposed base Health`, () => {
    const f = fixture(role, { cardId: 'card_100', alive: false, equipment: equip('card_267') });
    f.onDefeat();
    assert.deepEqual(f.injuries.map(({ amount, attribution }) => [amount, attribution.cardId]), [[30, 'card_100'], [2, 'card_267']]);
    assert.equal(f.injuries[1].attribution.equipmentInstanceId, 'copy:card_267');
    assert.deepEqual([f.opponent.exposedBaseHealth, f.opponent.suppressedBaseHealth, f.opponent.temporaryBonusHealth, f.opponent.terrainBonusHealth],
      [3, 10, 5, 10]);
    const lethal = fixture(role, { cardId: 'card_100', alive: false, equipment: equip('card_267') }, { exposedBaseHealth: 25 });
    lethal.onDefeat();
    assert.equal(lethal.opponent.alive, false);
    assert.deepEqual(lethal.events.map(({ sourceCardId, amount }) => [sourceCardId, amount]), [['card_100', 25]]);
  });

  test(`${role} Oracle On defeat uses the owner draw continuation and handles empty piles`, () => {
    const f = fixture(role, { cardId: 'card_119', alive: false });
    f.onDefeat();
    assert.deepEqual(f.draws, [{ payee: role, count: 1, sourceCardId: 'card_119' }]);
    f.context.draw = () => ({ count: 0 });
    f.onDefeat();
    assert.equal(f.events.length, 1);
  });

  test(`${role} Tomb Guard gains 50 C per lap at defeat`, () => {
    const f = fixture(role, { cardId: 'card_171', alive: false });
    f.onDefeat();
    assert.equal(f.wallets[role], 220);
    f.context.lap = () => 0;
    f.onDefeat();
    assert.equal(f.events.length, 1);
  });

  test(`${role} Rootfolk counts each surviving Fire creature once at defeat`, () => {
    const f = fixture(role, { cardId: 'card_182', alive: false });
    f.context.deployed = () => [{ affinities: ['Fire'] }, { affinities: ['Fire', 'Earth'] }, { affinities: ['Water'] }];
    f.onDefeat();
    assert.equal(f.wallets[role], 140);
    f.context.deployed = () => [{ affinities: ['Earth'] }];
    f.onDefeat();
    assert.equal(f.events.length, 1);
  });

  test(`${role} Devourer increases Max Health and current Health by the actual capped delta on victory`, () => {
    const f = fixture(role, { cardId: 'card_184', permanentAttack: 98, permanentMaxHealth: 96 });
    f.onVictory();
    assert.deepEqual(f.events[0].after, { attack: 100, health: 49, maxHealth: 100 });
    f.onVictory();
    assert.equal(f.events.length, 1);
    const dead = fixture(role, { cardId: 'card_184', alive: false });
    dead.onVictory();
    assert.equal(dead.events.length, 0);
  });

  test(`${role} Burst Balloon destroys itself at victory and its living opponent at defeat`, () => {
    const f = fixture(role, { cardId: 'card_201' });
    f.onVictory();
    assert.deepEqual(f.deaths.map(({ victim }) => victim), [role]);
    f.onDefeat();
    assert.deepEqual(f.deaths.map(({ victim }) => victim), [role, f.target]);
    assert.ok(f.deaths.every(({ attribution }) => attribution.actor === f.actor.controller));
    f.onDefeat();
    assert.equal(f.deaths.length, 2);
  });

  test(`${role} Spite Mask uses frozen actual attack-stage damage and caps loss to available exposed Health`, () => {
    const f = fixture(role, { equipment: equip('card_251') }, { exposedBaseHealth: 20 });
    f.afterEquipment();
    assert.deepEqual(f.injuries.map(({ victim, amount }) => [victim, amount]), [[f.target, 27]]);
    assert.equal(f.events[0].amount, 20);
    assert.deepEqual([f.opponent.exposedBaseHealth, f.opponent.temporaryBonusHealth, f.opponent.terrainBonusHealth], [0, 5, 10]);
  });

  test(`${role} Blight Knife checks the regeneration event even if it restored no Health`, () => {
    const f = fixture(role, { equipment: equip('card_264') });
    f.opponent.exposedBaseHealth = f.opponent.permanentMaxHealth;
    f.antiRegeneration();
    assert.equal(f.deaths.length, 0);
    f.regeneration.add(f.target);
    f.antiRegeneration();
    assert.equal(f.deaths[0].victim, f.target);
    assert.equal(f.deaths[0].attribution.equipmentInstanceId, 'copy:card_264');
  });

  test(`${role} Doom Gem uses displayed Health and destroys both remaining combatants at 20`, () => {
    const f = fixture(role, { equipment: equip('card_279'), exposedBaseHealth: 6 });
    f.afterEquipment();
    assert.equal(f.deaths.length, 0);
    f.actor.exposedBaseHealth = 5;
    f.afterEquipment();
    assert.deepEqual(f.deaths.map(({ victim }) => victim), [role, f.target]);
    assert.equal(f.events.length, 1);
    assert.equal(f.events[0].effect, 'destroy-combatants');
  });

  test(`${role} Banshee self-destruction is armed and obeys suppression`, () => {
    const f = fixture(role, { cardId: 'card_58' });
    f.context.effectSuppressed = (_combatant, stage) => stage === 'creature_self_destruction';
    f.armed();
    assert.equal(f.deaths.length, 0);
    f.context.effectSuppressed = () => false;
    f.armed();
    assert.equal(f.deaths[0].victim, role);
    assert.equal(f.deaths[0].attribution.actor, f.actor.controller);
  });
}

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = validateExpansionCards(readJson('../assets/power-crystals-expansion-h.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const fresh = cardId => expandRecipe({ [cardId]: 1 })[0];

function landingBattle(visitor, invader, defender, { hand = [], drawPile = [], level = 1, element, tool, status, defenderHealth = 5 } = {}) {
  const state = createInitialState();
  const holder = visitor === 'player' ? 'rival' : 'player';
  const spaceId = 2;
  const landing = { id: 1, visitor, spaceId };
  const tile = state.territories[spaceId];
  const defendingCard = cardsById[defender];
  const invadingCard = fresh(invader);
  const defenderCard = fresh(defender);
  Object.assign(state, { activeParticipant: visitor, phase: PHASES.LANDING_DECISION, hasRolled: true,
    turnOrder: [visitor, holder], lastLanding: landing });
  Object.assign(state.participants[visitor], { position: spaceId, crystals: 600, hand: [invadingCard] });
  Object.assign(state.participants[holder], { crystals: 600, hand: tool ? [...hand, tool] : [...hand], drawPile: [...drawPile] });
  Object.assign(tile, { owner: holder, level, ...(element && { element }), creature: { instance: defenderCard, attack: defendingCard.attack,
    health: defenderHealth, maxHealth: defendingCard.maxHealth } });
  if (status) applyStatus(state, makeStatus(status.id, status.cardId, spaceId, status.self ? holder : visitor, state));
  const deployment = commitInvasion(state, visitor, landing, invadingCard.instanceId, cardsById);
  assert(deployment.ok, deployment.reason);
  const attackEquipment = commitEquipment(state, visitor, state.equipmentDecision, null, cardsById);
  assert(attackEquipment.ok, attackEquipment.reason);
  const defenseEquipment = commitEquipment(state, holder, state.equipmentDecision, tool?.instanceId ?? null, cardsById);
  assert(defenseEquipment.ok, defenseEquipment.reason);
  return { state, tile, holder, encounter: defenseEquipment.encounter, invadingCard, defenderCard };
}

for (const visitor of ['player', 'rival']) {
  test(`${visitor} pre-strike death preserves the applying controller and underlying stats through terrain`, () => {
    for (const [id, cardId, self] of [['fever', 'card_397', false], ['heavy-toll', 'card_383', true]]) {
      const { state, holder, encounter } = landingBattle(visitor, 'card_16', 'card_161', { level: 4, element: 'Earth', status: { id, cardId, self } });
      assert.equal(encounter.defender.terrainBonusHealth, 40);
      const result = completeInvasion(state, encounter, { cardsById, rng: () => assert.fail('Unexpected attack or effect roll') });
      assert(result.ok, result.reason);
      assert.equal(state.combatResult.fight.strikes.length, 0);
      assert.deepEqual(state.destructionHistory[0].source,
        { kind: 'combat-preparation', actor: self ? holder : visitor, cardId, statusId: id });
      assert.equal(state.destructionHistory[0].previousStats.health, 5);
      assert.deepEqual([state.combatResult.outcome, state.combatResult.toll], ['captured', null]);
    }
  });

  test(`${visitor} Gravestone fills its defeated opponent's hand from the current pile and follows creature defeat draws`, () => {
    for (const { defender, handSize, pileSize, drawnByTool } of [
      { defender: 'card_18', handSize: 2, pileSize: 2, drawnByTool: 2 },
      { defender: 'card_18', handSize: 3, pileSize: 5, drawnByTool: 3 },
      { defender: 'card_119', handSize: 5, pileSize: 3, drawnByTool: 0 },
    ]) {
      const hand = Array.from({ length: handSize }, () => fresh('card_16'));
      const drawPile = Array.from({ length: pileSize }, () => fresh('card_18'));
      const tool = fresh('card_319');
      const { state, holder, encounter } = landingBattle(visitor, 'card_16', defender, { hand, drawPile, tool });
      const result = completeInvasion(state, encounter, { cardsById, rng: () => assert.fail('Gravestone does not shuffle') });
      assert(result.ok && !result.awaitingDiscard, result.reason);
      const participant = state.participants[holder];
      const ownDraw = Number(defender === 'card_119');
      assert.deepEqual([participant.hand.length, participant.drawPile.length],
        [handSize + ownDraw + drawnByTool, pileSize - ownDraw - drawnByTool]);
      assert(participant.spent.includes(tool));
      assert.equal(state.combatResult.record.events.find(event => event.sourceCardId === 'card_319')?.count ?? 0, drawnByTool);
    }
  });

  test(`${visitor} invasion settles Sulfur Wisp's revenge into vacancy before land reset and toll`, () => {
    const { state, tile, encounter, invadingCard, defenderCard } = landingBattle(visitor, 'card_18', 'card_100', { level: 4 });
    const result = completeInvasion(state, encounter, { cardsById, rng: () => 0 });
    assert(result.ok, result.reason);
    const { outcome, toll, deaths, record } = state.combatResult;
    assert.deepEqual([outcome, toll, tile.owner, tile.level], ['vacant', null, null, 1]);
    assert.deepEqual(deaths.map(death => [death.instance, death.source.cardId]),
      [[defenderCard, 'card_18'], [invadingCard, 'card_100']]);
    assert.deepEqual(record.events.filter(event => ['strike', 'death_checkpoint', 'defeat_effect'].includes(event.type))
      .map(event => [event.type, event.role]), [
      ['strike', 'invader'], ['death_checkpoint', 'defender'], ['defeat_effect', 'defender'], ['death_checkpoint', 'invader'],
    ]);
  });

  test(`${visitor} invasion suspends a defeated off-turn Oracle for its controller's overflow decision`, () => {
    const hand = Array.from({ length: 6 }, () => fresh('card_16'));
    const drawn = fresh('card_18');
    const { state, tile, holder, encounter, defenderCard } = landingBattle(visitor, 'card_16', 'card_119', { hand, drawPile: [drawn] });
    const drawOptions = { cardsById, rng: () => 0 };
    assert(completeInvasion(state, encounter, drawOptions).awaitingDiscard);
    assert.deepEqual([state.phase, state.pendingDiscard.actor, state.pendingDiscard.drawId], [PHASES.DRAW, holder, drawn.instanceId]);
    assert.equal(state.combatEncounter, encounter);
    assert.equal(state.battleHistory.length, 0);
    assert.equal(tile.creature.instance, defenderCard);
    assert(!discardCard(state, visitor, hand[0].instanceId, drawn.instanceId).ok);
    assert(discardCard(state, holder, hand[0].instanceId, drawn.instanceId).ok);
    assert(completeInvasion(state, encounter, drawOptions).ok);
    assert.deepEqual([state.combatResult.outcome, state.combatResult.toll, state.battleHistory.length, tile.owner],
      ['captured', null, 1, visitor]);
    assert.equal(state.participants[holder].hand.filter(card => card === drawn).length, 1);
    assert.deepEqual(state.combatResult.record.events.filter(event => event.effect === 'draw').map(event => event.sourceCardId), ['card_119']);
    assert(!completeInvasion(state, encounter, drawOptions).ok);
  });
}

test('ordered chance forecasts resolve only reached events and use no live match randomness', () => {
  const encounter = { level: 1,
    invader: fighter('invader', { cardId: 'card_46', attackCount: 1, combatAttack: 2 }),
    defender: fighter('defender', { permanentMaxHealth: 30, combatAttack: 0, attackCount: 1 }),
  };
  const original = structuredClone(encounter);
  const forecasts = [...combatChanceOutcomes(checkChance => resolveCombat(encounter, {
    checkChance, rng: () => assert.fail('Forecast must not sample live RNG'),
  }))];
  assert.deepEqual(forecasts.map(({ probability, result }) => [probability, result.defender.alive]), [[0.6, false], [0.4, true]]);
  assert.deepEqual(encounter, original);
  const { attackTotals } = forecasts[0].result;
  assert.deepEqual(attackTotals.invader.outgoing, { physical: 2, scroll: 0, reflection: 0, recoil: 0 });
  assert.equal(attackTotals.defender.received.physical, 2);
  assert(Object.isFrozen(attackTotals.invader.outgoing));
});
