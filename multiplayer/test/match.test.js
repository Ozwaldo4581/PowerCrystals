import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASE_40_RULES_VERSION } from '../../config.js';
import { projectMatch } from '../projection.js';
import { catalog, createRoomDecks } from '../catalog.js';
import { applyAction, createMatch, restoreMatch } from '../match.js';
import { describeMatchDecision } from '../runtime.js';

const clone = value => JSON.parse(JSON.stringify(value));

function newMatch(rulesVersion = 39) {
  const stream = seed => ({ key: Array.from({ length: 8 }, (_, i) => seed + i), offset: 0 });
  const { starter_fire_earth: starter, rival_fixed: rival } = catalog.decksById;
  return createMatch({
    matchId: 'test-match',
    rulesVersion,
    identityKey: [1, 2, 3, 4],
    decksById: createRoomDecks(starter.recipe, rival.recipe),
    randomness: { game: stream(0), shuffle: stream(1), setup: stream(2) },
  });
}

test('Phase 40 checkpoints preserve the public D4 setup and spend the same selected die after restoration', () => {
  let current = newMatch(PHASE_40_RULES_VERSION);
  const play = action => {
    const { actor, id } = describeMatchDecision(restoreMatch(current));
    const result = applyAction(current, actor, action, { decisionId: id });
    assert(result.ok, result.reason);
    current = result.checkpoint;
  };
  const chooser = describeMatchDecision(restoreMatch(current)).actor;
  play({ type: 'setup-token', tokenId: 'd4' });
  play({ type: 'setup-token', tokenId: 'skip' });
  const opened = restoreMatch(current);
  assert.equal(opened.rulesVersion, PHASE_40_RULES_VERSION);
  assert.deepEqual(opened.participants[chooser].diceBag.recipe, [6, 6, 6, 4]);
  assert.equal(opened.participants[chooser].diceBag.dice.at(-1).sides, 4);
  play({ type: 'pass-spell' });
  const ready = restoreMatch(current);
  const { actor, id } = describeMatchDecision(ready);
  const [{ id: dieId, value }] = ready.participants[actor].diceBag.dice;
  for (const side of ['player', 'rival']) {
    assert.deepEqual(projectMatch(ready, side).state.participants[actor].diceBag.dice, ready.participants[actor].diceBag.dice);
  }
  const initialBytes = JSON.stringify(current);
  assert.equal(applyAction(current, actor, { type: 'roll', dieIds: ['missing'] }, { decisionId: id }).ok, false);
  assert.equal(JSON.stringify(current), initialBytes);
  const action = { type: 'roll', dieIds: [dieId] };
  const live = applyAction(current, actor, action, { decisionId: id });
  const reconnected = applyAction(clone(current), actor, action, { decisionId: id });
  assert(live.ok, live.reason);
  assert.deepEqual(live.checkpoint, reconnected.checkpoint);
  assert.equal(live.state.lastRoll.value, value);
  assert(!live.state.participants[actor].diceBag.dice.some(die => die.id === dieId));
});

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
