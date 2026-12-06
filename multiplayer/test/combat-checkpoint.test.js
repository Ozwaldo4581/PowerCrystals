import assert from 'node:assert/strict';
import test from 'node:test';
import { captureCombatContinuation, HAND_LIMIT, PHASES } from '../../rules.js';
import { createInitialState } from '../../state.js';
import { authoritativeTwin, constantRandomness, insertCard, occupy } from './engine-fixtures.js';

test('a terminal combat checkpoint preserves a generated replacement while the defender discards', () => {
  const state = createInitialState({ matchId: 'terminal-combat', postMovementActions: true });
  const spaceId = 9;
  Object.assign(state, {
    activeParticipant: 'player', turnOrder: ['player', 'rival'], hasRolled: true, phase: PHASES.LANDING_DECISION,
    lastLanding: Object.freeze({ id: 1, visitor: 'player', spaceId }),
  });
  const { player, rival } = state.participants;
  player.position = spaceId;
  player.crystals = rival.crystals = 600;
  occupy(state, spaceId, 'rival', 'card_119', { attack: 0, health: 1 }); // Oracle draws on defeat.
  const ashbird = insertCard(state, 'player', 'card_95', 'ashbird');
  const necklace = insertCard(state, 'player', 'card_268', 'doom-necklace');
  for (let index = 0; index < HAND_LIMIT; index++) {
    insertCard(state, 'rival', 'card_16', `hand-${index}`);
  }
  const drawn = insertCard(state, 'rival', 'card_18', 'draw', 'drawPile');
  const restore = constantRandomness();
  const game = authoritativeTwin(state, restore(), restore);

  game.play('player', { type: 'invade', instanceId: ashbird });
  game.play('player', { type: 'equip', instanceId: necklace });
  game.reconstruct();
  game.play('rival', { type: 'equip', instanceId: null });
  assert.equal(game.decision().actor, 'rival');
  assert.equal(game.decision().kind, 'discard');
  const [replacement] = captureCombatContinuation(state).generatedCards;
  assert.notEqual(replacement.instanceId, ashbird);
  assert.equal(replacement.cardId, 'card_95');
  assert(player.hand.includes(replacement));
  assert.equal(state.destructionCount, 2);
  const paid = [player.crystals, rival.crystals];
  game.reconstruct();
  game.play('rival', { type: 'discard', instanceId: drawn });
  assert.equal(game.decision().kind, 'combat-continue');
  assert.equal(player.hand.filter(card => card === replacement).length, 1);
  assert.equal(rival.spent.filter(card => card.instanceId === drawn).length, 1);
  assert.equal(state.destructionCount, 2);
  assert.deepEqual([player.crystals, rival.crystals], paid);
  game.reconstruct();
  game.play('player', { type: 'continue-combat' });
  game.reconstruct();
  game.play('rival', { type: 'continue-combat' });
  assert.equal(state.combatResult, null);
  assert.equal(state.battleHistory.length, 1);
  game.compare();
});
