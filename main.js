import { HAND_LIMIT, PHASES, canRoll, canEndTurn, canDiscard, checkCommandSite, checkSummon, checkSummonSite, canUseSpellPhase } from './rules.js';
import { createSession } from './session.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { createHandsView } from './hands-view.js';
import { createCardViewer } from './card-viewer.js';
import { createTerritoryView } from './territory-view.js';
import { createLiquidationView } from './liquidation-view.js';
import { createCombatView } from './combat-view.js';
import { createDiceRollView } from './dice-roll-view.js';
import { createMovementDirectionView } from './movement-direction-view.js';
import { createSummonView, pulseTerritory } from './summon-view.js';
import { createSummonCostView } from './deployment-cost-view.js';
import { cardPriceExplanation } from './card-price-view.js';
import { createSpellView } from './spell-view.js';
import { createExchangeView } from './exchange-view.js';
import { statusDefinition } from './shared-status.js';
import { renderBoard, renderParticipantPanels, renderParticipantDetails, renderStaticStatus, renderMenuTurn, renderInspector, renderTurn, renderLog, renderMatchResult } from './ui.js';

import { initializeProfile, loadProfile, saveProfile, validateProfile, rollRewardCards, grantVictoryReward, isRewardEligible } from './profile.js';
import { createRewardView } from './reward-view.js';
import { createCollectionView } from './collection-view.js';
import { createDeckEditor } from './deck-editor.js';
import { createDeckSelectView } from './deck-select-view.js';
import { resolveSelectedDeck } from './match-deck.js';
import { setAudioSettings } from './profile.js';
import { createAudioManager, unlockOnFirstGesture } from './audio.js';
import { createGameplayAudio } from './gameplay-audio.js';
import { createAudioSettingsView } from './audio-settings-view.js';
import { installUiSounds } from './ui-sounds.js';

// Keep native context menus for form controls while suppressing browser gestures on the game surface.
const nativeContextMenu = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [data-allow-browser-context-menu]';
document.addEventListener('contextmenu', event => {
  if (event.target instanceof Element && event.target.closest(nativeContextMenu)) return;
  event.preventDefault();
}, { capture: true });
document.addEventListener('dragstart', event => event.preventDefault(), { capture: true });

// Hidden local profile: created once and never overwritten. Matches read only a frozen copy of the selected deck's recipe.
let playerProfile = null;
let profilePersisted = false;
const profileReady = loadPlayableCatalog()
  .then(({ decksById }) => {
    const result = initializeProfile(decksById);
    playerProfile = result.profile;
    profilePersisted = result.persisted;
    if (!result.persisted) console.warn(`Player profile not saved (${result.status}).`, result.error ?? '');
  })
  .catch(error => console.warn('Player profile could not be initialized.', error));

// Card Collection reads the saved profile each time it opens; the unsaved fallback
// is used only when stored data is missing, unreadable or unavailable.
const collectionDialog = document.getElementById('collection-dialog');
const profileAccess = {
  async getProfile() {
    await profileReady;
    const saved = loadProfile();
    if (saved.status === 'loaded') return saved.profile;
    if (playerProfile) return playerProfile;
    throw new Error('No player profile');
  },
  // Deck editor saves. Stored data that became unreadable is never overwritten;
  // without usable storage, edits live only in the in-memory fallback profile.
  async persistProfile(profile) {
    await profileReady;
    if (!profilePersisted) return (playerProfile = validateProfile(profile));
    if (loadProfile().status !== 'loaded') throw new Error('the saved profile is unreadable, so it was left unchanged');
    return (playerProfile = saveProfile(profile));
  },
};
// One deck editor shared by Card Collection and Select Deck.
let sharedEditor = null;
async function getEditor() {
  sharedEditor ??= createDeckEditor(await loadDeckCards(), { ...profileAccess,
    onSaved: () => { audio.playSfx('deck_save'); profileChanged(); } });
  return sharedEditor;
}
const loadDeckCards = async () => (await loadPlayableCatalog()).deckCardsById;
const collectionView = createCollectionView(collectionDialog, {
  ...profileAccess, getEditor, loadCards: loadDeckCards,
});
const deckSelectView = createDeckSelectView({ ...profileAccess, getEditor, loadDeckCards,
  onChange: () => { audio.playSfx('deck_select'); profileChanged(); } });
