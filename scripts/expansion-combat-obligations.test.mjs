import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { prepareCombat, resolveCombat } from '../combat.js';
import { CONFIG } from '../config.js';
import { landingToll } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, commitEquipment, commitInvasion, completeInvasion, discardCard, endTurn,
  finishBoardActions, liquidateTerritory, passSpell, previewLiquidation } from '../rules.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const cardsById = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', ...Array.from('abcdefgk', wave =>
  `../assets/power-crystals-expansion-${wave}.json`)].flatMap(path => read(path).cards.map(card => [card.id, card])));
const fresh = cardId => expandRecipe({ [cardId]: 1 })[0];
const noSample = () => { throw new Error('This combat fixture has no random outcomes'); };
const otherSide = actor => actor === 'player' ? 'rival' : 'player';
const options = { cardsById, rng: noSample };
const paidImmunity = { costPerPoint: 2, source: { name: 'Paid protection fixture', cardId: 'card_450', controller: 'player' } };
const spaceId = 2;

function commitBattle(actor = 'player', { invaderId = 'card_16', defenderId = 'card_161', level = 2,
  defenderStats, invaderEquipment, defenderEquipment, finalTurn = false } = {}) {
  const state = createInitialState();
  const other = otherSide(actor);
  const invader = state.participants[actor], defender = state.participants[other];
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING_DECISION, lastLanding: landing, hasRolled: true,
    turnOrder: finalTurn ? [other, actor] : [actor, other], turnIndex: finalTurn ? 1 : 0,
    round: finalTurn ? CONFIG.roundLimit : 1 });
  invader.position = spaceId;
  invader.crystals = defender.crystals = 400;
  const advancing = fresh(invaderId), defending = fresh(defenderId);
  const { attack, health, maxHealth } = cardsById[defenderId];
  const tile = Object.assign(state.territories[spaceId], { owner: other, level,
    creature: { instance: defending, attack, health, maxHealth, ...defenderStats } });
  invader.hand.push(advancing);
  const invaderItem = invaderEquipment && fresh(invaderEquipment);
  const defenderItem = defenderEquipment && fresh(defenderEquipment);
  if (invaderItem) invader.hand.push(invaderItem);
  if (defenderItem) defender.hand.push(defenderItem);
  const invasion = commitInvasion(state, actor, landing, advancing.instanceId, cardsById);
  assert(invasion.ok, invasion.reason);
  const picked = commitEquipment(state, actor, state.equipmentDecision, invaderItem?.instanceId ?? null, cardsById, noSample);
  assert(picked.ok, picked.reason);
  const revealed = commitEquipment(state, other, state.equipmentDecision, defenderItem?.instanceId ?? null, cardsById, noSample);
  assert(revealed.ok, revealed.reason);
  return { state, tile, invader, defender, defending, battle: invasion.battle, encounter: revealed.encounter };
}

function fixtureEncounter(fixture, invaderEffects = {}, defenderEffects = {}) {
  const { state, encounter } = fixture;
  const prepared = { ...encounter, invader: { ...encounter.invader, ...invaderEffects },
    defender: { ...encounter.defender, ...defenderEffects } };
  state.combatEncounter = prepared;
  return prepared;
}

test('Each qualifying paid-immunity strike creates a frozen obligation with its own provenance and prevents Hit effects', () => {
  const fixture = commitBattle('rival', { invaderId: 'card_116', invaderEquipment: 'card_320' });
  const encounter = fixtureEncounter(fixture, {}, { paidImmunity });
  const before = Object.values(fixture.state.participants).map(participant => participant.crystals);
  let handEffects = 0;
  const fight = resolveCombat(encounter, { applyHandEffect: () => { handEffects++; } });
  const strikes = fight.strikes.filter(strike => strike.role === 'invader');
  assert.equal(strikes.length, 2);
  assert.equal(handEffects, 0);
  assert(strikes.every(strike => strike.damageType === 'physical' && strike.dealt === 0 && strike.outgoing > 0));
  assert.deepEqual(fight.obligations.map(({ kind, debtor, creditor, amount, trigger, source }) => ({
    kind, debtor, creditor, amount, attempt: trigger.attempt, location: trigger.spaceId, controller: source.controller, cardId: source.cardId,
  })), strikes.map(({ attempt, outgoing }) => ({ kind: 'combat-immunity', debtor: 'player', creditor: null,
    amount: outgoing * 2, attempt, location: spaceId, controller: 'player', cardId: 'card_450' })));
  assert(fight.obligations.every(debt => Object.isFrozen(debt) && Object.isFrozen(debt.source) && Object.isFrozen(debt.trigger)));
  assert.deepEqual(Object.values(fixture.state.participants).map(participant => participant.crystals), before);
  assert.equal(fixture.state.pendingObligations.length, 0);
});

