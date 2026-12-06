import assert from 'node:assert/strict';
import test from 'node:test';
import { createMultiplayerSession } from '../../multiplayer-session.js';
import { checkSummon, chooseTurnOrder, PHASES } from '../../rules.js';
import { createInitialState } from '../../state.js';
import { projectMatch } from '../projection.js';
import { applyMatchAction } from '../runtime.js';
import { cardsById, constantRandomness, decksById, insertCard } from './engine-fixtures.js';

function game(matchId, first) {
  const state = createInitialState({ matchId, postMovementActions: true });
  for (const [index, participant] of Object.values(state.participants).entries()) {
    Object.assign(participant, { name: `Player ${index + 1}`, crystals: 1_000, lapsCompleted: 1 });
  }
  chooseTurnOrder(state, () => first === 'rival' ? 0.75 : 0);
  const options = { ...constantRandomness()(), cardsById, decksById };
  let revision = 0;
  const play = (actor, action) => {
    const result = applyMatchAction(state, actor, action, options);
    assert.equal(result.ok, true, result.reason);
    revision++;
  };
  function seat(actor) {
    const sent = [];
    const transport = { seat: actor === 'rival' ? 2 : 1, pending: false, state: { status: 'connected' }, submit(action) {
      sent.push(action);
      return true;
    } };
    const session = createMultiplayerSession({ transport, cardsById, render: () => {} });
    return { session, sent, transport, receive({ connected = true, catchUp = false } = {}) {
      transport.room = { revision, match: projectMatch(state, actor) };
      return session.receive(transport.room.match.state, { connected, catchUp });
    }, applyLast() { play(actor, sent.at(-1)); } };
  }
  return { state, play, seat };
}

test('the second seat retains an exact spell quote during presence changes and submits only once it can act', () => {
  const { state, seat } = game('session-quote', 'rival');
  const spell = insertCard(state, 'rival', 'card_410', 'lap-bonus');
  const first = seat('player');
  const second = seat('rival');
  assert.equal(first.receive().participants.player.name, 'You');
  const start = second.receive();
  assert.equal(start.participants.player.name, 'Opponent');
  assert.equal(start.participants.rival.name, 'You');
  assert.equal(first.session.previewSpell(spell, 'rival').ok, false);
  const quote = second.session.previewSpell(spell, 'rival');
  assert.equal(quote.ok, true, quote.reason);
  assert.equal(second.receive({ connected: false }), start);
  assert.equal(start.pvpInputBlocked, true);
  assert.equal(second.session.confirmSpell(quote), false);
  assert.deepEqual(second.sent, []);
  assert.equal(second.receive({ catchUp: true }), start);
  assert.equal(start.pvpCatchUp, true);
  assert.equal(second.session.confirmSpell(quote), true);
  second.applyLast();
  assert.equal(second.receive().phase, PHASES.MOVE);
  assert.equal(second.session.confirmSpell(quote), false);
  assert.equal(second.sent.length, 1);
});

test('a player-two summon and subsequent Quick action commit only through the authoritative seat', () => {
  const { state, play, seat } = game('session-quick', 'rival');
  const raider = insertCard(state, 'rival', 'card_62', 'raider');
  play('rival', { type: 'pass-spell' });
  play('rival', { type: 'roll' });
  const second = seat('rival');
  const start = second.receive();
  const quote = checkSummon(start, 'rival', raider, cardsById);
  second.session.inspectCard(raider);
  assert.equal(second.transport.room.match.state.selectedInstanceId, null);
  assert.equal(second.session.summon(raider, 1, [], quote), true);
  second.applyLast();
  const quick = second.receive();
  assert.equal(quick.selectedSpaceId, 1);
  const command = second.session.previewCommand({ kind: 'improve', spaceId: 1, target: 2 });
  assert.equal(command.ok, true, command.reason);
  assert.equal(second.session.confirmCommand(command), true);
  second.applyLast();
  assert.equal(state.territories[1].level, 2);
  assert.equal(state.quickAction, null);
});

test('the pending private pile stays readable to the authorized seat while it reconnects', () => {
  const { state, play, seat } = game('session-private-pile', 'rival');
  const source = insertCard(state, 'rival', 'card_424', 'fate-cut');
  const inspected = insertCard(state, 'player', 'card_18', 'inspected', 'drawPile');
  play('rival', { type: 'spell', instanceId: source, targetId: 'player' });
  const first = seat('player');
  const second = seat('rival');
  first.receive();
  second.receive({ connected: false });
  assert.equal(first.session.getPrivatePileDecision('rival'), null);
  const pile = second.session.getPrivatePileDecision('rival');
  assert.equal(pile.cards[0].instanceId, inspected);
  assert.equal(second.session.submitPrivatePileChoice('rival', pile.id, inspected), false);
  second.receive({ catchUp: true });
  assert.equal(second.session.submitPrivatePileChoice('rival', pile.id, inspected), true);
  second.applyLast();
  assert.equal(state.participants.player.spent[0].instanceId, inspected);
});

test('a completed match clears a match menu pause before the same seats start again', () => {
  const original = game('session-paused', 'player');
  const { session, transport, receive } = original.seat('player');
  receive();
  assert.equal(session.pauseForMenu(), true);
  assert.equal(session.canPlay(), false);
  original.play('rival', { type: 'concede' });
  assert.equal(receive().matchResult.winner, 'player');
  const rematch = game('session-rematch', 'player');
  transport.room = { revision: 2, match: projectMatch(rematch.state, 'player') };
  session.receive(transport.room.match.state, { connected: true });
  assert.equal(session.canPlay(), true);
  assert.equal(session.passSpell(), true);
});
