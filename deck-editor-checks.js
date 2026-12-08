import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createProfile, saveProfile, loadProfile, saveDeck, selectDeck, validateDeck, STARTER_DECK_ID } from './profile.js';
import { createDeckEditor } from './deck-editor.js';
import { createCollectionView } from './collection-view.js';
import { loadPlayableCatalog } from './playable-catalog.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const KEY = 'deck-editor-checks.profile';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, label) {
  for (let i = 0; i < 100; i++) { if (predicate()) return; await delay(20); }
  throw new Error(label);
}
function memory() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), raw: k => data.get(k) ?? null };
}
const sum = cards => Object.values(cards).reduce((a, b) => a + b, 0);

async function checkSortingAndStats({ deckCardsById, decksById }) {
  const scroll = 'card_274', tie = 'card_9999', flame = 'card_72', lava = 'card_245', templar = 'card_40', spell = 'card_333';
  const cardsById = { ...deckCardsById, [tie]: { ...deckCardsById[scroll], id: tie } };
  const profile = createProfile(decksById);
  profile.collection = { [tie]: 1, [spell]: 1, [templar]: 1, [flame]: 2, [scroll]: 2, [lava]: 2 };
  profile.decks.fixture = { id: 'fixture', name: 'The Crystal Mix', cards: { [lava]: 2, [templar]: 1, [scroll]: 2, [spell]: 1, [flame]: 1 } };
  profile.decks.older = { id: 'older', name: 'Older Deck', cards: { card_9998: 2, [flame]: 1 } };
  const editor = createDeckEditor(cardsById, { getProfile: async () => profile, persistProfile: () => {} });
  const $ = selector => editor.dialog.querySelector(selector);
  const text = selector => $(selector).textContent;
  const ids = selector => [...editor.dialog.querySelectorAll(selector)].map(row => row.dataset.cardId);
  const poolIds = () => ids('.deck-editor-entry');
  const readBreakdown = selector => Object.fromEntries([...$(selector).querySelectorAll('dt')]
    .map(label => [label.textContent, label.nextElementSibling.textContent]));
  const costCurve = () => [...$('.deck-editor-curve').children]
    .map(bucket => [bucket.lastElementChild.textContent, Number(bucket.firstElementChild.textContent)]);
  const select = (selector, value) => {
    const input = $(selector);
    input.value = value;
    input.dispatchEvent(new Event('change'));
  };

  await editor.open('fixture');
  const startingDeckOrder = ids('.deck-editor-row');
  for (const [field, asc, desc] of [
    ['name', [scroll, tie, lava, flame, spell, templar], [templar, spell, flame, lava, scroll, tie]],
    ['cost', [flame, scroll, tie, spell, templar, lava], [lava, templar, spell, scroll, tie, flame]],
    ['element', [lava, flame, templar, scroll, tie, spell], [scroll, tie, spell, templar, flame, lava]],
    ['rarity', [scroll, tie, flame, spell, lava, templar], [lava, templar, spell, scroll, tie, flame]],
    ['type', [lava, flame, templar, scroll, tie, spell], [spell, scroll, tie, lava, flame, templar]],
  ]) {
    check(`Collection ${field} sort works in both directions with stable ties`, () => {
      select('[data-editor-sort]', field);
      select('[data-editor-direction]', 'asc');
      equal(poolIds(), asc, 'ascending order');
      select('[data-editor-direction]', 'desc');
      equal(poolIds(), desc, 'descending order');
      equal(ids('.deck-editor-row'), startingDeckOrder, 'deck order stays the same');
    });
  }
  check('Deck statistics use catalog types, element combinations and base costs for every copy', () => {
    equal(text('.deck-editor-stat-totals'), '7 cards · 5 unique', 'totals');
    equal(readBreakdown('.deck-editor-type-stats'), { Creature: '4 (57.14%)', Item: '2 (28.57%)', Spell: '1 (14.29%)', Other: '0 (0%)' }, 'type counts and percentages');
    equal(readBreakdown('.deck-editor-element-stats'), { 'Earth + Fire': '2 (28.57%)', Fire: '1 (14.29%)', Neutral: '1 (14.29%)', Unassigned: '3 (42.86%)' }, 'element counts and percentages');
    equal(costCurve(), [['40 C', 1], ['60 C', 2], ['70 C', 1], ['80 C', 1], ['100 C', 2]], 'cost counts');
    equal(text('.deck-editor-average'), 'Average base cost 72.86 C', 'average');
  });
  $('[data-editor-kind="creature"]').click();
  select('[data-editor-element]', 'Fire');
  select('[data-editor-sort]', 'cost');
  check('Sorting preserves active filters and statistics follow the whole draft after edits', () => {
    equal(poolIds(), [lava, flame], 'only filtered creatures, sorted high to low');
    equal($('[data-editor-element]').value, 'Fire', 'element filter still active');
    equal(text('.deck-editor-stat-totals'), '7 cards · 5 unique', 'filter leaves statistics intact');
    $(`.deck-editor-grid [data-card-id="${flame}"][data-step="add"]`).click();
    equal(text('.deck-editor-stat-totals'), '8 cards · 5 unique', 'add updates count immediately');
    equal(text('.deck-editor-average'), 'Average base cost 68.75 C', 'add updates cost average');
    equal(readBreakdown('.deck-editor-element-stats').Fire, '2 (25%)', 'add updates element count');
    $(`.deck-editor-list [data-card-id="${scroll}"][data-step="remove"]`).click();
    equal(text('.deck-editor-stat-totals'), '7 cards · 5 unique', 'remove updates count immediately');
    equal(readBreakdown('.deck-editor-type-stats').Item, '1 (14.29%)', 'item remains counted even though filtered out');
    equal(costCurve(), [['40 C', 2], ['60 C', 1], ['70 C', 1], ['80 C', 1], ['100 C', 2]], 'cost curve reflects both edits');
    equal(text('.deck-editor-average'), 'Average base cost 70 C', 'remove updates cost average');
    equal(profile.decks.fixture.cards[flame], 1, 'draft has not been saved');
    equal(poolIds(), [lava, flame], 'filters and order survive both edits');
  });
  editor.cancel();
  await editor.open('older');
  check('A saved card missing from the catalog still counts toward deck size', () => {
    equal(text('.deck-editor-stat-totals'), '3 cards · 2 unique', 'totals include missing copies');
    equal(readBreakdown('.deck-editor-type-stats').Other, '2 (66.67%)', 'unknown type');
    equal(readBreakdown('.deck-editor-element-stats').Unassigned, '2 (66.67%)', 'unknown element');
    equal(text('.deck-editor-unknown-cost'), '2 without a catalog cost', 'missing costs are disclosed');
    equal(text('.deck-editor-average'), 'Average base cost 40 C', 'average uses known costs');
  });
  editor.cancel();
  await editor.open();
  check('An empty deck has zero copy counts and no cost buckets', () => {
    equal(text('.deck-editor-stat-totals'), '0 cards · 0 unique', 'empty totals');
    equal(readBreakdown('.deck-editor-type-stats'), { Creature: '0 (0%)', Item: '0 (0%)', Spell: '0 (0%)', Other: '0 (0%)' }, 'empty type breakdown');
    assert(!$('.deck-editor-elements-empty').hidden, 'empty element message');
    equal(text('.deck-editor-average'), 'Average base cost —', 'empty average');
    equal(costCurve(), [], 'empty curve');
  });
  editor.close();
}