for (const [reason, invaderId, defenderId, invaderEquipment, defenderEquipment] of [
  ['free immunity', 'card_16', 'card_161', null, 'card_278'],
  ['absorption', 'card_94', 'card_97', null, null],
  ['scroll attack', 'card_16', 'card_161', 'card_274', null],
  ['zero outgoing damage', 'card_10', 'card_161', null, null],
]) {
  test(`Paid immunity creates no charge for ${reason}`, () => {
    const fixture = commitBattle('player', { invaderId, defenderId, invaderEquipment, defenderEquipment });
    const fight = resolveCombat(fixtureEncounter(fixture, {}, { paidImmunity }));
    const strike = fight.strikes.find(event => event.role === 'invader');
    assert(strike);
    if (reason === 'free immunity') assert(strike.immunity);
    else if (reason === 'absorption') assert(strike.absorbed > 0);
    else if (reason === 'scroll attack') assert.equal(strike.damageType, 'scroll');
    else assert.equal(strike.outgoing, 0);
    assert.equal(strike.paidImmunity, undefined);
    assert.equal(fight.obligations, undefined);
  });
}

for (const actor of ['player', 'rival']) {
  test(`${actor} equipment destruction survives an off-turn Merman discard continuation exactly once`, () => {
    const { state, defender, encounter } = commitBattle(actor, { invaderId: 'card_204', defenderId: 'card_145',
      defenderEquipment: 'card_258' });
    const item = encounter.originalEquipment.defender.instance;
    assert.equal(encounter.defender.equipment, null);
    assert.deepEqual(defender.spent, [item]);
    const drawn = fresh('card_19');
    defender.hand.push(...expandRecipe({ card_16: HAND_LIMIT }));
    defender.drawPile = [drawn];

    const interrupted = completeInvasion(state, encounter, options);
    assert(interrupted.ok && interrupted.awaitingDiscard);
    assert.equal(state.phase, PHASES.DRAW);
    assert.equal(state.pendingDiscard.actor, defender.id);
    assert.equal(state.pendingDiscard.resumePhase, PHASES.COMBAT);
    assert.equal(state.combatEncounter, encounter);
    assert.equal(state.battleHistory.length, 0);
    assert.deepEqual(defender.spent, [item]);
    assert.equal(completeInvasion(state, encounter, options).ok, false);

    assert(discardCard(state, defender.id, drawn.instanceId, drawn.instanceId).ok);
    assert(completeInvasion(state, encounter, options).ok);
    const { record, equipmentReturns } = state.combatResult;
    assert.equal(state.battleHistory.length, 1);
    assert.deepEqual(equipmentReturns, []);
    assert.deepEqual(defender.spent, [item, drawn]);
    assert.deepEqual(record.events.filter(event => event.type === 'equipment_conflict' || event.effect === 'draw')
      .map(event => [event.type, event.outcome ?? event.effect]), [['equipment_conflict', 'destroyed'], ['after_combat', 'draw']]);
    assert.equal(record.events.find(event => event.type === 'settlement').equipmentConsumptions.length, 1);
    assert.equal(completeInvasion(state, encounter, options).ok, false);
  });

  test(`${actor} paid equipment response follows a stolen copy and bills its current controller`, () => {
    const { state, battle, invader, defender, encounter } = commitBattle(actor, {
      defenderId: 'card_53', invaderEquipment: 'card_258',
    });
    const item = encounter.originalEquipment.invader;
    const eligible = { ...item, paidImmunity: { costPerPoint: 2 } };
    const prepared = prepareCombat(battle, { invader: eligible });
    assert.equal(prepared.invader.equipment, null);
    assert.equal(prepared.defender.equipment, eligible);
    assert.equal(invader.crystals, 400 - cardsById.card_16.costCrystals - item.cost);
    assert.equal(defender.crystals, 400);

    state.combatEncounter = prepared;
    const completed = completeInvasion(state, prepared, options);
    assert(completed.ok && !completed.blocked);
    const { fight, record, toll } = state.combatResult;
    const attack = fight.strikes.find(strike => strike.role === 'invader');
    const amount = 2 * attack.outgoing;
    assert.equal(attack.dealt, 0);
    assert.equal(fight.obligations.length, 1);
    const [{ debtor, source }] = fight.obligations;
    assert.deepEqual({ debtor, ...source }, { debtor: defender.id, kind: 'equipment', controller: defender.id,
      cardId: item.instance.cardId, instanceId: item.instance.instanceId, name: item.instance.cardId, spaceId });
    assert.equal(record.events.find(event => event.type === 'combat_obligation').paid, amount);
    assert.equal(defender.crystals, 400 - amount + toll);
  });

  test(`${actor} invasion settles both debtors and a frozen toll after the defending creditor liquidates its final territory`, () => {
    const fixture = commitBattle(actor);
    const { state, tile, invader, defender, defending } = fixture;
    invader.crystals = 400;
    defender.crystals = 0;
    const encounter = fixtureEncounter(fixture, { afterCombatPayments: [{ amount: 17, creditorRole: 'defender' }] }, { paidImmunity });
    const expectedToll = landingToll(state, actor, spaceId);
    const completed = completeInvasion(state, encounter, options);
    assert(completed.ok && completed.blocked);
    const result = state.combatResult;
    assert.equal(result.outcome, 'retreat');
    const protection = result.fight.obligations[0];
    assert.equal(state.tollObligation.amount, protection.amount);
    assert.equal(state.tollObligation.debtor, defender.id);
    assert.deepEqual(state.pendingObligations.map(debt => [debt.kind, debt.debtor, debt.creditor, debt.amount]), [
      ['post-combat', invader.id, defender.id, 17], ['toll', invader.id, defender.id, expectedToll],
    ]);
    assert.equal(result.record.events.find(event => event.type === 'landing_toll').status, 'queued');
    assert.deepEqual(result.record.events.filter(event => event.type === 'combat_obligation').map(event => [event.obligation.kind, event.status]),
      [['combat-immunity', 'pending'], ['post-combat', 'queued']]);
    assert(!previewLiquidation(state, defender.id, spaceId).ok);
    assert(!endTurn(state, actor, options).ok);
    assert(acknowledgeCombat(state, result));
    assert(!acknowledgeCombat(state, result));
    const release = previewLiquidation(state, defender.id, spaceId);
    assert(release.ok);
    assert(liquidateTerritory(state, defender.id, release, options).ok);
    assert(!liquidateTerritory(state, defender.id, release, options).ok);
    assert(!completeInvasion(state, encounter, options).ok);
    assert.equal(invader.crystals, 400 - 17 - expectedToll);
    assert.equal(defender.crystals, release.proceeds - protection.amount + 17 + expectedToll);
    assert.equal(state.tollObligation.amount, expectedToll);
    assert.equal(state.tollObligation.status, 'paid');
    assert.equal(tile.owner, null);
    assert(defender.spent.includes(defending));
    assert.equal(state.destructionCount, 0);
    assert.equal(state.battleHistory.length, 1);
    assert.equal(result.record.events.find(event => event.type === 'settlement').occupant.instanceId, defending.instanceId);
    assert.equal(state.phase, PHASES.LANDING);
    assert.equal(state.activeParticipant, actor);
  });
}

