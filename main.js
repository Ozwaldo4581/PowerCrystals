import { HAND_LIMIT, canDiscard, checkSummon, previewSetupJump } from './rules.js';
import { turnAllowanceReason } from './turn-allowances.js';
import { createSession } from './session.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { currentCardDefinitions, matchCardDefinition } from './playtest-cards.js';
import { createHandsView } from './hands-view.js';
import { createCardViewer } from './card-viewer.js';
import { DEFAULT_VICTORY_TARGET, PLAYTEST_RULES_VERSION, usesPhase40, usesPlaytestRules, victoryTarget } from './config.js';
import { createTerritoryView } from './territory-view.js';
import { onlyTurnCommand, playerTurnActions } from './turn-action-options.js';
import { createTurnCountdown } from './turn-countdown.js';
import { createLiquidationView } from './liquidation-view.js';
import { createCombatView } from './combat-view.js';
import { createDiceRollView } from './dice-roll-view.js';
import { createDiceSelectionView } from './dice-selection-view.js';
import { createSetupView } from './setup-view.js';
import { createMovementDirectionView } from './movement-direction-view.js';
import { createSummonView, pulseTerritory } from './summon-view.js';
import { createTerritoryUpgradeView } from './territory-upgrade-view.js';
import { createSummonCostView } from './deployment-cost-view.js';
import { cardPriceExplanation } from './card-price-view.js';
import { createSpellView } from './spell-view.js';
import { createExchangeView } from './exchange-view.js';
import { statusDefinition } from './shared-status.js';
import { renderBoard, renderParticipantPanels, renderParticipantDetails, renderStaticStatus, renderMenuTurn, renderInspector, renderTurn, renderLog, renderMatchResult } from './ui.js';

import { setAudioSettings } from './profile.js';
import { calculateMatchReward, MATCH_REWARD_RULES_VERSION } from './match-rewards.js';
import { createProfileStore, getUnopenedPacks } from './profile-store.js';
import { createRewardView } from './reward-view.js';
import { createPackViews } from './pack-view.js';
import { createRedeemCodeView } from './redeem-code-view.js';
import { createCollectionView } from './collection-view.js';
import { createDeckEditor } from './deck-editor.js';
import { createDeckSelectView } from './deck-select-view.js';
import { resolveSelectedDeck, resolveSetupDeck, RIVAL_DECK_KEY } from './match-deck.js';
import { chooseSetupToken } from './rival-setup.js';
import { createAudioManager, unlockOnFirstGesture } from './audio.js';
import { createGameplayAudio } from './gameplay-audio.js';
import { createAudioSettingsView } from './audio-settings-view.js';
import { createProfileResetView } from './profile-reset-view.js';
import { installUiSounds } from './ui-sounds.js';
import { createMultiplayerClient } from './multiplayer-client.js';
import { createMultiplayerLobby } from './multiplayer-lobby.js';
import { createMultiplayerSetup } from './multiplayer-setup.js';
import { createMultiplayerSession } from './multiplayer-session.js';

// Keep native context menus for form controls while suppressing browser gestures on the game surface.
const nativeContextMenu = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [data-allow-browser-context-menu]';
document.addEventListener('contextmenu', event => {
  if (event.target instanceof Element && event.target.closest(nativeContextMenu)) return;
  event.preventDefault();
}, { capture: true });
document.addEventListener('dragstart', event => event.preventDefault(), { capture: true });

let profileStore;
let matchLaunch;
let dialogGeneration = 0;
const profileReady = loadPlayableCatalog()
  .then(async catalog => {
    const { decksById, deckCardsById } = catalog;
    profileStore = createProfileStore({ decksById, deckCardsById });
    const result = await profileStore.initialize();
    if (!result.persisted) console.warn(`Player profile not saved (${result.status}).`, result.error ?? '');
    return catalog;
  })
  .catch(error => console.warn('Player profile could not be initialized.', error));

async function readProfileState() {
  await profileReady;
  return profileStore ? profileStore.readLatest() : { profile: null, persisted: false };
}

const profileAccess = {
  async getProfile() {
    const { profile } = await readProfileState();
    if (!profile) throw new Error('No player profile is available.');
    return profile;
  },
  async updateProfile(expectedProfile, update) {
    await profileReady;
    return profileStore.update(expectedProfile, update);
  },
};
// One deck editor shared by Card Collection and Select Deck.
let sharedEditor = null;
async function getEditor() {
  if (matchLaunch) throw new Error('Open Deck Management after leaving setup.');
  if (sharedEditor) return sharedEditor;
  const request = dialogGeneration;
  const cards = await loadDeckCards();
  if (request !== dialogGeneration) throw new Error('Open Deck Management again.');
  sharedEditor ??= createDeckEditor(cards, { ...profileAccess,
    onSaved: () => { audio.playSfx('deck_save'); profileChanged(); } });
  return sharedEditor;
}
const loadDeckCards = async () => currentCardDefinitions((await loadPlayableCatalog()).deckCardsById);
const collectionView = createCollectionView(document.getElementById('collection-dialog'), {
  ...profileAccess, getEditor, loadCards: loadDeckCards,
  destructionQuote: (...args) => profileStore.destructionQuote(...args),
  destroyCards: (...args) => profileStore.destroyCards(...args),
  onChange: profileChanged,
});
const deckSelectView = createDeckSelectView({ ...profileAccess, getEditor, loadDeckCards,
  onChange: () => { audio.playSfx('deck_select'); profileChanged(); }, onManaged: profileChanged });
const redeemCodeView = createRedeemCodeView(document.getElementById('redeem-code-dialog'), {
  async redeemCode(code) {
    await profileReady;
    return profileStore ? profileStore.redeemCode(code) : { status: 'unavailable' };
  },
  onRedeemed: profileChanged,
});
let packViews;
async function getPackViews() {
  const catalog = await profileReady;
  if (!catalog) throw new Error('The card catalogue is unavailable.');
  packViews ??= createPackViews(currentCardDefinitions(catalog.cardsById), {
    getProfile: profileAccess.getProfile,
    purchasePack: (...args) => profileStore.purchase(...args),
    openPack: (...args) => profileStore.openPack(...args),
    onChange: profileChanged,
    sfx: id => audio.playSfx(id),
  });
  return packViews;
}
const currentDeckName = document.getElementById('current-deck-name');
const shardCount = document.querySelector('[data-crystal-shards]');
const unopenedPackCount = document.querySelector('[data-unopened-packs]');
const profileStorageStatus = document.getElementById('profile-storage-status');
async function renderProfileSummary() {
  const catalog = await profileReady;
  const { profile, persisted } = await readProfileState();
  const selected = profile && catalog && resolveSelectedDeck(profile, catalog.deckCardsById);
  currentDeckName.textContent = selected?.ok ? selected.deck.name : profile ? 'Choose a legal deck' : 'Unavailable';
  shardCount.textContent = persisted ? profile.crystalShards : '—';
  unopenedPackCount.textContent = persisted ? getUnopenedPacks(profile).length : '—';
  profileStorageStatus.textContent = 'Saved profile is unavailable. Progress cannot be saved.';
  profileStorageStatus.hidden = Boolean(persisted);
  // Clear a "can't start" explanation once the selected deck is playable again.
  if (selected?.ok && !deckProblemActions.hidden) {
    hideDeckProblem();
    startMessage.hidden = true;
  }
}
function profileChanged() {
  renderProfileSummary();
  collectionView.refresh();
  deckSelectView.refresh();
  sharedEditor?.refresh();
  packViews?.refresh();
}
renderProfileSummary();
document.getElementById('select-deck-btn').addEventListener('click', () => { if (!matchLaunch) deckSelectView.open(); });
document.getElementById('manage-decks-btn').addEventListener('click', () => { if (!matchLaunch) deckSelectView.open({ manage: true }); });
document.getElementById('redeem-code-btn').addEventListener('click', () => { if (!matchLaunch) redeemCodeView.open(); });
for (const [id, method] of [['pack-store-btn', 'openStore'], ['open-packs-btn', 'openPacks']]) {
  document.getElementById(id).addEventListener('click', async () => {
    if (matchLaunch) return;
    const request = dialogGeneration;
    try {
      const views = await getPackViews();
      if (request === dialogGeneration) await views[method]();
    } catch (error) {
      if (request !== dialogGeneration) return;
      startMessage.textContent = error.message;
      startMessage.hidden = false;
    }
  });
}
for (const button of document.querySelectorAll('[data-card-collection]')) {
  button.addEventListener('click', () => { if (!matchLaunch) collectionView.open(); });
}
function closeProfileDialogs() {
  sharedEditor?.close();
  deckSelectView.close();
  collectionView.close();
  packViews?.close();
  redeemCodeView.close();
}

