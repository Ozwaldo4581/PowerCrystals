import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState } from '../state.js';
import { createSession } from '../session.js';
import { PHASES, checkSpell, previewTerritoryCommand } from '../rules.js';
import { rivalPublicState } from '../rival-public.js';
import { evaluateRival } from '../rival-evaluator.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { projectMatch } from '../multiplayer/projection.js';
import { authoritativeTwin, cardsById, constantRandomness, decksById, insertCard, occupy, other } from '../multiplayer/test/engine-fixtures.js';

function fixture(actor, phase = PHASES.POST_MOVE) {
  const state = createInitialState({ matchId: 'phase-40-private-hands', identityKey: [1, 2, 3, 4], rulesVersion: 40,
    postMovementActions: true });
  Object.assign(state, { phase, activeParticipant: actor, turnOrder: [actor, other(actor)], hasRolled: true, commandSpaces: [2],
    turnAllowances: { summon: false, territory: false, spell: false, equipment: false } });
  for (const participant of Object.values(state.participants)) Object.assign(participant, { position: 2, crystals: 500 });
  return state;
}

function playFixture(state) {
  const restore = constantRandomness();
  return authoritativeTwin(state, restore(), restore);
}

function rivalDecision(state) {
  const simulation = evaluateRival(rivalPublicState(state), 'post-movement', cardsById);
  let step;
  do { step = simulation.next(); } while (!step.done);
  return step.value;
}

test('the observing seat, public spell and command quotes, and Rival get equivalent inputs before a reveal', () => {
  function create(hiddenId) {
    const state = fixture('rival');
    const shatter = insertCard(state, 'rival', 'card_347', 'shatter');
    const smashGear = insertCard(state, 'rival', 'card_348', 'smash-gear');
    const hidden = insertCard(state, 'player', hiddenId, hiddenId);
    occupy(state, 2, 'rival', 'card_236');
    const hexer = previewTerritoryCommand(state, 'rival', { kind: 'activate', spaceId: 2, target: 'player' }, cardsById);
    assert(hexer.ok, hexer.reason);
    const quotes = [checkSpell(state, 'rival', shatter, cardsById), checkSpell(state, 'rival', smashGear, cardsById), hexer];
    assert(quotes.every(quote => quote.ok));
    assert(!JSON.stringify(quotes).includes(hidden));
    return { state, quotes, hidden };
  }
  const a = create('card_253');
  const b = create('card_18');
  assert.deepEqual(projectMatch(a.state, 'rival'), projectMatch(b.state, 'rival'));
  assert.deepEqual(rivalPublicState(a.state), rivalPublicState(b.state));
  assert.deepEqual(a.quotes, b.quotes);
  assert.deepEqual(rivalDecision(a.state), rivalDecision(b.state));
  assert.deepEqual(projectMatch(a.state, 'rival').state.participants.player.hand, []);
  assert.equal(projectMatch(a.state, 'rival').state.participants.player.handCount, 1);
  assert(JSON.stringify(projectMatch(a.state, 'player')).includes(a.hidden));
});

for (const actor of ['player', 'rival']) {
  test(`${actor} resumes a Substitute decision after checkpoint recovery and clears its scoped handles`, () => {
    const opponent = other(actor);
    const state = fixture(actor);
    const substitute = insertCard(state, actor, 'card_438', 'substitute');
    const incoming = insertCard(state, opponent, 'card_10', 'incoming');
    const ineligible = insertCard(state, opponent, 'card_253', 'ineligible');
    occupy(state, 2, opponent, 'card_16');
    const game = playFixture(state);
    game.play(actor, { type: 'spell', instanceId: substitute, targetId: 2 });
    const { privatePile } = projectMatch(state, actor).decision;
    const handle = privatePile.cards[0].optionId;
    assert.deepEqual(privatePile.cards, [{ optionId: handle, cardId: 'card_10' }]);
    assert.equal(privatePile.handOwnerId, opponent);
    assert.equal(projectMatch(state, opponent).decision.privatePile, undefined);
    assert(!JSON.stringify(projectMatch(state, actor)).includes(incoming));
    assert(!JSON.stringify(projectMatch(state, actor)).includes(ineligible));
    const paid = state.participants[actor].crystals;
    game.reconstruct();
    game.reject(opponent, { type: 'private-pile', instanceId: handle });
    game.reject(actor, { type: 'private-pile', instanceId: incoming });
    game.play(actor, { type: 'private-pile', instanceId: handle });
    game.reject(actor, { type: 'private-pile', instanceId: handle });
    assert.equal(state.participants[actor].crystals, paid);
    assert.equal(state.territories[2].creature.instance.instanceId, incoming);
    assert.equal(state.phase, PHASES.POST_MOVE);
    assert(!JSON.stringify(projectMatch(state, actor)).includes(handle));
    assert.equal(projectMatch(state, opponent).state.participants[actor].handCount, 0);
  });
}