test('A zero toll is recorded as paid at settlement without moving crystals', () => {
  const fixture = commitBattle('player', { defenderStats: { health: 100, maxHealth: 100 } });
  const { state, invader, defender, tile, encounter } = fixture;
  tile.status = makeStatus('sleep', 'card_338', spaceId, invader.id, state);
  const prepared = { ...encounter, territoryStatus: tile.status };
  state.combatEncounter = prepared;
  const before = [invader.crystals, defender.crystals];
  const completed = completeInvasion(state, prepared, options);
  assert(completed.ok && !completed.blocked);
  assert.equal(completed.toll, 0);
  const { amount, status, paid, remaining } = state.combatResult.record.events.find(event => event.type === 'landing_toll');
  assert.deepEqual({ amount, status, paid, remaining }, { amount: 0, status: 'paid', paid: 0, remaining: 0 });
  assert.deepEqual([invader.crystals, defender.crystals], before);
});

test('An off-turn defender can recover from combat bankruptcy and still receive the later frozen toll', () => {
  const fixture = commitBattle('player', { level: 1 });
  const { state, invader, defender, tile } = fixture;
  defender.crystals = 0;
  defender.position = 8;
  defender.direction = 'counterclockwise';
  defender.checkpoints.B = true;
  const encounter = fixtureEncounter(fixture, {}, { paidImmunity: { ...paidImmunity, costPerPoint: 10 } });
  const toll = landingToll(state, invader.id, spaceId);
  const completed = completeInvasion(state, encounter, options);
  assert(completed.ok && completed.blocked);
  const result = state.combatResult;
  const fee = result.fight.obligations[0].amount;
  assert(acknowledgeCombat(state, result));
  const release = previewLiquidation(state, defender.id, spaceId);
  assert(release.ok && release.bankrupt);
  const resolution = liquidateTerritory(state, defender.id, release, options);
  assert(resolution.ok && !resolution.blocked && !resolution.turnEnded);
  assert.deepEqual(resolution.bankruptcy, { paid: release.proceeds, forgiven: fee - release.proceeds });
  assert.equal(tile.owner, null);
  assert.deepEqual([defender.crystals, defender.position, defender.direction, defender.checkpoints.B],
    [CONFIG.startingCrystals + toll, 0, 'clockwise', false]);
  assert.equal(state.activeParticipant, invader.id);
  assert.equal(state.destructionCount, 0);
  assert(finishBoardActions(state, invader.id).ok);
  assert(passSpell(state, invader.id).ok);
  assert(endTurn(state, invader.id, options).ok);
  assert.equal(state.activeParticipant, defender.id);
});

