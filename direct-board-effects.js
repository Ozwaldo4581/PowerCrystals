import { hasAffinity, hasTerrainAffinity, matchesAnyAffinity, MULTI_TERRAIN } from './affinities.js';
import { ABILITY, hasAbility } from './combat-abilities.js';
import { MAP, SPACE_TYPES } from './config.js';
import { CHAIN_ELEMENTS, ownedTerrainCount } from './economy.js';
import { expandRecipe } from './opening-deal.js';

export const BOARD_PROTECTION = Object.freeze({
  SELECTION: 'selection', ATTACK: 'attack', HEALTH: 'health', DAMAGE: 'damage', LEVEL_INCREASE: 'level-increase',
  LEVEL_DECREASE: 'level-decrease', TERRAIN: 'terrain', OWNERSHIP: 'ownership', PLACEMENT: 'placement',
});

const targetLabels = {
  area: 'All eligible targets on Crystal Circuit', creature: 'One eligible deployed creature',
  'opposing-creature': 'One opposing creature', territory: 'One eligible territory',
  'opposing-territory': 'One opposing territory', 'owned-territory': 'One occupied territory',
  'territory-pair': 'One equal-level pair of territories, one owned by each player',
  'random-vacant': 'One uniformly chosen legal vacant territory', caster: 'Caster and, if vacant and legal, the caster’s current territory',
};
const board = (operation, scope, parameters = {}) => Object.freeze({ effect: 'board', operation, scope, targetLabel: targetLabels[scope], ...parameters });
const areaDamage = (amount, parameters) => board('damage', 'area', { amount, ...parameters });
const earthAndFire = Object.freeze(['Fire', 'Earth']);
const waterAndAir = Object.freeze(['Water', 'Air']);

export const BOARD_SPELLS = Object.freeze({
  card_327: areaDamage(30, { ability: ABILITY.DEFENSIVE }),
  card_331: areaDamage(30, { level: 5 }),
  card_338: areaDamage(20, { affinities: waterAndAir }),
  card_343: board('level', 'opposing-territory', { delta: -2 }),
  card_346: board('attack', 'area', { delta: -20 }),
  card_350: board('attack', 'creature', { attack: 0, extraCast: true }),
  card_352: board('level', 'area', { level: 3, delta: -1 }),
  card_353: board('halve-health', 'area', { minMaxHealth: 60 }),
  card_360: board('halve-health', 'area', { mismatchedTerrain: true }),
  card_361: board('level', 'territory', { level: 1, delta: 1 }),
  card_367: board('train', 'creature', { maxHealthDelta: 20, attackDelta: -20, extraCast: true }),
  card_368: board('return', 'creature', { lowestMaxHealth: true }),
  card_377: areaDamage(20, { affinities: earthAndFire }),
  card_380: board('place', 'caster', { cardId: 'card_19', createInHand: 'card_380' }),
  card_387: areaDamage(20, { affinities: Object.freeze(['Neutral']) }),
  card_399: board('terrain', 'owned-territory', { leadingTerrain: true }),
  card_401: areaDamage(20, { alreadyDamaged: true }),
  card_407: board('level', 'territory', { delta: -1 }),
  card_408: board('swap-stats', 'creature'),
  card_411: board('train', 'area', { maxHealthDelta: 5, maxHealthCap: 100 }),
  card_430: board('terrain', 'territory', { terrain: MULTI_TERRAIN }),
  card_433: board('heal', 'area'),
  card_436: board('attack', 'area', { delta: 10, cap: 100 }),
  card_445: areaDamage(20, { ability: ABILITY.ACTIVATED_MOVE }),
  card_448: board('train', 'opposing-creature', { attackDelta: -10, maxHealthDelta: -10 }),
  card_451: board('terrain', 'territory', { terrain: 'Water' }),
  card_454: areaDamage(20, { ability: ABILITY.FIRST_STRIKE }),
  card_456: board('place', 'random-vacant', { cardId: 'card_50' }),
  card_459: board('level', 'opposing-territory', { highest: true, delta: -1 }),
  card_464: board('train', 'creature', { maxHealth: 30 }),
  card_465: areaDamage(20),
  card_468: board('restore', 'area'),
  card_470: board('trade', 'territory-pair'),
  card_473: board('terrain', 'territory', { terrain: 'Fire' }),
  card_477: board('terrain', 'territory', { terrain: 'Air' }),
  card_478: board('terrain', 'territory', { terrain: 'Earth' }),
});

