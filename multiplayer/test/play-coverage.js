import assert from 'node:assert/strict';
import { activatedAbility } from '../../activated-abilities.js';
import { CONFIG, victoryTarget } from '../../config.js';
import { PHASES } from '../../rules.js';
import { getParticipantStatuses } from '../../shared-status.js';
import { spellEffect } from '../../spell-effects.js';
import { catalog, createRoomDecks } from '../catalog.js';
import { applyMatchAction, initializeMatch } from '../runtime.js';
import { deterministicRandomness } from './engine-fixtures.js';
import { createPlayPolicy } from './play-policy.js';

const { cardsById, deckCardsById, generatedCardIds, decksById } = catalog;
const firstSeed = 20270701;
const maxActions = 3_000;
const sides = ['player', 'rival'];
const quantities = { creature: 12, item: 5, spell: 8 };
const ordinaryPools = Object.keys(quantities).map(kind => [quantities[kind],
  Object.values(deckCardsById).filter(card => card.kind === kind).map(card => card.id)]);

function ordinaryRecipe(cohort) {
  return Object.fromEntries(ordinaryPools.flatMap(([quantity, pool]) =>
    Array.from({ length: quantity }, (_, index) => [pool[(cohort * quantity + index) % pool.length], 2])));
}

const counter = () => Object.create(null);
const increment = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };

function auditAction(state, actor, action, stats) {
  increment(stats.actionTypes, `${actor}:${action.type}`);
  if (state.activeParticipant && actor !== state.activeParticipant) increment(stats.offTurnActions, action.type);
  const copy = state.participants[actor].hand.find(({ instanceId }) => instanceId === action.instanceId);
  if (copy && ['spell', 'summon', 'invade', 'equip', 'attach'].includes(action.type)) stats.usedCardIds.add(copy.cardId);
  if (action.type === 'spell') {
    const spell = spellEffect(copy.cardId);
    increment(stats.spellFamilies, spell.family ?? spell.effect);
    increment(stats.spellMechanics, [spell.family, spell.action ?? spell.operation ?? spell.effect].filter(Boolean).join(':'));
  }
  if (action.type === 'command') {
    const { kind, spaceId } = action.command;
    increment(stats.commands, kind);
    if (kind === 'activate') {
      const cardId = state.territories[spaceId].creature.instance.cardId;
      const ability = activatedAbility(cardId);
      stats.usedCardIds.add(cardId);
      increment(stats.activatedMechanics, [ability.family, ability.action ?? ability.operation].filter(Boolean).join(':'));
    }
  }
}

function auditState(state, stats) {
  for (const participant of Object.values(state.participants)) {
    stats.maxParticipantStatuses = Math.max(stats.maxParticipantStatuses, getParticipantStatuses(participant).length);
    for (const { cardId } of participant.hand) stats.publicCardIds.add(cardId);
  }
  for (const { creature } of Object.values(state.territories)) if (creature) stats.publicCardIds.add(creature.instance.cardId);
}

