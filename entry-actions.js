import { applyStatus, makeStatus } from './shared-status.js';
import { usesPlaytestRevisions } from './config.js';

const entryStatuses = new Map([
  ['card_54', 'terrain-bond'],
  ['card_127', 'long-march'],
  ['card_130', 'land-ward'],
  ['card_140', 'heavy-toll'],
  ['card_200', 'snare'],
  ['card_213', 'paid-shield'],
  ['card_215', 'death-sentence'],
  ['card_229', 'life-ward'],
]);

const quickActionCards = new Set([
  'card_10', 'card_62', 'card_77', 'card_101', 'card_165', 'card_167', 'card_169', 'card_177', 'card_179', 'card_192',
]);

export const entryStatusFor = cardId => entryStatuses.get(cardId);
export const hasQuickAction = cardId => quickActionCards.has(cardId);

export function makeEntryStatus(state, actor, spaceId, cardId, phase = state.phase) {
  const status = entryStatusFor(cardId);
  return status ? makeStatus(status, cardId, spaceId, actor, { ...state, phase }) : null;
}

export function entryEffects(state, cardId) {
  const status = entryStatusFor(cardId);
  const quick = hasQuickAction(cardId);
  return {
    ...(status && { entryStatusId: status }),
    ...(quick && (usesPlaytestRevisions(state) ? { readyOnEntry: true } : { grantsQuickAction: true })),
  };
}

export function resolveNormalEntry(state, actor, spaceId, definition, phase) {
  const status = makeEntryStatus(state, actor, spaceId, definition.id, phase);
  // A creature's printed self-applied Status is intrinsic. Magical selection
  // gates and Spell Guard only govern the documented spell and activation channels.
  if (status) applyStatus(state, status);
  if (!hasQuickAction(definition.id)) return;
  const { creature } = state.territories[spaceId];
  if (usesPlaytestRevisions(state)) {
    delete creature.readiness;
    if (state.participants[actor].position === spaceId && !state.commandSpaces.includes(spaceId)) {
      state.commandSpaces = [...state.commandSpaces, spaceId];
    }
    return;
  }
  const { instanceId } = creature.instance;
  const decision = Object.freeze({ actor, spaceId, instanceId });
  state.quickAction = decision;
  if (actor === 'player') {
    state.selectedSpaceId = spaceId;
    state.selectedInstanceId = null;
  }
  state.log.push({ round: state.round, text: `${definition.name} can take one immediate command at space ${spaceId}.`,
    kind: 'quick-action', quickActionEvent: 'granted', ...decision });
}
