import { MOVEMENT_SPELLS } from './movement-status.js';
import { matchesAnyAffinity } from './affinities.js';
import { COMPOSED_SPELLS, applyComposedSpell, composedSpellTargets } from './composed-spells.js';
import { BOARD_SPELLS, boardSpellTargets, applyBoardSpell } from './direct-board-effects.js';
import { ECONOMY_SPELLS, economySpellTargets, applyEconomySpell, previewEconomySpell } from './direct-economy-effects.js';
import { HAND_SPELLS, handSpellTargets, applyHandSpell } from './direct-hand-effects.js';
import { STATUS_SPELLS, statusSpellTargets, applyStatusSpell } from './status-spell-effects.js';
import { STRUCTURAL_SPELLS, structuralSpellTargets, applyStructuralSpell } from './structural-spells.js';
import { TRANSPORTATION_SPELLS } from './transportation-spells.js';
import { usesPlaytestRules } from './config.js';

export const DIRECT_SPELL_FAMILIES = Object.freeze({
  board: { definitions: BOARD_SPELLS, targets: boardSpellTargets, apply: applyBoardSpell },
  economy: { definitions: ECONOMY_SPELLS, targets: economySpellTargets, apply: applyEconomySpell, preview: previewEconomySpell },
  hand: { definitions: HAND_SPELLS, targets: handSpellTargets, apply: applyHandSpell },
  status: { definitions: STATUS_SPELLS, targets: statusSpellTargets, apply: applyStatusSpell },
  structural: { definitions: STRUCTURAL_SPELLS, targets: structuralSpellTargets, apply: applyStructuralSpell },
  composed: { definitions: COMPOSED_SPELLS, targets: composedSpellTargets, apply: applyComposedSpell },
});

function instant(effect, scope, parameters = {}) {
  return Object.freeze({ effect, scope, ...parameters });
}

function damage(scope, amount, affinities, extraCast = false) {
  return instant('bolt', scope, { amount, affinities: Object.freeze(affinities), extraCast });
}

function wallet(scope, change, measure, numerator, denominator = 1) {
  return instant('wallet', scope, { change, measure, numerator, denominator });
}

const INSTANT_SPELLS = Object.freeze({
  card_333: instant('destroy', 'creature', { affinities: Object.freeze(['Neutral']) }),
  card_347: instant('shatter', 'opposing-hand', { extraCast: true }),
  card_349: instant('heal', 'creature'),
  card_356: wallet('opposing-player', 'transfer', 'crystals', 30, 100),
  card_359: wallet('opposing-player', 'set', 'crystals', 50, 100),
  card_366: wallet('caster', 'gain', 'highest-owned-level', 100),
  card_378: damage('creature', 30, ['Fire', 'Earth']),
  card_381: wallet('player', 'gain', 'share-value', 15, 100),
  card_404: wallet('opposing-player', 'transfer', 'owned-land-count', 20),
  card_409: damage('opposing-creature', 20, []),
  card_410: instant('lap', 'caster', { amount: 50 }),
  card_474: damage('creature', 30, ['Water', 'Air']),
  card_481: damage('creature', 10, [], true),
});

export function spellEffect(cardId) {
  if (Object.hasOwn(MOVEMENT_SPELLS, cardId)) {
    return { effect: 'movement-status', scope: 'player', statusId: MOVEMENT_SPELLS[cardId] };
  }
  if (Object.hasOwn(INSTANT_SPELLS, cardId)) return INSTANT_SPELLS[cardId];
  if (Object.hasOwn(TRANSPORTATION_SPELLS, cardId)) return TRANSPORTATION_SPELLS[cardId];
  for (const [family, { definitions }] of Object.entries(DIRECT_SPELL_FAMILIES)) {
    if (Object.hasOwn(definitions, cardId)) return { ...definitions[cardId], family };
  }
}

export function spellCanTargetAffinity(spell, card) {
  return !spell.affinities?.length || matchesAnyAffinity(card, spell.affinities);
}

export function lapSpellMultiplier(state, caster) {
  return state.participants[caster].lapsCompleted + Number(usesPlaytestRules(state));
}

const TARGET_LABELS = {
  player: 'Either participant',
  'all-players': 'Both participants',
  caster: 'Caster only',
  'opposing-player': 'Opposing participant',
  creature: 'Any deployed creature (either side)',
  'opposing-creature': 'One opposing deployed creature',
  'opposing-hand': 'One item or spell in the opposing hand',
  'player-hand': 'One eligible card in either hand',
  'all-hands': 'Both hands',
  'pile-kind': 'One available card kind in the caster’s current draw pile',
  area: 'Crystal Circuit',
  territory: 'One eligible ordinary territory',
  'opposing-territory': 'One eligible opposing territory',
  'owned-territory': 'One eligible occupied territory',
  'territory-pair': 'One caster territory and one opposing territory at the same level',
  'player-share': 'A participant and an element they hold shares in',
  'random-vacant': 'One randomly selected legal vacant territory',
};

export function spellTargetLabel(spell) {
  if (!spell) return undefined;
  if (spell.targetLabel) return spell.targetLabel;
  if (spell.family) return TARGET_LABELS[spell.scope];
  if (spell.affinities?.length) return `One deployed ${spell.affinities.join(' or ')} creature (either side)`;
  return TARGET_LABELS[spell.scope];
}
