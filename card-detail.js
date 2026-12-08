import { movementRule } from './movement-status.js';
import { spellEffect, spellTargetLabel } from './spell-effects.js';
import { affinityLabel } from './affinities.js';
import { equipmentBonuses } from './equipment.js';
import { cardRulesText, equipmentUseLabel } from './phase-40-card-text.js';

export const KIND_LABEL = { creature: 'Creature', item: 'Item', spell: 'Spell' };

export function cardNode(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = String(text);
  if (className) el.className = className;
  return el;
}

export function renderCardDetail(detail, card, contextFields = [], phase40 = true) {
  const fields = [
    ['Card ID', card.id], ['Kind', KIND_LABEL[card.kind]], ['Rarity', card.rarity],
    ['Cost', `${card.costCrystals} crystals`], ...contextFields,
  ];
  if (card.kind === 'creature') {
    fields.push(['Element', affinityLabel(card)], ['Attack', card.attack], ['Health', card.health], ['Max Health', card.maxHealth],
      ['Forbidden terrains', card.forbiddenTerrains.join(', ') || 'None'],
      ['Forbidden equipment', card.forbiddenEquipment.join(', ') || 'None']);
    const { ownedTerrains, discardCount } = card.summonRequirements ?? {};
    if (ownedTerrains?.length) fields.push(['Required owned terrain', ownedTerrains.join(', ')]);
    if (discardCount) fields.push(['Summon discard cost', discardCount]);
  } else if (card.kind === 'item') {
    fields.push(['Item type', card.itemType]);
    if (phase40) fields.push(['Use', equipmentUseLabel(card)]);
  } else {
    const { ownedTerrains, discardCount } = card.spellRequirements ?? {};
    fields.push(['Spell type', card.spellType], ['Availability', spellEffect(card.id)
      ? 'Playable during your Spell phase from your hand, if legal.' : 'This spell does not have a registered effect.']);
    if (ownedTerrains?.length) fields.push(['Required owned terrain', ownedTerrains.join(', ')]);
    if (discardCount) fields.push(['Cast discard cost', discardCount]);
  }

  const stats = cardNode('dl', undefined, 'card-stats');
  for (const [label, value] of fields) stats.append(cardNode('dt', label), cardNode('dd', value));
  detail.replaceChildren(cardNode('p', 'CARD INSPECTOR', 'deck-kicker'), cardNode('h3', card.name), stats,
    cardNode('h4', phase40 ? 'Card rules' : 'Printed rules text'),
    cardNode('p', cardRulesText(card, phase40) || 'No printed rules text.', 'printed-text'));
  detail.scrollTop = 0;
}

export function renderHandCardDetail(detail, card, owner, slot, phase40 = true) {
  const left = [];
  const right = [['Kind', KIND_LABEL[card.kind]], ['Rarity', card.rarity]];
  if (card.kind === 'creature') {
    left.push(['Attack', card.attack], ['Health', card.health], ['Max Health', card.maxHealth]);
    right.unshift(['Element', affinityLabel(card)]);
    right.push(['Forbidden terrains', card.forbiddenTerrains.join(', ') || 'None'],
      ['Forbidden equipment', card.forbiddenEquipment.join(', ') || 'None']);
    const { ownedTerrains, discardCount } = card.summonRequirements ?? {};
    if (ownedTerrains?.length) left.push(['Required owned terrain', ownedTerrains.join(', ')]);
    if (discardCount) left.push(['Summon discards', discardCount]);
  } else if (card.kind === 'item') {
    const returns = equipmentBonuses(card.id)?.returnToHand;
    left.push(['Equipment category', card.itemType]);
    if (phase40) left.push(['Use', equipmentUseLabel(card)]);
    else if (!returns) left.push(['Use', 'During combat; spent after battle']);
    if (returns) left.push(['Return', 'Returns to hand if the wearer survives and has room']);
    right.push(['Restrictions', 'Combatant must allow this equipment category']);
  } else {
    const spell = spellEffect(card.id);
    const target = spellTargetLabel(spell);
    left.push(['Spell classification', card.spellType]);
    const { ownedTerrains, discardCount } = card.spellRequirements ?? {};
    if (ownedTerrains?.length) left.push(['Required owned terrain', ownedTerrains.join(', ')]);
    if (discardCount) left.push(['Cast discards', discardCount]);
    if (target) {
      left.push(['Cast window', phase40 ? 'Before movement or during post-movement actions' : 'Your Spell phase, before movement']);
      right.push(['Target', target]);
    } else left.push(['Availability', 'This spell does not have a registered effect']);
    if (!phase40 && spell?.statusId) {
      const { rounds } = movementRule(spell.statusId);
      right.push(['Duration', rounds ? `Until the caster’s Spell phase ${rounds} rounds later` : 'Until the target’s next committed roll']);
    }
  }

  const heading = cardNode('div', undefined, 'inspector-card-heading');
  heading.append(cardNode('h3', card.name), cardNode('span', `${owner} · Hand slot ${slot}`, 'inspector-card-context'));
  const facts = cardNode('div', undefined, 'inspector-card-facts');
  for (const column of [left, right]) {
    const list = cardNode('dl');
    for (const [label, value] of column) list.append(cardNode('dt', label), cardNode('dd', value));
    facts.append(list);
  }
  const rules = cardNode('section', undefined, 'inspector-card-rules');
  rules.append(cardNode('h4', phase40 ? 'Card rules' : 'Printed rules text'),
    cardNode('p', cardRulesText(card, phase40) || 'No printed rules text.', 'printed-text'));
  detail.replaceChildren(heading, facts, rules);
}
