import { CONFIG, MAP } from './config.js';
import { deriveEconomy, territoryOwner } from './economy.js';
import { qualifyingShareDividend } from './shares.js';
import { movementRule } from './movement-status.js';
import { spellCanTargetAffinity, spellEffect } from './spell-effects.js';
import { ABILITY, INVASION, hasAbility, defenderTerrainHealth, combatTerritory, combatSetupOutcomes,
  equipmentReturnDestination, prepareCombat, resolveCombat } from './combat.js';
import { PHASES, checkSummon, commitSpell, summonCreature, executeTerritoryCommand, creatureNeighbors, traverse, processArrival } from './rules.js';
import { forkPublic } from './rival-public.js';
import { candidates, loadouts, R, P } from './rival-candidates.js';
import { quoteCardUseRequirements } from './card-use-requirements.js';

// Crystal-equivalent tuning, not legal restrictions or additional rules.
export const RIVAL_WEIGHTS = Object.freeze({
  reserve: 200, lowCash: .5, cashUse: .075, tollReturn: .74, rivalDenial: .65, territoryRisk: .30,
  defenderHealth: .65, defenseAffinity: 9, abilityGuard: 12, futureLapLand: 17, battleWorst: .72,
  cardUse: 7, lostCreature: 26, debtShortfall: .55, coveredDebt: .08, bankruptcy: 450,
  checkpoint: 9, vacancy: 24, commandAccess: 12, progress: 3, secondRoll: .46,
  objectiveBand: 600, objective: 130, objectiveDistance: 5,
  dividend: 1.5, earlyDividend: .35, illiquidity: .075, exchangeReserve: 1.45,
  strengthAttack: .45, strengthNeighbor: 7, guardAttack: .30, guardReference: 90, guardBand: 75,
  exposedRisk: 1.55, quietRisk: .75, commandFriction: 2, shatterDenial: 1.45,
  hand: Object.freeze({ unaffordable: .57, repeat: .62, lastCreature: 24,
    creatureBase: 12, creatureAttack: .45, creatureHealth: .34, expansion: 15, creatureCost: .10, invasion: 7,
    itemBase: 12, itemDefense: 18, itemOffense: 17, freeItem: 10,
    lapBase: 16, lapPerRound: 22, maxLapBonus: 100, heal: 17, injured: 18, bolt: 35, lethal: 24,
    shatter: 20, shatterTarget: 14, movement: 28, movementProgress: 12, movementCost: .12, fallback: 10,
  }),
});
const W = RIVAL_WEIGHTS;
const other = pid => pid === R ? P : R;
const mean = xs => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const clamp01 = value => Math.max(0, Math.min(1, value));
const baseDistance = position => (MAP.spaces.length - position) % MAP.spaces.length;
const liquidity = wallet => -W.lowCash * Math.max(0, W.reserve - wallet);

// Strategic signal only. Prompt 26 owns victory timing and match termination.
function objective(power, position) {
  return W.objective * clamp01((power - CONFIG.victoryTarget + W.objectiveBand) / W.objectiveBand) /
    (1 + baseDistance(position) / W.objectiveDistance);
}
function statusAtRoll(s, pid, status = s.participants[pid].status, offset = 0) {
  const expiry = status?.expiry;
  if (!expiry) return status;
  if (expiry.kind === 'next-roll') return offset ? null : status;
  const targetIndex = s.turnOrder.indexOf(pid), expiryIndex = s.turnOrder.indexOf(expiry.participant);
  const rollRound = s.round + Number(targetIndex < s.turnIndex) + offset;
  return expiry.round < rollRound || (expiry.round === rollRound && expiryIndex <= targetIndex) ? null : status;
}

