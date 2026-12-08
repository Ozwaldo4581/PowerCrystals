import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION } from '../config.js';
import { catalog } from '../multiplayer/catalog.js';
import { decodeMatchState, encodeMatchState } from '../multiplayer/engine-state.js';
import { projectMatch } from '../multiplayer/projection.js';
import { applyMatchAction } from '../multiplayer/runtime.js';
import { PHASES, acknowledgeCombat, canEndTurn, checkActivatedAbility, checkInvasion, checkSummon, chooseTurnOrder, commandSpacesFor, commitAttachment,
  commitEquipment, commitInvasion, commitPrivatePileChoice, commitSpell, completeInvasion, declineQuickAction, endTurn,
  executeTerritoryCommand, getPrivatePileDecision, liquidateTerritory, passPostMovement, previewLiquidation, previewSpell,
  previewTerritoryCommand, summonCreature } from '../rules.js';
import { createMatchCard } from '../opening-deal.js';
import { createInitialState } from '../state.js';
import { creatureReadinessReason } from '../turn-allowances.js';
import { transformBoardCreature } from '../creature-transformations.js';
import { quoteAttachment } from '../attachments.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';

const { cardsById: cards } = catalog;
const actor = 'player';
const opponent = 'rival';
const noRandom = () => assert.fail('This operation must not use match randomness.');
const upgrade = (spaceId, target = 2) => ({ kind: 'improve', spaceId, target });

function fixture(rulesVersion = PHASE_40_RULES_VERSION) {
  const state = createInitialState({ rulesVersion, postMovementActions: true });
  chooseTurnOrder(state, () => 0);
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [1, 2] });
  Object.assign(state.participants[actor], { position: 2, crystals: 1900 });
  return state;
}

function give(state, player, id) {
  const copy = createMatchCard(id, state);
  state.participants[player].hand.push(copy);
  return copy.instanceId;
}

function deploy(state, player, spaceId, id, stats = {}) {
  const { attack, health, maxHealth } = cards[id];
  const creature = { instance: createMatchCard(id, state), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner: player, creature });
  return creature;
}

function cast(state, sourceId, target = actor, discardInstanceIds) {
  const quote = previewSpell(state, actor, sourceId, target, cards, discardInstanceIds);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, actor, sourceId, target, cards, quote, { rng: noRandom, discardInstanceIds });
  assert(result.ok, result.reason);
  return result;
}

function command(state, action) {
  const quote = previewTerritoryCommand(state, actor, action, cards);
  assert(quote.ok, quote.reason);
  const result = executeTerritoryCommand(state, actor, action, cards, { expected: quote, rng: noRandom });
  assert(result.ok, result.reason);
  return result;
}

function endOptionalTurn(state, controller) {
  state.phase = PHASES.POST_MOVE;
  if (!canEndTurn(state, controller, cards)) assert(passPostMovement(state, controller, cards).ok);
  assert(endTurn(state, controller, { cardsById: cards }).ok);
}

for (const order of [
  ['summon', 'equipment', 'territory', 'spell'],
  ['territory', 'spell', 'equipment', 'summon'],
]) {
  test(`Phase 40 spends each allowance once in order ${order.join(', ')}`, () => {
    const state = fixture();
    deploy(state, actor, 1, 'card_16');
    const creature = give(state, actor, 'card_207');
    const otherCreature = give(state, actor, 'card_18');
    const item = give(state, actor, 'card_253');
    const otherItem = give(state, actor, 'card_249');
    const spell = give(state, actor, 'card_410');
    const otherSpell = give(state, actor, 'card_410');
    const bearer = order[0] === 'summon' ? 2 : 1;
    const steps = {
      summon() {
        const committed = summonCreature(state, actor, creature, cards);
        assert(committed.ok, committed.reason);
        assert.match(summonCreature(state, actor, otherCreature, cards).reason, /already been used/);
      },
      equipment() {
        const quote = quoteAttachment(state, actor, bearer, item, cards);
        assert(quote.ok, quote.reason);
        assert.equal(state.turnAllowances.equipment, false);
        assert(commitAttachment(state, actor, bearer, item, cards, quote).ok);
        assert.match(commitAttachment(state, actor, bearer, otherItem, cards).reason, /already been used/);
      },
      territory() {
        assert(previewTerritoryCommand(state, actor, upgrade(1), cards).ok);
        assert.equal(state.turnAllowances.territory, false);
        command(state, upgrade(1));
        assert.match(executeTerritoryCommand(state, actor, upgrade(1, 3), cards).reason, /already been used/);
      },
      spell() {
        cast(state, spell);
        assert.match(commitSpell(state, actor, otherSpell, actor, cards).reason, /already been used/);
      },
    };
    for (const action of order) steps[action]();
    assert.deepEqual(state.turnAllowances, { summon: true, spell: true, territory: true, equipment: true });
    assert.equal(state.territories[bearer].creature.attachment.instance.instanceId, item);
    assert(canEndTurn(state, actor, cards));
  });
}

