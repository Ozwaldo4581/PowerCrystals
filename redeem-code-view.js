const failureMessages = {
  'invalid-code': 'Invalid Code. Check the code and try again.',
  'already-redeemed': 'Already Redeemed. This profile has already used that code.',
  unavailable: 'Saved profile is unavailable. Progress cannot be saved.',
};
const saveFailure = 'Code could not be saved. Please try again.';

export function createRedeemCodeView(dialog, { redeemCode, onRedeemed }) {
  const form = dialog.querySelector('#redeem-code-form');
  const input = dialog.querySelector('#redeem-code-input');
  const submit = dialog.querySelector('#redeem-code-submit');
  const cancel = dialog.querySelector('#redeem-code-cancel');
  const status = dialog.querySelector('#redeem-code-status');
  let busy = false;

  function showStatus(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function setBusy(pending) {
    busy = pending;
    input.readOnly = pending;
    submit.disabled = cancel.disabled = pending;
  }

  cancel.addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !dialog.open) return;

    setBusy(true);
    showStatus('Redeeming code…');
    let result;
    try {
      result = await redeemCode(input.value);
    } catch {
      showStatus(saveFailure, 'error');
      return;
    } finally {
      setBusy(false);
      if (dialog.open) input.focus();
    }

    if (result.status === 'redeemed' && result.persisted) {
      form.reset();
      const packLabel = result.packCount === 1 ? 'Standard Pack' : 'Standard Packs';
      showStatus(`Code Redeemed! You received ${result.packCount} ${packLabel}.`, 'success');
      onRedeemed();
    } else {
      showStatus(failureMessages[result.status] ?? saveFailure, 'error');
    }
  });

  return {
    open() {
      if (dialog.open || busy) return;
      form.reset();
      showStatus('');
      dialog.showModal();
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
}
