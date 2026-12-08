import { MAP, usesPhase40 } from './config.js';

function fixedRoll(number, rounds) {
  return { name: `Roll ${number}`, classification: 'movement', polarity: 'neutral', scope: 'player',
    effect: `${rounds ? 'Each roll is' : 'Next roll is'} exactly ${number}.`,
    results: Object.freeze([number]), rounds, duration: rounds ? 'phase' : 'next-roll' };
}

function player(name, classification, polarity, effect, rounds, duration = rounds ? 'phase' : 'persistent') {
  return { name, classification, polarity, scope: 'player', effect, duration, rounds };
}

function territory(name, classification, effect, duration = 'persistent') {
  return { name, classification, scope: 'territory', effect, duration };
}

const definitions = {
  sprint: { ...player('Sprint', 'movement', 'neutral', 'Each roll is 6–8, equally likely.', 2), results: Object.freeze([6, 7, 8]) },
  drag: { ...player('Drag', 'movement', 'neutral', 'Each roll is 1–3, equally likely.', 2), results: Object.freeze([1, 2, 3]) },
  'roll-zero': fixedRoll(0),
  'roll-one': fixedRoll(1),
  'roll-two': fixedRoll(2),
  'roll-three': fixedRoll(3),
  'roll-five': fixedRoll(5, 2),
  'roll-six': fixedRoll(6),
  'roll-eight': fixedRoll(8),
  'reverse-step': { ...player('Reverse Step', 'movement', 'neutral', 'Reverse the direction of the next rolled movement.', undefined, 'next-roll'), routeDirection: 'reverse' },
  'direction-choice': { ...player('Direction choice', 'movement', 'positive', 'Choose clockwise or counterclockwise for the next rolled movement.', undefined, 'next-roll'), routeDirection: 'choice' },
  'spell-guard': player('Spell Guard', 'protection', 'positive', 'Negates the next single-target spell or activated ability except status cleansing.', undefined, 'negated-target-effect'),
  'toll-lock': player('Toll Lock', 'economy', 'negative', 'Cannot collect tolls.', 2),
  'war-chant': player('War Chant', 'combat', 'positive', 'Your creatures gain 20 Attack in combat.', 4),
  'toll-share': player('Toll Share', 'economy', 'positive', 'The bank pays you half of each toll the other player actually collects.', undefined, 'until-base'),
  'land-freeze': player('Land Freeze', 'protection', 'neutral', 'Your territories cannot increase or decrease in level.', 3),
  'hand-stipend': player('Hand Stipend', 'economy', 'positive', 'Gain 10 C per card in your hand at turn start, before drawing.', undefined, 'until-base'),
  bounty: player('Bounty', 'economy', 'positive', 'Gain 200 C each time one of your combat sources destroys an opposing creature.', 4),
  'curse-ward': player('Curse Ward', 'protection', 'positive', 'Single-target effects cannot apply a status to your already status-bearing territories.', 8),
  truce: player('Truce', 'restriction', 'neutral', 'You pay no tolls and cannot invade enemy territories.', 2),
  'open-roads': player('Open Roads', 'economy', 'positive', 'You pay no tolls and can still invade enemy territories.', 3),
  'summon-ban': player('Summon Ban', 'restriction', 'negative', 'You cannot use creature cards, including creature assists.', 2),
  'gentle-chant': player('Gentle Chant', 'combat', 'negative', 'Your creatures deal half damage in combat.', 3),
  'far-command': { ...player('Remote command', 'restriction', 'positive', 'Your normal command may target any owned territory.', 2), identity: 'remote-command' },
  'quick-command': { ...player('Remote command', 'restriction', 'positive', 'Your normal command may target any owned territory.', undefined, 'next-complete-turn'), identity: 'remote-command' },
  'guard-chant': player('Guard Chant', 'combat', 'positive', 'Your creatures gain 20 Health in combat.', 4),
  'beast-form': player('Beast Form', 'combat', 'neutral', 'Your participating creature temporarily becomes Thunder Lizard during combat.', 3),
  'bonus-share': player('Bonus Share', 'economy', 'positive', 'The bank copies the other player’s qualifying Base bonus to you.', 2),
  'lap-boost': player('Lap Boost', 'economy', 'positive', 'Your next Base arrival pays 1.5 times the bonus if you qualify for one.', undefined, 'until-base'),
  'free-summons': player('Free Summons', 'economy', 'positive', 'Pay 0 C to deploy a hand creature if a deployed creature has a higher printed crystal cost.', undefined, 'until-base'),
  'free-casting': player('Free Casting', 'economy', 'positive', 'Your hand cards cost 0 C. Ownership requirements, additional discards, and activated-ability costs still apply.', 3),
  'double-cost': player('Double Cost', 'economy', 'negative', 'Your creature and item cards cost twice as many crystals.', undefined, 'until-base'),
  'terrain-break': territory('Terrain Break', 'combat', 'The creature receives no terrain Health bonus in combat.'),
  'half-toll': territory('Half Toll', 'economy', 'The territory collects half its usual toll.'),
  'heavy-toll': territory('Heavy Toll', 'economy', 'The territory collects 1.5 times its usual toll. The creature loses 10 Health in combat.'),
  sanctum: territory('Sanctum', 'protection', 'Spells and activated abilities cannot change Health or Max Health. The territory cannot decrease in level.'),
  'battle-fervor': territory('Battle Fervor', 'combat', 'The creature gains 30 Attack and 30 Health in combat.'),
  fever: territory('Fever', 'combat', 'The creature loses 20 Attack and 20 Health in combat.'),
  'land-ward': territory('Land Ward', 'protection', 'Single-target spells and activated abilities cannot select this territory except to cleanse statuses.'),
  'wild-form': territory('Wild Form', 'combat', 'Combat Attack and Health start at the same randomly chosen multiple of 10 from 10 to 70.'),
  'terrain-bond': territory('Terrain Bond', 'combat', 'The creature receives terrain Health on every terrain.'),
  'safe-haven': territory('Safe Haven', 'restriction', 'This territory cannot be invaded and collects no toll.'),
  'life-ward': territory('Life Ward', 'protection', 'Spells and activated abilities cannot change Health or Max Health.'),
  'long-march': territory('Long March', 'movement', 'A normal Move command may reach any legal vacant territory.'),
  snare: { ...territory('Snare', 'movement', 'The first moving participant to enter must stop here.', 'phase'),
    rounds: 2, consumeOn: 'route-entry' },
  sleep: territory('Sleep', 'economy', 'This territory collects no toll.'),
  paralysis: territory('Paralysis', 'combat', 'This creature cannot attack, choose equipment, or use its ordinary activated or combat abilities.'),
  confusion: territory('Confusion', 'combat', 'After each damaging strike, take 30% of actual damage dealt, rounded down, as recoil.'),
  'bare-knuckles': territory('Bare Knuckles', 'combat', 'Combat here suppresses abilities, equipment benefits, and combat-status effects on both sides.'),
  'mirror-ward': territory('Mirror Ward', 'combat', 'Reflect all physical attack damage back at the attacker.'),
  'paid-shield': territory('Paid Shield', 'combat', 'Prevent all physical attack damage. The creature’s controller owes 3 C per point prevented.'),
  poison: territory('Poison', 'combat', 'After the attack sequence, lose 30% of permanent Max Health, rounded down, from exposed base Health.'),
  'hunger-curse': territory('Hunger Curse', 'combat', 'After the attack sequence, destroy one random card from this creature’s controller’s hand.'),
  'death-sentence': territory('Death Sentence', 'combat', 'Destroy this creature at the armed self-destruction stage.', 'combat-end'),
  'death-bounty': territory('Death Bounty', 'economy', 'If a spell or activated ability destroys this creature, the caster of Death Bounty gains 5 C per point of its permanent Max Health.', 'spell-destruction'),
  'land-lock': { name: 'Land Lock', classification: 'restriction', scope: 'area', duration: 'phase', rounds: 2,
    effect: 'Territories in Crystal Circuit cannot increase or decrease in level.' },
};