test('Quick still improves the land while its newly summoned creature cannot move or activate', () => {
  const state = fixture();
  deploy(state, actor, 1, 'card_16');
  const owl = give(state, actor, 'card_10');
  const recruit = give(state, actor, 'card_18');
  assert(summonCreature(state, actor, owl, cards).ok);
  const quick = state.quickAction;
  assert(quick);
  const mover = { kind: 'move', spaceId: 2, target: 3 };
  assert.match(previewTerritoryCommand(state, actor, mover, cards).reason, /Summoning sickness/);
  assert.match(checkActivatedAbility(state, actor, 2, cards).reason, /Summoning sickness/);
  assert.match(previewTerritoryCommand(state, actor, { kind: 'exchange', spaceId: 2, target: recruit }, cards).reason, /Quick action/);
  command(state, upgrade(2));
  assert.equal(state.quickAction, null);
  assert.equal(declineQuickAction(state, actor, quick).ok, false);
  assert.deepEqual(state.turnAllowances, { summon: true, spell: false, territory: false, equipment: false });
  command(state, upgrade(1));

  endOptionalTurn(state, actor);
  assert(creatureReadinessReason(state, state.territories[2].creature));
  endOptionalTurn(state, opponent);
  Object.assign(state, { phase: PHASES.POST_MOVE, commandSpaces: [2] });
  assert.equal(creatureReadinessReason(state, state.territories[2].creature), null);
  assert(checkActivatedAbility(state, actor, 2, cards).ok);
  const prior = state.territories[2].creature.readiness;
  command(state, mover);
  assert.equal(state.territories[3].creature.readiness, prior);
});

test('Quick Action summons ready and can activate after taking another legal action', () => {
  const state = fixture(PLAYTEST_RULES_VERSION);
  state.commandSpaces = [1];
  deploy(state, actor, 3, 'card_16');
  const owl = give(state, actor, 'card_10');
  const spell = give(state, actor, 'card_410');
  const quote = checkSummon(state, actor, owl, cards);
  assert.equal(quote.readyOnEntry, true);
  assert.equal(quote.grantsQuickAction, undefined);
  assert(summonCreature(state, actor, owl, cards).ok);
  assert.equal(state.quickAction, null);
  assert.equal(creatureReadinessReason(state, state.territories[2].creature), null);
  assert.deepEqual(commandSpacesFor(state, actor), [1, 2]);
  assert.match(checkActivatedAbility(state, actor, 3, cards).reason, /Not eligible/);
  assert(checkActivatedAbility(state, actor, 2, cards).ok);
  assert.equal(projectMatch(state, actor).decision.kind, 'post-movement');
  assert.equal(projectMatch(state, opponent).state.territories[2].creature.readiness, undefined);
  cast(state, spell);
  const wallet = state.participants[actor].crystals;
  command(state, { kind: 'activate', spaceId: 2, target: actor });
  assert.equal(state.participants[actor].crystals, wallet - 30);
  assert(state.participants[actor].statuses.some(status => status.id === 'direction-choice'));
  assert.match(checkActivatedAbility(state, actor, 2, cards).reason, /already been used/);
});

test('a Quick Action summon keeps Territory spent and an ordinary summon keeps summoning sickness', () => {
  const state = fixture(PLAYTEST_RULES_VERSION);
  deploy(state, actor, 1, 'card_16');
  command(state, upgrade(1));
  const owl = give(state, actor, 'card_10');
  assert(summonCreature(state, actor, owl, cards).ok);
  assert.equal(state.quickAction, null);
  assert.equal(creatureReadinessReason(state, state.territories[2].creature), null);
  assert.match(checkActivatedAbility(state, actor, 2, cards).reason, /already been used/);

  const ordinary = fixture(PLAYTEST_RULES_VERSION);
  const tower = give(ordinary, actor, 'card_202');
  assert(summonCreature(ordinary, actor, tower, cards).ok);
  assert.equal(ordinary.quickAction, null);
  assert.match(creatureReadinessReason(ordinary, ordinary.territories[2].creature), /Summoning sickness/);
  assert.match(checkActivatedAbility(ordinary, actor, 2, cards).reason, /Summoning sickness/);
});

