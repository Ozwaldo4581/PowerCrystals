import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createProfile, saveProfile, loadProfile, saveDeck, PROFILE_KEY, STARTER_DECK_ID } from './profile.js';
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
  const access = { getProfile: async () => read(), persistProfile: async p => saveProfile(p, store, KEY) };
  let changes = 0;
  let view;
  const editor = createDeckEditor(cardsById, { ...access, onSaved: () => { changes++; view.refresh(); } });
  view = createDeckSelectView({ ...access, getEditor: async () => editor, onChange: () => changes++ });
  const d = view.dialog;
  const row = id => d.querySelector(`.deck-select-row[data-deck-id="${id}"]`);
  const pick = id => row(id).querySelector('[data-select-deck]');

  try {
    await view.open();
    check('Select Deck lists every saved deck with count and status, highlighting the selection', () => {
      equal([...d.querySelectorAll('.deck-select-row')].map(r => r.dataset.deckId), [STARTER_DECK_ID, 'deck-copy', 'deck-draft'], 'all decks');
      equal(row(STARTER_DECK_ID).querySelector('.collection-deck-count').textContent, '50 cards · Selected', 'selected status');
      equal(row('deck-copy').querySelector('.collection-deck-count').textContent, '50 cards · Ready', 'legal status');
      equal(row('deck-draft').querySelector('.collection-deck-count').textContent, '1 cards · Not match-legal', 'illegal status');
      equal([row(STARTER_DECK_ID).dataset.selected, row(STARTER_DECK_ID).getAttribute('aria-current')], ['true', 'true'], 'highlight');
      assert(pick(STARTER_DECK_ID).disabled && pick(STARTER_DECK_ID).textContent === 'Selected', 'current deck button');
      assert(pick('deck-draft').disabled, 'illegal deck cannot be selected');
      assert(!pick('deck-copy').disabled, 'legal deck selectable');
      assert(d.querySelector('[data-select-close]')?.textContent === 'Close', 'Close button');
      assert(!d.querySelector('#select-create-deck').disabled, 'Create New Deck available');
    });

    const before = store.raw(KEY);
    pick('deck-draft').disabled = false; // force the click past the UI guard
    pick('deck-draft').click();
    await until(() => d.querySelector('.deck-select-status').textContent.startsWith('Deck not selected'), 'illegal selection not rejected');
    check('An illegal deck is rejected even if its button is forced', () => {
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
    document.querySelectorAll('.card-viewer, .deck-editor, .deck-select-dialog').forEach(n => n.remove());
  }

  // Real title screen: layout and indicator against the saved profile (read-only).
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:absolute;left:-10000px;width:1280px;height:720px';
  document.body.append(frame);
  try {
    await new Promise(resolve => { frame.addEventListener('load', resolve, { once: true }); frame.src = './index.html'; });
    const doc = frame.contentDocument;
    await until(() => localStorage.getItem(PROFILE_KEY) !== null && doc.querySelector('#current-deck-name')?.textContent !== 'Loading…', 'indicator not rendered');
    const before = localStorage.getItem(PROFILE_KEY);
    const saved = loadProfile(localStorage).profile;
    doc.querySelector('#select-deck-btn').click();
    await until(() => doc.querySelectorAll('#deck-select-dialog .deck-select-row').length, 'modal did not render');
    check('Title menu: Play Match, Current Deck, Select Deck, then the existing buttons', () => {
      const play = doc.querySelector('#play-btn');
      equal([play.nextElementSibling?.id, play.nextElementSibling?.nextElementSibling?.id], ['current-deck', 'select-deck-btn'], 'order');
      equal(doc.querySelector('#current-deck').textContent, `Current Deck: ${saved.decks[saved.selectedDeckId].name}`, 'indicator matches saved selection');
      equal([...doc.querySelectorAll('#title-screen .title-actions button')].map(b => b.textContent), ['Card Collection', 'How to Play', 'Settings'], 'existing buttons kept');
      equal(doc.querySelector('#deck-select-dialog .deck-select-row[data-selected]')?.dataset.deckId, saved.selectedDeckId, 'modal highlight');
      const box = doc.querySelector('#deck-select-dialog').getBoundingClientRect();
      assert(box.width <= 1280 && box.height <= 720, 'fits the viewport');
      equal(localStorage.getItem(PROFILE_KEY), before, 'opening never writes');
    });
  } catch (error) {
    check('Live title-screen deck selection', () => { throw error; });
  } finally { frame.remove(); }
  finish('See the live checklist for refresh persistence.');
}

loadFixedDecks().then(run).catch(fail);
