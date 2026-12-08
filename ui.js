import { MAP, SPACE_TYPES, CONFIG, RULES_PROFILE, PHASE_40_RULES_VERSION, usesPhase40, usesPlaytestRules, victoryTarget } from './config.js';
import { cardRulesText } from './phase-40-card-text.js';
import { CHAIN_ELEMENTS, deriveEconomy, ownedTerritoryCount, territoryOwner } from './economy.js';
import { checkCommandSite, checkSummon, checkSummonSite, getLandingDecision, HAND_LIMIT, PHASES } from './rules.js';
import { legalTerritoryCommands, TERRITORY_ACTIONS } from './territory-view.js';
import { cardNode as node } from './card-detail.js';
import { movementRule } from './movement-status.js';
import { createDieSquare, settleDiceRow } from './dice-roll-view.js';
import { getParticipantStatuses, statusDeadline, statusDefinition, statusEffectText } from './shared-status.js';
import { enteringCombatStatus, equipmentSelectionBlockReason } from './status-rule-gates.js';
import { affinityLabel } from './affinities.js';
import { activeGlobalEffects } from './deployed-effects.js';
import { matchViewActor, matchViewInputBlocked } from './match-view-state.js';
import { creatureReadinessReason } from './turn-allowances.js';

const TOKEN_COLORS = { player: '#5fd3f3', rival: '#e86a6a' };
const opposingSide = id => id === 'player' ? 'rival' : 'player';
const participantName = (state, id) => state.localParticipant && state.participants[id] ?
  (id === state.localParticipant ? 'You' : 'Opponent') : state.participants[id]?.name;
const participantColor = (state, id) => TOKEN_COLORS[id === matchViewActor(state) ? 'player' : 'rival'];

function localizeText(state, text) {
  if (!state.localParticipant) return text;
  return text.replace(/\bPlayer ([12])\b/g, (_, seat) => (seat === '1' ? 'player' : 'rival') === state.localParticipant ? 'Player' : 'Opponent')
    .replace(/\bYou’s\b/g, 'your');
}

function statusDetails(status, state, cardsById) {
  const rule = statusDefinition(status?.id);
  if (!rule) return null;
  const source = cardsById?.[status.sourceCardId]?.name ?? rule.name;
  const controller = participantName(state, status.appliedBy);
  return { ...rule, effect: statusEffectText(state, status.id), deadline: status.expiry && localizeText(state, statusDeadline(status, state.participants, state)),
    source: controller ? `${source} (${controller})` : source };
}

function appendStatusDetails(container, details) {
  const text = node('div', undefined, 'movement-status');
  text.append(node('div', details.effect), node('div', `Source ${details.source}`));
  if (details.deadline) text.append(node('div', details.deadline));
  container.append(text);
}

function crystalSvg(color, size) {
  return `<svg width="${size}" height="${size * 1.4}" viewBox="0 0 20 28">
    <polygon points="10,0 20,12 10,28 0,12" fill="${color}" stroke="#fff" stroke-width="1.2"/>
    <polygon points="10,0 10,28 0,12" fill="rgba(0,0,0,0.25)"/></svg>`;
}

