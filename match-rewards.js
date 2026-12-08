import { CONFIG, PHASE_40_RULES_VERSION, usesPhase40, victoryTarget } from './config.js';

export const MATCH_REWARD_RULES_VERSION = 1;

const normalReasons = new Set(['base-victory', 'round-limit']);
const ineligibleReasons = new Set(['concession', 'dev-victory', 'abandoned', 'expired', 'canceled', 'canceled-setup']);
const isParticipant = id => id === 'player' || id === 'rival';
const isAmount = value => Number.isSafeInteger(value) && value >= 0;
const isIdentity = value => typeof value === 'string' && value.trim() === value && value.length > 0;

function validPower(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return false;
  const { totalPower, wallet, ownedValue, shareValue } = snapshot;
  return [totalPower, wallet, ownedValue, shareValue].every(isAmount) && totalPower === wallet + ownedValue + shareValue;
}

/** Calculate from the immutable result committed by the match rules. */
export function calculateMatchReward(result, participantId, rulesVersion) {
  if (rulesVersion !== MATCH_REWARD_RULES_VERSION || !isParticipant(participantId) || !result) return null;
  const { matchId, reason, winner, finalRound, participants } = result;
  const eligible = normalReasons.has(reason);
  if (!isIdentity(matchId) || (!eligible && !ineligibleReasons.has(reason)) ||
      !Number.isSafeInteger(finalRound) || finalRound < 1 || finalRound > CONFIG.roundLimit ||
      (winner !== null && !isParticipant(winner)) ||
      ((reason === 'base-victory' || reason === 'concession' || reason === 'dev-victory') && winner === null) ||
      !validPower(participants?.player) || !validPower(participants?.rival)) return null;
  if (reason === 'base-victory' && participants[winner].totalPower < victoryTarget(result)) return null;
  if (reason === 'round-limit') {
    if (finalRound !== CONFIG.roundLimit) return null;
    const playerPower = participants.player.totalPower;
    const rivalPower = participants.rival.totalPower;
    const higherPower = playerPower === rivalPower ? null : playerPower > rivalPower ? 'player' : 'rival';
    if (winner !== higherPower) return null;
  }
  const finalTotalPower = participants[participantId].totalPower;
  const outcome = winner === null ? 'draw' : winner === participantId ? 'victory' : 'defeat';
  return Object.freeze({ eligible, matchId, participantId, rulesVersion, reason, outcome, finalTotalPower,
    ...(usesPhase40(result) && { matchRulesVersion: result.rulesVersion }),
    cr: eligible ? Math.floor(finalTotalPower / 100) : 0, packCount: Number(eligible && outcome === 'victory') });
}

/** Validate computed claims both at the profile boundary and when reading new receipts. */
export function isMatchReward(reward) {
  return reward?.eligible === true && reward.rulesVersion === MATCH_REWARD_RULES_VERSION &&
    isIdentity(reward.matchId) && isParticipant(reward.participantId) && normalReasons.has(reward.reason) &&
    (reward.outcome === 'victory' || reward.outcome === 'defeat' ||
      (reward.outcome === 'draw' && reward.reason === 'round-limit')) &&
    (reward.matchRulesVersion === undefined || reward.matchRulesVersion === PHASE_40_RULES_VERSION) &&
    (reward.reason !== 'base-victory' || reward.outcome !== 'victory' ||
      reward.finalTotalPower >= victoryTarget({ rulesVersion: reward.matchRulesVersion })) &&
    isAmount(reward.finalTotalPower) && reward.cr === Math.floor(reward.finalTotalPower / 100) &&
    reward.packCount === Number(reward.outcome === 'victory');
}
