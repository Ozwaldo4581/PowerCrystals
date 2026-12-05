import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createInitialState } from '../state.js';
import { expandRecipe } from '../opening-deal.js';
import { destroyBoardCreature, recordCreatureDestruction, resetDestructionCount } from '../destruction.js';
import { ABILITY, combatTerritory, describeLandingCombat, hasAbility, prepareCombat, resolveCombat, settleCombat } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { chooseTurnOrder, commitEquipment, commitInvasion, commitRoll, commitSpell, completeInvasion, passSpell,
  processArrival, stepMovement, HAND_LIMIT } from '../rules.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const cards = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', '../assets/power-crystals-expansion-a.json',
  '../assets/power-crystals-expansion-b.json', '../assets/power-crystals-expansion-c.json']
  .flatMap(path => read(path).cards.map(card => [card.id, card])));

const PLAYER = 'player';
const RIVAL = 'rival';
const other = actor => actor === PLAYER ? RIVAL : PLAYER;
const noRng = () => { throw new Error('This effect does not sample random outcomes'); };
const slot = id => expandRecipe({ [id]: 1 })[0];

function give(s, owner, cardId) {
  const copy = slot(cardId);
  s.participants[owner].hand.push(copy);
  return copy;
}

function deploy(s, spaceId, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: slot(cardId), attack, health, maxHealth, ...stats };
  Object.assign(s.territories[spaceId], { creature, owner });
  return creature;
}

function matchup(s, attackerId, spaceId = 1, actor = PLAYER) {
  return describeLandingCombat(s, { id: 7, visitor: actor, spaceId }, slot(attackerId), cards[attackerId], cards);
}

function chooseGear(s, owner, fighterId, item) {
  const quote = checkEquipment(s.participants[owner], fighterId, item.instanceId, cards);
  assert(quote.ok, quote.reason);
  s.participants[owner].hand = s.participants[owner].hand.filter(copy => copy !== item);
  return quote.equipment;
}

function liveInvade(actor, creatureId, gearId, opponentCard = 'card_18', { rng = noRng, pile = [] } = {}) {
  const s = createInitialState();
  const invader = give(s, actor, creatureId);
  const gear = give(s, actor, gearId);
  s.participants[actor].drawPile = [...pile];
  deploy(s, 1, other(actor), opponentCard);
  chooseTurnOrder(s, () => actor === PLAYER ? 0 : .8);
  assert(passSpell(s, actor).ok);
  assert(commitRoll(s, actor, () => 0).ok);
  assert(stepMovement(s).ok);
  assert(commitInvasion(s, actor, s.lastLanding, invader.instanceId, cards).ok);
  assert(commitEquipment(s, actor, s.equipmentDecision, gear.instanceId, cards, noRng).ok);
  assert(commitEquipment(s, other(actor), s.equipmentDecision, null, cards, noRng).ok);
  assert(completeInvasion(s, s.combatEncounter, { rng }).ok);
  return { s, gear, invader };
}

test('Destruction preserves event provenance and historical identities across shared-count reset', () => {
  const s = createInitialState();
  const creature = deploy(s, 1, RIVAL, 'card_16', { attack: 45, health: 8 });
  const land = s.territories[1];
  land.level = 5;
  land.status = 'test';
  s.commandSpaces = [1, 3];
  const source = { kind: 'spell', actor: PLAYER, cardId: 'card_333' };
  const death = destroyBoardCreature(s, 1, source);
  assert.deepEqual(death.source, source);
  assert.deepEqual(death.previousStats, { attack: 45, health: 8, maxHealth: 40 });
  assert.equal(death.cardId, creature.instance.cardId);
  assert.equal(death.instance, creature.instance);
  assert.deepEqual([land.level, land.owner, land.creature, land.status, land.element], [1, null, null, undefined, 'Fire']);
  assert.deepEqual(s.commandSpaces, [3]);
  assert.equal(destroyBoardCreature(s, 1, source), null);
  assert.equal(s.destructionCount, 1);
  assert.equal(resetDestructionCount(s), 1);
  assert.deepEqual([s.destructionCount, s.destructionHistory.length, s.creatureDeaths.length], [0, 1, 1]);
  assert.equal(recordCreatureDestruction(s, s.creatureDeaths[0], { source, previousStats: death.previousStats }), null);
  assert.equal(s.destructionCount, 0);
});

