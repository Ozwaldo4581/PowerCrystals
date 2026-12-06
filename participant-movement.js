import { MAP, nextSpaceId } from './config.js';
import { movementDirectionOptions, movementDirectionStatus } from './movement-status.js';

const opposingRouteStops = Object.freeze({ card_126: { terrain: 'Water', name: 'Water Horse' } });

export function hasRouteStopAbility(cardId) {
  return Object.hasOwn(opposingRouteStops, cardId);
}

/** Entered space IDs, excluding departure. A zero roll traverses no edges. */
export function traverse(startId, total, direction = 'clockwise') {
  if (!Number.isInteger(total) || total < 0) throw new Error(`Invalid movement total: ${total}`);
  if (!Number.isInteger(startId) || !MAP.spaces[startId]) throw new Error(`Invalid start space: ${startId}`);
  const path = [];
  let current = startId;
  for (let i = 0; i < total; i++) {
    current = nextSpaceId(current, direction);
    path.push(current);
  }
  return path;
}

function forcedStop(state, actor, spaceId, isSnareActive) {
  const tile = state.territories[spaceId];
  if (!tile?.creature || !tile.owner) return null;
  if (tile.status?.id === 'snare' && (!isSnareActive || isSnareActive(tile.status))) return { kind: 'snare', label: 'Snare' };
  const ability = opposingRouteStops[tile.creature.instance.cardId];
  return tile.owner !== actor && ability?.terrain === tile.element ? { kind: 'creature', label: ability.name } : null;
}

/** Build the same edge-limited route for commitment, forecasts and public previews. */
export function planMovementRoute(state, actor, total, {
  status, startId = state.participants[actor].position, direction, isSnareActive,
} = {}) {
  const chosenDirection = direction ?? movementDirectionOptions(state.participants[actor].direction,
    (status === undefined ? movementDirectionStatus(state, actor) : status)?.id)[0];
  const path = traverse(startId, total, chosenDirection);
  for (let index = 0; index < path.length; index++) {
    const spaceId = path[index];
    const reason = forcedStop(state, actor, spaceId, isSnareActive);
    if (reason) return { path: path.slice(0, index + 1), destination: spaceId, direction: chosenDirection, stopSpaceId: spaceId, stopReason: reason };
  }
  return { path, destination: path.at(-1) ?? startId, direction: chosenDirection, stopSpaceId: null, stopReason: null };
}