const currentDeckName = document.getElementById('current-deck-name');
async function renderCurrentDeck() {
  try {
    const profile = await profileAccess.getProfile();
    currentDeckName.textContent = profile.decks[profile.selectedDeckId].name;
  } catch { currentDeckName.textContent = 'Unavailable'; }
}
function profileChanged() {
  renderCurrentDeck();
  // Clear a "can't start" explanation once the selected deck is playable again.
  if (playableCatalog && !deckProblemActions.hidden && resolveSelectedDeck(readProfileNow(), playableCatalog.deckCardsById).ok) {
    hideDeckProblem();
    startMessage.hidden = true;
  }
  collectionView.refresh();
  deckSelectView.refresh();
}
renderCurrentDeck();
document.getElementById('select-deck-btn').addEventListener('click', () => deckSelectView.open());
for (const button of document.querySelectorAll('[data-card-collection]')) {
  button.addEventListener('click', () => collectionView.open());
}
function closeProfileDialogs() {
  sharedEditor?.close();
  deckSelectView.close();
  collectionView.close();
}

const titleScreen = document.getElementById('title-screen');
const gameScreen = document.getElementById('game-screen');
const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const inspectorEl = document.getElementById('inspector');
const inspectorScroll = document.getElementById('inspector-scroll');
const turnEl = document.getElementById('turn-info');
const logEl = document.getElementById('log');
const rollBtn = document.getElementById('roll-btn');
const endBtn = document.getElementById('end-btn');
const quickBtn = document.getElementById('quick-command-btn');
const declineQuickBtn = document.getElementById('decline-quick-btn');
const playBtn = document.getElementById('play-btn');
const startMessage = document.getElementById('start-message');
const handsEl = document.getElementById('public-hands');
const handsView = createHandsView(handsEl, inspectorEl, document.getElementById('inspector-cost'));
const discardPanel = document.getElementById('discard-panel');
const discardBtn = document.getElementById('confirm-discard');
const discardNote = document.getElementById('discard-note');
const summonPanel = document.getElementById('summon-panel');
const summonBtn = document.getElementById('summon-btn');
const summonNote = document.getElementById('summon-note');
const summonCostView = createSummonCostView(document.getElementById('summon-cost-dialog'));

function confirmHandAction(state, instanceId, confirm) {
  // Keep the session's existing confirmation guard without changing match state on inspection.
  if (state.selectedInstanceId !== instanceId) session.inspectCard(instanceId);
  return confirm();
}