const titleScreen = document.getElementById('title-screen');
const gameScreen = document.getElementById('game-screen');
const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const inspectorEl = document.getElementById('inspector');
const inspectorScroll = document.getElementById('inspector-scroll');
const turnEl = document.getElementById('turn-info');
const turnControls = document.getElementById('turn-controls');
const logEl = document.getElementById('log');
const rollBtn = document.getElementById('roll-btn');
const endBtn = document.getElementById('end-btn');
const castBtn = document.getElementById('spells-btn');
const passBtn = document.getElementById('pass-spells-btn');
const quickBtn = document.getElementById('quick-command-btn');
const declineQuickBtn = document.getElementById('decline-quick-btn');
const turnDiscardBtn = document.getElementById('turn-discard');
const turnSummonBtn = document.getElementById('turn-summon');
const turnEquipBtn = document.getElementById('turn-equip');
const turnInvadeBtn = document.getElementById('turn-invade');
const turnTollBtn = document.getElementById('turn-toll');
const territoryBtn = document.getElementById('turn-commands');
const territoryPicker = document.getElementById('turn-action-picker');
const territoryPickerSite = document.getElementById('turn-action-site');
const territoryPickerProceed = document.getElementById('turn-action-proceed');
const playBtn = document.getElementById('play-btn');
const multiplayerBtn = document.getElementById('multiplayer-btn');
const multiplayerStatus = document.getElementById('multiplayer-match-status');
const multiplayerReconnect = document.getElementById('multiplayer-match-reconnect');
const startMessage = document.getElementById('start-message');
const handsEl = document.getElementById('public-hands');
const handsView = createHandsView(handsEl, inspectorEl, document.getElementById('inspector-cost'));
const discardPanel = document.getElementById('discard-panel');
const discardBtn = document.getElementById('confirm-discard');
const discardNote = document.getElementById('discard-note');
const summonPanel = document.getElementById('summon-panel');
const summonBtn = document.getElementById('summon-btn');
const inspectorInvadeBtn = document.getElementById('inspector-invade');
const inspectorCastBtn = document.getElementById('inspector-cast-spell');
const inspectorEquipBtn = document.getElementById('inspector-equip');
const summonNote = document.getElementById('summon-note');
const summonCostView = createSummonCostView(document.getElementById('summon-cost-dialog'));

function confirmHandAction(state, instanceId, confirm) {
  // Keep the session's existing confirmation guard without changing match state on inspection.
  if (state.selectedInstanceId !== instanceId) session.inspectCard(instanceId);
  return confirm();
}

function showAction(button, available, run, visible = available) {
  button.hidden = !visible;
  button.disabled = !available;
  button.onclick = available ? run : null;
}
let session;
let offlineSession;
let onlineSession;
let multiplayer;
let multiplayerLobby;
let multiplayerSetup;
let renderMatchView;
let renderOnlineMatch;
let stopOnlinePresentation;
let closeMatchViews;
let startDiceBagPresentation;
let syncTurnCountdown;
let updateOnlineReward;
let multiplayerScreen = false;
let setupView;
let territoryUpgradeView;
let concessionToken = null;
const concedeDialog = document.getElementById('concede-dialog');
const resultDialog = document.getElementById('match-result-dialog');
const resultPacksStatus = document.getElementById('result-packs-status');
const matchMenu = document.getElementById('match-menu');
const matchRewardRecovery = document.getElementById('match-reward-recovery');
const matchRewardStatus = document.getElementById('match-reward-status');
const matchRewardRetry = document.getElementById('match-reward-retry');
const participantDialog = document.getElementById('participant-dialog');
const menuStatus = document.getElementById('menu-status');
const menuTurn = document.getElementById('menu-turn');
renderStaticStatus(menuStatus);

// Read-only match dialogs share the same session pause. Native modals make
// the board and any underlying decision dialog inert without a gameplay render.
let currentState;
let pausedModal;
const online = () => multiplayerScreen;
const localActor = () => online() && multiplayer?.seat === 2 ? 'rival' : 'player';
const onlineModalOpen = () => online() && (pausedModal?.open || concedeDialog.open);
function openPausedModal(dialog) {
  if (gameScreen.inert || dialog.open || !session?.pauseForMenu()) return false;
  try {
    dialog.showModal();
    pausedModal = dialog;
    syncTurnCountdown?.();
  }
  catch (error) { session.resumeFromMenu(); throw error; }
  return true;
}
function closePausedModal(dialog) {
  if (!dialog.open) return;
  dialog.close();
  if (pausedModal === dialog) pausedModal = null;
  session.resumeFromMenu();
  syncTurnCountdown?.();
}
for (const opener of document.querySelectorAll('[data-match-menu]')) {
  opener.addEventListener('click', () => {
    if (!openPausedModal(matchMenu)) return;
    renderStaticStatus(menuStatus, currentState?.rulesVersion, victoryTarget(currentState));
    renderLog(logEl, currentState);
    matchMenu.querySelector('.match-menu-panel').scrollTop = 0;
    logEl.scrollTop = logEl.scrollHeight;
  });
}
document.getElementById('match-menu-close').onclick = () => closePausedModal(matchMenu);
matchMenu.addEventListener('cancel', event => event.preventDefault());
document.getElementById('participant-close').onclick = () => closePausedModal(participantDialog);
participantDialog.addEventListener('cancel', event => {
  event.preventDefault();
  closePausedModal(participantDialog);
});

function requestConcession() {
  const token = session?.requestConcession();
  if (!token) return;
  concessionToken = token;
  concedeDialog.showModal();
  syncTurnCountdown?.();
}
document.addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('[data-concede]')) requestConcession();
});
function resolveConcession(confirm) {
  const token = concessionToken;
  if (!token) return;
  concessionToken = null;
  concedeDialog.close();
  if (confirm) session.confirmConcession(token);
  else {
    session.cancelConcession(token);
    if (online()) renderOnlineMatch(onlineSession.state);
    else syncTurnCountdown?.();
  }
}
document.getElementById('concede-cancel').onclick = () => resolveConcession(false);
document.getElementById('concede-confirm').onclick = () => resolveConcession(true);
concedeDialog.addEventListener('cancel', event => { event.preventDefault(); resolveConcession(false); });
resultDialog.addEventListener('cancel', event => event.preventDefault());
document.getElementById('result-open-packs').onclick = async () => {
  if (!resultDialog.open || matchLaunch) return;
  const request = dialogGeneration;
  const matchId = currentState?.matchResult?.matchId;
  const isCurrentResult = () => request === dialogGeneration && resultDialog.open &&
    matchId === currentState?.matchResult?.matchId;
  resultPacksStatus.hidden = true;
  try {
    const views = await getPackViews();
    if (isCurrentResult()) await views.openPacks({ fromResults: true });
  } catch (error) {
    if (!isCurrentResult()) return;
    resultPacksStatus.textContent = error.message;
    resultPacksStatus.hidden = false;
  }
};
const rematchBtn = document.getElementById('result-restart');
matchRewardRetry.onclick = () => multiplayer?.retryRewards();
rematchBtn.onclick = () => {
  if (!resultDialog.open) return;
  if (online()) multiplayerLobby.open();
  else launchMatch(rematchBtn);
};
document.getElementById('result-title-btn').onclick = () => {
  if (resultDialog.open) returnToTitle();
};

