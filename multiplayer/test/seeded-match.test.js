import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canPassPostMovement, chooseTurnOrder } from '../../rules.js';
import { createMatchAudit } from '../../simulation-audit.js';
import { createInitialState } from '../../state.js';
import { createRoomDecks } from '../catalog.js';
import { createMatchRandomness } from '../random.js';
import { initializeMatch } from '../runtime.js';
import { authoritativeTwin, cardsById, constantRandomness, decksById, deterministicRandomness, insertCard, occupy } from './engine-fixtures.js';
import { createPlayPolicy } from './play-policy.js';

const expansionIds = [438, 5, 21, 38, 43, 70, 83, 3, 48, 301, 425, 8, 16, 20, 22, 56, 103, 112, 119, 264, 295, 402, 422, 424, 452];
const expansionRecipe = Object.fromEntries(expansionIds.map(id => [`card_${id}`, 2]));
const expansionDecks = createRoomDecks(expansionRecipe, decksById.starter_fire_earth.recipe);
const forcedRecovery = new Set(['setup-token', 'direction', 'exchange', 'equipment', 'combat-choice', 'combat-continue',
  'discard', 'private-pile', 'liquidation', 'quick-action']);
const actionLimit = 3_000;

const cases = [
  { name: 'fixed decks with Player 1 first', seed: 20270701, recipes: decksById, winner: 'rival', round: 62 },
  { name: 'fixed decks with Player 2 first', seed: 4294967246, recipes: decksById, winner: 'player', round: 60 },
  { name: 'expansion versus starter', seed: 20270701, recipes: expansionDecks, winner: 'rival', round: 67 },
];

for (const { name, seed, recipes, winner, round } of cases) {
  test(`seeded match recovery through normal Base victory for ${name}`, t => {
    const matchId = `seeded-recovery-${seed}`;
    const randomness = deterministicRandomness(seed);
    const state = initializeMatch({ matchId, identityKey: [0, 1, 2, 3], cardsById, decksById: recipes, rulesVersion: 39, ...randomness });
    // The historical auditor identifies sides by their names in emitted log entries.
    state.participants.player.name = 'Player';
    state.participants.rival.name = 'Rival';
    const audit = createMatchAudit(cardsById, { twoSpellPhases: true, postMovementActions: true, auditParticipantStatuses: true });
    const twin = authoritativeTwin(state, randomness, createMatchRandomness, recipes);
    const choose = createPlayPolicy(seed, cardsById);
    const recovered = new Set();
    let actions = 0;
    let reconstructions = 0;
    while (!state.matchResult) {
      const { actor, action, decision } = choose(state);
      assert.ok(actions++ < actionLimit, `Action budget exhausted in ${decision} in round ${state.round}.`);
      if ((forcedRecovery.has(decision) && !recovered.has(decision)) || actions % 29 === 0) {
        twin.reconstruct();
        recovered.add(decision);
        reconstructions++;
      }
      twin.play(actor, action);
      if (state.setup.status === 'finalized') audit.observe(state);
    }
    twin.compare();
    assert.deepEqual([state.matchResult.reason, state.matchResult.winner, state.matchResult.finalRound], ['base-victory', winner, round]);
    assert.ok(state.battleHistory.length > 10);
    for (const kind of ['setup-token', 'equipment', 'combat-continue', 'discard', 'liquidation']) assert.ok(recovered.has(kind), kind);
    if (recipes === expansionDecks) assert.ok(recovered.has('private-pile'));
    const orders = Object.values(audit.postMovement);
    assert.ok(orders.some(stats => stats.spellBeforeBoard > 0));
    assert.ok(orders.some(stats => stats.boardBeforeSpell > 0));
    t.diagnostic(`${actions} actions, ${reconstructions} reconstructions, ${state.battleHistory.length} battles, ${[...recovered].join(', ')}`);
  });
}

test('ordinary starting cards fuse to Twin Golem and then Titan Golem in one recoverable match', () => {
  const state = createInitialState({ matchId: 'two-golem-fusions', postMovementActions: true });
  chooseTurnOrder(state, () => 0);
  for (const participant of Object.values(state.participants)) participant.crystals = 2_000;
  const defender = occupy(state, 1, 'rival', 'card_23');
  const firstInvader = insertCard(state, 'player', 'card_16', 'first-invader');
  const secondInvader = insertCard(state, 'player', 'card_16', 'second-invader');
  const standStill = insertCard(state, 'player', 'card_388', 'second-roll');
  const firstAssist = insertCard(state, 'rival', 'card_51', 'first-assist');
  const secondAssist = insertCard(state, 'rival', 'card_6', 'second-assist');
  for (const actor of ['player', 'rival']) insertCard(state, actor, 'card_288', `${actor}-next-draw`, 'drawPile');
  const restore = constantRandomness();
  const game = authoritativeTwin(state, restore(), restore);

  function resolveInvasion(instanceId, assist, result) {
    game.play('player', { type: 'roll' });
    game.play('player', { type: 'invade', instanceId });
    game.play('player', { type: 'equip', instanceId: null });
    game.reconstruct();
    game.play('rival', { type: 'equip', instanceId: assist });
    const transformed = state.combatResult.record.events.find(event => event.type === 'permanent_transformation');
    assert.equal(transformed.to.cardId, result);
    game.reconstruct();
    game.play('rival', { type: 'continue-combat' });
    game.play('player', { type: 'continue-combat' });
    assert.deepEqual(state.territories[1].creature.instance, { instanceId: defender, cardId: result });
  }

  function finishTurn(actor) {
    if (canPassPostMovement(state, actor, cardsById)) game.play(actor, { type: 'pass-post-movement' });
    game.play(actor, { type: 'end-turn' });
  }

  game.play('player', { type: 'pass-spell' });
  resolveInvasion(firstInvader, firstAssist, 'card_23_1');
  finishTurn('player');
  game.play('rival', { type: 'pass-spell' });
  game.play('rival', { type: 'roll' });
  finishTurn('rival');
  game.play('player', { type: 'spell', instanceId: standStill, targetId: 'player' });
  resolveInvasion(secondInvader, secondAssist, 'card_6_1');
  game.compare();
});
