import { SHARE_ELEMENTS } from './shares.js';

const NO_AFFINITIES = Object.freeze([]);
export const MULTI_TERRAIN = 'Multi';

/** Card definitions and combat snapshots share affinity sets; older ones use scalars. */
export function affinitiesOf(subject) {
  if (subject?.affinities) return subject.affinities;
  const scalar = subject?.element ?? subject?.affinity;
  return scalar ? [scalar] : NO_AFFINITIES;
}

export function hasAffinity(subject, element) {
  return affinitiesOf(subject).includes(element);
}

export function matchesAnyAffinity(subject, elements) {
  return affinitiesOf(subject).some(element => elements.includes(element));
}

export function sameAffinities(left, right) {
  const first = new Set(affinitiesOf(left));
  const second = new Set(affinitiesOf(right));
  return first.size === second.size && [...first].every(element => second.has(element));
}

export function isOrdinaryElement(element) {
  return SHARE_ELEMENTS.includes(element);
}

export function hasTerrainAffinity(subject, terrain) {
  if (terrain === MULTI_TERRAIN) return matchesAnyAffinity(subject, SHARE_ELEMENTS);
  return isOrdinaryElement(terrain) && hasAffinity(subject, terrain);
}

export function affinityLabel(subject) {
  return affinitiesOf(subject).join(' + ');
}

export function catalogAffinities(cardsById) {
  return [...new Set(Object.values(cardsById).flatMap(affinitiesOf))].sort();
}
