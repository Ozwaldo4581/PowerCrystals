import assert from 'node:assert/strict';
import test from 'node:test';
import { catalog, createRoomDecks } from '../catalog.js';
import { applyAction, createMatch, restoreMatch } from '../match.js';
import { describeMatchDecision } from '../runtime.js';

const clone = value => JSON.parse(JSON.stringify(value));

function newMatch() {
  const stream = seed => ({ key: Array.from({ length: 8 }, (_, i) => seed + i), offset: 0 });
  const { starter_fire_earth: starter, rival_fixed: rival } = catalog.decksById;
  return createMatch({
    matchId: 'test-match',
    identityKey: [1, 2, 3, 4],
    decksById: createRoomDecks(starter.recipe, rival.recipe),
    randomness: { game: stream(0), shuffle: stream(1), setup: stream(2) },
  });
}

test('only an accepted seat command advances the reusable checkpoint', () => {
  const initial = newMatch();
  const initialCopy = clone(initial);
  const { actor } = describeMatchDecision(restoreMatch(initial));
  const otherSeat = actor === 'player' ? 'rival' : 'player';
  assert.equal(applyAction(initial, otherSeat, { type: 'setup-token', tokenId: 'fire' }).ok, false);
  assert.equal(applyAction(initial, actor, { type: 'setup-token', tokenId: 'reroll' }).ok, false);
  const committed = applyAction(initial, actor, { type: 'setup-token', tokenId: 'fire' });
  assert.equal(committed.ok, true);
  assert.deepEqual(clone(initial), initialCopy);
  assert.ok(committed.checkpoint.randomness.setup.offset > initial.randomness.setup.offset);
  assert.equal(committed.checkpoint.randomness.game.offset, initial.randomness.game.offset);
  assert.equal(committed.checkpoint.randomness.shuffle.offset, initial.randomness.shuffle.offset);
  assert.equal(describeMatchDecision(restoreMatch(clone(committed.checkpoint))).actor, otherSeat);
});

test('restoring a saved match reproduces the token, opening deal and roll checkpoints', () => {
  let current = newMatch();
  for (const action of [
    { type: 'setup-token', tokenId: 'skip' },
    { type: 'setup-token', tokenId: 'reroll' },
    { type: 'pass-spell' },
    { type: 'roll' },
  ]) {
    const { actor } = describeMatchDecision(restoreMatch(current));
    const live = applyAction(current, actor, action);
    const recovered = applyAction(clone(current), actor, action);
    assert.equal(live.ok, true, live.reason);
    assert.equal(recovered.ok, true, recovered.reason);
    assert.deepEqual(live.checkpoint, recovered.checkpoint);
    current = live.checkpoint;
  }
  assert.equal(current.randomness.game.offset, 1);
  assert.equal(current.randomness.shuffle.offset, 98);
});