export function renderBoard(boardEl, state, onSelect, cardsById, tokenPulse) {
  const local = matchViewActor(state);
  const available = !matchViewInputBlocked(state);
  const commandActor = state.localParticipant ?? state.activeParticipant;
  const focusedSpace = boardEl.contains(document.activeElement) ? document.activeElement.dataset.spaceId : undefined;
  const fixedCenter = boardEl.querySelector('[data-board-center]');
  const cells = document.createDocumentFragment();
  for (const space of MAP.spaces) {
    const territory = state.territories[space.id];
    const type = SPACE_TYPES[territory?.element.toLowerCase()] ?? SPACE_TYPES[space.type];
    const eligible = available && tokenPulse?.stage !== 'arrival' && commandActor !== null && checkCommandSite(state, commandActor, space.id).ok;
    const releasable = available && !state.combatResult && state.tollObligation?.status === 'pending' &&
      state.tollObligation.debtor === local && territoryOwner(state, space.id) === local;
    const cell = document.createElement('button');
    cell.dataset.spaceId = space.id;
    cell.className = 'space' + (type.special ? ' special' : '');
    if (state.selectedSpaceId === space.id) {
      cell.classList.add('selected');
    }
    if (state.movement && state.movement.path.slice(state.movement.index).includes(space.id)) {
      cell.classList.add('onpath');
    }
    cell.style.gridRow = space.row + 1;
    cell.style.gridColumn = space.col + 1;
    cell.style.backgroundColor = type.color;
    if (eligible) cell.classList.add('command-ready');
    if (releasable) cell.classList.add('release-ready');
    if (territory?.owner && territory.creature) {
      const { owner, level, creature } = territory;
      const creatureName = cardsById?.[creature.instance.cardId]?.name ?? creature.instance.cardId;
      const ownerName = participantName(state, owner);
      const status = statusDetails(territory.status, state, cardsById);
      const readiness = creatureReadinessReason(state, creature);
      cell.classList.add('owned');
      cell.style.setProperty('--owner', participantColor(state, owner));
      cell.setAttribute('aria-label', `Space ${space.id}, ${type.label}, ${ownerName}, level ${level}, ${creatureName}, Attack ${creature.attack}, Health ${creature.health} of ${creature.maxHealth}${status ? `, ${status.name} status` : ''}${readiness ? ', summoning sickness' : ''}${eligible ? ', command eligible' : releasable ? ', available for liquidation' : ''}`);
      const marker = node('span', space.id, 'space-id-mark');
      marker.append(node('span', ownerName[0], 'owner-mark'));
      if (status) {
        const indicator = node('span', '◆', 'status-indicator');
        indicator.title = status.name;
        indicator.setAttribute('aria-hidden', 'true');
        marker.append(indicator);
      }
      if (readiness) {
        const indicator = node('span', '◷', 'status-indicator');
        indicator.title = readiness;
        indicator.setAttribute('aria-hidden', 'true');
        marker.append(indicator);
      }
      cell.append(marker, node('span', `${type.short} · Lv ${level}`, 'slabel'),
        node('strong', creatureName, 'cell-creature'), node('span', `ATK ${creature.attack} · HP ${creature.health}`, 'cell-stats'));
    } else {
      cell.innerHTML = `<span class="sid">${space.id}</span><span class="slabel">${type.short}</span>`;
    }
    const tokens = document.createElement('div');
    tokens.className = 'tokens';
    for (const p of Object.values(state.participants)) {
      if (p.position === space.id) {
        const token = node('span', undefined, 'token');
        token.title = participantName(state, p.id);
        token.dataset.participant = p.id;
        const color = participantColor(state, p.id);
        token.innerHTML = crystalSvg(color, 22);
        if (tokenPulse?.actor === p.id) {
          token.dataset.pulse = tokenPulse.stage;
          token.style.setProperty('--pulse-duration', `${tokenPulse.duration}ms`);
          token.style.setProperty('--pulse-color', color);
        }
        tokens.append(token);
      }
    }
    cell.appendChild(tokens);
    cell.addEventListener('click', () => onSelect(space.id));
    cells.append(cell);
  }
  if (fixedCenter) {
    for (const cell of boardEl.querySelectorAll('.space')) cell.remove();
    boardEl.prepend(cells);
  } else boardEl.replaceChildren(cells);
  if (!fixedCenter) {
    const center = document.createElement('div');
    center.className = 'center';
    center.innerHTML = `${crystalSvg('#4fb8d8', 90)}
      <div class="ctitle">POWER CRYSTALS</div>
      <div class="csub">${MAP.name} · Round ${state.round} · ${state.phase} phase</div>
      <div class="cnote">${boardEl.querySelector('.release-ready') ? 'Marked lands can be released to pay the toll' : 'Non-playable center'}</div>
      <div class="owner-legend"><span style="--owner:${TOKEN_COLORS.player}">${state.localParticipant ? 'Y · You' : 'P · Player'}</span><span style="--owner:${TOKEN_COLORS.rival}">${state.localParticipant ? 'O · Opponent' : 'R · Rival'}</span>${boardEl.querySelector('.command-ready') ? '<span class="command-key">▸ Command eligible</span>' : ''}</div>`;
    boardEl.appendChild(center);
  }
  if (focusedSpace !== undefined) {
    boardEl.querySelector(`[data-space-id="${focusedSpace}"]`)?.focus({ preventScroll: true });
  }
}

