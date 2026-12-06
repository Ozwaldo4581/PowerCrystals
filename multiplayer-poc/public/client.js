import { configuredBackendOrigin, expectedBackendOrigin } from "./backend-config.js";

const byId = (id) => document.getElementById(id);
const elements = {
  connection: byId("connection-status"),
  entry: byId("room-entry"),
  session: byId("room-session"),
  create: byId("create-room"),
  joinForm: byId("join-form"),
  joinCode: byId("join-code"),
  join: byId("join-room"),
  invitation: byId("invitation-code"),
  copy: byId("copy-code"),
  identity: byId("participant-identity"),
  roomStatus: byId("room-status"),
  counter: byId("shared-counter"),
  active: byId("active-participant"),
  revision: byId("state-revision"),
  ready: byId("ready"),
  turn: byId("take-turn"),
  reconnect: byId("reconnect"),
  leave: byId("leave-room"),
  storage: byId("storage-status"),
  feedback: byId("feedback"),
  log: byId("event-log"),
  seats: [1, 2].map((seat) => ({
    connection: byId(`player-${seat}-connection`),
    readiness: byId(`player-${seat}-readiness`),
  })),
};

const protocolVersion = 1;
const roomCodePattern = /^[A-F0-9]{24}$/;
const tokenPattern = /^[a-fA-F0-9]{64}$/;
const reconnectDelays = [1000, 2000, 4000, 8000];
const timeoutMs = 8000;
const connectionLabels = {
  idle: "No room connected",
  connecting: "Connecting",
  connected: "Connected",
  disconnected: "Disconnected",
  reconnecting: "Reconnecting",
  expired: "Room expired",
  closed: "Room closed",
  failed: "Connection failed",
};
const eventTime = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

let backend;
let storageKey;
let session;
let room;
let socket;
let authenticatedSeat;
let status = "idle";
let requestInFlight = false;
let focusInvitation = false;
let reconnectAttempt = 0;
let reconnectPaused = false;
let reconnectTimer;
let handshakeTimer;
let command;
let commandTimer;
let hasEvent = false;

function isLoopback(url) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

function selectBackend() {
  const localUrl = new URL(location.href);
  const url = new URL(configuredBackendOrigin || (
    isLoopback(localUrl) ? localUrl.origin : expectedBackendOrigin
  ));
  const allowedScheme = url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url));
  if (!allowedScheme || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("The backend must be an HTTPS origin. Local loopback servers may use HTTP.");
  }
  return url;
}

function feedback(message = "", error = false) {
  elements.feedback.textContent = message;
  elements.feedback.dataset.error = String(error);
}

function record(message) {
  const now = new Date();
  const item = document.createElement("li");
  const time = document.createElement("time");
  time.dateTime = now.toISOString();
  time.textContent = eventTime.format(now);
  item.append(time, " ", message);
  if (!hasEvent) {
    elements.log.replaceChildren();
    hasEvent = true;
  }
  elements.log.append(item);
  if (elements.log.children.length > 12) elements.log.firstElementChild.remove();
  elements.log.scrollTop = elements.log.scrollHeight;
}

function storageWarning() {
  elements.storage.hidden = false;
  elements.storage.textContent = "Browser storage is unavailable. Keep this page open to retain your reconnect credential.";
}

function readSession() {
  let saved;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    storageWarning();
    return;
  }
  if (!saved) return;
  try {
    const value = JSON.parse(saved);
    if (validSession(value)) return value;
  } catch {
    // Ignore unreadable data in the test client's storage.
  }
}

function validSession(value) {
  return value && [1, 2].includes(value.seat) &&
    typeof value.roomCode === "string" && roomCodePattern.test(value.roomCode) &&
    typeof value.token === "string" && tokenPattern.test(value.token);
}

function saveSession() {
  try {
    const { seat, roomCode, token } = session;
    localStorage.setItem(storageKey, JSON.stringify({ seat, roomCode, token }));
  } catch {
    storageWarning();
  }
}

function removeSession() {
  const stored = readSession();
  if (stored?.token !== session?.token) return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    storageWarning();
  }
}

function setStatus(next) {
  if (next !== status) {
    status = next;
    record(connectionLabels[next]);
  }
  render();
}

