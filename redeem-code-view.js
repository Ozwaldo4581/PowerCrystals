const failureMessages = {
  'invalid-code': 'Invalid Code. Check the code and try again.',
  'already-redeemed': 'Already Redeemed. This profile has already used that code.',
  unavailable: 'Saved profile is unavailable. Progress cannot be saved.',
};
const saveFailure = 'Code could not be saved. Please try again.';

export function createRedeemCodeView(dialog, { redeemCode, onRedeemed }) {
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

  async function submitCode() {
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
      input.value = '';
      const packLabel = result.packCount === 1 ? 'Standard Pack' : 'Standard Packs';
      showStatus(`Code Redeemed! You received ${result.packCount} ${packLabel}.`, 'success');
      onRedeemed();
    } else {
      showStatus(failureMessages[result.status] ?? saveFailure, 'error');
    }
  }

  cancel.addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  submit.addEventListener('click', submitCode);
  // The game can run in a sandboxed iframe that disables native form submission.
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat) return;
    event.preventDefault();
    submitCode();
  });

  return {
    open() {
      if (dialog.open || busy) return;
      input.value = '';
      showStatus('');
      dialog.showModal();
      input.focus();
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
}
