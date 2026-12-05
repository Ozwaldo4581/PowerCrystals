import { MOVEMENT_SPELLS } from './movement-status.js';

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
  return Object.hasOwn(INSTANT_SPELLS, cardId) ? INSTANT_SPELLS[cardId] : undefined;
}

export function spellCanTargetAffinity(spell, card) {
  const affinities = card?.affinities ?? [card?.element];
  return !spell.affinities?.length || spell.affinities.some(element => affinities.includes(element));
}

const TARGET_LABELS = {
  player: 'Either participant',
  caster: 'Caster only',
  'opposing-player': 'Opposing participant',
  creature: 'Any deployed creature (either side)',
  'opposing-creature': 'One opposing deployed creature',
  'opposing-hand': 'One item or spell in the opposing hand',
};

export function spellTargetLabel(spell) {
  if (!spell) return undefined;
  if (spell.affinities?.length) return `One deployed ${spell.affinities.join(' or ')} creature (either side)`;
  return TARGET_LABELS[spell.scope];
}
