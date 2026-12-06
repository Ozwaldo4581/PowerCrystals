import { calculateMatchReward, MATCH_REWARD_RULES_VERSION } from '../match-rewards.js';

export function finalPower(totalPower, ownedValue = 0, shareValue = 0) {
  return { totalPower, wallet: totalPower - ownedValue - shareValue, ownedValue, shareValue,
    territoryCount: Number(ownedValue > 0), lapsCompleted: 1 };
}

export function completedMatch(matchId, { winner = 'player', reason = 'base-victory', player = 5250, rival = 3000,
  finalRound = reason === 'round-limit' ? 100 : 38 } = {}) {
  return { matchId, reason, winner, finalRound, participants: {
    player: typeof player === 'number' ? finalPower(player) : player,
    rival: typeof rival === 'number' ? finalPower(rival) : rival,
  } };
}

export function calculateReward(result, participantId = 'player') {
  return calculateMatchReward(result, participantId, MATCH_REWARD_RULES_VERSION);
}