test('Shatter pays once to inspect a nonempty hand with no eligible cards and resumes Extra cast without a reveal', () => {
  const state = fixture('player');
  const spell = insertCard(state, 'player', 'card_347', 'shatter');
  const hidden = insertCard(state, 'rival', 'card_18', 'creature-only');
  const game = playFixture(state);
  game.play('player', { type: 'spell', instanceId: spell, targetId: 'rival' });
  assert.equal(state.participants.player.crystals, 500 - cardsById.card_347.costCrystals);
  assert(state.postMovementExtraCast);
  assert.equal(projectMatch(state, 'player').decision.kind, 'post-movement');
  const wire = JSON.stringify(projectMatch(state, 'player'));
  assert(wire.includes('There are no eligible cards.'));
  assert(!wire.includes(hidden));
});

test('Cloud Tinker resumes a committed activation once and its replacement draw stays private', () => {
  const state = fixture('player');
  occupy(state, 2, 'player', 'card_198');
  const hidden = insertCard(state, 'rival', 'card_18', 'cloud-target');
  const replacement = insertCard(state, 'rival', 'card_19', 'cloud-replacement', 'drawPile');
  const game = playFixture(state);
  game.play('player', { type: 'command', command: { kind: 'activate', spaceId: 2, target: 'rival' } });
  const option = projectMatch(state, 'player').decision.privatePile.cards[0];
  assert.equal(option.cardId, 'card_18');
  assert.equal(state.participants.player.crystals, 480);
  assert(state.turnAllowances.territory);
  game.reconstruct();
  game.play('player', { type: 'private-pile', instanceId: option.optionId });
  assert.equal(state.participants.player.crystals, 480);
  assert.deepEqual(state.participants.rival.hand.map(card => card.instanceId), [replacement]);
  assert.deepEqual(state.participants.rival.spent.map(card => card.instanceId), [hidden]);
  const wire = JSON.stringify(projectMatch(state, 'player'));
  for (const secret of [hidden, replacement, option.optionId]) assert(!wire.includes(secret));
});

test('Spell Guard resolves Page Moth after payment and before any hand reveal', () => {
  const state = fixture('player');
  occupy(state, 2, 'player', 'card_113');
  const hidden = insertCard(state, 'rival', 'card_18', 'guarded-card');
  assert(applyStatus(state, makeStatus('spell-guard', 'card_329', 'rival', 'rival', state)));
  const game = playFixture(state);
  game.play('player', { type: 'command', command: { kind: 'activate', spaceId: 2, target: 'rival' } });
  assert.equal(state.participants.player.crystals, 460);
  assert.equal(state.participants.rival.hand[0].instanceId, hidden);
  assert.equal(projectMatch(state, 'player').decision.privatePile, undefined);
  const wire = JSON.stringify(projectMatch(state, 'player'));
  assert(wire.includes('Spell Guard negated the effect.'));
  assert(!wire.includes(hidden));
});

test('Hexer publishes the committed category count and payment without disclosing identities', () => {
  const state = fixture('player');
  occupy(state, 2, 'player', 'card_236');
  const hidden = ['card_18', 'card_253', 'card_347'].map(id => insertCard(state, 'rival', id, `hexer-${id}`));
  const game = playFixture(state);
  game.play('player', { type: 'command', command: { kind: 'activate', spaceId: 2, target: 'rival' } });
  assert.equal(state.participants.player.crystals, 510);
  assert.equal(state.participants.rival.crystals, 460);
  const wire = JSON.stringify(projectMatch(state, 'player'));
  assert(wire.includes('2 spell and item cards'));
  for (const id of hidden) assert(!wire.includes(id));
});