// ---- Audio (presentation only; never awaited by gameplay) ----
const audio = createAudioManager();
audio.preload();
unlockOnFirstGesture(audio);
audio.playMusic('bgm.title');
const uiSounds = installUiSounds(audio);
let audioSaveChain = Promise.resolve();
let audioSettingsProfileId;
// Serialized so rapid changes never interleave read-modify-write cycles. Shared by
// Audio Settings and the Match Menu Sound modal (one audio manager, one profile field).
const persistAudioSettings = (settings, profileId, fields) => (audioSaveChain = audioSaveChain.catch(() => {}).then(async () => {
  if (!fields.length) return;
  const latest = await profileAccess.getProfile();
  if (latest.profileId !== profileId) throw new Error('The profile changed. Reopen Audio Settings to try again.');
  const changes = Object.fromEntries(fields.map(field => [field, settings[field]]));
  await profileAccess.updateProfile(latest, profile => setAudioSettings(profile, { ...profile.audioSettings, ...changes }));
}));
const audioSettingsView = createAudioSettingsView({
  dialog: document.getElementById('audio-dialog'),
  manager: audio,
  persist: persistAudioSettings,
  getSaveContext: () => audioSettingsProfileId,
});
for (const opener of document.querySelectorAll('[data-audio-settings]')) {
  opener.addEventListener('click', async () => {
    if (matchLaunch) return;
    const request = dialogGeneration;
    const { profile } = await readProfileState();
    if (request !== dialogGeneration) return;
    audioSettingsProfileId = profile?.profileId;
    audioSettingsView.open();
  });
}

for (const opener of document.querySelectorAll('[data-reference-dialog]')) {
  opener.addEventListener('click', () => {
    if (matchLaunch) return;
    const { referenceDialog } = opener.dataset;
    if (referenceDialog === 'rules-dialog') {
      const target = opener.closest('#match-menu') ? victoryTarget(currentState) : DEFAULT_VICTORY_TARGET;
      document.getElementById('rules-victory-target').textContent = `${target.toLocaleString('en-US')} C of Total Power`;
    }
    document.getElementById(referenceDialog).showModal();
  });
}
const fastRivalInput = document.getElementById('fast-rival');
const titleFastRival = document.getElementById('title-fast-rival');
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
fastRivalInput.addEventListener('change', () => { titleFastRival.checked = fastRivalInput.checked; });
titleFastRival.addEventListener('change', () => { fastRivalInput.checked = titleFastRival.checked; });

let settingsProfileId;
function applyProfileSettings(profile) {
  audio.applySettings(profile?.audioSettings);
  if (settingsProfileId && settingsProfileId !== profile?.profileId) {
    titleFastRival.checked = fastRivalInput.checked = false;
    closeProfileDialogs();
    if (audioSettingsView.dialog.open) audioSettingsView.dialog.close();
  }
  settingsProfileId = profile?.profileId;
  if (audioSettingsView.dialog.open) audioSettingsView.render();
}
async function refreshExternalProfile() {
  const { profile } = await readProfileState();
  if (!audioSettingsView.dialog.open || profile?.profileId !== settingsProfileId) applyProfileSettings(profile);
  profileChanged();
}
// Restore saved volume before attempting browser autoplay.
profileReady.then(async () => {
  profileStore?.subscribe(refreshExternalProfile);
  await refreshExternalProfile();
}).finally(() => audio.tryAutoplay());
window.addEventListener('focus', refreshExternalProfile);

createProfileResetView({
  dialog: document.getElementById('delete-profile-dialog'),
  opener: document.getElementById('delete-profile-btn'),
  canOpen: () => !matchLaunch && document.getElementById('settings-dialog').open,
  getProfile: profileAccess.getProfile,
  resetProfile: profile => profileStore.reset(profile),
  onReset(profile) {
    applyProfileSettings(profile);
    document.getElementById('settings-dialog').close();
    startMessage.hidden = true;
    hideDeckProblem();
    profileChanged();
    playBtn.focus();
  },
});

document.getElementById('turn-action-cancel').onclick = () => territoryPicker.close();

// ---- Selected deck and pre-match setup ----
let matchProfileId;
const deckProblemActions = document.getElementById('deck-problem-actions');
const deckProblemEdit = document.getElementById('deck-problem-edit');
function hideDeckProblem() { deckProblemActions.hidden = true; }
function showDeckProblem(result) {
  const name = result.deck ? `“${result.deck.name}”` : 'Your selected deck';
  startMessage.textContent = result.deck
    ? `${name} can't be used for a match. ${result.problems.join(' ')} Select another deck or edit this one.`
    : result.problems.join(' ');
  startMessage.hidden = false;
  deckProblemEdit.hidden = !result.deck;
  deckProblemEdit.dataset.deckId = result.deck?.id ?? '';
  deckProblemActions.hidden = false;
  uiSounds.invalid();
}
function setSetupActive(active) {
  gameScreen.inert = active;
  gameScreen.toggleAttribute('data-setup-active', active);
  if (!active) startDiceBagPresentation?.();
  syncTurnCountdown?.();
}

function releaseLaunch() {
  if (!matchLaunch) return;
  matchLaunch.button.disabled = false;
  if (matchLaunch.button === playBtn) playBtn.textContent = 'Play Match';
  titleScreen.inert = false;
  matchLaunch = null;
}

function returnToTitle() {
  const setupId = matchLaunch?.setupId;
  dialogGeneration++;
  releaseLaunch();
  setupView?.cancel();
  territoryUpgradeView?.reset();
  if (territoryPicker.open) territoryPicker.close();
  summonCostView.reset();
  closeMatchViews?.();
  if (online()) {
    multiplayerScreen = false;
    multiplayerSetup?.reset();
    stopOnlinePresentation?.();
    onlineSession?.stop();
    multiplayer.disconnect();
    session = offlineSession;
    gameScreen.removeAttribute('data-pvp');
    multiplayerStatus.hidden = true;
    multiplayerReconnect.hidden = true;
    matchRewardRecovery.hidden = true;
    rematchBtn.disabled = false;
    fastRivalInput.closest('label').hidden = false;
  } else if (!setupId || !session.cancelSetup(setupId).ok) session?.stop();
  matchProfileId = null;
  concessionToken = null;
  closeProfileDialogs();
  if (resultDialog.open) resultDialog.close();
  gameScreen.hidden = true;
  setSetupActive(false);
  titleScreen.hidden = false;
  audio.playMusic('bgm.title');
  playBtn.focus();
}

function requireSetup(result) {
  if (!result.ok) throw new Error(result.reason ?? 'Match setup could not continue.');
  return result;
}

async function presentSetup(launch, catalog) {
  const { setup: initial } = requireSetup(session.startSetup({ victoryTarget: launch.victoryTarget }));
  const setupId = launch.setupId = initial.id;
  let { setup } = requireSetup(session.flipSetupCoin(setupId));
  const coinPresented = await setupView.showCoinFlip({ firstParticipant: setup.firstParticipant, reducedMotion: reducedMotion() });
  if (!coinPresented || matchLaunch !== launch) return;

  while (setup.actor) {
    const { actor, counts, legalTokens, protectedElement } = setup;
    let selectedTarget;
    const tokenId = actor === 'player'
      ? await setupView.chooseToken({ options: legalTokens, placement: setup.placementOrder.indexOf(actor) + 1,
        protectedElement, counts, victoryTarget: launch.victoryTarget, onVictoryTarget: target => { selectedTarget = target; } })
      : chooseSetupToken(setup, catalog.decksById[RIVAL_DECK_KEY].recipe, catalog.cardsById);
    if (matchLaunch !== launch || !tokenId) return;
    const token = legalTokens.find(option => option.id === tokenId);
    const committed = requireSetup(session.commitSetupToken(setupId, actor, tokenId, { victoryTarget: selectedTarget }));
    setup = committed.setup;
    const { conversion, bonus } = committed.outcome;
    const outcomePresented = await setupView.showTokenOutcome({ actor, token, conversion, bonus, counts: setup.counts,
      fastRival: fastRivalInput.checked, reducedMotion: reducedMotion() });
    if (!outcomePresented || matchLaunch !== launch) return;
  }

  const sharePrices = Object.fromEntries(Object.entries(setup.shareMarket).map(([element, quote]) => [element, quote.price]));
  const finalPresented = await setupView.showFinal({ counts: setup.counts, wallets: setup.startingWallets, sharePrices,
    reducedMotion: reducedMotion() });
  if (!finalPresented || matchLaunch !== launch) return;

  const profileState = await readProfileState();
  if (matchLaunch !== launch) return;
  const latest = resolveSetupDeck(profileState, launch, catalog.deckCardsById);
  if (latest.reason) throw new Error(latest.reason);
  if (!latest.ok) {
    returnToTitle();
    showDeckProblem(latest);
    return;
  }
  matchProfileId = latest.rewardProfileId;
  requireSetup(session.finalizeSetup(setupId, { playerDeck: latest.deck }));
  setupView.cancel();
  releaseLaunch();
  setSetupActive(false);
  turnEl.focus({ preventScroll: true });
}

