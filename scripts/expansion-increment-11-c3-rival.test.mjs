import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { describeMovementCombat } from '../combat.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { candidates } from '../rival-candidates.js';
import { equipmentPlan, pickRival } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { checkSpell, commitEquipment, commitInvasion, PHASES } from '../rules.js';
import { makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), { ordinary, generated });
const fresh = id => expandRecipe({ [id]: 1 })[0];
const noSample = () => assert.fail('Rival cannot sample live randomness.');

function creature(cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  return { instance: fresh(cardId), attack, health, maxHealth, ...stats };
}

function occupy(state, id, owner, cardId, stats) {
  const tile = state.territories[id];
  Object.assign(tile, { owner, level: 5, creature: creature(cardId, stats) });
  return tile;
}

function commandFixture(cardId, stats) {
  const state = createInitialState();
  Object.assign(state, { phase: PHASES.LANDING, activeParticipant: 'rival', hasRolled: true, commandSpaces: [2] });
  Object.assign(state.participants.rival, { position: 2, crystals: 500 });
  state.participants.player.position = 1;
  occupy(state, 2, 'rival', cardId, stats);
  return state;
}

test('Rival prices Reaper’s printed reset, lost status and paid command on a public scratch board', () => {
  const state = commandFixture('card_73', { health: 1, maxHealth: 80, attack: 90 });
  const tile = state.territories[2];
  const pick = view => pickRival(view, 'board', cards, action => action.type === 'pass' || action.command?.kind === 'activate');
  tile.status = makeStatus('death-sentence', 'card_447', 2, 'player', state);
  const snapshot = rivalPublicState(state);
  const before = structuredClone(state);
  const decision = pick(snapshot);
  assert.equal(decision.command?.kind, 'activate');
  assert.equal(decision.quote.cost, 50);
  assert.deepEqual(decision.quote.effectResult.transformation.stats, { attack: 20, health: 50, maxHealth: 50 });
  assert.equal(decision.quote.effectResult.transformation.clearedStatusId, 'death-sentence');
  assert.deepEqual(state, before);
  assert.deepEqual(snapshot, rivalPublicState(state));

  tile.status = makeStatus('life-ward', 'card_421', 2, 'rival', state);
  tile.creature.health = 80;
  assert.equal(pick(rivalPublicState(state)).type, 'pass');
  state.participants.rival.crystals = 49;
  const unfunded = rivalPublicState(state);
  assert.equal([...candidates(unfunded, 'board', cards, { economy: deriveEconomy(unfunded) })]
    .some(action => action.command?.kind === 'activate'), false);
});

test('Rival’s Bone Guardian command offers legal visible Skeleton Guards and favors rescuing its own', () => {
  const state = commandFixture('card_151');
  const own = occupy(state, 3, 'rival', 'card_50', { attack: 3, health: 1 });
  own.status = makeStatus('death-sentence', 'card_447', 3, 'player', state);
  const protectedTarget = occupy(state, 4, 'player', 'card_50');
  protectedTarget.status = makeStatus('land-ward', 'card_405', 4, 'player', state);
  const view = rivalPublicState(state);
  const available = [...candidates(view, 'board', cards, { economy: deriveEconomy(view) })]
    .filter(action => action.command?.kind === 'activate');
  assert.deepEqual(available.map(action => action.command.target), [3]);
  const decision = pickRival(view, 'board', cards, action => action.type === 'pass' || action.command?.kind === 'activate');
  assert.equal(decision.command?.target, 3);
  assert.equal(decision.quote.cost, 60);
  assert.equal(decision.quote.effectResult.transformation.toCardId, 'card_151');
  assert.deepEqual(view, rivalPublicState(state));
});

