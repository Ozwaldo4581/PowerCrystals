import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { createCardViewer } from './card-viewer.js';
import { createDeckEditor } from './deck-editor.js';
import { summarizeDecks } from './deck-select-view.js';
import { catalogAffinities, hasAffinity } from './affinities.js';
import { createProfileOperationId } from './profile-store.js';

const names = new Intl.Collator('en', { sensitivity: 'base' });
const ids = new Intl.Collator('en', { numeric: true });
function compareIds(a, b) {
  if (a.id === b.id) return 0;
  return ids.compare(a.id, b.id) || (a.id < b.id ? -1 : 1);
}

export function sortCollectionEntries(entries, order = 'id-asc') {
  const [field, direction] = order.split('-');
  const sign = direction === 'desc' ? -1 : 1;
  return [...entries].sort(({ card: a }, { card: b }) => {
    if (field === 'name') return sign * names.compare(a.name, b.name) || compareIds(a, b);
    if (field === 'cost') {
      const aHasCost = Number.isFinite(a.costCrystals);
      const bHasCost = Number.isFinite(b.costCrystals);
      if (aHasCost !== bHasCost) return aHasCost ? -1 : 1;
      if (aHasCost) return sign * (a.costCrystals - b.costCrystals) || compareIds(a, b);
      return compareIds(a, b);
    }
    return sign * compareIds(a, b);
  });
}

/** Pure summary of the persistent profile. Owned quantities come only from profile.collection. */
export function summarizeCollection(profile, cardsById) {
  const owned = Object.entries(profile.collection).filter(([, quantity]) => quantity > 0);
  const entries = sortCollectionEntries(owned.filter(([id]) => Object.hasOwn(cardsById, id))
    .map(([id, quantity]) => ({ card: cardsById[id], quantity })));
  return {
    entries,
    unknown: owned.filter(([id]) => !Object.hasOwn(cardsById, id)).map(([id]) => id),
    totalOwned: entries.reduce((total, e) => total + e.quantity, 0),
    distinctOwned: entries.length,
    decks: summarizeDecks(profile, cardsById),
  };
}

function createDestructionView({ destructionQuote, destroyCards, onSuccess }) {
  const dialog = node('dialog', undefined, 'destroy-card-dialog');
  dialog.id = 'destroy-card-dialog';
  dialog.setAttribute('aria-labelledby', 'destroy-card-title');
  dialog.setAttribute('aria-describedby', 'destroy-card-name destroy-card-warning');
  dialog.innerHTML = `<h2 id="destroy-card-title">Destroy card copies</h2>
    <p id="destroy-card-name" class="destroy-card-name"></p>
    <dl class="destroy-card-counts">
      <div><dt>Owned</dt><dd data-destroy-owned></dd></div>
      <div><dt>Protected</dt><dd data-destroy-protected></dd></div>
      <div><dt>Destructible</dt><dd data-destroy-destructible></dd></div>
    </dl>
    <p id="destroy-card-warning">Destroyed copies are permanently removed from your collection. Starter cards and copies required by saved decks are protected.</p>
    <form class="destroy-card-form">
      <label>Quantity to destroy <input type="number" min="1" step="1" value="1" data-destroy-quantity required></label>
      <p>Crystal Shards received <output data-destroy-proceeds>0 CS</output></p>
      <p class="destroy-card-status" data-destroy-status role="status"></p>
      <footer>
        <button type="button" class="deck-control" data-destroy-cancel autofocus>Cancel</button>
        <button type="submit" class="deck-control destroy-card-confirm" data-destroy-confirm>Destroy permanently</button>
      </footer>
    </form>`;
  document.body.append(dialog);
  const quantity = dialog.querySelector('[data-destroy-quantity]');
  const proceeds = dialog.querySelector('[data-destroy-proceeds]');
  const status = dialog.querySelector('[data-destroy-status]');
  const cancel = dialog.querySelector('[data-destroy-cancel]');
  const confirm = dialog.querySelector('[data-destroy-confirm]');
  let intent = null;
  let pending = false;

  function renderProceeds() {
    const valid = Boolean(intent && quantity.validity.valid && !quantity.disabled);
    confirm.disabled = !valid || pending;
    proceeds.value = `${valid ? quantity.valueAsNumber * intent.quote.value : 0} CS`;
  }

  quantity.addEventListener('input', renderProceeds);
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) intent = null; });
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (confirm.disabled || pending || !intent) return;
    const operation = intent;
    const { profile, card } = operation;
    const copies = quantity.valueAsNumber;
    pending = true;
    cancel.disabled = true;
    confirm.disabled = true;
    quantity.disabled = true;
    status.textContent = 'Saving destruction…';
    let result;
    try {
      result = await destroyCards(profile, card.id, copies, createProfileOperationId());
    } catch (error) {
      status.textContent = `${error.message} Close and reopen to review the current quantities.`;
      return;
    } finally {
      pending = false;
      cancel.disabled = false;
    }
    if (!dialog.open || intent !== operation) return;
    dialog.close();
    onSuccess(card, copies, result);
  });

  return {
    open(profile, card) {
      if (dialog.open || pending) return;
      const quote = destructionQuote(profile, card.id);
      intent = { profile, card, quote };
      dialog.querySelector('.destroy-card-name').textContent = card.name;
      for (const key of ['owned', 'protected', 'destructible']) {
        dialog.querySelector(`[data-destroy-${key}]`).textContent = quote[key];
      }
      quantity.max = quote.destructible;
      quantity.value = quote.destructible ? 1 : 0;
      quantity.disabled = quote.destructible === 0;
      status.textContent = quote.destructible ? '' : 'There are no destructible copies of this card.';
      renderProceeds();
      dialog.showModal();
    },
    close() { if (dialog.open) dialog.close(); },
  };
}

