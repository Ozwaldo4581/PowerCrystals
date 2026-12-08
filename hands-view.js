import { cardNode as node, KIND_LABEL, renderHandCardDetail } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { handCardUse, quoteCardCost } from './card-costs.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';
import { usesPhase40 } from './config.js';
import { matchCardDefinition } from './playtest-cards.js';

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
    show(owner, cardsById, inspectedId, onInspect, summonable) {
      const { id, name, hand, handCount, remaining, phase40 = false, rulesVersion } = owner;
      const label = `${name} Hand`;
      if (title.textContent !== label) title.textContent = label;
      count.textContent = `${handCount ?? hand.length} in hand · ${remaining} in draw pile`;
      container.dataset.owner = id;
      const next = `${id}:${phase40}:${rulesVersion}:${handCount ?? ''}:${hand.map(copy => copy.instanceId).join(',')}`;
      if (next !== signature) {
        signature = next;
        grid.classList.toggle('overflow-hand', hand.length > 6);
        buttons = hand.map((copy, index) => {
          const card = matchCardDefinition(owner, cardsById[copy.cardId]);
          const slot = node('div', undefined, 'hand-slot');
          const button = renderCardFace(node('button'), card, { phase40 });
          button.type = 'button';
          button.setAttribute('aria-label', `${name} hand slot ${index + 1}: ${card.name}, ${KIND_LABEL[card.kind]}, ${card.costCrystals} crystals`);
          slot.append(button);
          return { slot, button, instanceId: copy.instanceId };
        });
        const empty = Array.from({ length: handCount === undefined ? Math.max(0, 6 - hand.length) : 0 }, () => {
          const slot = node('span', '◇', 'hand-empty');
          slot.setAttribute('aria-hidden', 'true');
          return slot;
        });
        grid.replaceChildren(...buttons.map(({ slot }) => slot), ...empty);
        grid.scrollLeft = 0;
      }
      for (const { button, instanceId } of buttons) {
        button.onclick = () => onInspect(instanceId);
        const active = instanceId === inspectedId;
        if (active) button.setAttribute('aria-haspopup', 'dialog');
        else button.removeAttribute('aria-haspopup');
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('summonable', summonable.has(instanceId));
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
      const phase40 = usesPhase40(state);
      const key = `${owner.id}:${selectedId}:${index}:${phase40}:${state?.rulesVersion}`;
      const card = matchCardDefinition(state, cardsById[owner.hand[index].cardId]);
      if (inspected !== key) {
        renderHandCardDetail(inspector, card, owner.name, index + 1, phase40);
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
