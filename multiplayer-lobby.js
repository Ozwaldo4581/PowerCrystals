import { summarizeDecks } from './deck-select-view.js';
import { DEFAULT_VICTORY_TARGET, VICTORY_TARGETS, isVictoryTarget, victoryTarget } from './config.js';
import './multiplayer-lobby.css';

const sameRecipe = (first, second) => Boolean(first && second &&
  Object.keys(first).length === Object.keys(second).length &&
  Object.entries(first).every(([id, quantity]) => second[id] === quantity));
const targetChangedMessage = 'The victory target changed. Review it before confirming readiness.';

export function createMultiplayerLobby({ transport, getProfile, catalog, onReturn }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'multiplayer-lobby';
  dialog.className = 'match-dialog multiplayer-lobby';
  dialog.setAttribute('aria-labelledby', 'multiplayer-title');
  dialog.innerHTML = `
    <h2 id="multiplayer-title">Multiplayer</h2>
    <p id="multiplayer-status" role="status" class="multiplayer-status"></p>
    <section id="multiplayer-reward-recovery" aria-label="Match reward recovery" hidden>
      <p id="multiplayer-reward-status" role="status"></p>
      <div class="multiplayer-footer"><button id="multiplayer-retry-rewards" class="deck-control" type="button">Retry</button></div>
    </section>
    <section id="multiplayer-entry" aria-label="Private rooms">
      <button id="multiplayer-create" class="deck-control multiplayer-primary" type="button">Create Room</button>
      <form id="multiplayer-join-form" class="multiplayer-join-form">
        <label for="multiplayer-join-code">Invitation code</label>
        <div class="multiplayer-inline">
          <input id="multiplayer-join-code" name="roomCode" required maxlength="36" autocomplete="off" autocapitalize="characters" spellcheck="false">
          <button id="multiplayer-join" class="deck-control" type="submit">Join Room</button>
        </div>
      </form>
    </section>
    <section id="multiplayer-room" aria-label="Private room" hidden>
      <label for="multiplayer-invite-code">Invitation code</label>
      <div class="multiplayer-inline">
        <input id="multiplayer-invite-code" readonly>
        <button id="multiplayer-copy" class="deck-control" type="button">Copy Invitation Code</button>
      </div>
      <dl class="multiplayer-seats">
        <div><dt>You</dt><dd id="multiplayer-you"></dd></div>
        <div><dt>Opponent</dt><dd id="multiplayer-opponent"></dd></div>
      </dl>
      <label for="multiplayer-victory-target">Victory target</label>
      <select id="multiplayer-victory-target" class="deck-control" aria-describedby="multiplayer-target-detail">
        ${VICTORY_TARGETS.map(target => `<option value="${target}">${target.toLocaleString('en-US')} C</option>`).join('')}
      </select>
      <p id="multiplayer-target-detail">Total Power required when you reach or pass Base.</p>
      <label for="multiplayer-saved-deck">Saved deck</label>
      <select id="multiplayer-saved-deck" class="deck-control" aria-describedby="multiplayer-deck-legality"></select>
      <p id="multiplayer-deck-legality"></p>
      <button id="multiplayer-ready" class="deck-control multiplayer-primary" type="button">Ready</button>
    </section>
    <section id="multiplayer-confirm" class="multiplayer-confirm" aria-labelledby="multiplayer-confirm-title" hidden>
      <h3 id="multiplayer-confirm-title">Leave and close this room?</h3>
      <p id="multiplayer-confirm-message"></p>
      <div class="multiplayer-footer">
        <button id="multiplayer-stay" class="deck-control" type="button">Stay</button>
        <button id="multiplayer-close-room" class="deck-control" type="button">Close Room</button>
      </div>
    </section>
    <footer class="multiplayer-footer">
      <button id="multiplayer-reconnect" class="deck-control" type="button">Reconnect</button>
      <button id="multiplayer-leave" class="deck-control" type="button" hidden>Leave Room</button>
      <button id="multiplayer-return" class="deck-control" type="button">Return to Main Menu</button>
    </footer>`;
  document.body.append(dialog);

  const element = id => dialog.querySelector(`#multiplayer-${id}`);
  const entry = element('entry');
  const roomPanel = element('room');
  const title = element('title');
  const create = element('create');
  const join = element('join');
  const joinCode = element('join-code');
  const invite = element('invite-code');
  const reconnect = element('reconnect');
  const leave = element('leave');
  const confirm = element('confirm');
  const stay = element('stay');
  const targetPicker = element('victory-target');
  const deckPicker = element('saved-deck');
  const ready = element('ready');
  const rewardRecovery = element('reward-recovery');
  const retryRewards = element('retry-rewards');
  const closeRoom = element('close-room');
  const updateStatus = element('status');
  const deckLegality = element('deck-legality');

  let connection = transport.state;
  let profile;
  let decks = [];
  let selectedId = '';
  let optionsKey;
  let profilePending = false;
  let generation = 0;
  let resumeReady = null;
  let localMessage = '';

  function chooseLocalDeck(room, preserveSelection) {
    if (preserveSelection && decks.some(deck => deck.id === selectedId && deck.legal)) return;
    const legal = decks.filter(deck => deck.legal);
    selectedId = legal.find(deck => sameRecipe(profile.decks[deck.id].cards, room?.selectedRecipe))?.id ??
      legal.find(deck => deck.selected)?.id ?? legal[0]?.id ?? '';
  }

  function renderDeckOptions() {
    const key = JSON.stringify(decks.map(({ id, name, legal, legality }) => [id, name, legal, legality]));
    if (key !== optionsKey) {
      optionsKey = key;
      const options = decks.map(deck => {
        const option = new Option(deck.legal ? deck.name : `${deck.name} · ${deck.legality}`, deck.id);
        option.disabled = !deck.legal;
        return option;
      });
      if (!decks.some(deck => deck.legal)) options.unshift(new Option('No legal saved decks', ''));
      deckPicker.replaceChildren(...options);
    }
    deckPicker.value = selectedId;
  }

  function render(next = connection) {
    const previousRoomCode = connection?.room?.roomCode;
    connection = next;
    if (!dialog.open || !connection) return;
    const { room, seat, roomCode, status, error, canReconnect, storageAvailable, rewardIssue, rewardPractice, readyInFlight } = connection;
    const connected = status === 'connected';
    const busy = status === 'connecting' || status === 'reconnecting';
    const seating = room?.seats.find(candidate => candidate.seat === seat);
    const opponent = room?.seats.find(candidate => candidate.seat !== seat);
    const rematch = room?.lifecycle === 'complete';
    const recoveryOnly = room?.lifecycle === 'closed';
    const hasRoom = Boolean(room && (room.lifecycle === 'lobby' || rematch));
    const canForget = Boolean(roomCode && (recoveryOnly || canReconnect));
    if (previousRoomCode !== room?.roomCode) {
      localMessage = '';
      resumeReady = null;
      confirm.hidden = true;
      chooseLocalDeck(room, false);
    }
    entry.hidden = hasRoom || recoveryOnly;
    roomPanel.hidden = !hasRoom;
    title.textContent = recoveryOnly ? 'Match Reward Recovery' : rematch ? 'Rematch' : 'Multiplayer';
    create.disabled = join.disabled = joinCode.disabled = busy || connected || canReconnect;
    reconnect.disabled = !canReconnect || busy || connected;
    reconnect.hidden = connected;
    leave.hidden = !(canForget || (hasRoom && connected));
    leave.disabled = canForget && rewardIssue?.status === 'saving';
    leave.textContent = canForget ? 'Forget Room' : 'Leave Room';
    if (leave.hidden) confirm.hidden = true;
    element('confirm-title').textContent = canForget ? 'Forget this saved room?' : 'Leave and close this room?';
    element('confirm-message').textContent = canForget ?
      'This removes your saved seat. This browser will stop recovering any unsaved rewards for the room.' :
      'This closes the room for play. Pending match rewards stay recoverable until the room expires.';
    closeRoom.textContent = canForget ? 'Forget Room and Unsaved Rewards' : 'Close Room';
    closeRoom.disabled = leave.disabled;
    rewardRecovery.hidden = !rewardIssue;
    retryRewards.hidden = rewardIssue?.status !== 'failed';
    element('reward-status').textContent = rewardIssue?.status === 'saving' ? 'Saving match rewards…' :
      rewardIssue?.status === 'failed' ? 'Match rewards could not be saved. Choose Retry to try again.' : rewardIssue?.message ?? '';
    if (hasRoom) {
      invite.value = room.roomCode;
      element('you').textContent = `Player ${seat} · ${seating?.ready ? 'Ready' : 'Not ready'}`;
      element('opponent').textContent = !opponent?.claimed ? 'Waiting to join' : !opponent.connected ? 'Disconnected' :
        opponent.ready ? 'Connected · Ready' : 'Connected · Not ready';
      const hasRoomTarget = isVictoryTarget(room.victoryTarget);
      targetPicker.value = hasRoomTarget ? room.victoryTarget : rematch ? victoryTarget(room.match.state) : DEFAULT_VICTORY_TARGET;
      targetPicker.disabled = seat !== 1 || !connected || readyInFlight || !hasRoomTarget;
      renderDeckOptions();
      const selection = decks.find(deck => deck.id === selectedId);
      const legal = Boolean(selection?.legal);
      const same = legal && sameRecipe(profile.decks[selectedId].cards, room.selectedRecipe);
      deckPicker.disabled = !connected || profilePending || readyInFlight || !decks.some(deck => deck.legal);
      deckLegality.textContent = profilePending ? 'Checking your saved decks…' : legal ? 'Legal · 50 cards' :
        'Open Manage Decks from the main menu to prepare a legal 50-card deck.';
      ready.textContent = seating?.ready && same ? 'Set Not Ready' : rematch ? 'Ready for Rematch' : 'Ready';
      if (resumeReady && (error || resumeReady.target !== room.victoryTarget)) {
        resumeReady = null;
        if (!error) localMessage = targetChangedMessage;
      }
      ready.disabled = !legal || !connected || profilePending || readyInFlight || Boolean(resumeReady);
      if (resumeReady && connected && sameRecipe(room.selectedRecipe, resumeReady.recipe)) {
        resumeReady = null;
        void setReady(true);
      }
    }
    updateStatus.textContent = error || localMessage || (busy ? 'Connecting to the room…' : status === 'closed' ? 'This room is closed.' :
      recoveryOnly ? 'This room is closed for play. You can still recover pending rewards.' :
      !connected && roomCode ? 'Reconnect to return to your saved seat.' :
      rewardPractice && hasRoom ? 'Read-only practice. This match will have no persistent rewards for this seat.' :
      storageAvailable === false && hasRoom ? 'Browser storage is unavailable. Keep this tab open to preserve your seat.' :
      seating?.ready && !opponent?.ready ? 'Waiting for your opponent to become ready.' :
      !hasRoom ? 'Create a private room or join a friend with their invitation code.' : '');
  }

  async function refreshProfile(request = generation) {
    profilePending = true;
    render();
    try {
      const result = await getProfile();
      if (request !== generation) return false;
      profile = result && Object.hasOwn(result, 'profile') ? result.profile : result;
      decks = profile ? summarizeDecks(profile, catalog.deckCardsById) : [];
      return Boolean(profile);
    } catch {
      if (request !== generation) return false;
      profile = null;
      decks = [];
      localMessage = 'Your saved decks could not be loaded.';
      return false;
    } finally {
      if (request === generation) {
        profilePending = false;
        chooseLocalDeck(connection?.room, true);
        render();
      }
    }
  }

  function setReady(value) {
    if (connection.room?.lifecycle === 'complete') return transport.rematch(value, profile?.profileId);
    return transport.ready(value, profile?.profileId);
  }

  async function submitDeck(makeReady) {
    const requested = selectedId;
    const roomCode = connection?.room?.roomCode;
    const target = connection?.room?.victoryTarget;
    const request = generation;
    localMessage = '';
    const loaded = await refreshProfile(request);
    if (request !== generation || roomCode !== connection?.room?.roomCode || connection.status !== 'connected') return;
    if (makeReady && target !== connection.room.victoryTarget) {
      localMessage = targetChangedMessage;
      render();
      return;
    }
    if (!loaded || requested !== selectedId || !decks.some(deck => deck.id === requested && deck.legal)) {
      localMessage = 'That deck is unavailable or no longer legal. Choose another saved deck.';
      render();
      return;
    }
    const recipe = profile.decks[requested].cards;
    if (sameRecipe(recipe, connection.room.selectedRecipe)) {
      if (makeReady) {
        const seat = connection.room.seats.find(candidate => candidate.seat === connection.seat);
        void setReady(!seat.ready);
      }
      return;
    }
    resumeReady = makeReady ? { recipe, target } : null;
    if (!transport.chooseDeck(recipe)) {
      resumeReady = null;
      localMessage = 'The room could not receive your deck. Try again when connected.';
    }
    render();
  }

  function returnToTitle() {
    close();
    onReturn();
  }

  function close() {
    generation += 1;
    resumeReady = null;
    profilePending = false;
    confirm.hidden = true;
    if (dialog.open) dialog.close();
  }

  create.onclick = () => { localMessage = ''; void transport.create(); };
  element('join-form').onsubmit = event => {
    event.preventDefault();
    localMessage = '';
    void transport.join(joinCode.value);
  };
  reconnect.onclick = () => { localMessage = ''; transport.reconnect(); };
  element('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(invite.value);
      localMessage = 'Invitation code copied.';
    } catch {
      invite.focus();
      invite.select();
      localMessage = 'The code is selected. Copy it to share your invitation.';
    }
    render();
  };
  targetPicker.onchange = () => {
    localMessage = '';
    if (!transport.setVictoryTarget(Number(targetPicker.value))) {
      localMessage = 'The room could not receive the victory target. Try again when connected.';
      render();
    }
  };
  deckPicker.onchange = () => { selectedId = deckPicker.value; void submitDeck(false); };
  ready.onclick = () => { void submitDeck(true); };
  retryRewards.onclick = () => transport.retryRewards();
  leave.onclick = () => { confirm.hidden = false; stay.focus(); };
  stay.onclick = () => { confirm.hidden = true; leave.focus(); };
  closeRoom.onclick = () => {
    confirm.hidden = true;
    if (connection.room?.lifecycle === 'closed' || connection.canReconnect) transport.forgetRoom();
    else transport.leave();
  };
  element('return').onclick = returnToTitle;
  dialog.oncancel = event => {
    event.preventDefault();
    if (!confirm.hidden) stay.click();
    else returnToTitle();
  };

  return {
    open() {
      if (dialog.open) return;
      generation += 1;
      localMessage = '';
      dialog.showModal();
      render(transport.state);
      void refreshProfile();
    },
    close,
    render,
  };
}
