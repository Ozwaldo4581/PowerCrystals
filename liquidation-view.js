import { CHAIN_ELEMENTS, deriveEconomy } from './economy.js';
import { cardNode as node } from './card-detail.js';
import { createMatchConnectionNotice, matchViewActor, matchViewInputBlocked, sameOnlineDecision } from './match-view-state.js';

export function createLiquidationView(panel, session, cardsById, endButton) {
  const field = panel.querySelector('#release-space');
  const details = panel.querySelector('#release-preview');
  const confirm = panel.querySelector('#release-confirm');
  const quantityField = node('label', 'Quantity');
  quantityField.id = 'release-quantity-field';
  quantityField.hidden = true;
  const quantity = node('input', undefined, 'deck-control');
  quantity.type = 'number';
  quantity.min = '1';
  quantity.step = '1';
  quantityField.append(quantity);
  details.before(quantityField);
  const showConnection = createMatchConnectionNotice(panel);
  let debt = null;
  let quote = null;
  let holdings = {};
  let currentState;

  function updatePreview() {
    const selling = field.value.startsWith('shares:');
    const selected = selling ? field.value.slice(7) : null;
    quantityField.hidden = !selling;
    if (selling) quantity.max = holdings[selected];
    quote = selling ? session.previewDebtShareSale(selected, quantity.valueAsNumber) :
      session.previewRelease(field.value === '' ? null : Number(field.value));
    confirm.disabled = !quote?.ok || matchViewInputBlocked(currentState);
    confirm.textContent = selling ? 'Confirm share sale' : 'Confirm release';
    details.replaceChildren();
    if (!quote?.ok) {
      details.append(node('p', selling ? quote?.reason : 'Choose shares or a marked territory. You can still inspect the board.'));
      return;
    }
    const { spaceId, element, level, cardId, proceeds, payment, remaining, excess, chainsBefore, chainsAfter, changes, priceChanges, bankrupt } = quote;
    details.append(node('strong', selling ? `${quote.quantity} ${element} shares · ${quote.price} C each` :
      `Space ${spaceId} · ${element} · Lv ${level} · ${cardsById[cardId]?.name ?? cardId}`));
    const labels = { toll: 'Applied to toll', spell: 'Applied to spell debt' };
    const obligationLabel = labels[quote.obligation.kind] ?? 'Applied to debt';
    for (const [label, value] of [[selling ? 'Sale proceeds' : 'Release proceeds', proceeds], [obligationLabel, payment], ['Debt after payment', remaining], [selling ? 'Cash left from sale' : 'Cash left from release', excess]]) {
      const row = node('div', undefined, 'row');
      row.append(node('span', label), node('b', `${value} C`));
      details.append(row);
    }
    if (!selling) {
      details.append(node('p', `Chains · ${CHAIN_ELEMENTS.map(e => `${e} ${chainsBefore[e]}→${chainsAfter[e]}`).join(' / ')}`));
      if (changes.length) {
        details.append(node('b', 'Other holdings · value / toll'));
        const list = node('ul');
        for (const change of changes) list.append(node('li', `Space ${change.spaceId}: ${change.before}→${change.after} / ${change.tollBefore}→${change.tollAfter} C`));
        details.append(list);
      } else details.append(node('p', 'No other territory values change.'));
      if (priceChanges.length) details.append(node('p', `Share prices · ${priceChanges.map(p => `${p.element} ${p.before}→${p.after} C`).join(' / ')}`));
    }
    if (bankrupt) {
      const turnEnds = currentState.activeParticipant === quote.obligation.debtor ? ' Your turn ends after any required decisions.' : '';
      details.append(node('p', `Last asset sale. Any unpaid balance is forgiven. Your token returns to Base with 200 crystals and faces clockwise. Your checkpoints and status clear.${turnEnds}`, 'debt-notice'));
    }
    details.scrollTop = 0;
  }

  function refreshAssets(state) {
    const { territories, market } = deriveEconomy(state);
    const actor = matchViewActor(state);
    holdings = state.participants[actor].shares;
    field.replaceChildren(new Option('Select an asset…', ''));
    for (const element of CHAIN_ELEMENTS) {
      if (holdings[element] > 0) field.add(new Option(`${element} shares · ${holdings[element]} owned · ${market[element].price} C each`, `shares:${element}`));
    }
    for (const [id, land] of Object.entries(territories)) {
      if (land.owner !== actor) continue;
      const tile = state.territories[id];
      field.add(new Option(`Space ${id} · ${tile.element} · Lv ${tile.level} · ${land.value} C`, id));
    }
    field.value = '';
    updatePreview();
  }

  field.addEventListener('change', () => { quantity.value = '1'; updatePreview(); });
  quantity.addEventListener('input', updatePreview);
  confirm.addEventListener('click', () => {
    if (!quote?.ok || matchViewInputBlocked(currentState)) return;
    if (session.confirmRelease(quote)) {
      if (!panel.hidden) field.focus();
      else if (!endButton.disabled) endButton.focus();
      else document.getElementById('match-menu-btn')?.focus();
    } else {
      refreshAssets(currentState);
      details.replaceChildren(node('p', 'Asset values or the balance due changed. Choose an asset again.', 'debt-notice'));
    }
  });
  return { render(state) {
    const unchanged = sameOnlineDecision(currentState, state);
    currentState = state;
    const obligation = state.tollObligation;
    const pending = !state.combatResult && obligation?.status === 'pending';
    const next = pending && obligation.debtor === matchViewActor(state) ? obligation : null;
    panel.hidden = !next;
    panel.parentElement.classList.toggle('liquidating', Boolean(next));
    panel.parentElement.classList.toggle('debt-active', pending);
    showConnection(state);
    if (next === debt || (unchanged && next && debt?.id === next.id)) {
      if (next) confirm.disabled = !quote?.ok || matchViewInputBlocked(state);
      return;
    }
    debt = next;
    quote = null;
    confirm.disabled = true;
    if (debt) refreshAssets(state);
  } };
}