const normalSpaceIds = MAP.spaces.filter(space => !SPACE_TYPES[space.type].special).map(space => space.id);
const boardTarget = (id) => ({ kind: 'territory', id });
const participantTarget = (id) => ({ kind: 'participant', id });
const playerName = (state, id) => state.participants[id]?.name ?? id;

function blocked(context, land, type) {
  const { state, playerId, spell, ops } = context;
  return Boolean(ops?.isBoardEffectBlocked?.(state, playerId, spell, land, type));
}

function landsInOrder(state, cardsById) {
  return normalSpaceIds.flatMap(id => {
    const tile = state.territories[id];
    if (!tile) return [];
    const { owner, creature, element, level } = tile;
    const instance = creature?.instance;
    return [{ id, owner, creature, instance, element, level, definition: cardsById?.[instance?.cardId] }];
  });
}

function matchingTerrain(definition, terrain) {
  return terrain === 'Neutral' ? hasAffinity(definition, 'Neutral') : hasTerrainAffinity(definition, terrain);
}

function matchesSpell(context, land) {
  const { spell, playerId } = context;
  const { creature, definition, owner, level, element, instance } = land;
  if (spell.level !== undefined && level !== spell.level) return false;
  if (spell.scope === 'opposing-territory' || spell.scope === 'opposing-creature') {
    if (!owner || owner === playerId) return false;
  }
  if (spell.scope === 'owned-territory' && !owner) return false;
  if (spell.operation === 'level' || spell.operation === 'terrain') return true;
  return Boolean(creature &&
    (!spell.affinities || matchesAnyAffinity(definition, spell.affinities)) &&
    (!spell.ability || hasAbility(instance.cardId, spell.ability)) &&
    (!spell.alreadyDamaged || creature.health < creature.maxHealth) &&
    (spell.minMaxHealth === undefined || creature.maxHealth >= spell.minMaxHealth) &&
    (!spell.mismatchedTerrain || (definition && !matchingTerrain(definition, element))));
}

function changeBy(value, delta, cap = Infinity) {
  return delta > 0 ? Math.max(value, Math.min(cap, value + delta)) : Math.max(0, value + delta);
}

const statEffects = {
  attack: ({ attack }, spell) => ({ attack: spell.attack ?? changeBy(attack, spell.delta, spell.cap) }),
  damage: ({ health }, spell) => ({ health: Math.max(0, health - spell.amount) }),
  'halve-health': ({ health }) => ({ health: Math.floor(health / 2) }),
  heal: ({ maxHealth }) => ({ health: maxHealth }),
  train: ({ attack, health, maxHealth }, spell) => {
    const nextMax = spell.maxHealth ?? changeBy(maxHealth, spell.maxHealthDelta ?? 0, spell.maxHealthCap);
    const nextHealth = nextMax >= maxHealth ? health + nextMax - maxHealth : Math.min(health, nextMax);
    return { attack: changeBy(attack, spell.attackDelta ?? 0), health: nextHealth, maxHealth: nextMax };
  },
  'swap-stats': ({ attack, health }) => ({ attack: health, health: attack, maxHealth: attack }),
  restore: (_, __, definition) => definition && ({ attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth }),
};

function planChange(land, kind, before, after) {
  if (Object.entries(after).every(([key, value]) => before[key] === value)) return null;
  return { id: land.id, owner: land.owner, instance: land.instance, kind, before, after };
}