function guard(t, id, cards, s) {
  const { creature: c, element, level, owner } = t, def = cards[c.instance.cardId];
  const terrainHealth = defenderTerrainHealth(def, element, level);
  const aid = creatureNeighbors(id).filter(i => territoryOwner(s, i) === owner).length;
  const ability = [ABILITY.FIRST_STRIKE, ABILITY.PHYSICAL_IMMUNITY, ABILITY.PHYSICAL_REDUCTION,
    ABILITY.CREATURE_ASSIST, ABILITY.REGENERATES].some(a => hasAbility(c.instance.cardId, a));
  const guardStrength = c.health + c.attack * W.strengthAttack + terrainHealth + (ability ? W.abilityGuard : 0) + aid * W.strengthNeighbor;
  return { strength: guardStrength, bonus: W.defenderHealth * c.health + W.guardAttack * c.attack +
    (terrainHealth ? W.defenseAffinity : 0) + (ability ? W.abilityGuard : 0) };
}
function boardValue(s, econ, cards) {
  const { rival: r, player: p } = econ.participants;
  let total = r.totalPower - W.rivalDenial * p.totalPower + liquidity(r.wallet) + W.cashUse * r.wallet +
    objective(r.totalPower, s.participants[R].position) - objective(p.totalPower, s.participants[P].position);
  for (const [key, land] of Object.entries(econ.territories)) {
    const id = Number(key), { strength, bonus } = guard(s.territories[id], id, cards, s);
    const enemy = s.participants[other(land.owner)];
    const steps = (id - enemy.position + MAP.spaces.length) % MAP.spaces.length;
    const exposed = movementRule(statusAtRoll(s, enemy.id)?.id).results.includes(steps) ||
      creatureNeighbors(id).some(i => territoryOwner(s, i) === enemy.id);
    // A durability proxy for long-term exposure, not a second combat system.
    const risk = W.territoryRisk * (exposed ? W.exposedRisk : W.quietRisk) * clamp01((W.guardReference - strength) / W.guardBand);
    const asset = W.futureLapLand + bonus + land.toll * W.tollReturn - land.value * risk;
    total += land.owner === R ? asset : -W.rivalDenial * asset;
  }
  return total;
}

function cashAfterToll(s, amount, economy) {
  const wallet = s.participants[R].crystals;
  const shortfall = Math.max(0, amount - wallet);
  const assets = economy.participants[R].ownedValue + economy.participants[R].shareValue;
  // Value the transfer itself plus illiquidity and the potential loss of assets.
  return -amount * (1 + W.rivalDenial) + liquidity(wallet - amount) - liquidity(wallet) - W.cashUse * amount -
    shortfall * W.debtShortfall - (shortfall > assets ? W.bankruptcy : 0);
}

function routeScore(s, pid, steps, cards, economy) {
  const simulated = forkPublic(s), p = simulated.participants[pid], before = p.crystals;
  const path = traverse(p.position, steps), end = path.at(-1);
  const land = simulated.territories[end], quote = economy.territories[end];
  for (const id of path) processArrival(simulated, pid, id);
  const toll = quote?.owner === other(pid) ? quote.toll : 0;
  const balance = p.crystals - toll;
  p.position = end;
  const landing = { ...simulated, activeParticipant: pid, phase: PHASES.LANDING, boardActionUsed: false,
    movement: null, combatResult: false, tollObligation: null };
  const claim = land && !land.creature && p.hand.some(copy => checkSummon(landing, pid, copy.instanceId, cards).ok);
  const global = ['base', 'checkpointA', 'checkpointB'].includes(MAP.spaces[end].type);
  const access = (global ? Object.keys(economy.territories).map(Number) : path).filter(id => {
    const t = simulated.territories[id];
    return t?.owner === pid && ((t.level < 5 && balance >= 100 * 2 ** (t.level - 1)) ||
      (!hasAbility(t.creature.instance.cardId, ABILITY.DEFENSIVE) && creatureNeighbors(id).some(n => simulated.territories[n] && !simulated.territories[n].creature)));
  }).length;
  const assets = economy.participants[pid].ownedValue + economy.participants[pid].shareValue;
  const score = balance - before - toll * W.rivalDenial - W.debtShortfall * Math.max(-balance, 0) -
    (-balance > assets ? W.bankruptcy : 0) + (Number(p.checkpoints.A) + Number(p.checkpoints.B)) * W.checkpoint + steps * W.progress +
    Number(Boolean(claim)) * W.vacancy + W.commandAccess * Math.min(3, access) + objective(assets + balance, end);
  p.crystals = Math.max(0, balance);
  return { score, simulated };
}

