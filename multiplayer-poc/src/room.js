import { DurableObject } from "cloudflare:workers";
import {
  PROTOCOL_VERSION,
  ROOM_CODE_PATTERN,
  TOKEN_PATTERN,
  failure,
  makeToken,
  roomResponse,
} from "./protocol.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_SOCKETS = 4;
const AUTH_TIMEOUT_MS = 15_000;
const MAX_MESSAGE_BYTES = 1024;
const RATE_WINDOW_MS = 10_000;
const MAX_MESSAGES_PER_WINDOW = 32;
const MAX_RECENT_ACTIONS = 32;
const ACTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const OPEN = 1;
const CLOSING = 2;
const encoder = new TextEncoder();

const roomErrors = {
  room_not_found: "This room does not exist or its expired data has been removed. Create or join another room.",
  room_closed: "A player left the room. Create or join another room to play again.",
  room_expired: "This room expired after inactivity. Create or join another room.",
};

const messageFields = {
  auth: ["token"],
  ready: ["ready"],
  turn: ["actionId", "expectedRevision"],
  leave: [],
};

function isMessageValid(message) {
  const fields = messageFields[message.type];
  if (Object.keys(message).length !== fields.length + 2 || !fields.every((field) => Object.hasOwn(message, field))) {
    return false;
  }
  switch (message.type) {
    case "auth":
      return typeof message.token === "string" && TOKEN_PATTERN.test(message.token);
    case "ready":
      return typeof message.ready === "boolean";
    case "turn":
      return typeof message.actionId === "string" && ACTION_ID_PATTERN.test(message.actionId) &&
        Number.isSafeInteger(message.expectedRevision) && message.expectedRevision >= 0;
    case "leave":
      return true;
  }
}

async function hashToken(token) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function makeSeat(seat) {
  return { seat, tokenHash: null, connectionId: null, ready: false };
}

function send(socket, type, fields) {
  if (socket.readyState !== OPEN) return;
  try {
    socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type, ...fields }));
  } catch {
    // A transport closing during delivery cannot undo a committed room change.
  }
}

function sendError(socket, code, message, actionId) {
  send(socket, "error", { code, message, actionId });
}

