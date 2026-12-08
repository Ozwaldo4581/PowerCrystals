import { describeMovementCombat, describeSpellInvasion } from './combat.js';
import { nextSpaceId, usesPhase40 } from './config.js';
import { handSize } from './hand-visibility.js';
import { checkDeployment, creatureDefinitionDeploymentReason, exchangeDeployedCreature, payDeployment } from './creature-deployment.js';
import { applyCreatureRelocation, planCreatureRelocation } from './creature-movement.js';
import { creatureTerrainReason } from './creature-placement.js';
import { checkStatusTarget } from './status-protections.js';
import { invasionBlockReason } from './status-rule-gates.js';

export const STRUCTURAL_SPELLS = Object.freeze({
  card_341: Object.freeze({ effect: 'creature-movement', action: 'move', scope: 'owned-territory',
    range: 2, returnsToDeck: true, targetLabel: 'One deployed creature you control with a legal destination two spaces away' }),
  card_402: Object.freeze({ effect: 'remote-invasion', action: 'invade', scope: 'opposing-territory',
    targetLabel: 'One enemy territory an affordable creature from your hand can invade' }),
  card_438: Object.freeze({ effect: 'substitute', action: 'exchange', scope: 'creature',
    targetLabel: 'One deployed creature with a legal substitute in its owner’s hand' }),
  card_462: Object.freeze({ effect: 'creature-movement', action: 'move', scope: 'creature',
    range: 1, targetLabel: 'One deployed creature with a legal adjacent destination' }),
});

const boardTarget = id => ({ kind: 'territory', id });

function deployedTarget(state, id, tile, cardsById) {
  const { owner: controller, creature, status: previousStatus } = tile;
  const { instance } = creature;
  const definition = cardsById[instance.cardId];
  const label = `Space ${id} · ${state.participants[controller].name} · ${definition.name}`;
  return { id, controller, instance, definition, label, previousStatus, destination: boardTarget(id) };
}

function movementOptions(state, spell, target, cardsById) {
  const { id: originId, controller, definition } = target;
  const mode = spell.range === 2 ? 'two-edge' : 'one-edge';
  return ['clockwise', 'counterclockwise'].flatMap(direction => {
    const adjacent = nextSpaceId(originId, direction);
    const id = spell.range === 1 ? adjacent : nextSpaceId(adjacent, direction);
    const movementPlan = planCreatureRelocation(state, controller, originId, id, cardsById, mode);
    if (!movementPlan.ok) return [];
    const destination = boardTarget(id);
    const label = `Space ${id} · ${state.territories[id].element}${movementPlan.invasion ? ' · Invade' : ''}`;
    const summary = `Move ${definition.name} from Space ${originId} to Space ${id}${movementPlan.invasion ? ' and invade' : ''}.`;
    return [{ id: String(id), label, destination, plan: { ...target, destination,
      destinations: [target.destination, destination], movementPlan, summary, commitKey: movementPlan.commitKey } }];
  });
}

function invasionOptions(state, actor, target, cardsById, { cost, discards }) {
  const { id: spaceId } = target;
  const participant = state.participants[actor];
  const territory = state.territories[spaceId];
  const priorPayments = new Set(discards);
  const budget = participant.crystals - cost;
  return participant.hand.flatMap((copy, index) => {
    if (priorPayments.has(copy) || cardsById[copy.cardId]?.kind !== 'creature') return [];
    const deployment = checkDeployment(state, actor, { spaceId, territory }, copy.instanceId, cardsById, [], true,
      { budget, noSummoningConditions: true });
    if (!deployment.ok) return [];
    const { definition, cost: creatureCost } = deployment;
    const label = `Slot ${index + 1} · ${definition.name} · ${creatureCost} C`;
    const summary = `Invade Space ${spaceId} with ${definition.name} and pay ${creatureCost} C for the creature in addition to the spell cost.`;
    const commitKey = JSON.stringify([state.matchId, state.round, state.turnIndex, spaceId, territory,
      copy.instanceId, copy.cardId, creatureCost]);
    return [{ id: copy.instanceId, label, destination: target.destination,
      plan: { ...target, deployment, summary, commitKey } }];
  });
}

