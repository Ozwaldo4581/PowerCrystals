import { MAP, SPACE_TYPES, CONFIG, RULES_PROFILE } from './config.js';
import { CHAIN_ELEMENTS, deriveEconomy, ownedTerritoryCount, territoryOwner } from './economy.js';
import { checkCommandSite, checkSummon, checkSummonSite, getLandingDecision, HAND_LIMIT, PHASES } from './rules.js';
import { legalTerritoryCommands, TERRITORY_ACTIONS } from './territory-view.js';
import { cardNode as node } from './card-detail.js';
import { movementRule } from './movement-status.js';
import { getParticipantStatuses, statusDeadline, statusDefinition } from './shared-status.js';
import { enteringCombatStatus, equipmentSelectionBlockReason } from './status-rule-gates.js';
import { affinityLabel } from './affinities.js';
import { activeGlobalEffects } from './deployed-effects.js';

const TOKEN_COLORS = { player: '#5fd3f3', rival: '#e86a6a' };

function statusDetails(status, state, cardsById) {
  const rule = statusDefinition(status?.id);
  if (!rule) return null;
  const source = cardsById?.[status.sourceCardId]?.name ?? rule.name;
  const controller = state.participants[status.appliedBy]?.name;
  return { ...rule, deadline: status.expiry && statusDeadline(status, state.participants, state),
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
  const focusedSpace = boardEl.contains(document.activeElement) ? document.activeElement.dataset.spaceId : undefined;
  const fixedCenter = boardEl.querySelector('[data-board-center]');
  const cells = document.createDocumentFragment();
  for (const space of MAP.spaces) {
    const territory = state.territories[space.id];
    const type = SPACE_TYPES[territory?.element.toLowerCase()] ?? SPACE_TYPES[space.type];
    const eligible = tokenPulse?.stage !== 'arrival' && state.activeParticipant !== null && checkCommandSite(state, state.activeParticipant, space.id).ok;
    const releasable = !state.combatResult && state.tollObligation?.status === 'pending' && state.tollObligation.debtor === 'player' && territoryOwner(state, space.id) === 'player';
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
      const ownerName = state.participants[owner].name;
      const status = statusDetails(territory.status, state, cardsById);
      cell.classList.add('owned');
      cell.style.setProperty('--owner', TOKEN_COLORS[owner]);
      cell.setAttribute('aria-label', `Space ${space.id}, ${type.label}, ${ownerName}, level ${level}, ${creatureName}, Attack ${creature.attack}, Health ${creature.health} of ${creature.maxHealth}${status ? `, ${status.name} status` : ''}${eligible ? ', command eligible' : releasable ? ', available for liquidation' : ''}`);
      const marker = node('span', space.id, 'space-id-mark');
      marker.append(node('span', ownerName[0], 'owner-mark'));
      if (status) {
        const indicator = node('span', '◆', 'status-indicator');
        indicator.title = status.name;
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
        token.title = p.name;
        token.dataset.participant = p.id;
        token.innerHTML = crystalSvg(TOKEN_COLORS[p.id], 22);
        if (tokenPulse?.actor === p.id) {
          token.dataset.pulse = tokenPulse.stage;
          token.style.setProperty('--pulse-duration', `${tokenPulse.duration}ms`);
          token.style.setProperty('--pulse-color', TOKEN_COLORS[p.id]);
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
      <div class="owner-legend"><span style="--owner:${TOKEN_COLORS.player}">P · Player</span><span style="--owner:${TOKEN_COLORS.rival}">R · Rival</span>${boardEl.querySelector('.command-ready') ? '<span class="command-key">▸ Command eligible</span>' : ''}</div>`;
    boardEl.appendChild(center);
  }
  if (focusedSpace !== undefined) {
    boardEl.querySelector(`[data-space-id="${focusedSpace}"]`)?.focus({ preventScroll: true });
  }
}

function participantHtml(state, p, { wallet, ownedValue, shareValue, totalPower, chains }) {
  const cp = (v) => (v ? '<b class="on">visited</b>' : '<span class="off">unvisited</span>');
  return `<div class="pcard" style="border-color:${TOKEN_COLORS[p.id]}">
    <div class="pname" style="color:${TOKEN_COLORS[p.id]}">${crystalSvg(TOKEN_COLORS[p.id], 14)} ${p.name.toUpperCase()}</div>
    <div class="row wallet-row"><span>Wallet</span><b>${wallet} crystals</b></div>
    <div class="row"><span>Owned land value</span><b>${ownedValue}</b></div>
    <div class="row"><span>Share value</span><b>${shareValue}</b></div>
    <div class="row power-row"><span>Total Power</span><b>${totalPower.toLocaleString('en-US')} / ${CONFIG.victoryTarget.toLocaleString('en-US')}</b></div>
    <progress class="goal-progress" aria-label="${p.name} Total Power toward ${CONFIG.victoryTarget}" max="${CONFIG.victoryTarget}" value="${totalPower}"></progress>
    ${!state.matchResult && totalPower >= CONFIG.victoryTarget ? '<div class="goal-ready">Return to Base</div>' : ''}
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
  const obligation = state.tollObligation;
  const die = state.lastRoll ? `${state.lastRoll.value} · ${rollModifierNames(state.lastRoll)} (${state.participants[state.lastRoll.participant].name})` : '—';
  if (!state.combatChoice && !state.combatResult && obligation?.status === 'pending') {
    const { debtor, creditor, spaceId, amount, paid, remaining } = obligation;
    const labels = { toll: 'Original toll', spell: 'Spell obligation' };
    const recipient = state.participants[creditor]?.name ?? 'the bank';
    const source = obligation.kind === 'toll' ? `at space ${spaceId}` : `for ${obligation.sourceName ?? 'a mandatory payment'}`;
    const notice = node('p', undefined, 'debt-notice');
    notice.setAttribute('role', 'status');
    notice.append(node('b', debtor === 'player' ? 'Liquidation required' : 'Rival is liquidating'), node('br'),
      `${state.participants[debtor].name} owes ${recipient} ${source}.`);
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
  else if (state.combatResult) needs = 'Continue from the combat result';
  else if (state.combatChoice) needs = state.combatChoice.controller === 'player' ? 'Your input is required in combat' : 'Rival is choosing a combat effect';
  else if (state.phase === PHASES.EQUIPMENT) {
    const { actor, battle, role } = state.equipmentDecision;
    const blocked = equipmentSelectionBlockReason(enteringCombatStatus(battle, role));
    if (actor === 'player') needs = blocked ? 'Your input: pass equipment (Paralysis)' : 'Your input: choose equipment or pass';
    else needs = blocked ? 'Rival is passing equipment (Paralysis)' : 'Rival is choosing equipment';
  } else if (state.phase === PHASES.COMBAT) needs = 'Resolving invasion…';
  else if (state.phase === PHASES.LANDING_DECISION) {
    const decision = getLandingDecision(state, active?.id);
    needs = decision.ok && !decision.toll ? 'Enemy territory · No toll due' : 'Resolve the enemy landing';
  }
  else if (state.exchangeVisit) needs = state.exchangeVisit.actor === 'player' ? 'Exchange: trade or pass' : 'Rival is considering a trade';
  else if (state.movement?.kind === 'choosing-direction') needs = active.id === 'player' ? 'Choose your movement direction' : 'Rival is choosing a route';
  else if (state.movement?.kind === 'transport') needs = 'Resolving transportation landing…';
  else if (state.movement?.kind === 'skipped') needs = 'Die roll skipped';
  else if (state.movement?.kind === 'route' && state.movement.path.length === 0) needs = 'Resolving current space…';
  else if (state.movement) needs = 'Moving…';
  else if (state.pendingDiscard?.actor === 'player') needs = `Choose a card, then confirm discard (${state.participants.player.hand.length}/${HAND_LIMIT}).`;
  else if (state.pendingDiscard?.actor === 'rival') needs = 'Rival is choosing a discard';
  else if (state.phase === PHASES.SPELL_CHOICE) needs = state.activeParticipant === 'rival' ? 'Rival is resolving a private choice' : 'Choose a card to resolve your spell';
  else if (state.phase === PHASES.SPELL || state.phase === PHASES.SECOND_SPELL) needs = state.activeParticipant === 'rival' ?
    'Rival is choosing a spell' : state.phase === PHASES.SPELL ? 'Cast or pass before movement' : 'Cast or pass before ending your turn';
  else if (state.quickAction) needs = state.quickAction.actor === 'player' ?
    `Quick action · Command space ${state.quickAction.spaceId} or decline` : `Rival has a Quick action at space ${state.quickAction.spaceId}`;
  else if (state.activeParticipant === 'rival') needs = 'Rival is acting automatically';
  else if (state.phase === PHASES.MOVE) needs = 'Select Roll to move';
  else if (state.phase === PHASES.END) needs = 'Ready to end your turn';
  else if (state.phase === PHASES.POST_MOVE) needs = `${paidToll}${actions?.end ? 'Ready to end your turn' : 'Choose an action or pass'}`;
  else if (state.phase === PHASES.LANDING) needs = `${paidToll}${state.boardActionUsed ? 'Board action used' : 'Board action optional'}`;
  const order = state.turnOrder.map((id) => state.participants[id].name).join(' → ');
  el.innerHTML = `
    <div class="row"><span>Active</span><b style="color:${active ? TOKEN_COLORS[active.id] : '#fff'}">${active ? active.name : '—'}</b></div>
    <div class="row"><span>Round</span><b>${state.round}</b></div>
    <div class="row"><span>Phase</span><b>${displayPhase(state.phase)}</b></div>
    <div class="row"><span>Last die</span><b>${die}</b></div>
    <div class="row"><span>Turn order</span><b>${order}</b></div>
    <div class="needs">${needs}</div>`;
}

const renderedLogs = new WeakMap();

export function renderLog(el, state) {
  const previous = renderedLogs.get(el);
  const reset = previous?.entries !== state.log;
  const start = reset ? 0 : previous.count;
  if (!reset && start === state.log.length) return;
  // Follow new entries only if the reader was already at the end.
  const atEnd = reset || el.scrollHeight - el.clientHeight - el.scrollTop <= 2;
  if (reset) el.replaceChildren();
  for (let i = start; i < state.log.length; i++) {
    const { kind, text } = state.log[i];
    const line = document.createElement('div');
    line.className = `log-${kind}`;
    line.textContent = text;
    el.appendChild(line);
  }
  renderedLogs.set(el, { entries: state.log, count: state.log.length });
  if (atEnd) el.scrollTop = el.scrollHeight;
}

export function renderStaticStatus(el) {
  el.innerHTML = staticStatusRows;
}

const staticStatusRows = `<div class="row"><span>Round limit</span><b>${CONFIG.roundLimit}</b></div>
  <div class="row"><span>Victory target</span><b>${CONFIG.victoryTarget} power</b></div>
  <div class="row"><span>Rules</span><b>${RULES_PROFILE}</b></div>`;

export function renderStatus(el, state, cardsById) {
  const { participants } = deriveEconomy(state);
  el.innerHTML = `<h3>STATUS</h3>${staticStatusRows}
    ${participantHtml(state, state.participants.player, participants.player)}
    ${participantHtml(state, state.participants.rival, participants.rival)}`;
  el.querySelectorAll('.pcard').forEach((panel, index) => {
    renderParticipantStatuses(panel, state, state.participants[index === 0 ? 'player' : 'rival'], cardsById);
  });
}

const renderedParticipantStats = new WeakMap();
const formatNumber = value => value.toLocaleString('en-US');

export function renderParticipantPanels(el, state) {
  const { participants } = deriveEconomy(state);
  for (const panel of el.querySelectorAll('[data-participant]')) {
    const stats = panel.querySelector('.participant-stats');
    const { participant } = panel.dataset;
    const { wallet, totalPower } = participants[participant];
    const details = panel.querySelector('.participant-details');
    const player = state.participants[participant];
    const count = getParticipantStatuses(player).length;
    if (details) {
      const badge = details.querySelector('.participant-status-count');
      badge.hidden = !count;
      badge.textContent = count || '';
      details.classList.toggle('has-status', count > 0);
      details.setAttribute('aria-label', `${player.name} details${count ? `, ${count} active ${count === 1 ? 'status' : 'statuses'}` : ''}`);
    }
    const html = `<div class="row wallet-row"><span>Wallet</span><b>${formatNumber(wallet)} C</b></div>
      <div class="row power-row"><span>Total Power</span><b>${formatNumber(totalPower)}</b></div>`;
    if (renderedParticipantStats.get(stats) !== html) {
      stats.innerHTML = html;
      renderedParticipantStats.set(stats, html);
    }
  }
}

export function renderParticipantDetails(dialog, state, id, cardsById) {
  const participant = state.participants[id];
  dialog.dataset.participant = id;
  dialog.querySelector('#participant-title').textContent = `${participant.name} Details`;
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
    ['Active participant', active?.name ?? '—'], ['Current round', state.round], ['Current phase', displayPhase(state.phase)],
    ['Last committed die', roll ? `${roll.value} · ${state.participants[roll.participant].name}` : '—'],
    ['Die source', roll ? rollModifierNames(roll) : '—'],
    ...(statuses.length ? [['Active statuses', statuses.length]] : []),
    ['Turn order', state.turnOrder.map(id => state.participants[id].name).join(' → ')],
  ];
  el.replaceChildren(...fields.map(([label, value]) => {
    const row = node('div', undefined, 'row');
    row.append(node('span', label), node('b', value));
    return row;
  }));
}

export function renderMatchResult(dialog, result) {
  const outcome = result.winner === 'player' ? 'Victory' : result.winner === 'rival' ? 'Defeat' : 'Draw';
  const winner = result.winner === 'player' ? 'Player' : 'Rival';
  const reasons = {
    'base-victory': `${winner} reached Base with at least ${CONFIG.victoryTarget.toLocaleString('en-US')} Total Power.`,
    'round-limit': result.winner ? `${winner} finished the round limit with higher Total Power.` : 'Both sides finished the round limit with equal Total Power.',
    concession: 'Player conceded the match.',
    'dev-victory': 'Development shortcut: victory granted to the Player.',
  };
  dialog.dataset.outcome = outcome.toLowerCase();
  dialog.querySelector('#match-result-title').textContent = outcome;
  dialog.querySelector('#match-result-reason').textContent = `${reasons[result.reason]} Final round: ${result.finalRound}.`;
  const { player, rival } = result.participants;
  const rows = [['Wallet crystals', 'wallet'], ['Owned territory value', 'ownedValue'], ['Share market value', 'shareValue'],
    ['Territories owned', 'territoryCount'], ['Completed laps', 'lapsCompleted'], ['Total Power', 'totalPower']];
  dialog.querySelector('tbody').replaceChildren(...rows.map(([label, key]) => {
    const row = node('tr');
    const heading = node('th', label);
    heading.scope = 'row';
    row.append(heading, node('td', player[key].toLocaleString('en-US')), node('td', rival[key].toLocaleString('en-US')));
    return row;
  }));
}

export function renderInspector(el, state, cardsById, onCommands, commandsBySpace) {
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
    ['Movement tokens', here.map(p => p.name).join(', ') || '—']];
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
    group('Territory', [...spaceFields, ['Owner', valuation ? state.participants[valuation.owner].name : 'None (vacant)'], ['Level', territory.level]]);
    const values = [['Base value', `${territory.baseValue} crystals`]];
    if (valuation) values.push(['Unchained value', `${valuation.unchainedValue} crystals`], ['Current value', `${valuation.value} crystals`],
      ['Chain count', valuation.chainSize], ['Chain multiplier', `×${(valuation.multiplierTenths / 10).toFixed(1)}`],
      ['Toll rate', `${valuation.tollPercent}%`], ['Current toll', `${valuation.toll} crystals`]);
    const economy = group('Value & toll', values);
    if (!valuation) economy.append(node('p', 'No collectible toll or owned value.', 'hint'));
    const { creature } = territory;
    const definition = creature && cardsById?.[creature.instance.cardId];
    const occupant = [['Creature', definition?.name ?? creature?.instance.cardId ?? 'None']];
    if (definition) occupant.push(['Affinity', affinityLabel(definition)]);
    if (creature) occupant.push(['Attack', creature.attack], ['Health', `${creature.health} / ${creature.maxHealth}`]);
    const unit = group('Occupant', occupant);
    if (definition?.printedText) unit.append(node('p', definition.printedText, 'printed-text'));
    const status = creature && statusDetails(territory.status, state, cardsById);
    if (status) {
      const effect = group('Territory status', [['Status', status.name]]);
      appendStatusDetails(effect, status);
    }

    if (onCommands) {
      const site = checkCommandSite(state, 'player', id);
      if (site.ok) {
        const actions = commandsBySpace ? commandsBySpace.get(id) ?? [] : legalTerritoryCommands(state, id, cardsById);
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
        const summon = checkSummonSite(state, 'player');
        const costs = summon.ok && summon.spaceId === id && cardsById ? new Set(state.participants.player.hand.flatMap(({ instanceId }) => {
          const quote = checkSummon(state, 'player', instanceId, cardsById);
          return quote.ok ? [quote.cost] : [];
        })) : new Set();
        const action = costs.size ? `Summon: ${[...costs].sort((a, b) => a - b).join(' / ')} C. ` :
          !state.combatResult && state.tollObligation?.status === 'pending' && valuation?.owner === 'player' && state.tollObligation.debtor === 'player' ? `Release for ${valuation.value} C in Sell Assets. ` : '';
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
      el.append(node('p', `${p.name} · ${status.name}${status.deadline ? ` · ${status.deadline}` : ''}`, 'hint'));
    }
  }

  function appendGlobalEffects(container) {
    if (!globals.length) return;
    const effectSummary = node('section', undefined, 'inspector-group');
    effectSummary.append(node('h4', 'Deployed global effects'));
    for (const { label, description, sources } of globals) {
      const row = node('div', undefined, 'movement-status');
      const locations = sources.map(({ cardName, spaceId, controller }) => `${cardName} · ${state.participants[controller].name} · Space ${spaceId}`);
      row.append(node('b', label), node('div', description), node('div', locations.join(' / ')));
      effectSummary.append(row);
    }
    container.append(effectSummary);
  }
}