async function launchMatch(button) {
  if (matchLaunch || button.disabled) return;
  const launch = { button, victoryTarget: button === rematchBtn ? victoryTarget(currentState) : DEFAULT_VICTORY_TARGET };
  matchLaunch = launch;
  territoryUpgradeView?.reset();
  dialogGeneration++;
  titleScreen.inert = true;
  button.disabled = true;
  if (button === playBtn) playBtn.textContent = 'Loading decks…';
  startMessage.hidden = true;
  hideDeckProblem();
  closeProfileDialogs();
  for (const id of ['rules-dialog', 'settings-dialog', 'audio-dialog', 'delete-profile-dialog']) {
    const dialog = document.getElementById(id);
    if (dialog.open) dialog.close();
  }
  try {
    const catalog = await loadPlayableCatalog();
    const { profile, persisted } = await readProfileState();
    if (matchLaunch !== launch) return;
    const initial = resolveSelectedDeck(profile, catalog.deckCardsById);
    if (!initial.ok) {
      returnToTitle();
      showDeckProblem(initial);
      return;
    }
    launch.profileId = profile.profileId;
    launch.persisted = persisted;
    if (!session) setupSession(catalog);
    titleScreen.hidden = true;
    setSetupActive(true);
    gameScreen.hidden = false;
    audio.playMusic('bgm.match');
    await presentSetup(launch, catalog);
  } catch (error) {
    if (matchLaunch !== launch) return;
    returnToTitle();
    startMessage.textContent = `Could not start the match. ${error.message}`;
    startMessage.hidden = false;
  } finally {
    if (matchLaunch === launch) returnToTitle();
  }
}

window.addEventListener('pagehide', () => { if (matchLaunch) returnToTitle(); });

document.getElementById('deck-problem-select').addEventListener('click', () => { if (!matchLaunch) deckSelectView.open(); });
deckProblemEdit.addEventListener('click', async () => {
  if (matchLaunch) return;
  const request = dialogGeneration;
  const deckId = deckProblemEdit.dataset.deckId;
  try {
    const editor = await getEditor();
    if (request === dialogGeneration) await editor.open(deckId);
  } catch (error) {
    if (request === dialogGeneration) startMessage.textContent = `Deck editor unavailable: ${error.message}`;
  }
});

playBtn.addEventListener('click', () => {
  if (!titleScreen.hidden) launchMatch(playBtn);
});

function presentOnlineRoom(connection) {
  multiplayerLobby.render(connection);
  const { match, seats, lifecycle } = connection.room ?? {};
  if (!match) {
    if (online() && connection.error) {
      returnToTitle();
      multiplayerLobby.open();
    }
    return;
  }
  if (!connection.seat || titleScreen.inert && matchLaunch) return;
  if (!online()) {
    if (connection.status !== 'connected') return;
    multiplayerScreen = true;
    session = onlineSession;
    matchProfileId = null;
    closeProfileDialogs();
    multiplayerLobby.close();
    titleScreen.hidden = true;
    gameScreen.hidden = false;
    gameScreen.dataset.pvp = '';
    multiplayerStatus.hidden = false;
    fastRivalInput.closest('label').hidden = true;
    audio.playMusic('bgm.match');
  }
  if (lifecycle === 'active') multiplayerLobby.close();
  const recoveringClosedRoom = lifecycle === 'closed';
  rematchBtn.disabled = recoveringClosedRoom;
  const { rewardIssue } = connection;
  matchRewardRecovery.hidden = !rewardIssue;
  matchRewardRetry.hidden = rewardIssue?.status !== 'failed';
  matchRewardStatus.textContent = rewardIssue?.message ?? (rewardIssue ? 'Saving rewards…' : '');
  const connected = connection.status === 'connected' && seats.every(seat => seat.connected);
  multiplayerStatus.textContent = connection.error ?? (recoveringClosedRoom ? 'Recovering rewards from closed room' :
    connection.status !== 'connected' ? 'Reconnecting to the room…' : rewardIssue?.status === 'failed' ? 'Rewards need attention in Menu' :
      connected ? 'Private multiplayer' : 'Waiting for opponent to reconnect…');
  multiplayerReconnect.hidden = !connection.canReconnect;
  onlineSession.receive(match.state, { connected, blocked: multiplayerSetup.active || match.state.setup?.status !== 'finalized',
    catchUp: connection.catchUp });
  updateOnlineReward?.(match.state.matchResult?.matchId);
  const presenting = multiplayerSetup.render(match.state, { actor: localActor(), connected, catchUp: connection.catchUp,
    pending: connection.pending, error: connection.error, canReconnect: connection.canReconnect });
  setSetupActive(presenting);
}

async function openMultiplayer() {
  if (multiplayerBtn.disabled || matchLaunch || titleScreen.hidden) return;
  multiplayerBtn.disabled = true;
  startMessage.hidden = true;
  try {
    const catalog = await loadPlayableCatalog();
    if (matchLaunch || titleScreen.hidden) return;
    if (!offlineSession) setupSession(catalog);
    if (!multiplayer) {
      multiplayer = createMultiplayerClient({ cardsById: catalog.cardsById, getProfile: readProfileState,
        claimMatchReward: (...args) => profileStore.claimMatchReward(...args), onRewardCredited: profileChanged });
      onlineSession = createMultiplayerSession({ transport: multiplayer, cardsById: catalog.cardsById, render: state => renderOnlineMatch(state) });
      multiplayerSetup = createMultiplayerSetup({ view: setupView,
        submitToken: tokenId => multiplayer.submit({ type: 'setup-token', tokenId }),
        onPresentingChange: active => {
          if (!online()) return;
          setSetupActive(active);
          onlineSession.setSetupBlocked(active);
        },
        onConcede: requestConcession,
        onReconnect: () => multiplayer.reconnect(),
      });
      multiplayerLobby = createMultiplayerLobby({ transport: multiplayer, getProfile: profileAccess.getProfile, catalog,
        onReturn: () => { if (online()) returnToTitle(); else multiplayer.disconnect(); },
      });
      multiplayer.subscribe(presentOnlineRoom);
    }
    multiplayerLobby.open();
  } catch (error) {
    startMessage.textContent = `Could not open multiplayer. ${error.message}`;
    startMessage.hidden = false;
  } finally {
    multiplayerBtn.disabled = false;
  }
}

multiplayerBtn.addEventListener('click', openMultiplayer);
multiplayerReconnect.addEventListener('click', () => multiplayer?.reconnect());

