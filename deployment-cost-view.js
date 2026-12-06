import { cardNode as node } from './card-detail.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';

export function createDeploymentDiscardPicker(quote, hand, cardsById, onSelection) {
  const { discardCount, discardOptions } = quote;
  if (!discardCount) return null;

  const group = node('fieldset', undefined, 'deployment-discards');
  const legend = node('legend', `Discard ${discardCount} other hand ${discardCount === 1 ? 'card' : 'cards'}`);
  const count = node('p', `0 of ${discardCount} selected`, 'deployment-discard-count');
  count.setAttribute('role', 'status');
  group.append(legend, count);
  const inputs = discardOptions.map(({ instanceId, cardId }) => {
    const slot = hand.findIndex(copy => copy.instanceId === instanceId) + 1;
    const label = node('label');
    const input = node('input');
    input.type = 'checkbox';
    input.value = instanceId;
    label.append(input, node('span', `${cardsById[cardId]?.name ?? cardId} · Hand slot ${slot}`));
    group.append(label);
    return input;
  });
  group.addEventListener('change', () => {
    const selected = inputs.filter(input => input.checked);
    const ready = selected.length === discardCount;
    for (const input of inputs) input.disabled = ready && !input.checked;
    count.textContent = `${selected.length} of ${discardCount} selected`;
    onSelection(ready ? selected.map(input => input.value) : undefined);
  });
  return group;
}

export function createSummonCostView(dialog) {
  const choice = dialog.querySelector('#summon-choice');
  const cardInput = dialog.querySelector('#summon-card');
  const cost = dialog.querySelector('#summon-cost');
  const choices = dialog.querySelector('#summon-discard-choices');
  const feedback = dialog.querySelector('#summon-cost-feedback');
  const confirm = dialog.querySelector('#summon-cost-confirm');

  function reset() {
    if (dialog.open) dialog.close();
    confirm.onclick = null;
    cardInput.onchange = null;
    cardInput.replaceChildren();
    confirm.disabled = true;
    choices.replaceChildren();
  }

  dialog.querySelector('#summon-cost-cancel').addEventListener('click', reset);
  dialog.addEventListener('cancel', event => { event.preventDefault(); reset(); });

  return {
    open(quoteOrChoices, hand, cardsById, recheck, submit) {
      const available = Array.isArray(quoteOrChoices) ? quoteOrChoices : [quoteOrChoices];
      if (dialog.open || !available.length) return;
      let selection;
      function render(quote) {
        selection = undefined;
        choices.replaceChildren();
        feedback.textContent = '';
        confirm.disabled = true;
        cost.textContent = '';
        if (!quote) return;
        const renderCost = ({ price }) => {
          const modifiers = cardPriceExplanation(price);
          cost.textContent = `${quote.definition.name} · Space ${quote.spaceId} (${quote.territory.element}) · ${cardPriceLabel(price, quote.definition.costCrystals)}` +
            (modifiers ? ` · ${modifiers}` : '');
        };
        renderCost(quote);
        const picker = createDeploymentDiscardPicker(quote, hand, cardsById, ids => {
          const current = ids && recheck(ids, quote.instance.instanceId);
          selection = current?.ok && !current.awaitingDiscards ? { ids, quote: current } : undefined;
          renderCost(selection?.quote ?? quote);
          confirm.disabled = !selection;
          feedback.textContent = current?.reason ?? '';
        });
        if (picker) choices.append(picker);
        else {
          selection = { ids: undefined, quote };
          confirm.disabled = false;
        }
      }
      choice.hidden = available.length < 2;
      if (!choice.hidden) {
        cardInput.replaceChildren(new Option('Choose a creature…', ''), ...available.map(quote => {
          const slot = hand.findIndex(copy => copy.instanceId === quote.instance.instanceId) + 1;
          return new Option(`Slot ${slot} · ${quote.definition.name} · ${quote.cost} C`, quote.instance.instanceId);
        }));
        cardInput.onchange = () => render(available.find(quote => quote.instance.instanceId === cardInput.value));
      }
      render(choice.hidden ? available[0] : null);
      confirm.onclick = () => {
        if (!selection) return;
        if (submit(selection.ids, selection.quote)) reset();
        else {
          selection = undefined;
          confirm.disabled = true;
          feedback.textContent = 'This summon quote is no longer available. Close this panel and review the cost again.';
        }
      };
      dialog.showModal();
      (choice.hidden ? choices.querySelector('input') ?? confirm : cardInput).focus();
    },
    reset,
  };
}