function routeExpectation(s, pid, status, cards, econ, duration) {
  const results = movementRule(statusAtRoll(s, pid, status ?? null)?.id).results;
  const second = movementRule(statusAtRoll(s, pid, status ?? null, 1)?.id).results;
  return mean(results.map(steps => {
    const { score, simulated } = routeScore(s, pid, steps, cards, econ);
    if (duration < 2) return score;
    return score + W.secondRoll * mean(second.map(n => routeScore(simulated, pid, n, cards, econ).score));
  }));
}

function cardValue(s, pid, copy, cards, econ) {
  const def = cards[copy.cardId];
  if (!def) return 0;
  const p = s.participants[pid], affordable = def.costCrystals <= p.crystals;
  const own = Object.entries(econ.territories).filter(([, land]) => land.owner === pid);
  const enemy = Object.entries(econ.territories).filter(([, land]) => land.owner === other(pid));
  let value;
  const H = W.hand;
  if (def.kind === 'creature') {
    const deployment = quoteCardUseRequirements(def.summonRequirements, p.hand, copy,
      element => econ.participants[pid].chains[element] ?? 0);
    const deployable = deployment.ok && Object.values(s.territories).some(t => !t.creature && !def.forbiddenTerrains.includes(t.element));
    value = H.creatureBase + H.creatureAttack * def.attack + H.creatureHealth * def.health +
      (deployable ? H.expansion : 0) - H.creatureCost * def.costCrystals;
    if (deployment.ok && enemy.length && !hasAbility(def.id, ABILITY.DEFENSIVE)) value += H.invasion;
  } else if (def.kind === 'item') {
    const suitable = handDef => handDef && !handDef.forbiddenEquipment.includes(def.itemType);
    const defense = own.some(([id]) => suitable(cards[s.territories[id].creature.instance.cardId]));
    const offense = enemy.length && p.hand.some(c => cards[c.cardId]?.kind === 'creature' &&
      !hasAbility(c.cardId, ABILITY.DEFENSIVE) && suitable(cards[c.cardId]));
    value = H.itemBase + Number(defense) * H.itemDefense + Number(Boolean(offense)) * H.itemOffense + (def.costCrystals === 0 ? H.freeItem : 0);
  } else {
    const spell = spellEffect(def.id);
    switch (spell?.effect) {
      case 'lap': value = H.lapBase + Math.min(H.maxLapBonus, p.lapsCompleted * H.lapPerRound); break;
      case 'heal': value = H.heal + (own.some(([id]) => s.territories[id].creature.health < s.territories[id].creature.maxHealth) ? H.injured : 0); break;
      case 'destroy':
      case 'bolt': {
        const lethal = enemy.some(([id]) => {
          const { instance, health } = s.territories[id].creature;
          return spellCanTargetAffinity(spell, cards[instance.cardId]) && (spell.effect === 'destroy' || health <= spell.amount);
        });
        value = H.bolt + (lethal ? H.lethal : 0);
        break;
      }
      case 'shatter': value = H.shatter + (s.participants[other(pid)].hand.some(c => cards[c.cardId]?.kind !== 'creature') ? H.shatterTarget : 0); break;
      case 'movement-status': value = H.movement + (p.checkpoints.A || p.checkpoints.B ? H.movementProgress : 0) - H.movementCost * def.costCrystals; break;
      default: value = H.fallback;
    }
  }
  const repeats = p.hand.filter(c => c.cardId === copy.cardId).length;
  const alternatives = p.hand.filter(c => cards[c.cardId]?.kind === def.kind).length;
  return value * (affordable ? 1 : H.unaffordable) / (1 + H.repeat * (repeats - 1)) + (alternatives === 1 && def.kind === 'creature' ? H.lastCreature : 0);
}