function render() {
  const live = status === "connected";
  const ownSeat = room?.seats.find((participant) => participant.seat === authenticatedSeat);
  const bothConnected = room?.seats.every((participant) => participant.connected);
  const bothReady = room?.seats.every((participant) => participant.ready);
  const yourTurn = live && bothConnected && bothReady && room.activeSeat === authenticatedSeat;

  elements.connection.dataset.status = status;
  if (elements.connection.textContent !== connectionLabels[status]) {
    elements.connection.textContent = connectionLabels[status];
  }
  elements.entry.hidden = Boolean(session);
  elements.session.hidden = !session;
  elements.create.disabled = !backend || requestInFlight;
  elements.join.disabled = !backend || requestInFlight;
  elements.joinCode.disabled = !backend || requestInFlight;
  const invitation = session?.roomCode ?? "";
  if (elements.invitation.value !== invitation) elements.invitation.value = invitation;
  elements.identity.textContent = session ? `You are Player ${authenticatedSeat ?? session.seat}` : "—";
  elements.identity.dataset.seat = authenticatedSeat ?? session?.seat ?? "";
  elements.reconnect.disabled = !session || live || status === "connecting";
  elements.leave.disabled = !live || Boolean(command);
  elements.ready.disabled = !live || !ownSeat || Boolean(command);
  elements.ready.textContent = ownSeat?.ready ? "Unready" : "Ready";
  elements.turn.disabled = !yourTurn || Boolean(command);

  const roomSeats = room?.seats ?? [];
  elements.seats.forEach((display, index) => {
    const participant = roomSeats[index];
    const connected = live && participant?.connected;
    const localDisconnect = !live && participant && session?.seat === participant.seat;
    display.connection.textContent = connected ? "Connected" :
      localDisconnect || (live && participant?.claimed) ? "Disconnected" :
        live && participant ? "Open seat" : "—";
    display.connection.dataset.connected = String(Boolean(connected));
    display.readiness.textContent = participant?.claimed ? (participant.ready ? "Ready" : "Not ready") : "—";
  });

  elements.counter.textContent = room?.counter ?? "—";
  elements.active.textContent = room?.activeSeat ? `Player ${room.activeSeat}` : "—";
  elements.active.dataset.seat = room?.activeSeat ?? "";
  elements.revision.textContent = room?.revision ?? "—";
  let roomStatus = session ? "Match paused" : "Create or join a room";
  if (live && !bothConnected) roomStatus = roomSeats.every((participant) => participant.claimed) ?
    "Waiting for your friend to reconnect" : "Waiting for a friend";
  if (live && bothConnected) {
    roomStatus = bothReady ? (yourTurn ? "Your turn" : "Opponent’s turn") : "Waiting for readiness";
  }
  elements.roomStatus.dataset.yourTurn = String(Boolean(yourTurn));
  if (elements.roomStatus.textContent !== roomStatus) elements.roomStatus.textContent = roomStatus;
}

async function requestSeat(invitation) {
  if (!backend || requestInFlight || session) return;
  requestInFlight = true;
  feedback();
  setStatus("connecting");
  const path = invitation ? `/api/rooms/${invitation}/join` : "/api/rooms";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(new URL(path, backend), {
      method: "POST", credentials: "omit", signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) {
      setStatus(data.code === "room_expired" ? "expired" : "failed");
      feedback(data.message || "This room request failed. Check the invitation code and try again.", true);
      return;
    }
    if (!validSession(data)) throw new Error("Invalid room response");
    session = data;
    focusInvitation = true;
    saveSession();
    record(invitation ? "Room joined" : "Room created");
    startSocket(false);
  } catch {
    setStatus("failed");
    feedback("Unable to reach the room service. Check your connection and try again.", true);
  } finally {
    requestInFlight = false;
    clearTimeout(timer);
    render();
  }
}

function dropSocket() {
  clearTimeout(handshakeTimer);
  const previous = socket;
  socket = undefined;
  authenticatedSeat = undefined;
  if (previous && previous.readyState < WebSocket.CLOSING) previous.close();
}

function pauseReconnect() {
  clearTimeout(reconnectTimer);
  reconnectPaused = true;
  dropSocket();
  clearCommand();
  setStatus("disconnected");
  feedback("This seat is connected in another window. Reconnect here to take it over.", true);
}

