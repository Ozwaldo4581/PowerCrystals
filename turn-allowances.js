import { usesPhase40 } from './config.js';

export function beginTurnAllowances(state, actor) {
  if (!usesPhase40(state)) return;
  state.turnAllowances = { summon: false, spell: false, territory: false, equipment: false };
  const participant = state.participants[actor];
  participant.turnsStarted = (participant.turnsStarted ?? 0) + 1;
}

export function turnAllowanceStatus(state, action) {
  if (!usesPhase40(state)) return null;
  if (state.turnAllowances?.[action]) return 'Spent';
  return state.postMovementPassed ? 'Passed' : null;
}

export function turnAllowanceReason(state, action) {
  const status = turnAllowanceStatus(state, action);
  if (status === 'Spent') return `Your ${action} action has already been used.`;
  return status === 'Passed' ? 'You passed your remaining actions.' : null;
}

export function spendTurnAllowance(state, action) {
  if (usesPhase40(state)) state.turnAllowances = { ...state.turnAllowances, [action]: true };
}

export function markCreatureEntry(state, actor, creature) {
  if (usesPhase40(state)) {
    creature.readiness = Object.freeze({ controller: actor, turn: (state.participants[actor].turnsStarted ?? 0) + 1 });
  }
  return creature;
}

export function creatureReadinessReason(state, creature) {
  const gate = creature?.readiness;
  if (!usesPhase40(state) || !gate || (state.participants[gate.controller].turnsStarted ?? 0) >= gate.turn) return null;
  return 'Summoning sickness lasts until the start of this creature’s controller’s next turn.';
}