for (const [id, definition] of Object.entries(definitions)) {
  if (definition.scope === 'player') definition.identity ??= id;
  Object.freeze(Object.assign(definition, { id }));
}
Object.freeze(definitions);

export function statusDefinition(id) {
  return Object.hasOwn(definitions, id) ? definitions[id] : null;
}

export function statusEffectText(state, id) {
  const status = statusDefinition(id);
  if (usesPhase40(state) && status?.results?.length === 1) {
    const scope = status.rounds ? 'Each committed movement' : 'The next committed movement';
    return `${scope} travels exactly ${status.results[0]} ${status.results[0] === 1 ? 'step' : 'steps'}.`;
  }
  return status?.effect;
}

const noStatuses = Object.freeze([]);
const allStatuses = Object.freeze({ kind: 'all' });
const committedParticipantStatuses = new WeakSet();

export function restoreParticipantStatusInstances(state) {
  for (const participant of Object.values(state.participants)) {
    for (const status of getParticipantStatuses(participant)) committedParticipantStatuses.add(status);
  }
}

export function participantStatusIdentity(id) {
  return statusDefinition(id)?.identity ?? id;
}

/** Oldest to newest, with a replacement treated as a new application. */
export function getParticipantStatuses(participant) {
  return participant?.statuses ?? noStatuses;
}