test('Rival respects Titan Golem selection immunity and Sword Queen’s damage-only immunity', () => {
  const state = createInitialState();
  Object.assign(state, { phase: PHASES.SPELL, activeParticipant: 'rival' });
  const bolt = fresh('card_409');
  state.participants.rival.hand = [bolt];
  occupy(state, 2, 'player', 'card_6_1', { health: 1 });
  occupy(state, 3, 'player', 'card_229_1', { health: 1 });
  occupy(state, 4, 'player', 'card_16', { health: 1 });
  assert.deepEqual(checkSpell(state, 'rival', bolt.instanceId, cards).targets.map(target => target.id), [3, 4]);
  assert.equal(pickRival(rivalPublicState(state), 'spell', cards).targetId, 4);
  Object.assign(state.territories[4], { creature: null, owner: null });
  assert.equal(pickRival(rivalPublicState(state), 'spell', cards).type, 'pass');
});

test('Rival chooses current-slot fusions using public replies even when a Player commitment differs', () => {
  const random = Math.random;
  Math.random = noSample;
  try {
    for (const [hostId, assistId] of [['card_23', 'card_51'], ['card_51', 'card_23'], ['card_23_1', 'card_6']]) {
      const state = createInitialState();
      const spaceId = 2;
      const landing = { id: 1, visitor: 'player', spaceId };
      const [invader, vest, assist] = ['card_16', 'card_286', assistId].map(fresh);
      Object.assign(state, { phase: PHASES.LANDING_DECISION, activeParticipant: 'player', hasRolled: true, lastLanding: landing });
      Object.assign(state.participants.player, { position: spaceId, hand: [invader, vest], crystals: 500 });
      Object.assign(state.participants.rival, { hand: [assist], crystals: 500 });
      occupy(state, spaceId, 'rival', hostId, { health: 1 });
      const second = structuredClone(state);
      for (const [match, equipmentId] of [[state, vest.instanceId], [second, null]]) {
        const invasion = commitInvasion(match, 'player', match.lastLanding, invader.instanceId, cards);
        assert.equal(invasion.ok, true, invasion.reason);
        const locked = commitEquipment(match, 'player', match.equipmentDecision, equipmentId, cards, noSample);
        assert.equal(locked.ok, true, locked.reason);
      }
      const before = [state, second].map(match => structuredClone(match));
      const view = rivalPublicState(state);
      const alternative = rivalPublicState(second);
      assert.deepEqual(view, alternative);
      const plan = snapshot => equipmentPlan(snapshot, snapshot.equipmentDecision.battle, 'defender', cards);
      const decision = plan(view);
      assert.equal(decision.instanceId, assist.instanceId, hostId);
      assert.deepEqual(decision, plan(alternative));
      assert.deepEqual([state, second], before);
      assert.deepEqual(view, rivalPublicState(state));
    }
  } finally {
    Math.random = random;
  }
});

test('Rival values the defender’s settled Dragonling after Flame Dragon wins and reverts', () => {
  const state = createInitialState();
  const score = cardId => {
    occupy(state, 2, 'rival', cardId);
    const invader = creature('card_19', { attack: 0, health: 1 });
    const battle = publicBattle(describeMovementCombat(state, 3, 2, 'player', invader, cards));
    const view = rivalPublicState(state);
    return equipmentPlan(view, battle, 'defender', cards).score;
  };
  assert.equal(score('card_76_1'), score('card_76'));
});

test('Rival values a retreat’s changed hand identity only when the creature fits in hand', () => {
  const state = createInitialState();
  state.participants.rival.crystals = 500;
  occupy(state, 2, 'player', 'card_122', { attack: 0 });
  const score = cardId => {
    const battle = publicBattle(describeMovementCombat(state, 3, 2, 'rival', creature(cardId), cards));
    return equipmentPlan(rivalPublicState(state), battle, 'invader', cards).score;
  };

  // The defender blocks both Fire creatures and cannot damage either. Dragonling’s ordinary hand use is live.
  assert.ok(score('card_76_1') > score('card_76'));
  state.participants.rival.hand = expandRecipe({ card_409: 6 });
  assert.equal(score('card_76_1'), score('card_76'));
});
