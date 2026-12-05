import { deriveShareMarket, MAX_SHARE_PURCHASE, SHARE_ELEMENTS } from './shares.js';

export function createExchangeView(dialog, session) {
  const form = dialog.querySelector('form');
  const side = dialog.querySelector('#exchange-side');
  const element = dialog.querySelector('#exchange-element');
  const quantity = dialog.querySelector('#exchange-quantity');
  const summary = dialog.querySelector('#exchange-market');
  const note = dialog.querySelector('#exchange-note');
  const confirm = dialog.querySelector('#exchange-confirm');
  const route = dialog.querySelector('#exchange-route');
  let visit = null, state;
  const request = () => ({ kind: side.value, element: element.value, quantity: quantity.valueAsNumber });

  function update() {
    if (!visit) return;
    const { crystals, shares } = state.participants.player;
    const market = deriveShareMarket(state);
    const price = market[element.value].price;
    const buying = side.value === 'buy';
    const max = buying ? Math.min(MAX_SHARE_PURCHASE, Math.floor(crystals / price)) : shares[element.value];
    quantity.min = buying ? 0 : 1;
    quantity.max = max;
    summary.textContent = `Wallet ${crystals} C · You own ${shares[element.value]} ${element.value} · ${price} C each · ${buying ? 'Buy' : 'Sell'} up to ${max}`;
    const quote = session.previewExchange(visit, request());
    confirm.disabled = !quote?.ok;
    const action = buying ? 'Buy' : 'Sell';
    confirm.textContent = `Confirm ${action.toLowerCase()}`;
    note.textContent = quote?.ok ? `${action} ${quote.quantity} for ${quote.amount} C. After trade: ${quote.walletAfter} C in wallet · ${quote.quantityAfter} ${quote.element} shares.` :
      (max === 0 && !buying ? `No ${element.value} shares to sell.` : (quote?.reason ?? 'Choose a quantity.'));
  }

  side.addEventListener('change', () => { quantity.value = '1'; update(); });
  element.addEventListener('change', update);
  quantity.addEventListener('input', update);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (visit && !session.tradeAtExchange(visit, request())) update();
  });
  dialog.querySelector('#exchange-pass').addEventListener('click', () => {
    if (visit) session.tradeAtExchange(visit, null);
  });
  // This is a pending route event, not a dismissible reference. Pass is explicit.
  dialog.addEventListener('cancel', event => event.preventDefault());

  return { render(nextState) {
    state = nextState;
    const next = state.exchangeVisit?.actor === 'player' ? state.exchangeVisit : null;
    if (next === visit) return;
    visit = next;
    if (!visit) {
      if (dialog.open) dialog.close();
      return;
    }
    const market = deriveShareMarket(state);
    element.replaceChildren(...SHARE_ELEMENTS.map(type => new Option(`${type} · ${market[type].price} C`, type)));
    side.value = 'buy';
    quantity.value = '1';
    route.textContent = 'Your roll ends here. Trade once or pass to finish landing.';
    update();
    if (!dialog.open) dialog.showModal();
  } };
}