async function run({ cardsById, decksById }, markup, catalog) {
  const store = memory();
  const initial = createProfile(decksById);
  // A second owned card pool so creation has room beyond the Starter recipe.
  initial.collection = { ...initial.collection, card_108: 2 };
  saveProfile(initial, store, KEY);
  const read = () => loadProfile(store, KEY).profile;
  let savedIds = [];
  const editor = createDeckEditor(cardsById, {
    getProfile: async () => read(),
    persistProfile: async p => saveProfile(p, store, KEY),
    onSaved: id => savedIds.push(id),
  });
  const d = editor.dialog;
  const $ = s => d.querySelector(s);
  const pool = id => d.querySelector(`.deck-editor-entry[data-card-id="${id}"]`);
  const counts = id => Object.fromEntries([...pool(id).querySelectorAll('dd')].map(dd => [dd.dataset.count, Number(dd.textContent)]));
  const step = (scope, id, kind) => d.querySelector(`${scope} [data-card-id="${id}"] [data-step="${kind}"], ${scope} [data-card-id="${id}"][data-step="${kind}"]`);
  const deckRow = id => d.querySelector(`.deck-editor-row[data-card-id="${id}"]`);
  const setName = text => { const input = $('.deck-editor-name input'); input.value = text; input.dispatchEvent(new Event('input')); };
  const feedback = () => [...d.querySelectorAll('.deck-editor-feedback li')].map(li => li.textContent).join(' ');

  try {
    // ---- Create ----
    await editor.open(null);
    check('Create New Deck opens an empty draft beside the owned collection', () => {
      assert(d.open, 'editor open');
      equal($('#deck-editor-title').textContent, 'Create New Deck', 'title');
      equal($('.deck-editor-name input').value, 'New Deck', 'editable default name');
      equal($('.deck-editor-count').textContent, '0/50 — Illegal: 50 cards missing.', 'count');
      equal(d.querySelectorAll('.deck-editor-entry').length, Object.values(read().collection).filter(q => q > 0).length, 'one entry per owned card');
      equal(counts('card_108'), { owned: 2, 'in-deck': 0, available: 2 }, 'owned / in deck / available');
      assert(d.querySelector('.deck-editor-entry .hand-card .hand-name'), 'existing portrait card faces');
    });
    step('.deck-editor-grid', 'card_108', 'add').click();
    step('.deck-editor-grid', 'card_108', 'add').click();
    check('Adding respects owned copies', () => {
      equal(counts('card_108'), { owned: 2, 'in-deck': 2, available: 0 }, 'counts update');
      assert(step('.deck-editor-grid', 'card_108', 'add').disabled, '+ disabled when no copies remain');
      assert(deckRow('card_108')?.textContent.includes('×2'), 'deck list shows quantity');
      assert(step('.deck-editor-list', 'card_108', 'add').disabled, 'deck row + also capped');
    });
    step('.deck-editor-list', 'card_108', 'remove').click();
    equal(counts('card_108')['in-deck'], 1, 'removal from deck list');
    // Fill to exactly 50 while leaving two owned copies available.
    for (const entry of [...d.querySelectorAll('.deck-editor-entry')]) {
      if ($('.deck-editor-count').dataset.valid === 'true') break;
      const id = entry.dataset.cardId;
      while ($('.deck-editor-count').dataset.valid !== 'true' &&
        !step('.deck-editor-grid', id, 'add')?.disabled) step('.deck-editor-grid', id, 'add').click();
    }
    check('Exactly 50 owned cards is match-legal and editing can continue', () => {
      equal($('.deck-editor-count').textContent, '50/50 — Legal', 'exactly 50');
      assert(d.querySelector('.deck-editor-grid [data-step="add"]:not(:disabled)'), 'available owned copies can still be added');
      equal($('.deck-editor-count').dataset.valid, 'true', 'legal');
      assert(feedback().includes('can be used in matches'), 'legal feedback');
    });
    setName('');
    check('A deck name is required', () => {
      assert($('[data-editor-save]').disabled, 'Save disabled without a name');
      assert(feedback().includes('Enter a deck name'), 'name feedback');
    });
    setName('  Ember Rush  ');
    const beforeCreate = read();
    await editor.save();
    const created = read();
    const newId = savedIds.at(-1);
    check('Saving creates a new deck with a unique stable ID and leaves the collection alone', () => {
      assert(!d.open, 'editor closed');
      assert(newId && newId.startsWith('deck-') && !beforeCreate.decks[newId], 'new unique ID');
      equal(created.decks[newId].name, 'Ember Rush', 'trimmed name');
      equal(sum(created.decks[newId].cards), 50, '50 cards saved');
      assert(validateDeck(created.decks[newId], created.collection).valid, 'legal');
      equal(created.collection, beforeCreate.collection, 'collection unchanged — decks never consume cards');
      equal(created.decks[STARTER_DECK_ID], beforeCreate.decks[STARTER_DECK_ID], 'Starter untouched');
      assert(Object.keys(created.decks[newId].cards).some(id => created.decks[STARTER_DECK_ID].cards[id] === created.collection[id]),
        'the same owned copies are used by both decks');
      equal(loadProfile(store, KEY).status, 'loaded', 'persisted and reloadable');
    });

    // ---- Edit and rename (same ID) ----
    await editor.open(newId);
    const removeId = Object.keys(read().decks[newId].cards)[0];
    step('.deck-editor-list', removeId, 'remove').click();
    setName('Ember Rush II');
    await editor.save();
    check('Editing keeps the deck ID; an incomplete non-selected deck saves as not match-legal', () => {
      const p = read();
      equal(p.decks[newId].name, 'Ember Rush II', 'renamed in place');
      equal(sum(p.decks[newId].cards), 49, 'edit saved');
      equal(Object.keys(p.decks).length, 2, 'no duplicate deck');
      assert(!validateDeck(p.decks[newId], p.collection).valid, 'flagged illegal');
      let threw = false;
      try { selectDeck(p, newId); } catch { threw = true; }
      assert(threw, 'an illegal deck cannot be selected for matches');
    });

    // ---- A selected recipe can be edited beyond 50 and made legal again ----
    await editor.open(STARTER_DECK_ID);
    const extra = step('.deck-editor-grid', 'card_108', 'add');
    extra.click();
    check('The selected deck can grow beyond 50 cards with owned copies', () => {
      equal($('.deck-editor-count').textContent, '51/50 — Illegal: 1 excess card.', 'oversize status');
      assert(!$('[data-editor-save]').disabled, 'saving is available');
      assert(feedback().includes('clears your current match deck selection'), 'selection feedback');
    });
    await editor.save();
    check('Saving an oversized selected deck keeps the recipe and clears selection', () => {
      const p = read();
      equal(p.selectedDeckId, null, 'playable selection cleared');
      equal(sum(p.decks[STARTER_DECK_ID].cards), 51, 'all 51 cards saved');
      equal(p.collection, created.collection, 'collection untouched');
      assert(!validateDeck(p.decks[STARTER_DECK_ID], p.collection).valid, 'cannot play oversized deck');
    });
    await editor.open(STARTER_DECK_ID);
    step('.deck-editor-list', 'card_108', 'remove').click();
    setName('My Starter');
    await editor.save();
    check('Editing back to 50 restores eligibility under the original ID', () => {
      const p = read();
      equal([p.decks[STARTER_DECK_ID].name, p.selectedDeckId, sum(p.decks[STARTER_DECK_ID].cards)], ['My Starter', null, 50], 'renamed and legal');
      equal(selectDeck(p, STARTER_DECK_ID, cardsById).selectedDeckId, STARTER_DECK_ID, 'can be explicitly selected');
    });

    // ---- Cancel discards ----
    const beforeCancel = store.raw(KEY);
    await editor.open(newId);
    step('.deck-editor-list', Object.keys(read().decks[newId].cards)[0], 'remove').click();
    setName('Discard me');
    $('[data-editor-cancel]').click();
    await editor.open(newId);
    const reopenedName = $('.deck-editor-name input').value;
    d.dispatchEvent(new Event('cancel', { cancelable: true }));
    check('Cancel and Esc discard unsaved changes', () => {
      assert(!d.open, 'closed');
      equal(store.raw(KEY), beforeCancel, 'storage byte-identical');
      equal(reopenedName, 'Ember Rush II', 'reopening shows the saved version');
    });

    // ---- Over-owned copies from saved data ----
    let over = saveDeck(read(), { id: 'deck-over', name: 'Over', cards: { card_108: 5 } });
    saveProfile(over, store, KEY);
    await editor.open('deck-over');
    check('Decks with more copies than owned are flagged', () => {
      equal(deckRow('card_108').dataset.invalid, 'true', 'row flagged');
      assert(feedback().includes('5 in the deck, but you own 2'), 'copy feedback');
      assert(step('.deck-editor-list', 'card_108', 'add').disabled, 'cannot add more');
    });
    editor.close();

    // ---- Inspection ----
    await editor.open(STARTER_DECK_ID);
    d.querySelector('.deck-editor-row-name').click();
    const viewer = [...document.querySelectorAll('.card-viewer')].find(v => v.open);
    check('Deck rows and card faces open complete card information', () => {
      assert(viewer, 'viewer open');
      equal(viewer.querySelector('h2').textContent, 'Deck Editor', 'viewer title');
      assert(viewer.querySelector('.viewer-detail .viewer-facts'), 'full details');
    });
    viewer?.close();
    editor.close();

    // ---- Collection integration ----
    const dialog = document.importNode(markup.getElementById('collection-dialog'), true);
    document.body.append(dialog);
    const view = createCollectionView(dialog, { loadCards: async () => cardsById, getProfile: async () => read(),
      persistProfile: async p => saveProfile(p, store, KEY) });
    await view.open();
    dialog.querySelector(`[data-open-deck="${newId}"]`).click();
    await until(() => view.editor?.isOpen(), 'Edit did not open the editor');
    const editedName = view.editor.dialog.querySelector('.deck-editor-name input').value;
    view.editor.cancel();
    dialog.querySelector('#create-deck-btn').click();
    await until(() => view.editor.isOpen(), 'Create did not open the editor');
    const ed = view.editor.dialog;
    ed.querySelector('.deck-editor-name input').value = 'Draft';
    ed.querySelector('[data-step="add"]:not(:disabled)').click();
    await view.editor.save();
    await until(() => [...dialog.querySelectorAll('.collection-deck-name')].some(n => n.textContent === 'Draft'), 'list did not refresh');
    check('Card Collection Edit and Create New Deck use the editor and refresh the list', () => {
      equal(editedName, 'Ember Rush II', 'Edit opened the right deck');
      equal(dialog.querySelectorAll('.collection-deck').length, Object.keys(read().decks).length, 'all decks listed');
      assert(dialog.querySelector('.collection-deck[data-invalid] .collection-deck-count').textContent.includes('Illegal'), 'legality shown');
    });
    view.close();
    dialog.remove();
    await checkSortingAndStats(catalog);
  } catch (error) {
    check('Deck editor flow', () => { throw error; });
  } finally {
    editor.close();
    document.querySelectorAll('.card-viewer, .deck-editor').forEach(n => n.remove());
  }
  finish('See the live checklist for layout and real refresh persistence.');
}

Promise.all([
  loadFixedDecks(),
  fetch('./index.html').then(r => r.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
  loadPlayableCatalog(),
]).then(([reference, markup, catalog]) => run(reference, markup, catalog)).catch(fail);