test('the Rival plans a ready Quick Action activation among its ordinary post-movement actions', () => {
  const state = fixture(PLAYTEST_RULES_VERSION);
  Object.assign(state, { activeParticipant: opponent, commandSpaces: [] });
  Object.assign(state.participants[opponent], { position: 2, crystals: 120 });
  const fairy = give(state, opponent, 'card_77');
  assert(summonCreature(state, opponent, fairy, cards).ok);
  const publicState = rivalPublicState(state);
  assert.equal(publicState.quickAction, undefined);
  const choice = pickRival(publicState, 'post-movement', cards, action => action.command?.kind === 'activate');
  assert.deepEqual(choice?.command, { kind: 'activate', spaceId: 2, target: 2 });
  assert(executeTerritoryCommand(state, opponent, choice.command, cards).ok);
  assert.equal(state.territories[2].creature.attack, cards.card_77.attack + 20);
  assert.equal(state.turnAllowances.territory, true);
});

test('Quick Action also readies a landing capture and a normal hand exchange', () => {
  const state = fixture(PLAYTEST_RULES_VERSION);
  deploy(state, opponent, 2, 'card_18', { attack: 0, health: 1 });
  state.phase = PHASES.LANDING_DECISION;
  state.commandSpaces = [];
  const landing = state.lastLanding = Object.freeze({ id: 1, visitor: actor, spaceId: 2 });
  const fairy = give(state, actor, 'card_77');
  const quote = checkInvasion(state, actor, fairy, cards);
  assert.equal(quote.readyOnEntry, true);
  assert(commitInvasion(state, actor, landing, fairy, cards, undefined, quote).ok);
  assert(commitEquipment(state, actor, state.equipmentDecision, null, cards).ok);
  const { encounter } = commitEquipment(state, opponent, state.equipmentDecision, null, cards, () => 0);
  assert(completeInvasion(state, encounter, { rng: () => 0 }).ok);
  assert.equal(state.combatResult.outcome, 'captured');
  assert(acknowledgeCombat(state, state.combatResult));
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.quickAction, null);
  assert(checkActivatedAbility(state, actor, 2, cards).ok);

  const owl = give(state, actor, 'card_10');
  command(state, { kind: 'exchange', spaceId: 2, target: owl });
  assert.equal(state.quickAction, null);
  assert.equal(creatureReadinessReason(state, state.territories[2].creature), null);
  assert.match(checkActivatedAbility(state, actor, 2, cards).reason, /already been used/);
});

test('Generated creatures, ownership transfer, and hand exchange use the appropriate controller’s ready point', () => {
  const state = fixture();
  const existing = deploy(state, opponent, 3, 'card_16');
  const camp = give(state, actor, 'card_380');
  const discard = give(state, actor, 'card_18');
  cast(state, camp, actor, [discard]);
  const goblin = state.territories[2].creature;
  assert.equal(goblin.instance.cardId, 'card_19');
  assert.deepEqual(goblin.readiness, { controller: actor, turn: 2 });
  assert.equal(state.turnAllowances.summon, false);
  assert.equal(state.turnAllowances.spell, true);

  const prior = goblin.readiness;
  assert(transformBoardCreature(state, 2, cards.card_207));
  assert.equal(goblin.readiness, prior);

  endOptionalTurn(state, actor);
  endOptionalTurn(state, opponent);
  state.phase = PHASES.POST_MOVE;
  const trade = give(state, actor, 'card_470');
  cast(state, trade, '2:3');
  assert.equal(state.territories[3].creature, existing);
  assert.deepEqual(existing.readiness, { controller: actor, turn: 3 });
  assert.deepEqual(goblin.readiness, { controller: opponent, turn: 2 });
  assert(creatureReadinessReason(state, goblin));

  state.commandSpaces = [3];
  const recruit = give(state, actor, 'card_18');
  command(state, { kind: 'exchange', spaceId: 3, target: recruit });
  assert.deepEqual(state.territories[3].creature.readiness, { controller: actor, turn: 3 });
  assert.equal(state.turnAllowances.territory, true);
  assert.equal(state.turnAllowances.summon, false);
  endOptionalTurn(state, actor);
  assert.equal(creatureReadinessReason(state, goblin), null);
});

test('Substitute places the opponent’s incoming creature under their next-turn ready point', () => {
  const state = fixture();
  deploy(state, opponent, 3, 'card_16');
  const owl = give(state, opponent, 'card_10');
  const spell = give(state, actor, 'card_438');
  assert(cast(state, spell, 3).awaitingPrivatePileChoice);
  assert.equal(state.turnAllowances.spell, true);
  const decision = getPrivatePileDecision(state, actor);
  assert.equal(getPrivatePileDecision(state, opponent), null);
  assert(commitPrivatePileChoice(state, actor, decision.id, decision.cards[0].optionId, cards).ok);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.quickAction, null);
  const newcomer = state.territories[3].creature;
  assert.equal(newcomer.instance.instanceId, owl);
  assert.deepEqual(newcomer.readiness, { controller: opponent, turn: 1 });
  assert(creatureReadinessReason(state, newcomer));
  endOptionalTurn(state, actor);
  assert.equal(creatureReadinessReason(state, newcomer), null);
});

