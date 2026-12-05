import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { createCardViewer } from './card-viewer.js';
import { DECK_SIZE, validateDeck, saveDeck, createDeckId } from './profile.js';
import { affinityLabel, catalogAffinities, hasAffinity } from './affinities.js';

export const DECK_NAME_MAX = 40;
export const NEW_DECK_NAME = 'New Deck';

/** Human-readable validation messages for a deck draft. */
export function describeDeckIssues(result, cardsById) {
  return result.issues.map(issue => {
    if (issue.type === 'size') {
      const diff = issue.required - issue.total;
      return diff > 0
        ? `The deck has ${issue.total} of ${issue.required} cards. Add ${diff} more.`
        : `The deck has ${issue.total} cards. Remove ${-diff} to reach ${issue.required}.`;
    }
    const name = cardsById[issue.cardId]?.name ?? issue.cardId;
    if (issue.type === 'unavailable') return `${name} is unavailable for starting decks.`;
    return `${name}: ${issue.inDeck} in the deck, but you own ${issue.owned}.`;
  });
}

/**
 * Shared deck building/editing modal. Edits a private draft; nothing touches the
 * profile until Save Deck. Decks only reference owned cards, so saving never
 * changes the collection.
 */
export function createDeckEditor(cardsById, { getProfile, persistProfile, onSaved = () => {} }) {
  const dialog = node('dialog', undefined, 'deck-editor');
  dialog.setAttribute('aria-labelledby', 'deck-editor-title');
  dialog.innerHTML = `<header class="deck-header deck-editor-header">
    <h2 id="deck-editor-title">Deck Editor</h2>
    <label class="deck-editor-name">Deck name <input type="text" maxlength="${DECK_NAME_MAX}" autocomplete="off" spellcheck="false" required></label>
    <span class="deck-editor-count" aria-live="polite"></span>
    <div class="deck-editor-actions">
      <button class="deck-control" type="button" data-editor-cancel>Cancel</button>
      <button class="deck-control deck-editor-save" type="button" data-editor-save>Save Deck</button>
    </div>
  </header>
  <ul class="deck-editor-feedback" role="status" aria-live="polite"></ul>
  <div class="deck-switch deck-editor-filters" role="group" aria-label="Filter owned cards">
    <button class="deck-control" type="button" data-editor-kind="all" aria-pressed="true">All</button>
    <button class="deck-control" type="button" data-editor-kind="creature" aria-pressed="false">Creatures</button>
    <button class="deck-control" type="button" data-editor-kind="item" aria-pressed="false">Items</button>
    <button class="deck-control" type="button" data-editor-kind="spell" aria-pressed="false">Spells</button>
    <label>Element <select class="deck-control" data-editor-element><option value="all">All elements</option></select></label>
  </div>
  <div class="deck-editor-body">
    <section class="collection-panel deck-editor-pool" aria-labelledby="deck-editor-pool-title">
      <h3 id="deck-editor-pool-title">Your Collection</h3>
      <ul class="deck-editor-grid"></ul>
    </section>
    <section class="collection-panel deck-editor-deck" aria-labelledby="deck-editor-list-title">
      <h3 id="deck-editor-list-title">Deck Cards</h3>
      <ul class="deck-editor-list"></ul>
      <p class="deck-editor-empty">No cards yet. Use + on a collection card to add it.</p>
    </section>
  </div>`;
  document.body.append(dialog);
  const $ = s => dialog.querySelector(s);
  const nameInput = $('.deck-editor-name input');
  const count = $('.deck-editor-count');
  const feedback = $('.deck-editor-feedback');
  const grid = $('.deck-editor-grid');
  const list = $('.deck-editor-list');
  const empty = $('.deck-editor-empty');
  const saveBtn = $('[data-editor-save]');
  const kindButtons = [...dialog.querySelectorAll('[data-editor-kind]')];
  const elementInput = $('[data-editor-element]');
  elementInput.append(...catalogAffinities(cardsById).map(element => new Option(element, element)));
  const viewer = createCardViewer(cardsById, { openModal: d => d.showModal(), closeModal: d => d.close() });
  const order = Object.keys(cardsById);
  const rank = id => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  let draft = null, kind = 'all', saving = false, notice = '';

  const owned = id => draft.collection[id] ?? 0;
  const inDeck = id => draft.cards[id] ?? 0;
  const total = () => Object.values(draft.cards).reduce((a, b) => a + b, 0);

  function change(id, delta) {
    if (!draft || saving) return;
    const next = inDeck(id) + delta;
    if (delta > 0 && (!cardsById[id] || next > owned(id) || total() >= DECK_SIZE)) return;
    if (next < 0) return;
    if (next === 0) delete draft.cards[id]; else draft.cards[id] = next;
    notice = '';
    render();
  }

  function inspect(cards, id) {
    viewer.open({ title: 'Deck Editor', scope: 'these cards', name: 'Deck Editor',
      hand: cards.filter(c => cardsById[c]).map(c => ({ cardId: c, instanceId: c })) }, id);
  }

  function stepButton(label, id, delta, disabled, cardName) {
    const button = node('button', label, 'deck-control deck-editor-step');
    button.type = 'button';
    button.disabled = disabled;
    button.dataset.cardId = id;
    button.dataset.step = delta > 0 ? 'add' : 'remove';
    button.setAttribute('aria-label', `${delta > 0 ? 'Add' : 'Remove'} one ${cardName}`);
    button.onclick = () => change(id, delta);
    return button;
  }

  function renderPool(full) {
    const element = elementInput.value;
    const ids = Object.keys(draft.collection).filter(id => owned(id) > 0 && cardsById[id] &&
      (kind === 'all' || cardsById[id].kind === kind) && (element === 'all' || hasAffinity(cardsById[id], element)))
      .sort((a, b) => rank(a) - rank(b));
    grid.replaceChildren(...ids.map(id => {
      const card = cardsById[id], have = owned(id), used = inDeck(id), left = Math.max(0, have - used);
      const item = node('li', undefined, 'deck-editor-entry');
      item.dataset.cardId = id;
      if (used > 0) item.dataset.inDeck = 'true';
      const face = renderCardFace(node('button'), card);
      face.type = 'button';
      face.dataset.cardId = id;
      face.setAttribute('aria-haspopup', 'dialog');
      face.setAttribute('aria-label', `Inspect ${card.name}, ${KIND_LABEL[card.kind]}`);
      face.onclick = () => inspect(ids, id);
      const counts = node('dl', undefined, 'deck-editor-counts');
      for (const [label, value, key] of [['Owned', have, 'owned'], ['In deck', used, 'in-deck'], ['Available', left, 'available']]) {
        const dd = node('dd', String(value));
        dd.dataset.count = key;
        counts.append(node('dt', label), dd);
      }
      const steps = node('div', undefined, 'deck-editor-steps');
      steps.append(stepButton('−', id, -1, used === 0, card.name), stepButton('+', id, 1, left === 0 || full, card.name));
      item.append(face, counts, steps);
      return item;
    }));
  }

  function renderDeck(full) {
    const ids = Object.keys(draft.cards).sort((a, b) => rank(a) - rank(b));
    list.replaceChildren(...ids.map(id => {
      const card = cardsById[id], used = inDeck(id), have = owned(id);
      const name = card?.name ?? `Unknown card ${id}`;
      const row = node('li', undefined, 'deck-editor-row');
      row.dataset.cardId = id;
      if (used > have || !card) row.dataset.invalid = 'true';
      const label = node('button', undefined, 'deck-editor-row-name');
      label.type = 'button';
      label.disabled = !card;
      label.setAttribute('aria-haspopup', 'dialog');
      const description = card ? [KIND_LABEL[card.kind], affinityLabel(card)].filter(Boolean).join(' · ') : 'Not in catalog';
      label.append(node('strong', name), node('span', description));
      label.onclick = () => inspect(ids, id);
      const qty = node('span', `×${used}`, 'deck-editor-row-qty');
      qty.title = `${used} in deck · ${have} owned`;
      row.append(label, qty, stepButton('−', id, -1, false, name), stepButton('+', id, 1, !card || used >= have || full, name));
      return row;
    }));
    empty.hidden = ids.length > 0;
  }

  function render() {
    const focused = document.activeElement;
    const focusKey = dialog.contains(focused) && focused.dataset?.step
      ? [focused.closest('.deck-editor-grid, .deck-editor-list'), focused.dataset.cardId, focused.dataset.step] : null;
    const result = validateDeck(draft, draft.collection, cardsById);
    const full = result.total >= DECK_SIZE;
    for (const b of kindButtons) b.setAttribute('aria-pressed', String(b.dataset.editorKind === kind));
    elementInput.disabled = kind === 'item' || kind === 'spell';
    if (elementInput.disabled) elementInput.value = 'all';
    renderPool(full);
    renderDeck(full);
    count.textContent = `${result.total} / ${DECK_SIZE} cards`;
    count.dataset.valid = String(result.valid);
    const messages = [];
    if (!nameInput.value.trim()) messages.push(['error', 'Enter a deck name.']);
    for (const text of describeDeckIssues(result, cardsById)) messages.push(['error', text]);
    if (result.valid) messages.push(['ok', `Legal ${DECK_SIZE}-card deck. It can be used in matches.`]);
    else if (draft.selected) messages.push(['error', 'This is your selected match deck, so it must be legal before it can be saved.']);
    else messages.push(['warn', 'You can save an incomplete deck, but it cannot be used in matches until it is legal.']);
    if (notice) messages.unshift(['error', notice]);
    feedback.replaceChildren(...messages.map(([tone, text]) => { const li = node('li', text); li.dataset.tone = tone; return li; }));
    saveBtn.disabled = saving || !nameInput.value.trim() || (draft.selected && !result.valid);
    if (focusKey) {
      const [panel, id, step] = focusKey;
      const target = panel?.querySelector(`[data-card-id="${id}"][data-step="${step}"]`);
      if (target && !target.disabled) target.focus();
      else (panel?.querySelector(`[data-card-id="${id}"] .deck-editor-step:not(:disabled)`) ?? nameInput).focus();
    }
  }

  async function open(deckId = null) {
    if (dialog.open) return;
    const profile = await getProfile();
    const saved = deckId ? profile.decks[deckId] : null;
    if (deckId && !saved) throw new Error(`Deck ${deckId} no longer exists.`);
    // Deep copies: the saved deck and collection stay untouched until Save Deck.
    draft = { id: saved?.id ?? null, cards: { ...(saved?.cards ?? {}) }, collection: { ...profile.collection },
      selected: Boolean(saved) && saved.id === profile.selectedDeckId };
    nameInput.value = saved?.name ?? NEW_DECK_NAME;
    $('#deck-editor-title').textContent = saved ? 'Edit Deck' : 'Create New Deck';
    kind = 'all';
    elementInput.value = 'all';
    notice = '';
    saving = false;
    render();
    dialog.showModal();
    grid.parentElement.scrollTop = 0;
    list.parentElement.scrollTop = 0;
    nameInput.focus();
    nameInput.select();
  }

  function close() {
    viewer.reset();
    if (dialog.open) dialog.close();
    draft = null;
    saving = false;
  }

  async function save() {
    if (!draft || saving) return false;
    const name = nameInput.value.trim();
    const result = validateDeck(draft, draft.collection, cardsById);
    if (!name || (draft.selected && !result.valid)) { render(); if (!name) nameInput.focus(); return false; }
    saving = true;
    render();
    try {
      // Merge into the latest saved profile so other decks and records are preserved.
      const latest = await getProfile();
      const id = draft.id ?? createDeckId(latest);
      if (draft.id && !latest.decks[draft.id]) throw new Error('This deck was removed elsewhere.');
      if (draft.id === latest.selectedDeckId && !validateDeck(draft, latest.collection, cardsById).valid) {
        throw new Error('The selected deck must stay legal.');
      }
      await persistProfile(saveDeck(latest, { id, name, cards: { ...draft.cards } }));
      close();
      onSaved(id);
      return true;
    } catch (error) {
      saving = false;
      notice = `Deck not saved: ${error.message}`;
      if (draft) render();
      return false;
    }
  }

  function cancel() { if (!saving) close(); }

  nameInput.addEventListener('input', () => { if (draft) { notice = ''; render(); } });
  nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); save(); } });
  saveBtn.addEventListener('click', () => save());
  $('[data-editor-cancel]').addEventListener('click', cancel);
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  for (const b of kindButtons) b.addEventListener('click', () => { kind = b.dataset.editorKind; if (draft) { render(); grid.parentElement.scrollTop = 0; } });
  elementInput.addEventListener('change', () => { if (draft) { renderPool(total() >= DECK_SIZE); grid.parentElement.scrollTop = 0; } });

  return { dialog, open, close, save, cancel, isOpen: () => dialog.open };
}
