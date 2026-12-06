import { summarizeDecks } from './deck-select-view.js';
import './multiplayer-lobby.css';

const sameRecipe = (first, second) => Boolean(first && second &&
  Object.keys(first).length === Object.keys(second).length &&
  Object.entries(first).every(([id, quantity]) => second[id] === quantity));

export function createMultiplayerLobby({ transport, getProfile, catalog, onReturn }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'multiplayer-lobby';
  dialog.className = 'match-dialog multiplayer-lobby';
  dialog.setAttribute('aria-labelledby', 'multiplayer-title');
  dialog.innerHTML = `
    <h2 id="multiplayer-title">Multiplayer</h2>
    <p id="multiplayer-status" role="status" class="multiplayer-status"></p>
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
      <label for="multiplayer-saved-deck">Saved deck</label>
      <select id="multiplayer-saved-deck" class="deck-control" aria-describedby="multiplayer-deck-legality"></select>
      <p id="multiplayer-deck-legality"></p>
      <button id="multiplayer-ready" class="deck-control multiplayer-primary" type="button">Ready</button>
    </section>
    <section id="multiplayer-confirm" class="multiplayer-confirm" aria-labelledby="multiplayer-confirm-title" hidden>
      <h3 id="multiplayer-confirm-title">Leave and close this room?</h3>
      <p>Both seats will lose access to this invitation.</p>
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
  const deckPicker = element('saved-deck');
  const ready = element('ready');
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
    const { room, seat, roomCode, status, error, canReconnect, storageAvailable } = connection;
    const connected = status === 'connected';
    const busy = status === 'connecting' || status === 'reconnecting';
    const seating = room?.seats.find(candidate => candidate.seat === seat);
    const opponent = room?.seats.find(candidate => candidate.seat !== seat);
    const rematch = room?.lifecycle === 'complete';
    const hasRoom = Boolean(room && room.lifecycle !== 'active');
    if (previousRoomCode !== room?.roomCode) {
      localMessage = '';
      resumeReady = null;
      confirm.hidden = true;
      chooseLocalDeck(room, false);
    }
    entry.hidden = hasRoom;
    roomPanel.hidden = !hasRoom;
    title.textContent = rematch ? 'Rematch' : 'Multiplayer';
    create.disabled = join.disabled = joinCode.disabled = busy || connected || canReconnect;
    reconnect.disabled = !canReconnect || busy || connected;
    reconnect.hidden = connected;
    leave.hidden = !hasRoom || !connected;
    if (!hasRoom || !connected) confirm.hidden = true;
    if (hasRoom) {
      invite.value = room.roomCode;
      element('you').textContent = `Player ${seat} · ${seating?.ready ? 'Ready' : 'Not ready'}`;
      element('opponent').textContent = !opponent?.claimed ? 'Waiting to join' : !opponent.connected ? 'Disconnected' :
        opponent.ready ? 'Connected · Ready' : 'Connected · Not ready';
      renderDeckOptions();
      const selection = decks.find(deck => deck.id === selectedId);
      const legal = Boolean(selection?.legal);
      const same = legal && sameRecipe(profile.decks[selectedId].cards, room.selectedRecipe);
      deckPicker.disabled = !connected || profilePending || !decks.some(deck => deck.legal);
      deckLegality.textContent = profilePending ? 'Checking your saved decks…' : legal ? 'Legal · 50 cards' :
        'Open Manage Decks from the main menu to prepare a legal 50-card deck.';
      ready.textContent = seating?.ready && same ? 'Set Not Ready' : rematch ? 'Ready for Rematch' : 'Ready';
      if (resumeReady && next.error) resumeReady = null;
      ready.disabled = !legal || !connected || profilePending || Boolean(resumeReady);
      if (resumeReady && connected && sameRecipe(room.selectedRecipe, resumeReady)) {
        resumeReady = null;
        setReady(true);
      }
    }
    updateStatus.textContent = error || localMessage || (busy ? 'Connecting to the room…' : status === 'closed' ? 'This room is closed.' :
      !connected && roomCode ? 'Reconnect to return to your saved seat.' :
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
    if (connection.room?.lifecycle === 'complete') return transport.rematch(value);
    return transport.ready(value);
  }

  async function submitDeck(makeReady) {
    const requested = selectedId;
    const roomCode = connection?.room?.roomCode;
    const request = generation;
    localMessage = '';
    const loaded = await refreshProfile(request);
    if (request !== generation || roomCode !== connection?.room?.roomCode || connection.status !== 'connected') return;
    if (!loaded || requested !== selectedId || !decks.some(deck => deck.id === requested && deck.legal)) {
      localMessage = 'That deck is unavailable or no longer legal. Choose another saved deck.';
      render();
      return;
    }
    const recipe = profile.decks[requested].cards;
    if (sameRecipe(recipe, connection.room.selectedRecipe)) {
      if (makeReady) {
        const seat = connection.room.seats.find(candidate => candidate.seat === connection.seat);
        setReady(!seat.ready);
      }
      return;
    }
    resumeReady = makeReady ? recipe : null;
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
  deckPicker.onchange = () => { selectedId = deckPicker.value; void submitDeck(false); };
  ready.onclick = () => { void submitDeck(true); };
  leave.onclick = () => { confirm.hidden = false; stay.focus(); };
  stay.onclick = () => { confirm.hidden = true; leave.focus(); };
  element('close-room').onclick = () => { confirm.hidden = true; transport.leave(); };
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
