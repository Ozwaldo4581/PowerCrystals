import { eligibleSeekKinds } from '../direct-hand-effects.js';
import { getPublicSetup } from '../prematch.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { canUseSpellPhase, checkSpell, getPrivatePileDecision } from '../rules.js';
import { catalog } from './catalog.js';
import { describeMatchDecision } from './runtime.js';

function pick(value, fields) {
  if (!value) return value;
  return Object.fromEntries(fields.filter(field => Object.hasOwn(value, field)).map(field => [field, value[field]]));
}

const fields = names => names.trim().split(/\s+/);
const coreFields = fields(`round phase activeParticipant turnIndex turnOrder hasRolled boardActionUsed postMovementActions rulesVersion victoryTarget turnAllowances
  postMovementSpellUsed postMovementExtraCast postMovementPassed legacySingleSpellPhase destructionCount lastDestroyedCreature
  marketAdjustments areaStatuses commandSpaces pendingDiscard quickAction lastLanding territories participants extraDieFor`);
const setupFields = fields(`id status initialElements finalElements firstParticipant turnOrder placementOrder actor entitlements
  choices protectedElement bonuses territories counts legalTokens startingWallets shareMarket`);
const movementFields = fields('kind participant path index value direction directions destination stopSpaceId stopReason arrived');
const rollFields = fields('participant value source dieSource directionStatusId selectedDice possibleDistances');
const choiceFields = fields('id kind battleId eventIndex controller targetController role sourceCardId sourceInstanceId spaceId level');
const choiceOptionFields = fields('id element quantity amount price priceAfter');
const recordFields = fields('kind landingId originId spaceId deploymentCost activationCost spellCombat movement setupRandomness setupRolls setupResolved attackTotals');
const fighterFields = fields(`controller cardId cardName instanceId instance affinity affinities permanentAttack permanentCurrentHealth
  permanentMaxHealth adjacencyAttack terrainBonusHealth combatStatus playerStatuses combatEffectsDisabled intrinsicAttack
  intrinsicFirstStrike equipmentAttack equipmentHealth combatAttack exposedBaseHealth suppressedBaseHealth temporaryBonusHealth
  alive attackContributions healthContributions initiative initiativeSource initiativeSourceCardId attackCount equipment attachment combatItems
  currentBaseAttack currentMaxHealth foughtAs revived escaped relocatedTo beforeCombatMaxHealthIncrease`);
const encounterFields = fields('effectFree lateFormSuppression unresolvedForms setupRandomness setupRolls setupResolved movement');
const obligationFields = fields('id kind debtor creditor amount paid remaining status sourceName spaceId landingId');
const sourceFields = fields('kind name cardId cardName instanceId controller actor role spaceId equipmentInstanceId equipmentCardId attackType attempt');
const eventFields = fields(`type role target targets attackerRole sourceRole kind operation outcome sourceCardId sourceInstanceId sourceKind
  targetKind source cardId instanceId statusId effect status statuses reason phase attempt attackCount from to before after amount
  attempted count handRemoved pileRemoved chance succeeded reflected recoil scrollPayload sourceSpaceId fromSpaceId destinationId
  terrain spaceId owner level occupant returned returnedCopy equipment equipmentReturns equipmentConsumptions equipmentCommitments
  equipmentCardId equipmentSource equipmentSlots equipmentItems displaced displacedItems equipmentDispositions protection sourceFate permanentStats combatDefinitionChanged clearedStatusId defeated
  replacement returnedCard blockers affinities cardName creature health attackOrder stats combatIdentities priority damage
  outgoing damageType attackType dealt overkill pools absorbed protected base bonus reflection prevention immune attackValue
  applied provisionalDefeat attack formula modifiers stage element quantity price priceAfter controller pairedController
  targetController creditor debtor remaining paid bankruptcy resolution payment amountDue forgiven prevented available
  eligibleDestinations lethal reduction toCombatAttack fromCombatAttack persistentHealth escaped relocatedTo alive currentFrom
  currentTo criticalHit criticalMatch scrollCriticalHit scrollCriticalAffinity scrollCriticalWearerAffinity scrollAttack physicalDamage
  gentleChant physicalHalving immunity immunityMatch paidImmunity terrainBypass receivedDamage response absorption relocations`);

const strikeComponentFields = fields(`type outgoing terrainBypass receivedDamage immunity immunityMatch absorbed response absorption
  paidImmunity reduction damage dealt overkill defeated reflected`);

const bothFighters = (fighters, transform) => fighters && {
  invader: transform(fighters.invader), defender: transform(fighters.defender),
};
const fighter = value => pick(value, fighterFields);

function projectObligation(debt) {
  return debt && { ...pick(debt, obligationFields), source: pick(debt.source, sourceFields) };
}

function projectEvent(event) {
  return {
    ...pick(event, eventFields),
    ...(event.source && { source: pick(event.source, sourceFields) }),
    ...(event.components && { components: event.components.map(component => pick(component, strikeComponentFields)) }),
    ...(event.obligation && { obligation: projectObligation(event.obligation) }),
    ...(event.fighters && { fighters: bothFighters(event.fighters, fighter) }),
    ...(event.effect === 'redraw-hand' && { discardedCount: event.discardedCount ?? event.discarded?.length ?? 0,
      drawnCount: event.drawnCount ?? event.drawn?.length ?? 0 }),
    ...(event.effect === 'remove-matching-copies' && event.handRemovedCount !== undefined && { handRemovedCount: event.handRemovedCount }),
  };
}

function projectRecord(record) {
  return {
    ...pick(record, recordFields),
    fighters: bothFighters(record.fighters, fighter),
    events: record.events.map(projectEvent),
  };
}