test('Pollen Swarm leaves its gear with the ready original and gives the moving copy its own ready point', () => {
  const state = fixture();
  const swarm = deploy(state, actor, 1, 'card_221', { attack: 10 });
  const item = give(state, actor, 'card_253');
  assert(commitAttachment(state, actor, 1, item, cards).ok);
  command(state, { kind: 'move', spaceId: 1, target: 2 });
  const copy = state.territories[2].creature;
  assert.equal(state.territories[1].creature, swarm);
  assert.equal(swarm.attachment.instance.instanceId, item);
  assert.equal(creatureReadinessReason(state, swarm), null);
  assert.notEqual(copy.instance.instanceId, swarm.instance.instanceId);
  assert.equal(copy.attack, 10);
  assert.equal(copy.attachment, undefined);
  assert(creatureReadinessReason(state, copy));
});

test('An opponent’s debt preserves the caster’s independent allowances through liquidation', () => {
  const state = fixture();
  deploy(state, actor, 1, 'card_16');
  deploy(state, opponent, 13, 'card_16');
  state.participants[opponent].crystals = 0;
  const recruit = give(state, actor, 'card_18');
  const spell = give(state, actor, 'card_417');
  assert(summonCreature(state, actor, recruit, cards).ok);
  assert(cast(state, spell, opponent).blocked);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.equal(executeTerritoryCommand(state, actor, upgrade(1), cards).ok, false);
  const sale = previewLiquidation(state, opponent, 13);
  assert(sale.ok, sale.reason);
  assert(liquidateTerritory(state, opponent, sale, { cardsById: cards }).ok);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.activeParticipant, actor);
  assert.deepEqual(state.turnAllowances, { summon: true, spell: true, territory: false, equipment: false });
  command(state, upgrade(1));
});

test('Losing a committed landing hand invasion spends Summon and leaves other actions after battle', () => {
  const state = fixture();
  deploy(state, actor, 1, 'card_16');
  deploy(state, opponent, 2, 'card_16', { attack: 100, health: 100, maxHealth: 100 });
  state.phase = PHASES.LANDING_DECISION;
  const landing = state.lastLanding = Object.freeze({ id: 1, visitor: actor, spaceId: 2 });
  const invader = give(state, actor, 'card_18');
  const quote = checkInvasion(state, actor, invader, cards);
  assert(quote.ok, quote.reason);
  assert(commitInvasion(state, actor, landing, invader, cards, undefined, quote).ok);
  assert.equal(state.turnAllowances.summon, true);
  assert(commitEquipment(state, actor, state.equipmentDecision, null, cards).ok);
  const { encounter } = commitEquipment(state, opponent, state.equipmentDecision, null, cards, () => 0);
  assert(encounter);
  assert(completeInvasion(state, encounter, { rng: () => 0 }).ok);
  assert.equal(state.combatResult.outcome, 'defended');
  assert(acknowledgeCombat(state, state.combatResult));
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.deepEqual(state.turnAllowances, { summon: true, spell: false, territory: false, equipment: false });
  command(state, upgrade(1));
});

test('A checkpoint with a pending Quick decision restores its owner, allowance state and readiness to both seat views', () => {
  const state = fixture();
  const owl = give(state, actor, 'card_10');
  assert(summonCreature(state, actor, owl, cards).ok);
  const options = { cardsById: cards, rng: noRandom };
  const encoded = JSON.parse(JSON.stringify(encodeMatchState(state, options)));
  const resumed = decodeMatchState(encoded, options);
  for (const viewer of [actor, opponent]) {
    const { state: visible, decision } = projectMatch(resumed, viewer, cards);
    assert.equal(decision.kind, 'quick-action');
    assert.equal(decision.actor, actor);
    assert.deepEqual(visible.turnAllowances, { summon: true, spell: false, territory: false, equipment: false });
    assert(creatureReadinessReason(visible, visible.territories[2].creature));
  }
  const improve = { type: 'command', command: upgrade(2) };
  assert.equal(applyMatchAction(resumed, opponent, improve, options).ok, false);
  assert(applyMatchAction(resumed, actor, improve, options).ok);
  assert.equal(resumed.quickAction, null);
  assert.equal(resumed.territories[2].level, 2);
  assert.equal(resumed.turnAllowances.territory, false);
  assert.equal(applyMatchAction(resumed, actor, improve, options).ok, false);
});