function spellScore(s, action, ctx) {
  const { economy, cards, baseline, routes } = ctx, { quote: q } = action;
  if (q.spell.family) {
    const outcomes = q.target.vacantSpaceIds ?? [undefined];
    return mean(outcomes.map(spaceId => directSpellScore(s, action, ctx, spaceId)));
  }
  const after = forkPublic(s);
  commitSpell(after, R, action.instanceId, action.targetId, cards);
  let benefit = boardValue(after, deriveEconomy(after), cards) - baseline - W.cardUse;
  if (q.effect === 'shatter') benefit += W.shatterDenial * cardValue(s, P, q.target.instance, cards, economy);
  if ((q.effect === 'bolt' || q.effect === 'destroy') && q.target.after === 0) {
    benefit += W.lostCreature * (q.target.controller === R ? -1 : W.rivalDenial);
  }
  if (q.status) {
    const pid = q.target.id, old = statusAtRoll(s, pid), status = q.status;
    const duration = old?.expiry?.kind === 'phase' || status.expiry.kind === 'phase' ? 2 : 1;
    function estimate(effect) {
      const key = `${pid}/${statusAtRoll(s, pid, effect ?? null)?.id}/${statusAtRoll(s, pid, effect ?? null, 1)?.id}/${duration}`;
      if (!routes.has(key)) routes.set(key, routeExpectation(s, pid, effect, cards, economy, duration));
      return routes.get(key);
    }
    benefit += (pid === R ? 1 : -W.rivalDenial) * (estimate(status) - estimate(old));
  }
  return benefit;
}

function directSpellScore(state, action, ctx, projectSpaceId) {
  const { quote, discardInstanceIds, instanceId, targetId } = action;
  const { economy, cards, baseline } = ctx;
  const after = forkPublic(state);
  const resolution = commitSpell(after, R, instanceId, targetId, cards, undefined, { project: true, projectSpaceId, discardInstanceIds,
    rng: () => { throw new Error('Rival projections cannot sample match randomness.'); } });
  if (!resolution.ok) return -Infinity;
  const nextEconomy = deriveEconomy(after);
  let value = boardValue(after, nextEconomy, cards) - baseline - W.cardUse;
  for (const id of [R, P]) {
    const previous = state.participants[id].hand;
    const current = after.participants[id].hand;
    const direction = id === R ? 1 : -W.rivalDenial;
    const removed = previous.filter(copy => copy.instanceId !== instanceId && !current.some(card => card.instanceId === copy.instanceId));
    const added = current.filter(copy => !previous.some(card => card.instanceId === copy.instanceId));
    value += direction * (added.reduce((sum, copy) => sum + cardValue(after, id, copy, cards, nextEconomy), 0) -
      removed.reduce((sum, copy) => sum + cardValue(state, id, copy, cards, economy), 0));
  }
  const result = resolution.effectResult;
  if (quote.spell.family === 'hand') {
    const owner = quote.target.controller ?? quote.target.destination.id;
    const recipient = after.participants[owner];
    const direction = owner === R ? 1 : -W.rivalDenial;
    const available = Math.max(0, 6 - recipient.hand.length);
    const drawValue = { creature: 41, item: 25, spell: 28 }[quote.target.kind] ?? 34;
    const overflow = Math.max(0, result.drawn - available);
    value += direction * (drawValue * (result.drawn - overflow * .65) + result.created * W.cardUse - result.replaced * 11);
    if (result.renewed) value += direction * Math.min(3, Math.max(0, 6 - state.participants[owner].drawCount)) * 6;
  }
  for (const { debtor, amount } of resolution.unpaid ?? []) {
    const assets = nextEconomy.participants[debtor];
    const expectedLoss = Math.min(amount, assets.ownedValue + assets.shareValue);
    value += (debtor === R ? -1 : W.rivalDenial) * expectedLoss;
  }
  return value;
}