function participantHtml(state, p, { wallet, ownedValue, shareValue, totalPower, chains }) {
  const cp = (v) => (v ? '<b class="on">visited</b>' : '<span class="off">unvisited</span>');
  const color = participantColor(state, p.id);
  const label = participantName(state, p.id);
  const progressLabel = label === 'You' ? 'Your' : label;
  const target = victoryTarget(state);
  return `<div class="pcard" style="border-color:${color}">
    <div class="pname" style="color:${color}">${crystalSvg(color, 14)} ${label.toUpperCase()}</div>
    <div class="row wallet-row"><span>Wallet</span><b>${wallet} crystals</b></div>
    <div class="row"><span>Owned land value</span><b>${ownedValue}</b></div>
    <div class="row"><span>Share value</span><b>${shareValue}</b></div>
    <div class="row power-row"><span>Total Power</span><b>${totalPower.toLocaleString('en-US')} / ${target.toLocaleString('en-US')}</b></div>
    <progress class="goal-progress" aria-label="${progressLabel} Total Power toward ${target}" max="${target}" value="${totalPower}"></progress>
    ${!state.matchResult && totalPower >= target ? '<div class="goal-ready">Return to Base</div>' : ''}
    <div class="share-counts" aria-label="Shares held"><span>Shares:</span>${CHAIN_ELEMENTS.map(element => `<span>${element} <b>${p.shares[element]}</b></span>`).join('')}</div>
    <div class="row territory-count"><span>Territories owned</span><b>${ownedTerritoryCount(state, p.id)}</b></div>
    <div class="chain-counts" aria-label="Elemental chains">${CHAIN_ELEMENTS.map(element => `<span>${element} <b>${chains[element]}</b></span>`).join('')}</div>
    <div class="row laps-count"><span>Laps completed</span><b>${p.lapsCompleted}</b></div>
    <div class="row"><span>Checkpoint A</span>${cp(p.checkpoints.A)}</div>
    <div class="row"><span>Checkpoint B</span>${cp(p.checkpoints.B)}</div>
    <div class="row"><span>Position</span><b>Space ${p.position}</b></div>
  </div>`;
}

const polarityLabels = { positive: 'Positive', negative: 'Negative', neutral: 'Neutral' };

function renderParticipantStatuses(container, state, participant, cardsById) {
  const section = node('section', undefined, 'participant-statuses');
  const heading = node('h3', 'Active statuses');
  section.append(heading);
  const statuses = getParticipantStatuses(participant);
  if (!statuses.length) section.append(node('p', 'None'));
  else {
    const list = node('ul', undefined, 'participant-status-list');
    for (const status of statuses) {
      const { name, polarity, effect, source, deadline } = statusDetails(status, state, cardsById);
      const item = node('li');
      const label = node('span', polarityLabels[polarity], 'status-polarity');
      label.dataset.polarity = polarity;
      const title = node('div', undefined, 'participant-status-title');
      title.append(node('strong', name), label);
      item.append(title, node('p', effect));
      if (status.sourceCardId) item.append(node('p', `Source ${source}`, 'participant-status-meta'));
      if (deadline) item.append(node('p', deadline, 'participant-status-meta'));
      list.append(item);
    }
    section.append(list);
  }
  container.append(section);
}

function rollModifierNames(roll) {
  const die = movementRule(roll.dieSource ?? roll.source).name;
  const direction = statusDefinition(roll.directionStatusId)?.name;
  return direction && direction !== die ? `${die} · ${direction}` : die;
}

function displayPhase(phase) {
  if (phase === PHASES.SPELL) return 'First spell phase';
  if (phase === PHASES.SECOND_SPELL) return 'Second spell phase';
  if (phase === PHASES.POST_MOVE) return 'Post-movement';
  return phase;
}

