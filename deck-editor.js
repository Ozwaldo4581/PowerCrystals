import { cardNode as node } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { createCardViewer } from './card-viewer.js';
import { validateDeck, createDeckId } from './profile.js';
import { describeDeckLegality, describeDeckIssues } from './match-deck.js';
import { DECK_NAME_MAX, saveDeckDraft } from './deck-management.js';
import { affinityLabel, catalogAffinities, hasAffinity } from './affinities.js';
import { cardElementGroup, catalogCardType, CATALOG_CARD_TYPES, createCollectionCardComparator } from './collection-sort.js';

export const NEW_DECK_NAME = 'New Deck';
const formatDecimal = new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format;

/**
 * Shared deck building/editing modal. Edits a private draft; nothing touches the
 * profile until Save Deck. Decks only reference owned cards, so saving never
 * changes the collection.
 */
export function createDeckEditor(cardsById, {
  getProfile, persistProfile, updateProfile = (profile, updater) => persistProfile(updater(profile)), onSaved = () => {},
}) {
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
      <div class="deck-editor-pool-heading">
        <h3 id="deck-editor-pool-title">Your Collection</h3>
        <div class="deck-editor-sort" role="group" aria-label="Sort owned cards">
          <label>Sort by <select class="deck-control" data-editor-sort>
            <option value="name">Name</option><option value="cost">Base cost</option>
            <option value="element">Element</option><option value="rarity">Rarity</option><option value="type">Card type</option>
          </select></label>
          <label>Order <select class="deck-control" data-editor-direction>
            <option value="asc">Ascending</option><option value="desc">Descending</option>
          </select></label>
        </div>
      </div>
      <ul class="deck-editor-grid"></ul>
    </section>
    <section class="collection-panel deck-editor-deck" aria-labelledby="deck-editor-list-title">
      <h3 id="deck-editor-list-title">Deck Cards</h3>
      <details class="deck-editor-statistics">
        <summary>Deck statistics <span class="deck-editor-stat-totals" aria-live="polite"></span></summary>
        <div class="deck-editor-breakdowns">
          <section><h4>Card types</h4><dl class="deck-editor-type-stats"></dl></section>
          <section><h4>Elements</h4><dl class="deck-editor-element-stats"></dl><p class="deck-editor-elements-empty">No cards</p></section>
        </div>
        <section class="deck-editor-cost-stats">
          <h4>Base crystal cost curve</h4>
          <p class="deck-editor-average"></p>
          <ul class="deck-editor-curve"></ul>
          <p class="deck-editor-unknown-cost" hidden></p>
        </section>
      </details>
      <ul class="deck-editor-list"></ul>
      <p class="deck-editor-empty">No cards yet. Use + on a collection card to add it.</p>
    </section>
  </div>`;
  document.body.append(dialog);
  const $ = s => dialog.querySelector(s);
  const nameInput = $('.deck-editor-name input');
  const count = $('.deck-editor-count');
  const feedback = $('.deck-editor-feedback');
  const poolPanel = $('.deck-editor-pool');
  const grid = $('.deck-editor-grid');
  const list = $('.deck-editor-list');
  const empty = $('.deck-editor-empty');
  const saveBtn = $('[data-editor-save]');
  const kindButtons = [...dialog.querySelectorAll('[data-editor-kind]')];
  const elementInput = $('[data-editor-element]');
  const sortInput = $('[data-editor-sort]');
  const directionInput = $('[data-editor-direction]');
  const statistics = $('.deck-editor-statistics');
  elementInput.append(...catalogAffinities(cardsById).map(element => new Option(element, element)));
  const viewer = createCardViewer(cardsById, { openModal: d => d.showModal(), closeModal: d => d.close() });
  const order = Object.keys(cardsById);
  const rank = id => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  let draft = null, kind = 'all', saving = false, notice = '';
  let opening = null;

  const owned = id => draft.collection[id] ?? 0;
  const inDeck = id => draft.cards[id] ?? 0;

  function change(id, delta) {
    if (!draft || saving) return;
    const next = inDeck(id) + delta;
    if (delta > 0 && (!cardsById[id] || next > owned(id))) return;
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
    button.disabled = disabled || saving;
    button.dataset.cardId = id;
    button.dataset.step = delta > 0 ? 'add' : 'remove';
    button.setAttribute('aria-label', `${delta > 0 ? 'Add' : 'Remove'} one ${cardName}`);
    button.onclick = () => change(id, delta);
    return button;
  }

  function renderPool() {
    const element = elementInput.value;
    const compare = createCollectionCardComparator(`${sortInput.value}-${directionInput.value}`, { tieByName: true });
    const ids = Object.keys(draft.collection).filter(id => owned(id) > 0 && cardsById[id] &&
      (kind === 'all' || cardsById[id].kind === kind) && (element === 'all' || hasAffinity(cardsById[id], element)))
      .sort((a, b) => compare(cardsById[a], cardsById[b]));
    grid.replaceChildren(...ids.map(id => {
      const card = cardsById[id], have = owned(id), used = inDeck(id), left = Math.max(0, have - used);
      const item = node('li', undefined, 'deck-editor-entry');
      item.dataset.cardId = id;
      if (used > 0) item.dataset.inDeck = 'true';
      const face = renderCardFace(node('button'), card);
      face.type = 'button';
      face.dataset.cardId = id;
      face.setAttribute('aria-haspopup', 'dialog');
      face.setAttribute('aria-label', `Inspect ${card.name}, ${catalogCardType(card)}`);
      face.onclick = () => inspect(ids, id);
      const counts = node('dl', undefined, 'deck-editor-counts');
      for (const [label, value, key] of [['Owned', have, 'owned'], ['In deck', used, 'in-deck'], ['Available', left, 'available']]) {
        const dd = node('dd', String(value));
        dd.dataset.count = key;
        counts.append(node('dt', label), dd);
      }
      const steps = node('div', undefined, 'deck-editor-steps');
      steps.append(stepButton('−', id, -1, used === 0, card.name), stepButton('+', id, 1, left === 0, card.name));
      item.append(face, counts, steps);
      return item;
    }));
  }

  function renderStatistics() {
    const typeCounts = new Map(CATALOG_CARD_TYPES.map(label => [label, 0]));
    const elementCounts = new Map();
    const costCounts = new Map();
    const entries = Object.entries(draft.cards);
    let total = 0, priced = 0, costTotal = 0;
    for (const [id, copies] of entries) {
      const card = cardsById[id];
      const type = catalogCardType(card);
      const element = cardElementGroup(card);
      const cost = card?.costCrystals;
      total += copies;
      typeCounts.set(type, typeCounts.get(type) + copies);
      elementCounts.set(element, (elementCounts.get(element) ?? 0) + copies);
      if (Number.isFinite(cost)) {
        costCounts.set(cost, (costCounts.get(cost) ?? 0) + copies);
        priced += copies;
        costTotal += cost * copies;
      }
    }
    const percent = count => `${formatDecimal(total ? 100 * count / total : 0)}%`;
    $('.deck-editor-stat-totals').textContent = `${total} cards · ${entries.length} unique`;
    $('.deck-editor-type-stats').replaceChildren(...[...typeCounts].flatMap(([label, count]) =>
      [node('dt', label), node('dd', `${count} (${percent(count)})`)]));
    $('.deck-editor-element-stats').replaceChildren(...[...elementCounts].sort(([a], [b]) => a.localeCompare(b, 'en'))
      .flatMap(([label, count]) => [node('dt', label), node('dd', `${count} (${percent(count)})`)]));
    $('.deck-editor-elements-empty').hidden = total > 0;
    $('.deck-editor-average').textContent = priced ? `Average base cost ${formatDecimal(costTotal / priced)} C` : 'Average base cost —';
    const peak = Math.max(...costCounts.values());
    $('.deck-editor-curve').replaceChildren(...[...costCounts].sort(([a], [b]) => a - b).map(([cost, count]) => {
      const bucket = node('li');
      const track = node('span', undefined, 'deck-editor-curve-track');
      const bar = node('span');
      track.setAttribute('aria-hidden', 'true');
      bar.style.blockSize = `${100 * count / peak}%`;
      track.append(bar);
      bucket.title = `${count} ${count === 1 ? 'card' : 'cards'} at ${cost} C`;
      bucket.append(node('strong', count), track, node('span', `${cost} C`));
      return bucket;
    }));
    const unknown = $('.deck-editor-unknown-cost');
    unknown.hidden = priced === total;
    unknown.textContent = `${total - priced} without a catalog cost`;
  }

  function renderDeck() {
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
      const description = card ? [catalogCardType(card), affinityLabel(card)].filter(Boolean).join(' · ') : 'Not in catalog';
      label.append(node('strong', name), node('span', description));
      label.onclick = () => inspect(ids, id);
      const qty = node('span', `×${used}`, 'deck-editor-row-qty');
      qty.title = `${used} in deck · ${have} owned`;
      row.append(label, qty, stepButton('−', id, -1, false, name), stepButton('+', id, 1, !card || used >= have, name));
      return row;
    }));
    empty.hidden = ids.length > 0;
  }

  function render() {
    const focused = document.activeElement;
    const focusKey = dialog.contains(focused) && focused.dataset?.step
      ? [focused.closest('.deck-editor-grid, .deck-editor-list'), focused.dataset.cardId, focused.dataset.step] : null;
    const result = validateDeck(draft, draft.collection, cardsById);
    for (const b of kindButtons) b.setAttribute('aria-pressed', String(b.dataset.editorKind === kind));
    elementInput.disabled = kind === 'item' || kind === 'spell';
    if (elementInput.disabled) elementInput.value = 'all';
    renderPool();
    renderDeck();
    renderStatistics();
    count.textContent = describeDeckLegality(result);
    count.dataset.valid = String(result.valid);
    const messages = [];
    if (!nameInput.value.trim()) messages.push(['error', 'Enter a deck name.']);
    for (const text of describeDeckIssues(result, cardsById)) messages.push(['error', text]);
    if (result.valid) messages.push(['ok', 'This deck can be used in matches.']);
    else if (draft.selected) messages.push(['warn', 'Saving this deck clears your current match deck selection.']);
    if (notice) messages.unshift(['error', notice]);
    feedback.replaceChildren(...messages.map(([tone, text]) => { const li = node('li', text); li.dataset.tone = tone; return li; }));
    nameInput.disabled = saving;
    saveBtn.disabled = saving || !nameInput.value.trim();
    if (focusKey) {
      const [panel, id, step] = focusKey;
      const target = panel?.querySelector(`[data-card-id="${id}"][data-step="${step}"]`);
      if (target && !target.disabled) target.focus();
      else (panel?.querySelector(`[data-card-id="${id}"] .deck-editor-step:not(:disabled)`) ?? nameInput).focus();
    }
  }

  async function open(deckId = null) {
    if (dialog.open || opening) return;
    const request = Symbol();
    opening = request;
    try {
      const profile = await getProfile();
      if (opening !== request) return;
      const saved = deckId ? profile.decks[deckId] : null;
      if (deckId && !saved) throw new Error(`Deck ${deckId} no longer exists.`);
      draft = { id: saved?.id ?? null, cards: { ...(saved?.cards ?? {}) }, collection: { ...profile.collection },
        profileId: profile.profileId, original: JSON.stringify(saved),
        selected: Boolean(saved) && saved.id === profile.selectedDeckId };
      nameInput.value = saved?.name ?? NEW_DECK_NAME;
      $('#deck-editor-title').textContent = saved ? 'Edit Deck' : 'Create New Deck';
      kind = 'all';
      elementInput.value = 'all';
      sortInput.value = 'name';
      directionInput.value = 'asc';
      statistics.open = !window.matchMedia('(max-width: 640px)').matches;
      notice = '';
      saving = false;
      render();
      dialog.showModal();
      poolPanel.scrollTop = 0;
      list.parentElement.scrollTop = 0;
      nameInput.focus();
      nameInput.select();
    } finally {
      if (opening === request) opening = null;
    }
  }

  function close() {
    opening = null;
    viewer.reset();
    if (dialog.open) dialog.close();
    draft = null;
    saving = false;
  }

  async function refresh() {
    if (!draft || saving) return;
    const editing = draft;
    try {
      const profile = await getProfile();
      if (draft !== editing) return;
      if (profile.profileId !== draft.profileId) { close(); return; }
      draft.collection = profile.collection;
      draft.selected = Boolean(draft.id) && draft.id === profile.selectedDeckId;
      render();
    } catch (error) {
      if (draft !== editing) return;
      notice = `Collection unavailable: ${error.message}`;
      render();
    }
  }

  async function save() {
    if (!draft || saving) return false;
    const name = nameInput.value.trim();
    if (!name) { render(); nameInput.focus(); return false; }
    const editing = draft;
    saving = true;
    render();
    try {
      const latest = await getProfile();
      if (draft !== editing) return false;
      if (latest.profileId !== editing.profileId) throw new Error('The profile was replaced. Reopen the editor.');
      if (editing.id && JSON.stringify(latest.decks[editing.id]) !== editing.original) {
        throw new Error('This deck changed elsewhere. Reopen the editor to load the saved version.');
      }
      const id = editing.id ?? createDeckId(latest);
      const deck = { id, name, cards: { ...editing.cards } };
      await updateProfile(latest, current => saveDeckDraft(current, deck, cardsById));
      if (draft === editing) close();
      onSaved(id);
      return true;
    } catch (error) {
      if (draft === editing) {
        saving = false;
        notice = `Deck not saved: ${error.message}`;
        render();
      }
      return false;
    }
  }

  function cancel() { if (!saving) close(); }

  nameInput.addEventListener('input', () => { if (draft) { notice = ''; render(); } });
  nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); save(); } });
  saveBtn.addEventListener('click', () => save());
  $('[data-editor-cancel]').addEventListener('click', cancel);
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  for (const b of kindButtons) b.addEventListener('click', () => { kind = b.dataset.editorKind; if (draft) { render(); poolPanel.scrollTop = 0; } });
  for (const input of [elementInput, sortInput, directionInput]) input.addEventListener('change', () => {
    if (!draft) return;
    renderPool();
    poolPanel.scrollTop = 0;
  });

  return { dialog, open, close, refresh, save, cancel, isOpen: () => dialog.open };
}