export function substituteOptions(state, target, cardsById, onTargetBlocked) {
  const { id, controller, instance: outgoing, definition: outgoingDefinition, destination } = target;
  const territory = state.territories[id];
  const reasons = new Set();
  const options = state.participants[controller].hand.flatMap((instance, index) => {
    const definition = cardsById[instance.cardId];
    if (definition?.kind !== 'creature') return [];
    const reason = creatureTerrainReason(definition, territory.element) ||
      creatureDefinitionDeploymentReason(state, definition, { outgoingCreatureId: outgoing.instanceId });
    if (reason) { reasons.add(reason); return []; }
    const exchange = { instance, definition, cost: 0, discards: [] };
    const label = `Slot ${index + 1} · ${definition.name}`;
    const summary = `Place ${definition.name} on Space ${id} and return a fresh ${outgoingDefinition.name} to ${state.participants[controller].name}’s hand.`;
    const commitKey = JSON.stringify([territory, instance.instanceId, instance.cardId]);
    return [{ id: instance.instanceId, label, destination, plan: { ...target, exchange, summary, commitKey } }];
  });
  if (!options.length && reasons.size) onTargetBlocked?.(id, [...reasons].join(' '), target.label);
  return options;
}

export function structuralSpellTargets(state, actor, spell, cardsById, { onTargetBlocked, ...payment }) {
  const invades = spell.action === 'invade';
  const exchanges = spell.action === 'exchange';
  return Object.entries(state.territories).flatMap(([key, tile]) => {
    const id = Number(key);
    if (!tile.creature || !tile.owner || !cardsById[tile.creature.instance.cardId]) return [];
    if (invades ? tile.owner === actor : spell.scope === 'owned-territory' && tile.owner !== actor) return [];
    const target = deployedTarget(state, id, tile, cardsById);
    const selection = checkStatusTarget({ state, target: id, kind: invades ? 'territory' : 'creature' });
    const blocked = !selection.ok ? selection.reason : invades && invasionBlockReason(state, actor, id);
    if (blocked) {
      onTargetBlocked?.(id, blocked, target.label);
      return [];
    }
    if (exchanges) {
      if (usesPhase40(state) && target.controller !== actor) {
        if (!handSize(state.participants[target.controller])) return [];
        return [{ ...target, privateHand: true,
          summary: 'Commit to inspect the owner’s legal substitutes. This can resolve with zero eligible cards.' }];
      }
      const options = substituteOptions(state, target, cardsById, onTargetBlocked);
      if (!options.length) return [];
      return [{ ...target, choiceKind: 'substitute-creature', options,
        summary: `Choose the incoming creature from ${state.participants[target.controller].name}’s hand.` }];
    }
    const options = invades ? invasionOptions(state, actor, target, cardsById, payment) : movementOptions(state, spell, target, cardsById);
    if (!options.length) return [];
    const choiceKind = invades ? 'ambush-creature' : 'movement-destination';
    const summary = invades ? 'Choose the creature from your hand to invade this territory.' : 'Choose a legal movement destination.';
    return [{ ...target, choiceKind, options, summary }];
  });
}

export function applyStructuralSpell(state, actor, spell, target, { cardsById, definition, instance, cost, addCreatedCardToHand, project = false }) {
  const { summary } = target;
  if (spell.action === 'exchange') {
    const { outgoing, returned } = exchangeDeployedCreature(state, target.id, target.exchange, addCreatedCardToHand);
    return { ok: true, summary, creatureExchange: Object.freeze({ spaceId: target.id, controller: target.controller,
      outgoing, incoming: target.exchange.instance, returned: returned.instance, returnZone: returned.zone }) };
  }
  const spellCombat = Object.freeze({ caster: actor, cardId: definition.id, instanceId: instance.instanceId, cost });
  if (spell.action === 'invade') {
    const { deployment } = target;
    payDeployment(state, actor, deployment);
    const battle = describeSpellInvasion(state, target.id, actor, deployment.instance, deployment.definition, cardsById,
      deployment.cost, spellCombat);
    const creaturePayment = { controller: actor, instanceId: deployment.instance.instanceId, cardId: deployment.definition.id,
      cost: deployment.cost, discardedInstanceIds: deployment.discards.map(copy => copy.instanceId) };
    return { ok: true, summary, battle, creaturePayment };
  }
  const source = { kind: 'spell', actor, cardId: definition.id, instanceId: instance.instanceId };
  const committed = applyCreatureRelocation(state, target.movementPlan, { project, source });
  if (!committed.ok) return committed;
  const { movement, creature } = committed;
  const battle = target.movementPlan.invasion && describeMovementCombat(state, movement.originId, movement.destinationId,
    movement.controller, creature, cardsById, target.movementPlan.cost, { movement, spellCombat });
  return { ok: true, summary, structuralMovement: movement, ...(battle && { battle }) };
}
