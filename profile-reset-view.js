export function createProfileResetView({ dialog, opener, canOpen = () => true, getProfile, resetProfile, onReset }) {
  const first = dialog.querySelector('[data-delete-profile-first]');
  const final = dialog.querySelector('[data-delete-profile-final]');
  const description = dialog.querySelector('#delete-profile-description');
  const status = dialog.querySelector('.delete-profile-status');
  const confirm = final.querySelector('[data-delete-profile-confirm]');
  const cancels = [...dialog.querySelectorAll('[data-delete-profile-cancel]')];
  let expectedProfile;
  let busy = false;

  function cancel() {
    if (!busy) dialog.close();
  }

  opener.addEventListener('click', async () => {
    if (dialog.open || opener.disabled || !canOpen()) return;
    opener.disabled = true;
    first.hidden = false;
    final.hidden = true;
    status.hidden = true;
    description.textContent = 'Deleting this profile permanently removes your card collection progress, custom decks, Crystal Shards, unopened packs, reward history and saved settings.';
    try {
      expectedProfile = await getProfile();
    } catch (error) {
      expectedProfile = null;
      status.textContent = error.message;
      status.hidden = false;
    } finally {
      opener.disabled = false;
    }
    if (!canOpen()) {
      expectedProfile = null;
      return;
    }
    first.querySelector('[data-delete-profile-next]').disabled = !expectedProfile;
    dialog.showModal();
  });

  first.querySelector('[data-delete-profile-next]').addEventListener('click', () => {
    if (!expectedProfile) return;
    first.hidden = true;
    final.hidden = false;
    description.textContent = 'This is the final confirmation. Permanently delete this profile and start a fresh one with the Starter Deck, 200 Crystal Shards and two standard packs?';
    cancels[1].focus();
  });

  for (const button of cancels) button.addEventListener('click', cancel);
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  dialog.addEventListener('close', () => { if (!dialog.open) expectedProfile = null; });
  confirm.addEventListener('click', async () => {
    if (busy || final.hidden || !expectedProfile) return;
    busy = true;
    confirm.disabled = true;
    cancels[1].disabled = true;
    let profile;
    try {
      ({ profile } = await resetProfile(expectedProfile));
    } catch (error) {
      status.textContent = `Profile could not be deleted. ${error.message}`;
      status.hidden = false;
      return;
    } finally {
      busy = false;
      confirm.disabled = false;
      cancels[1].disabled = false;
    }
    dialog.close();
    onReset(profile);
  });
}