export function renderTurn(el, state, actions) {
  const local = matchViewActor(state);
  const remote = opposingSide(local);
  const opponent = state.localParticipant ? 'Opponent' : 'Rival';
  const paused = state.pvpConnected === false && !state.matchResult;
  const reconnecting = 'Waiting for opponent to reconnect';
  const obligation = state.tollObligation;
  const die = state.lastRoll ? `${state.lastRoll.value} · ${rollModifierNames(state.lastRoll)} (${participantName(state, state.lastRoll.participant)})` : '—';
  if (!state.combatChoice && !state.combatResult && obligation?.status === 'pending') {
    const { debtor, creditor, spaceId, amount, paid, remaining } = obligation;
    const labels = { toll: 'Original toll', spell: 'Spell obligation' };
    const recipient = state.localParticipant && creditor === local ? 'you' : participantName(state, creditor) ?? 'the bank';
    const payment = state.localParticipant && debtor === local ? 'You owe' : `${participantName(state, debtor)} owes`;
    const source = obligation.kind === 'toll' ? `at space ${spaceId}` : `for ${obligation.sourceName ?? 'a mandatory payment'}`;
    const notice = node('p', undefined, 'debt-notice');
    notice.setAttribute('role', 'status');
    notice.append(node('b', paused ? reconnecting : debtor === local ? 'Liquidation required' : `${opponent} is liquidating`), node('br'),
      `${payment} ${recipient} ${source}.`);
    const waiting = state.pendingObligations?.length ?? 0;
    if (waiting) notice.append(node('br'), `${waiting} more ${waiting === 1 ? 'payment' : 'payments'} queued.`);
    const rows = [[labels[obligation.kind] ?? 'Original obligation', `${amount} crystals`], ['Already paid', `${paid} crystals`],
      ['Available cash', `${state.participants[debtor].crystals} crystals`], ['Remaining debt', `${remaining} crystals`], ['Last die', die]];
    el.replaceChildren(notice, ...rows.map(([label, value]) => {
      const row = node('div', undefined, 'row');
      row.append(node('span', label), node('b', value));
      return row;
    }));
    return;
  }
  const active = state.activeParticipant ? state.participants[state.activeParticipant] : null;
  const paidToll = obligation?.status === 'paid' && obligation.landingId === state.lastLanding?.id ? `Toll paid: ${obligation.amount} C · ` : '';
  let needs = 'Waiting…';
  if (state.matchResult) needs = 'Match complete';
  else if (paused) needs = reconnecting;
  else if (state.combatResult) needs = state.pvpDecision?.actors && !state.pvpDecision.actors.includes(local) ?
    'Waiting for opponent to continue' : 'Continue from the combat result';
  else if (state.combatChoice) needs = state.combatChoice.controller === local ? 'Your input is required in combat' : `${opponent} is choosing a combat effect`;
  else if (state.phase === PHASES.EQUIPMENT) {
    const { actor, battle, role } = state.equipmentDecision;
    const blocked = equipmentSelectionBlockReason(enteringCombatStatus(battle, role));
    if (actor === local) needs = blocked ? 'Your input: pass equipment (Paralysis)' : 'Your input: choose equipment or pass';
    else needs = blocked ? `${opponent} is passing equipment (Paralysis)` : `${opponent} is choosing equipment`;
  } else if (state.phase === PHASES.COMBAT) needs = 'Resolving invasion…';
  else if (state.phase === PHASES.LANDING_DECISION) {
    const decision = getLandingDecision(state, active?.id);
    needs = state.localParticipant && active?.id !== local ? 'Opponent is resolving the enemy landing' :
      decision.ok && !decision.toll ? 'Enemy territory · No toll due' : 'Resolve the enemy landing';
  }
  else if (state.exchangeVisit) needs = state.exchangeVisit.actor === local ? 'Exchange: trade or pass' : `${opponent} is considering a trade`;
  else if (state.movement?.kind === 'choosing-direction') needs = active?.id === local ? 'Choose your movement direction' : `${opponent} is choosing a route`;
  else if (state.movement?.kind === 'transport') needs = 'Resolving transportation landing…';
  else if (state.movement?.kind === 'skipped') needs = 'Die roll skipped';
  else if (state.movement?.kind === 'route' && state.movement.path.length === 0) needs = 'Resolving current space…';
  else if (state.movement) needs = 'Moving…';
  else if (state.pendingDiscard?.actor === local) needs = `Choose a card, then confirm discard (${state.participants[local].hand.length}/${HAND_LIMIT}).`;
  else if (state.pendingDiscard?.actor === remote) needs = `${opponent} is choosing a discard`;
  else if (state.phase === PHASES.SPELL_CHOICE) needs = state.activeParticipant === remote ?
    `${opponent} is resolving a private choice` : 'Choose a card to resolve your spell';
  else if (state.phase === PHASES.SPELL || state.phase === PHASES.SECOND_SPELL) needs = state.activeParticipant === remote ?
    `${opponent} is choosing a spell` : state.phase === PHASES.SPELL ? 'Cast or pass before movement' : 'Cast or pass before ending your turn';
  else if (state.quickAction) needs = state.quickAction.actor === local ?
    `Quick action · Command space ${state.quickAction.spaceId} or decline` : `${opponent} has a Quick action at space ${state.quickAction.spaceId}`;
  else if (state.activeParticipant === remote) needs = state.localParticipant ? 'Opponent’s turn' : 'Rival is acting automatically';
  else if (state.phase === PHASES.MOVE) needs = usesPhase40(state) ? 'Choose dice to move' : 'Select Roll to move';
  else if (state.phase === PHASES.END) needs = 'Ready to end your turn';
  else if (state.phase === PHASES.POST_MOVE) needs = `${paidToll}${actions?.end ? 'Ready to end your turn' : 'Choose an action or pass'}`;
  else if (state.phase === PHASES.LANDING) needs = `${paidToll}${state.boardActionUsed ? 'Board action used' : 'Board action optional'}`;
  const order = state.turnOrder.map(id => participantName(state, id)).join(' → ');
  el.innerHTML = `
    <div class="row"><span>Active</span><b style="color:${active ? participantColor(state, active.id) : '#fff'}">${active ? participantName(state, active.id) : '—'}</b></div>
    <div class="row"><span>Round</span><b>${state.round}</b></div>
    <div class="row"><span>Phase</span><b>${displayPhase(state.phase)}</b></div>
    <div class="row"><span>Last die</span><b>${die}</b></div>
    <div class="row"><span>Turn order</span><b>${order}</b></div>
    <div class="needs">${needs}</div>`;
}

