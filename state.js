import { CONFIG, MAP, isVictoryTarget, usesPhase40, SPACE_TYPES, RULES_PROFILE } from './config.js';
import { deriveEconomy } from './economy.js';
import { emptyHoldings } from './shares.js';

function createParticipant(id, name) {
  return {
    id,
    name,
    position: 0,
    direction: 'clockwise',
    crystals: CONFIG.startingCrystals,
    shares: emptyHoldings(),
    lapsCompleted: 0,
    checkpoints: { A: false, B: false },
    statuses: Object.freeze([]),
    hand: [],
    drawPile: [],
    spent: [],
  };
}

let matchSequence = 0;

export function createInitialState({ legacySingleSpellPhase = false, postMovementActions = false, matchId, identityKey,
  rulesVersion, victoryTarget } = {}) {
  if (victoryTarget !== undefined && !isVictoryTarget(victoryTarget)) throw new RangeError('Invalid victory target.');
  const territories = {};
  for (const space of MAP.spaces) {
    if (!SPACE_TYPES[space.type].special) {
      territories[space.id] = {
        owner: null,
        element: SPACE_TYPES[space.type].label,
        level: CONFIG.territoryStartLevel,
        baseValue: CONFIG.territoryBaseValue,
        creature: null,
      };
    }
  }
  const state = {
    rulesProfile: RULES_PROFILE,
    ...(rulesVersion !== undefined && { rulesVersion }),
    ...(victoryTarget !== undefined && { victoryTarget }),
    matchId: matchId ?? globalThis.crypto?.randomUUID?.() ?? `match-${Date.now()}-${++matchSequence}`,
    ...((matchId !== undefined || usesPhase40({ rulesVersion })) && { matchSequences: {},
      identityKey: Array.from(identityKey ?? globalThis.crypto.getRandomValues(new Uint32Array(4))) }),
    matchResult: null,
    ...(legacySingleSpellPhase && { legacySingleSpellPhase }),
    ...(postMovementActions && !legacySingleSpellPhase && { postMovementActions, postMovementSpellUsed: false,
      postMovementExtraCast: false, postMovementPassed: false }),
    round: 1,
    marketAdjustments: Object.freeze(emptyHoldings()),
    phase: 'Start',
    activeParticipant: null,
    turnOrder: [],
    turnIndex: 0,
    hasRolled: false,
    boardActionUsed: false,
    boardActionsFinished: false,
    quickAction: null,
    commandSpaces: [],
    lastRoll: null,
    movement: null,
    exchangeVisit: null,
    spellLanding: null,
    log: [],
    participants: {
      player: createParticipant('player', 'Player'),
      rival: createParticipant('rival', 'Rival'),
    },
    areaStatuses: {},
    territories,
    selectedSpaceId: null,
    selectedInstanceId: null,
    pendingDiscard: null,
    lastLanding: null,
    tollObligation: null,
    pendingObligations: [],
    obligationSettlement: null,
    equipmentDecision: null,
    combatEncounter: null,
    combatChoice: null,
    combatResult: null,
    battleHistory: [],
    territoryUpgrades: [],
    creatureDeaths: [],
    destructionCount: 0,
    destructionHistory: [],
  };
  // Older rules consumers still inspect spell debt progress. Its state now belongs to the shared queue.
  Object.defineProperty(state, 'spellDebtQueue', { get: readSpellDebtQueue });
  return state;
}

export function readSpellDebtQueue() {
  const kind = this.obligationSettlement?.continuation.kind;
  return kind === 'spell' || kind === 'activated-ability' ? this.obligationSettlement : null;
}

export function totalPower(state, participantId) {
  return deriveEconomy(state).participants[participantId].totalPower;
}
