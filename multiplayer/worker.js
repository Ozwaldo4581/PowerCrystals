import { failure, makeRoomCode, ROOM_CODE_PATTERN } from "./protocol.js";

export { Room } from "./room.js";

const ROOMS_PATH = "/api/rooms";
const CREATE_ATTEMPTS = 3;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function allowedOrigin(request, url, configuration = "") {
  const origin = request.headers.get("Origin");
  if (!origin) return null;

  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }

  // Match serialized browser origins exactly, including non-default ports.
  const localHttp = parsed.protocol === "http:" &&
    LOOPBACK_HOSTS.has(url.hostname) && LOOPBACK_HOSTS.has(parsed.hostname);
  if (parsed.origin !== origin || (parsed.protocol !== "https:" && !localHttp)) return null;
  if (origin === url.origin) return origin;
  const configured = typeof configuration === "string" &&
    configuration.split(",").some((entry) => entry.trim() === origin);
  return configured ? origin : null;
}

function withCors(response, origin) {
  const cors = new Headers(response.headers);
  cors.append("Vary", "Origin");
  cors.set("Access-Control-Allow-Origin", origin);
  return new Response(response.body, { status: response.status, headers: cors });
}

function matchRoute(path) {
  if (path === ROOMS_PATH) return { operation: "create", method: "POST" };
  const match = /^\/api\/rooms\/([^/]{1,64})\/(join|socket)$/.exec(path);
  if (!match) return null;
  const [, roomCode, operation] = match;
  return { roomCode, operation, method: operation === "socket" ? "GET" : "POST" };
}

function preflight(request, origin, method) {
  if (method !== "POST" || request.headers.get("Access-Control-Request-Method") !== method ||
      request.headers.get("Access-Control-Request-Headers")) {
    return withCors(failure("invalid_preflight", "This cross-origin request is unsupported.", 400), origin);
  }
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": method,
      "Access-Control-Max-Age": "600",
      Vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
    },
  });
}

async function hasBody(request) {
  const length = request.headers.get("Content-Length");
  if (length !== null && length !== "0") return true;
  if (!request.body) return false;

  // Workerd can represent a bodyless network POST as an empty stream.
  const reader = request.body.getReader();
  const { done } = await reader.read();
  if (!done) await reader.cancel();
  return !done;
}

async function createRoom(env, origin) {
  for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt += 1) {
    const roomCode = makeRoomCode();
    const stub = env.ROOMS.getByName(roomCode);
    const response = await stub.fetch(`${origin}${ROOMS_PATH}/${roomCode}/create`, { method: "POST" });
    if (response.status !== 409) return response;
    await response.body?.cancel();
  }
  return failure("create_failed", "Room creation failed. Please try again.", 503);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) {
      return failure("not_found", "This endpoint serves private game rooms.", 404);
    }

    const origin = allowedOrigin(request, url, env.ALLOWED_ORIGINS);
    if (!origin) {
      return failure("origin_not_allowed", "This page origin is not allowed to connect.", 403);
    }
    const reply = (code, message, status) => withCors(failure(code, message, status), origin);
    const route = matchRoute(url.pathname);
    if (!route) return reply("not_found", "This room endpoint does not exist.", 404);
    if (url.search) return reply("invalid_request", "Room endpoints do not accept query parameters.", 400);
    if (route.roomCode && !ROOM_CODE_PATTERN.test(route.roomCode)) {
      return reply("invalid_room_code", "Enter a 24-character invitation code.", 400);
    }
    if (request.method === "OPTIONS") return preflight(request, origin, route.method);
    if (request.method !== route.method) {
      return reply("method_not_allowed", "This room endpoint does not support that method.", 405);
    }
    if (route.operation === "socket" && request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return reply("upgrade_required", "Connect to this endpoint with a WebSocket.", 426);
    }

    try {
      if (route.method === "POST" && await hasBody(request)) {
        return reply("invalid_request", "Room endpoints do not accept a request body.", 400);
      }
      if (route.operation === "create") return withCors(await createRoom(env, url.origin), origin);

      const stub = env.ROOMS.getByName(route.roomCode);
      const response = route.operation === "join" ? await stub.fetch(url.href, { method: "POST" }) : await stub.fetch(request);
      return response.status === 101 ? response : withCors(response, origin);
    } catch {
      return reply("service_unavailable", "The room service is temporarily unavailable. Please try again.", 503);
    }
  },
};
