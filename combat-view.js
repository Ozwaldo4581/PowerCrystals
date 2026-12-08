import { cardNode as node } from './card-detail.js';
import { cardRulesText } from './phase-40-card-text.js';
import { usesPhase40 } from './config.js';
import { checkInvasion, getLandingDecision, PHASES } from './rules.js';
import { ABILITY, getCreatureAbility, hasAbility, INITIATIVE, INVASION, combatEffectText } from './combat.js';
import { addsPhysicalToScroll, combatAttackBlockReason, combatEffectSuppressed, combatPredicateText, combatScroll, combatSuppressionSource,
  effectiveCreatureAbility } from './combat-abilities.js';
import { hitTransformationTargetId, survivingEquipmentTransformationTargetId } from './combat-followups.js';
import { combatReplacementDefinition } from './combat-replacements.js';
import { checkEquipment } from './equipment.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';
import { createDeploymentDiscardPicker } from './deployment-cost-view.js';
import { affinityLabel } from './affinities.js';
import { statusDefinition } from './shared-status.js';
import { enteringCombatStatus, equipmentSelectionBlockReason } from './status-rule-gates.js';
import { golemFusionTargetId } from './creature-transformations.js';

const initiativeName = rank => rank === INITIATIVE.FIRST ? 'First strike (+1)' :
  rank === INITIATIVE.LAST ? 'Last strike (−1)' : 'Ordinary (0)';
const signed = value => value < 0 ? `−${Math.abs(value)}` : `+${value}`;
const equipmentRank = item => item?.initiative ?? (item?.firstStrike ? INITIATIVE.FIRST : INITIATIVE.ORDINARY);
const bypassText = bypass => bypass === true ? 'Terrain bypass' : `Terrain bypass if ${combatPredicateText(bypass)}`;

function equipmentConflictEffect({ operation, categories, requiresEmptySlot }) {
  if (operation === 'destroy') return categories ? `Can destroy opposing equipment · ${categories.join(', ')}` :
    'Can destroy opposing equipment';
  if (operation === 'steal') return `Can steal opposing equipment${requiresEmptySlot ? ' when its own slot is empty' : ''}`;
  return 'Can give its equipment to the opponent and force them to use it';
}

function equipmentEffects(item, cardName, hostCardId, battle) {
  if (item.assist) {
    const fusion = golemFusionTargetId(hostCardId, equipmentCardId(item));
    return fusion ? `Can fuse into ${cardName(fusion)} if this assist stays equipped` :
      `Combat ATK +${item.attack} · Temporary HP +${item.health}`;
  }
  const criticalAffinities = item.scrollCriticalAffinities?.join(' or ');
  const scrollCritical = item.scrollCriticalWearerAffinities ? ' (×1.5 for non-Neutral wearers)' :
    criticalAffinities ? ` (×1.5 vs ${criticalAffinities})` : '';
  const rank = equipmentRank(item);
  const hitForm = hitTransformationTargetId(equipmentCardId(item));
  const wearerForm = survivingEquipmentTransformationTargetId(equipmentCardId(item));
  const revival = combatReplacementDefinition(equipmentCardId(item));
  return [
    item.attack && `Combat ATK ${signed(item.attack)}`,
    item.health && `Temporary HP ${signed(item.health)}`,
    rank === INITIATIVE.FIRST && 'First strike',
    rank === INITIATIVE.LAST && 'Last strike',
    item.attacksTwice && 'Attacks twice',
    item.scrollAttack != null && (addsPhysicalToScroll(battle, item) ?
      `Adds ${item.scrollAttack} scroll damage${scrollCritical} · Scroll damage bypasses terrain HP` :
      `Scroll ${item.scrollAttack}${scrollCritical} · Ignores terrain HP`),
    item.scrollStatus && `Applies ${statusDefinition(item.scrollStatus)?.name ?? item.scrollStatus} on a scroll connection`,
    item.scrollRelocation && `${item.scrollRelocation}% chance to relocate on a scroll connection`,
    item.hitStatus && `Applies ${statusDefinition(item.hitStatus)?.name ?? item.hitStatus} on a damaging physical hit`,
    hitForm && `Permanently transforms the opponent into ${cardName(hitForm)} on a damaging physical hit`,
    wearerForm && `Permanently transforms the surviving wearer into ${cardName(wearerForm)} after combat`,
    revival?.kind === 'board' && `Revives the defeated wearer as ${cardName(revival.cardId)}`,
    item.statModifiers?.some(modifier => modifier.changes.attack === 'set' && modifier.value === 0) && 'Combat ATK set to 0',
    item.temporaryFormId && `Becomes ${cardName(item.temporaryFormId)} during combat`,
    item.affinityOverride && `Becomes ${item.affinityOverride} during combat`,
    item.terrainBypass && bypassText(item.terrainBypass),
    item.scrollImmunity && 'Scroll immunity',
    item.scrollReflection && 'Reflects scroll attacks',
    item.bypassImmunity && 'Terrain-bypass immunity',
    item.physicalImmunityAll && 'Physical immunity',
    item.physicalCritical && `Physical Critical Hit if ${combatPredicateText(item.physicalCritical)}`,
    item.physicalImmunity && `Physical immunity if ${item.physicalImmunity.map(combatPredicateText).join(' or ')}`,
    item.physicalReflection && 'Reflects physical attacks',
    item.physicalHalfReflection && 'Reflects half of incoming physical damage (round down)',
    item.physicalReduction && 'Incoming physical damage halved (round down)',
    item.equipmentProtection && 'Protects this equipment against destruction, theft and displacement',
    item.returnToHand && 'Returns to hand if the wearer survives',
    ...(item.beforeCombatEquipment ?? []).map(equipmentConflictEffect),
  ].filter(Boolean).join(' · ');
}

function creatureEffects(cardId, cardName) {
  const critical = getCreatureAbility(cardId, ABILITY.CRITICAL_HIT);
  const immunity = getCreatureAbility(cardId, ABILITY.PHYSICAL_IMMUNITY);
  const physicalHalving = getCreatureAbility(cardId, ABILITY.OUTGOING_PHYSICAL_HALVING);
  const regenerates = getCreatureAbility(cardId, ABILITY.REGENERATES);
  const bypass = getCreatureAbility(cardId, ABILITY.TERRAIN_BYPASS);
  const absorption = getCreatureAbility(cardId, ABILITY.ABSORPTION);
  const reflection = getCreatureAbility(cardId, ABILITY.PHYSICAL_REFLECTION);
  const paidImmunity = getCreatureAbility(cardId, ABILITY.PAID_IMMUNITY);
  const hitForm = hitTransformationTargetId(cardId);
  const replacement = combatReplacementDefinition(cardId);
  const regenerationTerrain = regenerates?.exceptTerrain ? ` outside ${regenerates.exceptTerrain} territory` : '';
  return [
    critical && `Physical Critical Hit if ${combatPredicateText(critical)}`,
    physicalHalving && `Halves outgoing physical damage if ${combatPredicateText(physicalHalving)}`,
    immunity && `Physical immunity if ${combatPredicateText(immunity)}`,
    hasAbility(cardId, ABILITY.SCROLL_IMMUNITY) && 'Scroll immunity',
    hasAbility(cardId, ABILITY.SCROLL_REFLECTION) && 'Reflects scroll attacks',
    bypass && bypassText(bypass),
    hasAbility(cardId, ABILITY.BYPASS_IMMUNITY) && 'Terrain-bypass immunity',
    absorption && `Absorbs physical damage if ${combatPredicateText(absorption)}`,
    reflection && `Reflects physical damage if ${combatPredicateText(reflection)}`,
    hasAbility(cardId, ABILITY.PHYSICAL_HALF_REFLECTION) && 'Reflects half of incoming physical damage (round down)',
    paidImmunity && `Blocks physical damage for ${paidImmunity} C per point prevented`,
    hitForm && `Permanently transforms the opponent into ${cardName(hitForm)} on a damaging physical hit`,
    replacement?.kind === 'board' && `Revives as ${cardName(replacement.cardId)} on defeat`,
    replacement?.kind === 'hand' && 'Creates a fresh hand card on defeat',
    hasAbility(cardId, ABILITY.SCROLL_CRITICAL) && 'Scroll Critical Hit',
    hasAbility(cardId, ABILITY.PHYSICAL_REDUCTION) && 'Incoming physical damage halved (round down)',
    regenerates && `Regenerates persistent HP after combat if alive${regenerationTerrain}`,
    hasAbility(cardId, ABILITY.CREATURE_ASSIST) && 'Creature assist: a creature can fill the equipment slot',
    hasAbility(cardId, ABILITY.EQUIPMENT_PROTECTION) && 'Protects its equipment against destruction, theft and displacement',
    hasAbility(cardId, ABILITY.RETURN_EQUIPPED_ITEMS_TO_DECK) && 'Surviving wearer returns equipped items to its deck',
    ...(getCreatureAbility(cardId, ABILITY.BEFORE_COMBAT_EQUIPMENT) ?? []).map(equipmentConflictEffect),
  ].filter(Boolean);
}