const renderedLogs = new WeakMap();

export function renderLog(el, state) {
  const previous = renderedLogs.get(el);
  const first = state.logStart ?? 0;
  const end = first + state.log.length;
  const sameLog = state.localParticipant ? previous?.matchId === state.matchId && previous?.local === state.localParticipant :
    previous?.entries === state.log;
  const reset = !sameLog || first < previous.first || first > previous.end || end < previous.end;
  const start = reset ? 0 : previous.end - first;
  if (!reset && first === previous.first && end === previous.end) return;
  // Follow new entries only if the reader was already at the end.
  const atEnd = reset || el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
  if (reset) el.replaceChildren();
  else for (let expired = previous.first; expired < first; expired++) el.firstElementChild?.remove();
  for (let i = start; i < state.log.length; i++) {
    const { kind, text } = state.log[i];
    const line = document.createElement('div');
    line.className = `log-${kind}`;
    line.textContent = localizeText(state, text);
    el.appendChild(line);
  }
  renderedLogs.set(el, { entries: state.log, first, end, matchId: state.matchId, local: state.localParticipant });
  if (atEnd) el.scrollTop = el.scrollHeight;
}

export function renderStaticStatus(el, rulesVersion = PHASE_40_RULES_VERSION) {
  el.innerHTML = staticStatusRows({ rulesVersion });
}

const staticStatusRows = state => `<div class="row"><span>Round limit</span><b>${CONFIG.roundLimit}</b></div>
  <div class="row"><span>Victory target</span><b>${victoryTarget(state)} power</b></div>
  <div class="row"><span>Rules</span><b>${RULES_PROFILE}</b></div>`;

export function renderStatus(el, state, cardsById) {
  const { participants } = deriveEconomy(state);
  const local = matchViewActor(state);
  const order = [local, opposingSide(local)];
  el.innerHTML = `<h3>STATUS</h3>${staticStatusRows(state)}${order.map(id => participantHtml(state, state.participants[id], participants[id])).join('')}`;
  el.querySelectorAll('.pcard').forEach((panel, index) => {
    renderParticipantStatuses(panel, state, state.participants[order[index]], cardsById);
  });
}

const renderedParticipantStats = new WeakMap();
const formatNumber = value => value.toLocaleString('en-US');