function endSession(nextStatus, message) {
  const restoreFocus = elements.session.contains(document.activeElement) || elements.leave === document.activeElement;
  clearTimeout(reconnectTimer);
  dropSocket();
  clearCommand();
  removeSession();
  session = undefined;
  room = undefined;
  focusInvitation = false;
  setStatus(nextStatus);
  feedback(message, nextStatus !== "closed");
  if (restoreFocus) elements.create.focus();
}

function recoverSocket() {
  dropSocket();
  clearTimeout(commandTimer);
  if (command?.message.type !== "turn") clearCommand();
  setStatus("disconnected");
  if (!navigator.onLine) {
    feedback("Your browser is offline. Reconnect once your internet connection returns.", true);
    return;
  }
  if (reconnectAttempt >= reconnectDelays.length) {
    setStatus("failed");
    feedback("Automatic reconnect attempts ended. Choose Reconnect to try again.", true);
    return;
  }
  feedback("Trying to reconnect. Your seat and last confirmed counter are preserved.");
  reconnectTimer = setTimeout(() => {
    reconnectAttempt += 1;
    startSocket(true);
  }, reconnectDelays[reconnectAttempt]);
}

function startSocket(reconnecting) {
  if (!session) return;
  clearTimeout(reconnectTimer);
  if (!navigator.onLine) {
    recoverSocket();
    return;
  }
  dropSocket();
  setStatus(reconnecting ? "reconnecting" : "connecting");
  const url = new URL(`/api/rooms/${session.roomCode}/socket`, backend);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  let current;
  try {
    current = new WebSocket(url);
  } catch {
    recoverSocket();
    return;
  }
  socket = current;
  handshakeTimer = setTimeout(() => {
    if (socket === current) recoverSocket();
  }, timeoutMs);
  current.addEventListener("open", () => {
    if (socket === current) send({ type: "auth", token: session.token });
  });
  current.addEventListener("message", (event) => {
    if (socket === current) receive(event.data);
  });
  current.addEventListener("close", (event) => {
    if (socket !== current) return;
    if (event.code === 4001) pauseReconnect();
    else recoverSocket();
  });
}

function send(message) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ v: protocolVersion, ...message }));
  }
}

function validSnapshot(snapshot) {
  return snapshot?.roomCode === session?.roomCode &&
    Number.isSafeInteger(snapshot.counter) && Number.isSafeInteger(snapshot.revision) &&
    [1, 2].includes(snapshot.activeSeat) && Array.isArray(snapshot.seats) &&
    snapshot.seats.length === 2 && snapshot.seats.every((seat, index) =>
      seat?.seat === index + 1 && typeof seat.claimed === "boolean" &&
      typeof seat.connected === "boolean" && typeof seat.ready === "boolean");
}

function receiveSnapshot(snapshot) {
  if (!authenticatedSeat || !validSnapshot(snapshot) || snapshot.revision < (room?.revision ?? 0)) return;
  const wasConnected = status === "connected";
  const previous = room;
  room = snapshot;
  if (command?.confirmedRevision <= room.revision) clearCommand();
  if (!wasConnected) {
    clearTimeout(handshakeTimer);
    reconnectAttempt = 0;
    setStatus("connected");
    feedback();
    if (focusInvitation) {
      elements.invitation.focus();
      focusInvitation = false;
    }
    if (command?.message.type === "turn") sendCommand();
  }

  for (const participant of room.seats) {
    if (participant.seat === authenticatedSeat) continue;
    const before = previous?.seats[participant.seat - 1];
    if (participant.connected !== (before?.connected ?? false)) {
      record(`Player ${participant.seat} ${participant.connected ? "connected" : "disconnected"}`);
    }
    if (participant.ready !== (before?.ready ?? false)) {
      record(`Player ${participant.seat} is ${participant.ready ? "ready" : "no longer ready"}`);
    }
  }
  if (previous && previous.counter !== room.counter) record(`Counter updated to ${room.counter}`);

  if (command?.message.type === "ready" && room.seats[authenticatedSeat - 1].ready === command.message.ready) {
    clearCommand();
  }
  render();
}

