import { isVictoryTarget } from '../config.js';
import { PLAYER_DECK_KEY, RIVAL_DECK_KEY } from '../match-deck.js';
import { catalog } from './catalog.js';
import { decodeMatchState, encodeMatchState } from './engine-state.js';
import { createMatchRandomness } from './random.js';
import { applyMatchAction, describeMatchDecision, initializeMatch } from './runtime.js';

export const MATCH_SCHEMA_VERSION = 1;
const PRESENTATION_LOG_LIMIT = 160;
const BATTLE_HISTORY_LIMIT = 8;

function makeOptions(recipes, randomness) {
  return {
    cardsById: catalog.cardsById,
    decksById: Object.freeze({
      [PLAYER_DECK_KEY]: Object.freeze({ recipe: Object.freeze({ ...recipes.player }) }),
      [RIVAL_DECK_KEY]: Object.freeze({ recipe: Object.freeze({ ...recipes.rival }) }),
    }),
    ...createMatchRandomness(randomness),
  };
}

export function createMatch({ matchId = crypto.randomUUID(), decksById, randomness, identityKey, rulesVersion, victoryTarget }) {
  const recipes = {
    player: Object.freeze({ ...decksById[PLAYER_DECK_KEY].recipe }),
    rival: Object.freeze({ ...decksById[RIVAL_DECK_KEY].recipe }),
  };
  const options = makeOptions(recipes, randomness);
  const state = initializeMatch({ matchId, identityKey, rulesVersion, victoryTarget, ...options });
  state.logStart = 0;
  return {
    schemaVersion: MATCH_SCHEMA_VERSION,
    matchId,
    recipes,
    engine: encodeMatchState(state, options),
    randomness: options.checkpoint(),
  };
}

function openCheckpoint(checkpoint) {
  if (checkpoint?.schemaVersion !== MATCH_SCHEMA_VERSION) throw new Error('Unsupported match checkpoint version.');
  const options = makeOptions(checkpoint.recipes, checkpoint.randomness);
  const state = decodeMatchState(checkpoint.engine, options);
  if (state.matchId !== checkpoint.matchId) throw new Error('Match checkpoint identity mismatch.');
  if ((state.victoryTarget !== undefined && !isVictoryTarget(state.victoryTarget)) ||
      (state.matchResult && state.matchResult.victoryTarget !== state.victoryTarget)) {
    throw new Error('Invalid match checkpoint victory target.');
  }
  return { state, options };
}

export function restoreMatch(checkpoint) {
  return openCheckpoint(checkpoint).state;
}

export function applyAction(checkpoint, actor, action, { decisionId } = {}) {
  // Keep the input checkpoint untouched until the room commits the action.
  // Rejecting any command discards all changes, including random samples.
  const { state, options } = openCheckpoint(checkpoint);
  if (decisionId !== undefined && action.type !== 'concede' && decisionId !== describeMatchDecision(state)?.id) {
    return { ok: false, code: 'stale_decision', reason: 'That decision has changed.', state };
  }
  const result = applyMatchAction(state, actor, action, options);
  if (!result.ok) return { ok: false, reason: result.reason };
  const expiredLogs = Math.max(0, state.log.length - PRESENTATION_LOG_LIMIT);
  state.log.splice(0, expiredLogs);
  state.logStart = (state.logStart ?? 0) + expiredLogs;
  state.battleHistory.splice(0, Math.max(0, state.battleHistory.length - BATTLE_HISTORY_LIMIT));
  return {
    ok: true,
    state,
    checkpoint: {
      ...checkpoint,
      engine: encodeMatchState(state, options),
      randomness: options.checkpoint(),
    },
  };
}
