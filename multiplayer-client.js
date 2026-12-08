import { getCatalogVersion } from './multiplayer/catalog-version.js';
import { isClientMessage, parseClientMessage, PROTOCOL_VERSION, ROOM_CODE_PATTERN, TOKEN_PATTERN } from './multiplayer/protocol.js';
import { createMultiplayerRewards } from './multiplayer-rewards.js';
import { isVictoryTarget } from './config.js';

export const MULTIPLAYER_ORIGIN = 'https://power-crystals-pvp.powercrystals.workers.dev';
const SEATS = [1, 2];
const RETRY_DELAYS = [1000, 2000, 4000, 8000];
const CONNECT_TIMEOUT = 8000;
const ACTION_TIMEOUT = 4000;
const MAX_ACTION_SENDS = 6;
const OPEN = 1;
const CLOSING = 2;
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function selectOrigin(origin) {
  const url = new URL(origin);
  const allowed = url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname));
  if (!allowed || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('Multiplayer needs an HTTPS backend origin. Local loopback servers may use HTTP.');
  }
  return url.origin;
}

function validSeat(seat) {
  return Boolean(seat && SEATS.includes(seat.seat) && typeof seat.roomCode === 'string' && ROOM_CODE_PATTERN.test(seat.roomCode) &&
    typeof seat.token === 'string' && TOKEN_PATTERN.test(seat.token));
}

function validRoom(room, session) {
  return room?.roomCode === session.roomCode && Number.isSafeInteger(room.revision) && room.revision >= 0 &&
    ['lobby', 'active', 'complete', 'closed'].includes(room.lifecycle) && Array.isArray(room.rewardEntitlements) &&
    Array.isArray(room.seats) && room.seats.length === 2 &&
    room.seats.every((seat, index) => seat?.seat === SEATS[index] && ['claimed', 'connected', 'ready', 'hasDeck']
      .every(key => typeof seat[key] === 'boolean')) &&
    (room.lifecycle === 'lobby' ? room.match === null : typeof room.match?.state?.matchId === 'string');
}

