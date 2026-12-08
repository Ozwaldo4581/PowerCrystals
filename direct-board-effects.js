import { affinitiesOf, hasAffinity, hasTerrainAffinity, matchesAnyAffinity, MULTI_TERRAIN } from './affinities.js';
import { ABILITY, hasAbility } from './combat-abilities.js';
import { activatedAbility } from './activated-abilities.js';
import { hasSummoningConditions } from './card-use-requirements.js';
import { MAP, SPACE_TYPES } from './config.js';
import { CHAIN_ELEMENTS, deriveEconomy, ownedTerrainCount, unmetOwnedTerrainThreshold } from './economy.js';
import { createMatchCard } from './opening-deal.js';
import { creatureTerrainReason } from './creature-movement.js';
import { transformBoardCreature } from './creature-transformations.js';
import { returnSpentToDrawPile } from './direct-hand-effects.js';
import { generalCreatureOutcomes, generalCreaturePoolIssue, sampleCreatureOutcome } from './general-creature-pool.js';
import { changePermanentStat, trainPermanentStats } from './permanent-stats.js';
import { clearStatus, statusDefinition } from './shared-status.js';
import { checkStatusTarget, territoryProtectionReason } from './status-protections.js';
import { boardEffectDamage, territoryLevelChangeReason, territoryTransformationReason } from './status-rule-gates.js';
import { recordTerritoryUpgrade } from './territory-upgrades.js';
import { markCreatureEntry } from './turn-allowances.js';
import { handSize } from './hand-visibility.js';

export const BOARD_PROTECTION = Object.freeze({
  SELECTION: 'selection', ATTACK: 'attack', HEALTH: 'health', MAX_HEALTH: 'max-health',
  DAMAGE: 'damage', HEALING: 'healing', PERMANENT_STATS: 'permanent-stats', LEVEL_INCREASE: 'level-increase',
  LEVEL_DECREASE: 'level-decrease', TERRAIN: 'terrain', OWNERSHIP: 'ownership', PLACEMENT: 'placement',
});

const targetLabels = {
  area: 'All eligible targets on Crystal Circuit', creature: 'One eligible deployed creature',
  'opposing-creature': 'One opposing creature', territory: 'One eligible territory',
  'opposing-territory': 'One opposing territory', 'owned-territory': 'One occupied territory',
  'territory-pair': 'One equal-level pair of territories, one owned by each player',
  'owned-creature-pair': 'Two eligible creatures on territories you own',
  'chosen-vacant': 'One legal vacant territory',
  'random-vacant': 'One uniformly chosen legal vacant territory', caster: 'Caster and, if vacant and legal, the caster’s current territory',
};
const board = (operation, scope, parameters = {}) => Object.freeze({ effect: 'board', operation, scope, targetLabel: targetLabels[scope], ...parameters });
const areaDamage = (amount, parameters) => board('damage', 'area', { amount, ...parameters });
const earthAndFire = Object.freeze(['Fire', 'Earth']);
const waterAndAir = Object.freeze(['Water', 'Air']);

export const WALL_SHAPE_RESULTS = Object.freeze({
  Neutral: 'card_57', Fire: 'card_72', Water: 'card_147', Earth: 'card_189', Air: 'card_233',
});

