export const PROTOCOL_VERSION = 1;
export const ROOM_CODE_PATTERN = /^[0-9A-F]{24}$/;
export const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function makeRoomCode() {
  return randomHex(12).toUpperCase();
}

export function makeToken() {
  return randomHex(32);
}

function randomHex(length) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

export function roomResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function failure(code, message, status) {
  return roomResponse({ code, message }, status);
}
