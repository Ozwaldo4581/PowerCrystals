import { consumeStatus, getParticipantStatus, hasParticipantStatus, removeParticipantStatus, statusDefinition } from './shared-status.js';
import { hasGlobalEffect } from './deployed-effects.js';

const untargetableCreatures = new Map([
  ['card_6', 'Beast Golem'], ['card_6_1', 'Titan Golem'], ['card_68', 'Ember Cat'],
  ['card_93', 'Flame Sylph'], ['card_150', 'Lynx'], ['card_162', 'Familiar'],
  ['card_220', 'Winged Horse'], ['card_248', 'Rune Mage'],
]);
const healthProtectedCreatures = new Map([['card_17', 'Gem Golem'], ['card_173', 'Wicker Doll']]);
const damageProtectedCreatures = new Map([['card_229_1', 'Sword Queen']]);
const healthWards = new Map([['life-ward', 'Life Ward'], ['sanctum', 'Sanctum']]);
const magicalSources = new Set(['spell', 'activated']);
const playerTargetScopes = new Set(['player', 'opposing-player', 'player-share']);
const nestedPlayerTargetScopes = new Set(['player-hand', 'opposing-hand']);
const directHealthChanges = new Set(['health', 'max-health', 'damage', 'healing']);
export const AFTER_PAYMENT = 'after-payment';
const automaticPlayerProtections = Object.freeze({
  'spell-guard': Object.freeze({ timing: AFTER_PAYMENT, consumeOn: 'negated-target-effect' }),
});
const permitted = Object.freeze({ ok: true });
const blocked = reason => ({ ok: false, reason });

/** Sanctuary prevents selection before acquiring or inspecting any target. */
export function instantPlayerTargetRestriction(state, effect, { channel, definition }) {
  if (effect.cleansing || (channel === 'spell' && definition.spellType !== 'Single-target instant') ||
    (channel === 'activated' && effect.family === 'status' && effect.operation === 'apply')) return null;
  const scope = effect.guardScope ?? effect.scope;
  if (!playerTargetScopes.has(scope) && !nestedPlayerTargetScopes.has(scope)) return null;
  return hasGlobalEffect(state, 'sanctuary') ? 'Sanctuary Stone prevents instant effects from targeting either participant.' : null;
}

export function hasStatusProtection(cardId) {
  return hasStatusTargetingImmunity(cardId) || untargetableCreatures.has(cardId) || healthProtectedCreatures.has(cardId) ||
    damageProtectedCreatures.has(cardId);
}

export function hasStatusTargetingImmunity(cardId) {
  return cardId === 'card_11';
}

/** Selection rules are separate from effects on targets already selected. */
export function checkStatusTarget({ state, target, kind, channel = 'spell', appliesStatus = false,
  cleansing = false, area = false }) {
  if (!magicalSources.has(channel) || area || (kind !== 'creature' && kind !== 'territory')) return permitted;
  const tile = state.territories[target];
  const cardId = tile?.creature?.instance?.cardId;
  const innate = kind === 'creature' && untargetableCreatures.get(cardId);
  if (innate) return blocked(`${innate} cannot be selected by spells or activated abilities.`);
  if (cleansing) return permitted;
  if (tile?.status?.id === 'land-ward') return blocked('Land Ward prevents single-target selection.');
  if (!appliesStatus) return permitted;
  if (hasStatusTargetingImmunity(cardId)) return blocked('Stone Giant cannot be selected by status effects.');
  if (tile?.status && hasParticipantStatus(state.participants[tile.owner], 'curse-ward')) {
    return blocked('Curse Ward protects this status-bearing territory from targeted status application.');
  }
  return permitted;
}

/** Only direct spell and activated mutations consult innate or status Health protections. */
export function territoryProtectionReason(state, spaceId, mutation, { channel = 'spell' } = {}) {
  if (!magicalSources.has(channel) || !directHealthChanges.has(mutation)) return null;
  const tile = state.territories[spaceId];
  const cardId = tile?.creature?.instance?.cardId;
  const innate = healthProtectedCreatures.get(cardId);
  const ward = healthWards.get(tile?.status?.id);
  if (innate || ward) return `${innate ?? ward} prevents direct Health and Max Health changes.`;
  const damageImmunity = mutation === 'damage' && damageProtectedCreatures.get(cardId);
  if (damageImmunity) return `${damageImmunity} prevents spell and activated-ability damage.`;
  return null;
}

/** Predict automatic cancellation without changing target legality or consuming a status. */
export function quoteAutomaticProtection(state, effect, target, action) {
  if (!magicalSources.has(action.channel) || effect.cleansing || !playerTargetScopes.has(effect.guardScope ?? effect.scope)) return null;
  const playerId = effect.guardScope ? target.controller : target.playerId;
  const id = playerId ?? target.id;
  const participant = state.participants[id];
  const status = getParticipantStatus(participant, 'spell-guard');
  if (!Object.hasOwn(automaticPlayerProtections, status?.id)) return null;
  const { timing } = automaticPlayerProtections[status.id];
  const { name } = statusDefinition(status.id);
  return {
    type: 'cancel-effect', timing, status, action,
    target: { scope: 'player', id }, source: { actor: status.appliedBy, cardId: status.sourceCardId },
    summary: `${name} will negate the effect on ${participant.name}.`,
    resolvedSummary: `${name} negated the effect.`,
  };
}

/** Resolve the quoted protection at the action's payment boundary. */
export function resolveAutomaticProtection(state, quote, timing, { project = false } = {}) {
  if (!quote || quote.timing !== timing) return null;
  const { scope, id } = quote.target;
  if (getParticipantStatus(state.participants[id], quote.status.id) !== quote.status) return null;
  const { consumeOn } = automaticPlayerProtections[quote.status.id];
  if (consumeOn) {
    // Rival forecasts resolve protection in the public projection without issuing a consumption event.
    if (project) removeParticipantStatus(state, id, quote.status.id, quote.status);
    else if (!consumeStatus(state, scope, id, consumeOn, '', quote.status)) return null;
  }
  return { ok: true, summary: quote.resolvedSummary, negated: true, automaticProtection: quote };
}
