import { DurableObject } from "cloudflare:workers";
import { DEFAULT_VICTORY_TARGET, victoryTarget } from "../config.js";
import { calculateMatchReward, MATCH_REWARD_RULES_VERSION } from "../match-rewards.js";
import { catalog, createRoomDecks, validateRoomRecipe } from "./catalog.js";
import { getCatalogVersion } from "./catalog-version.js";
import { applyAction, createMatch, restoreMatch } from "./match.js";
import { projectMatch } from "./projection.js";
import {
  PROTOCOL_VERSION,
  ROOM_CODE_PATTERN,
  failure,
  hasMismatchedProtocol,
  makeToken,
  parseClientMessage,
  roomResponse,
} from "./protocol.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_SOCKETS = 4;
const AUTH_TIMEOUT_MS = 15_000;
const RATE_WINDOW_MS = 10_000;
const MAX_MESSAGES_PER_WINDOW = 32;
const MAX_RECENT_ACTIONS = 128;
const MAX_PENDING_REWARDS_PER_SEAT = 64;
const ROOM_SCHEMA_VERSION = 2;
const ACTORS = ["player", "rival"];
const OPEN = 1;
const CLOSING = 2;
const encoder = new TextEncoder();

const roomErrors = {
  room_not_found: "This room does not exist or its expired data has been removed. Create or join another room.",
  room_closed: "A player left the room. Create or join another room to play again.",
  room_expired: "This room expired after inactivity. Create or join another room.",
};

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue(value[key])]));
  }
  return value;
}

async function digest(text) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function makeSeat(seat) {
  return { seat, tokenHash: null, connectionId: null, ready: false, recipe: null, profileBinding: null };
}

function resetReadiness(seat) {
  seat.ready = false;
  seat.profileBinding = null;
}

function setupVictoryTarget(room, state) {
  return room.victoryTarget ?? (room.match ? victoryTarget(state ?? restoreMatch(room.match)) : DEFAULT_VICTORY_TARGET);
}

function upgradeRoom(room) {
  if (room.schemaVersion === 1) {
    room.schemaVersion = ROOM_SCHEMA_VERSION;
    room.rewardEntitlements = [];
    // Older matches can finish, but their launch did not bind a profile or rules version.
    for (const seat of room.seats) {
      if (room.lifecycle === "active") seat.profileBinding = null;
      else resetReadiness(seat);
    }
  }
  if (room.schemaVersion !== ROOM_SCHEMA_VERSION) throw new Error("Unsupported room record version");
  return room;
}

function pendingRewards(room, seat) {
  return room.rewardEntitlements.filter(reward => !reward.acknowledged && (seat === undefined || reward.seat === seat));
}

