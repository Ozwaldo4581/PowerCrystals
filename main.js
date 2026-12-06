import { HAND_LIMIT, canDiscard, checkSummon } from './rules.js';
import { createSession } from './session.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { createHandsView } from './hands-view.js';
import { createCardViewer } from './card-viewer.js';
import { createTerritoryView, TERRITORY_ACTIONS } from './territory-view.js';
import { playerTurnActions } from './turn-action-options.js';
import { createLiquidationView } from './liquidation-view.js';
import { createCombatView } from './combat-view.js';
import { createDiceRollView } from './dice-roll-view.js';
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

import { isRewardEligible, setAudioSettings } from './profile.js';
import { createProfileStore, getUnopenedPacks } from './profile-store.js';
import { createRewardView } from './reward-view.js';
import { createPackViews } from './pack-view.js';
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
const loadDeckCards = async () => (await loadPlayableCatalog()).deckCardsById;
const collectionView = createCollectionView(document.getElementById('collection-dialog'), {
  ...profileAccess, getEditor, loadCards: loadDeckCards,
  destructionQuote: (...args) => profileStore.destructionQuote(...args),
  destroyCards: (...args) => profileStore.destroyCards(...args),
  onChange: profileChanged,
});
const deckSelectView = createDeckSelectView({ ...profileAccess, getEditor, loadDeckCards,
  onChange: () => { audio.playSfx('deck_select'); profileChanged(); }, onManaged: profileChanged });