function renderSummon(state, cardsById, site, legalIds, selectedId) {
  summonPanel.hidden = !site.ok;
  summonBtn.hidden = true;
  summonBtn.disabled = true;
  summonBtn.onclick = null;
  if (!site.ok) {
    summonNote.textContent = '';
    return;
  }
  const quote = checkSummon(state, 'player', selectedId, cardsById);
  summonBtn.textContent = quote.ok ? `Summon · ${quote.cost} C` : 'Summon';
  if (quote.ok) {
    const extra = quote.discardCount;
    const modifiers = cardPriceExplanation(quote.price);
    const entryStatus = statusDefinition(quote.entryStatusId);
    summonNote.textContent = `${quote.definition.name} claims space ${site.spaceId} (${site.territory.element}).` +
      (extra ? ` Discard ${extra} other hand ${extra === 1 ? 'card' : 'cards'}.` : '') +
      (modifiers ? ` Printed ${quote.price.printedCost} C · ${modifiers}.` : '') +
      (entryStatus ? ` Entry Status · ${entryStatus.name}.` : '') +
      (quote.grantsQuickAction ? ' Quick action offers one immediate command here.' : '');
    if (extra) summonBtn.textContent += ` + ${extra} discard${extra === 1 ? '' : 's'}`;
    summonBtn.hidden = false;
    summonBtn.disabled = false;
    summonBtn.onclick = () => {
      const confirm = (ids, approved = quote) => confirmHandAction(state, selectedId,
        () => session.summon(selectedId, site.spaceId, ids, approved));
      if (extra) {
        summonCostView.open(quote, state.participants.player.hand, cardsById,
          ids => checkSummon(state, 'player', selectedId, cardsById, ids), confirm);
      } else {
        inspectorScroll.focus({ preventScroll: true });
        if (!confirm()) summonNote.textContent = 'The summon changed. Review the creature and its cost again.';
      }
    };
  } else {
    summonNote.textContent = selectedId ? quote.reason : legalIds.size
      ? 'Click a marked creature to select it, or End Turn to pass.'
      : 'No legal summon. You can end your turn.';
  }
}
let session;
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
  if (dialog.open || !session?.pauseForMenu()) return false;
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
// Rematch re-reads the selected deck so it always gets a fresh match copy.
document.getElementById('result-restart').onclick = () => { if (resultDialog.open) startMatch(); };
document.getElementById('result-title-btn').onclick = () => {
  if (!resultDialog.open) return;
  session.stop();
  concessionToken = null;
  gameScreen.hidden = true;
  titleScreen.hidden = false;
  resultDialog.close();
  audio.playMusic('bgm.title');
  playBtn.focus();
};

// ---- Audio (presentation only; never awaited by gameplay) ----
const audio = createAudioManager();
audio.preload();
unlockOnFirstGesture(audio);
audio.playMusic('bgm.title');
const uiSounds = installUiSounds(audio);
// Attempt music on load (after saved volume/mute apply); if the browser blocks it, the first gesture starts it.
profileReady.then(() => audio.applySettings(readProfileNow()?.audioSettings)).finally(() => audio.tryAutoplay());
let audioSaveChain = Promise.resolve();
// Serialized so rapid changes never interleave read-modify-write cycles. Shared by
// Audio Settings and the Match Menu Sound modal (one audio manager, one profile field).
const persistAudioSettings = settings => (audioSaveChain = audioSaveChain.catch(() => {}).then(async () => {
  const latest = await profileAccess.getProfile();
  await profileAccess.persistProfile(setAudioSettings(latest, settings));
}));
const audioSettingsView = createAudioSettingsView({
  dialog: document.getElementById('audio-dialog'),
  manager: audio,
  persist: persistAudioSettings,
});
for (const opener of document.querySelectorAll('[data-audio-settings]')) {
  opener.addEventListener('click', () => audioSettingsView.open());
}

for (const opener of document.querySelectorAll('[data-reference-dialog]')) {
  opener.addEventListener('click', () => document.getElementById(opener.dataset.referenceDialog).showModal());
}
const fastRivalInput = document.getElementById('fast-rival');
const titleFastRival = document.getElementById('title-fast-rival');
fastRivalInput.addEventListener('change', () => { titleFastRival.checked = fastRivalInput.checked; });
titleFastRival.addEventListener('change', () => { fastRivalInput.checked = titleFastRival.checked; });

rollBtn.addEventListener('click', () => session?.roll());
endBtn.addEventListener('click', () => session?.end());

