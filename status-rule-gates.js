import { hasGlobalEffect } from './deployed-effects.js';
import { hasParticipantStatus } from './shared-status.js';
import { handSize } from './hand-visibility.js';

/** Status and innate board rules shared by live actions and public forecasts. */
const CREATURE_RULES = Object.freeze({
  card_17: Object.freeze({ tollMultiplier: 0 }),
  card_22: Object.freeze({ doesNotClaimTolls: true }),
  card_30: Object.freeze({ doesNotClaimTolls: true }),
  card_65: Object.freeze({ tollMultiplier: 2, returnsOnEffectDestruction: true }),
  card_192: Object.freeze({ tollMultiplier: 1.5 }),
  card_234: Object.freeze({ protectsLevel: true }),
});

export function creatureRuleGates(cardId) {
  return CREATURE_RULES[cardId];
}

export function hasRuleGate(cardId) {
  return Object.hasOwn(CREATURE_RULES, cardId);
}

export function creatureCardUseReason(participant) {
  return hasParticipantStatus(participant, 'summon-ban') ? 'Summon Ban prevents using creature cards.' : null;
}

export function deploymentRequirements(state, definition) {
  return hasGlobalEffect(state, 'summon-requirements') ? undefined : definition.summonRequirements;
}

export const isParalyzed = status => status?.id === 'paralysis';
export const hasBareKnuckles = status => status?.id === 'bare-knuckles';

export function enteringCombatStatus(battle, role) {
  const status = battle[role].combatStatus;
  return status !== undefined ? status : role === 'defender' ? battle.territoryStatus : undefined;
}

export function equipmentSelectionBlockReason(status) {
  return isParalyzed(status) ? 'Paralysis prevents choosing equipment.' : null;
}

export function activatedAbilityBlockReason(state, territory) {
  if (isParalyzed(territory.status)) return 'Paralysis prevents activated abilities.';
  return hasGlobalEffect(state, 'silence') ? 'Silence Stone prevents activated abilities.' : null;
}

export function territoryCommandBlockReason(state, kind) {
  if ((kind === 'move' || kind === 'exchange') && hasGlobalEffect(state, 'anchor')) {
    return 'Anchor Stone prevents Move Creature and Exchange Creature commands.';
  }
  return null;
}

export function boardEffectDamage(state, amount) {
  return hasGlobalEffect(state, 'ward') ? Math.max(0, amount - 10) : amount;
}

export function territoryTransformationReason(state) {
  return hasGlobalEffect(state, 'bedrock') ? 'Bedrock Stone prevents terrain changes from spells and activated abilities.' : null;
}

export function hasRemoteCommand(participant) {
  return hasParticipantStatus(participant, 'remote-command');
}

export function invasionBlockReason(state, actor, spaceId) {
  if (state.territories[spaceId]?.status?.id === 'safe-haven') return 'Safe Haven prevents invading this territory.';
  if (hasParticipantStatus(state.participants[actor], 'truce')) return 'Truce prevents invading enemy territories.';
  return null;
}

export function territoryLevelChangeReason(state, spaceId, delta) {
  const tile = state.territories[spaceId];
  return territoryLevelRestriction({ bedrock: delta < 0 && hasGlobalEffect(state, 'bedrock'),
    areaLocked: Boolean(state.areaStatuses?.['land-lock']), ownerFrozen: hasParticipantStatus(state.participants[tile?.owner], 'land-freeze'),
    occupantCardId: tile?.creature?.instance.cardId, statusId: tile?.status?.id }, delta);
}

export function territoryLevelRestriction({ bedrock, areaLocked, ownerFrozen, occupantCardId, statusId }, delta) {
  if (!delta) return null;
  if (delta < 0 && bedrock) return 'Bedrock Stone prevents lowering territory levels.';
  if (areaLocked) return 'Land Lock prevents territory level changes in Crystal Circuit.';
  if (ownerFrozen) return 'Land Freeze prevents changing the level of this territory.';
  if (creatureRuleGates(occupantCardId)?.protectsLevel) return 'Tangleweed prevents changing the level of its territory.';
  if (delta < 0 && statusId === 'sanctum') return 'Sanctum prevents lowering the level of this territory.';
  return null;
}

export function territoryTollMultiplier(state, tile, owner) {
  const statusId = tile.status?.id;
  const rules = creatureRuleGates(tile.creature.instance.cardId);
  if (rules?.doesNotClaimTolls || statusId === 'safe-haven' || statusId === 'sleep' ||
      hasParticipantStatus(state.participants[owner], 'toll-lock')) return 0;
  const statusMultiplier = statusId === 'half-toll' ? 0.5 : statusId === 'heavy-toll' ? 1.5 : 1;
  return (rules?.tollMultiplier ?? 1) * statusMultiplier;
}

export function applyBankCredit(state, recipient, amount, source) {
  if (!amount) return;
  const participant = state.participants[recipient];
  participant.crystals += amount;
  state.log.push({ round: state.round, text: `${participant.name} gained ${amount} C from ${source}.`, kind: 'income' });
}

export function applyTurnStatusPayment(state, participantId) {
  const participant = state.participants[participantId];
  if (hasParticipantStatus(participant, 'hand-stipend')) {
    applyBankCredit(state, participantId, 10 * handSize(participant), 'Hand Stipend');
  }
}

function opposingStatusRecipient(state, participantId, statusId) {
  return Object.values(state.participants).find(participant => participant.id !== participantId && hasParticipantStatus(participant, statusId))?.id;
}

export function applyBonusShare(state, arrivingParticipant, baseBonus) {
  const recipient = opposingStatusRecipient(state, arrivingParticipant, 'bonus-share');
  if (recipient) applyBankCredit(state, recipient, baseBonus, 'Bonus Share');
}

export function tollShareCredit(state, collector, actuallyPaid) {
  const recipient = opposingStatusRecipient(state, collector, 'toll-share');
  const amount = Math.floor(actuallyPaid / 2);
  return recipient && amount ? { recipient, amount } : null;
}