// Build a matrix using only public legal replies. Redundant opposing copies are
// equivalent; our own exact instances are all checked. Cache shape by outcome
// and persistent Health, before charging the contemplated equipment.
export function equipmentPlan(s, battle, role, cards) {
  const enemyRole = role === 'invader' ? 'defender' : 'invader';
  const own = loadouts(s.participants[R], battle[role], cards);
  const replies = loadouts(s.participants[P], battle[enemyRole], cards, true);
  const wallet = s.participants[R].crystals, shapes = new Map();
  let best;
  for (const equipment of own) {
    const cost = equipment?.cost ?? 0, cash = wallet - cost;
    const funded = cost ? { ...s, participants: { ...s.participants, [R]: { ...s.participants[R], crystals: cash } } } : s;
    const equipmentCost = cost * (1 + W.cashUse) - liquidity(cash) + liquidity(wallet) +
      (equipment ? W.cardUse + (equipment.assist ? W.cardUse : 0) : 0);
    const values = replies.map(reply => {
      const loadout = { [role]: equipment, [enemyRole]: reply };
      let expected = 0;
      // Treat setup rolls as chance outcomes within each opponent choice.
      // The existing cautious reply weighting applies to the choices, not the draws.
      for (const { setupRolls, probability } of combatSetupOutcomes(battle, loadout)) {
        const fight = resolveCombat(prepareCombat(battle, loadout, { setupRolls }));
        const tile = combatTerritory(s.territories[battle.spaceId], fight);
        const key = `${tile.owner}/${tile.creature?.health}/${tile.creature?.maxHealth}/${tile.creature?.attack}`;
        if (!shapes.has(key)) {
          const after = { ...s, territories: { ...s.territories, [battle.spaceId]: tile } };
          const econ = deriveEconomy(after);
          shapes.set(key, { value: boardValue(after, econ, cards), economy: econ,
            toll: battle.kind === INVASION.LANDING && role === 'invader' && fight.defender.alive ? econ.territories[battle.spaceId].toll : 0 });
        }
        const shape = shapes.get(key);
        const loss = Number(!fight[role].alive) * W.lostCreature - Number(!fight[enemyRole].alive) * W.lostCreature * W.rivalDenial;
        const retreat = role === 'invader' && fight.invader.alive && fight.defender.alive;
        const recovery = retreat && s.participants[R].hand.length - Number(Boolean(equipment)) < 6 ? W.cardUse : 0;
        const tollEffect = shape.toll ? cashAfterToll(funded, shape.toll, shape.economy) : 0;
        const retained = equipmentReturnDestination(fight[role]);
        const itemRecovery = retained === 'hand' ? W.cardUse : retained === 'deck' ? W.cardUse / 2 : 0;
        expected += probability * (shape.value - loss + recovery + itemRecovery + tollEffect - equipmentCost);
      }
      return expected;
    });
    const score = mean(values) * (1 - W.battleWorst) + Math.min(...values) * W.battleWorst;
    if (!best || score > best.score) best = { instanceId: equipment?.instance.instanceId ?? null, score };
  }
  return best;
}

function dividendEdge(s, market) {
  return qualifyingShareDividend(s, R, market) - W.rivalDenial * qualifyingShareDividend(s, P, market);
}
function exchangeScore(s, q, ctx) {
  const r = s.participants[R];
  const after = { ...s, participants: { ...s.participants, [R]: { ...r, shares: { ...r.shares, [q.element]: q.quantityAfter } } } };
  const weight = W.dividend * (r.checkpoints.A || r.checkpoints.B ? 1 : W.earlyDividend);
  const security = wallet => -W.exchangeReserve * Math.max(0, ctx.reserve - wallet);
  // Shares are worth their quote in Power, but cash can deploy or pay tolls.
  return (dividendEdge(after, ctx.economy.market) - dividendEdge(s, ctx.economy.market)) * weight +
    security(q.walletAfter) - security(r.crystals) + (q.walletAfter - r.crystals) * W.illiquidity;
}
function debtScore(s, q, ctx) {
  const r = s.participants[R];
  const after = forkPublic(s);
  let assetLoss = 0;
  if (q.kind === 'sell') after.participants[R].shares[q.element] = q.quantityAfter;
  else {
    const tile = after.territories[q.spaceId];
    assetLoss = W.lostCreature + W.futureLapLand + ctx.economy.territories[q.spaceId].toll * W.tollReturn + q.collateralLoss;
    Object.assign(tile, { owner: null, creature: null, level: CONFIG.territoryStartLevel });
  }
  const nextEconomy = deriveEconomy(after);
  const { ownedValue, shareValue } = nextEconomy.participants[R];
  const uncovered = Math.max(0, q.remaining - shareValue);
  const cannotCover = uncovered > ownedValue; // Even all assets at current quotes could not settle it.
  return -assetLoss + W.dividend * (dividendEdge(after, nextEconomy.market) - dividendEdge(s, ctx.economy.market)) -
    uncovered * W.debtShortfall - (q.remaining - uncovered) * W.coveredDebt - (cannotCover || q.bankrupt ? W.bankruptcy : 0) +
    Math.min(q.excess, W.reserve - Math.min(W.reserve, r.crystals)) * W.cashUse;
}