function quoteStatChange(context, land) {
  const { spell } = context;
  const { attack, health, maxHealth } = land.creature;
  const before = { attack, health, maxHealth };
  const proposed = statEffects[spell.operation](before, spell, land.definition);
  if (!proposed) return null;
  const changesHealth = Object.hasOwn(proposed, 'health') || Object.hasOwn(proposed, 'maxHealth');
  const healthBlocked = changesHealth && (blocked(context, land, BOARD_PROTECTION.HEALTH) ||
    (spell.operation === 'damage' && blocked(context, land, BOARD_PROTECTION.DAMAGE)));
  const attackBlocked = Object.hasOwn(proposed, 'attack') && blocked(context, land, BOARD_PROTECTION.ATTACK);
  if (spell.operation === 'swap-stats' && (healthBlocked || attackBlocked)) return null;
  const after = Object.fromEntries(Object.entries(proposed).filter(([key]) => key === 'attack' ? !attackBlocked : !healthBlocked));
  const lethal = after.health === 0 || after.maxHealth === 0;
  return planChange(land, lethal ? 'destroy' : 'stats', before, after);
}

function quoteLandChange(context, land, terrain = context.spell.terrain) {
  const { spell } = context;
  if (spell.operation === 'terrain') {
    return blocked(context, land, BOARD_PROTECTION.TERRAIN) ? null :
      planChange(land, 'land', { element: land.element }, { element: terrain });
  }
  const direction = spell.delta > 0 ? BOARD_PROTECTION.LEVEL_INCREASE : BOARD_PROTECTION.LEVEL_DECREASE;
  if (blocked(context, land, direction)) return null;
  return planChange(land, 'land', { level: land.level }, { level: Math.max(1, Math.min(5, land.level + spell.delta)) });
}

function quoteReturn(context, land) {
  const { state, playerId, ops } = context;
  const paid = new Set(land.owner === playerId ? [ops?.instance, ...(ops?.discards ?? [])].filter(Boolean).map(card => card.instanceId) : []);
  const handCount = state.participants[land.owner].hand.filter(card => !paid.has(card.instanceId)).length;
  const zone = handCount < (ops?.handLimit ?? 6) ? 'hand' : 'spent';
  return { ...planChange(land, 'return', { owner: land.owner }, { owner: null }), zone };
}

function leadingTerrainChoices(state, owner) {
  const counts = CHAIN_ELEMENTS.map(element => ({ element, count: ownedTerrainCount(state, owner, element) }));
  const highest = Math.max(...counts.map(item => item.count));
  return counts.filter(item => item.count === highest).map(item => item.element);
}

function describeChange(change) {
  const { kind, before, after, id } = change;
  if (kind === 'destroy') return `Space ${id} creature destroyed`;
  if (kind === 'return') {
    if (change.zone === 'spent') return `Space ${id} creature discarded because its owner’s hand is full`;
    if (change.zone === 'hand') return `Space ${id} creature returned to its owner’s hand`;
    return `Return the Space ${id} creature to its owner’s hand, with overflow going to spent`;
  }
  const labels = { attack: 'Attack', health: 'Health', maxHealth: 'Max Health', level: 'Level', element: 'Terrain', owner: 'Owner' };
  const changed = Object.entries(after).filter(([key, value]) => before[key] !== value);
  return `Space ${id} ${changed.map(([key, value]) => `${labels[key]} ${before[key]} → ${value}`).join(', ')}`;
}

function quoteTarget(id, label, destination, changes, parameters = {}) {
  const summary = changes.length ? `${changes.map(describeChange).join('. ')}.` : 'No board changes.';
  const signature = JSON.stringify(changes.map(change => ({ ...change, instance: change.instance?.instanceId })));
  return { id, label, destination, changes, summary, signature, ...parameters };
}

function describeLand(state, land) {
  const { id, owner, element, level, creature, definition, instance } = land;
  const resident = creature ? ` · ${definition?.name ?? instance.cardId} (${creature.health}/${creature.maxHealth} HP)` : '';
  return `Space ${id} · ${element} Level ${level} · ${owner ? playerName(state, owner) : 'Vacant'}${resident}`;
}

