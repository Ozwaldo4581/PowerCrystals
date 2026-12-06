import { startingDecks } from '../opening-deal.js';
import { captureCombatContinuation, captureRuleContinuations, restoreCombatContinuation, restoreRuleContinuations } from '../rules.js';
import { restoreParticipantStatusInstances } from '../shared-status.js';
import { readSpellDebtQueue } from '../state.js';

const SCHEMA_VERSION = 1;
const ENUMERABLE = 1;
const WRITABLE = 2;
const CONFIGURABLE = 4;
const ORDINARY_PROPERTY = ENUMERABLE | WRITABLE | CONFIGURABLE;
const DEBT_VIEW = 8;
const ARRAY = 1;
const NULL_PROTOTYPE = 2;
const NON_EXTENSIBLE = 4;
const REGISTRY_REFERENCE = -1;
const DEFINITION_REFERENCE = -2;
const definitionIdsByRegistry = new WeakMap();

function definitionIds(cardsById) {
  let ids = definitionIdsByRegistry.get(cardsById);
  if (!ids) {
    ids = new Map(Object.entries(cardsById).map(([id, definition]) => [definition, id]));
    definitionIdsByRegistry.set(cardsById, ids);
  }
  return ids;
}

/** Encode a graph, so hands, quotes, decisions and combat still share their exact objects on restore. */
function encodeGraph(root, cardsById) {
  const definitionIdByObject = definitionIds(cardsById);
  const nodes = [];
  const references = new Map();
  function reference(value) {
    if (value === undefined) return [];
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return value;
    if (typeof value !== 'object') throw new TypeError('An authoritative state value cannot be persisted.');
    if (value === cardsById) return [REGISTRY_REFERENCE];
    const definitionId = definitionIdByObject.get(value);
    if (definitionId) return [DEFINITION_REFERENCE, definitionId];
    if (references.has(value)) return [references.get(value)];

    const prototype = Object.getPrototypeOf(value);
    let flags = Object.isExtensible(value) ? 0 : NON_EXTENSIBLE;
    if (prototype === Array.prototype) flags |= ARRAY;
    else if (prototype === null) flags |= NULL_PROTOTYPE;
    else if (prototype !== Object.prototype) throw new TypeError('An authoritative state object has an unsupported prototype.');

    const index = nodes.length;
    const properties = [];
    references.set(value, index);
    nodes.push([flags, properties]);
    for (const name of Reflect.ownKeys(value)) {
      if (typeof name !== 'string') throw new TypeError('An authoritative state property has an unsupported key.');
      const descriptor = Object.getOwnPropertyDescriptor(value, name);
      if (!Object.hasOwn(descriptor, 'value')) {
        if (name !== 'spellDebtQueue' || descriptor.get !== readSpellDebtQueue || descriptor.set) {
          throw new TypeError('An authoritative state object contains an unsupported accessor.');
        }
        properties.push([name, null, DEBT_VIEW]);
        continue;
      }
      const propertyFlags = (descriptor.enumerable ? ENUMERABLE : 0) |
        (descriptor.writable ? WRITABLE : 0) | (descriptor.configurable ? CONFIGURABLE : 0);
      const entry = [name, reference(descriptor.value)];
      if (propertyFlags !== ORDINARY_PROPERTY) entry.push(propertyFlags);
      properties.push(entry);
    }
    return [index];
  }
  return { root: reference(root), nodes };
}

function decodeGraph({ root, nodes }, cardsById) {
  const objects = nodes.map(([flags]) => flags & ARRAY ? [] : flags & NULL_PROTOTYPE ? Object.create(null) : {});
  function resolve(value) {
    if (!Array.isArray(value)) return value;
    if (value.length === 0) return undefined;
    const [index, cardId] = value;
    if (index === REGISTRY_REFERENCE) return cardsById;
    if (index === DEFINITION_REFERENCE && Object.hasOwn(cardsById, cardId)) return cardsById[cardId];
    if (!Object.hasOwn(objects, index)) throw new TypeError('An authoritative state reference cannot be restored.');
    return objects[index];
  }
  for (let index = 0; index < nodes.length; index++) {
    const [flags, properties] = nodes[index];
    const object = objects[index];
    for (const [name, value, propertyFlags = ORDINARY_PROPERTY] of properties) {
      if (propertyFlags === DEBT_VIEW) {
        Object.defineProperty(object, name, { get: readSpellDebtQueue });
      } else {
        Object.defineProperty(object, name, {
          value: resolve(value), enumerable: Boolean(propertyFlags & ENUMERABLE),
          writable: Boolean(propertyFlags & WRITABLE), configurable: Boolean(propertyFlags & CONFIGURABLE),
        });
      }
    }
    if (flags & NON_EXTENSIBLE) Object.preventExtensions(object);
  }
  return resolve(root);
}

export function encodeMatchState(state, { cardsById }) {
  return { version: SCHEMA_VERSION, ...encodeGraph({ state, decks: startingDecks(state),
    rules: captureRuleContinuations(state), combat: captureCombatContinuation(state) }, cardsById) };
}

export function decodeMatchState(snapshot, options) {
  if (snapshot?.version !== SCHEMA_VERSION) throw new Error('Unsupported authoritative state version.');
  const { state, decks, rules, combat } = decodeGraph(snapshot, options.cardsById);
  startingDecks(state, decks);
  restoreParticipantStatusInstances(state);
  restoreRuleContinuations(state, rules, options);
  restoreCombatContinuation(state, combat, options);
  return state;
}
