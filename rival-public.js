import { lastDestroyedCreature } from './destruction.js';
import { getParticipantStatuses } from './shared-status.js';
import { publicDiceBag } from './dice-bag.js';
import { usesPhase40 } from './config.js';
import { visibleDiscard, visibleHand } from './hand-visibility.js';

// This is the only adapter allowed to read live match state for the evaluator.
// Copy fields explicitly: do not pass the state, UI selection, RNG, card piles,
// sealed/revealed combat records, or private match capabilities across this boundary.
const copyCard = ({ instanceId, cardId }) => ({ instanceId, cardId });
const copyAttachment = ({ instance, owner, bearerId, pricePaid, category }) =>
  ({ instance: copyCard(instance), owner, bearerId, pricePaid, category });
function copyStatus(status) {
  if (!status) return status;
  const { id, identity, sourceCardId, target, appliedBy, round, phase, expiry } = status;
  return { id, ...(identity && { identity }), sourceCardId, target, appliedBy, round, phase, expiry: expiry && {
    kind: expiry.kind, ...(expiry.participant !== undefined && { participant: expiry.participant }),
    ...(expiry.round !== undefined && { round: expiry.round }), ...(expiry.phase !== undefined && { phase: expiry.phase }),
  } };
}

function copyPaymentSource(source) {
  if (!source) return source;
  const { name, cardId, instanceId, controller, spaceId } = source;
  return Object.fromEntries(Object.entries({ name, cardId, instanceId, controller, spaceId }).filter(([, value]) => value !== undefined));
}

export function publicBattle(battle) {
  const fighter = ({ controller, cardId, cardName, instanceId, instance, affinity, affinities, permanentAttack,
    permanentCurrentHealth, permanentMaxHealth, adjacencyAttack, terrainBonusHealth, attachment, readiness, combatStatus, paidImmunity, afterCombatPayments }) =>
    ({ controller, cardId, cardName, instanceId, instance: copyCard(instance), affinity,
      ...(affinities && { affinities: [...affinities] }), permanentAttack,
      permanentCurrentHealth, permanentMaxHealth, adjacencyAttack, terrainBonusHealth,
      ...(attachment && { attachment: copyAttachment(attachment) }),
      ...(readiness && { readiness: { ...readiness } }),
      ...(combatStatus && { combatStatus: copyStatus(combatStatus) }),
      ...(paidImmunity && { paidImmunity: { costPerPoint: paidImmunity.costPerPoint, source: copyPaymentSource(paidImmunity.source) } }),
      ...(afterCombatPayments && { afterCombatPayments: afterCombatPayments.map(({ amount, debtorRole, creditorRole, source }) =>
        ({ amount, debtorRole, creditorRole, source: copyPaymentSource(source) })) }) });
  const { kind, spaceId, level, terrain, cost, activationCost, originId, landing, setupSnapshot, spellCombat,
    territoryStatus, territoryLevelRules, statusTiming } = battle;
  return { kind, spaceId, level, terrain, cost, activationCost, originId, landing: copyLanding(landing),
    ...(battle.rulesVersion !== undefined && { rulesVersion: battle.rulesVersion }),
    invader: fighter(battle.invader), defender: fighter(battle.defender),
    ...(spellCombat && { spellCombat: { caster: spellCombat.caster, cardId: spellCombat.cardId,
      instanceId: spellCombat.instanceId, cost: spellCombat.cost } }),
    ...(territoryStatus && { territoryStatus: copyStatus(territoryStatus) }),
    ...(territoryLevelRules && { territoryLevelRules: {
      areaLocked: territoryLevelRules.areaLocked, ownerFrozen: territoryLevelRules.ownerFrozen,
    } }),
    ...(statusTiming && { statusTiming: { round: statusTiming.round, phase: statusTiming.phase } }),
    ...(setupSnapshot && { setupSnapshot }) };
}
const copyLanding = landing => landing && { id: landing.id, visitor: landing.visitor, spaceId: landing.spaceId,
  ...(landing.spellPhase && { spellPhase: landing.spellPhase }) };

function copyObligation(debt) {
  if (!debt) return debt;
  const { id, kind, debtor, creditor, amount, paid, remaining, status, sourceName, spaceId, landingId, resumePhase, source, trigger, continuation } = debt;
  return { id, kind, debtor, creditor, amount, paid, remaining, status, sourceName, spaceId, landingId, resumePhase,
    ...(source && { source: copyPaymentSource(source) }),
    ...(trigger && { trigger: { kind: trigger.kind, spaceId: trigger.spaceId, landingId: trigger.landingId,
      originId: trigger.originId, targetId: trigger.targetId, target: trigger.target, role: trigger.role, stage: trigger.stage, attempt: trigger.attempt } }),
    ...(continuation && { continuation: { kind: continuation.kind, phase: continuation.phase } }) };
}

