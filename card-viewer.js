import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { movementRule } from './movement-status.js';
import { spellEffect, spellTargetLabel } from './spell-effects.js';
import { ABILITY, hasAbility } from './combat.js';
import { affinityLabel } from './affinities.js';
import { cardRulesText, equipmentUseLabel } from './phase-40-card-text.js';
import { PLAYTEST_RULES_VERSION, usesPlaytestRules } from './config.js';
import { equipmentBonuses } from './equipment.js';
import { matchCardDefinition } from './playtest-cards.js';

const SPELL_NOTES = {
  shatter: 'The chosen copy goes to the spent pile. This does not destroy a creature or use your board action.',
  heal: 'Restores persistent Health up to Max Health. A creature already at full Health is legal.',
  bolt: 'Damages persistent Health directly, outside combat. If lethal, the land becomes vacant Level 1 without changing terrain.',
  destroy: 'Explicit destruction vacates the land and resets it to Level 1 while preserving the terrain.',
  lap: 'Uses the caster’s completed laps at resolution. Casting at zero laps is legal.',
};
const ABILITY_NOTES = [
  [ABILITY.DEFENSIVE, 'Cannot invade from hand or use normal territory movement.'],
  [ABILITY.ACTIVATED_MOVE, 'Use the activated territory command to move to a legal neighboring land. It spends the board action and is an exception to Defensive.'],
  [ABILITY.PHYSICAL_IMMUNITY, 'Applies to physical strikes that match the printed condition.'],
  [ABILITY.REGENERATES, 'If it survives combat, restores persistent Health to Max Health.'],
  [ABILITY.CREATURE_ASSIST, 'May use a creature in the equipment slot. The assist adds its printed Attack and Max Health, not its abilities.'],
  [ABILITY.CRITICAL_HIT, 'Multiplies physical strike damage against qualifying creatures, not the printed Attack stat.'],
];

function facts(heading, fields) {
  const section = node('section', undefined, 'viewer-facts');
  const list = node('dl');
  for (const [label, value] of fields) list.append(node('dt', label), node('dd', value));
  section.append(node('h3', heading), list);
  return section;
}

function renderDetails(detail, card, phase40, playtest) {
  const identity = [['Card type', KIND_LABEL[card.kind]], ['Rarity', card.rarity], ['Crystal cost', `${card.costCrystals} crystals`]];
  let secondary;
  const notes = [];
  if (card.kind === 'creature') {
    identity.splice(1, 0, ['Affinity', affinityLabel(card)]);
    identity.push(['Printed Attack', card.attack], ['Printed Health', card.health], ['Max Health', card.maxHealth]);
    secondary = facts('Deployment & equipment', [
      ['Owned terrain required', card.summonRequirements?.ownedTerrains?.join(', ') || 'None'],
      ['Additional discards', card.summonRequirements?.discardCount ?? 0],
      ['Forbidden terrain', card.forbiddenTerrains.join(', ') || 'None'],
      ['Forbidden equipment', card.forbiddenEquipment.join(', ') || 'None'],
    ]);
    for (const [ability, text] of ABILITY_NOTES) if (hasAbility(card.id, ability)) notes.push(text);
  } else if (card.kind === 'item') {
    identity.splice(1, 0, ['Equipment category', card.itemType]);
    secondary = facts('Equipment use', [['Used by', 'A creature allowed to equip this category'],
      ['When', phase40 ? equipmentUseLabel(card) : 'During combat']]);
    if (card.itemType === 'Scroll') {
      notes.push(playtest && equipmentBonuses(card.id)?.scrollAttack > 0
        ? 'Adds scroll damage to the physical strike. Scroll damage bypasses terrain Health and checks scroll defenses.'
        : 'Sets the wearer’s attack mode and bypasses terrain Health and physical defenses.');
    } else if (phase40) {
      notes.push('Carried gear stays attached until used, replaced or removed. Used gear follows its discard or return rule after combat.');
    } else notes.push('Equipment bonuses apply during combat only.');
  } else {
    identity.splice(1, 0, ['Spell classification', card.spellType]);
    const spell = spellEffect(card.id);
    const use = [['Cast window', phase40 ? 'Before movement or during post-movement actions' : 'Your Spell phase, before movement']];
    if (spell) use.push(['Legal target', spellTargetLabel(spell)]);
    if (!phase40 && spell?.statusId) {
      const rule = movementRule(spell.statusId);
      use.push(rule.rounds
        ? ['Expires', `Before the caster’s Spell phase ${rule.rounds} rounds later`]
        : ['Consumed', 'On the target’s next committed roll']);
      notes.push(rule.effect, 'Replaces the target’s existing movement status.');
    } else if (spell) {
      if (spell.extraCast) use.push(['Extra cast', 'Cast again or pass']);
      if (SPELL_NOTES[spell.effect] && !(playtest && spell.effect === 'lap')) notes.push(SPELL_NOTES[spell.effect]);
    }
    secondary = facts('Casting', use);
  }
  const grid = node('div', undefined, 'viewer-detail-grid');
  grid.append(facts('Card information', identity), secondary);
  const rules = node('section', undefined, 'viewer-rules');
  rules.append(node('h3', phase40 ? 'Card rules' : 'Printed rules'),
    node('p', cardRulesText(card, phase40) || 'No printed abilities.', 'printed-text'));
  if (notes.length) rules.append(node('p', notes.join(' '), 'viewer-rule-notes'));
  detail.replaceChildren(node('h2', card.name), grid, rules);
}