export function renderParticipantPanels(el, state) {
  const { participants } = deriveEconomy(state);
  const local = matchViewActor(state);
  const localPanel = el.querySelector(`[data-participant="${local}"]`);
  if (localPanel && localPanel !== el.firstElementChild) el.prepend(localPanel);
  for (const panel of el.querySelectorAll('[data-participant]')) {
    const stats = panel.querySelector('.participant-stats');
    const { participant } = panel.dataset;
    const { wallet, totalPower } = participants[participant];
    const details = panel.querySelector('.participant-details');
    const player = state.participants[participant];
    const label = participantName(state, participant);
    panel.dataset.perspective = local === participant ? 'local' : 'opponent';
    const possessive = label === 'You' ? 'Your' : label;
    panel.setAttribute('aria-label', `${possessive} status`);
    const selector = panel.querySelector('.participant-select');
    if (selector && selector.textContent !== label) selector.textContent = label;
    const count = getParticipantStatuses(player).length;
    if (details) {
      const badge = details.querySelector('.participant-status-count');
      badge.hidden = !count;
      badge.textContent = count || '';
      details.classList.toggle('has-status', count > 0);
      details.setAttribute('aria-label', `${possessive} details${count ? `, ${count} active ${count === 1 ? 'status' : 'statuses'}` : ''}`);
    }
    const previous = renderedParticipantStats.get(stats);
    if (!previous) {
      stats.innerHTML = `<div class="row wallet-row"><span>Wallet</span><b></b></div>
        <div class="row power-row"><span>Total Power</span><b></b></div>
        <div class="participant-dice" role="group" aria-label="Available dice" hidden></div>`;
    }
    if (previous?.wallet !== wallet) stats.querySelector('.wallet-row b').textContent = `${formatNumber(wallet)} C`;
    if (previous?.totalPower !== totalPower) stats.querySelector('.power-row b').textContent = formatNumber(totalPower);
    const dice = player.diceBag?.dice;
    const selectable = local === participant;
    const diceKey = dice && JSON.stringify([selectable, dice]);
    if (previous?.diceKey !== diceKey) {
      const row = stats.querySelector('.participant-dice');
      settleDiceRow(row);
      delete row.dataset.stage;
      row.hidden = !dice;
      if (!dice?.length) row.textContent = dice ? 'Dice bag empty' : '';
      else row.replaceChildren(...dice.map((die, index) => {
        const square = createDieSquare(die, index, { selectable });
        square.classList.add('public-die');
        if (selectable) {
          square.disabled = true;
          square.setAttribute('aria-haspopup', 'dialog');
          square.setAttribute('aria-controls', 'die-selection-dialog');
        }
        return square;
      }));
    }
    renderedParticipantStats.set(stats, { wallet, totalPower, diceKey });
  }
}

export function renderParticipantDetails(dialog, state, id, cardsById) {
  const participant = state.participants[id];
  dialog.dataset.participant = id;
  dialog.dataset.perspective = matchViewActor(state) === id ? 'local' : 'opponent';
  const label = participantName(state, id);
  dialog.querySelector('#participant-title').textContent = `${label === 'You' ? 'Your' : label} Details`;
  const body = dialog.querySelector('#participant-info');
  body.innerHTML = participantHtml(state, participant, deriveEconomy(state).participants[id]);
  renderParticipantStatuses(body.querySelector('.pcard'), state, participant, cardsById);
  return body;
}

export function renderMenuTurn(el, state) {
  const active = state.participants[state.activeParticipant];
  const roll = state.lastRoll;
  const statuses = active ? getParticipantStatuses(active) : [];
  const fields = [
    ['Active participant', participantName(state, active?.id) ?? '—'], ['Current round', state.round], ['Current phase', displayPhase(state.phase)],
    ['Last committed die', roll ? `${roll.value} · ${participantName(state, roll.participant)}` : '—'],
    ['Die source', roll ? rollModifierNames(roll) : '—'],
    ...(statuses.length ? [['Active statuses', statuses.length]] : []),
    ['Turn order', state.turnOrder.map(id => participantName(state, id)).join(' → ')],
  ];
  el.replaceChildren(...fields.map(([label, value]) => {
    const row = node('div', undefined, 'row');
    row.append(node('span', label), node('b', value));
    return row;
  }));
}

