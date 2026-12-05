import { consumeStatus } from './shared-status.js';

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
const directHealthChanges = new Set(['health', 'max-health', 'damage', 'healing']);
const permitted = Object.freeze({ ok: true });
const blocked = reason => ({ ok: false, reason });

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
  if (tile?.status && state.participants[tile.owner]?.status?.id === 'curse-ward') {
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

function targetedPlayer(spell, target) {
  if (spell.cleansing || !playerTargetScopes.has(spell.scope)) return null;
  return target.playerId ?? target.id;
}

/** Pure interception prediction. A protected participant remains a legal choice. */
export function spellGuardReason(state, spell, target) {
  const id = targetedPlayer(spell, target);
  if (id && state.participants[id]?.status?.id === 'spell-guard') {
    return `Spell Guard will negate the effect on ${state.participants[id].name}.`;
  }
  return null;
}

/** Resolve the one-shot guard after commitment, including on a projected scratch state. */
export function negateGuardedEffect(state, spell, target) {
  const id = targetedPlayer(spell, target);
  if (!id || state.participants[id]?.status?.id !== 'spell-guard') return null;
  return consumeStatus(state, 'player', id, 'negated-target-effect') ? 'Spell Guard negated the effect.' : null;
}
