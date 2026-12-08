import assert from 'node:assert/strict';
import { startingDecks } from '../../opening-deal.js';
import { captureCombatContinuation, captureRuleContinuations } from '../../rules.js';
import { catalog } from '../catalog.js';
import { decodeMatchState, encodeMatchState } from '../engine-state.js';
import { createMatchRandomness } from '../random.js';
import { applyMatchAction, describeMatchDecision } from '../runtime.js';

export const { cardsById, decksById } = catalog;
export const other = actor => actor === 'player' ? 'rival' : 'player';

export function deterministicRandomness(seed) {
  const stream = salt => ({
    key: Array.from({ length: 8 }, (_, i) => (seed + Math.imul(salt, i + 1)) >>> 0),
    offset: 0,
  });
  return createMatchRandomness({ game: stream(181081), shuffle: stream(182101), setup: stream(183041) });
}

export function constantRandomness({ setup = 0, game = 0, shuffle = 0 } = {}) {
  const values = { setup, game, shuffle };
  return function restore(checkpoint = { setup: 0, game: 0, shuffle: 0 }) {
    const counts = { ...checkpoint };
    const sample = stream => () => {
      counts[stream]++;
      return values[stream];
    };
    return { setupRng: sample('setup'), rng: sample('game'), shuffleRng: sample('shuffle'), checkpoint: () => ({ ...counts }) };
  };
}

export function insertCard(state, actor, cardId, label, zone = 'hand') {
  const instance = Object.freeze({ cardId, instanceId: `${state.matchId}-fixture-${label}` });
  state.participants[actor][zone].push(instance);
  return instance.instanceId;
}

export function occupy(state, spaceId, actor, cardId, { level = 1, ...stats } = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const instance = Object.freeze({ cardId, instanceId: `${state.matchId}-fixture-occupant-${spaceId}` });
  Object.assign(state.territories[spaceId], { owner: actor, level, creature: { instance, attack, health, maxHealth, ...stats } });
  return instance.instanceId;
}

export function authoritativeTwin(initial, originalRandomness, restoreRandomness, recipes = decksById) {
  const options = randomness => ({ ...randomness, cardsById, decksById: recipes });
  const state = initial;
  const firstOptions = options(originalRandomness);
  let secondOptions;
  let recovered;

  function compare() {
    assert.deepEqual(secondOptions.checkpoint(), firstOptions.checkpoint(), 'Random stream positions diverged');
    assert.deepEqual(recovered, state, 'Authoritative state diverged');
    assert.deepEqual(startingDecks(recovered), startingDecks(state), 'Starting recipes diverged');
    assert.deepEqual(captureRuleContinuations(recovered), captureRuleContinuations(state), 'Rule continuation diverged');
    assert.deepEqual(captureCombatContinuation(recovered), captureCombatContinuation(state), 'Combat continuation diverged');
    assert.deepEqual(describeMatchDecision(recovered), describeMatchDecision(state), 'Next decision diverged');
  }

  function reconstruct() {
    const source = recovered ?? state;
    const sourceOptions = secondOptions ?? firstOptions;
    const wire = JSON.parse(JSON.stringify(encodeMatchState(source, sourceOptions)));
    secondOptions = options(restoreRandomness(sourceOptions.checkpoint()));
    recovered = decodeMatchState(wire, secondOptions);
    assert.deepEqual(encodeMatchState(recovered, secondOptions), wire, 'Reconstruction changed the persisted graph');
    for (const battle of [recovered.equipmentDecision?.battle, recovered.combatEncounter]) {
      if (battle) assert.equal(battle.cardDefinitions, cardsById, 'Combat must reuse the trusted definition registry');
    }
    const { sealedEquipment, privatePileChoice } = captureRuleContinuations(recovered);
    if (sealedEquipment?.invader) {
      const owner = recovered.equipmentDecision.battle.invader.controller;
      assert(recovered.participants[owner].hand.includes(sealedEquipment.invader.instance));
    }
    if (privatePileChoice) {
      const { controller, options, observation, source, activationSpaceId } = privatePileChoice;
      if (activationSpaceId === undefined) assert(recovered.participants[controller].spent.includes(source));
      else assert.equal(recovered.territories[activationSpaceId].creature.instance, source);
      for (const [index, option] of options.entries()) assert.equal(option.card, observation.cards[index]);
    }
    if (recovered.combatChoice) {
      assert.equal(captureCombatContinuation(recovered).pendingChoice, recovered.combatChoice);
    }
    if (recovered.combatResult) assert.equal(recovered.combatResult.record, recovered.battleHistory.at(-1));
    compare();
  }

  reconstruct();
  return {
    state,
    compare,
    reconstruct,
    decision: () => describeMatchDecision(state),
    play(actor, action) {
      const first = applyMatchAction(state, actor, action, firstOptions);
      assert.equal(first.ok, true, `${actor} ${JSON.stringify(action)}: ${first.reason}`);
      const second = applyMatchAction(recovered, actor, action, secondOptions);
      assert.equal(second.ok, true, `${actor} ${JSON.stringify(action)} after recovery: ${second.reason}`);
    },
    reject(actor, action) {
      const saved = encodeMatchState(state, firstOptions);
      const before = firstOptions.checkpoint();
      assert.equal(applyMatchAction(state, actor, action, firstOptions).ok, false);
      assert.equal(applyMatchAction(recovered, actor, action, secondOptions).ok, false);
      assert.deepEqual(encodeMatchState(state, firstOptions), saved, 'Rejected action changed authoritative state');
      assert.deepEqual(firstOptions.checkpoint(), before, 'Rejected action consumed random samples');
      compare();
    },
  };
}