function recordMatchRewards(room, result) {
  if (!room.matchRewardBindings) return;
  for (const [index, profileBinding] of room.matchRewardBindings.entries()) {
    if (!profileBinding) continue;
    const reward = calculateMatchReward(result, ACTORS[index], room.matchRewardRulesVersion);
    if (!reward?.eligible) continue;
    const seat = index + 1;
    room.rewardEntitlements.push({
      ...reward,
      seat,
      receiptId: reward.matchId + ":" + seat,
      profileBinding,
      acknowledged: false,
    });
  }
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

function rejectProtocol(socket) {
  sendError(socket, "protocol_mismatch", "This game build is incompatible with the multiplayer service. Refresh or update the game.");
  if (socket.readyState === OPEN) socket.close(1008, "protocol_mismatch");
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
    const tokenHash = await digest(token);
    let { room, reason } = await this.loadRoom();
    if (creating && (room || reason !== "room_not_found")) {
      return failure("room_exists", "That room code is already in use.", 409);
    }
    if (!creating && (!room || room.lifecycle === "closed")) {
      return failure(reason, roomErrors[reason], reason === "room_not_found" ? 404 : 410);
    }

    const now = Date.now();
    if (creating) {
      room = {
        schemaVersion: ROOM_SCHEMA_VERSION,
        roomCode,
        createdAt: now,
        lastActivityAt: now,
        revision: 0,
        match: null,
        lifecycle: "lobby",
        victoryTarget: DEFAULT_VICTORY_TARGET,
        seats: [makeSeat(1), makeSeat(2)],
        recentActions: [],
        rewardEntitlements: [],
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
      sendError(socket, "rate_limited", "Too many messages. Reconnect in a moment.");
      socket.close(1008, "rate_limited");
      return;
    }

    const message = parseClientMessage(raw);
    if ((attachment.seat && attachment.protocolVersion !== PROTOCOL_VERSION) ||
        (!message && hasMismatchedProtocol(raw))) {
      rejectProtocol(socket);
      return;
    }
    if (!message) {
      sendError(socket, "invalid_message", "The multiplayer message is invalid. Refresh if your game is out of date.");
      return;
    }
    if (message.type === "auth") {
      if (attachment.seat) sendError(socket, "already_authenticated", "This connection already owns a seat.");
      else await this.authenticate(socket, message);
      return;
    }
    if (!attachment.seat) {
      sendError(socket, "authentication_required", "Authenticate this seat first.", message.actionId);
      return;
    }

    // Finish asynchronous hashing before loading the record. From load to
    // persistence, the Durable Object storage gates serialize room updates.
    const fingerprint = message.type === "action" ? await digest(JSON.stringify(canonicalValue({
      action: message.action, decisionId: message.decisionId, expectedRevision: message.expectedRevision,
    }))) : null;
    const { room, reason, closure } = await this.loadRoom();
    if (!room) {
      terminate(socket, reason);
      return;
    }
    const seat = room.seats[attachment.seat - 1];
    if (seat.connectionId !== attachment.connectionId || socket.readyState !== OPEN) {
      this.closeStaleSocket(socket);
      return;
    }
    if (message.type === "reward-ack") {
      await this.acknowledgeReward(room, seat, socket, message.receiptId, closure);
      return;
    }
    if (room.lifecycle === "closed") {
      sendError(socket, "room_closed", roomErrors.room_closed);
      return;
    }

    switch (message.type) {
      case "deck":
        await this.selectDeck(room, seat, socket, message.recipe);
        break;
      case "set-victory-target":
        await this.selectVictoryTarget(room, seat, socket, message.victoryTarget);
        break;
      case "ready":
      case "rematch":
        await this.setReady(room, seat, socket, message);
        break;
      case "action":
        await this.takeAction(room, seat, socket, message, fingerprint);
        break;
      case "leave":
        if (room.lifecycle === "active") sendError(socket, "match_active", "Concede the match before closing this room.");
        else await this.endRoom("room_closed", room);
        break;
    }
  }

  async authenticate(socket, { token, catalogVersion }) {
    if (catalogVersion !== await getCatalogVersion(catalog.cardsById)) {
      sendError(socket, "catalog_mismatch", "This game build is incompatible with this room. Refresh or update the game.");
      if (socket.readyState === OPEN) socket.close(1008, "catalog_mismatch");
      return;
    }
    const tokenHash = await digest(token);
    const { room, reason, closure } = await this.loadRoom();
    if (socket.readyState !== OPEN) return;
    if (!room) {
      terminate(socket, reason);
      return;
    }
    const attachment = socket.deserializeAttachment();
    if (attachment.seat) {
      sendError(socket, "already_authenticated", "This connection already owns a seat.");
      return;
    }
    if (attachment.deadline <= Date.now()) {
      sendError(socket, "auth_timeout", "Authentication timed out. Reconnect to this room.");
      socket.close(1008, "auth_timeout");
      return;
    }
    const seat = room.seats.find(candidate => candidate.tokenHash === tokenHash);
    if (!seat) {
      sendError(socket, "invalid_token", "This saved reconnect credential does not own a seat in this room.");
      socket.close(1008, "invalid_token");
      return;
    }
    if (room.lifecycle === "closed" && !pendingRewards(room, seat.seat).length) {
      terminate(socket, "room_closed");
      return;
    }

    seat.connectionId = crypto.randomUUID();
    socket.serializeAttachment({ ...attachment, seat: seat.seat, connectionId: seat.connectionId, protocolVersion: PROTOCOL_VERSION });
    const state = this.startIfReady(room);
    if (state) await this.commit(room);
    else if (closure) await this.ctx.storage.put("closure", closure);
    else await this.ctx.storage.put("room", room);
    for (const other of this.ctx.getWebSockets()) {
      if (other !== socket && other.deserializeAttachment()?.seat === seat.seat) this.closeStaleSocket(other);
    }
    send(socket, "authenticated", { seat: seat.seat });
    this.broadcast(room, undefined, state);
  }

  closeStaleSocket(socket) {
    sendError(socket, "stale_connection", "This seat was reconnected in another tab or window.");
    if (socket.readyState === OPEN) socket.close(4001, "stale_connection");
  }

  async selectDeck(room, seat, socket, recipe) {
    if (room.lifecycle === "active") {
      sendError(socket, "match_active", "Decks are locked until the match finishes.");
      return;
    }
    if (!validateRoomRecipe(recipe).valid) {
      sendError(socket, "invalid_deck", "Choose a legal 50-card deck containing only ordinary collectible cards.");
      return;
    }
    const nextRecipe = canonicalValue(recipe);
    if (JSON.stringify(seat.recipe) === JSON.stringify(nextRecipe)) {
      this.sendSnapshot(socket, room);
      return;
    }
    seat.recipe = nextRecipe;
    resetReadiness(seat);
    await this.commit(room);
    this.broadcast(room);
  }

  async setReady(room, seat, socket, { type, ready, profileBinding, victoryTarget: target }) {
    if (room.lifecycle !== (type === "ready" ? "lobby" : "complete")) {
      sendError(socket, "invalid_room_state", "Readiness is unavailable at this point in the match.");
      return;
    }
    if (ready && target !== undefined && target !== setupVictoryTarget(room)) {
      sendError(socket, "stale_victory_target", "The victory target changed. Review the current target and confirm readiness again.");
      this.sendSnapshot(socket, room);
      return;
    }
    if (ready && !validateRoomRecipe(seat.recipe).valid) {
      sendError(socket, "invalid_deck", "Select a legal deck before confirming readiness.");
      return;
    }
    if (ready && room.seats.some(participant => pendingRewards(room, participant.seat).length >= MAX_PENDING_REWARDS_PER_SEAT)) {
      sendError(socket, "pending_rewards_full", "A seat has too many unsaved rewards. Save pending rewards or close the room and create another.");
      return;
    }
    if (seat.ready === ready && seat.profileBinding === profileBinding) {
      this.sendSnapshot(socket, room);
      return;
    }
    seat.ready = ready;
    seat.profileBinding = profileBinding;
    const state = this.startIfReady(room);
    await this.commit(room);
    this.broadcast(room, undefined, state);
  }

  async selectVictoryTarget(room, seat, socket, target) {
    if (seat.seat !== 1) {
      sendError(socket, "host_required", "Only the room host can choose the victory target.");
      return;
    }
    if (room.lifecycle === "active") {
      sendError(socket, "match_active", "The victory target is locked until the match finishes.");
      return;
    }
    if (setupVictoryTarget(room) === target) {
      this.sendSnapshot(socket, room);
      return;
    }
    room.victoryTarget = target;
    room.seats.forEach(resetReadiness);
    await this.commit(room);
    this.broadcast(room);
  }

  startIfReady(room) {
    if (!["lobby", "complete"].includes(room.lifecycle) ||
        !room.seats.every(seat => seat.ready) || this.currentSockets(room).size !== 2) return;
    const [player, rival] = room.seats;
    const decksById = createRoomDecks(player.recipe, rival.recipe);
    room.victoryTarget = setupVictoryTarget(room);
    room.match = createMatch({ decksById, victoryTarget: room.victoryTarget });
    room.matchRewardRulesVersion = MATCH_REWARD_RULES_VERSION;
    room.matchRewardBindings = room.seats.map(seat => seat.profileBinding);
    // A new match may retire saved receipts, but any unsaved receipt still belongs to its original seat.
    room.rewardEntitlements = pendingRewards(room);
    room.lifecycle = "active";
    room.recentActions = [];
    room.revision += 1;
    return restoreMatch(room.match);
  }

  async takeAction(room, seat, socket, message, fingerprint) {
    const { action, actionId, matchId, decisionId, expectedRevision } = message;
    const fail = (code, reason) => sendError(socket, code, reason, actionId);
    if (matchId !== room.match?.matchId) {
      fail("wrong_match", "This action belongs to a different match.");
      this.sendSnapshot(socket, room);
      return;
    }
    const previous = room.recentActions.find(record => record.actionId === actionId);
    if (previous) {
      if (previous.seat === seat.seat && previous.fingerprint === fingerprint) {
        send(socket, "ack", { actionId, matchId, revision: previous.revision, duplicate: true });
      } else fail("action_id_conflict", "This action ID was already used for a different action.");
      this.sendSnapshot(socket, room);
      return;
    }
    if (expectedRevision !== room.revision) {
      fail("stale_revision", "The match changed. Try again after it updates.");
      this.sendSnapshot(socket, room);
      return;
    }
    if (room.lifecycle !== "active") {
      fail("invalid_room_state", "This match is finished.");
      return;
    }
    const conceding = action.type === "concede";
    if (conceding ? decisionId !== null : this.currentSockets(room).size !== 2) {
      fail(conceding ? "stale_decision" : "paused", conceding ? "The concession is invalid." : "Waiting for the other player to reconnect.");
      return;
    }
    const actor = ACTORS[seat.seat - 1];
    const result = applyAction(room.match, actor, action, { decisionId });
    if (!result.ok) {
      fail(result.code ?? "illegal_action", result.reason);
      if (result.code === "stale_decision") this.sendSnapshot(socket, room, result.state);
      return;
    }

    room.match = result.checkpoint;
    room.revision += 1;
    if (room.recentActions.length >= MAX_RECENT_ACTIONS) room.recentActions.shift();
    room.recentActions.push({ actionId, seat: seat.seat, fingerprint, revision: room.revision });
    if (result.state.matchResult) {
      room.lifecycle = "complete";
      recordMatchRewards(room, result.state.matchResult);
      for (const participant of room.seats) resetReadiness(participant);
    }
    await this.commit(room);
    send(socket, "ack", { actionId, matchId, revision: room.revision, duplicate: false });
    this.broadcast(room, undefined, result.state);
  }

  async acknowledgeReward(room, seat, socket, receiptId, closure) {
    const reward = room.rewardEntitlements.find(entry => entry.seat === seat.seat && entry.receiptId === receiptId);
    if (!reward) {
      sendError(socket, "reward_not_found", "This receipt is unavailable for your seat.");
      return;
    }
    if (!reward.acknowledged) {
      reward.acknowledged = true;
      if (closure) {
        if (!pendingRewards(room).length) {
          delete closure.room;
          delete closure.rewardDeleteAt;
        }
        await this.ctx.storage.put("closure", closure);
      } else await this.ctx.storage.put("room", room);
    }
    send(socket, "reward-acknowledged", { receiptId });
    if (closure && !pendingRewards(room, seat.seat).length) {
      terminate(socket, "room_closed", "Your match rewards were saved. A player closed this room.");
    }
    else this.sendSnapshot(socket, room);
  }

  async commit(room, now = Date.now()) {
    room.lastActivityAt = now;
    await this.ctx.storage.put("room", room);
  }

  currentSockets(room, excludedSocket) {
    const sockets = new Map();
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === excludedSocket || socket.readyState !== OPEN) continue;
      const attachment = socket.deserializeAttachment();
      if (attachment?.seat && attachment.protocolVersion === PROTOCOL_VERSION &&
          room.seats[attachment.seat - 1].connectionId === attachment.connectionId) {
        sockets.set(attachment.seat, socket);
      }
    }
    return sockets;
  }

  snapshot(room, sockets, seat, state) {
    return {
      roomCode: room.roomCode,
      createdAt: room.createdAt,
      lastActivityAt: room.lastActivityAt,
      revision: room.revision,
      lifecycle: room.lifecycle,
      victoryTarget: room.lifecycle === "active" ? victoryTarget(state) : setupVictoryTarget(room, state),
      seats: room.seats.map(participant => ({
        seat: participant.seat,
        claimed: Boolean(participant.tokenHash),
        connected: sockets.has(participant.seat),
        ready: participant.ready,
        hasDeck: Boolean(participant.recipe),
      })),
      selectedRecipe: room.lifecycle === "active" ? null : room.seats[seat - 1].recipe,
      matchRewardRulesVersion: room.matchRewardRulesVersion ?? null,
      rewardEntitlements: room.rewardEntitlements.filter(reward => reward.seat === seat &&
        (!reward.acknowledged || reward.matchId === room.match?.matchId)),
      match: state ? projectMatch(state, ACTORS[seat - 1]) : null,
    };
  }

  sendSnapshot(socket, room, state = room.match ? restoreMatch(room.match) : null) {
    const { seat } = socket.deserializeAttachment();
    send(socket, "snapshot", { room: this.snapshot(room, this.currentSockets(room), seat, state) });
  }

  broadcast(room, excludedSocket, state = room.match ? restoreMatch(room.match) : null) {
    const sockets = this.currentSockets(room, excludedSocket);
    for (const [seat, socket] of sockets) send(socket, "snapshot", { room: this.snapshot(room, sockets, seat, state) });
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
    if (room) {
      return { room: upgradeRoom(room) };
    }
    const closure = records.get("closure");
    if (closure && closure.deleteAt > Date.now()) {
      if (closure.room && closure.rewardDeleteAt > Date.now()) {
        return { room: closure.room, reason: closure.reason, deleteAt: closure.rewardDeleteAt, closure };
      }
      if (closure.room) {
        delete closure.room;
        delete closure.rewardDeleteAt;
        await this.ctx.storage.put("closure", closure);
        for (const socket of this.ctx.getWebSockets()) terminate(socket, closure.reason);
      }
      return { reason: closure.reason, deleteAt: closure.deleteAt };
    }
    if (closure) {
      // Removing individual keys leaves Durable Object storage metadata behind.
      await Promise.all([this.ctx.storage.deleteAlarm(), this.ctx.storage.deleteAll()]);
      if (closure.room) for (const socket of this.ctx.getWebSockets()) terminate(socket, closure.reason);
    }
    return { reason: "room_not_found" };
  }

  async endRoom(reason, room) {
    const deleteAt = Date.now() + this.ttl;
    const closure = { reason, deleteAt };
    if (room && pendingRewards(room).length) {
      // Closing removes gameplay and new joins immediately. The previous inactivity deadline still applies to recovery.
      room.lifecycle = "closed";
      for (const seat of room.seats) resetReadiness(seat);
      closure.room = room;
      closure.rewardDeleteAt = room.lastActivityAt + this.ttl;
    }
    await this.ctx.storage.transaction(async (txn) => {
      await txn.delete("room");
      await txn.put("closure", closure);
      await txn.setAlarm(closure.rewardDeleteAt ?? deleteAt);
    });
    const sockets = room ? this.currentSockets(room) : new Map();
    for (const socket of this.ctx.getWebSockets()) {
      const seat = socket.deserializeAttachment()?.seat;
      if (closure.room && sockets.get(seat) === socket && pendingRewards(room, seat).length) {
        this.sendSnapshot(socket, room);
      } else terminate(socket, reason);
    }
  }

  async alarm() {
    const { room, deleteAt } = await this.loadRoom();
    // Activity records the new expiration without rewriting the alarm on every turn.
    // When an older alarm fires, schedule the current deadline if the room is still active.
    if (deleteAt) await this.ctx.storage.setAlarm(deleteAt);
    else if (room) await this.ctx.storage.setAlarm(room.lastActivityAt + this.ttl);
  }
}