function receive(data) {
  let message;
  try {
    message = JSON.parse(data);
  } catch {
    feedback("An unreadable response arrived. Reconnect if room updates stop.", true);
    return;
  }
  if (!message || message.v !== protocolVersion) {
    feedback("The room service uses an unsupported protocol version.", true);
    return;
  }

  switch (message.type) {
    case "authenticated":
      if (message.seat === session?.seat) authenticatedSeat = message.seat;
      break;
    case "snapshot":
      receiveSnapshot(message.room);
      break;
    case "ack":
      if (command?.message.type === "turn" && command.message.actionId === message.actionId &&
          Number.isSafeInteger(message.revision) && message.revision > command.message.expectedRevision) {
        // The acknowledgement confirms persistence. Only a snapshot advances the displayed state.
        command.confirmedRevision = message.revision;
        if (room.revision >= message.revision) clearCommand();
        feedback();
        record(message.duplicate ? "Earlier turn confirmed" : "Turn confirmed");
        render();
      }
      break;
    case "error":
      if (message.code === "invalid_token") {
        endSession("failed", "This reconnect credential is no longer valid. Create or join a room.");
      } else if (["stale_connection", "connection_replaced"].includes(message.code)) {
        pauseReconnect();
      } else {
        if (!message.actionId || message.actionId === command?.message.actionId) clearCommand();
        feedback(message.message || "The room rejected this action.", true);
        record("Room action rejected");
        render();
      }
      break;
    case "closed": {
      const nextStatus = message.code === "room_expired" ? "expired" :
        message.code === "room_closed" ? "closed" : "failed";
      endSession(nextStatus, message.message || "This room has ended. Create or join another room.");
      break;
    }
  }
}

function clearCommand() {
  clearTimeout(commandTimer);
  command = undefined;
}

function startCommand(message) {
  if (status !== "connected" || command) return;
  feedback();
  command = { message, sends: 0 };
  sendCommand();
  render();
}

function sendCommand() {
  command.sends += 1;
  send(command.message);
  clearTimeout(commandTimer);
  commandTimer = setTimeout(() => {
    if (command.message.type === "turn" && room.revision === command.message.expectedRevision && command.sends < 2) {
      sendCommand();
      return;
    }
    if (command.confirmedRevision > room.revision) {
      recoverSocket();
      return;
    }
    const settled = command.message.type === "turn" && room.revision > command.message.expectedRevision;
    clearCommand();
    feedback(settled ? "Showing the latest room state." : "No confirmation arrived. Check the room state before trying again.", !settled);
    render();
  }, timeoutMs);
}

elements.create.addEventListener("click", () => requestSeat());

elements.joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const invitation = elements.joinCode.value.trim().toUpperCase();
  if (roomCodePattern.test(invitation)) requestSeat(invitation);
  else feedback("Enter the full 24-character invitation code shared by your friend.", true);
});

elements.copy.addEventListener("click", async () => {
  if (!session) return;
  const { roomCode } = session;
  try {
    await navigator.clipboard.writeText(roomCode);
    if (session?.roomCode === roomCode) feedback("Invitation code copied.");
  } catch {
    if (session?.roomCode !== roomCode) return;
    elements.invitation.focus();
    elements.invitation.select();
    feedback("Invitation code selected. Press Ctrl+C or Command+C, or use your device’s copy command.");
  }
});

elements.ready.addEventListener("click", () => {
  if (elements.ready.disabled) return;
  const ownSeat = room.seats[authenticatedSeat - 1];
  startCommand({ type: "ready", ready: !ownSeat.ready });
});

elements.turn.addEventListener("click", () => {
  if (elements.turn.disabled) return;
  startCommand({ type: "turn", actionId: crypto.randomUUID(), expectedRevision: room.revision });
});

elements.leave.addEventListener("click", () => startCommand({ type: "leave" }));

elements.reconnect.addEventListener("click", () => {
  reconnectPaused = false;
  reconnectAttempt = 0;
  feedback();
  startSocket(true);
});

window.addEventListener("offline", () => {
  if (session && !reconnectPaused) {
    clearTimeout(reconnectTimer);
    recoverSocket();
  }
});

window.addEventListener("online", () => {
  if (session && !reconnectPaused && status === "disconnected" && reconnectAttempt < reconnectDelays.length) {
    startSocket(true);
  }
});

try {
  backend = selectBackend();
  storageKey = `power-crystals.multiplayer-poc.v1:${backend.origin}`;
  session = readSession();
  if (session) startSocket(true);
  else render();
} catch (error) {
  setStatus("failed");
  feedback(error.message, true);
}
