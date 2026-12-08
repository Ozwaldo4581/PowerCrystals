import { isVictoryTarget } from '../config.js';
import { isMatchAction } from './runtime.js';

export const PROTOCOL_VERSION = 2;
export const ROOM_CODE_PATTERN = /^[0-9A-F]{24}$/;
export const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
export const MAX_MESSAGE_BYTES = 16_384;

const ACTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const PROFILE_BINDING_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const encoder = new TextEncoder();
const fields = Object.freeze({
  auth: ['token', 'catalogVersion'],
  deck: ['recipe'],
  'set-victory-target': ['victoryTarget'],
  ready: ['ready', 'profileBinding'],
  action: ['actionId', 'matchId', 'expectedRevision', 'decisionId', 'action'],
  rematch: ['ready', 'profileBinding'],
  'reward-ack': ['receiptId'],
  leave: [],
});

function randomHex(length) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export const makeRoomCode = () => randomHex(12).toUpperCase();
export const makeToken = () => randomHex(32);

export function roomResponse(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function failure(code, message, status) {
  return roomResponse({ code, message }, status);
}

const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const string = (value, maximum) => typeof value === 'string' && value.length > 0 && value.length <= maximum;

export function isClientMessage(message) {
  if (!object(message) || message.v !== PROTOCOL_VERSION || typeof message.type !== 'string' || !Object.hasOwn(fields, message.type)) return false;
  const required = fields[message.type];
  const providesVictoryTarget = (message.type === 'ready' || message.type === 'rematch') && Object.hasOwn(message, 'victoryTarget');
  if (Object.keys(message).length !== required.length + 2 + Number(providesVictoryTarget) ||
      !Object.hasOwn(message, 'v') || !Object.hasOwn(message, 'type') ||
      !required.every(key => Object.hasOwn(message, key))) return false;
  switch (message.type) {
    case 'auth': return typeof message.token === 'string' && TOKEN_PATTERN.test(message.token) && string(message.catalogVersion, 128);
    case 'deck': return object(message.recipe);
    case 'set-victory-target': return isVictoryTarget(message.victoryTarget);
    case 'ready':
    case 'rematch': return typeof message.ready === 'boolean' && (!providesVictoryTarget || isVictoryTarget(message.victoryTarget)) &&
      (message.profileBinding === null ||
      (message.ready && typeof message.profileBinding === 'string' && PROFILE_BINDING_PATTERN.test(message.profileBinding)));
    case 'reward-ack': return string(message.receiptId, 132);
    case 'action': return typeof message.actionId === 'string' && ACTION_ID_PATTERN.test(message.actionId) &&
      string(message.matchId, 128) && Number.isSafeInteger(message.expectedRevision) && message.expectedRevision >= 0 &&
      isMatchAction(message.action) && (message.action.type === 'concede' ? message.decisionId === null : string(message.decisionId, 2048));
    case 'leave': return true;
    default: return false;
  }
}

function decodeClientMessage(raw) {
  if (!string(raw, MAX_MESSAGE_BYTES) || encoder.encode(raw).byteLength > MAX_MESSAGE_BYTES) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function parseClientMessage(raw) {
  const message = decodeClientMessage(raw);
  return isClientMessage(message) ? message : null;
}

export function hasMismatchedProtocol(raw) {
  const message = decodeClientMessage(raw);
  return object(message) && Number.isSafeInteger(message.v) && message.v !== PROTOCOL_VERSION;
}