// ---- Selected deck → match deck ----
let playableCatalog = null;
const deckProblemActions = document.getElementById('deck-problem-actions');
const deckProblemEdit = document.getElementById('deck-problem-edit');
function readProfileNow() {
  const saved = loadProfile();
  return saved.status === 'loaded' ? saved.profile : playerProfile;
}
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
/** Validate the selected deck and start a fresh match with a copy of it. Synchronous once loaded. */
function startMatch() {
  const result = resolveSelectedDeck(readProfileNow(), playableCatalog.deckCardsById);
  if (!result.ok) {
    // Never initialize a match from an invalid deck; return to the title with an explanation.
    session?.stop();
    concessionToken = null;
    closeProfileDialogs();
    if (resultDialog.open) resultDialog.close();
    gameScreen.hidden = true;
    titleScreen.hidden = false;
    audio.playMusic('bgm.title');
    showDeckProblem(result);
    return false;
  }
  hideDeckProblem();
  audio.playMusic('bgm.match'); // same track on Rematch/Restart: keeps playing, never stacks
  session.start({ playerDeck: result.deck });
  return true;
}
// ---- Victory rewards ----
// One claim per match ID per page; the profile's matchRewards record also makes
// the grant idempotent across refreshes and repeated result handling.
const rewardClaims = new Map();
function claimVictoryReward(matchId) {
  if (!rewardClaims.has(matchId)) {
    rewardClaims.set(matchId, (async () => {
      const latest = readProfileNow();
      if (!latest) throw new Error('No player profile is available.');
      const result = grantVictoryReward(latest, matchId, rollRewardCards(playableCatalog.rewardCardIds));
      if (result.granted) {
        await profileAccess.persistProfile(result.profile);
        profileChanged();
      }
      return { cards: result.cards, already: !result.granted };
    })());
    // A failed save may be retried by a later presentation of the same match.
    rewardClaims.get(matchId).catch(() => rewardClaims.delete(matchId));
  }
  return rewardClaims.get(matchId);
}
const isRewardedVictory = isRewardEligible;

document.getElementById('deck-problem-select').addEventListener('click', () => deckSelectView.open());
deckProblemEdit.addEventListener('click', async () => {
  try { await (await getEditor()).open(deckProblemEdit.dataset.deckId); }
  catch (error) { startMessage.textContent = `Deck editor unavailable: ${error.message}`; }
});

playBtn.addEventListener('click', async () => {
  if (titleScreen.hidden || playBtn.disabled) return;
  playBtn.disabled = true;
  playBtn.textContent = 'Loading decks…';
  startMessage.hidden = true;
  hideDeckProblem();
  try {
    await profileReady;
    playableCatalog = await loadPlayableCatalog();
    if (!readProfileNow()) throw new Error('No player profile is available.');
    if (!session) setupSession(playableCatalog);
  } catch (error) {
    startMessage.textContent = `Could not start the match. Select Play Match to retry. ${error.message}`;
    startMessage.hidden = false;
    return;
  } finally {
    playBtn.disabled = false;
    playBtn.textContent = 'Play Match';
  }
  // A reference may have opened while the fixed decks were loading.
  closeProfileDialogs();
  for (const id of ['rules-dialog', 'settings-dialog', 'audio-dialog']) {
    const dialog = document.getElementById(id);
    if (dialog.open) dialog.close();
  }
  const check = resolveSelectedDeck(readProfileNow(), playableCatalog.deckCardsById);
  if (!check.ok) { showDeckProblem(check); return; }
  titleScreen.hidden = true;
  gameScreen.hidden = false;
  startMatch();
});

