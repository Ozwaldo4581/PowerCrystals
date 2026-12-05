import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { createCardViewer } from './card-viewer.js';
import { validateDeck } from './profile.js';
import { createDeckEditor } from './deck-editor.js';

const sum = cards => Object.values(cards).reduce((total, n) => total + n, 0);

/** Pure summary of the persistent profile. Owned quantities come only from profile.collection. */
export function summarizeCollection(profile, cardsById) {
  const order = Object.keys(cardsById);
  const owned = Object.entries(profile.collection).filter(([, quantity]) => quantity > 0);
  const entries = owned.filter(([id]) => cardsById[id])
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([id, quantity]) => ({ card: cardsById[id], quantity }));
  return {
    entries,
    unknown: owned.filter(([id]) => !cardsById[id]).map(([id]) => id),
    totalOwned: entries.reduce((total, e) => total + e.quantity, 0),
    distinctOwned: entries.length,
    decks: Object.values(profile.decks).map(deck => ({
      id: deck.id, name: deck.name, total: sum(deck.cards), selected: deck.id === profile.selectedDeckId,
      legal: validateDeck(deck, profile.collection, cardsById).valid,
    })),
  };
}

export function createCollectionView(dialog, { loadCards, getProfile, persistProfile, getEditor }) {
  const summary = dialog.querySelector('#collection-summary');
  const grid = dialog.querySelector('#collection-grid');
  const empty = dialog.querySelector('#collection-empty');
  const deckList = dialog.querySelector('#collection-deck-list');
  const elementInput = dialog.querySelector('#collection-element');
  const createBtn = dialog.querySelector('#create-deck-btn');
  const kindButtons = [...dialog.querySelectorAll('[data-kind]')];
  let cardsById, viewer, editor, data, kind = 'all';

  function openEditor(deckId = null) {
    editor?.open(deckId).catch(error => { summary.textContent = `Deck editor unavailable: ${error.message}`; });
  }
  createBtn.disabled = true;
  createBtn.removeAttribute('title');
  createBtn.addEventListener('click', () => openEditor(null));

  function visible() {
    const element = elementInput.value;
    return data.entries.filter(({ card }) => (kind === 'all' || card.kind === kind) &&
      (element === 'all' || card.element === element));
  }

  function renderCards() {
    for (const button of kindButtons) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    // Only creatures carry an element in the foundation catalog.
    elementInput.disabled = kind === 'item' || kind === 'spell';
    if (elementInput.disabled) elementInput.value = 'all';
    const shown = visible();
    grid.replaceChildren(...shown.map(({ card, quantity }) => {
      const item = node('li', undefined, 'collection-entry');
      const face = renderCardFace(node('button'), card);
      face.type = 'button';
      face.dataset.cardId = card.id;
      face.setAttribute('aria-haspopup', 'dialog');
      face.setAttribute('aria-label', `${card.name}, ${KIND_LABEL[card.kind]}, ${quantity} owned`);
      face.onclick = () => viewer.open({ title: 'Card Collection', scope: 'these cards', name: 'Collection',
        hand: shown.map(e => ({ cardId: e.card.id, instanceId: e.card.id })) }, card.id);
      const badge = node('span', `×${quantity}`, 'collection-qty');
      badge.setAttribute('aria-hidden', 'true');
      item.append(face, badge);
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
        node('span', `${deck.total} cards${deck.selected ? ' · Selected' : ''}${deck.legal ? '' : ' · Not match-legal'}`, 'collection-deck-count'));
      if (!deck.legal) item.dataset.invalid = 'true';
      const open = node('button', 'Edit', 'deck-control collection-deck-open');
      open.type = 'button';
      open.dataset.openDeck = deck.id;
      open.disabled = !persistProfile;
      open.setAttribute('aria-haspopup', 'dialog');
      open.setAttribute('aria-label', `Edit ${deck.name}`);
      open.onclick = () => openEditor(deck.id);
      item.append(info, open);
      return item;
    }));
  }

  for (const button of kindButtons) button.addEventListener('click', () => { kind = button.dataset.kind; if (data) renderCards(); });
  elementInput.addEventListener('change', () => { if (data) renderCards(); });

  async function open() {
    if (dialog.open) return;
    dialog.showModal();
    await load();
  }

  async function load() {
    summary.textContent = 'Loading collection…';
    grid.replaceChildren();
    deckList.replaceChildren();
    createBtn.disabled = true;
    try {
      cardsById ??= await loadCards();
      viewer ??= createCardViewer(cardsById, { openModal: d => d.showModal(), closeModal: d => d.close() });
      // A shared editor (main menu) is supplied by getEditor; standalone use builds its own.
      editor ??= getEditor ? await getEditor() : createDeckEditor(cardsById, { getProfile, persistProfile,
        onSaved: () => { if (dialog.open) load(); } });
      if (elementInput.options.length === 1) {
        const elements = [...new Set(Object.values(cardsById).map(c => c.element).filter(Boolean))].sort();
        elementInput.append(...elements.map(e => new Option(e, e)));
      }
      data = summarizeCollection(await getProfile(), cardsById);
      summary.textContent = `${data.totalOwned} cards owned · ${data.distinctOwned} distinct cards`;
      renderCards();
      renderDecks();
      createBtn.disabled = !persistProfile;
    } catch (error) {
      data = null;
      summary.textContent = `Collection unavailable: ${error.message}. Close and reopen to retry.`;
    }
  }
  return {
    open,
    get editor() { return editor; },
    refresh: () => (dialog.open ? load() : Promise.resolve()),
    close: () => { editor?.close(); viewer?.reset(); if (dialog.open) dialog.close(); },
  };
}