export function getParticipantStatus(participant, id) {
  const identity = participantStatusIdentity(id);
  return getParticipantStatuses(participant).find(status => participantStatusIdentity(status.id) === identity);
}

export function hasParticipantStatus(participant, id) {
  return Boolean(getParticipantStatus(participant, id));
}

export function getRemovableParticipantStatuses(participant, { kind, identity } = allStatuses) {
  const statuses = getParticipantStatuses(participant);
  if (kind === 'all') return statuses;
  if (kind === 'specific') {
    const status = getParticipantStatus(participant, identity);
    return status ? [status] : noStatuses;
  }
  if (kind === 'positive' || kind === 'negative' || kind === 'neutral') {
    return statuses.filter(status => statusDefinition(status.id)?.polarity === kind);
  }
  return noStatuses;
}

export function sameStatusInstances(expected, actual) {
  return expected.length === actual.length && expected.every((status, index) => status === actual[index]);
}

function nextCompleteTurnRound(state, target) {
  const current = state.turnOrder.indexOf(state.activeParticipant);
  return state.round + Number(state.turnOrder.indexOf(target) <= current);
}

export function makeStatus(id, sourceCardId, target, appliedBy, state) {
  const definition = statusDefinition(id);
  if (!definition) throw new Error(`Unknown status: ${id}`);
  const { round, phase } = state;
  let expiry = { kind: definition.duration };
  if (definition.duration === 'phase') {
    expiry = { kind: 'phase', round: round + definition.rounds, phase, participant: state.activeParticipant ?? appliedBy };
  } else if (definition.duration === 'next-complete-turn') {
    expiry = { kind: definition.duration, round: nextCompleteTurnRound(state, target), participant: target };
  }
  return Object.freeze({ id, ...(definition.identity && { identity: definition.identity }),
    sourceCardId, target, appliedBy, round, phase, expiry: Object.freeze(expiry) });
}

export function statusDeadline(status, participants, { postMovementActions } = {}) {
  const { expiry } = status;
  const recipient = participants[expiry.participant]?.name ?? expiry.participant;
  const phase = postMovementActions && expiry.phase === 'Second Spell' ? 'post-movement actions' : expiry.phase;
  switch (expiry.kind) {
    case 'phase': return `Expires before ${recipient}’s Round ${expiry.round} ${phase}`;
    case 'next-roll': return 'Consumed on next roll';
    case 'until-base': return 'Expires at the next Base arrival';
    case 'next-complete-turn': return `Expires at the end of ${recipient}’s Round ${expiry.round} turn`;
    case 'negated-target-effect': return 'Consumed when it negates an eligible effect';
    case 'combat-end': return 'Triggers at the end of the next battle in which the creature participates';
    case 'spell-destruction': return 'Consumed when a spell or activated ability destroys the creature';
    default: return 'Persists until removed or replaced';
  }
}

const beforeOrAtMove = new Set(['Start', 'Draw', 'Spell', 'Move']);

export function projectedRollRound(state, participant, offset = 0, currentRollComplete = false) {
  const rollIndex = state.turnOrder.indexOf(participant);
  const nextRound = rollIndex < state.turnIndex || (currentRollComplete && rollIndex === state.turnIndex);
  return state.round + Number(nextRound) + offset;
}

