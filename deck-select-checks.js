import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createProfile, saveProfile, loadProfile, saveDeck, selectDeck, PROFILE_KEY, PROFILE_VERSION, STARTER_DECK_ID } from './profile.js';
import { createIndexedProfileStorage } from './profile-indexed-db.js';
import { createDeckEditor } from './deck-editor.js';
import { createDeckSelectView, summarizeDecks } from './deck-select-view.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const KEY = 'deck-select-checks.profile';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, label) {
  for (let i = 0; i < 150; i++) { if (predicate()) return; await delay(30); }
  throw new Error(label);
}
function memory() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), raw: k => data.get(k) ?? null };
}

async function run({ cardsById, decksById }) {
  const store = memory();
  let profile = createProfile(decksById);
  profile = saveDeck(profile, { id: 'deck-copy', name: 'Copy Deck', cards: { ...profile.collection } });
  profile = saveDeck(profile, { id: 'deck-draft', name: 'Draft Deck', cards: { card_16: 1 } });
  saveProfile(profile, store, KEY);
  const read = () => loadProfile(store, KEY).profile;
  const access = { getProfile: async () => read(), updateProfile: async (expected, update) => saveProfile(update(expected), store, KEY) };
  let changes = 0;
  let view;
  const editor = createDeckEditor(cardsById, { ...access, onSaved: () => { changes++; view.refresh(); } });
  view = createDeckSelectView({ ...access, getEditor: async () => editor, loadDeckCards: async () => cardsById, onChange: () => changes++ });
  const d = view.dialog;
  const row = id => d.querySelector(`.deck-select-row[data-deck-id="${id}"]`);
  const pick = id => row(id).querySelector('[data-select-deck]');

  try {
    await view.open();
    check('Select Deck lists only legal saved decks and highlights the selection', () => {
      equal([...d.querySelectorAll('.deck-select-row')].map(r => r.dataset.deckId), [STARTER_DECK_ID, 'deck-copy'], 'legal decks only');
      equal(row(STARTER_DECK_ID).querySelector('.collection-deck-count').textContent, '50/50 — Legal · Selected', 'selected status');
      equal(row('deck-copy').querySelector('.collection-deck-count').textContent, '50/50 — Legal', 'legal status');
      equal([row(STARTER_DECK_ID).dataset.selected, row(STARTER_DECK_ID).getAttribute('aria-current')], ['true', 'true'], 'highlight');
      assert(pick(STARTER_DECK_ID).disabled && pick(STARTER_DECK_ID).textContent === 'Selected', 'current deck button');
      assert(!pick('deck-copy').disabled, 'legal deck selectable');
      assert(d.querySelector('[data-select-close]')?.textContent === 'Close', 'Close button');
      assert(!d.querySelector('#select-create-deck').disabled, 'Create New Deck available');
    });

    const before = store.raw(KEY);
    check('An illegal deck is rejected by the authoritative selector', () => {
      let rejected = false;
      try { selectDeck(read(), 'deck-draft', cardsById); } catch { rejected = true; }
      assert(rejected, 'illegal selection rejected');
      equal(store.raw(KEY), before, 'nothing written');
      equal(read().selectedDeckId, STARTER_DECK_ID, 'selection unchanged');
    });

    pick('deck-copy').click();
    await until(() => read().selectedDeckId === 'deck-copy' && row('deck-copy')?.dataset.selected, 'selection not persisted');
    check('Selecting a legal deck persists immediately and moves the highlight', () => {
      assert(changes >= 1, 'menu indicator notified');
      assert(!row(STARTER_DECK_ID).dataset.selected, 'old highlight cleared');
      equal(loadProfile(store, KEY).profile.selectedDeckId, 'deck-copy', 'stored selection');
    });

    row('deck-copy').querySelector('[data-open-deck]').click();
    await until(() => editor.isOpen(), 'View / Edit did not open the editor');
    const input = editor.dialog.querySelector('.deck-editor-name input');
    input.value = 'Renamed Copy';
    input.dispatchEvent(new Event('input'));
    await editor.save();
    await until(() => row('deck-copy')?.querySelector('.collection-deck-name').textContent === 'Renamed Copy', 'list did not refresh after rename');
    check('View / Edit opens the shared editor; renames refresh the list and notify the menu', () => {
      equal(read().decks['deck-copy'].name, 'Renamed Copy', 'rename saved');
      assert(changes >= 2, 'indicator refresh requested');
    });

    d.querySelector('#select-create-deck').click();
    await until(() => editor.isOpen(), 'Create New Deck did not open the editor');
    check('Create New Deck opens the existing editor with an empty draft', () => {
      equal(editor.dialog.querySelector('#deck-editor-title').textContent, 'Create New Deck', 'editor mode');
    });
    editor.cancel();
    d.querySelector('[data-select-close]').click();
    check('Close dismisses the modal', () => assert(!d.open, 'closed'));
    check('summarizeDecks reports legality', () => equal(summarizeDecks(read()).map(x => x.legal), [true, true, false], 'legality'));
  } catch (error) {
    check('Select Deck flow', () => { throw error; });
  } finally {
    editor.close(); view.close();
  }

  // Real title screen: layout and indicator against the saved profile (read-only).
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:absolute;left:-10000px;width:1280px;height:720px';
  document.body.append(frame);
  try {
    await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); frame.src = './index.html'; });
    const doc = frame.contentDocument;
    const indicator = doc.querySelector('#current-deck-name');
    await until(() => indicator.textContent !== 'Loading…', 'indicator not rendered');
    const storage = createIndexedProfileStorage(indexedDB, PROFILE_KEY);
    const saved = await storage.read();
    doc.querySelector('#select-deck-btn').click();
    await until(() => doc.querySelectorAll('#deck-select-dialog .deck-select-row').length, 'modal did not render');
    const after = await storage.read();
    check('Title menu retains selection and opens the legal deck list', () => {
      const play = doc.querySelector('#play-btn');
      equal([...play.nextElementSibling.children].map(el => el.id), ['current-deck', 'select-deck-btn'], 'deck controls follow Play');
      equal(saved.version, PROFILE_VERSION, 'live startup reads a current profile');
      equal(indicator.textContent, saved.decks[saved.selectedDeckId].name, 'indicator matches saved selection');
      equal([...doc.querySelectorAll('#title-screen .title-actions button, #title-screen .title-settings button')].map(b => b.textContent),
        ['Card Collection', 'Deck Management', 'Pack Store', 'Open Packs', 'Redeem Code', 'How to Play', 'Settings', 'Audio'], 'menu destinations');
      equal(doc.querySelector('#deck-select-dialog .deck-select-row[data-selected]')?.dataset.deckId, saved.selectedDeckId, 'modal highlight');
      const box = doc.querySelector('#deck-select-dialog').getBoundingClientRect();
      assert(box.width <= 1280 && box.height <= 720, 'fits the viewport');
      equal(after, saved, 'opening never writes');
    });
  } catch (error) {
    check('Live title-screen deck selection', () => { throw error; });
  } finally { frame.remove(); }
  try {
    await view.open({ manage: true });
    check('Deck Management includes illegal recipes and shows their exact size failures', () => {
      equal(d.querySelector('#deck-select-title').textContent, 'Deck Management', 'management heading');
      equal(row('deck-draft').querySelector('.collection-deck-count').textContent, '1/50 — Illegal: 49 cards missing.', 'undersize status');
      assert(!row('deck-draft').querySelector('[data-select-deck]'), 'no active selector for an illegal deck');
      assert(row('deck-draft').querySelector('[data-open-deck]'), 'illegal recipe remains editable');
    });

    const original = read();
    row('deck-copy').querySelector('[data-copy-deck]').click();
    await until(() => editor.isOpen(), 'legal copy did not open for editing');
    const first = Object.values(read().decks).find(deck => !Object.hasOwn(original.decks, deck.id));
    editor.cancel();
    await until(() => row(first.id), 'legal copy did not appear in deck management');
    row('deck-copy').querySelector('[data-copy-deck]').click();
    await until(() => editor.isOpen(), 'second legal copy did not open for editing');
    const second = Object.values(read().decks).find(deck => deck.name === 'Renamed Copy (Copy 2)');
    editor.cancel();
    check('Copying a legal deck creates a unique editable deck, keeps selection and shares ownership', () => {
      equal(first.name, 'Renamed Copy (Copy)', 'first copy name');
      assert(second && first.id !== second.id, 'subsequent copy name and ID');
      equal(first.cards, original.decks['deck-copy'].cards, 'identical recipe');
      equal(read().selectedDeckId, 'deck-copy', 'original remains selected');
      equal(read().collection, original.collection, 'owned copies stay reusable');
    });

    row('deck-draft').querySelector('[data-copy-deck]').click();
    await until(() => editor.isOpen(), 'illegal copy did not open for editing');
    const copyName = editor.dialog.querySelector('.deck-editor-name input');
    equal(copyName.value, 'Draft Deck (Copy)', 'draft opened');
    copyName.value = 'Independent Copy';
    copyName.dispatchEvent(new Event('input'));
    editor.dialog.querySelector('.deck-editor-list [data-step="remove"]').click();
    await editor.save();
    const independent = Object.values(read().decks).find(deck => deck.name === 'Independent Copy');
    await until(() => row(independent?.id), 'edited copy did not appear');
    check('Copying an illegal deck allows independent rename and recipe edits', () => {
      equal(independent.cards, {}, 'copy changed');
      equal(read().decks['deck-draft'], original.decks['deck-draft'], 'original retains its recipe and name');
      equal(read().selectedDeckId, 'deck-copy', 'selection remains unchanged');
    });

    row(independent.id).querySelector('[data-delete-deck]').click();
    d.querySelector('[data-cancel-delete]').click();
    check('Cancelling deletion preserves the saved recipe', () => assert(read().decks[independent.id], 'copy still exists'));
    row(independent.id).querySelector('[data-delete-deck]').click();
    d.querySelector('[data-confirm-delete]').click();
    await until(() => !row(independent.id), 'deleted copy still appears in management');
    check('Confirming deletion removes only the saved recipe', () => {
      assert(!read().decks[independent.id], 'copy removed from storage');
      equal(read().collection, original.collection, 'owned copies preserved');
      equal(read().selectedDeckId, 'deck-copy', 'current deck preserved');
    });
  } catch (error) {
    check('Deck Management flow', () => { throw error; });
  } finally {
    editor.close();
    view.close();
    document.querySelectorAll('.card-viewer, .deck-editor, .deck-select-dialog').forEach(n => n.remove());
  }
  finish('See the live checklist for refresh persistence.');
}

loadFixedDecks().then(run).catch(fail);