export function renderMatchResult(dialog, result, localParticipant) {
  const local = localParticipant ?? 'player';
  const opponent = opposingSide(local);
  const remoteName = localParticipant ? 'Opponent' : 'Rival';
  const outcome = result.winner === local ? 'Victory' : result.winner === opponent ? 'Defeat' : 'Draw';
  const winner = result.winner === local ? (localParticipant ? 'You' : 'Player') : remoteName;
  const reasons = {
    'base-victory': `${winner} reached Base with at least ${victoryTarget(result).toLocaleString('en-US')} Total Power.`,
    'round-limit': result.winner ? `${winner} finished the round limit with higher Total Power.` : 'Both sides finished the round limit with equal Total Power.',
    concession: localParticipant ? (result.winner === local ? 'Opponent conceded the match.' : 'You conceded the match.') : 'Player conceded the match.',
    'dev-victory': 'Development shortcut: victory granted to the Player.',
  };
  dialog.dataset.outcome = outcome.toLowerCase();
  dialog.querySelector('#match-result-title').textContent = outcome;
  const rewardNote = ['concession', 'dev-victory'].includes(result.reason) ? ' Rewards require normal match completion.' : '';
  dialog.querySelector('#match-result-reason').textContent = `${reasons[result.reason]} Final round: ${result.finalRound}.${rewardNote}`;
  const player = result.participants[local];
  const remote = result.participants[opponent];
  const headings = dialog.querySelectorAll('thead th');
  if (headings[1]) headings[1].textContent = localParticipant ? 'You' : 'Player';
  if (headings[2]) headings[2].textContent = remoteName;
  const rows = [['Wallet crystals', 'wallet'], ['Owned territory value', 'ownedValue'], ['Share market value', 'shareValue'],
    ['Territories owned', 'territoryCount'], ['Completed laps', 'lapsCompleted'], ['Total Power', 'totalPower']];
  dialog.querySelector('tbody').replaceChildren(...rows.map(([label, key]) => {
    const row = node('tr');
    const heading = node('th', label);
    heading.scope = 'row';
    row.append(heading, node('td', player[key].toLocaleString('en-US')), node('td', remote[key].toLocaleString('en-US')));
    return row;
  }));
}

