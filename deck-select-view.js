import { cardNode as node } from './card-detail.js';
import { selectDeck, validateDeck } from './profile.js';

const total = cards => Object.values(cards).reduce((a, b) => a + b, 0);

/** Pure list model for the Select Deck modal. */
export function summarizeDecks(profile, deckCardsById) {
  return Object.values(profile.decks).map(deck => ({
    id: deck.id, name: deck.name, total: total(deck.cards),
    selected: deck.id === profile.selectedDeckId,
    legal: validateDeck(deck, profile.collection, deckCardsById).valid,
  }));
}

/**
 * Select Deck modal. Selection persists immediately through persistProfile and
 * only legal decks can be chosen (selectDeck enforces it as well).
 */
export function createDeckSelectView({ getProfile, persistProfile, getEditor, loadDeckCards, onChange = () => {} }) {
  const dialog = node('dialog', undefined, 'collection-dialog deck-select-dialog');
  dialog.id = 'deck-select-dialog';
  dialog.setAttribute('aria-labelledby', 'deck-select-title');
  dialog.innerHTML = `<header class="deck-header">
    <h2 id="deck-select-title">Select Deck</h2>
    <button class="deck-control" type="button" data-select-close>Close</button>
  </header>
  <p class="deck-select-status" role="status" aria-live="polite"></p>
  <section class="collection-panel deck-select-panel" aria-label="Saved decks"><ul class="deck-select-list"></ul></section>
  <footer class="deck-select-footer"><button class="deck-control" type="button" id="select-create-deck" aria-haspopup="dialog">Create New Deck</button></footer>`;
  document.body.append(dialog);
  const status = dialog.querySelector('.deck-select-status');
  const list = dialog.querySelector('.deck-select-list');
  const createBtn = dialog.querySelector('#select-create-deck');
  let busy = false;

  async function openEditor(deckId) {
    try { await (await getEditor()).open(deckId); }
    catch (error) { status.textContent = `Deck editor unavailable: ${error.message}`; }
  }

  async function choose(deckId) {
    if (busy) return;
    busy = true;
    try {
      const [profile, deckCardsById] = await Promise.all([getProfile(), loadDeckCards?.()]);
      await persistProfile(selectDeck(profile, deckId, deckCardsById));
      status.textContent = `${profile.decks[deckId].name} is now your current deck.`;
      onChange();
    } catch (error) {
      status.textContent = `Deck not selected: ${error.message}`;
    } finally {
      busy = false;
      await render(false);
    }
  }

  async function render(clearStatus = true) {
    if (!dialog.open) return;
    try {
      const [profile, deckCardsById] = await Promise.all([getProfile(), loadDeckCards?.()]);
      const decks = summarizeDecks(profile, deckCardsById);
      if (clearStatus) status.textContent = 'Choose the deck you will take into matches. Only legal 50-card decks can be selected.';
      list.replaceChildren(...decks.map(deck => {
        const row = node('li', undefined, 'collection-deck deck-select-row');
        row.dataset.deckId = deck.id;
        if (deck.selected) { row.dataset.selected = 'true'; row.setAttribute('aria-current', 'true'); }
        if (!deck.legal) row.dataset.invalid = 'true';
        const info = node('div');
        info.append(node('strong', deck.name, 'collection-deck-name'),
          node('span', `${deck.total} cards · ${deck.selected ? 'Selected' : deck.legal ? 'Ready' : 'Not match-legal'}`, 'collection-deck-count'));
        const actions = node('div', undefined, 'deck-select-actions');
        const pick = node('button', deck.selected ? 'Selected' : 'Select', 'deck-control deck-select-pick');
        pick.type = 'button';
        pick.dataset.selectDeck = deck.id;
        pick.disabled = deck.selected || !deck.legal || !persistProfile;
        if (!deck.legal) pick.title = 'Only a legal 50-card deck can be selected';
        pick.setAttribute('aria-label', deck.selected ? `${deck.name} is selected` : `Select ${deck.name}`);
        pick.onclick = () => choose(deck.id);
        const edit = node('button', 'View / Edit', 'deck-control');
        edit.type = 'button';
        edit.dataset.openDeck = deck.id;
        edit.disabled = !persistProfile;
        edit.setAttribute('aria-haspopup', 'dialog');
        edit.setAttribute('aria-label', `View or edit ${deck.name}`);
        edit.onclick = () => openEditor(deck.id);
        actions.append(pick, edit);
        row.append(info, actions);
        return row;
      }));
      createBtn.disabled = !persistProfile;
    } catch (error) {
      list.replaceChildren();
      status.textContent = `Decks unavailable: ${error.message}. Close and reopen to retry.`;
    }
  }

  createBtn.addEventListener('click', () => openEditor(null));
  dialog.querySelector('[data-select-close]').addEventListener('click', () => dialog.close());

  return {
    dialog,
    async open() { if (dialog.open) return; dialog.showModal(); await render(); },
    refresh: () => render(false),
    close() { if (dialog.open) dialog.close(); },
  };
}