let packViews;
async function getPackViews() {
  const catalog = await profileReady;
  if (!catalog) throw new Error('The card catalogue is unavailable.');
  packViews ??= createPackViews(catalog.cardsById, {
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
const turnInvadeBtn = document.getElementById('turn-invade');
const turnTollBtn = document.getElementById('turn-toll');
const territoryButtons = {
  commands: document.getElementById('turn-commands'),
  improve: document.getElementById('turn-upgrade'),
  activate: document.getElementById('turn-ability'),
  move: document.getElementById('turn-move-creature'),
};
const territoryPicker = document.getElementById('turn-action-picker');
const territoryPickerSite = document.getElementById('turn-action-site');
const territoryPickerProceed = document.getElementById('turn-action-proceed');
const playBtn = document.getElementById('play-btn');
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
let setupView;
let territoryUpgradeView;
let concessionToken = null;
const concedeDialog = document.getElementById('concede-dialog');
const resultDialog = document.getElementById('match-result-dialog');
const matchMenu = document.getElementById('match-menu');
const participantDialog = document.getElementById('participant-dialog');
const menuTurn = document.getElementById('menu-turn');
renderStaticStatus(document.getElementById('menu-status'));

// Read-only match dialogs share the same session pause. Native modals make
// the board and any underlying decision dialog inert without a gameplay render.
let currentState;
function openPausedModal(dialog) {
  if (gameScreen.inert || dialog.open || !session?.pauseForMenu()) return false;
  try { dialog.showModal(); }
  catch (error) { session.resumeFromMenu(); throw error; }
  return true;
}
function closePausedModal(dialog) {
  if (!dialog.open) return;
  dialog.close();
  session.resumeFromMenu();
}
for (const opener of document.querySelectorAll('[data-match-menu]')) {
  opener.addEventListener('click', () => {
    if (!openPausedModal(matchMenu)) return;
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

for (const button of document.querySelectorAll('[data-concede]')) {
  button.addEventListener('click', () => {
    const token = session?.requestConcession();
    if (!token) return;
    concessionToken = token;
    concedeDialog.showModal();
  });
}
function resolveConcession(confirm) {
  const token = concessionToken;
  if (!token) return;
  concessionToken = null;
  concedeDialog.close();
  if (confirm) session.confirmConcession(token);
  else session.cancelConcession(token);
}
document.getElementById('concede-cancel').onclick = () => resolveConcession(false);
document.getElementById('concede-confirm').onclick = () => resolveConcession(true);
concedeDialog.addEventListener('cancel', event => { event.preventDefault(); resolveConcession(false); });
resultDialog.addEventListener('cancel', event => event.preventDefault());
const rematchBtn = document.getElementById('result-restart');
rematchBtn.onclick = () => {
  if (resultDialog.open) launchMatch(rematchBtn);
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
    if (!matchLaunch) document.getElementById(opener.dataset.referenceDialog).showModal();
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
  if (!setupId || !session.cancelSetup(setupId).ok) session?.stop();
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
  const { setup: initial } = requireSetup(session.startSetup());
  const setupId = launch.setupId = initial.id;
  let { setup } = requireSetup(session.flipSetupCoin(setupId));
  const coinPresented = await setupView.showCoinFlip({ firstParticipant: setup.firstParticipant, reducedMotion: reducedMotion() });
  if (!coinPresented || matchLaunch !== launch) return;

  while (setup.actor) {
    const { actor, counts, legalTokens, protectedElement } = setup;
    const tokenId = actor === 'player'
      ? await setupView.chooseToken({ options: legalTokens, placement: setup.placementOrder.indexOf(actor) + 1, protectedElement, counts })
      : chooseSetupToken(setup, catalog.decksById[RIVAL_DECK_KEY].recipe, catalog.cardsById);
    if (matchLaunch !== launch || !tokenId) return;
    const token = legalTokens.find(option => option.id === tokenId);
    const committed = requireSetup(session.commitSetupToken(setupId, actor, tokenId));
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
  const launch = { button };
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

// ---- Victory rewards ----
async function claimVictoryReward(profileId, matchResult) {
  const receipt = await profileStore.rewardVictory(profileId, matchResult);
  profileChanged();
  return receipt;
}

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
  let presentedResultFor = null;
  const gameplayAudio = createGameplayAudio(audio);
  function renderInspection(state, publicHands) {
    const owner = publicHands.find(hand => hand.id === inspectedCopy?.ownerId);
    if (handsView.inspect(owner ? [owner] : [], cardsById, inspectedCopy?.instanceId, state)) return;
    inspectedCopy = null;
    renderInspector(inspectorEl, state, cardsById, openTerritory, actions.territory);
  }
  const playerSelection = () => inspectedCopy?.ownerId === 'player' ? inspectedCopy.instanceId : null;
  const inputBlocked = () => gameScreen.inert || session.isActionPresentationPending();
  const focusTurn = () => {
    if (document.querySelector('dialog[open]')) return;
    const button = turnControls.hidden ? null : turnControls.querySelector('button:not([hidden]):not(:disabled)');
    (button ?? turnEl).focus({ preventScroll: true });
  };
  function openSummon(instanceId = playerSelection()) {
    if (inputBlocked()) return;
    const state = currentState;
    const quote = actions.summons.get(instanceId);
    const available = quote ? [quote] : [...actions.summons.values()];
    showPlayerHand();
    summonCostView.open(available, state.participants.player.hand, cardsById,
      (ids, selectedId) => checkSummon(state, 'player', selectedId, cardsById, ids), (ids, approved) => {
        if (state !== currentState || inputBlocked()) return false;
        const { instance, spaceId } = approved;
        inspectedCopy = { ownerId: 'player', instanceId: instance.instanceId };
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
  function eligibleSites(kind) {
    return [...actions.territory].flatMap(([id, commands]) =>
      kind === 'commands' || commands.some(command => command.kind === kind) ? [id] : []);
  }
  function chooseTerritory(kind, sites) {
    if (inputBlocked() || territoryPicker.open) return;
    const state = currentState;
    const selected = inspectedCopy ? null : state.selectedSpaceId;
    if (sites.includes(selected) || sites.length === 1) {
      openTerritory(state, sites.includes(selected) ? selected : sites[0], kind);
      return;
    }
    document.getElementById('turn-action-title').textContent = TERRITORY_ACTIONS[kind];
    territoryPickerSite.replaceChildren(...sites.map(id => {
      const { element, level, creature } = state.territories[id];
      return new Option(`Space ${id} · ${element} · Level ${level} · ${cardsById[creature.instance.cardId].name}`, String(id));
    }));
    territoryPickerProceed.onclick = () => {
      const id = Number(territoryPickerSite.value);
      territoryPicker.close();
      openTerritory(state, id, kind);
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
    showAction(summonBtn, summon, () => openSummon(id));
    showAction(inspectorInvadeBtn, invade, () => openInvasion(id));
    showAction(inspectorCastBtn, spell?.ok, () => spellView.open(id));
    summonPanel.hidden = !(summon || invade || spell);
    summonNote.textContent = spell?.reason ?? '';
    summonNote.hidden = !summonNote.textContent;
    if (summon) {
      const { cost, discardCount, definition, spaceId, territory, price, entryStatusId, grantsQuickAction } = summon;
      const modifiers = cardPriceExplanation(price);
      const entryStatus = statusDefinition(entryStatusId);
      summonBtn.textContent = `Summon Creature · ${cost} C` + (discardCount ? ` + ${discardCount} discard${discardCount === 1 ? '' : 's'}` : '');
      summonNote.textContent = `${definition.name} claims space ${spaceId} (${territory.element}).` +
        (modifiers ? ` Printed ${price.printedCost} C · ${modifiers}.` : '') +
        (entryStatus ? ` Entry Status · ${entryStatus.name}.` : '') +
        (grantsQuickAction ? ' Quick action offers one immediate command here.' : '');
      summonNote.hidden = false;
    }
    if (invade) inspectorInvadeBtn.textContent = `Invade · ${invade.cost} C`;
    if (spell?.ok) inspectorCastBtn.textContent = `Cast Spell · ${spell.cost} C`;

    const drawId = actions.discard?.drawId;
    const canConfirm = drawId && canDiscard(state, 'player', id, drawId);
    discardPanel.hidden = !canConfirm;
    showAction(discardBtn, canConfirm, () =>
      confirmHandAction(state, id, () => session.confirmDiscard(id, drawId)));
    if (canConfirm) {
      const copy = state.participants.player.hand.find(copy => copy.instanceId === id);
      discardBtn.textContent = `Confirm Discard · ${cardsById[copy.cardId].name}`;
      discardNote.textContent = state.participants.player.hand.length - HAND_LIMIT > 1 ?
        'Discard this copy, then choose another.' : 'Discard this copy to return to six cards in hand.';
    }
  }
  function renderTurnActions(legalSpells) {
    const { roll, end, postMove, passSpell, passPostMove, discard, landing, quick } = actions;
    const canCast = legalSpells.size > 0;
    const canSummon = actions.summons.size > 0;
    showAction(rollBtn, roll, () => session.roll());
    showAction(endBtn, end, () => session.end());
    showAction(castBtn, canCast, () => spellView.open(), postMove || canCast);
    showAction(turnSummonBtn, canSummon, () => openSummon(), postMove || canSummon);
    passBtn.title = postMove ? 'Give up your remaining optional actions' : 'Proceed to movement';
    showAction(passBtn, passSpell || passPostMove, () => {
      if (postMove ? session.passPostMovement() : session.passSpell()) focusTurn();
    });
    showAction(turnInvadeBtn, actions.invasions.size > 0, () => openInvasion());
    showAction(turnTollBtn, landing, () => session.payToll(landing.landing));
    if (landing) turnTollBtn.textContent = landing.toll ? `Pay Toll · ${landing.toll} C` : 'Continue · No toll';
    showAction(turnDiscardBtn, discard, () => {
      showPlayerHand();
      (handsEl.querySelector('.hand-card[aria-pressed="true"]') ?? handsEl.querySelector('.hand-card'))?.focus();
    });
    showAction(quickBtn, quick && actions.territory.has(quick.spaceId), () => openTerritory(currentState, quick.spaceId, 'commands'));
    showAction(declineQuickBtn, quick, () => { if (session.declineQuickAction(quick)) focusTurn(); });
    for (const [kind, button] of Object.entries(territoryButtons)) {
      const sites = quick ? [] : eligibleSites(kind);
      showAction(button, sites.length > 0, () => chooseTerritory(kind, sites));
    }
    turnControls.hidden = !turnControls.querySelector('button:not([hidden])');
  }
  const viewButtons = [...document.querySelectorAll('[data-inspect-hand]')];
  for (const button of viewButtons) {
    button.onclick = () => {
      const { id, name, hand } = currentState.participants[button.dataset.inspectHand];
      cardViewer.open({ id, name, hand });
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
    panel.addEventListener('click', () => selectHand(id));
    panel.querySelector('.participant-details').addEventListener('click', event => {
      event.stopPropagation();
      if (!currentState || participantDialog.open) return;
      const info = renderParticipantDetails(participantDialog, currentState, id, cardsById);
      if (openPausedModal(participantDialog)) info.scrollTop = 0;
    });
  }
  const showPlayerHand = () => selectHand('player');
  const fastRival = () => fastRivalInput.checked || reducedMotion();
  const territoryCell = id => boardEl.querySelector(`[data-space-id="${id}"]`);
  territoryUpgradeView = createTerritoryUpgradeView(document.getElementById('territory-upgrade-notice'), {
    territoryCell, fastRival, reducedMotion,
  });
  setupView = createSetupView({ boardElement: boardEl, playCue: id => audio.playSfx(id),
    onCancel: () => { if (matchLaunch) returnToTitle(); } });
  const rollView = createDiceRollView(cardsById, { fastRival, reducedMotion, sfx: id => audio.playSfx(id) });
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
    const entries = state.log.slice(fresh ? state.log.length : presentedLogLength);
    presentedLogLength = state.log.length;
    if (reducedMotion()) return;
    for (const { creatureMovement: move } of entries) {
      if (!move?.retainsOrigin || move.source?.kind === 'spell') continue;
      const occupant = state.territories[move.destinationId].creature;
      if (occupant?.instance !== move.movingInstance) continue;
      const fast = move.activeTurnOwner === 'rival' && fastRival();
      for (const id of [move.originId, move.destinationId]) {
        pulseTerritory(boardEl.querySelector(`[data-space-id="${id}"]`), move.controller, fast);
      }
    }
  }
  const shuffleSample = new Uint32Array(1);
  const shuffleRng = () => crypto.getRandomValues(shuffleSample)[0] / 0x100000000;
  session = createSession({ decksById, cardsById, deckCardsById, shuffleRng, fastRival, reducedMotion, rollView, summonView, animateTokens: true, chunkRival: true,
    render(state, tokenPulse) {
    gameplayAudio.observeMovement(state, tokenPulse);
    // Move the token into view, but don't expose any new landing controls yet.
    if (tokenPulse?.stage === 'arrival') {
      turnControls.hidden = true;
      inspectorScroll.inert = handsEl.inert = true;
      renderBoard(boardEl, state, selectSpace, cardsById, tokenPulse);
      territoryUpgradeView.observe(state);
      return;
    }
    const fresh = matchId !== state.matchId;
    matchId = state.matchId;
    if (!state.setup || state.setup.status === 'finalized') gameplayAudio.observe(state);
    currentState = state;
    for (const button of viewButtons) button.disabled = !state.participants[button.dataset.inspectHand].hand.length;
    if (fresh || state.matchResult) {
      inspectedCopy = null;
      cardViewer.reset();
      summonCostView.reset();
    }
    if (concessionToken && concessionToken.matchId !== matchId) {
      concessionToken = null;
      concedeDialog.close();
    }
    if ((fresh || state.matchResult) && matchMenu.open) matchMenu.close();
    if ((fresh || state.matchResult) && participantDialog.open) participantDialog.close();
    if (resultDialog.open && !state.matchResult) resultDialog.close();
    if (territoryPicker.open) territoryPicker.close();
    commandsView.reset();
    renderBoard(boardEl, state, selectSpace, cardsById, tokenPulse);
    territoryUpgradeView.observe(state);
    presentBoardCreatureMovement(state, fresh);
    renderParticipantPanels(statusEl, state);
    renderMenuTurn(menuTurn, state);
    const presenting = session.isActionPresentationPending();
    inspectorScroll.inert = handsEl.inert = presenting;
    actions = playerTurnActions(state, cardsById, presenting);
    const legalSpells = new Set([...actions.spells].flatMap(([id, quote]) => quote.ok ? [id] : []));
    const summonable = new Set(actions.summons.keys());
    const publicHands = Object.values(state.participants).map(({ id, name, hand, drawPile }) => ({ id, name, hand, remaining: drawPile.length }));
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
    const handPrompt = actions.discard ?? (state.equipmentDecision?.actor === 'player' ? state.equipmentDecision : null) ??
      (actions.landing || summonable.size ? state.lastLanding : null) ?? (actions.passSpell ? state.phase : null);
    if (fresh || (handPrompt && handPrompt !== lastHandPrompt)) showPlayerHand();
    else updateHand();
    lastHandPrompt = handPrompt;
    renderHandActions();
    renderTurn(turnEl, state, actions);
    liquidationView.render(state);
    if (matchMenu.open) renderLog(logEl, state);
    spellView.render(state, legalSpells);
    renderTurnActions(legalSpells);
    directionView.render(state);
    combatView.render(state);
    exchangeView.render(state);
    if (!state.matchResult && rewardView.isOpen()) rewardView.reset();
    // Present each completed match once: rewards first (Player victories), then the result options.
    if (state.matchResult && presentedResultFor !== state.matchResult.matchId) {
      const result = state.matchResult;
      presentedResultFor = result.matchId;
      closeProfileDialogs();
      const showResult = () => {
        if (presentedResultFor !== result.matchId || resultDialog.open || gameScreen.hidden) return;
        renderMatchResult(resultDialog, result);
        resultDialog.showModal();
        document.getElementById('match-result-title').focus();
      };
      // Result phrase once per match ID (this block never re-runs for the same result).
      audio.playSfx(result.winner === 'player' ? 'victory' : result.winner ? 'defeat' : 'draw');
      if (matchProfileId && isRewardEligible(result)) {
        const profileId = matchProfileId;
        const claim = () => claimVictoryReward(profileId, result);
        rewardView.present(claim(), { retry: claim }).then(showResult);
      } else showResult();
    }
    if (!state.matchResult) presentedResultFor = null;
  } });
  commandsView = createTerritoryView(document.getElementById('territory-dialog'), session, cardsById, inspectorScroll, showBoardTargets);
  directionView = createMovementDirectionView(document.getElementById('movement-direction-dialog'), session, showBoardTargets);
  liquidationView = createLiquidationView(document.getElementById('liquidation-panel'), session, cardsById, endBtn);
  exchangeView = createExchangeView(document.getElementById('exchange-dialog'), session);
  combatView = createCombatView(document.getElementById('combat-dialog'), session, cardsById, {
    fastRival,
    focusLanding: focusTurn,
    schedule: (fn, ms) => setTimeout(session.guardWork(fn), ms),
    sfx: id => audio.playSfx(id),
  });
  spellView = createSpellView(document.getElementById('spell-dialog'), castBtn, passBtn,
    rollBtn, endBtn, session, cardsById, showPlayerHand, showBoardTargets, { inspectedId: playerSelection, focusTurn });
  const commandKind = document.getElementById('command-kind');
  commandKind.addEventListener('change', () => {
    if (commandKind.value === 'exchange') showPlayerHand();
  });
}