test('Creature and equipment payments follow their existing invader-first after-combat windows', () => {
  const fixture = commitBattle('player', { invaderEquipment: 'card_258', defenderEquipment: 'card_258',
    defenderStats: { attack: 0, health: 100, maxHealth: 100 } });
  const { encounter } = fixture;
  const prepared = fixtureEncounter(fixture, { afterCombatPayments: [{ amount: 10 }],
    equipment: { ...encounter.invader.equipment, afterCombatPayments: [{ amount: 30 }] } }, { afterCombatPayments: [{ amount: 20 }],
    equipment: { ...encounter.defender.equipment, afterCombatPayments: [{ amount: 40 }] } });
  const fight = resolveCombat(prepared);
  assert.deepEqual(fight.obligations.map(({ trigger, amount, source }) => [trigger.stage, trigger.role, amount, source.cardId]), [
    ['creature', 'invader', 10, 'card_16'], ['creature', 'defender', 20, 'card_161'],
    ['equipment', 'invader', 30, 'card_258'], ['equipment', 'defender', 40, 'card_258'],
  ]);
});

test('An active bankruptcy after a Quick capture cancels the grant when releasing the captured land', () => {
  const fixture = commitBattle('player', { invaderId: 'card_62', defenderId: 'card_10', level: 1 });
  const { state, invader, tile } = fixture;
  invader.crystals = 0;
  const encounter = fixtureEncounter(fixture, { afterCombatPayments: [{ amount: 180 }] });
  const completed = completeInvasion(state, encounter, options);
  assert(completed.ok && completed.blocked);
  const result = state.combatResult;
  assert.equal(result.outcome, 'captured');
  assert.equal(state.quickAction.spaceId, spaceId);
  assert.equal(state.destructionCount, 1);
  assert(acknowledgeCombat(state, result));
  const released = liquidateTerritory(state, 'player', previewLiquidation(state, 'player', spaceId), options);
  assert.deepEqual(released.bankruptcy, { paid: 100, forgiven: 80 });
  assert(released.turnEnded);
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.quickAction, null);
  assert.equal(invader.crystals, CONFIG.startingCrystals);
  assert.equal(tile.owner, null);
  assert.equal(state.destructionCount, 1);
  assert.deepEqual(state.log.filter(entry => entry.quickActionEvent).map(entry => entry.quickActionEvent), ['granted', 'cancelled']);
  assert.equal(state.log.filter(entry => entry.kind === 'end').length, 1);
});

test('Round-limit scoring waits for the final combat acknowledgment after active bankruptcy and its remaining obligations', () => {
  const fixture = commitBattle('rival', { finalTurn: true });
  const { state, invader, defender } = fixture;
  invader.crystals = 4;
  invader.checkpoints.A = true;
  invader.direction = 'counterclockwise';
  invader.statuses = [makeStatus('spell-guard', 'card_329', invader.id, defender.id, state)];
  const encounter = fixtureEncounter(fixture, {}, { paidImmunity, afterCombatPayments: [
    { amount: 250, debtorRole: 'invader' }, { amount: 31, debtorRole: 'invader', creditorRole: 'defender' },
  ] });
  const beforeDefender = defender.crystals;
  const toll = landingToll(state, invader.id, spaceId);
  const completed = completeInvasion(state, encounter, options);
  assert(completed.ok && completed.turnEnded && completed.finishFinalTurn);
  const result = state.combatResult;
  assert.deepEqual(completed.bankruptcy, { paid: 4, forgiven: 246 });
  assert.equal(state.matchResult, null);
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.pendingObligations.length, 0);
  assert.deepEqual([invader.position, invader.crystals, invader.direction, invader.statuses, invader.checkpoints.A],
    [0, CONFIG.startingCrystals - 31 - toll, 'clockwise', [], false]);
  assert.equal(defender.crystals, beforeDefender - result.fight.obligations[0].amount + 31 + toll);
  assert.deepEqual(result.record.events.filter(event => event.type === 'combat_obligation').map(event => event.status),
    ['paid', 'bankruptcy', 'paid']);
  assert.equal(result.record.events.find(event => event.type === 'landing_toll').status, 'paid');
  assert(acknowledgeCombat(state, result));
  assert(!acknowledgeCombat(state, result));
  assert.equal(state.matchResult.reason, 'round-limit');
  assert.equal(state.matchResult.winner, 'player');
  assert.equal(state.log.filter(entry => entry.kind === 'end').length, 1);
  assert.equal(state.battleHistory.length, 1);
});
