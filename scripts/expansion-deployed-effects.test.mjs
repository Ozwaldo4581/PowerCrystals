import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ABILITY, hasAbility } from '../combat-abilities.js';
import { describeLandingCombat, prepareCombat, resolveCombat } from '../combat.js';
import { activeGlobalEffects, activeGlobalSources } from '../deployed-effects.js';
import { destroyBoardCreature } from '../destruction.js';
import { movementRollRule } from '../movement-status.js';
import { expandRecipe } from '../opening-deal.js';
import { rivalPublicState } from '../rival-public.js';
import { checkActivatedAbility, checkInvasion, checkSummon, chooseTurnOrder, commitRoll, commitSpell,
  creatureMovementTargets, discardCard, executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand,
  stepMovement, summonCreature } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const master = JSON.parse(await readFile(new URL('../docs/catalog/cards.json', import.meta.url), 'utf8'));
const cards = Object.fromEntries(master.cards.map(card => [card.id, { ...card,
  ...(card.kind === 'creature' && { summonRequirements: card.requirements }),
  ...(card.kind === 'spell' && { spellRequirements: card.requirements }),
}]));
const copy = id => expandRecipe({ [id]: 1 })[0];
const deck = { recipe: { card_16: 20, card_19: 15, card_50: 15 } };
const drawOptions = { decksById: { starter_fire_earth: deck, rival_fixed: deck }, shuffleRng: () => 0 };

function fixture(actor, phase = PHASES.LANDING) {
  const state = createInitialState();
  const opponent = actor === 'player' ? 'rival' : 'player';
  const participant = state.participants[actor];
  Object.assign(state, { activeParticipant: actor, hasRolled: phase === PHASES.LANDING, phase,
    turnOrder: [actor, opponent], commandSpaces: [1, 2] });
  Object.assign(participant, { crystals: 1000, position: 1 });
  return { state, actor, opponent, participant };
}

function hold(state, id, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[id], { owner, creature });
  return creature;
}

function give(participant, cardId) {
  const instance = copy(cardId);
  participant.hand.push(instance);
  return instance.instanceId;
}