const outcomeTitle = { captured: 'Territory Captured', retreat: 'Defender Holds', defended: 'Invader Defeated', vacant: 'Both Defeated' };
const roles = ['invader', 'defender'];
function battleOutcomeTitle({ outcome, health }) {
  if (outcome === 'defended' && health.invader.escaped) return 'Defender Holds';
  if (outcome === 'vacant' && roles.some(role => health[role].escaped)) return 'Territory Vacant';
  return outcomeTitle[outcome];
}
const roleName = role => role === 'invader' ? 'Invader' : 'Defender';
const equipmentIdentity = item => item?.instanceId ?? item?.instance?.instanceId;
const equipmentCardId = item => item?.cardId ?? item?.instance?.cardId;
const fighterItems = fighter => fighter?.combatItems ?? (fighter?.equipment ? [fighter.equipment] : []);
const conflictTitle = { destroy: 'Equipment Destruction', steal: 'Equipment Theft', gift: 'Forced Equipment Transfer' };
const eventTitle = { equipment_reveal: 'Equipment Reveal', prepare: 'Combat Stats Prepared', survival: 'Survival Result',
  before_combat_growth: 'Permanent Health Increase',
  permanent_transformation: 'Permanent Evolution',
  temporary_transformation: 'Temporary Transformation', temporary_reversion: 'Temporary Form Ends',
  combat_suppression: 'Effect-free Combat', global_effect_suppression: 'Combat Effect Blocked', attack_suppressed: 'Attack Suppressed',
  hit_effect: 'Successful Physical Hit', death_checkpoint: 'Destruction Confirmed', defeat_effect: 'On Defeat', victory_effect: 'On Victory',
  death_replacement: 'Creature Revived', defeat_hand_return: 'Fresh Hand Return', forced_hand_return: 'Forced Return',
  combat_relocation: 'Scroll Relocation',
  timed_bounty: 'Bounty',
  after_combat: 'After Combat', poison: 'Poison', hunger_curse: 'Hunger Curse',
  death_sentence: 'Death Sentence', creature_self_destruction: 'Creature Self-Destruction', equipment_self_destruction: 'Equipment Self-Destruction',
  regeneration: 'Regeneration', anti_regeneration: 'Anti-Regeneration', settlement: 'Territory Settlement',
  combat_obligation: 'Compulsory Combat Payment', landing_toll: 'Landing Toll' };
const bothAliveAtSetup = ({ health }) => roles.every(role => health[role].alive);

function reversionFighter(fighter, { from, to }) {
  return { ...fighter, ...to, foughtAs: from };
}

function transformedFighter(fighter, { from, to, currentFrom, currentTo, phase, combatDefinitionChanged }) {
  const transformed = { ...fighter, permanentAttack: to.attack, permanentCurrentHealth: to.health, permanentMaxHealth: to.maxHealth };
  if (combatDefinitionChanged === false) return transformed;
  const { cardId, cardName, affinities } = currentTo ?? to;
  const identity = { cardId, cardName, affinities };
  if (phase === 'after_combat') {
    if (!currentTo && fighter.equipment?.affinityOverride) identity.affinities = fighter.affinities;
    return reversionFighter(transformed, { from: currentFrom ?? from, to: identity });
  }
  return { ...transformed, ...identity };
}

function applyRecordedIdentity(fighters, event) {
  const { role, type } = event;
  if (type === 'permanent_transformation') fighters[role] = transformedFighter(fighters[role], event);
  if (type === 'temporary_reversion') fighters[role] = reversionFighter(fighters[role], event);
  if (type === 'combat_relocation') fighters[role] = { ...fighters[role], relocatedTo: event.destinationId, relocatedCreature: event.creature };
  if (type === 'death_replacement') {
    const { cardId, cardName, instanceId, affinities, attack, health, maxHealth } = event.replacement;
    fighters[role] = { cardId, cardName, instanceId, affinities, controller: event.controller, revived: true,
      permanentAttack: attack, permanentCurrentHealth: health, permanentMaxHealth: maxHealth, combatAttack: attack,
      adjacencyAttack: 0, terrainBonusHealth: 0, temporaryBonusHealth: 0, combatStatus: null, equipment: null };
  }
}

function resetBeforeDeath(events, index) {
  const strike = events[index];
  if (strike.type !== 'strike' || !strike.defeated) return false;
  for (let next = index + 1; next < events.length; next++) {
    const { type, phase, role } = events[next];
    if (type === 'strike' || (type === 'death_checkpoint' && role === strike.target)) break;
    if (type === 'forced_hand_return' && role === strike.target) return true;
    if (type === 'combat_relocation' && role === strike.target) return true;
    if (type === 'permanent_transformation' && phase === 'hit' && role === strike.target) return true;
  }
  return false;
}

function followupCue(event) {
  if (event.type === 'equipment_conflict') {
    if (event.outcome === 'destroyed' || event.displaced) return 'card_destroy';
    if (event.outcome === 'blocked') return 'combat_block';
    if (event.outcome === 'transferred') return 'equipment_reveal';
  }
  if (event.type === 'poison' || event.effect === 'base-damage') {
    return !event.lethal && (event.dealt ?? event.amount) > 0 ? 'combat_damage' : null;
  }
  if (event.type === 'hunger_curse' && event.count) return 'card_destroy';
  if ((event.type === 'defeat_hand_return' || event.type === 'forced_hand_return') && event.to === 'hand') return 'card_draw';
  if (event.effect === 'remove-matching-copies' && ((event.handRemovedCount ?? event.handRemoved.length) || event.pileRemoved)) return 'card_destroy';
  if (event.effect === 'redraw-hand') {
    if (event.drawnCount ?? event.drawn.length) return 'card_draw';
    if (event.discardedCount ?? event.discarded.length) return 'card_destroy';
  }
  if (event.effect === 'destroy-hand-card') return 'card_destroy';
  if (event.effect === 'draw') return 'card_draw';
  if (event.type === 'timed_bounty' || event.effect === 'crystals' || event.effect === 'crystal-gain' || event.effect === 'steal-crystals') return 'crystal_gain';
  if (event.effect === 'drain-health') return 'combat_regenerate';
  if (event.effect === 'territory-level' && event.to > event.from) return 'territory_upgrade';
  return null;
}

