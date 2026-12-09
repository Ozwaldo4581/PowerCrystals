import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { createProfile, saveDeck, PROFILE_KEY, PROFILE_VERSION } from './profile.js';
import { createIndexedProfileStorage } from './profile-indexed-db.js';
import { createCollectionView, sortCollectionEntries, summarizeCollection } from './collection-view.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, label) {
  for (let i = 0; i < 150; i++) { if (predicate()) return; await delay(40); }
  throw new Error(label);
}

async function run(reference, markup) {
  const { cardsById, decksById } = reference;
  const playerRecipe = decksById.starter_fire_earth.recipe;
  const rivalRecipe = { ...decksById.rival_fixed.recipe };

  async function mount(profile) {
    const dialog = document.importNode(markup.getElementById('collection-dialog'), true);
    document.body.append(dialog);
    const view = createCollectionView(dialog, { loadCards: async () => cardsById, getProfile: async () => profile,
      persistProfile: async next => (profile = next) });
    await view.open();
    const $ = s => dialog.querySelector(s);
    const entries = () => [...dialog.querySelectorAll('.collection-entry')].map(li => [
      li.querySelector('.hand-card').dataset.cardId, li.querySelector('.collection-qty').textContent]);
    return { dialog, view, $, entries, done() { view.close(); dialog.remove(); document.querySelectorAll('.card-viewer, .deck-editor').forEach(d => d.remove()); } };
  }
  async function guarded(label, profile, body) {
    const h = await mount(profile);
    try { check(label, () => body(h)); } finally { h.done(); }
  }

  const starter = createProfile(decksById);
  await guarded('Starter profile shows exactly the Player recipe, one entry per card', starter, h => {
    equal(Object.fromEntries(h.entries().map(([id, q]) => [id, Number(q.slice(1))])), { ...playerRecipe }, 'IDs and ×quantities');
    equal(h.entries().length, Object.keys(playerRecipe).length, 'identical copies grouped');
    equal(h.$('#collection-summary').textContent, `50 cards owned · ${Object.keys(playerRecipe).length} distinct cards`, 'totals');
    assert([...h.dialog.querySelectorAll('.collection-entry .hand-card')].every(f => f.querySelector('.hand-name') && f.querySelector('.hand-art')), 'portrait card faces');
  });

  // The display must follow the profile, not the fixed recipe.
  let custom = createProfile(decksById);
  custom.collection = { ...custom.collection, card_108: 3, card_16: 7, card_18: 0 };
  custom = saveDeck(custom, { id: 'deck-b', name: 'Water Test', cards: { card_108: 3, card_16: 2 } });
  await guarded('Profile is authoritative: added, changed and zero-quantity cards', custom, h => {
    const shown = Object.fromEntries(h.entries());
    equal([shown.card_108, shown.card_16, shown.card_18], ['×3', '×7', undefined], 'quantities from profile; zero hidden');
    const s = summarizeCollection(custom, cardsById);
    equal(h.$('#collection-summary').textContent, `${s.totalOwned} cards owned · ${s.distinctOwned} distinct cards`, 'totals recomputed');
    equal(s.totalOwned, Object.values(custom.collection).reduce((a, b) => a + b, 0), 'total equals sum of owned quantities');
  });

  await guarded('Type and element filters', custom, h => {
    const all = summarizeCollection(custom, cardsById).entries;
    for (const kind of ['creature', 'item', 'spell']) {
      h.$(`[data-kind="${kind}"]`).click();
      equal(h.entries().map(([id]) => id), all.filter(e => e.card.kind === kind).map(e => e.card.id), `${kind} filter`);
      equal(h.$('#collection-element').disabled, kind !== 'creature', 'element filter only where applicable');
    }
    h.$('[data-kind="all"]').click();
    const select = h.$('#collection-element');
    select.value = 'Water';
    select.dispatchEvent(new Event('change'));
    equal(h.entries().map(([id]) => id), all.filter(e => e.card.element === 'Water').map(e => e.card.id), 'Water filter');
    assert(h.entries().length > 0 && h.$('#collection-empty').hidden, 'Water matches shown');
  });

  const dual = createProfile(decksById);
  Object.assign(dual.collection, { card_245: 1, card_247: 2 });
  const dualFixture = await mount(dual);
  try {
    const collectionFilter = dualFixture.$('#collection-element');
    const filter = (select, value) => {
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };
    await dualFixture.view.editor.open();
    const editor = dualFixture.view.editor.dialog;
    const deckFilter = editor.querySelector('[data-editor-element]');
    check('Dual-affinity cards appear once under each applicable collection and deck filter', () => {
      for (const [id, elements, excluded, label] of [
        ['card_245', ['Fire', 'Earth'], 'Water', 'Fire + Earth'],
        ['card_247', ['Water', 'Air'], 'Earth', 'Water + Air'],
      ]) {
        for (const element of elements) {
          filter(collectionFilter, element);
          filter(deckFilter, element);
          equal(dualFixture.entries().filter(([cardId]) => cardId === id).length, 1, `${element} collection filter`);
          const entries = editor.querySelectorAll(`.deck-editor-entry[data-card-id="${id}"]`);
          equal(entries.length, 1, `${element} deck filter`);
          assert(entries[0].querySelector('.hand-kind').textContent.includes(label), 'portrait labels both affinities');
        }
        filter(collectionFilter, excluded);
        filter(deckFilter, excluded);
        assert(!dualFixture.entries().some(([cardId]) => cardId === id), 'unrelated collection element excludes card');
        assert(!editor.querySelector(`.deck-editor-entry[data-card-id="${id}"]`), 'unrelated deck element excludes card');
      }
    });
  } finally { dualFixture.done(); }

  await guarded('Saved decks list names, totals, selection, legality and editor actions', custom, h => {
    const rows = [...h.dialog.querySelectorAll('.collection-deck')];
    equal(rows.map(r => [r.dataset.deckId, r.querySelector('.collection-deck-name').textContent, r.dataset.invalid]),
      [['starter-deck', 'Starter Deck', 'true'], ['deck-b', 'Water Test', 'true']], 'deck names and legality');
    assert(rows[0].querySelector('.collection-deck-count').textContent.startsWith('50/50 — Illegal'), '50 cards can still be illegal');
    assert(!rows[0].querySelector('.collection-deck-count').textContent.includes('Selected'), 'illegal starter is not the playable selection');
    assert(rows[0].querySelector('.collection-deck-problems').textContent.includes(cardsById.card_18.name), 'unowned starter copies reported separately');
    equal(rows[1].querySelector('.collection-deck-count').textContent, '5/50 — Illegal: 45 cards missing.', 'undersized deck summary');
    assert(rows.every(r => !r.querySelector('[data-open-deck]')?.disabled), 'Edit enabled per deck');
    assert(!h.$('#create-deck-btn').disabled && h.$('#create-deck-btn').textContent === 'Create New Deck', 'Create New Deck enabled');
  });

  await guarded('Card faces open the enlarged viewer over the filtered entries', starter, h => {
    h.$('[data-kind="spell"]').click();
    const faces = [...h.dialog.querySelectorAll('.collection-entry .hand-card')];
    faces[1].click();
    const viewer = document.querySelector('.card-viewer');
    assert(viewer?.open, 'viewer open');
    equal([viewer.querySelector('h2').textContent, viewer.querySelector('.viewer-position').textContent],
      ['Card Collection', `Card 2 of ${faces.length}`], 'title and position');
    equal(viewer.querySelector('.viewer-detail h2').textContent, cardsById[faces[1].dataset.cardId].name, 'complete card information');
  });

  check('Fixed Rival deck definition is unchanged', () => {
    equal(decksById.rival_fixed.recipe, rivalRecipe, 'Rival recipe');
    equal(Object.values(rivalRecipe).reduce((a, b) => a + b, 0), 50, '50 copies');
  });

  // Real title screen and real saved profile (read-only).
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:absolute;left:-10000px;width:1280px;height:720px';
  document.body.append(frame);
  try {
    await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); frame.src = './index.html'; });
    const doc = frame.contentDocument;
    const balance = doc.querySelector('#title-screen [data-crystal-shards]');
    const packs = doc.querySelector('#title-screen [data-unopened-packs]');
    await until(() => /^\d+$/.test(balance.textContent), 'saved profile resources were not rendered');
    const storage = createIndexedProfileStorage(indexedDB, PROFILE_KEY);
    const before = await storage.read();
    const labels = selector => [...doc.querySelectorAll(selector)].map(b => b.textContent);
    doc.querySelector('#title-screen [data-card-collection]').click();
    await until(() => doc.querySelectorAll('#collection-grid .collection-entry').length, 'collection did not render');
    const after = await storage.read();
    check('Title shows Card Collection matching the saved profile; fixed deck displays are gone', () => {
      equal(labels('#title-screen .title-actions button'),
        ['Card Collection', 'Deck Management', 'Pack Store', 'Open Packs', 'Redeem Code'], 'main menu buttons');
      equal(labels('#title-screen .title-settings button'), ['How to Play', 'Settings', 'Audio'], 'help and settings buttons');
      assert(!doc.querySelector('#deck-dialog, [data-view-decks], [data-deck-id="rival_fixed"]'), 'no fixed Player/Rival deck display');
      equal(before.version, PROFILE_VERSION, 'live startup reads a current profile');
      equal([Number(balance.textContent), Number(packs.textContent)],
        [before.crystalShards, before.packs.filter(pack => pack.opening === null).length], 'title economy matches saved state');
      const saved = summarizeCollection(before, cardsById);
      equal(doc.querySelector('#collection-summary').textContent, `${saved.totalOwned} cards owned · ${saved.distinctOwned} distinct cards`, 'saved totals');
      equal(doc.querySelectorAll('#collection-deck-list .collection-deck').length, saved.decks.length, 'saved deck count');
      const dialog = doc.querySelector('#collection-dialog').getBoundingClientRect();
      const panel = doc.querySelector('.collection-panel');
      assert(dialog.height <= 720 && dialog.width <= 1280, 'fixed dimensions fit the viewport');
      assert(frame.contentWindow.getComputedStyle(panel).overflowY === 'auto', 'internal scrolling');
      equal(after, before, 'viewing never writes the profile');
    });
  } catch (error) {
    check('Live title-screen collection', () => { throw error; });
  } finally { frame.remove(); }

  check('All six catalogue sorts use numerical IDs and stable ties', () => {
    const entries = [
      { card: { id: 'card_100', name: 'Amulet', costCrystals: 20 }, quantity: 3 },
      { card: { id: 'card_2_10', name: 'Amulet', costCrystals: 20 }, quantity: 1 },
      { card: { id: 'card_2', name: 'Wand', costCrystals: 0 }, quantity: 2 },
      { card: { id: 'card_10', name: 'Shield', costCrystals: 80, dynamicCost: 0 }, quantity: 4 },
      { card: { id: 'card_9', name: 'Book', costCrystals: null }, quantity: 2 },
      { card: { id: 'card_2_2', name: 'Amulet', costCrystals: 20 }, quantity: 3 },
    ];
    const before = JSON.stringify(entries);
    const result = order => sortCollectionEntries(entries, order).map(({ card }) => card.id.replace('card_', ''));
    equal(result('id-asc'), ['2', '2_2', '2_10', '9', '10', '100'], 'ID ascending including numeric suffixes');
    equal(result('id-desc'), ['100', '10', '9', '2_10', '2_2', '2'], 'ID descending');
    equal(result('name-asc'), ['2_2', '2_10', '100', '9', '10', '2'], 'name ascending and numerical tie-break');
    equal(result('name-desc'), ['2', '10', '9', '2_2', '2_10', '100'], 'name descending and numerical tie-break');
    equal(result('cost-asc'), ['2', '2_2', '2_10', '100', '10', '9'], 'printed cost ascending with inapplicable costs last');
    equal(result('cost-desc'), ['10', '2_2', '2_10', '100', '2', '9'], 'printed cost descending with inapplicable costs last');
    equal(JSON.stringify(entries), before, 'the sort does not change entries or ownership');
  });

  await guarded('Search and sorting compose with ownership and type filters', starter, h => {
    const search = h.$('[data-collection-search]');
    const sort = h.$('[data-collection-sort]');
    const expected = Object.keys(playerRecipe).filter(id => cardsById[id].kind === 'spell' && id.includes('card_4'));
    assert(expected.length >= 2, 'filtered fixture contains multiple owned cards');
    h.$('[data-kind="spell"]').click();
    search.value = '  CARD_4 ';
    search.dispatchEvent(new Event('input'));
    sort.value = 'id-desc';
    sort.dispatchEvent(new Event('change'));
    equal(h.entries().map(([id]) => id), expected.sort((a, b) => Number(b.slice(5)) - Number(a.slice(5))), 'filtered results sorted by ID');
    search.value = cardsById[expected[0]].name.toUpperCase();
    search.dispatchEvent(new Event('input'));
    equal(h.entries().map(([id]) => id), [expected[0]], 'case-insensitive search by name');
    equal(starter.collection, playerRecipe, 'filters leave the collection unchanged');
  });

  finish('See the live checklist for layout at both desktop sizes.');
}

Promise.all([
  loadPlayableCatalog(),
  fetch('./index.html').then(r => r.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
]).then(([reference, markup]) => run(reference, markup)).catch(fail);