export function createCollectionView(dialog, {
  loadCards, getProfile, persistProfile, updateProfile, getEditor, destructionQuote, destroyCards, onChange,
}) {
  const summary = dialog.querySelector('#collection-summary');
  const grid = dialog.querySelector('#collection-grid');
  const empty = dialog.querySelector('#collection-empty');
  const deckList = dialog.querySelector('#collection-deck-list');
  const elementInput = dialog.querySelector('#collection-element');
  const createBtn = dialog.querySelector('#create-deck-btn');
  const filters = dialog.querySelector('.collection-filters');
  const kindButtons = [...dialog.querySelectorAll('[data-kind]')];
  const extraFilters = node('div', undefined, 'collection-find');
  extraFilters.innerHTML = `<label>Search <input type="search" class="deck-control" data-collection-search placeholder="Card name or ID"></label>
    <label>Sort <select class="deck-control" data-collection-sort>
      <option value="id-asc">Card ID ↑</option>
      <option value="id-desc">Card ID ↓</option>
      <option value="name-asc">Name A–Z</option>
      <option value="name-desc">Name Z–A</option>
      <option value="cost-asc">Printed cost ↑</option>
      <option value="cost-desc">Printed cost ↓</option>
    </select></label>`;
  filters.append(extraFilters);
  const searchInput = extraFilters.querySelector('[data-collection-search]');
  const sortInput = extraFilters.querySelector('[data-collection-sort]');
  const notice = node('span', undefined, 'collection-notice');
  notice.setAttribute('role', 'status');
  const summaryRow = node('div', undefined, 'collection-summary-row');
  summary.before(summaryRow);
  summaryRow.append(summary, notice);
  let cardsById, viewer, editor, data, profile, kind = 'all';
  let loadVersion = 0;
  const canEdit = Boolean(persistProfile || updateProfile);
  const destruction = destructionQuote && destroyCards && createDestructionView({
    destructionQuote,
    destroyCards,
    onSuccess(card, copies, result) {
      notice.textContent = `Destroyed ${copies} ${copies === 1 ? 'copy' : 'copies'} of ${card.name} and received ${result.proceeds} CS.`;
      if (onChange) onChange();
      else if (dialog.open) load();
    },
  });

  function openEditor(deckId = null) {
    editor?.open(deckId).catch(error => { summary.textContent = `Deck editor unavailable: ${error.message}`; });
  }
  createBtn.disabled = true;
  createBtn.removeAttribute('title');
  createBtn.addEventListener('click', () => openEditor(null));

  function visible() {
    const element = elementInput.value;
    const search = searchInput.value.trim().toLocaleLowerCase('en');
    return sortCollectionEntries(data.entries.filter(({ card }) => (kind === 'all' || card.kind === kind) &&
      (element === 'all' || hasAffinity(card, element)) &&
      (!search || card.name.toLocaleLowerCase('en').includes(search) || card.id.includes(search))), sortInput.value);
  }

  function renderCards() {
    for (const button of kindButtons) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    // Only creatures carry affinities.
    elementInput.disabled = kind === 'item' || kind === 'spell';
    if (elementInput.disabled) elementInput.value = 'all';
    const shown = visible();
    const hand = shown.map(({ card }) => ({ cardId: card.id, instanceId: card.id }));
    grid.replaceChildren(...shown.map(({ card, quantity }) => {
      const item = node('li', undefined, 'collection-entry');
      item.dataset.cardId = card.id;
      const face = renderCardFace(node('button'), card);
      face.type = 'button';
      face.dataset.cardId = card.id;
      face.setAttribute('aria-haspopup', 'dialog');
      face.setAttribute('aria-label', `${card.name}, ${KIND_LABEL[card.kind]}, ${quantity} owned`);
      face.onclick = () => viewer.open({ title: 'Card Collection', scope: 'these cards', name: 'Collection', hand }, card.id);
      const badge = node('span', `×${quantity}`, 'collection-qty');
      badge.setAttribute('aria-hidden', 'true');
      item.append(face, badge);
      if (destruction) {
        const button = node('button', 'Manage copies', 'deck-control collection-manage-copies');
        button.type = 'button';
        button.dataset.destroyCard = card.id;
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-label', `Manage copies of ${card.name}`);
        button.onclick = () => {
          try { destruction.open(profile, card); }
          catch (error) { notice.textContent = error.message; }
        };
        item.append(button);
      }
      return item;
    }));
    empty.hidden = shown.length > 0;
    grid.parentElement.scrollTop = 0;
  }

  function renderDecks() {
    deckList.replaceChildren(...data.decks.map(deck => {
      const item = node('li', undefined, 'collection-deck');
      item.dataset.deckId = deck.id;
      const info = node('div');
      info.append(node('strong', deck.name, 'collection-deck-name'),
        node('span', `${deck.legality}${deck.selected ? ' · Selected' : ''}`, 'collection-deck-count'));
      if (deck.problems?.length) {
        const problems = node('ul', undefined, 'collection-deck-problems');
        problems.append(...deck.problems.map(problem => node('li', problem)));
        info.append(problems);
      }
      if (!deck.legal) item.dataset.invalid = 'true';
      const open = node('button', 'Edit', 'deck-control collection-deck-open');
      open.type = 'button';
      open.dataset.openDeck = deck.id;
      open.disabled = !canEdit;
      open.setAttribute('aria-haspopup', 'dialog');
      open.setAttribute('aria-label', `Edit ${deck.name}`);
      open.onclick = () => openEditor(deck.id);
      item.append(info, open);
      return item;
    }));
  }

  for (const button of kindButtons) button.addEventListener('click', () => { kind = button.dataset.kind; if (data) renderCards(); });
  elementInput.addEventListener('change', () => { if (data) renderCards(); });
  sortInput.addEventListener('change', () => { if (data) renderCards(); });
  searchInput.addEventListener('input', () => { if (data) renderCards(); });

  async function open() {
    if (dialog.open) return;
    profile = null;
    data = null;
    notice.textContent = '';
    summary.textContent = 'Loading collection…';
    grid.replaceChildren();
    deckList.replaceChildren();
    empty.hidden = true;
    createBtn.disabled = true;
    dialog.showModal();
    await load();
  }

  async function load() {
    const version = ++loadVersion;
    if (!data) summary.textContent = 'Loading collection…';
    try {
      cardsById ??= await loadCards();
      viewer ??= createCardViewer(cardsById, { openModal: d => d.showModal(), closeModal: d => d.close() });
      // A shared editor (main menu) is supplied by getEditor; standalone use builds its own.
      editor ??= getEditor ? await getEditor() : createDeckEditor(cardsById, { getProfile, persistProfile, updateProfile,
        onSaved: () => { if (dialog.open) load(); } });
      if (elementInput.options.length === 1) {
        elementInput.append(...catalogAffinities(cardsById).map(e => new Option(e, e)));
      }
      const latest = await getProfile();
      if (version !== loadVersion || !dialog.open) return;
      profile = latest;
      data = summarizeCollection(profile, cardsById);
      summary.textContent = `${data.totalOwned} cards owned · ${data.distinctOwned} distinct cards`;
      renderCards();
      renderDecks();
      createBtn.disabled = !canEdit;
    } catch (error) {
      if (version !== loadVersion || !dialog.open) return;
      data = null;
      grid.replaceChildren();
      deckList.replaceChildren();
      createBtn.disabled = true;
      summary.textContent = `Collection unavailable: ${error.message}. Close and reopen to retry.`;
    }
  }
  return {
    open,
    get editor() { return editor; },
    refresh: () => (dialog.open ? load() : Promise.resolve()),
    close: () => { destruction?.close(); editor?.close(); viewer?.reset(); if (dialog.open) dialog.close(); },
  };
}