export function renderInspector(el, state, cardsById, onCommands, commandsBySpace) {
  const local = matchViewActor(state);
  const id = state.selectedSpaceId;
  const globals = activeGlobalEffects(state, cardsById);
  if (id === null) {
    el.innerHTML = `<h3>INSPECTOR</h3><p class="hint">Click any board space to inspect it.</p>`;
    appendGlobalEffects(el);
    return;
  }
  const space = MAP.spaces[id];
  const territory = state.territories[id];
  const type = SPACE_TYPES[territory?.element.toLowerCase()] ?? SPACE_TYPES[space.type];
  const here = Object.values(state.participants).filter(p => p.position === id);
  const grid = node('div', undefined, 'inspector-grid');
  const heading = node('h3', 'INSPECTOR');
  el.replaceChildren(heading, grid);
  function group(title, fields) {
    const section = node('section', undefined, 'inspector-group');
    section.append(node('h4', title));
    for (const [label, value] of fields) {
      const row = node('div', undefined, 'row');
      row.append(node('span', label), node('b', value));
      section.append(row);
    }
    grid.append(section);
    return section;
  }
  const spaceFields = [['Space ID', id], [type.special ? 'Type' : 'Terrain', type.label], ['Grid (row, col)', `${space.row}, ${space.col}`],
    ['Movement tokens', here.map(p => participantName(state, p.id)).join(', ') || '—']];
  if (type.special) {
    group('Special space', spaceFields);
    if (space.type === 'exchange') {
      const { market } = deriveEconomy(state);
      group('Share prices', CHAIN_ELEMENTS.map(element => [element, `${market[element].price} C`]));
      el.append(node('p', 'Land here on your turn to buy or sell once. Trading uses no board action.', 'hint'));
    }
    el.append(node('p', 'Special space: not claimable.', 'notclaim'));
  } else {
    const valuation = deriveEconomy(state).territories[id];
    group('Territory', [...spaceFields, ['Owner', valuation ? participantName(state, valuation.owner) : 'None (vacant)'], ['Level', territory.level]]);
    const values = usesPhase40(state) ? [] : [['Base value', `${territory.baseValue} crystals`]];
    if (valuation) {
      values.push(['Unchained value', `${valuation.unchainedValue} crystals`], ['Current value', `${valuation.value} crystals`],
        ['Chain count', valuation.chainSize], ['Chain multiplier', `×${(valuation.multiplierTenths / 10).toFixed(1)}`]);
      if (!usesPlaytestRules(state)) values.push(['Toll rate', `${valuation.tollPercent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`]);
      values.push(['Current toll', `${valuation.toll} crystals`]);
    }
    const economy = group('Value & toll', values);
    if (!valuation) economy.append(node('p', 'No collectible toll or owned value.', 'hint'));
    const { creature } = territory;
    const definition = creature && cardsById?.[creature.instance.cardId];
    const occupant = [['Creature', definition?.name ?? creature?.instance.cardId ?? 'None']];
    const readiness = creatureReadinessReason(state, creature);
    if (definition) occupant.push(['Affinity', affinityLabel(definition)]);
    if (creature) occupant.push(['Attack', creature.attack], ['Health', `${creature.health} / ${creature.maxHealth}`]);
    const attachment = creature?.attachment;
    const gear = attachment && cardsById?.[attachment.instance.cardId];
    if (creature && usesPhase40(state)) occupant.push(['Equipment', gear ? `${gear.name} · ${attachment.pricePaid} C paid` : 'Empty']);
    const unit = group('Occupant', occupant);
    if (gear?.printedText) unit.append(node('p', gear.printedText, 'printed-text'));
    if (readiness) unit.append(node('p', readiness, 'hint'));
    const rules = cardRulesText(definition, usesPhase40(state));
    if (rules) unit.append(node('p', rules, 'printed-text'));
    const status = creature && statusDetails(territory.status, state, cardsById);
    if (status) {
      const effect = group('Territory status', [['Status', status.name]]);
      appendStatusDetails(effect, status);
    }

    if (onCommands && !matchViewInputBlocked(state)) {
      const site = checkCommandSite(state, local, id);
      if (site.ok) {
        const actions = commandsBySpace ? commandsBySpace.get(id) ?? [] : legalTerritoryCommands(state, id, cardsById, local);
        if (actions.length) {
          const row = node('div', undefined, 'inspector-action-row inspector-actions');
          for (const [kind, label] of Object.entries(TERRITORY_ACTIONS)) {
            const action = actions.find(action => action.kind === kind);
            if (kind !== 'commands' && !action) continue;
            const button = node('button', label, kind === 'commands' ? 'deck-control territory-open' : 'deck-control');
            button.type = 'button';
            button.dataset.territoryAction = kind;
            button.setAttribute('aria-haspopup', 'dialog');
            button.setAttribute('aria-controls', 'territory-dialog');
            if (action) button.title = `${action.costs.join(' / ')} C`;
            button.onclick = () => onCommands(state, id, kind);
            row.append(button);
          }
          grid.before(row);
        }
      } else {
        const summon = checkSummonSite(state, local);
        const costs = summon.ok && summon.spaceId === id && cardsById ? new Set(state.participants[local].hand.flatMap(({ instanceId }) => {
          const quote = checkSummon(state, local, instanceId, cardsById);
          return quote.ok ? [quote.cost] : [];
        })) : new Set();
        const action = costs.size ? `Summon: ${[...costs].sort((a, b) => a - b).join(' / ')} C. ` :
          !state.combatResult && state.tollObligation?.status === 'pending' && valuation?.owner === local && state.tollObligation.debtor === local ? `Release for ${valuation.value} C in Sell Assets. ` : '';
        el.append(node('p', action + site.reason, 'hint command-hint'));
      }
    }
  }
  for (const status of Object.values(state.areaStatuses ?? {})) {
    const details = statusDetails(status, state, cardsById);
    if (details) appendStatusDetails(group('Area status', [['Status', details.name]]), details);
  }
  appendGlobalEffects(grid);
  for (const p of here) {
    for (const active of getParticipantStatuses(p)) {
      const status = statusDetails(active, state, cardsById);
      el.append(node('p', `${participantName(state, p.id)} · ${status.name}${status.deadline ? ` · ${status.deadline}` : ''}`, 'hint'));
    }
  }

  function appendGlobalEffects(container) {
    if (!globals.length) return;
    const effectSummary = node('section', undefined, 'inspector-group');
    effectSummary.append(node('h4', 'Deployed global effects'));
    for (const { label, description, sources } of globals) {
      const row = node('div', undefined, 'movement-status');
      const locations = sources.map(({ cardName, spaceId, controller }) => `${cardName} · ${participantName(state, controller)} · Space ${spaceId}`);
      row.append(node('b', label), node('div', description), node('div', locations.join(' / ')));
      effectSummary.append(row);
    }
    container.append(effectSummary);
  }
}