function playMatch({ index, cohort, recipes, stats }) {
  const seed = (firstSeed + index) >>> 0;
  const options = { matchId: `coverage-${cohort}-${seed}`, identityKey: [seed, 1, 2, 3], cardsById, decksById: recipes, ...deterministicRandomness(seed) };
  const state = initializeMatch(options);
  const policy = createPlayPolicy(seed, cardsById);
  const order = [];
  let actions = 0;
  let current;
  try {
    while (!state.matchResult) {
      current = policy(state);
      const { actor, action, decision } = current;
      assert.ok(actions++ < maxActions, 'Action budget exhausted');
      increment(stats.decisions, decision);
      auditAction(state, actor, action, stats);
      const logBefore = state.log.length;
      const battleBefore = state.battleHistory.length;
      const result = applyMatchAction(state, actor, action, options);
      assert.ok(result.ok, result.reason);
      auditState(state, stats);
      for (let i = logBefore; i < state.log.length; i++) {
        const entry = state.log[i];
        increment(stats.logKinds, entry.kind);
        if (entry.kind === 'turn') order.length = 0;
        const optional = entry.postMovementEvent === 'board' ? 'board' :
          entry.spellPhase === PHASES.SECOND_SPELL && entry.spellEvent === 'cast' ? 'spell' : null;
        if (optional && !order.includes(optional)) {
          order.push(optional);
          if (order.length === 2) increment(stats.postMovementOrders, order.join('-then-'));
        }
        if (entry.statusEvent) increment(stats.statusEvents, `${entry.statusEvent.scope}:${entry.statusEvent.action}`);
      }
      for (let i = battleBefore; i < state.battleHistory.length; i++) {
        const battle = state.battleHistory[i];
        increment(stats.battleKinds, battle.kind);
        for (const { cardId } of Object.values(battle.fighters)) stats.combatCardIds.add(cardId);
        for (const event of battle.events) {
          increment(stats.combatEvents, event.type);
          if (event.effect) increment(stats.combatEffects, event.effect);
          for (const id of [event.to?.cardId, event.toCardId, event.replacement?.cardId]) {
            if (typeof id === 'string') stats.publicCardIds.add(id);
          }
        }
      }
    }
    const { reason, winner, finalRound, participants } = state.matchResult;
    if (reason === 'base-victory') {
      assert.ok(sides.includes(winner));
      assert.ok(participants[winner].totalPower >= victoryTarget(state));
      assert.equal(state.participants[winner].position, 0);
    } else {
      assert.equal(reason, 'round-limit');
      assert.equal(finalRound, CONFIG.roundLimit);
      const [left, right] = sides.map(side => participants[side].totalPower);
      assert.equal(winner, left === right ? null : left > right ? 'player' : 'rival');
    }
    increment(stats.wins, winner ?? 'draw');
    increment(stats.endings, reason);
    stats.highestRound = Math.max(stats.highestRound, finalRound);
    stats.totalActions += actions;
    stats.totalBattles += state.battleHistory.length;
    stats.matches++;
  } catch (error) {
    throw new Error(`Seed ${seed}, ${cohort} match ${index}, round ${state.round}, ${state.phase}: ${JSON.stringify(current)}\n` +
      `${state.log.slice(-8).map(entry => entry.text).join('\n')}`, { cause: error });
  }
}

function runCoverage(cohort, count, offset) {
  const stats = { cohort, offset, matches: 0, totalActions: 0, totalBattles: 0, highestRound: 0,
    maxParticipantStatuses: 0, wins: counter(), endings: counter(), decisions: counter(), actionTypes: counter(), offTurnActions: counter(),
    spellFamilies: counter(), spellMechanics: counter(), activatedMechanics: counter(), commands: counter(), logKinds: counter(),
    statusEvents: counter(), battleKinds: counter(), combatEvents: counter(), combatEffects: counter(), postMovementOrders: counter(),
    deckedCardIds: new Set(), publicCardIds: new Set(), usedCardIds: new Set(), combatCardIds: new Set() };
  for (let index = offset; index < offset + count; index++) {
    const recipes = cohort === 'fixed' ? decksById : createRoomDecks(ordinaryRecipe(index * 2), ordinaryRecipe(index * 2 + 1));
    for (const { recipe } of Object.values(recipes)) for (const id of Object.keys(recipe)) stats.deckedCardIds.add(id);
    playMatch({ index, cohort, recipes, stats });
    if (stats.matches % 50 === 0) console.error(`Completed ${stats.matches}/${count} ${cohort} matches from offset ${offset}.`);
  }
  const namedGeneratedSeen = generatedCardIds.filter(id => stats.publicCardIds.has(id) || stats.combatCardIds.has(id));
  for (const key of ['deckedCardIds', 'publicCardIds', 'usedCardIds', 'combatCardIds']) stats[key] = [...stats[key]].sort();
  return { ...stats, namedGeneratedSeen };
}

const [cohort = 'all', countArg, offsetArg] = process.argv.slice(2);
const defaultCounts = { fixed: 200, expansion: 480 };
const offset = Number(offsetArg ?? 0);
if (cohort === 'all' && countArg === undefined) {
  console.log(JSON.stringify(Object.entries(defaultCounts).map(([kind, count]) => runCoverage(kind, count, 0)), null, 2));
} else if (Object.hasOwn(defaultCounts, cohort)) {
  const count = Number(countArg ?? defaultCounts[cohort]);
  assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0, 'Invalid count or offset.');
  console.log(JSON.stringify(runCoverage(cohort, count, offset), null, 2));
} else {
  throw new Error('Usage: node multiplayer/test/play-coverage.js [fixed|expansion] [count] [offset]');
}
