import { affinitiesOf } from './affinities.js';
import { combatSuppressionSource } from './combat-abilities.js';
import { combatRoles, opposingRole } from './combat-events.js';
import { captureCreatureIdentity } from './creature-transformations.js';
import { generalCreatureOutcomes } from './general-creature-pool.js';
import { getParticipantStatus } from './shared-status.js';
import { enteringCombatStatus, isParalyzed } from './status-rule-gates.js';

function formSnapshot(fighter) {
  return Object.freeze({
    cardId: fighter.cardId,
    cardName: fighter.cardName ?? fighter.cardId,
    affinities: Object.freeze(affinitiesOf(fighter).slice()),
    attack: fighter.currentBaseAttack ?? fighter.permanentAttack,
    health: fighter.combatForm?.health ?? fighter.permanentCurrentHealth,
    maxHealth: fighter.currentMaxHealth ?? fighter.permanentMaxHealth,
  });
}

const intrinsicForms = {
  card_3() {
    return { randomCreature: true };
  },
  card_13(battle, role) {
    const opponent = battle[opposingRole(role)];
    const definition = opponent.identity?.enteringDefinition;
    return { cardId: definition?.id ?? opponent.cardId, definition };
  },
  card_176(battle) {
    if (battle.territoryStatus) return { cardId: 'card_187' };
  },
};

export const hasTemporaryCreatureForm = cardId => Object.hasOwn(intrinsicForms, cardId);
const playerForms = { 'beast-form': 'card_56' };
export const playerCombatFormId = statusId => Object.hasOwn(playerForms, statusId) ? playerForms[statusId] : undefined;

function intrinsicForm(battle, fighter, role) {
  if (!hasTemporaryCreatureForm(fighter.cardId) || isParalyzed(enteringCombatStatus(battle, role))) return;
  const change = intrinsicForms[fighter.cardId](battle, role);
  if (change) return { ...change, sourceCardId: fighter.cardId, sourceInstanceId: fighter.instanceId };
}

const formLayers = [
  ['intrinsic', intrinsicForm],
  ['player status', (battle, fighter) => {
    const participant = battle.setupSnapshot?.participants[fighter.controller];
    const status = getParticipantStatus(participant, 'beast-form');
    const cardId = playerCombatFormId(status?.id);
    if (cardId) {
      return { cardId, sourceCardId: status.sourceCardId ?? 'card_413', statusId: status.id,
        ...(status?.appliedBy && { appliedBy: status.appliedBy }) };
    }
  }],
  ['equipment', (_battle, _fighter, _role, equipment) => {
    if (equipment?.temporaryFormId || equipment?.randomCreatureForm) {
      return { cardId: equipment.temporaryFormId, randomCreature: equipment.randomCreatureForm, sourceCardId: equipment.instance.cardId,
        sourceInstanceId: equipment.instance.instanceId };
    }
  }],
];

/** Resolve each temporary form layer once after the original Before combat sources. */
export function resolveTemporaryCombatForms(battle, beforeCombat, chooseRandomForm) {
  const fighters = { ...beforeCombat.fighters };
  const formEvents = [];
  const randomForms = [];
  let suppression = beforeCombat.suppression;
  for (const [layer, resolve] of formLayers) {
    for (const role of combatRoles) {
      if (suppression) break;
      const fighter = fighters[role];
      if (fighter.alive === false) continue;
      const formItem = beforeCombat.items?.[role].find(item => item.temporaryFormId || item.randomCreatureForm);
      const change = resolve(battle, fighter, role, formItem ?? beforeCombat.equipment[role]);
      if (!change) continue;
      const { cardId: namedCardId, definition: enteringDefinition, randomCreature, ...source } = change;
      const permanentCardId = fighter.instance?.cardId ?? beforeCombat.fighters[role].cardId;
      let cardId = namedCardId;
      if (randomCreature) {
        const outcomes = generalCreatureOutcomes(battle.cardDefinitions, permanentCardId);
        const descriptor = Object.freeze({ role, layer, permanentCardId, sourceCardId: source.sourceCardId, outcomes });
        randomForms.push(descriptor);
        if (!chooseRandomForm) continue;
        cardId = chooseRandomForm(descriptor);
        if (!outcomes.includes(cardId)) throw new Error(`Invalid random combat form for ${source.sourceCardId}.`);
      }
      const definition = enteringDefinition ?? battle.cardDefinitions?.[cardId];
      if (definition?.kind !== 'creature') throw new Error(`Missing combat form definition for ${cardId}.`);
      const affinities = Object.freeze(affinitiesOf(definition).slice());
      const to = Object.freeze({ cardId, cardName: definition.name, affinities,
        attack: definition.attack, health: definition.health, maxHealth: definition.maxHealth });
      const identity = fighter.identity ?? captureCreatureIdentity(battle.cardDefinitions?.[fighter.instance?.cardId ?? fighter.cardId]);
      fighters[role] = Object.freeze({ ...fighter, cardId, cardName: to.cardName, affinities, affinity: affinities.join(' + '), combatForm: to,
        identity: Object.freeze({ ...identity, combatDefinition: definition }),
        currentBaseAttack: to.attack, currentMaxHealth: to.maxHealth });
      formEvents.push(Object.freeze({ type: 'temporary_transformation', role, layer, ...source,
        permanentCardId, from: formSnapshot(fighter), to }));
      suppression = combatSuppressionSource({ ...fighters, territoryStatus: battle.territoryStatus });
    }
  }
  return { combatForms: Object.freeze(fighters), formEvents: Object.freeze(formEvents), suppression,
    ...(randomForms.length && { randomForms: Object.freeze(randomForms), unresolvedForms: !chooseRandomForm }),
    lateFormSuppression: Boolean(suppression && !beforeCombat.suppression) };
}