function score(s, a, ctx) {
  const { economy, baseline, cards, discardValue } = ctx;
  switch (a.type) {
    case 'pass': return 0;
    case 'discard': return -cardValue(s, R, a, cards, economy);
    case 'spell': return spellScore(s, a, ctx);
    case 'toll': return cashAfterToll(s, a.toll, economy);
    case 'invade': {
      const after = forkPublic(s), r = after.participants[R];
      const removed = new Set([a.instanceId, ...(a.discardInstanceIds ?? [])]);
      r.crystals -= a.battle.cost;
      r.hand = r.hand.filter(copy => !removed.has(copy.instanceId));
      return equipmentPlan(after, a.battle, 'invader', cards).score - baseline - W.cardUse -
        discardCost(s.participants[R].hand, a.discardInstanceIds, discardValue);
    }
    case 'summon':
    case 'command': {
      const after = forkPublic(s);
      const applied = a.type === 'summon' ? summonCreature(after, R, a.instanceId, cards, a.discardInstanceIds) :
        executeTerritoryCommand(after, R, a.command, cards);
      if (!applied.ok) return -Infinity;
      const battle = a.quote?.battle;
      const value = battle ? equipmentPlan(after, battle, 'invader', cards).score : boardValue(after, a.quote?.after ?? deriveEconomy(after), cards);
      return value - baseline - (a.type === 'summon' ? W.cardUse : W.commandFriction) -
        discardCost(s.participants[R].hand, a.discardInstanceIds ?? a.command?.discardInstanceIds, discardValue);
    }
    case 'exchange': return exchangeScore(s, a.quote, ctx);
    case 'debt': return debtScore(s, a.quote, ctx);
    default: return -Infinity;
  }
}

function discardCost(hand, instanceIds, discardValue) {
  if (!instanceIds?.length) return 0;
  return hand.reduce((sum, copy) => sum + (instanceIds.includes(copy.instanceId) ? discardValue(copy) : 0), 0);
}

// Iterator lets the session yield between batches of candidate scores. There
// are no turn searches, hidden samples, unbounded sale loops or live callbacks.
export function* evaluateRival(s, kind, cards = {}, filter = () => true) {
  if (kind === 'equipment') {
    const decision = s.equipmentDecision;
    return decision?.actor === R ? equipmentPlan(s, decision.battle, decision.role, cards) : undefined;
  }
  const economy = deriveEconomy(s);
  const r = s.participants[R];
  const end = s.movement?.path.at(-1) ?? r.position;
  const toll = id => economy.territories[id]?.owner === P ? economy.territories[id].toll : 0;
  const future = movementRule(statusAtRoll(s, R)?.id).results.map(steps => toll(traverse(end, steps).at(-1)));
  const ctx = { cards, economy, baseline: boardValue(s, economy, cards), routes: new Map(),
    discardValue: copy => cardValue(s, R, copy, cards, economy),
    reserve: W.reserve + Math.max(toll(end), mean(future)) };
  let best;
  for (const a of candidates(s, kind, cards, ctx)) {
    if (filter(a)) {
      const value = score(s, a, ctx);
      if (!best || value > best.score + 1e-8) best = { ...a, score: value };
    }
    yield;
  }
  return best;
}

export function pickRival(s, kind, cards, filter) {
  const search = evaluateRival(s, kind, cards, filter);
  let step;
  do { step = search.next(); } while (!step.done);
  return step.value;
}
