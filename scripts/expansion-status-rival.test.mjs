import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { combatSetupOutcomes, describeLandingCombat, prepareCombat } from '../combat.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createGameplayAudio } from '../gameplay-audio.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { candidates, loadouts } from '../rival-candidates.js';
import { pickRival } from '../rival-evaluator.js';
import { forkPublic, publicBattle, rivalPublicState } from '../rival-public.js';
import { PHASES, checkSpell, previewSpell } from '../rules.js';
import { makeStatus, statusAtProjectedRoll } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = filename => JSON.parse(readFileSync(new URL(filename, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(filename => /^power-crystals-expansion-[a-z]+\.json$/.test(filename))
  .flatMap(filename => validateExpansionCards(read(`../assets/${filename}`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });

function fixture(phase = PHASES.SPELL, turnOrder = ['rival', 'player']) {
  const state = createInitialState();
  return Object.assign(state, { activeParticipant: turnOrder[0], turnOrder, phase });
}

function place(state, id, owner, cardId = 'card_94', extras = {}) {
  const [instance] = expandRecipe({ [cardId]: 1 });
  const { attack, health, maxHealth } = cardsById[cardId];
  return Object.assign(state.territories[id], { owner, level: 3, creature: { instance, attack, health, maxHealth, ...extras } });
}

test('Public Rival state copies the separate status area and exposes counts without draw pile identities', () => {
  const state = fixture();
  const tile = place(state, 1, 'player');
  tile.status = makeStatus('life-ward', 'card_421', 1, 'player', state);
  state.participants.player.statuses = [makeStatus('spell-guard', 'card_329', 'player', 'player', state)];
  state.areaStatuses['land-lock'] = makeStatus('land-lock', 'card_351', 'land-lock', 'rival', state);
  state.participants.player.drawPile = expandRecipe({ card_94: 3 });
  const publicState = rivalPublicState(state);
  assert.equal(publicState.participants.player.drawCount, 3);
  assert.equal(Object.hasOwn(publicState.participants.player, 'drawPile'), false);
  assert.notStrictEqual((publicState.participants.player.statuses[0] ?? null), (state.participants.player.statuses[0] ?? null));
  assert.deepEqual(publicState.participants.player.statuses[0].expiry, state.participants.player.statuses[0].expiry);
  assert.notStrictEqual(publicState.territories[1].status, tile.status);
  assert.deepEqual(publicState.areaStatuses, state.areaStatuses);
  const scratch = forkPublic(publicState);
  delete scratch.areaStatuses['land-lock'];
  assert.equal(publicState.areaStatuses['land-lock'].id, 'land-lock');
  assert.equal(state.areaStatuses['land-lock'].id, 'land-lock');
});

for (const order of [['rival', 'player'], ['player', 'rival']]) {
  test(`Rival clock preserves a later recipient's status through its last legal roll (${order.join(', ')})`, () => {
    const state = fixture(PHASES.SPELL, order);
    const [first, second] = order;
    state.activeParticipant = second;
    state.turnIndex = 1;
    const status = makeStatus('toll-lock', 'card_335', first, second, state);
    state.participants[first].statuses = [status];
    const projection = rivalPublicState(state);
    assert.deepEqual(statusAtProjectedRoll(projection, first, (projection.participants[first].statuses[0] ?? null), 1), status);
    assert.equal(statusAtProjectedRoll(projection, first, (projection.participants[first].statuses[0] ?? null), 2), null);
    assert.equal((state.participants[first].statuses[0] ?? null), status);
  });
}

test('Rival distinguishes selection and direct Health protection when choosing Force Bolt', () => {
  const state = fixture();
  const [bolt] = expandRecipe({ card_409: 1 });
  state.participants.rival.hand = [bolt];
  place(state, 1, 'player', 'card_94', { health: 10 }).status = makeStatus('land-ward', 'card_405', 1, 'player', state);
  place(state, 2, 'player', 'card_94', { health: 10 }).status = makeStatus('life-ward', 'card_421', 2, 'player', state);
  place(state, 3, 'player', 'card_94', { health: 10 });
  const projection = rivalPublicState(state);
  const live = checkSpell(state, 'rival', bolt.instanceId, cardsById);
  const found = pickRival(projection, 'spell', cardsById);
  assert.deepEqual(live.targets.map(target => target.id), [2, 3]);
  const warded = previewSpell(state, 'rival', bolt.instanceId, 2, cardsById);
  assert.deepEqual([warded.target.health, warded.target.after], [10, 10]);
  assert.deepEqual([found.type, found.targetId], ['spell', 3]);
  delete state.territories[3].creature;
  assert.equal(pickRival(rivalPublicState(state), 'spell', cardsById).type, 'pass');
});

test('Rival prices a cleansing effect without spending, drawing or consuming live status', () => {
  const state = fixture();
  const [cleanse] = expandRecipe({ card_355: 1 });
  state.participants.rival.hand = [cleanse];
  state.participants.player.hand = expandRecipe({ card_94: 6 });
  state.participants.player.statuses = [makeStatus('hand-stipend', 'card_365', 'player', 'player', state)];
  const before = JSON.stringify(state);
  const found = pickRival(rivalPublicState(state), 'spell', cardsById);
  assert.deepEqual([found.type, found.targetId], ['spell', 'player']);
  assert.equal(JSON.stringify(state), before);
});

test('Rival applies landing toll and command gates to the same candidates as Player', () => {
  const state = fixture(PHASES.LANDING_DECISION);
  state.hasRolled = true;
  state.participants.rival.position = 2;
  state.lastLanding = { id: 1, visitor: 'rival', spaceId: 2 };
  state.participants.rival.hand = expandRecipe({ card_94: 1 });
  const enemy = place(state, 2, 'player');
  enemy.status = makeStatus('safe-haven', 'card_419', 2, 'player', state);
  let projection = rivalPublicState(state);
  assert.deepEqual([...candidates(projection, 'landing', cardsById, { economy: deriveEconomy(projection) })], [{ type: 'toll', toll: 0 }]);
  state.phase = PHASES.LANDING;
  state.participants.rival.position = 3;
  state.commandSpaces = [4];
  place(state, 4, 'rival');
  state.areaStatuses['land-lock'] = makeStatus('land-lock', 'card_351', 'land-lock', 'player', state);
  state.participants.rival.statuses = [makeStatus('summon-ban', 'card_449', 'rival', 'player', state)];
  projection = rivalPublicState(state);
  const actions = [...candidates(projection, 'board', cardsById, { economy: deriveEconomy(projection) })];
  assert.ok(actions.some(action => action.command?.kind === 'move'));
  assert.ok(actions.every(action => action.type !== 'summon' && !['improve', 'exchange'].includes(action.command?.kind)));
});

test('Rival enumerates normal commands on distant territory while Remote command is active', () => {
  const state = fixture(PHASES.LANDING);
  state.hasRolled = true;
  state.participants.rival.position = 2;
  state.participants.rival.crystals = 1_000;
  place(state, 11, 'rival');
  const legalCommands = () => {
    const projection = rivalPublicState(state);
    return [...candidates(projection, 'board', cardsById, { economy: deriveEconomy(projection) })]
      .filter(action => action.type === 'command');
  };
  assert.equal(legalCommands().length, 0);
  for (const [statusId, cardId] of [['far-command', 'card_439'], ['quick-command', 'card_461']]) {
    state.participants.rival.statuses = [makeStatus(statusId, cardId, 'rival', 'rival', state)];
    assert.ok(legalCommands().some(action => action.command.spaceId === 11 && action.command.kind === 'improve'));
  }
  state.boardActionUsed = true;
  assert.equal(legalCommands().length, 0);
});

test('Public combat forecasts enumerate the same Wild Form and player-status outcomes as live combat', () => {
  const state = fixture();
  state.participants.player.statuses = [makeStatus('guard-chant', 'card_469', 'player', 'player', state)];
  place(state, 2, 'player').status = makeStatus('wild-form', 'card_406', 2, 'player', state);
  const [instance] = expandRecipe({ card_94: 1 });
  const battle = describeLandingCombat(state, { id: 1, visitor: 'rival', spaceId: 2 }, instance, cardsById.card_94, cardsById);
  const projected = publicBattle(battle);
  const outcomes = combatSetupOutcomes(projected);
  assert.equal(outcomes.length, 7);
  for (const { setupRolls } of outcomes) {
    const forecast = prepareCombat(projected, {}, { setupRolls });
    const live = prepareCombat(battle, {}, { setupRolls });
    assert.deepEqual([forecast.invader, forecast.defender, forecast.setupRandomness], [live.invader, live.defender, live.setupRandomness]);
  }
  const banned = { ...rivalPublicState(state).participants.rival, hand: expandRecipe({ card_173: 1 }),
    statuses: [makeStatus('summon-ban', 'card_449', 'rival', 'player', state)] };
  assert.deepEqual(loadouts(banned, battle.invader, cardsById), [null]);
});

test('Rival forecasts Checkpoint Pass income on the next Base passage without crediting it immediately', () => {
  const state = fixture();
  const [pass] = expandRecipe({ card_420: 1 });
  const { rival } = state.participants;
  rival.hand = [pass];
  rival.position = 23;
  const before = rival.crystals;
  const pick = pickRival(rivalPublicState(state), 'spell', cardsById);
  assert.deepEqual([pick.type, pick.targetId], ['spell', 'rival']);
  assert.deepEqual([rival.crystals, rival.checkpoints.A, rival.checkpoints.B], [before, false, false]);
});

test('Area status audio emits one cue on application and removal and stays silent on redraws', () => {
  const state = fixture();
  const played = [];
  const observer = createGameplayAudio({ playSfx: id => played.push(id) }, { schedule: fn => fn() });
  assert.deepEqual(observer.observe(state), ['match_start']);
  state.areaStatuses['land-lock'] = makeStatus('land-lock', 'card_351', 'land-lock', 'rival', state);
  assert.deepEqual(observer.observe(state), ['status_apply']);
  assert.deepEqual(observer.observe(state), []);
  delete state.areaStatuses['land-lock'];
  assert.deepEqual(observer.observe(state), ['status_expire']);
  assert.deepEqual(played, ['match_start', 'status_apply', 'status_expire']);
});