function quoteTradeTargets(context, lands) {
  const { state, playerId } = context;
  const canTrade = land => land.owner && !blocked(context, land, BOARD_PROTECTION.SELECTION) &&
    !blocked(context, land, BOARD_PROTECTION.OWNERSHIP);
  const eligible = lands.filter(canTrade);
  return eligible.filter(land => land.owner === playerId).flatMap(own => eligible.filter(other =>
    other.owner !== playerId && own.level === other.level).map(other => {
    const changes = [planChange(own, 'land', { owner: own.owner }, { owner: other.owner }),
      planChange(other, 'land', { owner: other.owner }, { owner: own.owner })].sort((a, b) => a.id - b.id);
    return quoteTarget(`${own.id}:${other.id}`, `${describeLand(state, own)} ↔ ${describeLand(state, other)}`,
      boardTarget(own.id), changes, { controller: own.owner, instance: own.instance });
  }));
}

function quotePlacementTargets(context, lands, cardsById) {
  const { state, playerId, spell } = context;
  const placementDefinition = cardsById?.[spell.cardId];
  if (placementDefinition?.kind !== 'creature' || (spell.createInHand && cardsById[spell.createInHand]?.kind !== 'spell')) return [];
  const candidates = lands.filter(land => !land.creature && !land.owner &&
    !placementDefinition.forbiddenTerrains.includes(land.element) && !blocked(context, land, BOARD_PROTECTION.PLACEMENT));
  const caster = state.participants[playerId];
  const name = placementDefinition.name;
  if (spell.scope === 'random-vacant') {
    if (!candidates.length) return [];
    const vacantSpaceIds = candidates.map(land => land.id);
    return [quoteTarget('random-vacant', 'Random vacant territory', participantTarget(playerId), [], {
      summary: `Place ${name} on one of ${vacantSpaceIds.length} legal vacant territories, chosen uniformly.`,
      signature: JSON.stringify(vacantSpaceIds), vacantSpaceIds, placementDefinition,
    })];
  }
  const location = candidates.find(land => land.id === caster.position)?.id;
  const creates = `Create one ${cardsById[spell.createInHand].name} for ${caster.name}’s hand.`;
  return [quoteTarget(playerId, caster.name, location === undefined ? participantTarget(playerId) : boardTarget(location), [], {
    summary: location === undefined ? creates : `Place ${name} on Space ${location}. ${creates}`,
    signature: JSON.stringify([caster.position, location]), location, placementDefinition,
  })];
}

/** Pure, public target and effect snapshots. No generated copy or random outcome is allocated here. */
export function boardSpellTargets(state, playerId, spell, cardsById, ops) {
  const context = { state, playerId, spell, ops };
  const lands = landsInOrder(state, cardsById);
  if (spell.operation === 'trade') return quoteTradeTargets(context, lands);
  if (spell.operation === 'place') return quotePlacementTargets(context, lands, cardsById);

  let eligible = lands.filter(land => matchesSpell(context, land));
  if (spell.highest && eligible.length) {
    const highest = Math.max(...eligible.map(land => land.level));
    eligible = eligible.filter(land => land.level === highest);
  }
  if (spell.lowestMaxHealth) {
    const minima = new Map();
    for (const land of eligible) minima.set(land.owner, Math.min(minima.get(land.owner) ?? Infinity, land.creature.maxHealth));
    eligible = eligible.filter(land => land.creature.maxHealth === minima.get(land.owner));
  }
  const quote = spell.operation === 'terrain' || spell.operation === 'level' ? quoteLandChange :
    spell.operation === 'return' ? quoteReturn : quoteStatChange;
  if (spell.scope === 'area') {
    return [quoteTarget('area', MAP.name, participantTarget(playerId), eligible.map(land => quote(context, land)).filter(Boolean))];
  }
  return eligible.filter(land => !blocked(context, land, BOARD_PROTECTION.SELECTION)).flatMap(land => {
    const terrains = spell.leadingTerrain ? leadingTerrainChoices(state, land.owner) : [spell.terrain];
    return terrains.map(terrain => {
      const change = quote(context, land, terrain);
      const label = `${describeLand(state, land)}${spell.leadingTerrain ? ` → ${terrain}` : ''}`;
      return quoteTarget(spell.leadingTerrain ? `${land.id}:${terrain}` : land.id, label,
        boardTarget(land.id), change ? [change] : [], { controller: land.owner, instance: land.instance, terrain });
    });
  });
}