export const BOARD_SPELLS = Object.freeze({
  card_327: areaDamage(30, { ability: ABILITY.DEFENSIVE }),
  card_331: areaDamage(30, { level: 5 }),
  card_334: board('damage', 'creature', { amount: 40, ownedTerrainThreshold: { terrains: earthAndFire, count: 5 } }),
  card_338: areaDamage(20, { affinities: waterAndAir }),
  card_343: board('level', 'opposing-territory', { delta: -2 }),
  card_346: board('attack', 'area', { delta: -20 }),
  card_350: board('attack', 'creature', { attack: 0, extraCast: true }),
  card_352: board('level', 'area', { level: 3, delta: -1 }),
  card_353: board('halve-health', 'area', { minMaxHealth: 60 }),
  card_360: board('halve-health', 'area', { mismatchedTerrain: true }),
  card_361: board('level', 'territory', { level: 1, delta: 1 }),
  card_364: board('return', 'creature', { requiresStatus: true, requiresNoSummonConditions: true }),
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
  card_425: board('transform', 'creature', { randomCreature: true }),
  card_428: areaDamage(20, { requiresStatus: true }),
  card_430: board('terrain', 'territory', { terrain: MULTI_TERRAIN }),
  card_433: board('heal', 'area'),
  card_436: board('attack', 'area', { delta: 10, cap: 100 }),
  card_437: board('swap-creatures', 'owned-creature-pair', { returnsToDeck: true }),
  card_441: board('train', 'area', { maxHealth: 40, maxMaxHealth: 30, requiresStatus: true }),
  card_444: board('transform', 'area', { resultCardId: 'card_52', maxMaxHealth: 30 }),
  card_445: areaDamage(20, { requiresActivation: true }),
  card_448: board('train', 'opposing-creature', { attackDelta: -10, maxHealthDelta: -10 }),
  card_451: board('terrain', 'territory', { terrain: 'Water' }),
  card_454: areaDamage(20, { ability: ABILITY.FIRST_STRIKE }),
  card_456: board('place', 'random-vacant', { cardId: 'card_50' }),
  card_459: board('level', 'opposing-territory', { highest: true, delta: -1 }),
  card_464: board('train', 'creature', { maxHealth: 30 }),
  card_465: areaDamage(20),
  card_466: board('level', 'territory', { targetLevel: 1, ownedTerrainThreshold: { terrains: waterAndAir, count: 5 } }),
  card_468: board('restore', 'area'),
  card_470: board('trade', 'territory-pair'),
  card_473: board('terrain', 'territory', { terrain: 'Fire' }),
  card_475: board('transform', 'creature', { affinityResults: WALL_SHAPE_RESULTS }),
  card_477: board('terrain', 'territory', { terrain: 'Air' }),
  card_478: board('terrain', 'territory', { terrain: 'Earth' }),
});

const normalSpaceIds = MAP.spaces.filter(space => !SPACE_TYPES[space.type].special).map(space => space.id);
const boardTarget = (id) => ({ kind: 'territory', id });
const participantTarget = (id) => ({ kind: 'participant', id });
const playerName = (state, id) => state.participants[id]?.name ?? id;

function blocked(context, land, type) {
  const { state, playerId, spell, ops } = context;
  const channel = ops?.channel;
  let reason;
  if (type === BOARD_PROTECTION.SELECTION) {
    const kind = ['level', 'terrain', 'trade', 'take-ownership', 'release'].includes(spell.operation) ? 'territory' : 'creature';
    reason = checkStatusTarget({ state, target: land.id, kind, channel }).reason;
  } else if (type === BOARD_PROTECTION.LEVEL_INCREASE || type === BOARD_PROTECTION.LEVEL_DECREASE) {
    const direction = type === BOARD_PROTECTION.LEVEL_INCREASE ? 1 : -1;
    reason = territoryLevelChangeReason(state, land.id, direction);
  } else if (type === BOARD_PROTECTION.TERRAIN) reason = territoryTransformationReason(state);
  else reason = territoryProtectionReason(state, land.id, type, { channel });
  const extra = ops?.isBoardEffectBlocked?.(state, playerId, spell, land, type);
  if (!reason && extra) reason = typeof extra === 'string' ? extra : 'Protection prevents this effect.';
  if (!reason) return false;
  context.protectedLands.set(land.id, reason);
  if (type === BOARD_PROTECTION.SELECTION) ops?.onTargetBlocked?.(land.id, reason, describeLand(state, land));
  return true;
}