test('a single-player opening exposes the local hand and opposing count through the normal render entry', () => {
  let authority, view;
  const game = createSession({ rulesVersion: 40, cardsById, decksById, rng: () => 0.5, setupRng: () => 0,
    shuffleRng: () => 0.5, schedule() {}, observeAuthority(state) { authority = state; }, render(state) { view = state; } });
  assert(game.startSetup().ok);
  const { matchId } = view;
  const coin = game.flipSetupCoin(matchId);
  assert(coin.ok, coin.reason);
  for (const id of coin.setup.placementOrder) assert(game.commitSetupToken(matchId, id, 'skip').ok);
  assert(game.finalizeSetup(matchId).ok);
  assert.deepEqual(view.participants.player.hand, authority.participants.player.hand);
  assert.equal(view.participants.player.drawCount, authority.participants.player.drawPile.length);
  assert.deepEqual(view.participants.rival.hand, []);
  assert.equal(view.participants.rival.handCount, authority.participants.rival.hand.length);
  const wire = JSON.stringify(view);
  for (const participant of Object.values(authority.participants)) {
    for (const { instanceId } of participant.drawPile) assert(!wire.includes(JSON.stringify(instanceId)));
  }
  for (const { instanceId } of authority.participants.rival.hand) assert(!wire.includes(JSON.stringify(instanceId)));
  const hidden = authority.participants.rival.hand[0].instanceId;
  game.inspectCard(hidden);
  assert.notEqual(view.selectedInstanceId, hidden);
});

test('Foretell gives the selected card only to its owner and hides deck instance IDs during inspection', () => {
  const state = fixture('player');
  const foretell = insertCard(state, 'player', 'card_374', 'foretell');
  const future = insertCard(state, 'player', 'card_19', 'future-only', 'drawPile');
  const game = playFixture(state);
  game.play('player', { type: 'spell', instanceId: foretell, targetId: 'self' });
  const own = projectMatch(state, 'player');
  const opposing = projectMatch(state, 'rival');
  assert.equal(own.decision.privatePile.cards[0].cardId, 'card_19');
  assert(!JSON.stringify(own).includes(future));
  assert(!JSON.stringify(opposing).includes('card_19'));
  game.play('player', { type: 'private-pile', instanceId: own.decision.privatePile.cards[0].optionId });
  assert(JSON.stringify(projectMatch(state, 'player')).includes(future));
  assert(!JSON.stringify(projectMatch(state, 'rival')).includes(future));
  assert(!JSON.stringify(projectMatch(state, 'rival')).includes(cardsById.card_19.name));
});

test('sealed battle state and a recovered random hand destruction disclose counts while preserving exact settlement', () => {
  const state = fixture('player', PHASES.LANDING_DECISION);
  const destination = 9;
  state.lastLanding = Object.freeze({ id: 1, visitor: 'player', spaceId: destination });
  state.participants.player.position = destination;
  occupy(state, 3, 'player', 'card_16');
  occupy(state, destination, 'rival', 'card_248', { attack: 0, health: 5 });
  const invader = insertCard(state, 'player', 'card_116', 'blood-midge');
  const pike = insertCard(state, 'player', 'card_281', 'sealed-pike');
  const held = ['card_18', 'card_19'].map(id => insertCard(state, 'rival', id, `random-loss-${id}`));
  const restore = constantRandomness({ game: 0.75 });
  const randomness = restore();
  const game = authoritativeTwin(state, randomness, restore);
  game.play('player', { type: 'invade', instanceId: invader });
  const before = projectMatch(state, 'rival').state.participants.player;
  game.play('player', { type: 'equip', instanceId: pike });
  game.reconstruct();
  const sealed = projectMatch(state, 'rival');
  assert.equal(sealed.state.participants.player.crystals, before.crystals);
  assert.equal(sealed.state.participants.player.handCount, before.handCount);
  assert(!JSON.stringify(sealed).includes(pike));
  game.play('rival', { type: 'equip', instanceId: null });
  game.reconstruct();
  const result = projectMatch(state, 'player');
  assert.equal(result.decision.kind, 'combat-choice');
  assert.equal(randomness.checkpoint().game, 1);
  assert.deepEqual(state.participants.rival.hand.map(card => card.instanceId), [held[0]]);
  assert.deepEqual(state.participants.rival.spent.map(card => card.instanceId), [held[1]]);
  const event = result.state.combatChoice.record.events.find(event => event.effect === 'destroy-hand-card');
  assert.equal(event.count, 1);
  const wire = JSON.stringify(result);
  for (const id of held) assert(!wire.includes(id));
  game.play('player', { type: 'combat-choice', optionId: state.combatChoice.options[0].id });
  assert.equal(randomness.checkpoint().game, 1);
});