export function rivalPublicState(state, viewer = 'rival') {
  const { round, phase, activeParticipant, turnIndex, turnOrder, hasRolled, boardActionUsed, commandSpaces, legacySingleSpellPhase,
    pendingDiscard, lastLanding, tollObligation, pendingObligations, movement, exchangeVisit, equipmentDecision, quickAction,
    spellLanding } = state;
  const latestDeath = lastDestroyedCreature(state);
  const privateHands = usesPhase40(state);
  const discard = visibleDiscard(pendingDiscard, viewer, privateHands);
  return {
    round, phase, activeParticipant, turnIndex, turnOrder: [...turnOrder], hasRolled, boardActionUsed,
    ...(state.extraDieFor && { extraDieFor: state.extraDieFor }),
    ...(state.rulesVersion !== undefined && { rulesVersion: state.rulesVersion, turnAllowances: { ...state.turnAllowances } }),
    ...(state.victoryTarget !== undefined && { victoryTarget: state.victoryTarget }),
    ...(legacySingleSpellPhase && { legacySingleSpellPhase }),
    ...(state.postMovementActions && {
      postMovementActions: true, postMovementSpellUsed: state.postMovementSpellUsed,
      postMovementExtraCast: state.postMovementExtraCast, postMovementPassed: state.postMovementPassed,
    }),
    destructionCount: state.destructionCount ?? state.creatureDeaths.length,
    ...(latestDeath && { lastDestroyedCreature: copyCard(latestDeath) }),
    marketAdjustments: { ...state.marketAdjustments },
    areaStatuses: Object.fromEntries(Object.entries(state.areaStatuses ?? {}).map(([id, status]) => [id, copyStatus(status)])),
    commandSpaces: [...commandSpaces], pendingDiscard: discard && {
      actor: discard.actor, ...(discard.drawId && { drawId: discard.drawId }), resumePhase: discard.resumePhase,
    },
    ...(quickAction && { quickAction: { actor: quickAction.actor, spaceId: quickAction.spaceId, instanceId: quickAction.instanceId } }),
    ...(spellLanding && { spellLanding: { resumePhase: spellLanding.resumePhase } }),
    lastLanding: copyLanding(lastLanding), tollObligation: copyObligation(tollObligation),
    pendingObligations: (pendingObligations ?? []).map(copyObligation),
    movement: movement && { participant: movement.participant, index: movement.index, path: [...movement.path],
      kind: movement.kind, value: movement.value, direction: movement.direction,
      ...(movement.spellResumePhase && { spellResumePhase: movement.spellResumePhase }),
      ...(movement.directions && { directions: [...movement.directions] }) },
    exchangeVisit: exchangeVisit && { ...exchangeVisit }, combatResult: Boolean(state.combatResult),
    equipmentDecision: equipmentDecision && { actor: equipmentDecision.actor, role: equipmentDecision.role,
      battle: publicBattle(equipmentDecision.battle) },
    territories: Object.fromEntries(Object.entries(state.territories).map(([id, t]) => {
      const { owner, element, level, baseValue, creature, status } = t;
      return [id, { owner, element, level, baseValue, ...(status && { status: copyStatus(status) }), creature: creature && { instance: copyCard(creature.instance),
        attack: creature.attack, health: creature.health, maxHealth: creature.maxHealth,
        ...(creature.attachment && { attachment: copyAttachment(creature.attachment) }),
        ...(creature.readiness && { readiness: { ...creature.readiness } }) } }];
    })),
    participants: Object.fromEntries(Object.entries(state.participants).map(([key, p]) => [key, {
      id: p.id, name: p.name, position: p.position, direction: p.direction, crystals: p.crystals, shares: { ...p.shares },
      checkpoints: { ...p.checkpoints }, lapsCompleted: p.lapsCompleted,
      ...(p.diceBag && { diceBag: publicDiceBag(p.diceBag) }),
      ...(p.setupJumpElement && { setupJumpElement: p.setupJumpElement }),
      ...(p.turnsStarted !== undefined && { turnsStarted: p.turnsStarted }),
      statuses: Object.freeze(getParticipantStatuses(p).map(status => {
        const copied = copyStatus(status);
        return Object.freeze({ ...copied, expiry: Object.freeze(copied.expiry) });
      })),
      ...visibleHand(p, viewer, privateHands, copyCard),
      drawCount: p.drawPile?.length ?? p.drawCount,
    }])),
  };
}

// Isolated scratch state for authoritative, deterministic transitions. Simulations
// never call draw, live movement stepping, equip commitment or combat settlement.
export function forkPublic(state) {
  const latestDeath = lastDestroyedCreature(state);
  return { ...state, log: [], creatureDeaths: [], destructionHistory: [], marketAdjustments: { ...state.marketAdjustments }, commandSpaces: [...state.commandSpaces],
    ...(latestDeath && { lastDestroyedCreature: copyCard(latestDeath) }),
    areaStatuses: { ...state.areaStatuses }, pendingObligations: [...(state.pendingObligations ?? [])],
    territories: Object.fromEntries(Object.entries(state.territories).map(([id, tile]) => [id,
      { ...tile, creature: tile.creature && { ...tile.creature } }])),
    participants: Object.fromEntries(Object.entries(state.participants).map(([id, p]) => [id,
      { ...p, statuses: [...getParticipantStatuses(p)], shares: { ...p.shares }, hand: [...p.hand], spent: [],
        checkpoints: { ...p.checkpoints } }])) };
}