// Build the views once so restarting never stacks listeners on shared dialogs.
function setupSession({ cardsById, deckCardsById, decksById }) {
  let commandsView, liquidationView, combatView, spellView, exchangeView, directionView;
  let matchId, lastHandPrompt = null, selectedHand = 'player';
  let presentedLogLength = 0;
  // Browsing the full-card viewer leaves the match inspection selection intact.
  let inspectedCopy = null;
  let actions;
  let updateHand = () => {};
  const cardViewer = createCardViewer(cardsById, { openModal: openPausedModal, closeModal: closePausedModal });
  const rewardView = createRewardView();
  const attachmentDialog = document.getElementById('attachment-dialog');
  const attachmentTarget = document.getElementById('attachment-target');
  const attachmentConfirm = document.getElementById('attachment-confirm');
  const attachmentPrice = document.getElementById('attachment-price');
  const attachmentFeedback = document.getElementById('attachment-feedback');
  document.getElementById('attachment-cancel').onclick = () => attachmentDialog.close();
  let offlineReward;

  function warnUnsavedReward(event) {
    event.preventDefault();
    event.returnValue = '';
  }

  function observeOfflineReward(result) {
    if (!result || offlineReward?.reward.matchId === result.matchId) return;
    const reward = calculateMatchReward(result, 'player', MATCH_REWARD_RULES_VERSION);
    if (!reward?.eligible) return;
    const profileId = matchProfileId;
    const record = offlineReward = { reward, view: { status: 'practice' } };
    if (!profileId) return;
    const update = view => {
      record.view = view;
      if (view.status === 'saving' || view.status === 'failed') window.addEventListener('beforeunload', warnUnsavedReward);
      else window.removeEventListener('beforeunload', warnUnsavedReward);
      if (!online() && presentedResultFor === reward.matchId) rewardView.update(view);
    };
    record.claim = async () => {
      update({ status: 'saving' });
      try {
        const { status, receipt } = await profileStore.claimMatchReward(profileId, reward);
        if (status === 'profile-changed') {
          update({ status: 'failed', message: 'The original profile has been replaced.' });
        } else if (status === 'credited' || status === 'already-credited') {
          profileChanged();
          update({ status, receipt: receipt?.type === 'match' ? receipt : undefined });
        } else {
          update({ status: 'failed', message: 'The reward receipt is unavailable.' });
        }
      } catch (error) {
        update({ status: 'failed', message: error.message });
      }
    };
    record.claim();
  }

  updateOnlineReward = id => {
    if (id && id === presentedResultFor && rewardView.isOpen()) rewardView.update(multiplayer.getMatchReward(id));
  };
  closeMatchViews = () => {
    turnCountdown.pause();
    turnCountdown.reset();
    diceSelection.close();
    clearDiceBagPresentation();
    previousBags = undefined;
    cardViewer.reset();
    rewardView.reset();
    spellView?.reset();
    for (const dialog of [matchMenu, participantDialog, concedeDialog, ...gameplayDialogs]) {
      if (dialog.open) dialog.close();
    }
    pausedModal = null;
    currentState = null;
    matchId = presentedResultFor = undefined;
    lastHandPrompt = null;
  };
  let presentedResultFor = null;
  const gameplayAudio = createGameplayAudio(audio);
  function renderInspection(state, publicHands) {
    const owner = publicHands.find(hand => hand.id === inspectedCopy?.ownerId);
    if (handsView.inspect(owner ? [owner] : [], cardsById, inspectedCopy?.instanceId, state)) return;
    inspectedCopy = null;
    renderInspector(inspectorEl, state, cardsById, openTerritory, actions.territory);
  }
  const playerSelection = () => inspectedCopy?.ownerId === localActor() ? inspectedCopy.instanceId : null;
  const inputBlocked = () => gameScreen.inert || session.isActionPresentationPending();
  const focusTurn = () => {
    if (document.querySelector('dialog[open]')) return;
    const button = turnControls.hidden ? null : turnControls.querySelector('button:not([hidden]):not(:disabled)');
    (button ?? turnEl).focus({ preventScroll: true });
  };
  function turnDecisionKey() {
    const state = currentState;
    const actor = localActor();
    if (!state || state.matchResult || state.activeParticipant !== actor) return null;
    if (online()) {
      const decision = state.pvpDecision;
      if (!decision || !(decision.actors ?? [decision.actor]).includes(actor)) return null;
    }
    return JSON.stringify([state.matchId, state.round, state.turnIndex, state.phase, actor, state.pvpDecisionId]);
  }
  const countdownBlocked = () => gameScreen.hidden || inputBlocked() || pausedModal?.open || concessionToken ||
    (online() && !onlineSession.canPlay());
  function commitTurnCommand(key, command, automatic) {
    if (!key || key !== turnDecisionKey() || countdownBlocked()) return false;
    const legal = playerTurnActions(currentState, cardsById, false, localActor());
    if (automatic && onlyTurnCommand(legal) !== command) return false;
    if (command === 'end-turn') return legal.end && session.end();
    if (legal.pass !== command) return false;
    const committed = command === 'pass-post-movement' ? session.passPostMovement() : session.passSpell();
    if (committed) focusTurn();
    return committed;
  }
  const countdownLabels = [
    ['pass-spell', passBtn.querySelector('.turn-countdown')],
    ['end-turn', endBtn.querySelector('.turn-countdown')],
  ];
  const turnCountdown = createTurnCountdown({ commit: commitTurnCommand, render(command, seconds) {
    for (const [type, label] of countdownLabels) {
      label.hidden = type !== command;
      if (!label.hidden) label.textContent = seconds + 's';
      else label.textContent = '';
    }
  } });
  syncTurnCountdown = () => {
    const key = turnDecisionKey();
    if (!key || !usesPlaytestRules(currentState)) turnCountdown.reset();
    else if (countdownBlocked()) turnCountdown.pause(key);
    else turnCountdown.update(key, onlyTurnCommand(actions), online());
  };
  window.addEventListener('pagehide', () => turnCountdown.pause());
  window.addEventListener('pageshow', syncTurnCountdown);
  function openSummon(instanceId = playerSelection()) {
    if (inputBlocked()) return;
    const state = currentState;
    const quote = actions.summons.get(instanceId);
    const available = quote ? [quote] : [...actions.summons.values()];
    showPlayerHand();
    const actor = localActor();
    summonCostView.open(available, state.participants[actor].hand, cardsById,
      (ids, selectedId) => checkSummon(state, actor, selectedId, cardsById, ids), (ids, approved) => {
        if (state !== currentState || inputBlocked()) return false;
        const { instance, spaceId } = approved;
        inspectedCopy = { ownerId: actor, instanceId: instance.instanceId };
        return confirmHandAction(state, instance.instanceId,
          () => session.summon(instance.instanceId, spaceId, ids, approved));
      });
  }
  function openInvasion(instanceId = playerSelection()) {
    if (!inputBlocked() && actions.invasions.size) {
      combatView.openInvasion(currentState, actions.invasions.has(instanceId) ? instanceId : null);
    }
  }
  function openTerritory(state, id, kind) {
    if (state !== currentState || inputBlocked()) return;
    const options = actions.territory.get(id);
    const command = kind === 'commands' ? options?.[0] : options?.find(option => option.kind === kind);
    if (!command) return;
    if (inspectedCopy || state.selectedSpaceId !== id) selectSpace(id);
    commandsView.open(currentState, id, command.kind);
  }
  function chooseTerritory() {
    if (inputBlocked() || territoryPicker.open) return;
    const state = currentState;
    const sites = [...actions.territory.keys()];
    const selected = inspectedCopy ? null : state.selectedSpaceId;
    if (sites.includes(selected) || sites.length === 1) {
      openTerritory(state, sites.includes(selected) ? selected : sites[0], 'commands');
      return;
    }
    territoryPickerSite.replaceChildren(...sites.map(id => {
      const { element, level, creature } = state.territories[id];
      return new Option(`Space ${id} · ${element} · Level ${level} · ${cardsById[creature.instance.cardId].name}`, String(id));
    }));
    territoryPickerProceed.onclick = () => {
      const id = Number(territoryPickerSite.value);
      territoryPicker.close();
      openTerritory(state, id, 'commands');
    };
    territoryPicker.showModal();
    territoryPickerSite.focus();
  }
  function renderHandActions() {
    const state = currentState;
    const id = playerSelection();
    const summon = actions.summons.get(id);
    const invade = actions.invasions.get(id);
    const spell = actions.spells.get(id);
    const equipment = actions.equipment.filter(option => option.instance.instanceId === id);
    showAction(summonBtn, summon, () => openSummon(id));
    showAction(inspectorInvadeBtn, invade, () => openInvasion(id));
    showAction(inspectorCastBtn, spell?.ok, () => spellView.open(id));
    showAction(inspectorEquipBtn, equipment.length > 0, () => chooseAttachment(equipment));
    summonPanel.hidden = !(summon || invade || spell || equipment.length);
    summonNote.textContent = spell?.reason ?? '';
    summonNote.hidden = !summonNote.textContent;
    if (summon) {
      const { cost, discardCount, definition, spaceId, territory, price, entryStatusId, grantsQuickAction, readyOnEntry } = summon;
      const modifiers = cardPriceExplanation(price);
      const entryStatus = statusDefinition(entryStatusId);
      summonBtn.textContent = `Summon Creature · ${cost} C` + (discardCount ? ` + ${discardCount} discard${discardCount === 1 ? '' : 's'}` : '');
      summonNote.textContent = `${definition.name} claims space ${spaceId} (${territory.element}).` +
        (modifiers ? ` Printed ${price.printedCost} C · ${modifiers}.` : '') +
        (entryStatus ? ` Entry Status · ${entryStatus.name}.` : '') +
        (readyOnEntry ? ' Quick Action · ready immediately.' :
          grantsQuickAction ? ' Quick action offers one immediate command here.' : '');
      summonNote.hidden = false;
    }
    if (invade) inspectorInvadeBtn.textContent = `Invade · ${invade.cost} C`;
    if (spell?.ok) inspectorCastBtn.textContent = `Cast Spell · ${spell.cost} C`;

    const drawId = actions.discard?.drawId;
    const hand = state.participants[localActor()].hand;
    const canConfirm = drawId && canDiscard(state, localActor(), id, drawId);
    discardPanel.hidden = !canConfirm;
    showAction(discardBtn, canConfirm, () =>
      confirmHandAction(state, id, () => session.confirmDiscard(id, drawId)));
    if (canConfirm) {
      const copy = hand.find(copy => copy.instanceId === id);
      discardBtn.textContent = `Confirm Discard · ${cardsById[copy.cardId].name}`;
      discardNote.textContent = hand.length - HAND_LIMIT > 1 ?
        'Discard this copy, then choose another.' : 'Discard this copy to return to six cards in hand.';
    }
  }
  function chooseAttachment(options) {
    if (inputBlocked() || attachmentDialog.open || !options.length) return;
    attachmentFeedback.textContent = '';
    attachmentTarget.replaceChildren(...options.map(({ spaceId, instance, bearer, cost }, index) =>
      new Option(`${cardsById[bearer.cardId].name} · Space ${spaceId} · ${cardsById[instance.cardId].name} · ${cost} C`, index)));
    function review() {
      const option = options[Number(attachmentTarget.value)];
      const quote = session.previewAttachment(option.spaceId, option.instance.instanceId);
      attachmentConfirm.disabled = !quote.ok;
      attachmentFeedback.textContent = quote.ok ? '' : quote.reason;
      if (!quote.ok) {
        attachmentPrice.textContent = '';
        attachmentConfirm.onclick = null;
        return;
      }
      const modifiers = cardPriceExplanation(quote.price);
      const replacement = quote.displaced ? ` Discard ${cardsById[quote.displaced.instance.cardId].name} from this creature.` : '';
      attachmentPrice.textContent = `Pay ${quote.cost} C to attach ${cardsById[quote.instance.cardId].name}.${replacement}` +
        (modifiers ? ` ${modifiers}.` : '');
      attachmentConfirm.onclick = () => {
        if (!attachmentDialog.open) return;
        if (session.confirmAttachment(quote)) attachmentDialog.close();
        else attachmentFeedback.textContent = 'This attachment changed. Choose another option or reopen the dialog.';
      };
    }
    attachmentTarget.onchange = review;
    review();
    attachmentDialog.showModal();
    attachmentTarget.focus();
  }
  function renderTurnActions(legalSpells) {
    const { roll, end, postMove, pass, passSpell, discard, landing, quick, equipment } = actions;
    const canCast = legalSpells.size > 0;
    const canSummon = actions.summons.size > 0;
    const key = turnDecisionKey();
    const jump = roll && previewSetupJump(currentState, localActor());
    const useBag = usesPhase40(currentState) && !jump;
    rollBtn.textContent = jump ? `${jump.element} Jump` : useBag ? 'Choose Movement' : 'Roll';
    rollBtn.title = jump ? `Teleport to space ${jump.destination}` : '';
    if (jump) rollBtn.removeAttribute('aria-controls');
    else rollBtn.setAttribute('aria-controls', 'dice-roll-dialog');
    showAction(rollBtn, roll, () => useBag ? diceSelection.open(currentState, localActor()) : session.roll());
    diceSelection.render(currentState, localActor(), useBag && roll);
    showAction(endBtn, end, () => turnCountdown.choose(key, 'end-turn'), postMove || end);
    showAction(castBtn, canCast, () => spellView.open(), postMove || passSpell || canCast);
    showAction(turnSummonBtn, canSummon, () => openSummon(), postMove || canSummon);
    passBtn.title = postMove ? 'Give up your remaining optional actions' : 'Proceed to movement';
    showAction(passBtn, pass, () => turnCountdown.choose(key, pass), postMove || pass);
    showAction(turnInvadeBtn, actions.invasions.size > 0, () => openInvasion());
    showAction(turnTollBtn, landing, () => session.payToll(landing.landing));
    if (landing) turnTollBtn.textContent = landing.toll ? `Pay Toll · ${landing.toll} C` : 'Continue · No toll';
    showAction(turnDiscardBtn, discard, () => {
      showPlayerHand();
      (handsEl.querySelector('.hand-card[aria-pressed="true"]') ?? handsEl.querySelector('.hand-card'))?.focus();
    });
    showAction(quickBtn, quick && actions.territory.has(quick.spaceId), () => openTerritory(currentState, quick.spaceId, 'commands'));
    showAction(declineQuickBtn, quick, () => { if (session.declineQuickAction(quick)) focusTurn(); });
    const canCommand = !quick && actions.territory.size > 0;
    showAction(territoryBtn, canCommand, chooseTerritory, canCommand || postMove);
    const showEquipment = postMove && usesPhase40(currentState);
    turnEquipBtn.title = turnAllowanceReason(currentState, 'equipment') ??
      (!equipment.length ? 'You need an owned creature and an affordable, compatible non-scroll item.' : '');
    showAction(turnEquipBtn, equipment.length > 0, () => chooseAttachment(equipment), showEquipment);
    if (!equipment.length && attachmentDialog.open) attachmentDialog.close();
    turnControls.hidden = !turnControls.querySelector('button:not([hidden])');
    syncTurnCountdown();
  }
  const viewButtons = [...document.querySelectorAll('[data-inspect-hand]')];
  for (const button of viewButtons) {
    button.onclick = () => {
      const { id, name, hand } = currentState.participants[button.dataset.inspectHand];
      cardViewer.open({ id, name, hand, phase40: usesPhase40(currentState), rulesVersion: currentState.rulesVersion });
    };
  }
  const panels = [...statusEl.querySelectorAll('[data-participant]')];
  function selectHand(id) {
    selectedHand = id;
    for (const panel of panels) {
      panel.querySelector('.participant-select').setAttribute('aria-pressed', String(panel.dataset.participant === id));
    }
    updateHand();
  }
  for (const panel of panels) {
    const id = panel.dataset.participant;
    panel.addEventListener('click', event => {
      if (!event.target.closest('.public-die')) selectHand(id);
    });
    panel.querySelector('.participant-details').addEventListener('click', event => {
      event.stopPropagation();
      if (!currentState || participantDialog.open) return;
      const info = renderParticipantDetails(participantDialog, currentState, id, cardsById);
      if (openPausedModal(participantDialog)) info.scrollTop = 0;
    });
  }
  const showPlayerHand = () => selectHand(localActor());
  const fastRival = () => !online() && (fastRivalInput.checked || reducedMotion());
  const territoryCell = id => boardEl.querySelector(`[data-space-id="${id}"]`);
  territoryUpgradeView = createTerritoryUpgradeView(document.getElementById('territory-upgrade-notice'), {
    territoryCell, fastRival, reducedMotion, colorActor: actor => accentActor(actor),
  });
  setupView = createSetupView({ boardElement: boardEl, playCue: id => audio.playSfx(id),
    onCancel: () => { if (matchLaunch) returnToTitle(); } });
  const rollView = createDiceRollView(cardsById, { fastRival, reducedMotion, sfx: id => audio.playSfx(id) });
  const diceSelection = createDiceSelectionView(rollView, dieIds => session.roll(dieIds));
  let previousBags;
  let activeBagRoll;
  const pendingBagRolls = [];
  const setDiceBagBlocked = blocked => online() ? onlineSession.setPresentationBlocked(blocked) :
    offlineSession.setDicePresentationBlocked(blocked);

  function clearDiceBagPresentation() {
    pendingBagRolls.length = 0;
    if (!activeBagRoll) return;
    activeBagRoll = undefined;
    rollView.reset();
    setDiceBagBlocked(false);
  }

  function renderDicePanels(state) {
    renderParticipantPanels(statusEl, state, participant => {
      const concealed = (activeBagRoll?.participant === participant && !activeBagRoll.settled) ||
        pendingBagRolls.some(roll => roll.participant === participant);
      return concealed ? [] : state.participants[participant].diceBag?.dice;
    });
  }

  startDiceBagPresentation = () => {
    if (!pendingBagRolls.length || activeBagRoll || gameScreen.inert || gameScreen.hidden ||
      onlineModalOpen() || session.isActionPresentationPending()) return;
    const roll = pendingBagRolls.shift();
    activeBagRoll = roll;
    setDiceBagBlocked(true);
    rollView.playBag(roll, () => {
      roll.settled = true;
      renderDicePanels(currentState);
    }, () => {
      activeBagRoll = undefined;
      setDiceBagBlocked(false);
      if (pendingBagRolls.length) startDiceBagPresentation();
      else if (online()) renderOnlineMatch(latestOnlineState);
      else renderMatchView(currentState);
    });
    syncTurnCountdown?.();
  };

  function observeDiceBags(state) {
    const finalized = state.setup?.status === 'finalized';
    const counts = Object.fromEntries(panels.map(({ dataset: { participant } }) =>
      [participant, state.participants[participant].diceBag?.dice.length ?? 0]));
    const previous = previousBags?.matchId === state.matchId ? previousBags : null;
    previousBags = { matchId: state.matchId, finalized, counts };
    if (!previous || state.pvpCatchUp || state.pvpConnected === false || state.matchResult || gameScreen.hidden) {
      clearDiceBagPresentation();
      return;
    }
    const setupRoll = finalized && !previous.finalized;
    for (const panel of panels) {
      const { participant } = panel.dataset;
      const dice = state.participants[participant].diceBag?.dice;
      // Recurring dice only enter an empty bag via setup or the authoritative refill.
      const refill = finalized && previous.finalized && previous.counts[participant] === 0 && dice?.every(die => !die.temporary);
      if (counts[participant] && (setupRoll || refill)) {
        pendingBagRolls.push({ matchId: state.matchId, participant, name: state.participants[participant].name,
          colorActor: accentActor(participant), dice });
      }
    }
    startDiceBagPresentation();
  }
  const summonView = createSummonView({ fastRival, reducedMotion,
    sfx: id => {
      // Payoff cues stand in for the territory/status cue of the commit rendered next.
      if (id === 'creature_summon') gameplayAudio.absorb('territory');
      if (id === 'spell_cast') gameplayAudio.absorb('status');
      audio.playSfx(id);
    },
    handCard: handsView.visibleCard,
    participantPanel: actor => panels.find(panel => panel.dataset.participant === actor),
    territoryCell,
    participantToken: id => boardEl.querySelector(`.token[data-participant="${id}"]`),
    boardCenter: () => boardEl.querySelector('.center'),
  });
  function selectSpace(id) {
    if (gameScreen.inert || session.isTokenPulsing()) return;
    inspectedCopy = null;
    inspectorScroll.scrollTop = 0;
    session.inspect(id);
  }
  function showBoardTargets(targets = [], preview = []) {
    const spaces = entries => new Set(entries.filter(target => target.kind === 'territory').map(target => String(target.id)));
    const legal = spaces(targets);
    const selected = spaces(preview);
    for (const cell of boardEl.querySelectorAll('button[data-space-id]')) {
      cell.classList.toggle('target-ready', legal.has(cell.dataset.spaceId));
      cell.classList.toggle('target-preview', selected.has(cell.dataset.spaceId));
    }
  }
  function presentBoardCreatureMovement(state, fresh) {
    const start = state.logStart ?? 0;
    const entries = state.log.slice(fresh || state.pvpCatchUp ? state.log.length : Math.max(0, presentedLogLength - start));
    presentedLogLength = start + state.log.length;
    if (reducedMotion()) return;
    for (const { creatureMovement: move } of entries) {
      if (!move?.retainsOrigin || move.source?.kind === 'spell') continue;
      const occupant = state.territories[move.destinationId].creature;
      if (occupant?.instance.instanceId !== move.movingInstance.instanceId) continue;
      const fast = move.activeTurnOwner === 'rival' && fastRival();
      for (const id of [move.originId, move.destinationId]) {
        pulseTerritory(boardEl.querySelector(`[data-space-id="${id}"]`), accentActor(move.controller), fast);
      }
    }
  }
  const accentActor = actor => actor === localActor() ? 'player' : 'rival';
  let latestOnlineState;
  let presentedOnlineMatch;
  let lastOnlineEvent;
  let playingOnlineEvent = false;
  let onlineAnimationTimer;
  let onlineAnimationGeneration = 0;
  function cancelOnlineAnimation() {
    onlineAnimationGeneration++;
    clearTimeout(onlineAnimationTimer);
    rollView.reset();
    summonView.reset();
    playingOnlineEvent = false;
    onlineSession?.setPresentationBlocked(false);
  }
  stopOnlinePresentation = () => {
    cancelOnlineAnimation();
    presentedOnlineMatch = lastOnlineEvent = latestOnlineState = undefined;
  };
  function playOnlineEvent(state, event) {
    const generation = ++onlineAnimationGeneration;
    playingOnlineEvent = true;
    onlineSession.setPresentationBlocked(true);
    turnCountdown.reset();
    turnControls.hidden = true;
    inspectorScroll.inert = handsEl.inert = true;
    const valid = () => generation === onlineAnimationGeneration && online();
    const positions = Object.fromEntries(Object.entries(state.participants).map(([id, participant]) => [id, participant.position]));
    const hops = event.transport ? [event.transport, ...event.hops] : event.hops;
    for (const hop of [...hops].reverse()) positions[hop.actor] = hop.from;
    function drawPosition(moving, stage) {
      if (!valid()) return;
      const participants = Object.fromEntries(Object.entries(state.participants).map(([id, participant]) => [id, {
        ...participant, position: positions[id],
      }]));
      const movementFrame = { ...state, participants, movement: moving ? { participant: moving, path: [], index: 0 } : state.movement };
      const pulse = stage && { actor: moving, stage, duration: 160 };
      gameplayAudio.observeMovement(movementFrame, pulse);
      renderBoard(boardEl, movementFrame, selectSpace, cardsById, pulse);
    }
    function finish() {
      if (!valid()) return;
      playingOnlineEvent = false;
      onlineSession.setPresentationBlocked(false);
      renderMatchView(latestOnlineState);
    }
    function animateHops() {
      if (!valid()) return;
      if (!hops.length || reducedMotion()) { finish(); return; }
      let step = 0;
      drawPosition(hops[0].actor, 'departure');
      function advance() {
        if (!valid()) return;
        const hop = hops[step++];
        positions[hop.actor] = hop.to;
        const done = step === hops.length;
        drawPosition(hop.actor, done ? 'arrival' : null);
        onlineAnimationTimer = setTimeout(done ? finish : advance, done ? 160 : 125);
      }
      onlineAnimationTimer = setTimeout(advance, 160);
    }
    const { actor } = event;
    const name = state.participants[actor].name;
    if (event.roll) {
      rollView.play({ ...event.roll, participant: actor, name, colorActor: accentActor(actor) }, animateHops);
    } else if (event.card && cardsById[event.card.cardId]) {
      const card = { actor, name, instanceId: event.card.instanceId, definition: matchCardDefinition(state, cardsById[event.card.cardId]),
        colorActor: accentActor(actor), phase40: usesPhase40(state) };
      if (event.type === 'summon') summonView.play({ ...card, spaceId: event.destination.id }, animateHops);
      else if (event.type === 'creature-exchange') summonView.playExchange({ ...card, spaceId: event.destination.id }, animateHops);
      else summonView.playSpell({ ...card, target: event.destination }, animateHops, () => drawPosition());
    } else animateHops();
  }
  renderOnlineMatch = state => {
    latestOnlineState = state;
    if (activeBagRoll && !state.pvpCatchUp && state.pvpConnected && !state.matchResult && activeBagRoll.matchId === state.matchId) return;
    const event = state.presentation;
    const fresh = presentedOnlineMatch !== state.matchId;
    presentedOnlineMatch = state.matchId;
    if (fresh || state.pvpCatchUp || !state.pvpConnected || multiplayerSetup?.active || onlineModalOpen()) {
      if (playingOnlineEvent) cancelOnlineAnimation();
      lastOnlineEvent = event?.id;
      renderMatchView(state);
      return;
    }
    if (event?.id !== lastOnlineEvent) {
      if (playingOnlineEvent) cancelOnlineAnimation();
      lastOnlineEvent = event?.id;
      if (event) { playOnlineEvent(state, event); return; }
    }
    if (!playingOnlineEvent) renderMatchView(state);
  };
  const shuffleSample = new Uint32Array(1);
  const shuffleRng = () => crypto.getRandomValues(shuffleSample)[0] / 0x100000000;
  renderMatchView = function render(state, tokenPulse) {
    if (!online()) {
      if (offlineReward && offlineReward.reward.matchId !== state.matchId) offlineReward = undefined;
      observeOfflineReward(state.matchResult);
    }
    gameplayAudio.observeMovement(state, tokenPulse, { quiet: state.pvpCatchUp });
    // Move the token into view, but don't expose any new landing controls yet.
    if (tokenPulse?.stage === 'arrival') {
      turnCountdown.reset();
      turnControls.hidden = true;
      inspectorScroll.inert = handsEl.inert = true;
      renderBoard(boardEl, state, selectSpace, cardsById, tokenPulse);
      territoryUpgradeView.observe(state);
      return;
    }
    const fresh = matchId !== state.matchId;
    matchId = state.matchId;
    if (!state.setup || state.setup.status === 'finalized') gameplayAudio.observe(state, { quiet: state.pvpCatchUp });
    currentState = state;
    for (const button of viewButtons) button.disabled = !state.participants[button.dataset.inspectHand].hand.length;
    if (fresh || state.matchResult) {
      inspectedCopy = null;
      cardViewer.reset();
      summonCostView.reset();
    }
    if (concessionToken && (concessionToken.matchId !== matchId || state.matchResult)) {
      concessionToken = null;
      concedeDialog.close();
    }
    if ((fresh || state.matchResult) && matchMenu.open) matchMenu.close();
    if ((fresh || state.matchResult) && participantDialog.open) participantDialog.close();
    if (resultDialog.open && !state.matchResult) resultDialog.close();
    if (territoryPicker.open) territoryPicker.close();
    renderBoard(boardEl, state, selectSpace, cardsById, tokenPulse);
    commandsView.reset(state);
    if (state.pvpCatchUp) territoryUpgradeView.reset();
    territoryUpgradeView.observe(state);
    presentBoardCreatureMovement(state, fresh);
    observeDiceBags(state);
    renderDicePanels(state);
    renderMenuTurn(menuTurn, state);
    const presenting = session.isActionPresentationPending();
    inspectorScroll.inert = handsEl.inert = presenting;
    actions = playerTurnActions(state, cardsById, presenting || (online() && !onlineSession.canPlay()), localActor());
    const legalSpells = new Set([...actions.spells].flatMap(([id, quote]) => quote.ok ? [id] : []));
    const summonable = new Set(actions.summons.keys());
    const publicHands = Object.values(state.participants).map(({ id, name, hand, handCount, drawPile, drawCount }) => ({
      id, name, hand, handCount, remaining: drawCount ?? drawPile.length, phase40: usesPhase40(state), rulesVersion: state.rulesVersion,
    }));
    renderInspection(state, publicHands);
    updateHand = () => {
      const owner = publicHands.find(p => p.id === selectedHand);
      const inspectedId = inspectedCopy?.ownerId === owner.id ? inspectedCopy.instanceId : null;
      handsView.show(owner, cardsById, inspectedId, id => {
        if (inputBlocked()) return;
        if (id === inspectedId) {
          cardViewer.open(owner, id);
          return;
        }
        inspectedCopy = { ownerId: owner.id, instanceId: id };
        inspectorScroll.scrollTop = 0;
        renderInspection(state, publicHands);
        updateHand();
        renderHandActions();
      }, summonable);
    };
    const handPrompt = actions.discard ?? (state.equipmentDecision?.actor === localActor() ? state.equipmentDecision : null) ??
      (actions.landing || summonable.size ? state.lastLanding : null) ?? (actions.passSpell ? state.phase : null);
    if (fresh || (handPrompt && handPrompt !== lastHandPrompt)) showPlayerHand();
    else updateHand();
    lastHandPrompt = handPrompt;
    renderHandActions();
    renderTurn(turnEl, state, actions);
    liquidationView.render(state);
    if (matchMenu.open) renderLog(logEl, state);
    const deferDecisionDialogs = onlineModalOpen();
    if (deferDecisionDialogs) spellView.clearResolvedChoice();
    else spellView.render(state, legalSpells);
    renderTurnActions(legalSpells);
    if (!deferDecisionDialogs) {
      directionView.render(state);
      combatView.render(state);
      exchangeView.render(state);
    }
    if (!state.matchResult && rewardView.isOpen()) rewardView.reset();
    // Present each completed match once, with the local reward before the result options.
    if (state.matchResult && presentedResultFor !== state.matchResult.matchId) {
      const result = state.matchResult;
      presentedResultFor = result.matchId;
      closeProfileDialogs();
      const showResult = () => {
        if (presentedResultFor !== result.matchId || resultDialog.open || gameScreen.hidden) return;
        resultPacksStatus.hidden = true;
        renderMatchResult(resultDialog, result, state.localParticipant);
        resultDialog.showModal();
        document.getElementById('match-result-title').focus();
      };
      // Result phrase once per match ID (this block never re-runs for the same result).
      if (!state.pvpCatchUp) audio.playSfx(result.winner === localActor() ? 'victory' : result.winner ? 'defeat' : 'draw');
      const reward = online() ? calculateMatchReward(result, localActor(), MATCH_REWARD_RULES_VERSION) : offlineReward?.reward;
      if (!reward?.eligible) {
        showResult();
      } else if (online()) {
        rewardView.present(reward, multiplayer.getMatchReward(result.matchId), {
          onRetry: () => multiplayer.retryRewards(),
        }).then(showResult);
      } else {
        rewardView.present(reward, offlineReward.view, { onRetry: offlineReward.claim }).then(() => {
          window.removeEventListener('beforeunload', warnUnsavedReward);
          showResult();
        });
      }
    }
    if (!state.matchResult) presentedResultFor = null;
  };
  offlineSession = createSession({ decksById, cardsById, deckCardsById, shuffleRng, fastRival, reducedMotion, rollView, summonView, rulesVersion: PLAYTEST_RULES_VERSION,
    animateTokens: true, chunkRival: true, render: renderMatchView });
  session = offlineSession;
  const gameplayDialogs = ['territory-dialog', 'movement-direction-dialog', 'exchange-dialog', 'combat-dialog', 'spell-dialog', 'attachment-dialog']
    .map(id => document.getElementById(id));
  const viewSession = new Proxy(offlineSession, {
    get: (target, key) => typeof session[key] === 'function' || typeof target[key] === 'function' ?
      (...args) => session[key]?.(...args) : session[key],
  });
  commandsView = createTerritoryView(document.getElementById('territory-dialog'), viewSession, cardsById, inspectorScroll, showBoardTargets);
  directionView = createMovementDirectionView(document.getElementById('movement-direction-dialog'), viewSession, showBoardTargets);
  liquidationView = createLiquidationView(document.getElementById('liquidation-panel'), viewSession, cardsById, endBtn);
  exchangeView = createExchangeView(document.getElementById('exchange-dialog'), viewSession);
  combatView = createCombatView(document.getElementById('combat-dialog'), viewSession, cardsById, {
    fastRival,
    focusLanding: focusTurn,
    schedule: (fn, ms) => setTimeout(session.guardWork(fn), ms),
    sfx: id => audio.playSfx(id),
    onConcede: requestConcession,
  });
  spellView = createSpellView(document.getElementById('spell-dialog'), castBtn, passBtn,
    rollBtn, endBtn, viewSession, cardsById, showPlayerHand, showBoardTargets, { inspectedId: playerSelection, focusTurn });
  const commandKind = document.getElementById('command-kind');
  commandKind.addEventListener('change', () => {
    if (commandKind.value === 'exchange') showPlayerHand();
  });
}