/** The private seat and any unacknowledged intention stay inside this transport. */
export function createMultiplayerClient({ cardsById, getProfile, claimMatchReward, onRewardCredited,
  origin = import.meta.env?.VITE_MULTIPLAYER_ORIGIN || MULTIPLAYER_ORIGIN } = {}) {
  const listeners = new Set();
  let backend, storageKey, session, room, socket, authenticatedSeat, command, rewards, closedResultSeat;
  let requestInFlight = false;
  let readyInFlight = false;
  let rewardPractice = false;
  let storageAvailable = true;
  let paused = false;
  let status = 'idle';
  let error = null;
  let catchUp = false;
  let attempt = 0;
  let reconnectTimer, handshakeTimer, ackTimer;

  function loadCredential() {
    let saved;
    try { saved = globalThis.localStorage.getItem(storageKey); }
    catch { storageAvailable = false; }
    if (!saved) return;
    try {
      const stored = JSON.parse(saved);
      if (!validSeat(stored)) return;
      const { seat, roomCode, token, outstanding } = stored;
      session = { seat, roomCode, token };
      status = 'disconnected';
      if (outstanding?.type === 'action' && isClientMessage(outstanding)) command = { message: outstanding, sends: 0 };
    } catch {
      // An unreadable saved session can be replaced by a new room.
    }
  }

  function saveCredential(endedSeat) {
    if (!storageKey) return;
    try {
      if (session) globalThis.localStorage.setItem(storageKey, JSON.stringify({ ...session, outstanding: command?.message }));
      else if (endedSeat) {
        const saved = JSON.parse(globalThis.localStorage.getItem(storageKey));
        if (saved?.roomCode === endedSeat.roomCode && saved.token === endedSeat.token) globalThis.localStorage.removeItem(storageKey);
      }
      storageAvailable = true;
    } catch { storageAvailable = false; }
  }

  try {
    backend = selectOrigin(origin);
    storageKey = `power-crystals.pvp.session.v1:${backend}`;
    loadCredential();
    rewards = createMultiplayerRewards({ storageKey, getProfile, claimMatchReward, onRewardCredited, onChange: notify,
      acknowledge: receiptId => status === 'connected' && authenticatedSeat === session?.seat && send({ type: 'reward-ack', receiptId }) });
    rewards.restore();
  } catch {
    error = 'Multiplayer needs an HTTPS backend origin. Local loopback servers may use HTTP.';
  }

  function viewState() {
    return { room, seat: session?.seat ?? closedResultSeat?.seat ?? null, roomCode: session?.roomCode ?? null, status, error,
      pending: Boolean(command) || requestInFlight, readyInFlight, storageAvailable, catchUp, rewardPractice,
      rewardIssue: rewards?.issue,
      canReconnect: Boolean(session && ['disconnected', 'idle'].includes(status)) };
  }

  function notify() {
    const state = viewState();
    for (const listener of listeners) listener(state);
  }

  function send(message) {
    if (socket?.readyState !== OPEN) return false;
    try {
      socket.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
      return true;
    } catch { return false; }
  }

  function dropSocket() {
    clearTimeout(handshakeTimer);
    clearTimeout(ackTimer);
    const previous = socket;
    socket = undefined;
    authenticatedSeat = undefined;
    rewards?.detach();
    if (previous && previous.readyState < CLOSING) previous.close();
  }

  function clearAction() {
    if (!command) return;
    clearTimeout(ackTimer);
    command = undefined;
    saveCredential();
  }

  function disconnect() {
    if (closedResultSeat) {
      rewards?.finish(closedResultSeat);
      closedResultSeat = undefined;
      room = undefined;
    }
    paused = true;
    clearTimeout(reconnectTimer);
    dropSocket();
    catchUp = false;
    status = session ? 'disconnected' : 'idle';
    notify();
  }

  function endSession(message, showClosedResult = false) {
    const endedSeat = session;
    closedResultSeat = showClosedResult ? endedSeat : undefined;
    if (!closedResultSeat) {
      if (endedSeat) rewards?.finish(endedSeat);
      room = undefined;
    }
    session = undefined;
    command = undefined;
    saveCredential(endedSeat);
    paused = true;
    clearTimeout(reconnectTimer);
    dropSocket();
    catchUp = false;
    rewardPractice = false;
    status = 'closed';
    error = message;
    notify();
  }

  function recover() {
    dropSocket();
    clearTimeout(reconnectTimer);
    if (!session || paused) return;
    catchUp = false;
    status = 'disconnected';
    const delay = RETRY_DELAYS[attempt];
    if (globalThis.navigator?.onLine === false) error = 'Your browser is offline. The room can resume when your connection returns.';
    else if (delay === undefined) error = 'Connection attempts ended. Choose Reconnect to try again.';
    else {
      error = 'Connection interrupted. Reconnecting to your saved seat.';
      reconnectTimer = setTimeout(() => {
        attempt++;
        startSocket(true);
      }, delay);
    }
    notify();
  }

  function retryAction() {
    clearTimeout(ackTimer);
    if (!command) return;
    if (command.sends >= MAX_ACTION_SENDS) {
      clearAction();
      error = 'The last action’s acknowledgement did not arrive. Check the board before retrying.';
      notify();
      return;
    }
    command.sends++;
    if (!send(command.message)) {
      recover();
      return;
    }
    ackTimer = setTimeout(() => {
      // The same ID and original intention let the server acknowledge a previous commit.
      if (!command) return;
      if (command.sends % 2 === 0) recover();
      else retryAction();
    }, ACTION_TIMEOUT);
  }

  function receiveSnapshot(snapshot) {
    if (!authenticatedSeat || !validRoom(snapshot, session) || snapshot.revision < (room?.revision ?? 0)) return;
    const first = status !== 'connected';
    catchUp = first;
    room = snapshot;
    if (first) {
      clearTimeout(handshakeTimer);
      attempt = 0;
      error = null;
      status = 'connected';
    }
    if (command) {
      if (command.message.matchId !== room.match?.state.matchId || command.confirmedRevision <= room.revision) clearAction();
      else if (first) retryAction();
    }
    rewards?.receive(session, snapshot, first);
    notify();
  }

  function receive(data) {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (!message || message.v !== PROTOCOL_VERSION) {
      error = 'The multiplayer service returned an incompatible response. Update the game and reconnect.';
      disconnect();
      return;
    }
    if (message.type === 'authenticated' && message.seat === session.seat) authenticatedSeat = message.seat;
    if (message.type === 'snapshot') receiveSnapshot(message.room);
    if (message.type === 'reward-acknowledged' && authenticatedSeat) rewards?.acknowledgeReceipt(message.receiptId);
    if (message.type === 'ack' && command && command.message.actionId === message.actionId && command.message.matchId === message.matchId &&
        Number.isSafeInteger(message.revision) && message.revision > command.message.expectedRevision) {
      command.confirmedRevision = message.revision;
      if (room?.revision >= message.revision) clearAction();
      error = null;
      notify();
    }
    if (message.type === 'closed') endSession(message.message || 'This room has closed.', room?.lifecycle === 'closed');
    if (message.type !== 'error') return;
    error = message.message || 'The multiplayer service rejected this action.';
    if (message.code === 'invalid_token') endSession(error);
    else if (['stale_connection', 'catalog_mismatch', 'protocol_mismatch'].includes(message.code)) disconnect();
    else {
      if (message.actionId && message.actionId === command?.message.actionId) clearAction();
      notify();
    }
  }

  function startSocket(reconnecting) {
    if (!session || !backend || paused) return false;
    clearTimeout(reconnectTimer);
    if (globalThis.navigator?.onLine === false) { recover(); return false; }
    dropSocket();
    status = reconnecting ? 'reconnecting' : 'connecting';
    const url = new URL(`/api/rooms/${session.roomCode}/socket`, backend);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    let active;
    try { active = new WebSocket(url); }
    catch { recover(); return false; }
    socket = active;
    handshakeTimer = setTimeout(() => { if (socket === active) recover(); }, CONNECT_TIMEOUT);
    active.addEventListener('open', async () => {
      try {
        const catalogVersion = await getCatalogVersion(cardsById);
        if (socket === active && !send({ type: 'auth', token: session.token, catalogVersion })) recover();
      } catch {
        if (socket !== active) return;
        error = 'Multiplayer could not verify this game catalogue. Reload the game over HTTPS.';
        disconnect();
      }
    });
    active.addEventListener('message', event => { if (socket === active) receive(event.data); });
    active.addEventListener('close', event => {
      if (socket !== active) return;
      if (event.code === 4001 || ['catalog_mismatch', 'protocol_mismatch'].includes(event.reason)) {
        error = event.code === 4001 ? 'This seat is connected in another window. Reconnect here to take it over.' :
          'This game build is incompatible with this room. Refresh or update the game.';
        disconnect();
      } else recover();
    });
    notify();
    return true;
  }

  async function claim(roomCode) {
    if (!backend || requestInFlight || session) return false;
    if (roomCode !== undefined && !ROOM_CODE_PATTERN.test(roomCode)) {
      error = 'Enter a 24-character invitation code.';
      notify();
      return false;
    }
    requestInFlight = true;
    paused = false;
    status = 'connecting';
    error = null;
    notify();
    const path = roomCode ? `/api/rooms/${roomCode}/join` : '/api/rooms';
    try {
      const response = await fetch(new URL(path, backend), {
        method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(CONNECT_TIMEOUT),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'The room request did not succeed.');
      if (!validSeat(data) || (roomCode && roomCode !== data.roomCode)) throw new Error('The multiplayer service returned an invalid seat.');
      session = { seat: data.seat, roomCode: data.roomCode, token: data.token };
      saveCredential();
    } catch (cause) {
      error = cause.name === 'TypeError' || cause.name === 'TimeoutError' ?
        'Unable to reach the multiplayer service. Check your connection and try again.' : cause.message;
      status = 'idle';
    } finally {
      requestInFlight = false;
    }
    if (session && !paused) startSocket(false);
    else {
      if (session) status = 'disconnected';
      notify();
    }
    return Boolean(session);
  }

  function reconnect() {
    if (!session || ['connecting', 'connected', 'reconnecting'].includes(status)) return false;
    paused = false;
    attempt = 0;
    error = null;
    return startSocket(true);
  }

  function sendLobby(message) {
    if (status !== 'connected' || command) return false;
    if (!send(message)) { recover(); return false; }
    if (error) { error = null; notify(); }
    return true;
  }

  async function setReady(type, ready, expectedProfileId) {
    const lifecycle = type === 'ready' ? 'lobby' : 'complete';
    if (status !== 'connected' || !authenticatedSeat || room?.lifecycle !== lifecycle || readyInFlight) return false;
    if (!ready) {
      rewardPractice = false;
      return sendLobby({ type, ready, profileBinding: null });
    }
    readyInFlight = true;
    notify();
    const originalSession = session;
    const originalConnection = socket;
    const originalMatch = room.match?.state.matchId;
    const victoryTarget = room.victoryTarget;
    try {
      const { profile, persisted } = await getProfile();
      if (socket !== originalConnection || session !== originalSession || room?.lifecycle !== lifecycle ||
          room.match?.state.matchId !== originalMatch || status !== 'connected') return false;
      if (room.victoryTarget !== victoryTarget) {
        error = 'The victory target changed. Review it before confirming readiness.';
        return false;
      }
      if (!profile || profile.profileId !== expectedProfileId) {
        error = 'Your profile changed. Review your saved deck before confirming readiness.';
        return false;
      }
      const profileBinding = persisted ? rewards.bind(session, profile.profileId) : null;
      rewardPractice = profileBinding === null;
      return sendLobby({ type, ready, profileBinding, victoryTarget });
    } catch {
      error = 'Your profile could not be checked. Try confirming readiness again.';
      return false;
    } finally {
      readyInFlight = false;
      notify();
    }
  }

  globalThis.addEventListener?.('offline', () => {
    if (session && !paused) recover();
  });
  globalThis.addEventListener?.('online', () => {
    if (session && !paused && status === 'disconnected' && attempt < RETRY_DELAYS.length) startSocket(true);
  });
  globalThis.addEventListener?.('pagehide', () => { if (session) disconnect(); });

  return {
    get state() { return viewState(); },
    get room() { return room; },
    get seat() { return session?.seat ?? closedResultSeat?.seat ?? null; },
    get pending() { return Boolean(command) || requestInFlight; },
    subscribe(listener) {
      listeners.add(listener);
      listener(viewState());
      return () => listeners.delete(listener);
    },
    create: () => claim(),
    join: roomCode => claim(String(roomCode ?? '').trim().toUpperCase()),
    reconnect,
    disconnect,
    chooseDeck: recipe => sendLobby({ type: 'deck', recipe }),
    setVictoryTarget: victoryTarget => authenticatedSeat === 1 && ['lobby', 'complete'].includes(room?.lifecycle) &&
      isVictoryTarget(victoryTarget) && sendLobby({ type: 'set-victory-target', victoryTarget }),
    ready: (ready, profileId) => setReady('ready', ready, profileId),
    rematch: (ready, profileId) => setReady('rematch', ready, profileId),
    leave: () => ['lobby', 'complete'].includes(room?.lifecycle) && sendLobby({ type: 'leave' }),
    getMatchReward(matchId) {
      if (room?.matchRewardRulesVersion === null) {
        return { status: 'unavailable', message: 'This match began before persistent multiplayer rewards were available.' };
      }
      return rewards?.getMatchReward(session ?? closedResultSeat, matchId) ?? { status: 'unavailable' };
    },
    retryRewards: matchId => rewards?.retry(matchId),
    forgetRoom() {
      if (!session || (room?.lifecycle !== 'closed' && status !== 'disconnected' && status !== 'closed') ||
          rewards?.issue?.status === 'saving') return false;
      rewards?.forget(session);
      endSession('Saved room cleared. You can create or join another room.');
      return true;
    },
    submit(action) {
      const matchId = room?.match?.state.matchId;
      if (status !== 'connected' || command || room?.lifecycle !== 'active' || !matchId) return false;
      const conceding = action?.type === 'concede';
      const decision = room.match.decision;
      const actor = authenticatedSeat === 2 ? 'rival' : 'player';
      if (!conceding && (!room.seats.every(seat => seat.connected) || !decision ||
          !(decision.actors ?? [decision.actor]).includes(actor))) return false;
      const decisionId = conceding ? null : decision.id;
      const message = { v: PROTOCOL_VERSION, type: 'action', actionId: crypto.randomUUID(), matchId,
        expectedRevision: room.revision, decisionId, action };
      if (!isClientMessage(message)) return false;
      const intention = parseClientMessage(JSON.stringify(message));
      if (!intention) return false;
      command = { message: intention, sends: 0 };
      saveCredential();
      error = null;
      retryAction();
      notify();
      return true;
    },
  };
}