export function createCardViewer(cardsById, { openModal, closeModal }) {
  const dialog = node('dialog', undefined, 'card-viewer');
  dialog.setAttribute('aria-labelledby', 'card-viewer-title');
  dialog.innerHTML = `<header class="viewer-header">
    <h2 id="card-viewer-title"></h2>
    <span class="viewer-position" role="status"></span>
    <button class="deck-control viewer-close" type="button" autofocus>Close <span aria-hidden="true">×</span></button>
  </header>
  <div class="viewer-body">
    <button class="viewer-arrow" type="button" aria-label="Previous card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg></button>
    <div class="viewer-card-slot"></div>
    <div class="viewer-detail"></div>
    <button class="viewer-arrow" type="button" aria-label="Next card"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 4 8 8-8 8"/></svg></button>
  </div>
  <footer>Use <kbd>←</kbd> <kbd>→</kbd> to browse <span class="viewer-scope">this hand</span> · <kbd>Esc</kbd> to close</footer>`;
  document.body.append(dialog);
  const title = dialog.querySelector('h2');
  const position = dialog.querySelector('.viewer-position');
  const slot = dialog.querySelector('.viewer-card-slot');
  const detail = dialog.querySelector('.viewer-detail');
  const close = dialog.querySelector('.viewer-close');
  const [prev, next] = dialog.querySelectorAll('.viewer-arrow');
  let hand = [], index = 0, phase40 = true, rulesVersion;

  function render() {
    const rules = { rulesVersion };
    const card = matchCardDefinition(rules, cardsById[hand[index].cardId]);
    position.textContent = `Card ${index + 1} of ${hand.length}`;
    slot.replaceChildren(renderCardFace(node('article', undefined, 'viewer-face'), card, { large: true, phase40 }));
    renderDetails(detail, card, phase40, usesPlaytestRules(rules));
    const focused = document.activeElement;
    prev.disabled = index === 0;
    next.disabled = index === hand.length - 1;
    if (dialog.open && focused === next && next.disabled) prev.focus();
    if (dialog.open && focused === prev && prev.disabled) next.focus();
  }
  function browse(delta) {
    const target = index + delta;
    if (!dialog.open || target < 0 || target >= hand.length) return;
    index = target;
    render();
  }
  prev.onclick = () => browse(-1);
  next.onclick = () => browse(1);
  close.onclick = () => closeModal(dialog);
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeModal(dialog); });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    browse(event.key === 'ArrowLeft' ? -1 : 1);
  });
  return {
    open(owner, instanceId = owner.hand[0]?.instanceId) {
      if (dialog.open) return;
      index = owner.hand.findIndex(copy => copy.instanceId === instanceId);
      if (index < 0) return;
      hand = owner.hand.slice();
      phase40 = owner.phase40 ?? true;
      rulesVersion = owner.phase40 === undefined ? PLAYTEST_RULES_VERSION : owner.rulesVersion;
      title.textContent = owner.title ?? `${owner.name} Hand`;
      dialog.querySelector('.viewer-scope').textContent = owner.scope ?? 'this hand';
      render();
      openModal(dialog);
    },
    reset() { if (dialog.open) dialog.close(); },
  };
}
