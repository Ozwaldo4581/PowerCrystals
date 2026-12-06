import { cardNode as node } from './card-detail.js';
import './pack-view.css';

/** Presents a persisted victory receipt and resolves when the player continues. */
export function createRewardView() {
  const dialog = node('dialog', undefined, 'collection-dialog reward-dialog');
  dialog.id = 'reward-dialog';
  dialog.dataset.sfx = 'none';
  dialog.setAttribute('aria-labelledby', 'reward-title');
  dialog.innerHTML = `<header class="deck-header"><h2 id="reward-title">Victory Rewards</h2></header>
    <p class="reward-status" role="status" aria-live="polite">Saving your victory rewards…</p>
    <ul class="reward-receipt" aria-label="Victory rewards earned" hidden>
      <li class="reward-pack">1 unopened standard pack</li>
      <li class="reward-shards"></li>
    </ul>
    <footer class="reward-footer">
      <button class="deck-control reward-retry" type="button" hidden>Retry</button>
      <button class="deck-control pack-primary reward-continue" type="button">Continue</button>
    </footer>`;
  document.body.append(dialog);
  const status = dialog.querySelector('.reward-status');
  const receipt = dialog.querySelector('.reward-receipt');
  const shards = dialog.querySelector('.reward-shards');
  const retryButton = dialog.querySelector('.reward-retry');
  const continueButton = dialog.querySelector('.reward-continue');
  let finish = null;
  let generation = 0;

  function close() {
    generation++;
    if (dialog.open) dialog.close();
    const done = finish;
    finish = null;
    done?.();
  }

  continueButton.onclick = close;
  dialog.addEventListener('cancel', event => event.preventDefault());

  function present(claim, { retry } = {}) {
    close();
    const current = generation;
    dialog.showModal();
    function settle(pending) {
      receipt.hidden = true;
      retryButton.hidden = true;
      continueButton.disabled = true;
      status.textContent = 'Saving your victory rewards…';
      Promise.resolve(pending).then(result => {
        if (current !== generation) return;
        if (result?.packId && Number.isSafeInteger(result.crystalShards) && result.crystalShards > 0) {
          shards.textContent = `${result.crystalShards} Crystal Shards (CS)`;
          receipt.hidden = false;
          status.textContent = result.already
            ? 'Your victory rewards were already saved. Visit Open Packs from the main menu.'
            : 'Your victory rewards are saved. Visit Open Packs from the main menu.';
        } else if (result?.already) {
          status.textContent = 'This victory already has a saved reward record.';
        } else {
          throw new Error('The reward receipt is unavailable.');
        }
        continueButton.disabled = false;
        continueButton.focus();
      }).catch(error => {
        if (current !== generation) return;
        status.textContent = `The victory rewards could not be saved. ${error.message}`;
        retryButton.hidden = !retry;
        continueButton.disabled = false;
        (retry ? retryButton : continueButton).focus();
      });
    }
    retryButton.onclick = () => {
      if (!retry || retryButton.hidden || current !== generation) return;
      settle(Promise.resolve().then(retry));
    };
    settle(claim);
    return new Promise(resolve => { finish = resolve; });
  }

  return {
    dialog,
    isOpen: () => dialog.open,
    present,
    reset() { finish = null; close(); },
  };
}
