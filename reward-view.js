import { cardNode as node } from './card-detail.js';
import './pack-view.css';

/** Presents the local outcome and accepts credit status independently of saving. */
export function createRewardView() {
  const dialog = node('dialog', undefined, 'collection-dialog reward-dialog');
  dialog.id = 'reward-dialog';
  dialog.dataset.sfx = 'none';
  dialog.setAttribute('aria-labelledby', 'reward-title');
  dialog.innerHTML = `<header class="deck-header"><h2 id="reward-title"></h2></header>
    <p class="reward-power">Final Total Power <strong class="reward-total-power"></strong></p>
    <p class="reward-status" role="status" aria-live="polite"></p>
    <ul class="reward-receipt" aria-label="Rewards earned" hidden>
      <li class="reward-shards"></li>
      <li class="reward-pack" hidden>1 unopened standard booster pack</li>
    </ul>
    <p class="reward-warning" hidden>Continue without saving? You may lose this reward.</p>
    <footer class="reward-footer">
      <button class="deck-control reward-retry" type="button" hidden>Retry</button>
      <button class="deck-control reward-stay" type="button" hidden>Stay</button>
      <button class="deck-control pack-primary reward-continue" type="button">Continue</button>
    </footer>`;
  document.body.append(dialog);
  const title = dialog.querySelector('#reward-title');
  const power = dialog.querySelector('.reward-total-power');
  const status = dialog.querySelector('.reward-status');
  const receipt = dialog.querySelector('.reward-receipt');
  const shards = dialog.querySelector('.reward-shards');
  const pack = dialog.querySelector('.reward-pack');
  const warning = dialog.querySelector('.reward-warning');
  const retryButton = dialog.querySelector('.reward-retry');
  const stayButton = dialog.querySelector('.reward-stay');
  const continueButton = dialog.querySelector('.reward-continue');
  const number = new Intl.NumberFormat('en-US');
  let finish, retry, failed, viewStatus;

  function resetWarning() {
    warning.hidden = stayButton.hidden = true;
    continueButton.textContent = 'Continue';
  }

  function update(next) {
    if (!dialog.open || (next.status === viewStatus?.status && next.message === viewStatus.message &&
        next.receipt === viewStatus.receipt)) return;
    viewStatus = next;
    const { status: state, message, receipt: saved } = next;
    const credited = state === 'credited' || state === 'already-credited';
    const saving = state === 'saving';
    failed = state === 'failed';
    receipt.hidden = !credited || !saved;
    pack.hidden = !credited || saved?.packCount !== 1;
    shards.textContent = credited && saved ? `${number.format(saved.cr)} CR` : '';
    status.textContent = {
      saving: 'Saving rewards…',
      credited: 'Rewards saved.',
      'already-credited': 'Rewards already credited.',
      practice: 'Read-only practice. Persistent rewards are unavailable.',
      unavailable: message ?? 'Rewards are unavailable for this match.',
      failed: message ? `Rewards could not be saved. ${message}` : 'Rewards could not be saved.',
    }[state];
    resetWarning();
    retryButton.hidden = !failed || !retry;
    continueButton.disabled = saving;
    if (!saving) (retryButton.hidden ? continueButton : retryButton).focus();
  }

  function reset() {
    finish = retry = viewStatus = null;
    if (dialog.open) dialog.close();
  }

  continueButton.onclick = () => {
    if (failed && warning.hidden) {
      warning.hidden = stayButton.hidden = false;
      continueButton.textContent = 'Continue without saving';
      stayButton.focus();
      return;
    }
    const resolve = finish;
    reset();
    resolve?.();
  };
  stayButton.onclick = () => {
    resetWarning();
    (retryButton.hidden ? continueButton : retryButton).focus();
  };
  retryButton.onclick = () => retry?.();
  dialog.addEventListener('cancel', event => event.preventDefault());

  return {
    dialog,
    isOpen: () => dialog.open,
    present({ outcome, finalTotalPower }, initial, { onRetry } = {}) {
      reset();
      title.textContent = outcome[0].toUpperCase() + outcome.slice(1);
      power.textContent = number.format(finalTotalPower);
      retry = onRetry;
      dialog.showModal();
      update(initial);
      return new Promise(resolve => { finish = resolve; });
    },
    update,
    reset,
  };
}