// Build the views once so restarting never stacks listeners on shared dialogs.
function setupSession({ cardsById, decksById }) {
  let commandsView, liquidationView, combatView, spellView, exchangeView, directionView;
  let matchId, lastHandPrompt = null, selectedHand = 'player';
  let presentedLogLength = 0;
  // The highlighted creature is the UI selection; browsing the viewer never changes it.
  let inspectedCopy = null;
  let updateHand = () => {};
  const cardViewer = createCardViewer(cardsById, { openModal: openPausedModal, closeModal: closePausedModal });
  const rewardView = createRewardView(cardsById, { sfx: id => audio.playSfx(id) });
  let presentedResultFor = null;
  const gameplayAudio = createGameplayAudio(audio);
  function renderInspection(state, publicHands) {
    const owner = publicHands.find(hand => hand.id === inspectedCopy?.ownerId);
    if (handsView.inspect(owner ? [owner] : [], cardsById, inspectedCopy?.instanceId, state)) return;
    inspectedCopy = null;
    renderInspector(inspectorEl, state, cardsById, commandsView.open);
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
  const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const fastRival = () => fastRivalInput.checked || reducedMotion();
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
    territoryCell: id => boardEl.querySelector(`[data-space-id="${id}"]`),
    participantToken: id => boardEl.querySelector(`.token[data-participant="${id}"]`),
    boardCenter: () => boardEl.querySelector('.center'),
  });
  function selectSpace(id) {
    if (session.isTokenPulsing()) return;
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
  session = createSession({ decksById, cardsById, fastRival, reducedMotion, rollView, summonView, animateTokens: true, chunkRival: true,
    render(state, tokenPulse) {
    gameplayAudio.observeMovement(state, tokenPulse);
    // Move the token into view, but don't expose any new landing controls yet.
    if (tokenPulse?.stage === 'arrival') {
      renderBoard(boardEl, state, selectSpace, cardsById, tokenPulse);
      return;
    }
    const fresh = matchId !== state.matchId;
    matchId = state.matchId;
    gameplayAudio.observe(state);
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
    commandsView.reset();
    renderBoard(boardEl, state, selectSpace, cardsById, tokenPulse);
    presentBoardCreatureMovement(state, fresh);
    renderParticipantPanels(statusEl, state);
    renderMenuTurn(menuTurn, state);
    const site = checkSummonSite(state, 'player');
    const legalIds = new Set();
    if (site.ok) for (const { instanceId } of state.participants.player.hand) {
      if (checkSummon(state, 'player', instanceId, cardsById).ok) legalIds.add(instanceId);
    }
    const publicHands = Object.values(state.participants).map(({ id, name, hand, drawPile }) => ({ id, name, hand, remaining: drawPile.length }));
    const prompt = state.pendingDiscard?.actor === 'player' ? state.pendingDiscard : null;
    const selection = prompt ? { mode: 'discard', onSelect(id) {
      inspectedCopy = { ownerId: 'player', instanceId: id };
      inspectorScroll.scrollTop = 0;
      session.inspectCard(id);
    } } : null;
    function renderCardActions() {
      const selectedCopy = inspectedCopy?.ownerId === 'player'
        ? state.participants.player.hand.find(copy => copy.instanceId === inspectedCopy.instanceId) : null;
      const creatureSelected = selectedCopy && cardsById[selectedCopy.cardId].kind === 'creature';
      renderSummon(state, cardsById, site, legalIds, creatureSelected ? selectedCopy.instanceId : null);
      const drawId = prompt?.drawId ?? null;
      const selectedId = selectedCopy && (creatureSelected || selectedCopy.instanceId === state.selectedInstanceId)
        ? selectedCopy.instanceId : null;
      discardPanel.hidden = drawId === null;
      discardBtn.disabled = !canDiscard(state, 'player', selectedId, drawId);
      discardBtn.textContent = discardBtn.disabled ? 'Confirm discard' : `Confirm discard · ${cardsById[selectedCopy.cardId].name}`;
      const remaining = state.participants.player.hand.length - HAND_LIMIT;
      discardNote.textContent = remaining > 1 ?
        (discardBtn.disabled ? `Choose a card to discard. ${remaining} discards are required.` : `Discard this copy, then choose another.`) :
        (discardBtn.disabled ? 'Choose a card to return to six cards in hand.' : 'Discard this copy to return to six cards in hand.');
      discardBtn.onclick = discardBtn.disabled ? null : () =>
        confirmHandAction(state, selectedId, () => session.confirmDiscard(selectedId, drawId));
    }
    renderInspection(state, publicHands);
    updateHand = () => {
      const owner = publicHands.find(p => p.id === selectedHand);
      const inspectedId = inspectedCopy?.ownerId === owner.id ? inspectedCopy.instanceId : null;
      handsView.show(owner, cardsById, state.selectedInstanceId, id => {
        if (session.isTokenPulsing()) return;
        if (id === inspectedId) {
          cardViewer.open(owner, id);
          return;
        }
        inspectedCopy = { ownerId: owner.id, instanceId: id };
        inspectorScroll.scrollTop = 0;
        renderInspection(state, publicHands);
        updateHand();
        renderCardActions();
      }, legalIds, selection, inspectedId);
    };
    const handPrompt = prompt ?? (state.equipmentDecision?.actor === 'player' ? state.equipmentDecision : null) ??
      (state.activeParticipant === 'player' && (state.phase === PHASES.LANDING_DECISION || legalIds.size) ? state.lastLanding : null) ??
      (canUseSpellPhase(state, 'player') ? 'spell' : null);
    if (fresh || (handPrompt && handPrompt !== lastHandPrompt)) showPlayerHand();
    else updateHand();
    lastHandPrompt = handPrompt;
    renderCardActions();
    renderTurn(turnEl, state);
    liquidationView.render(state);
    if (matchMenu.open) renderLog(logEl, state);
    rollBtn.disabled = !canRoll(state, 'player');
    endBtn.disabled = !canEndTurn(state, 'player');
    spellView.render(state);
    const quick = state.quickAction?.actor === 'player' ? state.quickAction : null;
    const quickReady = quick && !state.combatResult && !state.pendingDiscard && state.phase === PHASES.LANDING;
    quickBtn.hidden = declineQuickBtn.hidden = !quickReady;
    if (quickReady) {
      rollBtn.hidden = endBtn.hidden = true;
      const commandSite = checkCommandSite(state, 'player', quick.spaceId);
      quickBtn.disabled = !commandSite.ok;
      quickBtn.title = commandSite.reason ?? '';
      quickBtn.onclick = () => {
        selectSpace(quick.spaceId);
        commandsView.open(currentState, quick.spaceId);
      };
      declineQuickBtn.onclick = () => { if (session.declineQuickAction(quick)) endBtn.focus(); };
    } else {
      quickBtn.onclick = declineQuickBtn.onclick = null;
    }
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
      // Reward open follows the victory phrase's main chord (~1.1 s in).
      if (isRewardedVictory(result)) rewardView.present(claimVictoryReward(result.matchId), { soundDelayMs: 1100 }).then(showResult);
      else showResult();
    }
    if (!state.matchResult) presentedResultFor = null;
  } });
  commandsView = createTerritoryView(document.getElementById('territory-dialog'), session, cardsById, inspectorScroll, showBoardTargets);
  directionView = createMovementDirectionView(document.getElementById('movement-direction-dialog'), session, showBoardTargets);
  liquidationView = createLiquidationView(document.getElementById('liquidation-panel'), session, cardsById, endBtn);
  exchangeView = createExchangeView(document.getElementById('exchange-dialog'), session);
  combatView = createCombatView(document.getElementById('combat-dialog'), session, cardsById, {
    fastRival,
    schedule: (fn, ms) => setTimeout(session.guardWork(fn), ms),
    sfx: id => audio.playSfx(id),
  });
  spellView = createSpellView(document.getElementById('spell-dialog'), document.getElementById('spells-btn'),
    document.getElementById('pass-spells-btn'), rollBtn, endBtn, session, cardsById, showPlayerHand, showBoardTargets);
  const commandKind = document.getElementById('command-kind');
  commandKind.addEventListener('change', () => {
    if (commandKind.value === 'exchange') showPlayerHand();
  });
}

function fitStage() {
  // Title stage only (the match screen is a responsive CSS layout). Pure presentation:
  // resizing/rotating never touches session state.
  const stage = document.getElementById('stage');
  const portrait = portraitQuery.matches;
  stage.classList.toggle('portrait-stage', portrait);
  const [w, h] = portrait ? [1080, 1920] : [1920, 1080];
  const scale = Math.min(window.innerWidth / w, window.innerHeight / h);
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}
const portraitQuery = window.matchMedia('(orientation: portrait)');
portraitQuery.addEventListener?.('change', fitStage);
window.addEventListener('resize', fitStage);
window.addEventListener('orientationchange', fitStage);
fitStage();
