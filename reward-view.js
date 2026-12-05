import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { createCardViewer } from './card-viewer.js';

/**
 * Victory Rewards modal. present(claim) shows a loading state, renders the nine
 * cards returned by the claim promise (duplicates as separate cards) and resolves
 * when the player selects Continue.
 */
export function createRewardView(cardsById, { sfx = () => {}, schedule = setTimeout, cancel = clearTimeout } = {}) {
  // Reward audio: `reward_open` when the pack presentation begins (after an optional lead-in,
  // so it follows the victory phrase), then ONE combined `reward_reveal` when the nine cards
  // appear together — never earlier than the open cue's release. Already-claimed packs
  // (revisits) stay silent. Timers are cancelled on close/reset.
  const REVEAL_AFTER_OPEN_MS = 650;
  let soundTimers = [];
  const later = (fn, ms) => soundTimers.push(schedule(fn, Math.max(0, ms)));
  const clearSounds = () => { for (const t of soundTimers) cancel(t); soundTimers = []; };
  const dialog = node('dialog', undefined, 'collection-dialog reward-dialog');
  dialog.id = 'reward-dialog';
  dialog.dataset.sfx = 'none'; // reward_open replaces the generic modal chime
  dialog.setAttribute('aria-labelledby', 'reward-title');
  dialog.innerHTML = `<header class="deck-header">
    <h2 id="reward-title">Victory Rewards</h2>
  </header>
  <p class="reward-status" role="status" aria-live="polite">Opening your reward pack…</p>
  <section class="collection-panel reward-panel" aria-label="Rewarded cards"><ul class="reward-grid"></ul></section>
  <footer class="reward-footer"><button class="deck-control reward-continue" type="button">Continue</button></footer>`;
  document.body.append(dialog);
  const status = dialog.querySelector('.reward-status');
  const grid = dialog.querySelector('.reward-grid');
  const continueBtn = dialog.querySelector('.reward-continue');
  const viewer = createCardViewer(cardsById, { openModal: d => d.showModal(), closeModal: d => d.close() });
  let finish = null, token = 0;

  function render(cards, already) {
    const copies = cards.map((cardId, i) => ({ cardId, instanceId: `reward-${i}` }));
    grid.replaceChildren(...copies.map(copy => {
      const card = cardsById[copy.cardId];
      const item = node('li', undefined, 'reward-entry');
      if (!card) { item.append(node('p', copy.cardId)); return item; }
      const face = renderCardFace(node('button'), card);
      face.type = 'button';
      face.dataset.cardId = card.id;
      face.setAttribute('aria-haspopup', 'dialog');
      face.setAttribute('aria-label', `Inspect ${card.name}, ${KIND_LABEL[card.kind]}`);
      face.onclick = () => viewer.open({ title: 'Victory Rewards', scope: 'this reward pack', name: 'Rewards', hand: copies }, copy.instanceId);
      item.append(face);
      return item;
    }));
    status.textContent = already
      ? 'These cards were already added to your collection for this match.'
      : `${cards.length} cards added to your Card Collection. They are not added to any saved deck.`;
  }

  function close() {
    clearSounds();
    viewer.reset();
    if (dialog.open) dialog.close();
    const done = finish;
    finish = null;
    token++;
    done?.();
  }
  continueBtn.addEventListener('click', close);
  dialog.addEventListener('cancel', event => event.preventDefault()); // Continue is the only exit

  return {
    dialog,
    isOpen: () => dialog.open,
    /** claim: Promise<{ cards, already }>. Resolves once the player continues. */
    present(claim, { soundDelayMs = 0 } = {}) {
      close();
      const mine = ++token;
      grid.replaceChildren();
      status.textContent = 'Opening your reward pack…';
      dialog.showModal();
      continueBtn.focus();
      const shown = new Promise(resolve => { finish = resolve; });
      const opened = performance.now() + soundDelayMs;
      let openQueued = false;
      Promise.resolve(claim).then(({ cards, already }) => {
        if (mine !== token) return;
        render(cards, already);
        if (already || !cards.length) return;
        if (!openQueued) { openQueued = true; later(() => sfx('reward_open'), soundDelayMs); }
        later(() => sfx('reward_reveal'), opened + REVEAL_AFTER_OPEN_MS - performance.now());
      },
        error => { if (mine === token) status.textContent = `Rewards could not be saved: ${error.message}`; });
      return shown;
    },
    /** Dismiss without continuing (e.g. a new match started). */
    reset() { finish = null; close(); },
  };
}