/** Read a status at a projected roll without advancing the match or consuming the status. */
export function statusAtProjectedRoll(state, participant, status, offset = 0,
  currentRollComplete = false) {
  const expiry = status?.expiry;
  if (!expiry) return status;
  if (expiry.kind === 'next-roll') return offset && status.target === participant ? null : status;
  const rollIndex = state.turnOrder.indexOf(participant);
  const expiryIndex = state.turnOrder.indexOf(expiry.participant);
  const rollRound = projectedRollRound(state, participant, offset, currentRollComplete);
  const expiredEarlier = expiry.round < rollRound || (expiry.round === rollRound && expiryIndex < rollIndex);
  if (expiry.kind === 'next-complete-turn') return expiredEarlier ? null : status;
  if (expiry.kind !== 'phase') return status;
  const expiresBeforeRolling = expiry.round === rollRound && expiryIndex === rollIndex && beforeOrAtMove.has(expiry.phase);
  return expiredEarlier || expiresBeforeRolling ? null : status;
}

function statusSlot(state, scope, target) {
  switch (scope) {
    case 'territory': return [state.territories[target], 'status'];
    case 'area': return [state.areaStatuses, target];
    default: throw new Error(`Unknown status scope: ${scope}`);
  }
}

function subjectLabel(state, scope, target) {
  if (scope === 'player') return state.participants[target].name;
  return scope === 'territory' ? `Space ${target}` : MAP.name;
}

function logStatus(state, kind, text, statusEvent) {
  state.log.push({ round: state.round, text, kind, ...(statusEvent && { statusEvent }) });
}

function participantStatusEvent(action, target, statuses, details) {
  return { action, scope: 'player', target, statusIds: statuses.map(status => participantStatusIdentity(status.id)),
    sourceCardIds: statuses.map(status => status.sourceCardId), ...details };
}

export function applyParticipantStatus(state, target, status) {
  const participant = state.participants[target];
  const definition = statusDefinition(status.id);
  if (!participant || definition?.scope !== 'player' || status.target !== target) return false;
  const previous = getParticipantStatus(participant, status.id);
  // A removed status cannot be reapplied with an instance reference held by an older quote.
  if (committedParticipantStatuses.has(status) || !Object.isFrozen(status) || !Object.isFrozen(status.expiry)) {
    status = Object.freeze({ ...status, expiry: Object.freeze({ ...status.expiry }) });
  }
  committedParticipantStatuses.add(status);
  participant.statuses = Object.freeze([...getParticipantStatuses(participant).filter(active => active !== previous), status]);
  const { name } = definition;
  const subject = participant.name;
  const event = participantStatusEvent(previous ? 'replace' : 'apply', target, [status]);
  if (previous) logStatus(state, 'status', `${subject}'s ${name} was replaced.`, event);
  else logStatus(state, 'status-applied', `${name} applied to ${subject}.`, event);
  return true;
}

function discardParticipantStatuses(participant, statuses) {
  if (!statuses.length) return;
  const removing = new Set(statuses);
  participant.statuses = Object.freeze(getParticipantStatuses(participant).filter(status => !removing.has(status)));
}

/** Revalidate the complete eligible set before changing any status. */
export function removeParticipantStatuses(state, target, removal = allStatuses, { expected, reason = '' } = {}) {
  const participant = state.participants[target];
  const statuses = getRemovableParticipantStatuses(participant, removal);
  if (expected && !sameStatusInstances(expected, statuses)) return null;
  discardParticipantStatuses(participant, statuses);
  if (statuses.length && reason) {
    const names = statuses.map(status => statusDefinition(status.id).name);
    const text = names.length === 1 ? `${participant.name}'s ${names[0]} was cleared ${reason}.` :
      `${participant.name} lost ${names.join(', ')} ${reason}.`;
    logStatus(state, 'status', text, participantStatusEvent('remove', target, statuses, { removal: removal.kind, condition: reason }));
  }
  return statuses;
}

export function removeParticipantStatus(state, target, identity, expected, reason = '') {
  return removeParticipantStatuses(state, target, { kind: 'specific', identity },
    { expected: expected && [expected], reason })?.[0] ?? null;
}

