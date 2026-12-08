import { MAP, SPACE_TYPES, circuitDistance, nextSpaceId, usesPlaytestRules } from './config.js';
import { getParticipantStatuses } from './shared-status.js';

function jump(search, label, element) {
  return Object.freeze({ effect: 'transport', scope: 'movement-destination', search, targetLabel: label, element, skipRoll: true });
}

export const TRANSPORTATION_SPELLS = Object.freeze({
  card_363: jump('vacant', 'Nearest vacant territory'),
  card_375: jump('element', 'Nearest Earth territory', 'Earth'),
  card_403: jump('element', 'Nearest Water territory', 'Water'),
  card_415: jump('element', 'Nearest Fire territory', 'Fire'),
  card_423: jump('element', 'Nearest Air territory', 'Air'),
  card_463: jump('special', 'Nearest Base, checkpoint, or Exchange'),
  card_480: Object.freeze({ effect: 'transport', scope: 'player', search: 'base', skipRoll: true }),
});

export function facingElementDestination(territories, origin, direction, element) {
  let id = origin;
  for (let distance = 1; distance <= MAP.spaces.length; distance++) {
    id = nextSpaceId(id, direction);
    if (territories[id]?.element === element) return id;
  }
  return undefined;
}

export function pendingSetupJump(state, actor) {
  const participant = state.participants[actor];
  const element = participant?.setupJumpElement;
  if (!usesPlaytestRules(state) || !element) return null;
  const destination = facingElementDestination(state.territories, participant.position, participant.direction, element);
  return destination === undefined ? null : { element, destination };
}

function qualifies(state, spell, space) {
  const tile = state.territories[space.id];
  switch (spell.search) {
    case 'special': return SPACE_TYPES[space.type].special;
    case 'element': return tile?.element === spell.element;
    case 'vacant': return tile && !tile.owner && !tile.creature;
    default: return false;
  }
}

function destinationTarget(state, actor, id, participant, spaceId, distance, postMovement) {
  const recipient = state.participants[participant];
  const tile = state.territories[spaceId];
  const terrain = tile?.element ?? SPACE_TYPES[MAP.spaces[spaceId].type].label;
  const occupancy = tile ? ` · ${tile.owner ? state.participants[tile.owner].name : 'Vacant'}` : '';
  const square = `Space ${spaceId} · ${terrain}${occupancy}`;
  const label = distance === undefined ? `${recipient.name} → ${square}` :
    `${square} · ${distance} circuit ${distance === 1 ? 'edge' : 'edges'}`;
  const ownArrival = participant === actor;
  let summary = ownArrival ? `Teleport to space ${spaceId} and resolve that landing.` : `Relocate ${recipient.name} to Base.`;
  if (!postMovement) {
    const landing = state.postMovementActions ? 'resolve the landing' : 'resolve the board-action phase';
    summary += ownArrival ? ' Skip your die roll.' : ` Skip your die roll and ${landing} from your current space.`;
  }
  const commitKey = JSON.stringify([recipient.position, state.participants[actor].position, recipient.checkpoints,
    tile?.element, tile?.owner, tile?.creature?.instance?.instanceId, getParticipantStatuses(recipient)]);
  return { id, participant, spaceId, distance, label, summary, commitKey,
    destination: { kind: 'territory', id: spaceId } };
}

export function transportationTargets(state, actor, spell, { postMovement = false } = {}) {
  if (spell.search === 'base') {
    return Object.keys(state.participants).map(id => destinationTarget(state, actor, id, id, 0, undefined, postMovement));
  }
  const origin = state.participants[actor].position;
  const eligible = MAP.spaces.filter(space => space.id !== origin && qualifies(state, spell, space));
  const distances = eligible.map(space => circuitDistance(origin, space.id));
  const nearest = Math.min(...distances);
  return eligible.flatMap((space, index) => distances[index] === nearest ?
    [destinationTarget(state, actor, space.id, actor, space.id, nearest, postMovement)] : []);
}
