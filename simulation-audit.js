// Development-only observer. Match state remains owned by the production session.
import { MAP, SPACE_TYPES, CONFIG } from './config.js';
import { PHASES, HAND_LIMIT } from './rules.js';
import { deriveEconomy } from './economy.js';

export function requireState(condition, message) {
  if (!condition) throw new Error(message);
}

const sides = ['player', 'rival'];
const natural = n => Number.isSafeInteger(n) && n >= 0;
const metrics = () => ({ summons: 0, improvements: 0, landingInvasions: 0, movementInvasions: 0,
  captures: 0, equipment: 0, spells: 0, liquidations: 0, bankruptcies: 0, trades: 0 });

export function createMatchAudit(cards) {
  const stats = { player: metrics(), rival: metrics() };
  const debts = new Map(), tolls = new Set(), encounters = new Set(), exchanges = new WeakSet();
  const pendingBattles = [];
  // Raise Land and Forge Giant can improve an already-vacant territory.
  const maxVacantLevel = Object.hasOwn(cards, 'card_243') ? 3 :
    CONFIG.territoryStartLevel + Number(Object.hasOwn(cards, 'card_361'));
  let occupiedTerritories = new Set();
  let logIndex = 0, battleIndex = 0, landingSerial = 0, turnActions = 0, turnLandings = 0, turnRolls = 0;
  let turnsEnded = 0, endings = 0, result, previousExchange, quickGrant, turnQuickActions = 0;

  function observe(s) {
    const check = requireState;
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
          check(p.hand.length > HAND_LIMIT && [PHASES.SPELL, PHASES.MOVE, PHASES.LANDING, PHASES.COMBAT].includes(resumePhase),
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
      for (const f of [battle.invader, battle.defender]) if (f.equipment) add(f.equipment.instance, 'revealed equipment');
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
      check(actor === s.activeParticipant && s.phase === PHASES.MOVE && MAP.spaces[spaceId]?.type === 'exchange' &&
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
      const { kind, text } = entry;
      const side = /^(Player|Rival)\b/.exec(text)?.[1].toLowerCase();
      const profile = stats[side];
      if (kind === 'turn') {
        check(!quickGrant, 'Turn changed with an unresolved Quick action');
        turnActions = turnLandings = turnRolls = turnQuickActions = 0;
      }
      if (kind === 'end') turnsEnded++;
      if (kind === 'roll') check(++turnRolls === 1, 'More than one roll committed in a turn');
      if (kind === 'land') {
        check(++turnLandings === 1, 'More than one landing settled in a turn');
        landingSerial++;
      }
      const bankruptcy = kind === 'bankruptcy' && /went bankrupt/.test(text);
      if (kind === 'toll' || (bankruptcy && /went bankrupt at space \d+/.test(text))) {
        check(landingSerial > 0 && !tolls.has(landingSerial), `Landing ${landingSerial} charged more than once`);
        tolls.add(landingSerial);
      }
      if (bankruptcy) profile.bankruptcies++;
      if (kind === 'summon') profile.summons++;
      if (kind === 'command' && / improved space /.test(text)) profile.improvements++;
      const invasion = kind === 'combat' && (/^(?:Player|Rival) invaded space /.test(text) ? 'landingInvasions' :
        /^(?:Player|Rival) (?:sent|activated) .+ to invade space /.test(text) ? 'movementInvasions' : null);
      if (invasion) { profile[invasion]++; pendingBattles.push({ side, invasion }); }
      if (entry.spellCombat) {
        const { controller, instanceId } = entry.spellCombat;
        const invader = stats[controller];
        invader.spellInvasions = (invader.spellInvasions ?? 0) + 1;
        pendingBattles.push({ side: controller, invasion: 'spellInvasions', spellInstanceId: instanceId });
      }
      if (entry.quickActionEvent === 'granted') {
        check(!quickGrant && ++turnQuickActions === 1 && turnActions === 1 && sides.includes(entry.actor),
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
        check(++turnActions === 1, 'More than one board action committed in a turn');
      }
      if (kind === 'spell' && /^(?:Player|Rival) cast /.test(text)) profile.spells++;
      if (kind === 'liquidation') profile.liquidations++;
      if (kind === 'exchange' && / (?:bought|sold) /.test(text)) profile.trades++;
      if (kind === 'system' && / · (?:base-victory|round-limit|concession)\.$/.test(text)) endings++;
    }
    if (s.activeParticipant) check(Boolean(turnActions) === s.boardActionUsed,
      'Board action flag disagrees with committed action ledger');
    check(Boolean(s.quickAction) === Boolean(quickGrant) && (!quickGrant ||
      ['actor', 'spaceId', 'instanceId'].every(field => s.quickAction[field] === quickGrant[field])),
    'Pending Quick action disagrees with committed action ledger');
    for (; battleIndex < s.battleHistory.length; battleIndex++) {
      const record = s.battleHistory[battleIndex];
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
      result = s.matchResult;
      check(endings === 1 && Object.isFrozen(result) && result.matchId === s.matchId && s.phase === PHASES.FINISHED &&
        s.activeParticipant === null && result.finalRound === s.round && !pendingBattles.length, 'Invalid or repeated match commitment');
      for (const side of sides) for (const field of ['wallet', 'ownedValue', 'shareValue', 'totalPower']) {
        check(result.participants[side][field] === economy.participants[side][field], `Result ${side}.${field} does not equal settled economy`);
      }
      const { player, rival } = result.participants;
      if (result.reason === 'round-limit') {
        const expected = player.totalPower === rival.totalPower ? null : player.totalPower > rival.totalPower ? 'player' : 'rival';
        check(result.finalRound === CONFIG.roundLimit && turnsEnded === CONFIG.roundLimit * 2 && result.winner === expected, 'Incorrect round-limit outcome');
      } else {
        const winner = result.winner;
        check(result.reason === 'base-victory' && sides.includes(winner) && result.participants[winner].totalPower >= CONFIG.victoryTarget &&
          s.participants[winner].position === 0, 'Incorrect Base outcome (simulation never concedes)');
      }
    } else check(!endings && !result, 'Result ledger disagrees with live match');
  }
  return { observe, stats, get completedRounds() { return Math.floor(turnsEnded / 2); } };
}
