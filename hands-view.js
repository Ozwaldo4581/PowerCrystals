import { cardNode as node, KIND_LABEL, renderHandCardDetail } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { handCardUse, quoteCardCost } from './card-costs.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';

export function createHandsView(container, inspector, costLabel) {
  const title = container.querySelector('#hands-title');
  const count = container.querySelector('.hand-count');
  const grid = node('div', undefined, 'hand-cards');
  container.append(grid);
  let signature, inspected;
  const priceNote = node('p', undefined, 'hint');
  let buttons = [];

  return {
    visibleCard(ownerId, instanceId) {
      if (container.dataset.owner !== ownerId) return null;
      const button = buttons.find(card => card.instanceId === instanceId)?.button;
      if (!button) return null;
      const card = button.getBoundingClientRect();
      const view = grid.getBoundingClientRect();
      return card.width && card.height && card.right > view.left && card.left < view.right &&
        card.bottom > view.top && card.top < view.bottom ? button : null;
    },
    show({ id, name, hand, remaining }, cardsById, selectedId, onInspect, summonable, selection, inspectedId = selectedId) {
      const label = `${name} Hand`;
      if (title.textContent !== label) title.textContent = label;
      count.textContent = `${hand.length} in hand · ${remaining} in draw pile`;
      container.dataset.owner = id;
      const next = `${id}:${hand.map(copy => copy.instanceId).join(',')}`;
      if (next !== signature) {
        signature = next;
        grid.classList.toggle('overflow-hand', hand.length > 6);
        buttons = hand.map((copy, index) => {
          const card = cardsById[copy.cardId];
          const slot = node('div', undefined, 'hand-slot');
          const button = renderCardFace(node('button'), card);
          button.type = 'button';
          button.setAttribute('aria-label', `${name} hand slot ${index + 1}: ${card.name}, ${KIND_LABEL[card.kind]}, ${card.costCrystals} crystals`);
          slot.append(button);
          let select = null;
          if (id === 'player' && card.kind !== 'creature') {
            select = node('button', 'Select', 'deck-control hand-select');
            select.type = 'button';
            select.hidden = true;
            slot.append(select);
          }
          return { slot, button, select, instanceId: copy.instanceId, cardName: card.name };
        });
        const empty = Array.from({ length: Math.max(0, 6 - hand.length) }, () => {
          const slot = node('span', '◇', 'hand-empty');
          slot.setAttribute('aria-hidden', 'true');
          return slot;
        });
        grid.replaceChildren(...buttons.map(({ slot }) => slot), ...empty);
        grid.scrollLeft = 0;
      }
      for (const { button, select, instanceId, cardName } of buttons) {
        button.onclick = () => onInspect(instanceId);
        const active = instanceId === inspectedId;
        if (active) button.setAttribute('aria-haspopup', 'dialog');
        else button.removeAttribute('aria-haspopup');
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('summonable', summonable.has(instanceId));
        if (!select) continue;
        const selectable = selection?.mode === 'discard';
        const selected = active && instanceId === selectedId;
        select.hidden = !selectable;
        select.textContent = selected ? 'Selected' : 'Select';
        select.setAttribute('aria-label', `Select ${cardName} for discard`);
        select.setAttribute('aria-pressed', String(selected));
        select.onclick = selectable ? () => selection.onSelect(instanceId) : null;
      }
    },

    inspect(hands, cardsById, selectedId, state) {
      const owner = hands.find(p => p.hand.some(copy => copy.instanceId === selectedId));
      if (!owner) {
        if (costLabel) costLabel.hidden = true;
        inspected = undefined;
        return false;
      }
      const index = owner.hand.findIndex(copy => copy.instanceId === selectedId);
      const key = `${owner.id}:${selectedId}:${index}`;
      const card = cardsById[owner.hand[index].cardId];
      if (inspected !== key) {
        renderHandCardDetail(inspector, card, owner.name, index + 1);
        inspected = key;
      }
      if (costLabel) {
        const price = state && quoteCardCost(state, owner.id, card, cardsById, handCardUse(card.kind));
        const modifiers = cardPriceExplanation(price);
        costLabel.textContent = modifiers ? cardPriceLabel(price, card.costCrystals) : `Cost ${card.costCrystals} crystals`;
        costLabel.hidden = false;
        if (modifiers) {
          priceNote.textContent = modifiers;
          inspector.append(priceNote);
        } else priceNote.remove();
      }
      return true;
    },
  };
}
