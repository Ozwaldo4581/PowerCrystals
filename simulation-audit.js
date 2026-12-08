// Development-only observer. Match state remains owned by the production session.
import { MAP, SPACE_TYPES, CONFIG, usesPhase40, usesPlaytestRules, victoryTarget } from './config.js';
import { PHASES, HAND_LIMIT, creatureNeighbors } from './rules.js';
import { SETUP_TOKENS } from './prematch.js';
import { deriveEconomy } from './economy.js';
import { hasGlobalEffect } from './deployed-effects.js';
import { SHARE_ELEMENTS, deriveShareMarket } from './shares.js';
import { getParticipantStatuses, participantStatusIdentity, statusDefinition } from './shared-status.js';

export function requireState(condition, message) {
  if (!condition) throw new Error(message);
}

const sides = ['player', 'rival'];
const natural = n => Number.isSafeInteger(n) && n >= 0;
const metrics = () => ({ summons: 0, improvements: 0, landingInvasions: 0, movementInvasions: 0,
  captures: 0, equipment: 0, spells: 0, liquidations: 0, bankruptcies: 0, trades: 0 });
const phaseMetrics = () => ({ casts: 0, passes: 0, extraCasts: 0, participantMovements: 0, creatureMovements: 0, combats: 0 });
const spellMetrics = () => ({ first: phaseMetrics(), second: phaseMetrics(), bankruptcyShortenedTurns: 0 });
const postMovementMetrics = () => ({ boardBeforeSpell: 0, spellBeforeBoard: 0, boardOnly: 0, spellOnly: 0, neither: 0,
  passes: 0, naturalEnds: 0 });

function createParticipantStatusAudit() {
  const totals = { maxConcurrent: 0, applications: 0, replacements: 0, expirations: 0, consumptions: 0,
    nextRollConsumptions: 0, baseArrivalConsumptions: 0, protectionConsumptions: 0,
    unrestrictedCleanses: 0, selectiveCleanses: 0, cleansedStatuses: 0, bankruptcyClears: 0,
    bankruptStatusesCleared: 0, dieResultConflicts: 0, directionConflicts: 0, combinedMovementModifiers: 0,
    battlesWithConcurrentStatuses: 0, battlesWithMultipleStatusEffects: 0, battlesWithCombinedParticipantEffects: 0 };
  const active = Object.fromEntries(sides.map(side => [side, new Set()]));
  const consumptionMetrics = { 'next-roll': 'nextRollConsumptions', 'until-base': 'baseArrivalConsumptions',
    'negated-target-effect': 'protectionConsumptions' };

  function recordLog({ statusEvent, movementModifiers }) {
    if (movementModifiers) {
      const { die, direction } = movementModifiers;
      if (die.length > 1) totals.dieResultConflicts++;
      if (direction.length > 1) totals.directionConflicts++;
      if (die.length && direction.length) totals.combinedMovementModifiers++;
    }
    if (statusEvent?.scope !== 'player') return;
    const { action, target, statusIds, removal, condition } = statusEvent;
    const statuses = active[target];
    requireState(statuses && statusIds.length && new Set(statusIds).size === statusIds.length,
      'Participant status event targets an unknown participant or has duplicate or missing identities');
    if (removal === 'all') requireState(statusIds.length === statuses.size, `Incomplete clear for ${target}`);
    if (removal === 'specific') requireState(statusIds.length === 1, `Specific clear changed multiple statuses for ${target}`);
    for (const id of statusIds) {
      requireState(statuses.has(id) === (action !== 'apply'),
        `Participant status ${action} disagrees with the event ledger for ${target}: ${id}`);
      if (action !== 'apply') statuses.delete(id);
      if (action === 'apply' || action === 'replace') statuses.add(id);
    }
    totals.maxConcurrent = Math.max(totals.maxConcurrent, statuses.size);
    if (action === 'apply' || action === 'replace') totals.applications += statusIds.length;
    if (action === 'replace') totals.replacements += statusIds.length;
    if (action === 'expire') totals.expirations += statusIds.length;
    if (action === 'consume') {
      totals.consumptions += statusIds.length;
      const metric = consumptionMetrics[condition];
      if (metric) totals[metric] += statusIds.length;
    }
    if (action !== 'remove') return;
    if (condition === 'by bankruptcy') {
      totals.bankruptcyClears++;
      totals.bankruptStatusesCleared += statusIds.length;
    } else if (removal) {
      totals[removal === 'all' ? 'unrestrictedCleanses' : 'selectiveCleanses']++;
      totals.cleansedStatuses += statusIds.length;
    }
  }

  function verify(participants) {
    for (const side of sides) {
      const statuses = getParticipantStatuses(participants[side]);
      const ids = statuses.map(status => status.identity ?? participantStatusIdentity(status.id));
      const expected = [...active[side]];
      requireState(!Object.hasOwn(participants[side], 'status') && ids.length === expected.length &&
        ids.every((id, index) => id === expected[index]),
      `Participant status collection disagrees with the event ledger for ${side}`);
      requireState(statuses.every(({ id, target, appliedBy, expiry }) => statusDefinition(id)?.scope === 'player' &&
        target === side && sides.includes(appliedBy) && typeof expiry?.kind === 'string'),
      `Participant status instance is invalid for ${side}`);
    }
  }

  function recordBattle({ fighters, events }) {
    if (Object.values(fighters).some(fighter => fighter.playerStatuses?.length > 1)) {
      totals.battlesWithConcurrentStatuses++;
    }
    const effectsApplied = { invader: new Set(), defender: new Set() };
    for (const [role, fighter] of Object.entries(fighters)) {
      const contributions = [...(fighter.attackContributions ?? []), ...(fighter.healthContributions ?? [])];
      for (const status of fighter.playerStatuses ?? []) {
        if (contributions.some(entry => entry.layer === 'player status' && entry.source === statusDefinition(status.id).name)) {
          effectsApplied[role].add(status.id);
        }
      }
    }
    for (const event of events) {
      if (event.layer === 'player status' && event.statusId) effectsApplied[event.role].add(event.statusId);
      if (event.gentleChant) effectsApplied[event.role].add('gentle-chant');
      if (event.type === 'timed_bounty') effectsApplied[event.role].add('bounty');
    }
    if (effectsApplied.invader.size + effectsApplied.defender.size > 1) totals.battlesWithMultipleStatusEffects++;
    if (effectsApplied.invader.size > 1 || effectsApplied.defender.size > 1) totals.battlesWithCombinedParticipantEffects++;
  }

  return { recordLog, verify, recordBattle, totals };
}