test('Combat provenance identifies the lethal strike and records the permanent Health immediately before that hit', () => {
  const s = createInitialState();
  const defender = deploy(s, 1, RIVAL, 'card_16', { health: 50, maxHealth: 50 });
  const sword = give(s, PLAYER, 'card_288');
  const battle = matchup(s, 'card_232');
  const encounter = prepareCombat(battle, { invader: chooseGear(s, PLAYER, 'card_232', sword) });
  const fight = resolveCombat(encounter);
  assert.equal(fight.strikes.length, 2);
  assert.equal(settleCombat(s, encounter, fight, HAND_LIMIT, noRng).outcome, 'captured');
  const [death] = s.destructionHistory;
  assert.deepEqual(death.source, { kind: 'combat-strike', actor: PLAYER, cardId: 'card_232',
    instanceId: battle.invader.instanceId, equipmentCardId: 'card_288', attackType: 'physical', attempt: 2 });
  assert.deepEqual(death.previousStats, { attack: 40, health: 10, maxHealth: 50 });
  assert.equal(death.instance, defender.instance);
  assert.equal(s.destructionCount, 1);
});

test('Grave Lily and Soul Eater read one setup count, and Ash Tribute resets the live count only', () => {
  const s = createInitialState();
  chooseTurnOrder(s, () => 0);
  for (const id of [1, 2, 3]) {
    deploy(s, id, RIVAL, 'card_16');
    destroyBoardCreature(s, id, { actor: PLAYER, cardId: 'card_409' });
  }
  const lily = deploy(s, 4, RIVAL, 'card_106');
  const beforeReset = matchup(s, 'card_224', 4);
  const tribute = give(s, PLAYER, 'card_398');
  assert(commitSpell(s, PLAYER, tribute.instanceId, PLAYER, cards).ok);
  assert.equal(s.participants.player.crystals, 250);
  assert.deepEqual([s.destructionCount, s.destructionHistory.length], [0, 3]);
  const prepared = prepareCombat(beforeReset);
  assert.deepEqual([prepared.invader.combatAttack, prepared.defender.exposedBaseHealth, prepared.defender.suppressedBaseHealth], [35, 15, 35]);
  assert.equal(lily.health, 50);
  const afterReset = prepareCombat(matchup(s, 'card_224', 4));
  assert.equal(afterReset.invader.combatAttack, 20);
  assert.equal(afterReset.defender.alive, false);
  const fight = resolveCombat(afterReset);
  assert.deepEqual(fight.strikes, []);
  settleCombat(s, afterReset, fight, HAND_LIMIT, noRng);
  const last = s.destructionHistory.at(-1);
  assert.equal(last.instance, lily.instance);
  assert.deepEqual(last.source, { kind: 'combat-preparation', actor: RIVAL, cardId: 'card_106', instanceId: lily.instance.instanceId });
  assert.equal(s.destructionCount, 1);
});

for (const actor of [PLAYER, RIVAL]) {
  test(`${actor} Stone Figure is Defensive and skips lap Health recovery while Lion Drake grows only on paid laps`, () => {
    const s = createInitialState();
    const figure = deploy(s, 1, actor, 'card_52', { health: 10 });
    const lion = deploy(s, 2, actor, 'card_69', { health: 10, attack: 95 });
    const enemy = deploy(s, 3, other(actor), 'card_69', { health: 10 });
    const participant = s.participants[actor];
    assert(hasAbility(figure.instance.cardId, ABILITY.DEFENSIVE));
    processArrival(s, actor, 0);
    assert.deepEqual([participant.lapsCompleted, lion.attack, figure.health, lion.health], [0, 95, 10, 10]);
    participant.checkpoints.A = participant.checkpoints.B = true;
    processArrival(s, actor, 0);
    assert.deepEqual([participant.lapsCompleted, lion.attack, figure.health, lion.health, enemy.attack, enemy.health], [1, 100, 10, 20, 30, 10]);
    lion.attack = 110;
    participant.checkpoints.A = participant.checkpoints.B = true;
    processArrival(s, actor, 0);
    assert.equal(lion.attack, 110);
    assert.equal(prepareCombat(matchup(s, 'card_69')).invader.initiative, 1);
  });
}

