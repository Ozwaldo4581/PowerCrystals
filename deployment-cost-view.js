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
  const cost = dialog.querySelector('#summon-cost');
  const choices = dialog.querySelector('#summon-discard-choices');
  const feedback = dialog.querySelector('#summon-cost-feedback');
  const confirm = dialog.querySelector('#summon-cost-confirm');

  function reset() {
    if (dialog.open) dialog.close();
    confirm.onclick = null;
    confirm.disabled = true;
    choices.replaceChildren();
  }

  dialog.querySelector('#summon-cost-cancel').addEventListener('click', reset);
  dialog.addEventListener('cancel', event => { event.preventDefault(); reset(); });

  return {
    open(quote, hand, cardsById, recheck, submit) {
      let selection;
      const renderCost = ({ price }) => {
        const modifiers = cardPriceExplanation(price);
        cost.textContent = `${quote.definition.name} · Space ${quote.spaceId} (${quote.territory.element}) · ${cardPriceLabel(price, quote.definition.costCrystals)}` +
          (modifiers ? ` · ${modifiers}` : '');
      };
      renderCost(quote);
      feedback.textContent = '';
      confirm.disabled = true;
      const picker = createDeploymentDiscardPicker(quote, hand, cardsById, ids => {
        const current = ids && recheck(ids);
        selection = current?.ok && !current.awaitingDiscards ? { ids, quote: current } : undefined;
        renderCost(selection?.quote ?? quote);
        confirm.disabled = !selection;
        feedback.textContent = current?.reason ?? '';
      });
      choices.replaceChildren(picker);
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
      picker.querySelector('input')?.focus();
    },
    reset,
  };
}