export function createMatchAudit(cards, { twoSpellPhases = false, postMovementActions = false,
  auditParticipantStatuses = false } = {}) {
  const stats = { player: metrics(), rival: metrics() };
  const spells = twoSpellPhases ? { player: spellMetrics(), rival: spellMetrics() } : null;
  const postMovement = postMovementActions ? { player: postMovementMetrics(), rival: postMovementMetrics() } : null;
  const statusAudit = auditParticipantStatuses ? createParticipantStatusAudit() : null;
  const debts = new Map(), tolls = new Set(), encounters = new Set(), exchanges = new WeakSet();
  const pendingBattles = [];
  const pacing = { turns: 0, completedTurns: 0, laps: 0, tolls: 0, tollC: 0, dividendsC: 0, extraDieSelections: 0,
    summonActions: 0, spellActions: 0, territoryActions: 0, equipmentActions: 0, resonanceCasts: 0, resonanceGainC: 0 };
  const allowanceKeys = { summon: 'summonActions', spell: 'spellActions', territory: 'territoryActions', equipment: 'equipmentActions' };
  const spentAllowances = new Set();
  // Raise Land and Forge Giant can improve an already-vacant territory.
  const maxVacantLevel = Object.hasOwn(cards, 'card_243') ? 3 :
    CONFIG.territoryStartLevel + Number(Object.hasOwn(cards, 'card_361'));
  let occupiedTerritories = new Set();
  let logIndex = 0, battleIndex = 0, landingSerial = 0, turnActions = 0, turnLandings = 0, turnRolls = 0;
  let endings = 0, result, previousExchange, quickGrant, turnQuickActions = 0;
  let turnActor, turnDraws, turnBankrupt, firstSpellClosed, secondSpellClosed, firstExtra, secondExtra, lateLanding;
  let postBoardUsed, postSpellUsed, postPassed, firstOptionalAction;

  function recordPostMovementOrder() {
    const totals = postMovement[turnActor];
    if (postBoardUsed && postSpellUsed) totals[firstOptionalAction === 'board' ? 'boardBeforeSpell' : 'spellBeforeBoard']++;
    else totals[postBoardUsed ? 'boardOnly' : postSpellUsed ? 'spellOnly' : 'neither']++;
  }

  function observe(s) {
    const check = requireState;
    const phase40 = usesPhase40(s);
    check(Number.isInteger(s.round) && s.round >= 1 && s.round <= CONFIG.roundLimit, `Invalid round ${s.round}`);
    const zones = new Map();
    const add = (copy, zone) => {
      check(copy?.instanceId && Object.hasOwn(cards, copy.cardId), `Missing or unknown card in ${zone}`);
      check(!zones.has(copy.instanceId), `One copy (${copy.cardId}) occupies ${zones.get(copy.instanceId)} and ${zone}`);
      zones.set(copy.instanceId, zone);
    };
    for (const side of sides) {
      const p = s.participants[side];
      check(natural(p.crystals), `Invalid wallet for ${side}: ${p.crystals}`);
      check(Object.values(p.shares).every(natural), `Invalid share quantity for ${side}`);
      if (s.pendingDiscard?.actor === side) {
        const { drawId, resumePhase, subsequentDrawIds } = s.pendingDiscard;
        check(s.phase === PHASES.DRAW && typeof drawId === 'string' && drawId.length > 0, `Invalid discard choice for ${side}`);
        if (resumePhase) {
          check(p.hand.length > HAND_LIMIT && [PHASES.SPELL, PHASES.SECOND_SPELL, PHASES.POST_MOVE, PHASES.MOVE, PHASES.LANDING,
            PHASES.COMBAT, PHASES.END].includes(resumePhase),
            `Invalid card-effect overflow for ${side}`);
        } else if (subsequentDrawIds) {
          const decisions = [drawId, ...subsequentDrawIds];
          check(p.hand.length === HAND_LIMIT + decisions.length && decisions.length <= 2 && s.activeParticipant === side &&
            new Set(decisions).size === decisions.length && decisions.every(id => typeof id === 'string' && id.length > 0),
            `Invalid two-card turn-start overflow for ${side}`);
        } else {
          check(p.hand.length === HAND_LIMIT + 1 && s.activeParticipant === side && p.hand.some(c => c.instanceId === drawId),
            `Invalid turn-start overflow for ${side}`);
        }
      } else {
        check(p.hand.length <= HAND_LIMIT, `Invalid hand/overflow for ${side}`);
      }
      for (const zone of ['hand', 'drawPile', 'spent']) for (const copy of p[zone]) add(copy, `${side}.${zone}`);
    }
    const occupied = new Set();
    for (const space of MAP.spaces) {
      const t = s.territories[space.id];
      if (SPACE_TYPES[space.type].special) {
        check(!Object.hasOwn(s.territories, space.id), `Special space ${space.id} has territory state`);
        continue;
      }
      check(t && Number.isInteger(t.level) && t.level >= 1 && t.level <= 5 && t.baseValue === 100, `Invalid land at ${space.id}`);
      if (!t.creature) {
        check(t.owner === null && t.level <= maxVacantLevel, `Vacant land ${space.id} is owned or has an invalid level`);
        if (occupiedTerritories.has(space.id)) check(t.level === 1, `Vacated land ${space.id} retained its former level`);
        continue;
      }
      const { health, maxHealth, instance } = t.creature;
      check(sides.includes(t.owner) && cards[instance?.cardId]?.kind === 'creature', `Invalid occupant or owner at ${space.id}`);
      check(natural(health) && natural(maxHealth) && health > 0 && health <= maxHealth, `Invalid persistent Health at ${space.id}: ${health}/${maxHealth}`);
      occupied.add(space.id);
      add(instance, `territory ${space.id}`);
      const attachment = t.creature.attachment;
      if (attachment) {
        check(attachment.bearerId === instance.instanceId && sides.includes(attachment.owner) && natural(attachment.pricePaid),
          `Invalid equipment attachment at space ${space.id}`);
        add(attachment.instance, `attachment at ${space.id}`);
      }
    }
    occupiedTerritories = occupied;
    check(Object.keys(s.territories).length === 20, 'Expected exactly 20 ordinary territories');
    // A suspended battle keeps its defender on the reserved tile until settlement.
    // An already confirmed death in this encounter is ledger data, even while its
    // reserved occupant or fighter snapshot is still needed to resume combat.
    const encounter = s.combatEncounter;
    const confirmedDeaths = new Set();
    let invaderConfirmed = false;
    for (const death of s.creatureDeaths) {
      const { instance } = death;
      check(!confirmedDeaths.has(instance.instanceId), 'One copy appeared twice in the confirmed death ledger');
      confirmedDeaths.add(instance.instanceId);
      const role = encounter && ['invader', 'defender'].find(role => encounter[role].instanceId === instance.instanceId);
      if (role) {
        check(death.kind === encounter.kind && death.spaceId === encounter.spaceId && death.controller === encounter[role].controller,
          'Confirmed death does not belong to the reserved combatant');
      }
      if (role === 'invader') invaderConfirmed = true;
      if (role !== 'defender') add(instance, 'confirmed dead');
    }
    if (s.destructionCount !== undefined) {
      check(natural(s.destructionCount) && s.destructionCount <= s.creatureDeaths.length, 'Invalid shared creature-destruction count');
      check(s.destructionHistory.length === s.creatureDeaths.length, 'Destruction history lost or duplicated a death');
      for (const [index, entry] of s.destructionHistory.entries()) {
        const death = s.creatureDeaths[index];
        check(entry.instance === death.instance && entry.cardId === death.instance.cardId && entry.controller === death.controller &&
          entry.spaceId === death.spaceId && typeof entry.source?.kind === 'string' &&
          ['attack', 'health', 'maxHealth'].every(stat => natural(entry.previousStats?.[stat])),
        'Invalid creature-destruction provenance');
      }
    }
    // Defender is still deployed. The reserved invader and revealed loadouts are separate live zones;
    // sealed loadouts are still in hand, and result/history snapshots are not live zones.
    const battle = s.equipmentDecision?.battle ?? s.combatEncounter;
    if (battle) {
      if (!invaderConfirmed) add(battle.invader.instance, 'invading');
      check(zones.get(battle.defender.instance.instanceId) === `territory ${battle.spaceId}`, 'Reserved defender is not on its land');
      for (const fighter of [battle.invader, battle.defender]) {
        const items = fighter.combatItems ?? (fighter.equipment ? [fighter.equipment] : []);
        for (const item of items) add(item.instance, 'revealed equipment');
      }
      for (const { controller, instance } of battle.equipmentConsumedBeforeCombat ?? []) {
        check(zones.get(instance.instanceId) === `${controller}.spent`, 'Consumed equipment copy was not placed in its recorded spent zone');
      }
    }
    if (s.combatChoice) {
      const { controller, options, spaceId } = s.combatChoice;
      check(s.phase === PHASES.COMBAT_CHOICE && encounter?.spaceId === spaceId && sides.includes(controller) &&
        options.length >= 2 && new Set(options.map(option => option.id)).size === options.length,
      'Invalid suspended combat choice');
    }
    const waiting = s.pendingObligations ?? [];
    const obligations = s.tollObligation ? [s.tollObligation, ...waiting] : waiting;
    check(new Set(obligations.map(debt => debt.id)).size === obligations.length, 'An obligation appeared twice in the settlement queue');
    check(waiting.every(debt => debt.status === 'pending' && debt.paid === 0), 'A queued obligation was charged before settlement');
    for (const debt of obligations) {
      const prev = debts.get(debt.id);
      check(debt.id && debt.source?.name && debt.trigger?.kind && debt.continuation?.kind && debt.continuation?.phase &&
        sides.includes(debt.debtor) && (debt.creditor === null || sides.includes(debt.creditor)) &&
        Object.isFrozen(debt) && Object.isFrozen(debt.source) && Object.isFrozen(debt.trigger) && Object.isFrozen(debt.continuation) &&
        [debt.amount, debt.paid, debt.remaining].every(natural) && debt.amount === debt.paid + debt.remaining, 'Invalid obligation accounting');
      check(!prev || (prev.amount === debt.amount && prev.landingId === debt.landingId && prev.debtor === debt.debtor &&
        prev.creditor === debt.creditor && prev.source === debt.source && prev.trigger === debt.trigger && prev.continuation === debt.continuation &&
        debt.paid >= prev.paid && (prev.status !== 'paid' || debt === prev)), 'An obligation was repriced, reopened or charged twice');
      if (debt === s.tollObligation) check(debt.status === (debt.remaining ? 'pending' : 'paid'), 'Active obligation status disagrees with balance');
      debts.set(debt.id, debt);
    }
    if (s.exchangeVisit) {
      const { actor, spaceId } = s.exchangeVisit;
      check(actor === s.activeParticipant && [PHASES.MOVE, PHASES.SPELL_MOVE].includes(s.phase) && MAP.spaces[spaceId]?.type === 'exchange' &&
        s.participants[actor].position === spaceId, 'Exchange visit is detached from the active landing');
      check(s.exchangeVisit === previousExchange || !exchanges.has(s.exchangeVisit), 'A resolved Exchange visit reopened');
      exchanges.add(s.exchangeVisit);
    }
    previousExchange = s.exchangeVisit;
    const economy = deriveEconomy(s);
    for (const p of Object.values(economy.participants)) check([p.wallet, p.ownedValue, p.shareValue, p.totalPower].every(natural), 'Invalid derived Total Power');
    for (const t of Object.values(economy.territories)) check([t.value, t.toll].every(natural), 'Invalid derived land value or toll');
    check(Object.values(economy.market).every(m => natural(m.price) && m.price > 0), 'Invalid market price');

    for (; logIndex < s.log.length; logIndex++) {
      const entry = s.log[logIndex];
      statusAudit?.recordLog(entry);
      const { kind, text } = entry;
      const side = /^(Player|Rival)\b/.exec(text)?.[1].toLowerCase();
      const profile = stats[side];
      if (kind === 'turn') {
        pacing.turns++;
        spentAllowances.clear();
        check(!quickGrant, 'Turn changed with an unresolved Quick action');
        turnActions = turnLandings = turnRolls = turnQuickActions = 0;
        turnActor = /: (Player|Rival)'s turn begins\./.exec(text)?.[1].toLowerCase();
        turnDraws = 0;
        turnBankrupt = firstSpellClosed = secondSpellClosed = firstExtra = secondExtra = lateLanding = false;
        postBoardUsed = postSpellUsed = postPassed = false;
        firstOptionalAction = undefined;
      }
      if (kind === 'draw' && / drew a card /.test(text)) {
        const drawAllowance = postMovement ? 1 + Number(hasGlobalEffect(s, 'bounty')) : 2;
        check(side === turnActor && turnLandings === 0 && !firstSpellClosed && ++turnDraws <= drawAllowance,
          'Turn-start draw was repeated after the normal draw step');
      }
      if (kind === 'end') {
        pacing.completedTurns++;
        if (spells) {
          const settled = postMovement ? turnLandings === 1 && !quickGrant : secondSpellClosed;
          check(side === turnActor && (turnBankrupt || (firstSpellClosed && settled)),
            'Normal turn ended before both spell phases resolved');
          if (turnBankrupt && !secondSpellClosed) spells[side].bankruptcyShortenedTurns++;
        }
        if (postMovement) {
          recordPostMovementOrder();
          if (!postPassed && !turnBankrupt) postMovement[side].naturalEnds++;
        }
      }
      if (kind === 'roll' || entry.setupJump) {
        check(++turnRolls === 1 && !lateLanding && (!spells || (firstSpellClosed && !secondSpellClosed)),
          'Movement was repeated or committed outside the primary movement phase');
        if (entry.setupJump) {
          const { element, destination } = entry.setupJump;
          check(usesPlaytestRules(s) && s.territories[destination]?.element === element && !entry.selectedDice,
            'Setup Jump targeted an incorrect element or spent dice');
        } else if (phase40) {
          const { selectedDice } = entry;
          check([1, 2].includes(selectedDice?.length) && new Set(selectedDice.map(die => die.id)).size === selectedDice.length,
            'Movement committed an invalid set of dice');
          if (selectedDice.length === 2) pacing.extraDieSelections++;
        }
      }
      if (entry.spellEvent === 'cast' && entry.sourceCardId === 'card_410' && Number.isInteger(entry.spellGain)) {
        pacing.resonanceCasts++;
        pacing.resonanceGainC += entry.spellGain;
      }
      if (kind === 'income' && / completed lap \d+ at Base:/.test(text)) {
        pacing.laps++;
        pacing.dividendsC += Number(/Includes (\d+) C in share dividends/.exec(text)?.[1] ?? 0);
      }
      if (kind === 'land') {
        lateLanding = entry.spellPhase === PHASES.SECOND_SPELL;
        if (lateLanding) check(turnLandings === 1, 'Spell landing occurred before ordinary movement ended');
        else check(++turnLandings === 1, 'More than one ordinary landing settled in a turn');
        landingSerial++;
      }
      if (spells && (entry.spellEvent === 'cast' || entry.spellEvent === 'pass')) {
        const first = entry.spellPhase === PHASES.SPELL;
        check(side === entry.spellActor && side === turnActor && (first ? !firstSpellClosed && !turnLandings :
          entry.spellPhase === PHASES.SECOND_SPELL && firstSpellClosed && !secondSpellClosed && turnLandings === 1 && !quickGrant),
        'Spell cast or pass occurred outside its own phase');
        const phase = spells[side][first ? 'first' : 'second'];
        if (entry.spellEvent === 'pass') phase.passes++;
        else {
          if (postMovement && !first) {
            check(!postPassed && Boolean(entry.postMovementExtra) === secondExtra,
              'A spell was committed after forfeiting post-movement actions or without its recorded extra cast');
            postSpellUsed = true;
            firstOptionalAction ??= 'spell';
          }
          phase.casts++;
          if (first ? firstExtra : secondExtra) phase.extraCasts++;
          if (entry.spellMovement === 'participant') phase.participantMovements++;
          if (entry.spellMovement === 'creature') phase.creatureMovements++;
          if (entry.spellCombat) phase.combats++;
        }
        if (first) {
          firstExtra = Boolean(entry.spellExtra);
          firstSpellClosed = !firstExtra;
        } else {
          secondExtra = Boolean(entry.spellExtra);
          secondSpellClosed = !secondExtra;
        }
      }
      if (postMovement && entry.postMovementEvent === 'pass') {
        check(entry.actor === turnActor && turnLandings === 1 && !quickGrant && !postPassed,
          'Post-movement Pass was repeated or committed before landing decisions settled');
        postPassed = true;
        postMovement[entry.actor].passes++;
      }
      if (postMovement && entry.postMovementEvent === 'board') {
        const preMovementTerritory = phase40 && entry.turnAllowance === 'territory' && !turnLandings;
        check(entry.actor === turnActor && (turnLandings === 1 || preMovementTerritory) && !postPassed &&
          (phase40 || !postBoardUsed) && !entry.quickAction, 'Board action was committed outside the available allowance');
        if (!preMovementTerritory) {
          postBoardUsed = true;
          firstOptionalAction ??= 'board';
        }
      }
      const allowance = entry.turnAllowance ?? (entry.action === 'equipment-attached' ? 'equipment' : undefined);
      if (phase40 && allowance) {
        check(Object.hasOwn(allowanceKeys, allowance) && !spentAllowances.has(allowance) && (entry.actor ?? side) === turnActor && !postPassed,
          `Repeated or invalid ${allowance} allowance for ${turnActor}`);
        spentAllowances.add(allowance);
        pacing[allowanceKeys[allowance]]++;
      }
      const bankruptcy = kind === 'bankruptcy' && /went bankrupt/.test(text);
      if (kind === 'toll' || (bankruptcy && /went bankrupt at space \d+/.test(text))) {
        check(landingSerial > 0 && !tolls.has(landingSerial), `Landing ${landingSerial} charged more than once`);
        tolls.add(landingSerial);
        pacing.tolls++;
        const amount = bankruptcy ? /keeps (\d+) crystals/.exec(text) : /(\d+) crystals (?:in toll|paid in total)/.exec(text);
        pacing.tollC += Number(amount?.[1] ?? 0);
      }
      if (bankruptcy) {
        profile.bankruptcies++;
        if (side === turnActor) turnBankrupt = true;
      }
      if (kind === 'summon') profile.summons++;
      if (kind === 'command' && / improved space /.test(text)) profile.improvements++;
      const invasion = kind === 'combat' && (/^(?:Player|Rival) invaded space /.test(text) ? 'landingInvasions' :
        /^(?:Player|Rival) (?:sent|activated) .+ to invade space /.test(text) ? 'movementInvasions' : null);
      if (invasion) {
        profile[invasion]++;
        if (spells && lateLanding && invasion === 'landingInvasions') spells[side].second.combats++;
        pendingBattles.push({ side, invasion });
      }
      if (entry.spellCombat) {
        const { controller, instanceId } = entry.spellCombat;
        const invader = stats[controller];
        invader.spellInvasions = (invader.spellInvasions ?? 0) + 1;
        pendingBattles.push({ side: controller, invasion: 'spellInvasions', spellInstanceId: instanceId });
      }
      if (entry.quickActionEvent === 'granted') {
        turnQuickActions++;
        check(!quickGrant && (phase40 || (turnQuickActions === 1 && turnActions === 1)) && sides.includes(entry.actor),
          'Quick action was granted without a normal board action or granted more than once');
        quickGrant = entry;
      }
      if (entry.quickAction || entry.quickActionEvent === 'declined' || entry.quickActionEvent === 'cancelled') {
        check(quickGrant && ['actor', 'spaceId', 'instanceId'].every(field => entry[field] === quickGrant[field]),
          'Quick action was resolved twice or without a matching grant');
        check(!entry.quickAction || kind === 'command' || invasion === 'movementInvasions', 'Invalid Quick command commitment');
        quickGrant = undefined;
      }
      if (!entry.quickAction && (kind === 'command' || kind === 'summon' || invasion)) {
        turnActions++;
        check(phase40 || turnActions === 1, 'More than one board action committed in a turn');
      }
      if (kind === 'spell' && /^(?:Player|Rival) cast /.test(text)) profile.spells++;
      if (kind === 'liquidation') profile.liquidations++;
      if (kind === 'exchange' && / (?:bought|sold) /.test(text)) profile.trades++;
      if (kind === 'system' && / · (?:base-victory|round-limit|concession)\.$/.test(text)) endings++;
    }
    statusAudit?.verify(s.participants);
    if (s.activeParticipant && !phase40) check(Boolean(turnActions) === s.boardActionUsed,
      'Board action flag disagrees with committed action ledger');
    if (s.activeParticipant && phase40) {
      check(Object.keys(allowanceKeys).every(key => Boolean(s.turnAllowances?.[key]) === spentAllowances.has(key)),
        'Phase 40 action allowances disagree with the committed action ledger');
    }
    if (postMovement && s.activeParticipant) {
      check(s.postMovementSpellUsed === postSpellUsed && s.postMovementExtraCast === secondExtra && s.postMovementPassed === postPassed,
        'Post-movement entitlement flags disagree with committed action ledger');
    }
    check(Boolean(s.quickAction) === Boolean(quickGrant) && (!quickGrant ||
      ['actor', 'spaceId', 'instanceId'].every(field => s.quickAction[field] === quickGrant[field])),
    'Pending Quick action disagrees with committed action ledger');
    for (; battleIndex < s.battleHistory.length; battleIndex++) {
      const record = s.battleHistory[battleIndex];
      statusAudit?.recordBattle(record);
      const committed = pendingBattles.shift();
      const encounter = s.combatResult?.encounter;
      check(committed && !encounters.has(encounter) && encounter && s.combatResult.record === record &&
        committed.side === record.fighters.invader.controller && (committed.invasion === 'landingInvasions') === (record.kind === 'landing_invasion') &&
        committed.spellInstanceId === record.spellCombat?.instanceId,
        'Battle settled twice or without a matching committed invasion');
      encounters.add(encounter);
      check([record.activationCost, record.deploymentCost].every(natural), 'Invalid invasion cost');
      for (const payment of record.events.filter(e => e.type === 'landing_toll' || e.type === 'combat_obligation')) {
        const amount = payment.type === 'landing_toll' ? payment.amount : payment.obligation.amount;
        check((payment.type !== 'landing_toll' || record.kind === 'landing_invasion') &&
          [amount, payment.paid, payment.remaining, payment.forgiven ?? 0].every(natural) &&
          amount === payment.paid + payment.remaining + (payment.forgiven ?? 0), 'Invalid combat obligation settlement');
      }
      if (record.events.find(e => e.type === 'settlement')?.outcome === 'captured') stats[committed.side].captures++;
      const revealed = record.events.find(e => e.type === 'equipment_reveal');
      for (const { controller, cost } of revealed.equipmentCommitments ?? []) {
        check(natural(cost), 'Non-integer or negative equipment cost');
        stats[controller].equipment++;
      }
    }
    if (s.matchResult) {
      check(!result || s.matchResult === result, 'Match result replaced');
      if (postMovement && !result) {
        check(!s.pendingDiscard && !s.movement && !s.exchangeVisit && !s.quickAction && !s.spellLanding &&
          !s.equipmentDecision && !s.combatEncounter && !s.combatChoice && !s.combatResult &&
          !s.tollObligation && !s.pendingObligations?.length && !s.obligationSettlement,
        'Match ended with an unresolved mandatory decision or continuation');
        // A Base win can terminate the active turn without logging a handoff.
        if (s.matchResult.reason === 'base-victory') recordPostMovementOrder();
      }
      result = s.matchResult;
      check(endings === 1 && Object.isFrozen(result) && result.matchId === s.matchId && s.phase === PHASES.FINISHED &&
        s.activeParticipant === null && result.finalRound === s.round && !pendingBattles.length, 'Invalid or repeated match commitment');
      for (const side of sides) for (const field of ['wallet', 'ownedValue', 'shareValue', 'totalPower']) {
        check(result.participants[side][field] === economy.participants[side][field], `Result ${side}.${field} does not equal settled economy`);
      }
      const { player, rival } = result.participants;
      if (result.reason === 'round-limit') {
        const expected = player.totalPower === rival.totalPower ? null : player.totalPower > rival.totalPower ? 'player' : 'rival';
        check(result.finalRound === CONFIG.roundLimit && pacing.completedTurns === CONFIG.roundLimit * 2 && result.winner === expected, 'Incorrect round-limit outcome');
      } else {
        const winner = result.winner;
        check(result.reason === 'base-victory' && sides.includes(winner) && result.participants[winner].totalPower >= victoryTarget(s) &&
          s.participants[winner].position === 0, 'Incorrect Base outcome (simulation never concedes)');
      }
    } else check(!endings && !result, 'Result ledger disagrees with live match');
  }
  return { observe, stats, spells, postMovement, pacing, participantStatuses: statusAudit?.totals,
    get completedRounds() { return Math.floor(pacing.completedTurns / 2); } };
}