function stillMatches(state, change) {
  const tile = state.territories[change.id];
  if (!tile || tile.owner !== change.owner || tile.creature?.instance !== change.instance) return false;
  const source = change.kind === 'land' || change.kind === 'return' ? tile : tile.creature;
  return Object.entries(change.before).every(([key, value]) => source?.[key] === value);
}

function placeFromSpell(state, playerId, spell, target, ops) {
  let location = target.location;
  if (spell.scope === 'random-vacant') {
    const candidates = target.vacantSpaceIds.filter(id => !state.territories[id]?.creature && state.territories[id]?.owner === null);
    if (!candidates.length) return { ok: true, summary: 'No legal vacant territory remains.' };
    location = ops.project ? ops.projectSpaceId ?? candidates[0] : candidates[Math.floor(ops.rng() * candidates.length)];
    if (!candidates.includes(location)) return { ok: false, reason: 'Choose a legal vacant territory for placement projection.' };
  }
  const tile = state.territories[location];
  const definition = target.placementDefinition;
  const canPlace = tile && !tile.creature && !tile.owner && !definition.forbiddenTerrains.includes(tile.element);
  if (canPlace) {
    const instance = ops.project ? Object.freeze({ cardId: definition.id, instanceId: `projected:${playerId}:${location}:${definition.id}` }) :
      expandRecipe({ [definition.id]: 1 })[0];
    Object.assign(tile, { owner: playerId, creature: { instance, attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth } });
    delete tile.status;
  }
  const handResult = spell.createInHand ? ops.addCreatedCardToHand(playerId, spell.createInHand) : null;
  const placement = canPlace ? `Placed ${definition.name} on Space ${location}.` : 'No creature placed.';
  const hand = spell.createInHand ? handResult?.zone === 'spent' ? 'The created spell went to spent because the hand was full.' :
    'Added a fresh spell copy to hand.' : '';
  return { ok: true, summary: `${placement}${hand ? ` ${hand}` : ''}`, placedSpaceId: canPlace ? location : null };
}

/** Apply the freshly quoted board batch in space order; use the shared path to record deaths. */
export function applyBoardSpell(state, playerId, spell, target, ops) {
  if (spell.operation === 'place') return placeFromSpell(state, playerId, spell, target, ops);
  if (spell.operation === 'trade' && target.changes.some(change => !stillMatches(state, change))) {
    return { ok: false, reason: 'A territory changed before the exchange.' };
  }
  const applied = [];
  for (const change of target.changes) {
    if (!stillMatches(state, change)) continue;
    const tile = state.territories[change.id];
    switch (change.kind) {
      case 'destroy': ops.destroyCreature(change.id); break;
      case 'stats': Object.assign(tile.creature, change.after); break;
      case 'land': Object.assign(tile, change.after); break;
      case 'return': {
        const returned = ops.returnCreature(change.id);
        applied.push({ ...change, zone: returned?.zone ?? returned });
        continue;
      }
    }
    applied.push(change);
  }
  if (spell.operation === 'trade' && state.commandSpaces) {
    state.commandSpaces = state.commandSpaces.filter(id => state.territories[id]?.owner === state.activeParticipant);
  }
  const summary = applied.length ? `${applied.map(describeChange).join('. ')}.` : 'No board changes.';
  return { ok: true, summary, changes: applied };
}