export function applyStatus(state, status) {
  const definition = statusDefinition(status.id);
  const { scope, name } = definition;
  const { target } = status;
  if (scope === 'player') return applyParticipantStatus(state, target, status);
  const [slot, key] = statusSlot(state, scope, target);
  if (!slot || (scope === 'territory' && !slot.creature)) return false;
  const previous = statusDefinition(slot[key]?.id);
  const subject = subjectLabel(state, scope, target);
  slot[key] = status;
  if (previous) {
    logStatus(state, 'status', `${subject}'s ${previous.name} was replaced by ${name}.`);
  } else {
    logStatus(state, 'status-applied', `${name} applied to ${subject}.`);
  }
  return true;
}

export function clearStatus(state, scope, target, reason = '') {
  if (scope === 'player') return removeParticipantStatuses(state, target, allStatuses, { reason });
  const [slot, key] = statusSlot(state, scope, target);
  if (!slot?.[key]) return null;
  const status = slot[key];
  delete slot[key];
  if (reason && statusDefinition(status.id)) {
    logStatus(state, 'status', `${subjectLabel(state, scope, target)}'s ${statusDefinition(status.id).name} was cleared ${reason}.`);
  }
  return status;
}

function qualifiesForConsumption(status, event) {
  return status && (status.expiry?.kind === event || statusDefinition(status.id)?.consumeOn === event);
}

export function consumeStatus(state, scope, target, event, reason = '', expected) {
  if (scope === 'player') {
    const participant = state.participants[target];
    const consumed = getParticipantStatuses(participant).filter(status =>
      (!expected || expected === status) && qualifiesForConsumption(status, event));
    discardParticipantStatuses(participant, consumed);
    for (const status of consumed) {
      const { name } = statusDefinition(status.id);
      logStatus(state, 'status-consumed', `${name} was consumed on ${participant.name}${reason ? ` ${reason}` : ''}.`,
        participantStatusEvent('consume', target, [status], { condition: event }));
    }
    return consumed.length !== 0;
  }
  const [slot, key] = statusSlot(state, scope, target);
  const active = slot?.[key];
  if (!qualifiesForConsumption(active, event)) return false;
  const status = clearStatus(state, scope, target);
  const { name } = statusDefinition(status.id);
  logStatus(state, 'status-consumed', `${name} was consumed on ${subjectLabel(state, scope, target)}${reason ? ` ${reason}` : ''}.`);
  return true;
}

function expireStatuses(state, matches, timing) {
  for (const [id, participant] of Object.entries(state.participants)) {
    const expired = getParticipantStatuses(participant).filter(status => matches(status.expiry));
    discardParticipantStatuses(participant, expired);
    for (const status of expired) {
      const { name } = statusDefinition(status.id);
      logStatus(state, 'status', `${name} expired on ${participant.name} ${timing}.`,
        participantStatusEvent('expire', id, [status], { condition: status.expiry.kind }));
    }
  }
  const slots = [
    ...Object.entries(state.territories).map(([id, territory]) => ['territory', id, territory.status]),
    ...Object.entries(state.areaStatuses ?? {}).map(([id, status]) => ['area', id, status]),
  ];
  for (const [scope, target, status] of slots) {
    if (!matches(status?.expiry)) continue;
    const { name } = statusDefinition(status.id);
    clearStatus(state, scope, target);
    logStatus(state, 'status', `${name} expired on ${subjectLabel(state, scope, target)} ${timing}.`);
  }
}

export function expirePhaseStatuses(state, phase, label = phase) {
  const { activeParticipant, round } = state;
  const actor = state.participants[activeParticipant]?.name;
  expireStatuses(state, expiry => expiry?.kind === 'phase' && expiry.participant === activeParticipant &&
    expiry.round === round && expiry.phase === phase, `before ${actor}'s Round ${round} ${label} phase`);
}

export function finishStatusTurn(state) {
  const { activeParticipant, round } = state;
  const actor = state.participants[activeParticipant].name;
  expireStatuses(state, expiry => expiry?.kind === 'next-complete-turn' && expiry.participant === activeParticipant &&
    expiry.round === round, `after ${actor}'s Round ${round} turn`);
}