const layoutOf = territories => Object.fromEntries(Object.entries(territories).map(([id, tile]) => [id, tile.element]));
const countElements = layout => Object.fromEntries(SHARE_ELEMENTS.map(element => [element,
  Object.values(layout).filter(value => value === element).length]));
const same = (before, after) => JSON.stringify(before) === JSON.stringify(after);

export function createRandomizedAudit() {
  const check = requireState;
  const choices = [];
  const coverage = {};
  const fixed = Object.fromEntries(MAP.spaces.filter(({ type }) => !SPACE_TYPES[type].special)
    .map(({ id, type }) => [id, SPACE_TYPES[type].label]));
  const count = (label, amount = 1) => { coverage[label] = (coverage[label] ?? 0) + amount; };
  let initialLayout, finalLayout, first, previousBoard, phase40, logIndex = 0, battleIndex = 0, launched = false;
  const obligations = new Set();

  function recordStart(initial, state) {
    phase40 = usesPhase40(state);
    initialLayout = layoutOf(state.territories);
    finalLayout = initialLayout;
    check(initial.status === 'awaiting-coin' && same(Object.keys(initialLayout), Object.keys(fixed)) &&
      Object.values(countElements(initialLayout)).every(value => value === 5), 'Invalid initial randomized circuit');
    for (const tile of Object.values(state.territories)) {
      check(tile.owner === null && tile.creature === null && !tile.status && tile.level === CONFIG.territoryStartLevel &&
        tile.baseValue === CONFIG.territoryBaseValue, 'Randomized tile differs from ordinary starting properties');
    }
  }

  function recordCoin(setup) {
    first = setup.firstParticipant;
    check(sides.includes(first) && setup.turnOrder[0] === first && setup.actor === setup.turnOrder[1] &&
      same(setup.placementOrder, setup.turnOrder.toReversed()), 'Incorrect reverse token placement order');
  }

  function recordToken(before, { setup, outcome }) {
    const layout = layoutOf(setup.territories);
    const token = before.legalTokens.find(({ id }) => id === outcome.tokenId);
    const nextActor = before.placementOrder[choices.length + 1] ?? null;
    check(token && outcome.actor === before.actor && setup.entitlements[outcome.actor] === 0 && setup.actor === nextActor &&
      setup.status === (nextActor ? 'placing-tokens' : 'ready'), 'Token commitment did not advance exactly one legal placement');
    if (token.element) {
      const changed = Object.keys(layout).filter(id => layout[id] !== finalLayout[id]);
      const { spaceId, from, to } = outcome.conversion;
      check(changed.length === 1 && Number(changed[0]) === spaceId && finalLayout[spaceId] === from &&
        layout[spaceId] === to && to === token.element && from !== before.protectedElement, 'Invalid committed conversion or protected source');
    } else if (token.id === 'reroll') {
      check(choices.length === 1 && same(countElements(layout), countElements(finalLayout)), 'Reroll changed the element distribution');
    } else if (token.id === 'd4' || token.jumpElement) {
      check(phase40 && !outcome.bonus && same(layout, finalLayout), 'The movement token changed the board or wallet');
    } else {
      check(token.id === 'skip' && outcome.bonus === 50 && same(layout, finalLayout), 'Skip changed the circuit or granted an incorrect bonus');
    }
    choices.push(outcome);
    finalLayout = layout;
  }

  function observePending(state, { matchSamples, shuffleSamples, queued }) {
    check(!matchSamples && !shuffleSamples && !queued && !state.matchResult && state.activeParticipant === null &&
      !state.log.some(({ kind }) => kind === 'turn' || kind === 'draw'), 'Setup started gameplay, shuffled a deck, or scheduled the Rival');
    for (const participant of Object.values(state.participants)) {
      check(!participant.hand.length && !participant.drawPile.length && participant.crystals === CONFIG.startingCrystals,
        'Setup dealt cards or modified a wallet before finalization');
    }
  }

  function observe(state) {
    if (!launched) {
      launched = true;
      const market = deriveShareMarket(state);
      const counts = countElements(finalLayout);
      check(choices.length === 2 && state.round === 1 && state.activeParticipant === first && state.turnOrder[0] === first &&
        same(layoutOf(state.territories), finalLayout), 'Finalization changed the board or the committed first turn');
      for (const side of sides) {
        const { crystals, hand, drawPile, diceBag, setupJumpElement } = state.participants[side];
        const choice = choices.find(({ actor }) => actor === side);
        const bonus = choice?.bonus ?? 0;
        check(crystals === CONFIG.startingCrystals + bonus && hand.length === 4 + Number(side === first) &&
          hand.length + drawPile.length === 50, 'Incorrect opening hand, normal turn draw, or starting wallet');
        if (phase40) {
          const recipe = choice?.tokenId === 'd4' ? [6, 6, 6, 4] : [6, 6, 6];
          check(same(diceBag?.recipe, recipe) && same(diceBag?.dice.map(die => die.sides), recipe) &&
            diceBag.dice.every(die => !die.temporary && die.faceMin === 1 && die.value >= 1 && die.value <= die.sides),
            'Incorrect recurring dice after setup');
        }
        check(setupJumpElement === SETUP_TOKENS[choice?.tokenId]?.jumpElement, 'Jump did not belong to its chooser');
      }
      check(SHARE_ELEMENTS.every(element => market[element].price === 10 + (phase40 ? 0 : counts[element])),
        'Incorrect prices on the final circuit');
    }
    for (const obligation of [...state.pendingObligations, state.tollObligation].filter(Boolean)) {
      if (obligations.has(obligation.id)) continue;
      obligations.add(obligation.id);
      count('observedObligations');
    }
    if (logIndex < state.log.length) {
      const board = JSON.stringify(Object.values(state.territories));
      for (; logIndex < state.log.length; logIndex++) {
        const { kind, text, transformations, transformation, setupJump } = state.log[logIndex];
        if (kind === 'roll') count('movementRolls');
        if (setupJump) count('setupJumps');
        if (kind === 'toll') count('tollsSettled');
        if (kind === 'income' && / reached Checkpoint [AB]:/.test(text)) count('checkpoints');
        if (kind === 'income' && / completed lap \d+ at Base:/.test(text)) count('completedLaps');
        if (kind === 'exchange') count('exchangeVisits');
        if (kind === 'spell' && / cast /.test(text) && previousBoard && previousBoard !== board) count('boardChangingSpells');
        if (transformations?.length || transformation) count('permanentTransformations', transformations?.length ?? 1);
        if (kind !== 'summon') continue;
        const [, id, element] = / on space (\d+) \((Fire|Water|Earth|Air)\)/.exec(text) ?? [];
        check(SHARE_ELEMENTS.includes(element) && state.territories[id].element === element, 'Deployment recorded stale terrain');
        count(`summonsOn${element}`);
        if (element !== fixed[id]) count('summonsOnChangedTerrain');
      }
      previousBoard = board;
    }
    for (; battleIndex < state.battleHistory.length; battleIndex++) {
      const record = state.battleHistory[battleIndex];
      const settlement = record.events.find(({ type }) => type === 'settlement');
      check(settlement.terrain === state.territories[record.spaceId].element, 'Combat settlement recorded stale terrain');
      count('battles');
      if (record.movement?.path?.length === 1 || record.originId !== null &&
          creatureNeighbors(record.originId).includes(record.spaceId)) count('adjacentInvasions');
      if (Object.values(record.fighters).some(fighter => fighter.adjacencyAttack > 0)) count('battlesWithAdjacencyAttack');
      if (Object.values(record.fighters).some(fighter => fighter.terrainBonusHealth > 0)) count('terrainHealthBonuses');
      if (record.events.some(({ type }) => type === 'temporary_transformation')) count('battlesWithTemporaryForms');
    }
  }

  return { recordStart, recordCoin, recordToken, observePending, observe,
    get summary() { return { first, choices, initialLayout, finalLayout, coverage }; } };
}
