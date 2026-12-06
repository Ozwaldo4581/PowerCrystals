import { cardNode as node } from './card-detail.js';
import { selectDeck, STARTER_DECK_ID, validateDeck } from './profile.js';
import { copyDeck, deleteDeck } from './deck-management.js';
import { describeDeckIssues, describeDeckLegality } from './match-deck.js';

/** Shared model for deck-management lists and the legal-only match selector. */
export function summarizeDecks(profile, deckCardsById) {
  return Object.values(profile.decks).map(deck => {
    const result = validateDeck(deck, profile.collection, deckCardsById);
    return {
      id: deck.id, name: deck.name, total: result.total,
      selected: result.valid && deck.id === profile.selectedDeckId, legal: result.valid,
      legality: describeDeckLegality(result), problems: describeDeckIssues(result, deckCardsById),
    };
  });
}

export function createDeckSelectView({
  getProfile, persistProfile, updateProfile = persistProfile && ((profile, updater) => persistProfile(updater(profile))),
  getEditor, loadDeckCards, onChange = () => {}, onManaged = onChange,
}) {
  const dialog = node('dialog', undefined, 'collection-dialog deck-select-dialog');
  dialog.id = 'deck-select-dialog';
  dialog.setAttribute('aria-labelledby', 'deck-select-title');
  dialog.innerHTML = `<header class="deck-header">
    <h2 id="deck-select-title">Select Deck</h2>
    <button class="deck-control" type="button" data-select-close>Close</button>
  </header>
  <p class="deck-select-status" role="status" aria-live="polite"></p>
  <section class="collection-panel deck-select-panel" aria-label="Saved decks"><ul class="deck-select-list"></ul></section>
  <footer class="deck-select-footer">
    <div class="deck-delete-confirm" hidden>
      <p id="deck-delete-message"></p>
      <div class="deck-select-actions">
        <button class="deck-control" type="button" data-cancel-delete>Cancel</button>
        <button class="deck-control deck-delete-action" type="button" data-confirm-delete aria-describedby="deck-delete-message">Delete Deck</button>
      </div>
    </div>
    <button class="deck-control" type="button" data-manage-decks>Deck Management</button>
    <button class="deck-control" type="button" id="select-create-deck" aria-haspopup="dialog">Create New Deck</button>
  </footer>`;
  document.body.append(dialog);
  const title = dialog.querySelector('#deck-select-title');
  const status = dialog.querySelector('.deck-select-status');
  const list = dialog.querySelector('.deck-select-list');
  const createBtn = dialog.querySelector('#select-create-deck');
  const manageBtn = dialog.querySelector('[data-manage-decks]');
  const confirm = dialog.querySelector('.deck-delete-confirm');
  const confirmBtn = confirm.querySelector('[data-confirm-delete]');
  const cancelDeleteBtn = confirm.querySelector('[data-cancel-delete]');
  let busy = false;
  let managing = false;
  let renderRequest = 0;
  let pendingDelete = null;

  async function openEditor(deckId) {
    try { await (await getEditor()).open(deckId); }
    catch (error) { status.textContent = `Deck editor unavailable: ${error.message}`; }
  }

  async function mutate(action, profile, updater, outcome) {
    if (busy || !updateProfile) return;
    busy = true;
    try {
      await updateProfile(profile, updater);
      await outcome();
    } catch (error) {
      status.textContent = `${action}: ${error.message}`;
    } finally {
      busy = false;
      await render(false);
    }
  }

  async function choose(profile, deck, deckCardsById) {
    if (pendingDelete) return;
    return mutate('Deck not selected', profile, current => selectDeck(current, deck.id, deckCardsById), () => {
      status.textContent = `${deck.name} is your current match deck.`;
      onChange();
    });
  }

  async function copy(profile, deck) {
    if (pendingDelete) return;
    let newId;
    return mutate('Deck not copied', profile, current => {
      const result = copyDeck(current, deck.id);
      newId = result.id;
      return result.profile;
    }, async () => {
      status.textContent = 'Deck copied.';
      onManaged();
      if (dialog.open) await openEditor(newId);
    });
  }

  function clearDelete() {
    pendingDelete = null;
    confirm.hidden = true;
  }

  function confirmDelete(profile, deck) {
    if (busy || !updateProfile) return;
    pendingDelete = { profile, deck };
    confirm.querySelector('p').textContent = `Delete “${deck.name}” from your saved decks?`;
    confirm.hidden = false;
    cancelDeleteBtn.focus();
  }

  function action(label, attribute, deck, handler) {
    const button = node('button', label, 'deck-control');
    button.type = 'button';
    button.setAttribute(attribute, deck.id);
    button.disabled = busy || !updateProfile;
    button.onclick = handler;
    return button;
  }

  async function render(clearStatus = true) {
    if (!dialog.open) return;
    const request = ++renderRequest;
    try {
      const [profile, deckCardsById] = await Promise.all([getProfile(), loadDeckCards?.()]);
      if (!dialog.open || request !== renderRequest) return;
      const decks = summarizeDecks(profile, deckCardsById).filter(deck => managing || deck.legal);
      if (clearStatus || !status.textContent) {
        status.textContent = managing
          ? (decks.length ? '' : 'You have no saved decks.')
          : (decks.length ? 'Choose a legal deck for your next match.' : 'You have no legal decks. Open Deck Management to edit a saved deck.');
      }
      list.replaceChildren(...decks.map(deck => {
        const row = node('li', undefined, 'collection-deck deck-select-row');
        row.dataset.deckId = deck.id;
        if (deck.selected) { row.dataset.selected = 'true'; row.setAttribute('aria-current', 'true'); }
        if (!deck.legal) row.dataset.invalid = 'true';
        const info = node('div', undefined, 'deck-select-info');
        info.append(node('strong', deck.name, 'collection-deck-name'),
          node('span', `${deck.legality}${deck.selected ? ' · Selected' : ''}`, 'collection-deck-count'));
        if (deck.problems.length) {
          const issues = node('ul', undefined, 'deck-select-issues');
          issues.append(...deck.problems.map(problem => node('li', problem)));
          info.append(issues);
        }
        const actions = node('div', undefined, 'deck-select-actions');
        if (deck.legal) {
          const pick = action(deck.selected ? 'Selected' : 'Select', 'data-select-deck', deck, () => choose(profile, deck, deckCardsById));
          pick.classList.add('deck-select-pick');
          pick.disabled ||= deck.selected;
          pick.setAttribute('aria-label', deck.selected ? `${deck.name} is selected` : `Select ${deck.name}`);
          actions.append(pick);
        }
        const edit = action('View / Edit', 'data-open-deck', deck, () => { if (!pendingDelete) openEditor(deck.id); });
        edit.setAttribute('aria-haspopup', 'dialog');
        edit.setAttribute('aria-label', `View or edit ${deck.name}`);
        actions.append(edit);
        if (managing) {
          const duplicate = action('Copy Deck', 'data-copy-deck', deck, () => copy(profile, deck));
          duplicate.setAttribute('aria-label', `Copy ${deck.name}`);
          duplicate.setAttribute('aria-haspopup', 'dialog');
          actions.append(duplicate);
          if (deck.id !== STARTER_DECK_ID) {
            const remove = action('Delete', 'data-delete-deck', deck, () => confirmDelete(profile, deck));
            remove.setAttribute('aria-label', `Delete ${deck.name}`);
            actions.append(remove);
          }
        }
        row.append(info, actions);
        return row;
      }));
      createBtn.disabled = busy || !updateProfile;
    } catch (error) {
      if (request !== renderRequest) return;
      list.replaceChildren();
      status.textContent = `Decks unavailable: ${error.message}. Close and reopen to retry.`;
    }
  }

  async function open({ manage = false } = {}) {
    if (dialog.open && managing === manage) return;
    managing = manage;
    clearDelete();
    title.textContent = managing ? 'Deck Management' : 'Select Deck';
    manageBtn.hidden = managing;
    createBtn.disabled = true;
    status.textContent = 'Loading decks…';
    list.replaceChildren();
    if (!dialog.open) dialog.showModal();
    await render();
  }

  function close() {
    renderRequest++;
    clearDelete();
    if (dialog.open) dialog.close();
  }

  createBtn.addEventListener('click', () => { if (!busy && !pendingDelete) openEditor(null); });
  manageBtn.addEventListener('click', () => { if (!busy && !pendingDelete) open({ manage: true }); });
  cancelDeleteBtn.addEventListener('click', () => {
    const cancelId = pendingDelete?.deck.id;
    clearDelete();
    [...list.querySelectorAll('[data-delete-deck]')].find(button => button.dataset.deleteDeck === cancelId)?.focus();
  });
  confirmBtn.addEventListener('click', () => {
    if (!pendingDelete) return;
    const { profile, deck } = pendingDelete;
    clearDelete();
    mutate('Deck not deleted', profile, current => deleteDeck(current, deck.id), () => {
      status.textContent = `${deck.name} was deleted.`;
      onManaged();
    });
  });
  dialog.querySelector('[data-select-close]').addEventListener('click', close);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (pendingDelete) cancelDeleteBtn.click();
    else close();
  });
  return { dialog, open, refresh: () => render(false), close };
}