function landsInOrder(state, cardsById) {
  return normalSpaceIds.flatMap(id => {
    const tile = state.territories[id];
    if (!tile) return [];
    const { owner, creature, element, level, status } = tile;
    const instance = creature?.instance;
    return [{ id, owner, creature, instance, element, level, status, definition: cardsById?.[instance?.cardId] }];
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
  if (spell.ownedByActor && owner !== playerId) return false;
  if (['level', 'terrain', 'take-ownership'].includes(spell.operation)) return true;
  return Boolean(creature &&
    (!spell.requiresStatus || land.status) &&
    (!spell.requiresNoSummonConditions || (definition && !hasSummoningConditions(definition))) &&
    (!spell.affinities || matchesAnyAffinity(definition, spell.affinities)) &&
    (!spell.ability || hasAbility(instance.cardId, spell.ability)) &&
    (!spell.requiresActivation || activatedAbility(instance.cardId)) &&
    (!spell.alreadyDamaged || creature.health < creature.maxHealth) &&
    (spell.minimumDamage === undefined || creature.maxHealth - creature.health >= spell.minimumDamage) &&
    (spell.minMaxHealth === undefined || creature.maxHealth >= spell.minMaxHealth) &&
    (spell.maxMaxHealth === undefined || creature.maxHealth <= spell.maxMaxHealth) &&
    (!spell.mismatchedTerrain || (definition && !matchingTerrain(definition, element))));
}

const statEffects = {
  attack: ({ attack }, spell) => ({ attack: spell.attack ?? changePermanentStat(attack, spell.delta, spell.cap) }),
  damage: ({ health }, spell) => ({ health: Math.max(0, health - spell.amount) }),
  'halve-health': ({ health }) => ({ health: Math.floor(health / 2) }),
  heal: ({ health, maxHealth }, spell) => ({ health: Math.min(maxHealth, health + (spell.amount ?? Infinity)) }),
  train: trainPermanentStats,
  'swap-stats': ({ attack, health }) => ({ attack: health, health: attack, maxHealth: attack }),
  restore: (_, __, definition) => definition && ({ attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth }),
};

function planChange(land, kind, before, after) {
  if (Object.entries(after).every(([key, value]) => before[key] === value)) return null;
  return { id: land.id, owner: land.owner, instance: land.instance, kind, before, after };
}

function planProtectedStats(context, land, before, proposed) {
  const { spell } = context;
  const { attack, health, maxHealth } = before;
  if (blocked(context, land, BOARD_PROTECTION.PERMANENT_STATS)) return null;
  const changesMax = Object.hasOwn(proposed, 'maxHealth') && proposed.maxHealth !== maxHealth;
  const changesHealth = Object.hasOwn(proposed, 'health') && (proposed.health !== health || changesMax);
  const changesAttack = Object.hasOwn(proposed, 'attack') && proposed.attack !== attack;
  const healthBlocked = changesHealth && (blocked(context, land, BOARD_PROTECTION.HEALTH) ||
    (spell.operation === 'damage' && blocked(context, land, BOARD_PROTECTION.DAMAGE)) ||
    (spell.operation === 'heal' && blocked(context, land, BOARD_PROTECTION.HEALING)));
  const maxBlocked = changesMax && blocked(context, land, BOARD_PROTECTION.MAX_HEALTH);
  const attackBlocked = changesAttack && blocked(context, land, BOARD_PROTECTION.ATTACK);
  if (spell.operation === 'swap-stats' && (healthBlocked || maxBlocked || attackBlocked)) return null;
  // Max Health writes and their linked current Health adjustments resolve together.
  const after = Object.fromEntries(Object.entries(proposed).filter(([key]) =>
    key === 'attack' ? !attackBlocked : !healthBlocked && !maxBlocked));
  const lethal = after.health === 0 || after.maxHealth === 0;
  return planChange(land, lethal ? 'destroy' : 'stats', before, after);
}

function quoteStatChange(context, land) {
  const { state, spell } = context;
  const { attack, health, maxHealth } = land.creature;
  const before = { attack, health, maxHealth };
  const rawDamage = spell.maxHealthPercent === undefined ? spell.amount : Math.floor(maxHealth * spell.maxHealthPercent / 100);
  const effect = spell.operation === 'damage' ? { ...spell, amount: boardEffectDamage(state, rawDamage) } : spell;
  const proposed = statEffects[spell.operation](before, effect, land.definition);
  return proposed && planProtectedStats(context, land, before, proposed);
}

function quoteLandChange(context, land, terrain = context.spell.terrain) {
  const { spell } = context;
  if (spell.operation === 'take-ownership') {
    return blocked(context, land, BOARD_PROTECTION.OWNERSHIP) ? null :
      planChange(land, 'land', { owner: land.owner }, { owner: context.playerId });
  }
  if (spell.operation === 'terrain') {
    return blocked(context, land, BOARD_PROTECTION.TERRAIN) ? null :
      planChange(land, 'land', { element: land.element }, { element: terrain });
  }
  const delta = spell.targetLevel === undefined ? spell.delta : spell.targetLevel - land.level;
  if (delta === 0) return null;
  const direction = delta > 0 ? BOARD_PROTECTION.LEVEL_INCREASE : BOARD_PROTECTION.LEVEL_DECREASE;
  if (blocked(context, land, direction)) return null;
  return planChange(land, 'land', { level: land.level }, { level: Math.max(1, Math.min(5, land.level + delta)) });
}

function quoteExplicitDestruction(_context, land) {
  const { attack, health, maxHealth } = land.creature;
  return planChange(land, 'destroy', { attack, health, maxHealth }, { health: 0 });
}

function quoteReturn(context, land) {
  const { state, playerId, ops } = context;
  const paid = new Set(land.owner === playerId ? [ops?.instance, ...(ops?.discards ?? [])].filter(Boolean).map(card => card.instanceId) : []);
  const participant = state.participants[land.owner];
  const handCount = handSize(participant) - participant.hand.filter(card => paid.has(card.instanceId)).length;
  const zone = handCount < (ops?.handLimit ?? 6) ? 'hand' : 'spent';
  return { ...planChange(land, 'return', { owner: land.owner }, { owner: null }), zone };
}

function quoteRelease({ state }, land) {
  const { owner, level, element } = land;
  const proceeds = deriveEconomy(state).territories[land.id].value;
  return { ...planChange(land, 'release', { owner, level, element }, { owner: null }), proceeds };
}

function leadingTerrainChoices(state, owner) {
  const counts = CHAIN_ELEMENTS.map(element => ({ element, count: ownedTerrainCount(state, owner, element) }));
  const highest = Math.max(...counts.map(item => item.count));
  return counts.filter(item => item.count === highest).map(item => item.element);
}

function describeChange(change) {
  const { kind, before, after, id } = change;
  if (kind === 'swap-creature') return `Space ${id} receives ${change.creatureName} with its current stats`;
  if (kind === 'transform') {
    const statusName = statusDefinition(before.status?.id)?.name;
    const status = statusName ? ` and clears ${statusName}` : '';
    return `${change.sourceName} becomes ${change.creatureName} on Space ${id} (Attack ${after.attack}, Health ${after.health}/${after.maxHealth})${status}`;
  }
  if (kind === 'destroy') return `Space ${id} creature destroyed`;
  if (kind === 'release') return `Release Space ${id} for ${change.proceeds} C and move its creature to spent cards`;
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
  const { protectionReasons = [], ...options } = parameters;
  const effects = changes.length ? `${changes.map(describeChange).join('. ')}.` : 'No board changes.';
  const summary = [effects, ...protectionReasons].join(' ');
  const plans = changes.map(change => ({ ...change, instance: change.instance?.instanceId }));
  const signature = JSON.stringify(protectionReasons.length ? [plans, protectionReasons] : plans);
  return { id, label, destination, changes, summary, signature,
    ...(protectionReasons.length && { protectionReasons }), ...options };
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

function quoteCreatureSwap(context, first, second) {
  if (!first?.definition || !second?.definition || first.id === second.id) return null;
  if (first.owner !== context.playerId || second.owner !== context.playerId) return null;
  if (blocked(context, first, BOARD_PROTECTION.SELECTION) || blocked(context, second, BOARD_PROTECTION.SELECTION)) return null;
  const { state } = context;
  const id = `${first.id}/${second.id}`;
  const label = `${describeLand(state, first)} ↔ ${describeLand(state, second)}`;
  const reason = creatureTerrainReason(first.definition, second.element) || creatureTerrainReason(second.definition, first.element);
  if (reason) {
    context.ops?.onTargetBlocked?.(id, reason, label);
    return null;
  }
  const changes = [[first, second], [second, first]].map(([outgoing, incoming]) => ({
    id: outgoing.id, owner: outgoing.owner, instance: outgoing.instance, kind: 'swap-creature',
    before: { creature: outgoing.creature, status: outgoing.status, element: outgoing.element },
    after: { creature: incoming.creature }, creatureName: incoming.definition.name,
  }));
  const target = quoteTarget(id, label, boardTarget(first.id), changes, { controller: context.playerId, instance: first.instance,
      destinations: [boardTarget(first.id), boardTarget(second.id)] });
  return { ...target, summary: `${target.summary} Clear both territory statuses and keep land levels. Return this spell to a random position in the caster’s draw pile.` };
}

function quoteCreatureSwaps(context, lands) {
  const eligible = lands.filter(land => land.owner === context.playerId && land.creature &&
    !blocked(context, land, BOARD_PROTECTION.SELECTION));
  return eligible.flatMap((first, index) => eligible.slice(index + 1).flatMap(second => {
    const target = quoteCreatureSwap(context, first, second);
    return target ? [target] : [];
  }));
}

function quoteTransformation(land, result) {
  const { id, owner, creature, status, level, element, instance, definition } = land;
  if (!owner || !definition || !(creature?.health > 0)) return null;
  const { attack, health, maxHealth } = creature;
  return { id, owner, instance, kind: 'transform', sourceName: definition.name, creatureName: result.name,
    before: { cardId: instance.cardId, attack, health, maxHealth, status, level, element },
    after: { cardId: result.id, attack: result.attack, health: result.health, maxHealth: result.maxHealth } };
}

function transformationStatusKey(status) {
  return status && [status.id, status.sourceCardId, status.appliedBy, status.round, status.phase,
    status.expiry?.kind, status.expiry?.participant, status.expiry?.round, status.expiry?.phase];
}

function quoteAffinityTransformationTargets(context, lands, cardsById) {
  const { state, spell } = context;
  const results = Object.entries(spell.affinityResults).map(([affinity, cardId]) => ({ affinity, cardId, result: cardsById?.[cardId] }));
  if (results.some(({ affinity, cardId, result }) => result?.kind !== 'creature' || result.id !== cardId ||
    affinitiesOf(result).length !== 1 || !hasAffinity(result, affinity) || !hasAbility(cardId, ABILITY.DEFENSIVE))) return [];
  return lands.flatMap(land => {
    if (!land.owner || land.definition?.kind !== 'creature' || !(land.creature?.health > 0)) return [];
    // Use the permanent board identity. The mapping's order also breaks equal Rival option scores.
    const options = results.filter(({ affinity }) => hasAffinity(land.definition, affinity)).map(({ affinity, cardId, result }) => {
      const change = quoteTransformation(land, result);
      const plan = quoteTarget(land.id, describeLand(state, land), boardTarget(land.id), [change], {
        controller: land.owner, instance: land.instance, previousStatus: land.status, affinity,
      });
      return { id: affinity, label: `${affinity} → ${result.name}`, resultCardId: cardId, plan };
    });
    if (!options.length || blocked(context, land, BOARD_PROTECTION.SELECTION)) return [];
    if (options.length === 1) return [options[0].plan];
    return [quoteTarget(land.id, describeLand(state, land), boardTarget(land.id), [], {
      controller: land.owner, instance: land.instance, previousStatus: land.status,
      choiceKind: 'creature-affinity', options,
      summary: 'Choose an affinity to determine the resulting Defensive creature.',
      signature: JSON.stringify(options.map(({ id, plan }) => [id, plan.signature])),
    })];
  });
}

function quoteTransformationTargets(context, lands, cardsById) {
  const { state, playerId, spell, ops } = context;
  if (spell.affinityResults) return quoteAffinityTransformationTargets(context, lands, cardsById);
  if (spell.randomCreature) {
    if (generalCreaturePoolIssue(cardsById)) return [];
    const evolvesSelf = spell.scope === 'caster';
    return lands.flatMap(land => {
      const { id, owner, instance, creature, definition, status, level, element } = land;
      if (!owner || definition?.kind !== 'creature' || !(creature.health > 0)) return [];
      if (evolvesSelf ? id !== ops?.sourceSpaceId || owner !== playerId || instance !== ops.instance :
        blocked(context, land, BOARD_PROTECTION.SELECTION)) return [];
      const transformationOutcomes = generalCreatureOutcomes(cardsById, instance.cardId);
      const verb = evolvesSelf ? 'Evolve into' : 'Transform into';
      return [quoteTarget(evolvesSelf ? 'self' : id, describeLand(state, land), boardTarget(id), [], {
        controller: owner, instance, previousStatus: status, transformationOutcomes, generalRandom: true,
        summary: `${verb} one of ${transformationOutcomes.length} eligible ordinary creatures with equal probability. Keep the territory, reset to the resulting creature's printed stats and clear its status.`,
        signature: JSON.stringify([owner, instance.instanceId, instance.cardId, level, element, creature.attack, creature.health,
          creature.maxHealth, transformationStatusKey(status)]),
      })];
    });
  }
  if (spell.resultCardIds) {
    const land = lands.find(land => land.id === ops?.sourceSpaceId && land.owner === playerId && land.instance === ops.instance);
    const results = spell.resultCardIds.map(id => cardsById?.[id]);
    if (!land || results.some((result, index) => result?.kind !== 'creature' || result.id !== spell.resultCardIds[index])) return [];
    const outcomes = results.map(result => quoteTransformation(land, result));
    if (outcomes.some(change => !change)) return [];
    const names = results.map(result => result.name).join(', ');
    const { status, ...before } = outcomes[0].before;
    return [quoteTarget('self', describeLand(state, land), boardTarget(land.id), [], {
      controller: land.owner, instance: land.instance,
      summary: `Evolve into one of five dragons with equal probability: ${names}. Keep this territory, reset to the dragon's printed stats and clear the creature's status.`,
      signature: JSON.stringify([before, transformationStatusKey(status), outcomes.map(({ after }) => after)]),
      transformationOutcomes: spell.resultCardIds,
    })];
  }
  const result = cardsById?.[spell.resultCardId];
  if (result?.kind !== 'creature' || result.id !== spell.resultCardId) return [];
  if (spell.scope === 'area') {
    // Replacing an identity resets its printed stats. Area transformations bypass single-target selection.
    const changes = lands.filter(land => matchesSpell(context, land)).map(land => quoteTransformation(land, result)).filter(Boolean);
    return [quoteTarget('area', MAP.name, participantTarget(playerId), changes, { destinations: changes.map(({ id }) => boardTarget(id)) })];
  }
  const evolvesSelf = spell.scope === 'caster';
  const candidates = evolvesSelf ? lands.filter(land =>
    land.id === ops?.sourceSpaceId && land.owner === playerId && land.instance === ops.instance) :
    lands.filter(land => land.instance?.cardId === spell.targetCardId);
  return candidates.flatMap(land => {
    const change = quoteTransformation(land, result);
    if (!change) return [];
    if (!evolvesSelf && blocked(context, land, BOARD_PROTECTION.SELECTION)) return [];
    const { id, owner, instance, status } = land;
    return [quoteTarget(evolvesSelf ? 'self' : id, describeLand(state, land), boardTarget(id), [change], {
      controller: owner, instance, previousStatus: status,
    })];
  });
}

function quoteHighestHealthCopyTargets(context, lands) {
  const { state, playerId, ops } = context;
  const deployed = lands.filter(land => land.owner && land.creature?.health > 0);
  const caster = deployed.find(land => land.id === ops?.sourceSpaceId && land.owner === playerId && land.instance === ops.instance);
  if (!caster) return [];
  const highest = Math.max(...deployed.map(land => land.creature.maxHealth));
  return deployed.flatMap(land => {
    if (land.creature.maxHealth !== highest || land.definition?.kind !== 'creature' || land.definition.id !== land.instance.cardId) return [];
    // The choice reads a public permanent definition. Only the caster receives the effect.
    const reference = Object.freeze({ spaceId: land.id, controller: land.owner,
      instanceId: land.instance.instanceId, cardId: land.instance.cardId, maxHealth: highest });
    const label = `Space ${land.id} · ${land.definition.name} · ${playerName(state, land.owner)} · Max Health ${highest}`;
    const change = quoteTransformation(caster, land.definition);
    if (!change) return [];
    const { status, ...before } = change.before;
    const commitKey = JSON.stringify([reference, before, transformationStatusKey(status), change.after]);
    return [quoteTarget(reference.instanceId, label, boardTarget(caster.id), [change], {
      controller: caster.owner, instance: caster.instance, reference, commitKey, signature: commitKey,
    })];
  });
}

function quotePlacementTargets(context, lands, cardsById) {
  const { state, playerId, spell } = context;
  const placementDefinition = cardsById?.[spell.cardId];
  if (placementDefinition?.kind !== 'creature' || (spell.createInHand && cardsById[spell.createInHand]?.kind !== 'spell')) return [];
  const candidates = lands.filter(land => !land.creature && !land.owner &&
    !placementDefinition.forbiddenTerrains.includes(land.element) && !blocked(context, land, BOARD_PROTECTION.PLACEMENT));
  const caster = state.participants[playerId];
  const name = placementDefinition.name;
  if (spell.scope === 'chosen-vacant') {
    return candidates.map(({ id, element }) => quoteTarget(id, `Space ${id} · ${element}`, boardTarget(id), [], {
      summary: `Place ${name} on Space ${id}.`, location: id, placementDefinition,
    }));
  }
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
  const context = { state, playerId, spell, ops, protectedLands: new Map() };
  const lands = landsInOrder(state, cardsById);
  if (spell.operation === 'trade') return quoteTradeTargets(context, lands);
  if (spell.operation === 'swap-creatures') return quoteCreatureSwaps(context, lands);
  if (spell.operation === 'place') return quotePlacementTargets(context, lands, cardsById);
  if (spell.highestPermanentMaxHealth) return quoteHighestHealthCopyTargets(context, lands);
  if (spell.operation === 'transform') return quoteTransformationTargets(context, lands, cardsById);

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
  const quote = {
    terrain: quoteLandChange, level: quoteLandChange, 'take-ownership': quoteLandChange,
    return: quoteReturn, release: quoteRelease, destroy: quoteExplicitDestruction,
  }[spell.operation] ?? quoteStatChange;
  const noEffect = unmetOwnedTerrainThreshold(state, playerId, spell.ownedTerrainThreshold);
  if (spell.scope === 'area') {
    const changes = eligible.map(land => quote(context, land)).filter(Boolean);
    const protectionReasons = [...context.protectedLands].map(([id, reason]) => `Space ${id}: ${reason}`);
    return [quoteTarget('area', MAP.name, participantTarget(playerId), changes, { protectionReasons })];
  }
  return eligible.filter(land => !blocked(context, land, BOARD_PROTECTION.SELECTION)).flatMap(land => {
    const terrains = spell.leadingTerrain ? leadingTerrainChoices(state, land.owner) : [spell.terrain];
    return terrains.map(terrain => {
      const change = noEffect ? null : quote(context, land, terrain);
      const label = `${describeLand(state, land)}${spell.leadingTerrain ? ` → ${terrain}` : ''}`;
      const reason = context.protectedLands.get(land.id);
      return quoteTarget(spell.leadingTerrain ? `${land.id}:${terrain}` : land.id, label,
        boardTarget(land.id), change ? [change] : [], { controller: land.owner, instance: land.instance, terrain,
          ...(noEffect && { summary: noEffect }), protectionReasons: reason ? [reason] : [] });
    });
  });
}

function stillMatches(state, change) {
  const tile = state.territories[change.id];
  if (!tile || tile.owner !== change.owner || tile.creature?.instance !== change.instance) return false;
  const source = ['land', 'return', 'release'].includes(change.kind) ? tile : tile.creature;
  return Object.entries(change.before).every(([key, value]) => source?.[key] === value);
}

function recheckChange(context, change) {
  const { state, spell } = context;
  if (!stillMatches(state, change)) return null;
  const tile = state.territories[change.id];
  const land = { ...tile, id: change.id, instance: tile.creature?.instance,
    definition: context.ops?.cardsById?.[tile.creature?.instance.cardId] };
  if (spell.scope !== 'area' && blocked(context, land, BOARD_PROTECTION.SELECTION)) return null;
  if (spell.requiresStatus && !land.status) return null;
  if (spell.operation === 'destroy') return quoteExplicitDestruction(context, land);
  if (spell.operation === 'release') return quoteRelease(context, land);
  if (change.kind === 'stats' || change.kind === 'destroy') return planProtectedStats(context, land, change.before, change.after);
  if (spell.operation === 'trade' && blocked(context, land, BOARD_PROTECTION.OWNERSHIP)) return null;
  if (['level', 'terrain', 'take-ownership'].includes(spell.operation)) return quoteLandChange(context, land, change.after.element);
  return change;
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
      createMatchCard(definition.id, state);
    clearStatus(state, 'territory', location, 'before placement');
    const creature = markCreatureEntry(state, playerId,
      { instance, attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth });
    Object.assign(tile, { owner: playerId, creature });
  }
  const handResult = spell.createInHand ? ops.addCreatedCardToHand(playerId, spell.createInHand) : null;
  const placement = canPlace ? `Placed ${definition.name} on Space ${location}.` : 'No creature placed.';
  const hand = spell.createInHand ? handResult?.zone === 'spent' ? 'The created spell went to spent because the hand was full.' :
    'Added a fresh spell copy to hand.' : '';
  return { ok: true, summary: `${placement}${hand ? ` ${hand}` : ''}`, placedSpaceId: canPlace ? location : null };
}

/** Apply the freshly quoted board batch in space order; use the shared path to record deaths. */
export function applyBoardSpell(state, playerId, spell, target, ops) {
  const noEffect = unmetOwnedTerrainThreshold(state, playerId, spell.ownedTerrainThreshold);
  if (noEffect) return { ok: true, summary: noEffect, changes: [] };
  if (spell.operation === 'place') return placeFromSpell(state, playerId, spell, target, ops);
  const context = { state, playerId, spell, ops, protectedLands: new Map() };
  if (spell.operation === 'transform') {
    const lands = landsInOrder(state, ops.cardsById);
    const isArea = spell.scope === 'area';
    const targets = spell.highestPermanentMaxHealth ? quoteHighestHealthCopyTargets(context, lands) :
      quoteTransformationTargets(context, isArea ? lands : lands.filter(land => land.id === target.destination.id), ops.cardsById);
    const current = targets.find(option => option.id === target.id);
    const fresh = current?.options?.find(option => option.id === target.affinity)?.plan ?? current;
    if (!fresh || fresh.signature !== target.signature || fresh.instance !== target.instance) {
      return { ok: false, reason: 'The creature or territory changed before transformation.' };
    }
    const { reference } = fresh;
    if (spell.affinityResults) {
      const [{ after }] = fresh.changes;
      const transformation = transformBoardCreature(state, fresh.destination.id, ops.cardsById[after.cardId], {
        kind: 'spell', actor: playerId, cardId: ops.instance.cardId, instanceId: ops.instance.instanceId,
        affinity: fresh.affinity,
      });
      return { ok: true, summary: fresh.summary, changes: fresh.changes, transformations: Object.freeze([transformation]) };
    }
    let resultCardId = reference?.cardId ?? spell.resultCardId;
    let changes = fresh.changes;
    let summary = fresh.summary;
    if (fresh.transformationOutcomes) {
      const { transformationOutcomes } = fresh;
      if (ops.project) {
        // A quote can show the certain status removal without choosing a form.
        if (ops.projectResultCardId === undefined) {
          clearStatus(state, 'territory', fresh.destination.id);
          return { ok: true, summary, changes };
        }
        resultCardId = ops.projectResultCardId;
        if (!transformationOutcomes.includes(resultCardId)) return { ok: false, reason: 'Invalid projected transformation result.' };
      } else {
        const { rng = Math.random } = ops;
        resultCardId = sampleCreatureOutcome(transformationOutcomes, rng);
      }
      const land = lands.find(land => land.id === fresh.destination.id);
      changes = [quoteTransformation(land, ops.cardsById[resultCardId])];
      summary = `${describeChange(changes[0])}.`;
    }
    const definition = ops.cardsById[resultCardId];
    if (isArea) {
      const source = { kind: 'spell', actor: playerId, cardId: ops.instance.cardId, instanceId: ops.instance.instanceId };
      // Apply the full ordered snapshot before any changed definition can affect eligibility.
      const transformations = fresh.changes.map(({ id }) => transformBoardCreature(state, id, definition, source));
      return { ok: true, summary: fresh.summary, changes: fresh.changes, transformations: Object.freeze(transformations) };
    }
    const source = { actor: playerId, cardId: ops.instance.cardId, instanceId: ops.instance.instanceId };
    if (spell.randomCreature && spell.scope === 'creature') {
      const transformation = transformBoardCreature(state, fresh.destination.id, definition, { kind: 'spell', ...source });
      return { ok: true, summary, changes, transformations: Object.freeze([transformation]) };
    }
    const transformation = transformBoardCreature(state, fresh.destination.id, definition, { kind: 'activated-ability', ...source,
      spaceId: ops.sourceSpaceId, ...(reference && { reference }) });
    return { ok: true, summary, changes, transformation };
  }
  if (spell.operation === 'swap-creatures') {
    const [first, second] = landsInOrder(state, ops.cardsById).filter(land => target.changes.some(change => change.id === land.id));
    const fresh = quoteCreatureSwap(context, first, second);
    if (!fresh || fresh.signature !== target.signature) return { ok: false, reason: 'A creature or territory changed before the exchange.' };
    for (const { id, after } of fresh.changes) {
      clearStatus(state, 'territory', id, 'when the creature left');
      const creature = { ...after.creature };
      delete creature.status;
      state.territories[id].creature = creature;
    }
    returnSpentToDrawPile(state.participants[playerId], ops.instance, ops);
    return { ok: true, summary: fresh.summary, changes: fresh.changes };
  }
  if (spell.operation === 'trade' && target.changes.some(change => !recheckChange(context, change))) {
    return { ok: false, reason: 'A territory changed before the exchange.' };
  }
  const applied = [];
  for (const planned of target.changes) {
    // A trade has already checked both halves against the same state.
    const change = spell.operation === 'trade' ? planned : recheckChange(context, planned);
    if (!change) continue;
    const tile = state.territories[change.id];
    switch (change.kind) {
      case 'destroy': ops.destroyCreature(change.id); break;
      case 'stats': Object.assign(tile.creature, change.after); break;
      case 'land': {
        const previousLevel = tile.level;
        const previousOwner = tile.owner;
        Object.assign(tile, change.after);
        if (tile.creature && tile.owner !== previousOwner) markCreatureEntry(state, tile.owner, tile.creature);
        if (!ops.project) recordTerritoryUpgrade(state, playerId, change.id, previousLevel);
        break;
      }
      case 'release': ops.releaseTerritory(change.id, change.proceeds); break;
      case 'return': {
        const returned = ops.returnCreature(change.id);
        applied.push({ ...change, zone: returned?.zone ?? returned });
        continue;
      }
    }
    applied.push(change);
  }
  if (['trade', 'take-ownership'].includes(spell.operation) && state.commandSpaces) {
    state.commandSpaces = state.commandSpaces.filter(id => state.territories[id]?.owner === state.activeParticipant);
  }
  const effects = applied.length ? `${applied.map(describeChange).join('. ')}.` : 'No board changes.';
  const protection = [...context.protectedLands].map(([id, reason]) => `Space ${id}: ${reason}`);
  const summary = [effects, ...new Set([...(target.protectionReasons ?? []), ...protection])].join(' ');
  return { ok: true, summary, changes: applied };
}
