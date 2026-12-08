import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { SPACE_TYPES } from './config.js';
import { affinitiesOf, affinityLabel } from './affinities.js';
import { cardRulesText } from './phase-40-card-text.js';

// Presentation-only asset registry. Add a valid project-relative artwork path per stable ID.
const ARTWORK_BY_ID = Object.freeze({});

export function renderCardFace(face, card, { large = false, phase40 = true } = {}) {
  face.classList.add('hand-card', `hand-${card.kind}`);
  const colors = affinitiesOf(card).map(element => SPACE_TYPES[element.toLowerCase()]?.color ?? '#929eaf');
  if (colors.length) {
    const [first, second] = colors;
    face.style.setProperty('--card-accent', second ? `color-mix(in srgb, ${first}, ${second})` : first);
  }
  const art = node('span', undefined, 'hand-art');
  art.setAttribute('aria-hidden', 'true');
  const artwork = ARTWORK_BY_ID[card.id];
  if (artwork) {
    const image = node('img');
    image.alt = '';
    image.addEventListener('error', () => image.remove(), { once: true });
    image.src = artwork;
    art.append(image);
  }
  const metadata = [KIND_LABEL[card.kind], affinityLabel(card), large && (card.itemType ?? card.spellType), large && card.rarity];
  // Keep a short excerpt on the miniature; the viewer always renders the complete text.
  const rules = cardRulesText(card, phase40);
  const summary = large ? rules : rules.split(' / ')[0];
  face.append(node('strong', card.name, 'hand-name'), node('span', `${card.costCrystals} C`, 'hand-cost'),
    node('span', metadata.filter(Boolean).join(' · '), 'hand-kind'), art);
  if (card.kind === 'creature') face.append(node('span', `${card.attack} ATK · ${card.health} HP`, 'hand-effect'));
  if ((large || card.kind !== 'creature') && summary) face.append(node('span', summary, 'hand-summary'));
  return face;
}