function terminate(socket, code, message = roomErrors[code]) {
  send(socket, "closed", { code, message });
  if (socket.readyState === OPEN) socket.close(4000, code);
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const configuredTtl = Number(env.ROOM_TTL_MS);
    this.ttl = Number.isSafeInteger(configuredTtl) && configuredTtl > 0 && configuredTtl <= DAY_MS
      ? configuredTtl
      : DAY_MS;
  }

  async fetch(request) {
    const [, api, rooms, roomCode, route, ...rest] = new URL(request.url).pathname.split("/");
    if (api !== "api" || rooms !== "rooms" || !ROOM_CODE_PATTERN.test(roomCode) || rest.length) {
      return failure("not_found", "Unknown room route.", 404);
    }
    if (request.method === "POST" && (route === "create" || route === "join")) {
      return this.claim(roomCode, route === "create");
    }
    if (request.method === "GET" && route === "socket" && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const { room, reason } = await this.loadRoom();
      return this.openSocket(room ? null : reason);
    }
    return failure("not_found", "Unknown room route.", 404);
  }

  async claim(roomCode, creating) {
    const token = makeToken();
    const tokenHash = await hashToken(token);
    let { room, reason } = await this.loadRoom();
    if (creating && (room || reason !== "room_not_found")) {
      return failure("room_exists", "That room code is already in use.", 409);
    }
    if (!creating && !room) {
      return failure(reason, roomErrors[reason], reason === "room_not_found" ? 404 : 410);
    }

    const now = Date.now();
    if (creating) {
      room = {
        schemaVersion: 1,
        roomCode,
        createdAt: now,
        lastActivityAt: now,
        revision: 0,
        counter: 0,
        activeSeat: 1,
        lifecycle: "waiting",
        seats: [makeSeat(1), makeSeat(2)],
        recentActions: [],
      };
      room.seats[0].tokenHash = tokenHash;
      await this.ctx.storage.transaction(async (txn) => {
        await txn.put("room", room);
        await txn.setAlarm(now + this.ttl);
      });
      return roomResponse({ roomCode, seat: 1, token }, 201);
    }

    const seat = room.seats[1];
    if (seat.tokenHash) return failure("room_full", "Both seats in this room are claimed.", 409);
    seat.tokenHash = tokenHash;
    await this.commit(room, now);
    this.broadcast(room);
    return roomResponse({ roomCode, seat: seat.seat, token }, 201);
  }

  openSocket(reason) {
    const now = Date.now();
    if (!reason) {
      let pending = 0;
      for (const socket of this.ctx.getWebSockets()) {
        if (socket.readyState !== OPEN) continue;
        const attachment = socket.deserializeAttachment();
        if (attachment?.seat) continue;
        if (attachment?.deadline <= now) {
          sendError(socket, "auth_timeout", "Authentication timed out. Reconnect to this room.");
          socket.close(1008, "auth_timeout");
        } else {
          pending += 1;
        }
      }
      if (pending >= MAX_PENDING_SOCKETS) {
        return failure("room_busy", "Too many connection attempts. Wait a few seconds and reconnect.", 429);
      }
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (reason) {
      terminate(server, reason);
    } else {
      server.serializeAttachment({ deadline: now + AUTH_TIMEOUT_MS, rateStart: now, messageCount: 0 });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, raw) {
    const attachment = socket.deserializeAttachment();
    if (!attachment || socket.readyState !== OPEN) return;
    const now = Date.now();
    if (!attachment.seat && attachment.deadline <= now) {
      sendError(socket, "auth_timeout", "Authentication timed out. Reconnect to this room.");
      socket.close(1008, "auth_timeout");
      return;
    }

    if (now - attachment.rateStart >= RATE_WINDOW_MS) {
      attachment.rateStart = now;
      attachment.messageCount = 0;
    }
    attachment.messageCount += 1;
    socket.serializeAttachment(attachment);
    if (attachment.messageCount > MAX_MESSAGES_PER_WINDOW) {
      sendError(socket, "rate_limited", "Too many messages. Wait a few seconds and reconnect.");
      socket.close(1013, "rate_limited");
      return;
    }

    if (typeof raw === "string" ? raw.length > MAX_MESSAGE_BYTES || encoder.encode(raw).length > MAX_MESSAGE_BYTES : raw.byteLength > MAX_MESSAGE_BYTES) {
      sendError(socket, "message_too_large", "The message exceeds the room size limit.");
      socket.close(1009, "message_too_large");
      return;
    }
    let message;
    if (typeof raw === "string") {
      try {
        message = JSON.parse(raw);
      } catch {
        sendError(socket, "malformed_message", "Send a valid JSON protocol message.");
        return;
      }
    }
    if (!message || typeof message !== "object" || Array.isArray(message) || typeof message.type !== "string" || !Object.hasOwn(message, "v")) {
      sendError(socket, "malformed_message", "Send a valid JSON protocol message.");
      return;
    }
    if (message.v !== PROTOCOL_VERSION) {
      sendError(socket, "unsupported_version", "Reload the page to use the supported protocol version.");
      return;
    }
    if (!Object.hasOwn(messageFields, message.type)) {
      sendError(socket, "unsupported_message", "This room does not support that message type.");
      return;
    }
    if (!isMessageValid(message)) {
      sendError(socket, "malformed_message", "The message has invalid fields.");
      return;
    }

    if (message.type === "auth") {
      await this.authenticate(socket, message.token);
      return;
    }
    if (!attachment.seat) {
      sendError(socket, "not_authenticated", "Authenticate this connection before sending room actions.");
      return;
    }

    const { room, reason } = await this.loadRoom();
    if (!room) {
      terminate(socket, reason);
      return;
    }
    const seat = room.seats[attachment.seat - 1];
    if (!seat.tokenHash || seat.connectionId !== attachment.connectionId) {
      this.closeStaleSocket(socket);
      return;
    }
    switch (message.type) {
      case "ready":
        await this.setReady(room, seat, message.ready, socket);
        break;
      case "turn":
        await this.takeTurn(room, seat, socket, message);
        break;
      case "leave":
        await this.endRoom("room_closed");
        break;
    }
  }

  async authenticate(socket, token) {
    const tokenHash = await hashToken(token);
    const { room, reason } = await this.loadRoom();
    if (socket.readyState !== OPEN) return;
    if (!room) {
      terminate(socket, reason);
      return;
    }
    const attachment = socket.deserializeAttachment();
    if (attachment.seat) {
      sendError(socket, "already_authenticated", "This connection is already authenticated.");
      return;
    }
    const seat = room.seats.find((seat) => seat.tokenHash === tokenHash);
    if (!seat) {
      sendError(socket, "invalid_token", "This saved reconnect credential does not own a seat in this room.");
      socket.close(1008, "invalid_token");
      return;
    }

    seat.connectionId = crypto.randomUUID();
    room.lastActivityAt = Date.now();
    await this.ctx.storage.put("room", room);
    socket.serializeAttachment({ ...attachment, seat: seat.seat, connectionId: seat.connectionId });
    for (const other of this.ctx.getWebSockets()) {
      if (other !== socket && other.deserializeAttachment()?.seat === seat.seat) this.closeStaleSocket(other);
    }
    send(socket, "authenticated", { seat: seat.seat });
    this.broadcast(room);
  }

  closeStaleSocket(socket) {
    sendError(socket, "stale_connection", "This seat was reconnected in another tab or window.");
    if (socket.readyState === OPEN) socket.close(4001, "stale_connection");
  }

  async setReady(room, seat, ready, socket) {
    if (seat.ready === ready) {
      this.sendSnapshot(socket, room);
      return;
    }
    seat.ready = ready;
    if (room.seats.every((seat) => seat.ready)) room.lifecycle = "active";
    await this.commit(room);
    this.broadcast(room);
  }

  async takeTurn(room, seat, socket, { actionId, expectedRevision }) {
    const previous = room.recentActions.find((action) => action.actionId === actionId);
    if (previous) {
      if (previous.seat === seat.seat && previous.expectedRevision === expectedRevision) {
        send(socket, "ack", { actionId, revision: previous.revision, duplicate: true });
      } else {
        sendError(socket, "action_id_conflict", "This action ID was already used for a different turn.", actionId);
      }
      this.sendSnapshot(socket, room);
      return;
    }
    if (expectedRevision !== room.revision) {
      sendError(socket, "stale_revision", "The room changed before this turn. Try again after it updates.", actionId);
      this.sendSnapshot(socket, room);
      return;
    }
    const sockets = this.currentSockets(room);
    if (sockets.size !== 2 || !room.seats.every((seat) => seat.ready)) {
      sendError(socket, "not_ready", "Both players must be connected and ready before taking a turn.", actionId);
      return;
    }
    if (room.activeSeat !== seat.seat) {
      sendError(socket, "out_of_turn", "Wait for the other player to take their turn.", actionId);
      return;
    }

    room.counter += 1;
    room.activeSeat = seat.seat === 1 ? 2 : 1;
    if (room.recentActions.length === MAX_RECENT_ACTIONS) room.recentActions.shift();
    room.recentActions.push({ actionId, seat: seat.seat, expectedRevision, revision: room.revision + 1 });
    await this.commit(room);
    send(socket, "ack", { actionId, revision: room.revision, duplicate: false });
    this.broadcast(room);
  }

  async commit(room, now = Date.now()) {
    room.lastActivityAt = now;
    room.revision += 1;
    // The storage output gate also holds outbound WebSocket messages until writes commit.
    await this.ctx.storage.put("room", room);
  }

  currentSockets(room, excludedSocket) {
    const sockets = new Map();
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === excludedSocket || socket.readyState !== OPEN) continue;
      const attachment = socket.deserializeAttachment();
      if (attachment?.seat && room.seats[attachment.seat - 1].connectionId === attachment.connectionId) {
        sockets.set(attachment.seat, socket);
      }
    }
    return sockets;
  }

  snapshot(room, sockets) {
    return {
      roomCode: room.roomCode,
      createdAt: room.createdAt,
      lastActivityAt: room.lastActivityAt,
      revision: room.revision,
      counter: room.counter,
      activeSeat: room.activeSeat,
      lifecycle: room.lifecycle,
      seats: room.seats.map((seat) => ({
        seat: seat.seat,
        claimed: Boolean(seat.tokenHash),
        connected: sockets.has(seat.seat),
        ready: seat.ready,
      })),
    };
  }

  sendSnapshot(socket, room) {
    send(socket, "snapshot", { room: this.snapshot(room, this.currentSockets(room)) });
  }

  broadcast(room, excludedSocket) {
    const sockets = this.currentSockets(room, excludedSocket);
    const snapshot = this.snapshot(room, sockets);
    for (const socket of sockets.values()) send(socket, "snapshot", { room: snapshot });
  }

  async webSocketClose(socket, code, reason) {
    // Modern runtimes reply to the close frame themselves. Respond explicitly
    // if a local runner or an older runtime leaves the socket half closed.
    if (socket.readyState === CLOSING) {
      if (code === 1005 || code === 1006) socket.close();
      else socket.close(code, reason);
    }
    await this.updatePresenceAfterDisconnect(socket);
  }

  async webSocketError(socket) {
    if (socket.readyState === OPEN) socket.close(1011, "connection_error");
    await this.updatePresenceAfterDisconnect(socket);
  }

  async updatePresenceAfterDisconnect(socket) {
    const attachment = socket.deserializeAttachment();
    if (!attachment?.seat) return;
    const { room } = await this.loadRoom();
    if (room?.seats[attachment.seat - 1].connectionId === attachment.connectionId) {
      this.broadcast(room, socket);
    }
  }

  async loadRoom() {
    const records = await this.ctx.storage.get(["room", "closure"]);
    const room = records.get("room");
    if (room && room.lastActivityAt + this.ttl <= Date.now()) {
      await this.endRoom("room_expired");
      return { reason: "room_expired" };
    }
    if (room) return { room };
    const closure = records.get("closure");
    if (closure && closure.deleteAt > Date.now()) return { reason: closure.reason, deleteAt: closure.deleteAt };
    if (closure) {
      // Removing individual keys leaves Durable Object storage metadata behind.
      await Promise.all([this.ctx.storage.deleteAlarm(), this.ctx.storage.deleteAll()]);
    }
    return { reason: "room_not_found" };
  }

  async endRoom(reason) {
    const deleteAt = Date.now() + this.ttl;
    await this.ctx.storage.transaction(async (txn) => {
      await txn.delete("room");
      await txn.put("closure", { reason, deleteAt });
      await txn.setAlarm(deleteAt);
    });
    for (const socket of this.ctx.getWebSockets()) terminate(socket, reason);
  }

  async alarm() {
    const { room, deleteAt } = await this.loadRoom();
    // Activity records the new expiration without rewriting the alarm on every turn.
    // When an older alarm fires, schedule the current deadline if the room is still active.
    if (room) await this.ctx.storage.setAlarm(room.lastActivityAt + this.ttl);
    if (deleteAt) await this.ctx.storage.setAlarm(deleteAt);
  }
}
