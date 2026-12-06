import { nextMatchSequence } from './match-identities.js';

const nextId = new WeakMap();

export function hasPendingObligations(state) {
  return state.tollObligation?.status === 'pending' || Boolean(state.pendingObligations?.length);
}

/** Record the committed amount and public provenance before any payment or liquidation. */
export function enqueueObligations(state, specs, continuation) {
  for (const { kind, debtor, creditor, amount, source, trigger } of specs) {
    if (!kind || !Object.hasOwn(state.participants, debtor) ||
        (creditor != null && (creditor === debtor || !Object.hasOwn(state.participants, creditor))) ||
        !Number.isSafeInteger(amount) || amount < 0 || !source?.name || !trigger?.kind ||
        !continuation?.kind || !continuation?.phase) {
      throw new TypeError('Invalid compulsory payment.');
    }
  }
  const resume = Object.freeze({ ...continuation });
  let sequence = nextId.get(state) ?? 0;
  const committed = specs.map(({ kind, debtor, creditor = null, amount, source, trigger, spaceId, landingId }) => Object.freeze({
    id: kind === 'toll' ? (state.matchSequences ? `${state.matchId}:toll:${landingId}` : `toll-${landingId}`) : state.matchSequences ?
      `${state.matchId}:obligation:${nextMatchSequence(state, 'obligation')}` : `obligation-${++sequence}`,
    kind, debtor, creditor, amount, paid: 0, remaining: amount, status: 'pending',
    source: Object.freeze({ ...source }), sourceName: source.name, trigger: Object.freeze({ ...trigger }),
    continuation: resume, resumePhase: resume.phase,
    ...(spaceId !== undefined && { spaceId }), ...(landingId !== undefined && { landingId }),
  }));
  nextId.set(state, sequence);
  (state.pendingObligations ??= []).push(...committed);
  return committed;
}

/** Apply the same spendable-cash transfer for a live payment or a public projection. */
export function applyObligationCash(state, { debtor, creditor, remaining }) {
  const payer = state.participants[debtor];
  const payment = Math.min(payer.crystals, remaining);
  payer.crystals -= payment;
  if (creditor != null) state.participants[creditor].crystals += payment;
  return payment;
}

/** Forecast known cash transfers on an isolated public fork. Future sales remain choices. */
export function projectObligations(state, obligations) {
  const unpaid = [];
  const outcomes = obligations.map(obligation => {
    const due = obligation.remaining ?? obligation.amount;
    const payment = applyObligationCash(state, { ...obligation, remaining: due });
    const remaining = due - payment;
    if (remaining) unpaid.push({ debtor: obligation.debtor, amount: remaining });
    return { obligation, paid: (obligation.paid ?? 0) + payment, remaining };
  });
  return { unpaid, outcomes };
}