function applyFixtureStatus(state, name, target, actor) {
  assert(applyStatus(state, makeStatus(name, 'fixture', target, actor, state)));
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Bounty Stone adds one normal turn draw and resolves both overflow choices`, () => {
    const { state, opponent, participant } = fixture(actor);
    state.activeParticipant = null;
    hold(state, 7, opponent, 'card_8');
    hold(state, 8, actor, 'card_8');
    participant.hand = expandRecipe({ card_16: 6 });
    participant.drawPile = expandRecipe({ card_19: 1 });
    chooseTurnOrder(state, () => actor === 'player' ? 0 : 0.9, drawOptions);
    assert.equal(participant.drawPile.length, 49, 'The second draw reseeded an empty pile');
    assert.equal(participant.hand.length, 8);
    const first = state.pendingDiscard.drawId;
    const second = state.pendingDiscard.subsequentDrawIds[0];
    assert.notEqual(first, second);
    assert(discardCard(state, actor, second, first).ok);
    assert.equal(state.pendingDiscard.drawId, second);
    assert.equal(discardCard(state, actor, participant.hand[0].instanceId, first).ok, false);
    assert(discardCard(state, actor, first, second).ok);
    assert.equal(state.phase, PHASES.SPELL);
    assert.equal(participant.hand.length, 6);
    assert.equal(state.pendingDiscard, null);
    participant.hand.pop();
    const draw = give(participant, 'card_479');
    const quoted = previewSpell(state, actor, draw, 'self', cards);
    assert(quoted.ok, quoted.reason);
    assert.equal(commitSpell(state, actor, draw, 'self', cards, quoted).effectResult.drawn, 2);
  });

  test(`${actor} Ward Stone reduces numeric damage once and leaves destruction and combat independent`, () => {
    const { state, opponent, participant } = fixture(actor, PHASES.SPELL);
    const mercenary = hold(state, 1, opponent, 'card_16');
    hold(state, 8, actor, 'card_9');
    hold(state, 9, opponent, 'card_9');
    const spark = give(participant, 'card_481');
    const sparkQuote = previewSpell(state, actor, spark, 1, cards);
    assert.equal(sparkQuote.target.after, 40);
    assert.match(sparkQuote.summary, /Deal 0 persistent damage/);
    assert(commitSpell(state, actor, spark, 1, cards, sparkQuote).ok);
    const bolt = give(participant, 'card_409');
    const boltQuote = previewSpell(state, actor, bolt, 1, cards);
    assert.equal(boltQuote.target.after, 30);
    assert(commitSpell(state, actor, bolt, 1, cards, boltQuote).ok);
    assert.equal(mercenary.health, 30);
    const battle = describeLandingCombat(state, { spaceId: 1, visitor: actor }, copy('card_16'), cards.card_16, cards, 40);
    assert.equal(resolveCombat(prepareCombat(battle)).strikes[0].receivedDamage, 40);
    state.phase = PHASES.LANDING;
    hold(state, 2, actor, 'card_85');
    const attack = { kind: 'activate', spaceId: 2, target: 1 };
    const attackQuote = previewTerritoryCommand(state, actor, attack, cards);
    assert(attackQuote.ok, attackQuote.reason);
    assert(executeTerritoryCommand(state, actor, attack, cards, { expected: attackQuote }).ok);
    assert.equal(mercenary.health, 20);
    state.phase = PHASES.SPELL;
    const quake = give(participant, 'card_465');
    const discard = give(participant, 'card_16');
    const quakeQuote = previewSpell(state, actor, quake, 'area', cards, [discard]);
    assert(quakeQuote.ok, quakeQuote.reason);
    assert(commitSpell(state, actor, quake, 'area', cards, quakeQuote).ok);
    assert.equal(mercenary.health, 10);
    assert.equal(state.territories[8].creature.health, 10);
    assert.equal(state.territories[9].creature.health, 10);
    state.phase = PHASES.SPELL;
    const destroy = give(participant, 'card_333');
    const destruction = previewSpell(state, actor, destroy, 1, cards);
    assert(destruction.ok, destruction.reason);
    assert(commitSpell(state, actor, destroy, 1, cards, destruction).ok);
    assert.equal(state.territories[1].creature, null);
  });

  test(`${actor} Silence Stone rejects existing activation quotes until the last source leaves`, () => {
    const { state, opponent, participant } = fixture(actor);
    hold(state, 1, actor, 'card_85');
    hold(state, 7, opponent, 'card_16');
    const command = { kind: 'activate', spaceId: 1, target: 7 };
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert(quote.ok, quote.reason);
    hold(state, 8, opponent, 'card_15');
    hold(state, 9, actor, 'card_15');
    assert.match(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).reason, /Silence Stone/);
    assert.equal(participant.crystals, 1000);
    assert.equal(state.boardActionUsed, false);
    assert.equal(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 1, target: 2 }, cards).ok, true);
    assert(destroyBoardCreature(state, 8, { actor, cardId: 'card_465' }));
    assert.match(checkActivatedAbility(state, actor, 1, cards).reason, /Silence Stone/);
    state.territories[9].creature.instance = copy('card_16');
    assert(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok);
  });

  test(`${actor} Gate Stone waives owned terrain and discard during summon, exchange and landing invasion`, () => {
    const { state, opponent, participant } = fixture(actor);
    const pyre = give(participant, 'card_84');
    assert.match(checkSummon(state, actor, pyre, cards).reason, /Requires owned terrain/);
    hold(state, 9, opponent, 'card_20');
    hold(state, 10, actor, 'card_20');
    const { cost, discards, discardCount } = checkSummon(state, actor, pyre, cards);
    assert.deepEqual([cost, discardCount, discards], [cards.card_84.costCrystals, 0, []]);
    const exchange = give(participant, 'card_84');
    hold(state, 2, actor, 'card_16');
    const quote = previewTerritoryCommand(state, actor, { kind: 'exchange', spaceId: 2, target: exchange }, cards);
    assert.equal(quote.discardCount, 0);
    assert(summonCreature(state, actor, pyre, cards).ok);
    assert.equal(participant.crystals, 1000 - cards.card_84.costCrystals);
    state.phase = PHASES.MOVE;
    state.hasRolled = false;
    state.boardActionUsed = false;
    participant.position = 4;
    hold(state, 5, opponent, 'card_16');
    assert(commitRoll(state, actor, () => 0).ok);
    assert(stepMovement(state).ok);
    assert.equal(checkInvasion(state, actor, exchange, cards).discardCount, 0);
    const gate = give(participant, 'card_20');
    assert.match(checkInvasion(state, actor, gate, cards).reason, /Defensive/);
    state.participants[actor].crystals = 0;
    assert.match(checkInvasion(state, actor, exchange, cards).reason, /Requires .*crystals/);
    state.territories[5].element = 'Air';
    assert.match(checkInvasion(state, actor, exchange, cards).reason, /cannot occupy Air/);
  });

  test(`${actor} Stride Stone limits normal dice only and observes the current deployed form`, () => {
    const { state, opponent } = fixture(actor, PHASES.MOVE);
    hold(state, 7, opponent, 'card_25');
    const otherSource = hold(state, 8, actor, 'card_25');
    // A hand copy and an owner-only vacant territory cannot supply an effect.
    give(state.participants[actor], 'card_25');
    state.territories[9].owner = opponent;
    assert.deepEqual(activeGlobalSources(state, 'stride').map(source => source.spaceId), [7, 8]);
    assert.deepEqual(movementRollRule(rivalPublicState(state), actor).results, [4, 5, 6]);
    for (const [rng, expected] of [[0, 4], [0.45, 5], [0.99, 6]]) {
      const rollState = structuredClone(state);
      assert.deepEqual([commitRoll(rollState, actor, () => rng).value, rollState.lastRoll.source], [expected, 'stride']);
    }
    applyFixtureStatus(state, 'reverse-step', actor, actor);
    const reverse = commitRoll(structuredClone(state), actor, () => 0);
    assert.deepEqual([reverse.value, reverse.direction], [4, 'counterclockwise']);
    applyFixtureStatus(state, 'drag', actor, actor);
    assert.deepEqual(movementRollRule(state, actor).results, [1, 2, 3]);
    assert(destroyBoardCreature(state, 7, { actor, cardId: 'card_465' }));
    assert.deepEqual(movementRollRule(state, actor, null).results, [4, 5, 6]);
    otherSource.instance = copy('card_16');
    assert.deepEqual(movementRollRule(state, actor, null).results, [1, 2, 3, 4, 5, 6]);
  });

  test(`${actor} Bedrock Stone protects either owner’s lands and leaves ordinary improvements and terrain commands legal`, () => {
    const { state, opponent, participant } = fixture(actor, PHASES.SPELL);
    hold(state, 1, actor, 'card_104');
    hold(state, 5, opponent, 'card_16');
    hold(state, 8, opponent, 'card_27');
    hold(state, 9, actor, 'card_27');
    state.territories[5].level = 2;
    const terrain = give(participant, 'card_451');
    const preview = previewSpell(state, actor, terrain, 5, cards);
    assert.match(preview.summary, /Bedrock Stone/);
    assert(commitSpell(state, actor, terrain, 5, cards, preview).ok);
    assert.equal(state.territories[5].element, 'Fire');
    state.phase = PHASES.SPELL;
    const fell = give(participant, 'card_407');
    assert.match(previewSpell(state, actor, fell, 5, cards).summary, /Bedrock Stone/);
    state.phase = PHASES.LANDING;
    const ability = previewTerritoryCommand(state, actor, { kind: 'activate', spaceId: 1, target: 1 }, cards);
    assert.match(ability.summary, /Bedrock Stone/);
    assert(previewTerritoryCommand(state, actor, { kind: 'improve', spaceId: 1, target: 2 }, cards).ok);
    assert(previewTerritoryCommand(state, actor, { kind: 'terrain', spaceId: 1, target: 'Earth' }, cards).ok);
    assert(destroyBoardCreature(state, 8, { actor, cardId: 'card_465' }));
    assert.match(previewTerritoryCommand(state, actor, { kind: 'activate', spaceId: 1, target: 1 }, cards).summary, /Bedrock Stone/);
    state.territories[9].owner = null;
    state.territories[9].creature = null;
    assert.doesNotMatch(previewTerritoryCommand(state, actor, { kind: 'activate', spaceId: 1, target: 1 }, cards).summary, /Bedrock Stone/);
  });

  test(`${actor} Anchor Stone blocks Move and Exchange while leaving activated relocation available`, () => {
    const { state, opponent, participant } = fixture(actor);
    hold(state, 1, actor, 'card_16');
    hold(state, 2, actor, 'card_72');
    hold(state, 8, opponent, 'card_28');
    const swap = give(participant, 'card_18');
    assert.match(previewTerritoryCommand(state, actor, { kind: 'exchange', spaceId: 1, target: swap }, cards).reason, /Anchor Stone/);
    const moves = creatureMovementTargets(state, actor, 1, cards);
    assert(moves.length && moves.every(option => !option.ok && /Anchor Stone/.test(option.reason)));
    assert.match(executeTerritoryCommand(state, actor, { kind: 'move', spaceId: 1, target: 2 }, cards).reason, /Anchor Stone/);
    const activate = { kind: 'activate', spaceId: 2, target: 3 };
    assert(previewTerritoryCommand(state, actor, activate, cards).ok);
    assert(destroyBoardCreature(state, 8, { actor, cardId: 'card_465' }));
    assert(previewTerritoryCommand(state, actor, { kind: 'exchange', spaceId: 1, target: swap }, cards).ok);
  });

  test(`${actor} combat snapshots preserve qualifying source scopes, deduplicate named effects and exclude the source itself`, () => {
    const { state, opponent } = fixture(actor);
    hold(state, 1, opponent, 'card_19');
    hold(state, 7, actor, 'card_45');
    hold(state, 8, opponent, 'card_45');
    const oldMender = hold(state, 9, actor, 'card_7');
    hold(state, 14, opponent, 'card_7');
    hold(state, 19, actor, 'card_49');
    hold(state, 20, opponent, 'card_49');
    const publicSources = activeGlobalEffects(rivalPublicState(state), cards);
    assert.deepEqual(publicSources.find(effect => effect.id === 'defending-first-strike').sources.map(source => source.controller), [actor, opponent]);
    const battleAt = id => describeLandingCombat(state, { spaceId: id, visitor: actor }, copy('card_16'), cards.card_16, cards, 40);
    const goblinBattle = battleAt(1);
    const menderBattle = battleAt(9);
    const prepared = prepareCombat(goblinBattle);
    assert.deepEqual(prepared.defender.healthContributions.map(source => [source.source, source.value]), [['Goblin Chief', 20], ['Mender', 20]]);
    assert.equal(prepared.defender.initiativeSourceCardId, 'card_49');
    assert.equal(prepared.invader.healthContributions.length, 0, 'A hand invader is not deployed');
    const mender = prepareCombat(menderBattle).defender;
    assert.equal(mender.instanceId, oldMender.instance.instanceId);
    assert.deepEqual(mender.healthContributions.map(source => source.source), ['Mender']);
    [7, 8, 9, 14, 20].forEach(id => destroyBoardCreature(state, id, { actor, cardId: 'card_465' }));
    assert.equal(prepareCombat(battleAt(1)).defender.initiativeSourceCardId, 'card_49');
    destroyBoardCreature(state, 19, { actor, cardId: 'card_465' });
    assert.deepEqual(prepareCombat(goblinBattle).defender.healthContributions, prepared.defender.healthContributions);
    const after = prepareCombat(battleAt(1)).defender;
    assert.equal(after.healthContributions.length, 0);
    assert.equal(after.initiative, 0);
  });
}

test('All enabled global-effect Stones retain their printed Defensive trait', () => {
  for (const id of ['card_8', 'card_9', 'card_15', 'card_20', 'card_25', 'card_26', 'card_27', 'card_28', 'card_49']) {
    assert(hasAbility(id, ABILITY.DEFENSIVE), cards[id].name);
  }
});