function projectBattle(battle, revealed) {
  if (!battle) return battle;
  // The preparation snapshot and card-definition registry are internal to combat resolution.
  const { setupSnapshot: _setup, ...battleBasics } = publicBattle(battle);
  if (!revealed) return battleBasics;
  return {
    ...battleBasics,
    ...pick(battle, encounterFields),
    invader: fighter(battle.invader), defender: fighter(battle.defender),
    enteringFighters: bothFighters(battle.enteringFighters, fighter),
    originalEquipment: bothFighters(battle.originalEquipment, equipment => equipment),
    ...(battle.originalItems && { originalItems: bothFighters(battle.originalItems, equipment => equipment) }),
  };
}

function projectChoice(choice, actor) {
  if (!choice) return choice;
  return {
    ...pick(choice, choiceFields),
    record: projectRecord(choice.record),
    ...(choice.controller === actor && { options: choice.options.map(option => pick(option, choiceOptionFields)) }),
  };
}

function projectLog(entries) {
  return entries.map(({ round, kind, text, creatureMovement, spellActor, sourceCardId, spellEvent, spellMovement, spellGain }) => ({
    round, kind, text,
    ...(creatureMovement && { creatureMovement: pick(creatureMovement, fields('originId destinationId retainsOrigin controller originalInstance movingInstance stats activeTurnOwner source')) }),
    ...(spellEvent && { spellActor, sourceCardId, spellEvent, spellMovement }),
    ...(spellGain !== undefined && { spellGain }),
  }));
}

function privatePileFor(state, actor) {
  const pile = getPrivatePileDecision(state, actor);
  if (!pile) return null;
  return {
    ...pick(pile, fields('id sourceName sourceCardId effect participantId pileOwnerId handOwnerId')),
    cards: pile.cards.map(card => pick(card, ['instanceId', 'optionId', 'cardId'])),
  };
}

function setupFor(state, actor) {
  const setup = pick(getPublicSetup(state), setupFields);
  if (setup && setup.actor !== actor) setup.legalTokens = [];
  return setup;
}

function projectPresentation(event) {
  if (!event) return null;
  const movement = value => pick(value, ['actor', 'from', 'to']);
  return {
    ...pick(event, ['id', 'type', 'actor']),
    hops: event.hops.map(movement),
    ...(event.roll && { roll: pick(event.roll, fields('value source sourceCardId dieSource directionStatusId directionSourceCardId selectedDice possibleDistances')) }),
    ...(event.card && { card: pick(event.card, ['cardId', 'instanceId']) }),
    ...(event.destination && { destination: pick(event.destination, ['kind', 'id']) }),
    ...(event.transport && { transport: movement(event.transport) }),
  };
}

function projectResult(result) {
  if (!result) return result;
  const fieldsBySeat = fields('totalPower wallet ownedValue shareValue territoryCount lapsCompleted');
  return {
    ...pick(result, fields('matchId winner reason finalRound rulesVersion victoryTarget')),
    participants: Object.fromEntries(Object.entries(result.participants).map(([id, participant]) => [id, pick(participant, fieldsBySeat)])),
  };
}

/** State sent to one authenticated seat. This object is never used for rule commitments. */
export function projectMatch(state, actor, cardsById = catalog.cardsById) {
  if (actor !== 'player' && actor !== 'rival') throw new TypeError('A valid match seat is required for a projection.');
  const decision = describeMatchDecision(state);
  if (decision?.kind === 'private-pile' && decision.actor === actor) decision.privatePile = privatePileFor(state, actor);
  const core = pick(rivalPublicState(state, actor), coreFields);
  if (canUseSpellPhase(state, actor)) {
    const seek = state.participants[actor].hand.find(card => card.cardId === 'card_427');
    if (seek && checkSpell(state, actor, seek.instanceId, cardsById).ok) {
      core.participants[actor].seekKinds = eligibleSeekKinds(state.participants[actor].drawPile, cardsById);
    }
  }
  const encounter = projectBattle(state.combatResult?.encounter ?? state.combatEncounter, true);
  const equipment = state.equipmentDecision;
  const result = state.combatResult;
  const combatId = equipment || encounter ? `${state.matchId}:combat:${(state.matchSequences?.battle ?? 0) + Number(Boolean(equipment))}` : null;
  return {
    state: structuredClone({
      ...core,
      matchId: state.matchId,
      rulesProfile: state.rulesProfile,
      boardActionsFinished: state.boardActionsFinished,
      setup: setupFor(state, actor),
      movement: pick(state.movement, movementFields),
      exchangeVisit: pick(state.exchangeVisit, ['actor', 'spaceId']),
      lastRoll: pick(state.lastRoll, rollFields),
      spellLanding: Boolean(state.spellLanding),
      tollObligation: projectObligation(state.tollObligation),
      pendingObligations: state.pendingObligations.map(projectObligation),
      combatId,
      combatAcknowledgements: state.combatAcknowledgements ?? [],
      equipmentDecision: equipment && { actor: equipment.actor, role: equipment.role, battle: projectBattle(equipment.battle, false) },
      combatEncounter: state.combatEncounter ? encounter : null,
      combatChoice: projectChoice(state.combatChoice, actor),
      combatResult: result && { encounter, summary: result.summary, record: projectRecord(result.record) },
      matchResult: projectResult(state.matchResult),
      logStart: state.logStart ?? 0,
      log: projectLog(state.log),
      presentation: projectPresentation(state.presentation),
      territoryUpgrades: state.territoryUpgrades.map(record => pick(record, fields('id actor spaceId element previousLevel level cost'))),
      selectedSpaceId: null,
      selectedInstanceId: null,
    }),
    decision,
  };
}