test('Blood Slime adds the capped actual growth to persistent current Health and still gets full temporary assist stats', () => {
  const s = createInitialState();
  const slime = deploy(s, 1, RIVAL, 'card_111', { health: 10, maxHealth: 95 });
  const assist = give(s, RIVAL, 'card_16');
  const creatureEquipment = give(s, RIVAL, 'card_35');
  const battle = matchup(s, 'card_52');
  const supporting = chooseGear(s, RIVAL, 'card_111', assist);
  const encounter = prepareCombat(battle, { defender: supporting });
  assert(supporting.assist);
  assert.equal(encounter.defender.beforeCombatMaxHealthIncrease, 5);
  assert.deepEqual([encounter.defender.permanentCurrentHealth, encounter.defender.permanentMaxHealth,
    encounter.defender.temporaryBonusHealth, encounter.defender.combatAttack], [15, 100, 40, 60]);
  assert.deepEqual([slime.health, slime.maxHealth], [10, 95]);
  const alternative = prepareCombat(battle, { defender: chooseGear(s, RIVAL, 'card_111', creatureEquipment) });
  assert.equal(alternative.defender.permanentMaxHealth, 95);
  const fight = resolveCombat(encounter);
  assert.equal(combatTerritory(s.territories[1], fight).creature.maxHealth, 100);
  settleCombat(s, encounter, fight, HAND_LIMIT, noRng);
  assert.deepEqual([slime.health, slime.maxHealth, slime.attack], [15, 100, 20]);
  assert(!s.destructionHistory.some(death => death.instance === assist));
});

for (const [id, name] of [['card_258', 'Returning Disc'], ['card_310', 'Echo Scroll']]) {
  test(`${name} returns the paid instance to either surviving wearer's hand`, () => {
    for (const actor of [PLAYER, RIVAL]) {
      const pile = [slot('card_349'), slot('card_72')];
      const { s, gear } = liveInvade(actor, 'card_196', id, 'card_18', { pile });
      assert.equal(s.combatResult.outcome, 'captured');
      assert(s.participants[actor].hand.includes(gear));
      assert(!s.participants[actor].spent.includes(gear));
      assert.deepEqual(s.participants[actor].drawPile, pile);
      assert.equal(s.participants[actor].crystals, 200 - cards.card_196.costCrystals - cards[id].costCrystals);
      assert.equal(s.combatResult.record.events.find(event => event.type === 'settlement').equipmentReturns[0].to, 'hand');
    }
  });
}

test('Returning equipment is spent at a full hand and a defeated wearer gets no return', () => {
  const s = createInitialState();
  deploy(s, 1, RIVAL, 'card_52');
  const disc = give(s, PLAYER, 'card_258');
  const battle = matchup(s, 'card_18');
  const encounter = prepareCombat(battle, { invader: chooseGear(s, PLAYER, 'card_18', disc) });
  for (let i = 0; i < HAND_LIMIT; i++) give(s, PLAYER, 'card_18');
  assert.equal(settleCombat(s, encounter, resolveCombat(encounter), HAND_LIMIT, noRng).equipmentReturns[0].to, 'spent');
  assert.equal(s.participants.player.spent[0], disc);
  const loser = liveInvade(PLAYER, 'card_94', 'card_310', 'card_208');
  assert.equal(loser.s.combatResult.outcome, 'defended');
  assert.equal(loser.s.participants.player.spent.filter(card => card === loser.gear).length, 1);
  assert(!loser.s.participants.player.hand.includes(loser.gear));
});

test('Centaur Archer inserts its own surviving item in any legal pile gap, with one authoritative sample', () => {
  for (let index = 0; index < 3; index++) {
    const pile = [slot('card_16'), slot('card_18')];
    const expected = [...pile];
    let calls = 0;
    const { s, gear } = liveInvade(RIVAL, 'card_196', 'card_288', 'card_18', { pile,
      rng: () => { calls++; return (index + .5) / 3; } });
    expected.splice(index, 0, gear);
    assert.deepEqual(s.participants.rival.drawPile, expected);
    assert.equal(calls, 1);
    assert.equal(s.combatResult.equipmentReturns[0].to, 'deck');
    assert(!s.participants.rival.spent.includes(gear));
  }
  const usingCreatureEquipment = liveInvade(PLAYER, 'card_196', 'card_35');
  assert.deepEqual(usingCreatureEquipment.s.combatResult.equipmentReturns, []);
  assert.equal(usingCreatureEquipment.s.participants.player.spent[0], usingCreatureEquipment.gear);
});