export function createCombatView(dialog, session, cardsById, {
  schedule = setTimeout, cancel = clearTimeout, reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  fastRival = () => false, sfx = () => {}, focusLanding, onConcede,
} = {}) {
  // Combat audio: voiced once per battle, in sync with presentation frames. Replays,
  // result review and manual dismissal stay silent.
  const voiced = new WeakSet();
  const presented = new WeakMap();
  const onlineVoiced = new Set();
  let onlineBattleId, onlineFrames = 0, skipRecoveredFrames = false;
  let wasCombat = false;
  const hasEquipment = fighters => roles.some(role => fighters.originalItems?.[role]?.length ??
    (fighters.originalEquipment ? fighters.originalEquipment[role] : fighterItems(fighters[role]).length));
  function strikeCues(event, run) {
    sfx(event.damageType !== 'physical' ? 'combat_scroll' : event.criticalHit ? 'combat_critical' : 'combat_attack');
    if (event.defeated) return;
    const follow = event.immunity || event.paidImmunity || event.reduction || event.absorbed || event.reflected ||
      event.scrollPayload?.reflected || event.scrollPayload?.outcome === 'blocked' ? 'combat_block' :
      event.dealt > 0 ? 'combat_damage' : null;
    if (follow) schedule(() => { if (playback === run || run.continued) sfx(follow); }, 200);
  }
  function settlementCue(outcome) {
    sfx(outcome === 'captured' ? 'territory_claim' : outcome === 'vacant' ? 'territory_loss' : 'combat_defend');
  }
  function eventCue(event, run) {
    switch (event.type) {
      case 'equipment_reveal': if (hasEquipment(event.fighters)) sfx('equipment_reveal'); break;
      case 'strike': strikeCues(event, run); break;
      case 'death_checkpoint': sfx('card_destroy'); break;
      case 'regeneration': sfx('combat_regenerate'); break;
      case 'settlement': settlementCue(event.outcome); break;
      case 'combat_obligation': if (event.paid > 0) sfx('crystal_loss'); break;
      case 'landing_toll': if (event.paid > 0 || event.amount > 0) sfx('crystal_loss'); break;
      default: {
        const cue = followupCue(event);
        if (cue) sfx(cue);
      }
    }
  }
  // Reduced-motion / fast Rival: no frames, so voice only the decisive moments.
  function summaryCues(events, audible = () => true) {
    if (!audible()) return;
    const settlement = events.find(event => event.type === 'settlement');
    const destroyed = events.some(event => event.type === 'death_checkpoint');
    const cues = new Set(events.map(followupCue).filter(Boolean));
    if (destroyed) {
      sfx('card_destroy');
      cues.delete('card_destroy');
    }
    let delay = destroyed ? 260 : 0;
    for (const cue of cues) {
      schedule(() => { if (audible()) sfx(cue); }, delay);
      delay += 180;
    }
    if (settlement) schedule(() => { if (audible()) settlementCue(settlement.outcome); }, delay);
  }
  const title = dialog.querySelector('#combat-title');
  const body = dialog.querySelector('.combat-body');
  const controls = dialog.querySelector('.combat-controls');
  const connectionNotice = node('p', '', 'combat-connection');
  connectionNotice.hidden = true;
  connectionNotice.setAttribute('role', 'status');
  controls.before(connectionNotice);
  const recoveryControls = dialog.querySelector('.command-buttons') ?? dialog;
  const reconnect = node('button', 'Reconnect', 'deck-control combat-reconnect');
  reconnect.type = 'button';
  reconnect.hidden = true;
  reconnect.onclick = () => session.reconnect?.();
  recoveryControls.append(reconnect);
  const concession = onConcede && node('button', 'Concede Match', 'deck-control combat-concede');
  if (concession) {
    concession.type = 'button';
    concession.hidden = true;
    concession.onclick = onConcede;
    recoveryControls.append(concession);
  }
  const gameplayControls = new Map();
  let renderingState, previousCatchUp = false;
  let current = null;
  let currentStage = null;
  let activeEncounter = null;
  let cancelPreview = null;
  const cardName = id => cardsById[id]?.name ?? id;
  const online = () => Boolean(renderingState?.localParticipant);
  const localActor = () => renderingState?.localParticipant ?? 'player';
  const actorName = id => online() ? (id === localActor() ? 'You' : 'Opponent') : (id === 'player' ? 'Player' : 'Rival');
  const canCommit = () => !online() || (renderingState.pvpConnected !== false && !renderingState.pvpInputBlocked);
  const acknowledged = () => online() && renderingState.combatAcknowledgements?.includes(localActor());

  function rememberFrames(encounter, count) {
    if (onlineBattleId) onlineFrames = count;
    else presented.set(encounter, count);
  }

  function displayedFrames(encounter) {
    return onlineBattleId ? onlineFrames : presented.get(encounter) ?? 0;
  }
  function appendBattleLocation(battle, level = battle.level) {
    const { movement, spellCombat, originId, spaceId, terrain, kind, activationCost } = battle;
    const destination = `Space ${spaceId} · ${terrain} · Level ${level}`;
    const path = originId == null ? destination : `Space ${originId} → ${destination}`;
    let location = destination;
    if (spellCombat) location = `${actorName(spellCombat.caster)} cast ${cardName(spellCombat.cardId)} · ${path}`;
    else if (kind === INVASION.MOVEMENT) {
      const source = activationCost ? `Activated movement invasion · ${activationCost} C paid` : 'Movement invasion';
      location = `${source} · ${path}`;
    }
    body.append(node('p', location, 'combat-context'));
    if (!movement?.retainsOrigin) return;
    const original = node('p', `The original Pollen Swarm stays at space ${movement.originId}. Its new copy is the invader.`, 'combat-context');
    original.dataset.originalInstance = movement.originalInstance.instanceId;
    original.dataset.movingInstance = movement.movingInstance.instanceId;
    body.append(original);
  }

  function effectFreeNotice(source) {
    if (!source) return;
    const name = source.kind === 'creature' ? cardName(source.cardId) : statusDefinition(source.statusId)?.name;
    body.append(node('p', `${name} suppresses combat effects for both sides. Any listed equipment cost is paid.`, 'combat-notice'));
  }

  function initiativeDetails(fighter, item) {
    const rank = fighter.initiative;
    const originalRank = fighter.intrinsicFirstStrike ? INITIATIVE.FIRST :
      effectiveCreatureAbility(fighter, ABILITY.LAST_STRIKE) ? INITIATIVE.LAST : INITIATIVE.ORDINARY;
    const itemRank = equipmentRank(item);
    const itemId = item?.cardId ?? item?.instance?.cardId;
    const sources = [];
    if (rank !== INITIATIVE.ORDINARY && originalRank === rank) sources.push(cardName(fighter.cardId));
    if (rank !== INITIATIVE.ORDINARY && itemRank === rank) sources.push(cardName(itemId));
    if (fighter.initiativeSource === 'defending-global') sources.push(cardName(fighter.initiativeSourceCardId) ?? 'Defending effect');
    if (fighter.initiativeSource === 'creature-status') sources.push('Creature status');
    if (fighter.initiativeSource === 'player-status') sources.push('Player status');
    const overrides = [originalRank && originalRank !== rank ? `${cardName(fighter.cardId)} ${initiativeName(originalRank)}` : '',
      itemRank && itemRank !== rank ? `${cardName(itemId)} ${initiativeName(itemRank)}` : ''].filter(Boolean);
    return `Initiative: ${initiativeName(rank)}${sources.length ? ` · ${sources.join(' + ')}` : ''}` +
      (overrides.length ? ` · Overrides ${overrides.join(' and ')}` : '');
  }

  function statModifiers(fighter) {
    const details = node('details', undefined, 'combat-stat-modifiers');
    const list = node('ul');
    for (const [label, contributions] of [['Attack', fighter.attackContributions], ['Health target', fighter.healthContributions]]) {
      for (const { layer, source, operation, before, value, after } of contributions ?? []) {
        const change = operation === 'set' ? `set to ${value}` : signed(value);
        list.append(node('li', `${label} · ${cardName(source) ?? layer} · ${before} → ${after} (${change})`));
      }
    }
    if (!list.children.length) return null;
    details.append(node('summary', 'Combat stat modifiers'), list);
    return details;
  }

  function setupRollText({ setupRandomness, setupRolls }) {
    return (setupRandomness ?? []).map(({ role, cardId, key, label, outcomes }) => {
      const source = `${roleName(role)} · ${cardName(cardId)}`;
      const description = label ?? `Possible rolls ${outcomes.join(', ')}`;
      if (!Object.hasOwn(setupRolls ?? {}, key)) return `${source} · ${description}.`;
      const outcome = setupRolls[key];
      const result = typeof outcome === 'boolean' ? (outcome ? 'effect applied' : 'effect skipped') : `rolled ${outcome}`;
      return `${source} · ${description} · ${result}.`;
    }).join(' ');
  }

  function button(label, action, primary = false) {
    const el = node('button', label, `deck-control${primary ? ' combat-primary' : ''}`);
    el.type = 'button';
    el.onclick = action;
    controls.append(el);
    return el;
  }

  function updateGameplayControls() {
    for (const [control, allowed] of gameplayControls) control.disabled = !canCommit() || !allowed();
    const disconnected = online() && renderingState.pvpConnected === false;
    const pending = online() && renderingState.pvpInputBlocked;
    const canReconnect = disconnected && renderingState.pvpCanReconnect;
    connectionNotice.hidden = !disconnected && !pending;
    connectionNotice.textContent = canReconnect ? 'Connection lost. Reconnect to continue combat.' :
      disconnected ? 'Waiting for both players to connect.' : pending ? 'Waiting for the current action.' : '';
    reconnect.hidden = !canReconnect;
    if (concession) concession.hidden = !online();
  }

  function gameplayControl(control, allowed = () => true) {
    gameplayControls.set(control, allowed);
    control.disabled = !canCommit() || !allowed();
    return control;
  }

  function commitButton(label, action, primary = false, allowed) {
    return gameplayControl(button(label, () => { if (canCommit()) action(); }, primary), allowed);
  }

  function screen(heading) {
    title.textContent = heading;
    body.replaceChildren();
    controls.replaceChildren();
    gameplayControls.clear();
    controls.classList.remove('combat-choice-actions');
    cancelPreview = null;
  }

  function healthBar(label, kind, value, max, text) {
    const row = node('div', undefined, `combat-pool ${kind}`);
    const header = node('div', undefined, 'combat-pool-label');
    header.append(node('span', label), node('strong', text));
    const bar = node('progress');
    bar.max = Math.max(1, max);
    bar.value = value;
    bar.setAttribute('aria-hidden', 'true');
    row.append(header, bar);
    return row;
  }

  function fighterCard(role, fighter, { revealed, prepared, health, hit, equipmentChange, originalEquipment, pendingDeath, settled, statusRecorded }) {
    const card = node('article', undefined, `combat-fighter ${role}${hit ? ' combat-hit' : ''}`);
    if (online()) card.dataset.side = fighter.controller === localActor() ? 'local' : 'opponent';
    if (equipmentChange) card.dataset.equipmentChange = equipmentChange;
    const identity = node('header', undefined, 'combat-identity');
    const portrait = node('div', undefined, 'combat-portrait');
    const affinity = affinityLabel(settled ? cardsById[fighter.cardId] ?? fighter : fighter);
    portrait.dataset.affinity = affinity;
    portrait.setAttribute('aria-hidden', 'true');
    // One reusable crest, tinted by affinity. No individual character art.
    portrait.innerHTML = '<svg viewBox="0 0 48 48" focusable="false"><path d="M24 2 43 13v21L24 46 5 34V13Z" fill="none" stroke="currentColor" opacity=".45"/><path d="m12 12 7 5h10l7-5-2 17-5 7H19l-5-7Z" fill="currentColor"/><path d="m17 23 5 2-4 2zm14 0-5 2 4 2z" fill="#172334"/><path d="m24 28 3 4h-6Z" fill="#172334"/></svg>';
    const name = node('div');
    name.append(node('span', `${roleName(role)} · ${actorName(fighter.controller)}`, 'combat-tag'),
      node('h3', cardName(fighter.cardId)), node('span', `${affinity} affinity`, 'combat-affinity'));
    if (fighter.foughtAs && fighter.foughtAs.cardId !== fighter.cardId) {
      name.append(node('span', `Fought as ${fighter.foughtAs.cardName}`, 'combat-affinity'));
    }
    const status = fighter.combatStatus;
    const cannotAttack = combatAttackBlockReason(fighter);
    if (status && (statusRecorded || ['paralysis', 'confusion', 'bare-knuckles'].includes(status.id)) && (!settled || health?.alive)) {
      const definition = statusDefinition(status.id);
      const indicator = node('span', definition.name, 'combat-status-label');
      indicator.dataset.combatStatus = status.id;
      const suppressed = fighter.combatEffectsDisabled && status.id !== 'bare-knuckles' &&
        (definition.classification === 'combat' || status.id === 'heavy-toll');
      indicator.title = suppressed ?
        'Combat effects from this status are suppressed in this battle.' : definition.effect;
      name.append(indicator);
    }
    identity.append(portrait, name);
    card.append(identity);
    const items = revealed ? fighterItems(fighter) : [];
    const stats = node('dl', undefined, 'combat-stats');
    const combatFighter = fighter.foughtAs ? { ...fighter, cardId: fighter.foughtAs.cardId } : fighter;
    const scroll = prepared && !fighter.revived && combatScroll(combatFighter);
    const strikeStat = scroll?.relocation ? ['Scroll payload', `${scroll.relocation}% relocation`] :
      scroll?.status ? ['Scroll payload', statusDefinition(scroll.status)?.name ?? scroll.status] :
      scroll ? [scroll.source === 'intrinsic' ? 'Intrinsic scroll damage' : 'Base scroll damage', scroll.attack] :
        ['Combat ATK', prepared ? fighter.combatAttack : '—'];
    const physicalStat = addsPhysicalToScroll(renderingState, scroll?.equipment) ? [['Combat ATK', fighter.combatAttack]] : [];
    const formStat = prepared && fighter.currentBaseAttack != null ? [['Form ATK', fighter.currentBaseAttack]] : [];
    for (const [label, value] of [['Permanent ATK', fighter.permanentAttack], ...formStat,
      ['Adjacency ATK', `+${fighter.adjacencyAttack}`], ['Terrain HP bonus', `+${fighter.terrainBonusHealth}`], ...physicalStat, strikeStat]) {
      const stat = node('div');
      stat.append(node('dt', label), node('dd', value));
      stats.append(stat);
    }
    card.append(stats);
    if (!revealed) {
      const { attachment } = fighter;
      if (attachment) card.append(node('p', `Carried: ${cardName(equipmentCardId(attachment))} · ${attachment.pricePaid} C prepaid`, 'combat-loadout'));
      card.append(node('p', attachment ? 'Fresh play: Sealed' : 'Equipment: Not revealed', 'combat-loadout'));
    } else if (items.length) {
      for (const item of items) {
        const category = item.assist ? 'Creature assist: ' : item.equipmentCreature ? 'Equipment creature: ' : '';
        const effects = fighter.combatEffectsDisabled ? 'Effects suppressed' :
          equipmentEffects(item, cardName, !prepared ? fighter.cardId : undefined, renderingState);
        const changed = originalEquipment !== undefined && equipmentIdentity(originalEquipment) !== equipmentIdentity(item);
        const cost = item.carried ? `${item.pricePaid} C prepaid` :
          (fighter.combatItems ? item.transferred : changed) ? '0 C transfer cost' : `${item.cost ?? 0} C`;
        const label = item.carried ? 'Carried: ' : fighter.combatItems && !category ? 'Battle play: ' : category;
        card.append(node('p', `${label}${cardName(equipmentCardId(item))} · ${cost}${effects ? ` · ${effects}` : ''}`, 'combat-loadout'));
      }
    } else {
      const changed = originalEquipment != null || fighter.revived;
      card.append(node('p', changed ? 'Equipment slot empty' : 'Equipment: Pass · 0 C', 'combat-loadout'));
    }
    if (cannotAttack) card.append(node('p', 'Paralysis prevents attacks and ordinary creature abilities.', 'combat-notice'));
    if (prepared && !fighter.revived) {
      const initiativeItem = items.find(item => equipmentRank(item) !== INITIATIVE.ORDINARY);
      card.append(node('p', initiativeDetails(combatFighter, fighter.combatEffectsDisabled ? null : initiativeItem), 'combat-modifiers'));
      if (!fighter.combatEffectsDisabled && fighter.playerStatuses?.some(status => status.id === 'gentle-chant')) {
        card.append(node('p', 'Gentle Chant halves outgoing damage', 'combat-modifiers'));
      }
      if (!cannotAttack && !fighter.combatEffectsDisabled && fighter.attackCount > 1) card.append(node('p', `${fighter.attackCount} consecutive strikes`, 'combat-modifiers'));
      const invasionBonus = role === 'invader' && effectiveCreatureAbility(combatFighter, ABILITY.INVASION_ATTACK);
      if (invasionBonus) card.append(node('p', `Invasion bonus: ${signed(invasionBonus)} combat ATK`, 'combat-modifiers'));
    }
    if (!combatEffectSuppressed(fighter, 'creature')) {
      for (const label of creatureEffects(combatFighter.cardId, cardName)) card.append(node('p', label, 'combat-modifiers'));
    }
    const persistent = fighter.relocatedCreature?.health ?? (prepared ?
      (health?.exposedBaseHealth ?? fighter.exposedBaseHealth ?? fighter.permanentCurrentHealth) : fighter.permanentCurrentHealth);
    const permanentMaxHealth = fighter.relocatedCreature?.maxHealth ?? fighter.permanentMaxHealth;
    const suppressed = prepared ? (health ? health.suppressedBaseHealth ?? 0 : fighter.suppressedBaseHealth ?? 0) : 0;
    const temporary = prepared ? (health?.temporaryBonusHealth ?? fighter.temporaryBonusHealth ?? 0) : 0;
    const terrain = health?.terrainBonusHealth ?? fighter.terrainBonusHealth;
    const pools = node('div', undefined, 'combat-pools');
    const layeredHealth = fighter.healthContributions?.some(entry => entry.layer !== 'equipment') ||
      temporary > (fighter.temporaryBonusHealth ?? 0);
    const temporaryLabel = layeredHealth || fighter.currentMaxHealth != null ? 'Temporary bonus Health' :
      items.some(item => item.assist) ? 'Assist Health' : 'Equipment Health';
    if (suppressed) pools.append(node('p', `${fighter.permanentCurrentHealth} / ${fighter.permanentMaxHealth} permanent Health before combat`, 'combat-health-total'));
    pools.append(healthBar(suppressed ? 'Exposed base Health' : 'Persistent Health', 'persistent', persistent, permanentMaxHealth, `${persistent} / ${permanentMaxHealth}`));
    if (suppressed) pools.append(healthBar('Suppressed Health', 'suppressed', suppressed, fighter.permanentMaxHealth, suppressed));
    pools.append(healthBar(temporaryLabel, 'temporary', temporary, Math.max(temporary, fighter.temporaryBonusHealth ?? 0), prepared ? temporary : '—'),
      healthBar('Terrain Health', 'terrain', terrain, fighter.terrainBonusHealth, terrain));
    if (prepared && !settled && (layeredHealth || suppressed || fighter.currentMaxHealth != null)) {
      pools.append(node('p', `Combat Health ${persistent + temporary + terrain}`, 'combat-health-total'));
    }
    card.append(pools);
    const modifiers = prepared && statModifiers(fighter);
    if (modifiers) card.append(modifiers);
    if (health?.escaped) {
      card.classList.add('combat-returned');
      const relocatedTo = health.relocatedTo ?? fighter.relocatedTo;
      if (relocatedTo != null) card.dataset.relocatedTo = relocatedTo;
      name.append(node('span', relocatedTo != null ? `Relocated to space ${relocatedTo}` : 'Returned from combat', 'combat-return-label'));
    } else if (pendingDeath) {
      name.append(node('span', ' · Zero Health', 'combat-affinity'));
    } else if (health?.alive === false) {
      card.classList.add('combat-defeated');
      name.append(node('span', ' · Defeated', 'combat-affinity'));
    }
    return card;
  }

  function matchup(fighters, { revealed = false, prepared = revealed, health, stats, statuses, effectFree, targets = [],
    originalEquipment, equipmentChanges, pendingDeaths, settled = false } = {}) {
    const row = node('div', undefined, 'combat-matchup');
    for (const role of roles) {
      const unresolved = fighters.unresolvedForms || (fighters.setupResolved === false && fighters.setupRandomness?.some(roll => roll.role === role));
      const fighter = { ...fighters[role], ...stats?.[role],
        combatStatus: statuses ? statuses[role] : enteringCombatStatus(fighters, role),
        combatEffectsDisabled: effectFree ?? fighters[role].combatEffectsDisabled };
      row.append(fighterCard(role, fighter, { revealed, prepared: prepared && !unresolved, health: health?.[role], hit: targets.includes(role),
        equipmentChange: equipmentChanges?.[role], originalEquipment: originalEquipment?.[role],
        pendingDeath: pendingDeaths?.has(role), settled, statusRecorded: Boolean(statuses) }));
    }
    body.append(row);
  }

  function showDecision(state, decision, reason) {
    screen('Enemy territory');
    const { territory, owner, landing, toll } = decision;
    const def = territory.creature, id = def.instance.cardId;
    body.append(node('p', `Space ${landing.spaceId} · ${territory.element} · Level ${territory.level} · ${actorName(owner)} owns this land`, 'combat-context'),
      node('p', `${cardName(id)} · ${affinityLabel(cardsById[id]) || 'Neutral'} · Permanent ATK ${def.attack} · HP ${def.health}/${def.maxHealth}`),
      node('p', toll ? `Current toll: ${toll} crystals. Paying it does not use your board action.` :
        'No toll is due. Continuing preserves your board action.'));
    const label = node('label', 'Invading creature');
    const picker = node('select', undefined, 'deck-control');
    picker.add(new Option('Choose a creature…', ''));
    const actor = localActor();
    const choices = state.participants[actor].hand.map(copy => ({ copy, quote: checkInvasion(state, actor, copy.instanceId, cardsById) }));
    const legal = choices.filter(({ quote }) => quote.ok);
    for (const { copy, quote } of choices) {
      if (cardsById[copy.cardId]?.kind !== 'creature') continue;
      const extra = quote.discardCount ? ` + ${quote.discardCount} discard${quote.discardCount === 1 ? '' : 's'}` : '';
      const price = cardPriceLabel(quote.price, cardsById[copy.cardId].costCrystals);
      const option = new Option(`${cardName(copy.cardId)} · ${quote.ok ? price + extra : quote.reason}`, copy.instanceId);
      option.disabled = !quote.ok;
      picker.add(option);
    }
    label.append(picker);
    body.append(label);
    if (!legal.length) {
      picker.disabled = true;
      const reasons = [...new Set(choices.filter(({ copy }) => cardsById[copy.cardId]?.kind === 'creature').map(({ quote }) => quote.reason))];
      const message = decision.invasionReason ?? (reasons.length ? reasons.join(' ') : 'No creature cards in your hand.');
      body.append(node('p', `Invasion unavailable: ${message}`, 'combat-notice'));
    }
    const feedback = node('div', reason ?? '', 'combat-notice');
    feedback.setAttribute('role', 'status');
    body.append(feedback);
    const pay = commitButton(toll ? `Pay Toll · ${toll} C` : 'Continue · No toll', () =>
      session.payToll(online() ? renderingState.lastLanding : landing));
    const invade = button('Invade', () => {
      const quote = session.previewInvasion(picker.value);
      if (quote.ok) showPreview(state, decision, quote);
      else feedback.textContent = quote.reason;
    }, true);
    invade.disabled = true;
    picker.onchange = () => { invade.disabled = !picker.value; };
    if (focusLanding) {
      cancelPreview = () => { session.cancelInvasion(); dialog.close(); focusLanding(); };
      button('Back to Board', cancelPreview);
    }
    return legal.length ? picker : pay;
  }

  function showPreview(state, decision, quote) {
    screen('Confirm invasion');
    const { encounter } = quote;
    body.append(node('p', `Space ${encounter.spaceId} · ${encounter.terrain} · Level ${encounter.level} · Deployment cost ${encounter.cost} crystals`, 'combat-context'));
    const modifiers = cardPriceExplanation(quote.price);
    if (modifiers) body.append(node('p', `Printed ${quote.price.printedCost} C · ${modifiers}.`, 'combat-notice'));
    matchup(encounter, { prepared: true });
    if (!encounter.unresolvedForms) effectFreeNotice(encounter.effectFree);
    const randomSetup = encounter.unresolvedForms ? 'The random combat form is selected after equipment is revealed.' : setupRollText(encounter);
    if (randomSetup) body.append(node('p', randomSetup, 'combat-notice'));
    body.append(node('p', 'This uses your board action. Both sides choose equipment after you commit.' +
      (decision.toll ? ` If ${actorName(decision.owner)} holds the territory, you still owe the landing toll.` : ''), 'combat-notice'));
    const entryStatus = statusDefinition(quote.entryStatusId);
    if (entryStatus) body.append(node('p', `On capture · Entry Status ${entryStatus.name}.`, 'combat-notice'));
    if (quote.grantsQuickAction) body.append(node('p', 'On capture · Quick action offers one immediate command here.', 'combat-notice'));
    if (quote.readyOnEntry) body.append(node('p', 'On capture · Quick Action readies this creature immediately.', 'combat-notice'));
    let approval = quote.awaitingDiscards ? null : quote;
    const feedback = node('div', '', 'combat-notice');
    feedback.setAttribute('role', 'status');
    const picker = createDeploymentDiscardPicker(quote, state.participants[localActor()].hand, cardsById, ids => {
      if (!ids) session.cancelInvasion();
      const next = ids && session.previewInvasion(encounter.invader.instanceId, ids);
      approval = next?.ok && !next.awaitingDiscards ? next : null;
      updateGameplayControls();
      feedback.textContent = next?.reason ?? '';
    });
    if (picker) body.append(picker, feedback);
    cancelPreview = () => { session.cancelInvasion(); showDecision(state, decision)?.focus(); };
    const cancel = button('Cancel', cancelPreview);
    commitButton(`Confirm invasion · ${encounter.cost} C`, () => {
      if (approval && !session.confirmInvasion(approval)) {
        showDecision(state, decision, 'That invasion is no longer available. Review the creature and costs again.')?.focus();
      }
    }, true, () => Boolean(approval));
    (picker?.querySelector('input') ?? cancel).focus();
  }

  function showEquipment(state, decision, reason = '') {
    const { battle, role, actor } = decision;
    const human = actor === localActor();
    const effectFree = combatSuppressionSource(battle);
    const status = enteringCombatStatus(battle, role);
    screen(human ? (role === 'defender' ? 'Defend your territory' : 'Equip your invader') : `${actorName(actor)} is choosing equipment…`);
    appendBattleLocation(battle);
    matchup(battle, { effectFree: Boolean(effectFree) });
    effectFreeNotice(effectFree);
    body.append(node('p', usesPhase40(state) ? 'Each side can commit one fresh play. Both plays stay hidden until both sides commit.' :
      'Both choices stay hidden until both sides commit. No second choice is allowed.', 'combat-notice'));
    if (!human) return null;

    const player = state.participants[actor];
    body.append(node('h3', `Your private choice · ${player.crystals} C available`, 'equipment-heading'));
    const feedback = node('p', reason, 'combat-notice');
    feedback.setAttribute('role', 'status');
    const commit = (itemId, quote) => {
      const latest = online() ? renderingState.equipmentDecision : decision;
      if (canCommit() && !session.chooseEquipment(latest, itemId, quote) && current === decision && state.equipmentDecision === decision) {
        showEquipment(state, decision, 'This choice changed. Review the equipment and its cost again.').focus({ preventScroll: true });
      }
    };
    const equipmentBlocked = equipmentSelectionBlockReason(status);
    if (equipmentBlocked) {
      body.append(node('p', equipmentBlocked, 'combat-notice'), feedback);
      return commitButton('Pass · 0 C', () => commit(null), true);
    }
    if (!effectFree && hasAbility(battle[role].cardId, ABILITY.CREATURE_ASSIST)) {
      body.append(node('p', 'Choose one item, one creature assist, or Pass.', 'combat-notice'));
    }
    if (!player.hand.length) body.append(node('p', 'Your hand is empty. Choose Pass to continue.'));
    const grid = node('div', undefined, 'equipment-grid');
    player.hand.forEach((copy, index) => {
      const card = cardsById[copy.cardId];
      const legal = checkEquipment(player, battle[role].cardId, copy.instanceId, cardsById, state, status, battle[role].attachment);
      const entry = node('article', undefined, 'equipment-option');
      const details = node('details');
      const benefit = legal.equipment;
      const category = benefit?.assist ? 'Creature assist' : benefit?.equipmentCreature ? 'Equipment creature' :
        (card.itemType ?? (card.kind === 'creature' ? 'Creature' : 'Spell'));
      details.append(node('summary', `${card.name} · ${category} · ${cardPriceLabel(legal.price, card.costCrystals)}`),
        node('p', `Hand slot ${index + 1} · ${cardRulesText(card, usesPhase40(state)) || 'No printed ability.'}`));
      const modifiers = cardPriceExplanation(legal.price);
      if (modifiers) details.append(node('p', modifiers));
      if (card.kind === 'creature') details.append(node('p', `${affinityLabel(card)} · ATK ${card.attack} · HP ${card.health}/${card.maxHealth} · Forbidden equipment: ${card.forbiddenEquipment.join(', ') || 'None'}`));
      const use = node('button', benefit?.assist ? `Assist with ${card.name}` : `Equip ${card.name}`, 'deck-control');
      use.type = 'button';
      use.onclick = () => commit(copy.instanceId, legal);
      const effect = benefit ? (effectFree ? 'Equipment effects suppressed' : equipmentEffects(benefit, cardName, battle[role].cardId, battle)) : legal.reason;
      entry.append(details, node('p', effect, legal.ok ? 'equipment-benefit' : 'combat-notice'));
      if (legal.ok) entry.append(gameplayControl(use));
      grid.append(entry);
    });
    body.append(grid, feedback);
    return commitButton('Pass · 0 C', () => commit(null), true);
  }

  let playback = {}, timer;
  function stopPlayback(continued = false) {
    playback.continued = continued;
    playback = {};
    if (timer !== undefined) cancel(timer);
    timer = undefined;
  }

  function settlementText(event) {
    const occupant = event.occupant;
    const land = `Level ${event.level} · ${event.terrain} · Final occupant: ${occupant ?
      `${cardName(occupant.cardId)} (${actorName(event.owner)}) at ${occupant.health}/${occupant.maxHealth} persistent Health` : 'None — territory is vacant'}.`;
    const returns = event.equipmentReturns?.map(({ cardId, controller, to }) => {
      const name = cardName(cardId);
      const owner = actorName(controller);
      if (to === 'spent') return `${owner} discarded ${name} because their hand was full.`;
      return `${owner} returned ${name} to their ${to === 'deck' ? 'draw pile' : to}.`;
    }) ?? [];
    const spent = event.equipmentConsumptions?.filter(({ reason }) => reason === 'spent').map(({ cardId, controller }) =>
      `${actorName(controller)} spent ${cardName(cardId)}.`) ?? [];
    const retained = event.equipmentDispositions?.filter(({ to }) => to === 'attached').map(({ cardId, role }) =>
      `${roleName(role)} kept ${cardName(cardId)} attached.`) ?? [];
    return [land, ...returns, ...spent, ...retained].join(' ');
  }

  function paymentDetail(event) {
    if (event.status === 'pending') return `${event.paid} C paid; ${event.remaining} C still owed. Liquidation required.`;
    if (event.status === 'queued') return 'Payment follows earlier obligations.';
    if (event.status === 'bankruptcy') return `${event.paid} C paid; ${event.forgiven} C forgiven. Bankruptcy recovery at Base.`;
    return 'Paid in full.';
  }

  function tollText(event) {
    return event ? `Landing toll: ${event.amount} C. ${paymentDetail(event)}` : 'No landing toll.';
  }

  function combatObligationText(event) {
    const { amount, debtor, creditor, source } = event.obligation;
    const sourceName = source.name === source.cardId ? cardName(source.cardId) : source.name;
    const recipient = creditor ? actorName(creditor) : 'the bank';
    return `${sourceName} requires a ${amount} C payment from ${actorName(debtor)} to ${recipient}. ${paymentDetail(event)}`;
  }

  function eventHeading(event) {
    if (event.type === 'equipment_conflict') return conflictTitle[event.operation];
    if (event.type === 'permanent_transformation') {
      if (event.equipment) return 'Golem Fusion';
      if (event.phase === 'hit') return 'Permanent Hit Transformation';
      if (event.source?.kind === 'equipment') return 'Wearer Transformation';
    }
    if (event.type !== 'strike') return eventTitle[event.type];
    const type = { mixed: 'Physical + Scroll', scroll: 'Scroll', physical: 'Physical' }[event.damageType];
    const strike = `${roleName(event.role)} ${type} Strike`;
    return event.attackCount > 1 ? `${strike} ${event.attempt} of ${event.attackCount}` : strike;
  }

  function eventText(event, record, index) {
    const { fighters } = record;
    switch (event.type) {
      case 'equipment_reveal': {
        const choices = roles.map(role => {
          const item = fighterItems(event.fighters[role]).find(item => !item.carried);
          return `${roleName(role)} chose ${item ? `${cardName(equipmentCardId(item))} for ${item.cost} C` : 'Pass'}.`;
        });
        return ['Both equipment choices are revealed together.', ...choices].join(' ');
      }
      case 'prepare': {
        const [first, second] = event.attackOrder;
        const ranks = `${initiativeName(fighters[first].initiative)} vs ${initiativeName(fighters[second].initiative)}`;
        const setup = bothAliveAtSetup(event);
        const boardReplacement = roles.some(role => {
          const fighter = fighters[role];
          return !fighter.combatEffectsDisabled && [fighter.cardId, ...fighterItems(fighter).map(equipmentCardId)]
            .some(cardId => combatReplacementDefinition(cardId)?.kind === 'board');
        });
        const paralyzed = roles.filter(role => combatAttackBlockReason({ ...fighters[role],
          combatStatus: event.statuses ? event.statuses[role] : fighters[role].combatStatus }));
        const order = `${roleName(first)} ${setup && !paralyzed.includes(first) ? 'strikes first' : 'has initiative'}: ${ranks}.`;
        const tie = fighters[first].initiative === fighters[second].initiative ? 'Ties favor the invader.' : '';
        const defeated = roles.filter(role => !event.health[role].alive).map(roleName).join(' and ');
        const attacks = setup ? (paralyzed.length ?
          `${paralyzed.map(roleName).join(' and ')} cannot attack because of Paralysis.` :
          roles.some(role => fighters[role].attackCount > 1) ?
          roles.map(role => `${roleName(role)} can make ${fighters[role].attackCount > 1 ? 'two consecutive strikes' : 'one strike'}.`).join(' ') +
            (boardReplacement ? ' A surviving original attacker can strike a replacement.' : ' Defeat ends any remaining strikes.') :
          'Each combatant can strike once, only if still alive.') :
          `${defeated} reached zero exposed and temporary Health during setup.${boardReplacement ? '' : ' No strikes occurred.'}`;
        return [order, tie, attacks, setupRollText(record)].filter(Boolean).join(' ');
      }
      case 'survival': {
        const status = roles.map(role => {
          const hp = event.health[role];
          if (hp.escaped) return `${roleName(role)}: ${hp.relocatedTo == null ? 'returned' : `relocated to space ${hp.relocatedTo}`}`;
          if (!hp.alive) return `${roleName(role)}: defeated`;
          const health = hp.suppressedBaseHealth ? `${hp.exposedBaseHealth} exposed Health + ${hp.suppressedBaseHealth} suppressed Health` :
            `${hp.exposedBaseHealth}/${event.stats?.[role]?.permanentMaxHealth ?? fighters[role].permanentMaxHealth} persistent Health`;
          return `${roleName(role)}: ${health}`;
        }).join(' · ');
        const strikes = record.events.filter(e => e.type === 'strike');
        const lethal = record.events.find((hit, i) => hit.type === 'strike' && hit.defeated && !resetBeforeDeath(record.events, i) &&
          !strikes.some(strike => strike.role === hit.target));
        const noReply = lethal ? ` ${roleName(lethal.target)} was defeated before striking.` : '';
        return `${battleOutcomeTitle(event)}. ${status}.${noReply}`;
      }
      case 'settlement': return settlementText(event);
      case 'combat_obligation': return combatObligationText(event);
      case 'landing_toll': return tollText(event);
      case 'strike': {
        if (index === undefined || !resetBeforeDeath(record.events, index)) return combatEffectText(event, fighters, true, cardName, actorName);
        const target = event.combatIdentities?.[event.target] ?? fighters[event.target];
        return `${combatEffectText({ ...event, defeated: false }, fighters, true, cardName, actorName)} ${target.cardName} reached zero Health.`;
      }
      default: return combatEffectText(event, fighters, true, cardName, actorName);
    }
  }

  function showReveal(encounter) {
    rememberFrames(encounter, 1);
    screen('Equipment Reveal');
    appendBattleLocation(encounter);
    const entering = encounter.originalEquipment && Object.fromEntries(roles.map(role => [role, {
      ...(encounter.enteringFighters?.[role] ?? encounter[role]), equipment: encounter.originalEquipment[role],
      ...(encounter.originalItems && { combatItems: encounter.originalItems[role] }),
    }]));
    const initialSuppression = encounter.lateFormSuppression ? null : encounter.effectFree;
    matchup(entering ? { ...encounter, ...entering } : encounter,
      { revealed: true, prepared: false, effectFree: Boolean(initialSuppression) });
    effectFreeNotice(initialSuppression);
    body.append(node('p', 'Both choices are locked and revealed together.'));
  }

  function battleTranscript(record) {
    const details = node('details', undefined, 'combat-transcript');
    details.append(node('summary', 'Inspect battle events'));
    const list = node('ol', undefined, 'combat-strikes');
    record.events.forEach((event, index) => list.append(node('li', `${eventHeading(event)} — ${eventText(event, record, index)}`)));
    details.append(list);
    return details;
  }

  function showCommittedChanges(panel, record) {
    for (const event of record.events) {
      if (event.effect === 'share-loss' || event.effect === 'share-price' || event.type === 'permanent_transformation' ||
          event.effect === 'remove-matching-copies' || event.effect === 'redraw-hand' || event.type === 'forced_hand_return' ||
          event.type === 'combat_relocation' || (event.type === 'death_checkpoint' && event.defeated?.cardName) ||
          event.type === 'death_replacement' || event.type === 'defeat_hand_return') {
        panel.append(node('p', eventText(event, record), 'combat-context'));
      }
    }
  }

  function showCombatChoice({ choice, encounter, record }) {
    stopPlayback();
    const loseShares = choice.kind === 'share-loss';
    const human = choice.controller === localActor();
    screen(human ? (loseShares ? 'Choose shares to destroy' : 'Choose a share price to halve') : `${actorName(choice.controller)} is choosing…`);
    appendBattleLocation(encounter);
    const choosing = human && online() ? 'Your choice' : `${actorName(choice.controller)} chooses`;
    body.append(node('p', `${cardName(choice.sourceCardId)} · On Victory · ${choosing}`, 'combat-outcome'),
      node('p', loseShares ? 'Destroy 30% of one of the opponent’s tied share types, rounded down.' :
        'Halve the price of one share type matching the defeated creature’s affinities.'));
    showCommittedChanges(body, record);
    body.append(battleTranscript(record));
    body.scrollTop = 0;
    if (!human) return title;

    const feedback = node('p', '', 'combat-notice');
    feedback.setAttribute('role', 'status');
    body.append(feedback);
    controls.classList.add('combat-choice-actions');
    for (const { id, element, quantity, amount, price, priceAfter } of choice.options ?? []) {
      const label = loseShares ? `${element} · ${quantity} shares · Destroy ${amount}` :
        `${element} · ${price} C → ${priceAfter} C`;
      commitButton(label, () => {
        if (!session.chooseCombatOption(choice.id, id) && current === choice) {
          feedback.textContent = 'Choose an available option to continue.';
        }
      }, true);
    }
    return controls.firstElementChild;
  }

  function showResult(result, focus = true) {
    if (current !== result) return;
    stopPlayback();
    const { record } = result;
    const settlement = record.events.find(event => event.type === 'settlement');
    const toll = record.events.find(event => event.type === 'landing_toll');
    const suppression = record.events.find(event => event.type === 'combat_suppression');
    const reveal = record.events.find(event => event.type === 'equipment_reveal');
    const originalEquipment = Object.fromEntries(roles.map(role => [role,
      fighterItems(reveal.fighters[role]).find(item => !item.carried) ?? null]));
    const finalFighters = { ...record.fighters };
    for (const event of record.events) {
      if (event.phase !== 'before_combat') applyRecordedIdentity(finalFighters, event);
    }
    screen(battleOutcomeTitle(settlement));
    appendBattleLocation(result.encounter, settlement.level);
    matchup(finalFighters, { revealed: true, health: settlement.health, stats: settlement.stats,
      statuses: settlement.statuses, effectFree: Boolean(suppression), originalEquipment, settled: true });
    const panel = node('section', undefined, 'combat-result');
    const [first, second] = record.events.find(event => event.type === 'prepare').attackOrder;
    const tied = record.fighters[first].initiative === record.fighters[second].initiative;
    const summary = online() ? result.summary.replace(/^Player ([12])\b/, (_name, seat) => actorName(seat === '1' ? 'player' : 'rival')) : result.summary;
    panel.append(node('p', summary, 'combat-outcome'), node('p', settlementText(settlement)),
      node('p', `${roleName(first)} had initiative${tied ? ' (ties favor the invader)' : ''}.`));
    if (settlement.returned) panel.append(node('p', settlement.returned === 'hand' ?
      'Both survived. The defender holds; the invader returns to hand as a fresh card at printed stats.' :
      'Both survived. The defender holds; the fresh return card goes to spent because the hand is full.'));
    if (record.kind === INVASION.MOVEMENT && !result.encounter.movement?.retainsOrigin) {
      panel.append(node('p', `Origin space ${record.originId} remains vacant at Level 1.`));
    }
    if (record.spellCombat) {
      const spell = cardName(record.spellCombat.cardId);
      const disposition = record.spellCombat.cardId === 'card_341' ?
        'returns to its caster’s draw pile when the action finishes' : 'went to its caster’s spent pile';
      panel.append(node('p', `${spell} · ${record.spellCombat.cost} C paid. ${spell} ${disposition}.`));
    }
    const costs = roles.map(role => `${roleName(role)} ${originalEquipment[role]?.cost ?? 0} C`).join(' · ');
    const activation = record.activationCost ? `Activation: ${record.activationCost} C · ` : '';
    const suppressed = roles.some(role => record.fighters[role].suppressedBaseHealth > 0);
    const growth = roles.some(role => record.fighters[role].beforeCombatMaxHealthIncrease > 0);
    const cleanup = growth ? 'Temporary protection expires. Permanent Max Health gained from Creature assist persists on the board.' :
      'Combat bonuses apply only to this battle. Temporary protection is removed; remaining persistent Health is kept after any regeneration.';
    panel.append(node('p', `${activation}Deployment: ${record.deploymentCost} C · Original equipment payments: ${costs}.`),
      node('p', cleanup + (suppressed ? ' Suppressed Health returns to survivors.' : '')));
    for (const event of record.events) {
      if (event.type === 'combat_obligation') panel.append(node('p', combatObligationText(event), 'combat-context'));
    }
    if (suppression) panel.append(node('p', eventText(suppression, record), 'combat-notice'));
    showCommittedChanges(panel, record);
    panel.append(node('p', tollText(toll), 'combat-context'));
    body.append(panel, battleTranscript(record));
    const replay = button('Replay presentation', () => playSequence(result));
    const alreadyContinued = acknowledged();
    const next = alreadyContinued ? replay : commitButton('Continue', () =>
      session.continueCombat(online() ? renderingState.combatResult : result), true);
    if (alreadyContinued) body.append(node('p', 'Waiting for opponent to continue.', 'combat-notice'));
    body.scrollTop = 0;
    if (focus) (next.disabled ? title : next).focus({ preventScroll: true });
    return next;
  }

  function finishSequence(presentation, track, focus = true) {
    const { choice, encounter, record } = presentation;
    if (track) rememberFrames(encounter, record.events.length);
    const next = choice ? showCombatChoice(presentation) : showResult(presentation, focus);
    if (choice && focus) (next?.disabled ? title : next)?.focus({ preventScroll: true });
    return next;
  }

  function playSequence(presentation, index = 0, { voice = false, track = false } = {}) {
    const { choice, encounter, record } = presentation;
    const key = choice ?? presentation;
    if (current !== key) return;
    if (index >= record.events.length) return finishSequence(presentation, track);
    stopPlayback();
    const run = playback;
    const settlement = record.events.find(event => event.type === 'settlement');
    const reveal = record.events.find(event => event.type === 'equipment_reveal');
    const originalEquipment = Object.fromEntries(roles.map(role => [role,
      fighterItems(reveal.fighters[role]).find(item => !item.carried) ?? null]));
    const equipmentById = new Map(roles.flatMap(role => fighterItems(reveal.fighters[role])
      .map(item => [equipmentIdentity(item), { item, role }])));
    const entering = { ...reveal.fighters };
    const currentFighters = { ...record.fighters };
    const suppressionIndex = record.events.findIndex(event => event.type === 'combat_suppression');
    screen('Battle sequence');
    const skip = button(choice ? 'Skip to choice' : 'Skip to result', () => {
      if (playback === run) finishSequence(presentation, track);
    }, true);
    const update = node('p', '', 'combat-step');
    update.setAttribute('role', 'status');
    const pendingDeaths = new Set();
    function applyFrame(event, index) {
      const conflict = event.type === 'equipment_conflict';
      const growth = event.type === 'before_combat_growth';
      for (const role of pendingDeaths) {
        if (event.health[role].alive || event.health[role].escaped ||
          (event.type === 'death_checkpoint' && event.role === role)) pendingDeaths.delete(role);
      }
      if (event.reflected?.defeated) pendingDeaths.add(event.reflected.target);
      if (event.recoil?.defeated) pendingDeaths.add(event.recoil.target);
      if (((event.reflected || event.recoil) && event.defeated) || resetBeforeDeath(record.events, index)) pendingDeaths.add(event.target);
      if (conflict || event.equipmentSlots) for (const role of roles) {
        const equipment = equipmentById.get(event.equipmentSlots[role]?.instanceId)?.item ?? null;
        const combatItems = event.equipmentItems?.[role].flatMap(({ instanceId }) => {
          const initial = equipmentById.get(instanceId);
          return initial ? [{ ...initial.item, transferred: role !== initial.role }] : [];
        });
        entering[role] = { ...entering[role], equipment, ...(combatItems && { combatItems }) };
      }
      if (growth) {
        const { role, amount } = event;
        const fighter = entering[role];
        entering[role] = { ...fighter, permanentCurrentHealth: fighter.permanentCurrentHealth + amount,
          permanentMaxHealth: fighter.permanentMaxHealth + amount };
      }
      if (event.type === 'temporary_transformation') {
        const { role, to } = event;
        entering[role] = { ...entering[role], cardId: to.cardId, cardName: to.cardName, affinities: to.affinities,
          combatAttack: to.attack, currentBaseAttack: to.attack, currentMaxHealth: to.maxHealth };
      }
      applyRecordedIdentity(event.phase === 'before_combat' ? entering : currentFighters, event);
    }
    record.events.slice(0, index).forEach(applyFrame);
    function frame(i) {
      if (playback !== run || current !== key) return;
      const event = record.events[i];
      if (!event) { finishSequence(presentation, track); return; }
      const revealing = event.type === 'equipment_reveal';
      const conflict = event.type === 'equipment_conflict';
      const growth = event.type === 'before_combat_growth';
      const fusion = event.type === 'permanent_transformation' && event.phase === 'before_combat';
      const transforming = fusion || event.type === 'temporary_transformation';
      const reversion = event.type === 'temporary_reversion';
      const settled = event.type === 'settlement' || event.type === 'combat_obligation' || event.type === 'landing_toll';
      body.replaceChildren();
      appendBattleLocation(encounter, settled ? settlement.level : undefined);
      const target = event.target ?? (event.type === 'poison' || event.type === 'death_sentence' ||
        event.type === 'equipment_self_destruction' || event.type === 'death_checkpoint' || event.type === 'combat_relocation' ? event.role : null);
      const reflectedTarget = event.reflected?.target ?? (event.scrollPayload?.reflected ? event.scrollPayload.target : null);
      const targets = reflectedTarget ? [reflectedTarget, ...(event.dealt > 0 ? [target] : [])] :
        event.type === 'attack_suppressed' || conflict ? [] : [target];
      if (event.recoil?.dealt > 0) targets.push(event.recoil.target);
      applyFrame(event, i);
      const fighters = conflict || growth || transforming ? entering : event.fighters ?? currentFighters;
      const equipmentChanges = conflict && event.outcome !== 'ineligible' &&
        (event.outcome === 'transferred' ? { invader: 'transferred', defender: 'transferred' } :
        { [event.target]: event.outcome });
      matchup(fighters, { revealed: true, prepared: !revealing && !conflict && !growth && !fusion, health: event.health,
        stats: settled ? settlement.stats : event.stats, statuses: event.statuses, targets, pendingDeaths, settled: settled || reversion,
        equipmentChanges, originalEquipment,
        effectFree: suppressionIndex >= 0 && i >= suppressionIndex ? true : undefined });
      body.append(update);
      update.textContent = `${i + 1}/${record.events.length} · ${eventHeading(event)} — ${eventText(event, record, i)}`;
      if (track) rememberFrames(encounter, i + 1);
      if (voice) eventCue(event, run);
      timer = schedule(() => frame(i + 1), event.type === 'strike' ? 950 : 650);
    }
    frame(index);
    if (dialog.open) skip.focus({ preventScroll: true });
    return skip;
  }

  dialog.addEventListener('cancel', event => { event.preventDefault(); cancelPreview?.(); });
  return { openInvasion(state, instanceId) {
    renderingState = state;
    const decision = getLandingDecision(state, localActor());
    if (!decision.ok || dialog.open) return;
    const quote = instanceId && session.previewInvasion(instanceId);
    dialog.dataset.sfx = '';
    if (quote?.ok) {
      dialog.showModal();
      showPreview(state, decision, quote);
    } else {
      const focus = showDecision(state, decision);
      dialog.showModal();
      focus.focus({ preventScroll: true });
    }
    updateGameplayControls();
    body.scrollTop = dialog.scrollTop = 0;
  }, render(state) {
    const catchUp = Boolean(state.pvpCatchUp && !previousCatchUp);
    previousCatchUp = Boolean(state.pvpCatchUp);
    renderingState = state;
    const { combatResult: result, combatChoice: choice, combatEncounter, equipmentDecision } = state;
    const awaitingDiscard = state.pendingDiscard?.resumePhase === PHASES.COMBAT;
    const decision = getLandingDecision(state, localActor());
    const key = awaitingDiscard ? null : result ?? choice ?? combatEncounter ?? equipmentDecision ?? (decision.ok ? decision.landing : null);
    if (onlineBattleId !== (state.combatId ?? null)) {
      onlineBattleId = state.combatId ?? null;
      onlineFrames = 0;
      skipRecoveredFrames = false;
      onlineVoiced.clear();
    }
    if (catchUp && (result || combatEncounter)) skipRecoveredFrames = true;
    let stage = key;
    let voiceKey;
    if (online() && key) {
      const suffix = result ? 'result' : choice ? choice.id : equipmentDecision ? `equipment:${equipmentDecision.role}` : 'reveal';
      voiceKey = onlineBattleId ? `${onlineBattleId}:${suffix}` : undefined;
      stage = voiceKey ? `${voiceKey}:${Boolean(acknowledged())}` : `${state.matchId}:landing:${decision.landing?.id}`;
    }
    const isCombat = Boolean(result || combatEncounter || equipmentDecision);
    const opening = isCombat && !wasCombat;
    wasCombat = isCombat;
    updateGameplayControls();
    if (!catchUp && stage === currentStage) return;
    const encounter = onlineBattleId ?? result?.encounter ?? combatEncounter;
    stopPlayback(Boolean(!catchUp && key && encounter && activeEncounter === encounter));
    activeEncounter = encounter;
    currentStage = stage;
    current = key;
    if (!key) { if (dialog.open) dialog.close(); return; }
    dialog.dataset.sfx = isCombat ? 'none' : ''; // combat_start replaces the generic modal chime
    if (opening && !catchUp) sfx('combat_start');
    const presentation = result ?? (choice && { choice, encounter: combatEncounter, record: choice.record });
    const caughtUp = Boolean(presentation && skipRecoveredFrames);
    const voice = Boolean(presentation) && !caughtUp && (voiceKey ? !onlineVoiced.has(voiceKey) : !voiced.has(key));
    if (presentation) {
      skipRecoveredFrames = false;
      if (voiceKey) onlineVoiced.add(voiceKey);
      else voiced.add(key);
    }
    const firstFrame = presentation ? displayedFrames(presentation.encounter) : 0;
    const skipPlayback = caughtUp || reducedMotion || (!online() && presentation?.encounter.invader.controller === 'rival' && fastRival());
    const audible = online() ? () => currentStage === stage && !renderingState.pvpCatchUp : undefined;
    if (voice && skipPlayback) schedule(() => summaryCues(presentation.record.events.slice(firstFrame), audible), opening ? 450 : 0);
    if (!catchUp && combatEncounter && !presentation && !displayedFrames(combatEncounter) && hasEquipment(combatEncounter)) {
      schedule(() => { if (!audible || audible()) sfx('equipment_reveal'); }, opening ? 450 : 0);
    }
    const focus = presentation ? (skipPlayback ? finishSequence(presentation, true, false) :
      playSequence(presentation, firstFrame, { voice, track: true })) :
      combatEncounter ? showReveal(combatEncounter) : equipmentDecision ? showEquipment(state, equipmentDecision) : showDecision(state, decision);
    if (!dialog.open) dialog.showModal();
    updateGameplayControls();
    (equipmentDecision || focus?.disabled ? title : (focus ?? title)).focus({ preventScroll: true });
    body.scrollTop = dialog.scrollTop = 0;
  } };
}
