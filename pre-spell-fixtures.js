// Stage 1–5 fixtures assume no one casts on the tested human turn. Explicitly
// pass at their roll boundary; Stage 6 checks use the unwrapped entry points.
import { PHASES, commitRoll as roll, passSpell, stepMovement as hop, commitExchange } from './rules.js';
import { createSession as session } from './session.js';
export * from './rules.js';
export * from './session.js';
export { chooseRivalSummon, chooseRivalImprovement } from './rival-fixture-tools.js';

export function commitRoll(state, actor, rng) {
  if (state.phase === PHASES.SPELL) passSpell(state, actor);
  return roll(state, actor, rng);
}

// Older rules fixtures exercise their original no-trade scenarios.
export function stepMovement(state) {
  const step = hop(state);
  if (!step.exchangeVisit) return step;
  const pass = commitExchange(state, step.exchangeVisit.actor, step.exchangeVisit, null);
  return pass.ok ? hop(state) : pass;
}

export function createSession(options) {
  const game = session(options);
  return { ...game, roll() { game.passSpell(); return game.roll(); } };
}

// Keep the exact recipe but reserve Rival's removal spell for later than the
// toll/renewal fixtures, which need their Rat to remain on the board.
export function deferRivalForceBolts(state) {
  const { drawPile } = state.participants.rival;
  const bolts = drawPile.filter(card => card.cardId === 'card_409');
  drawPile.splice(0, drawPile.length, ...bolts, ...drawPile.filter(card => card.cardId !== 'card_409'));
}
