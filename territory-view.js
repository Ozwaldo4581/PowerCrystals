import { MAP, usesPhase40 } from './config.js';
import { cardRulesText } from './phase-40-card-text.js';
import { CHAIN_ELEMENTS } from './economy.js';
import { checkActivatedAbility, checkCommandSite, creatureMovementTargets, activatedAbilityOptions, previewTerritoryCommand } from './rules.js';
import { activatedAbility } from './activated-abilities.js';
import { cardNode as node } from './card-detail.js';
import { checkEquipment } from './equipment.js';
import { createDeploymentDiscardPicker } from './deployment-cost-view.js';
import { statusDefinition } from './shared-status.js';
import { enteringCombatStatus, equipmentSelectionBlockReason } from './status-rule-gates.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';
import { createMatchConnectionNotice, matchViewActor, matchViewInputBlocked, sameOnlineDecision } from './match-view-state.js';

export function territoryCommandOptions(state, id, cardsById, actor = matchViewActor(state)) {
  const tile = state.territories[id];
  const make = (value, text) => ({ value, text });
  const targetOption = ({ id, label, ok, ...details }) => ({ value: id,
    text: label + (ok === false ? ' · Unavailable' : ''), ok, ...details });
  return {
    improve: Array.from({ length: 5 - tile.level }, (_, i) => make(tile.level + i + 1, `Level ${tile.level + i + 1}`)),
    terrain: CHAIN_ELEMENTS.filter(element => element !== tile.element).map(element => make(element, element)),
    exchange: state.quickAction ? [] : state.participants[actor].hand.flatMap(({ cardId, instanceId }, slot) => {
      const card = cardsById[cardId];
      if (card?.kind !== 'creature') return [];
      const price = quoteCardCost(state, actor, card, cardsById, CARD_USE.DEPLOYMENT);
      return [make(instanceId, `${card.name} · ${cardPriceLabel(price, card.costCrystals)} · Hand slot ${slot + 1}`)];
    }),
    move: creatureMovementTargets(state, actor, id, cardsById).map(targetOption),
    activate: activatedAbilityOptions(state, actor, id, cardsById).map(targetOption),
  };
}

export const TERRITORY_ACTIONS = {
  commands: 'Territory Commands',
  improve: 'Upgrade Territory',
  activate: 'Territory Ability',
  move: 'Move Creature',
};

export function legalTerritoryCommands(state, id, cardsById, actor = matchViewActor(state)) {
  if (!checkCommandSite(state, actor, id).ok) return [];
  return Object.entries(territoryCommandOptions(state, id, cardsById, actor)).flatMap(([kind, options]) => {
    const quotes = options.flatMap(({ value: target, ok }) => {
      if (ok === false) return [];
      const quote = previewTerritoryCommand(state, actor, { kind, spaceId: id, target }, cardsById);
      return quote.ok ? [quote] : [];
    });
    return quotes.length ? [{ kind, costs: [...new Set(quotes.map(({ cost }) => cost))].sort((a, b) => a - b) }] : [];
  });
}

export function createTerritoryView(dialog, session, cardsById, inspector, showTargets = () => {}) {
  const heading = dialog.querySelector('#territory-title');
  const quickLimit = dialog.querySelector('#quick-command-limit');
  const kind = dialog.querySelector('#command-kind');
  const target = dialog.querySelector('#command-target');
  const label = dialog.querySelector('#target-label');
  const details = dialog.querySelector('#command-preview');
  const confirm = dialog.querySelector('#command-confirm');
  const showConnection = createMatchConnectionNotice(dialog, { reconnect: () => session.reconnect?.() });
  let selection = null;
  let quote = null;
  let discardPicker = null;

  function close() {
    session.cancelCommand();
    selection = quote = null;
    discardPicker?.remove();
    discardPicker = null;
    showTargets();
    if (dialog.open) dialog.close();
  }

  function preview() {
    if (!selection) return;
    discardPicker?.remove();
    discardPicker = null;
    const { state, id, options, actor } = selection;
    const option = target.value === '' ? undefined : options[Number(target.value)];
    if (!option) {
      session.cancelCommand();
      quote = null;
      renderQuote(option);
      return;
    }
    const command = { kind: kind.value, spaceId: id, target: option.value };
    function update(discardInstanceIds) {
      quote = session.previewCommand({ ...command, discardInstanceIds });
      renderQuote(option);
    }
    update();
    if (quote?.ok && quote.discardCount) {
      discardPicker = createDeploymentDiscardPicker(quote, state.participants[actor].hand, cardsById, update);
      details.before(discardPicker);
    }
  }

  function paintQuoteControls(option) {
    const { options, state } = selection;
    const boardTargets = option => option?.reference ? [{ kind: 'territory', id: option.reference.spaceId }] :
      option?.destinations ?? (option?.destination ? [option.destination] : []);
    showTargets(options.filter(option => option.ok !== false).flatMap(boardTargets), quote?.ok ? boardTargets(option) : []);
    confirm.disabled = !quote?.ok || quote.awaitingDiscards || matchViewInputBlocked(state);
    showConnection(state);
  }

  function renderQuote(option) {
    const { id, state, actor } = selection;
    const activated = kind.value === 'activate';
    paintQuoteControls(option);
    confirm.textContent = quote?.battle ? 'Confirm movement invasion' : activated && quote?.ok ? `Activate · ${quote.cost} C` : 'Confirm command';
    details.replaceChildren();
    if (activated) {
      const definition = cardsById[state.territories[id].creature.instance.cardId];
      const printed = cardRulesText(definition, usesPhase40(state));
      if (printed) details.append(node('p', printed, 'printed-text'));
      if (selection.blocked) details.append(node('p', selection.blocked, 'command-reason'));
    }
    if (!quote?.ok) {
      details.append(node('p', quote?.reason ?? selection.empty, 'command-reason'));
      return;
    }
    const { before, after, cost, description, battle, movement, summary } = quote;
    const retainsOrigin = movement?.retainsOrigin;
    if (quote.price) {
      const modifiers = cardPriceExplanation(quote.price);
      if (modifiers) details.append(node('p', `Printed ${quote.price.printedCost} C · ${modifiers}.`, 'command-reason'));
    }
    const entryStatus = statusDefinition(quote.entryStatusId);
    if (entryStatus) details.append(node('p', `Entry Status · ${entryStatus.name}.`, 'command-reason'));
    if (quote.grantsQuickAction) details.append(node('p', 'Quick action will offer one immediate command here.', 'command-reason'));
    if (quote.readyOnEntry) details.append(node('p', 'Quick Action · ready immediately.', 'command-reason'));
    if (movement || kind.value === 'exchange') {
      const status = statusDefinition(state.territories[movement?.originId ?? id].status?.id);
      if (status) {
        const clearing = retainsOrigin ? `The original keeps ${status.name}; the moving copy starts without it.` :
          `${status.name} will clear when the creature ${kind.value === 'exchange' ? 'returns to your hand' : 'moves'}.`;
        details.append(node('p', clearing, 'command-reason'));
      }
    }
    if (movement && !battle) {
      const { originId, destinationId } = movement;
      const origin = state.territories[originId];
      const destination = state.territories[destinationId];
      const originResult = retainsOrigin ? ' · original Pollen Swarm stays' : ' → vacant Level 1';
      details.append(node('p', `Origin: Space ${originId} · ${origin.element} · Level ${origin.level}${originResult}. ` +
        `Destination: vacant Space ${destinationId} · ${destination.element} · Level ${destination.level}. ` +
        (retainsOrigin ? 'A new copy moves with the same permanent stats.' : 'The creature keeps its current Health.') +
        ' Your token stays in place.', 'command-reason'));
    }
    if (battle) {
      const originId = battle.originId ?? id;
      const origin = state.territories[originId];
      const { invader, defender } = battle;
      const name = fighter => cardsById[fighter.cardId].name;
      const equipmentState = retainsOrigin ? state : { ...state, territories: { ...state.territories,
        [originId]: { ...origin, owner: null, creature: null } } };
      const options = role => {
        const fighter = battle[role];
        const status = enteringCombatStatus(battle, role);
        const blocked = equipmentSelectionBlockReason(status);
        if (blocked) return blocked;
        const owner = { ...state.participants[fighter.controller], crystals: after.participants[fighter.controller].wallet };
        const legal = owner.hand.flatMap(copy => {
          const choice = checkEquipment(owner, fighter.cardId, copy.instanceId, cardsById, equipmentState, status, fighter.attachment);
          return choice.ok ? [`${cardsById[copy.cardId].name} (${choice.equipment.assist ? 'Assist · ' : ''}${choice.equipment.cost} C)`] : [];
        });
        return ['Pass', ...new Set(legal)].join(', ');
      };
      const facts = node('dl', undefined, 'command-economy');
      for (const [label, value] of [
        ['Origin', `Space ${originId} · ${origin.element} · Level ${origin.level}`],
        [retainsOrigin ? 'Value at retained origin' : 'Value lost at origin', `${before.territories[originId].value} C → ${after.territories[originId]?.value ?? 0} C`],
        [retainsOrigin ? 'New moving copy' : 'Moving creature', `${name(invader)} · ATK ${invader.permanentAttack} · HP ${invader.permanentCurrentHealth}/${invader.permanentMaxHealth}`],
        ['Destination', `Space ${battle.spaceId} · ${battle.terrain} · Level ${battle.level}`],
        ['Defender', `${name(defender)} · HP ${defender.permanentCurrentHealth}/${defender.permanentMaxHealth}`],
        ['Your equipment options', options('invader')],
        ...(usesPhase40(state) ? [] : [[state.localParticipant ? 'Opponent equipment options' : 'Rival equipment options', options('defender')]]),
      ]) facts.append(node('dt', label), node('dd', value));
      const originResult = retainsOrigin ? 'The original Pollen Swarm stays at the origin. Only its new copy enters combat.' :
        'The origin becomes vacant and resets to Level 1 even if the invasion fails. The creature never returns there automatically.';
      details.append(node('p', originResult, 'command-reason'),
        facts, node('p', `${activated ? 'Activated movement' : 'Normal movement'} pays no printed summon cost and creates no landing toll. ` +
          'Both sides choose equipment after confirmation; only chosen cards are paid for.'));
    }
    const previous = before.participants[actor];
    const projected = after.participants[actor];
    const change = (a, b) => `${a} → ${b}`;
    const economy = node('dl', undefined, 'command-economy');
    for (const [name, value] of [
      ['Cost', `${cost} crystals`],
      ['Wallet', change(previous.wallet, projected.wallet)],
      [battle && !retainsOrigin ? 'Owned land value after vacating' : 'Owned land value', change(previous.ownedValue, projected.ownedValue)],
      ['Share value', change(previous.shareValue, projected.shareValue)],
      [battle && !retainsOrigin ? 'Total Power after vacating' : 'Total Power', change(previous.totalPower, projected.totalPower)],
    ]) economy.append(node('dt', name), node('dd', value));
    const payment = quote.automaticProtection && cost ? ' The listed activation cost still applies.' : '';
    const result = `${summary ?? description}${payment}`;
    details.append(node('p', result[0].toUpperCase() + result.slice(1), 'command-result'), economy);
    const prices = CHAIN_ELEMENTS.filter(element => before.market[element].price !== after.market[element].price);
    if (prices.length) details.append(node('p', `Share prices · ${prices.map(element => `${element} ${change(before.market[element].price, after.market[element].price)} C`).join(' / ')}`, 'command-chain'));
    if (kind.value === 'terrain' || movement || activated) {
      const chains = CHAIN_ELEMENTS.map(element => `${element} ${change(previous.chains[element], projected.chains[element])}`);
      details.append(node('p', `${battle && !retainsOrigin ? 'Chains after vacating' : 'Chains'} · ${chains.join('  /  ')}`, 'command-chain'));
      if (battle) {
        const captured = quote.ifCaptured.participants[actor];
        const onCapture = CHAIN_ELEMENTS.map(element => `${element} ${change(projected.chains[element], captured.chains[element])}`);
        details.append(node('p', `If you capture · ${onCapture.join('  /  ')}`, 'command-chain'));
      }
    }
    if (kind.value !== 'exchange') {
      const table = node('table', undefined, 'command-lands');
      const head = table.createTHead().insertRow();
      for (const title of ['Space', 'Land value', 'Toll']) {
        const th = node('th', title);
        th.scope = 'col';
        head.append(th);
      }
      const body = table.createTBody();
      for (const space of MAP.spaces) {
        const old = before.territories[space.id];
        const next = after.territories[space.id];
        if (old?.owner !== actor && next?.owner !== actor) continue;
        if (space.id !== id && old?.value === next?.value && old?.toll === next?.toll) continue;
        const row = body.insertRow();
        for (const text of [space.id, change(old?.value ?? 0, next?.value ?? 0), change(old?.toll ?? 0, next?.toll ?? 0)]) row.append(node('td', text));
      }
      details.append(table);
    }
  }

  function fillTargets() {
    if (!selection) return;
    const { state, id, actor } = selection;
    const options = territoryCommandOptions(state, id, cardsById, actor)[kind.value];
    label.textContent = { improve: 'Target level', terrain: 'New element', exchange: 'Incoming creature', move: 'Destination', activate: 'Ability target' }[kind.value];
    selection.options = options;
    selection.empty = { improve: 'This territory is already at level 5.', exchange: 'You have no creatures in hand.',
      activate: 'There are no eligible targets for this ability.', move: 'There are no destinations within this creature’s range.' }[kind.value];
    const site = checkCommandSite(state, actor, id, kind.value);
    if (!site.ok) selection.empty = site.reason;
    selection.blocked = '';
    let needsChoice = false;
    if (kind.value === 'activate') {
      const choice = checkActivatedAbility(state, actor, id, cardsById);
      if (!choice.ok) selection.empty = choice.reason;
      else selection.blocked = [...new Set(choice.blockedTargets.map(target => target.reason))].join(' ');
      if (choice.decision) {
        label.textContent = 'Creature to copy';
        needsChoice = choice.decision.options.length > 1;
        if (needsChoice) selection.empty = 'Choose a creature tied for highest Max Health.';
      }
    }
    target.replaceChildren(...options.map(({ text }, i) => new Option(text, String(i))));
    if (needsChoice) {
      const prompt = new Option('Choose a creature', '');
      prompt.disabled = true;
      target.prepend(prompt);
      target.value = '';
    }
    if (!options.length) target.add(new Option('No choices available', ''));
    target.disabled = !options.length;
    if (!needsChoice && (kind.value === 'activate' || state.quickAction || kind.value === selection.preferredKind)) {
      const legal = options.findIndex(option => previewTerritoryCommand(state, actor,
        { kind: kind.value, spaceId: id, target: option.value }, cardsById).ok);
      if (legal >= 0) target.selectedIndex = legal;
    }
    preview();
  }

  kind.addEventListener('change', fillTargets);
  target.addEventListener('change', preview);
  dialog.querySelector('#command-cancel').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  confirm.addEventListener('click', () => {
    if (!quote?.ok || quote.awaitingDiscards || matchViewInputBlocked(selection?.state)) return;
    const invasion = Boolean(quote.battle);
    const online = Boolean(selection.state.localParticipant);
    const exchanging = kind.value === 'exchange';
    if (session.confirmCommand(quote)) {
      if ((online || exchanging) && dialog.open) close();
      if (!invasion) inspector.focus({ preventScroll: true });
    } else {
      confirm.disabled = true;
      quote = null;
      details.replaceChildren(node('p', 'That command is no longer available. Choose another option or close this panel.', 'command-reason'));
    }
  });
  return {
    open(state, id, preferredKind) {
      const actor = matchViewActor(state);
      if (dialog.open || matchViewInputBlocked(state) || !checkCommandSite(state, actor, id).ok) return;
      selection = { state, id, preferredKind, actor };
      const { level, element, creature } = state.territories[id];
      const quick = state.quickAction?.actor === actor;
      if (quickLimit) quickLimit.hidden = !quick;
      for (const option of kind.options) option.disabled = !checkCommandSite(state, actor, id, option.value).ok;
      const activation = kind.querySelector('option[value="activate"]');
      if (activation) {
        const ability = activatedAbility(creature.instance.cardId);
        activation.hidden = !ability;
        activation.disabled ||= !ability;
        activation.textContent = ability ? `Activated Ability · ${ability.cost} C` : 'Activated Ability';
      }
      heading.textContent = `${quick ? 'Quick action · ' : ''}Space ${id} · ${element} · Level ${level}`;
      kind.value = preferredKind ?? (quick ? legalTerritoryCommands(state, id, cardsById, actor)[0]?.kind : null) ?? 'improve';
      fillTargets();
      dialog.showModal();
    },
    reset(state) {
      if (!dialog.open) return;
      if (!sameOnlineDecision(selection?.state, state)) { close(); return; }
      selection.state = state;
      paintQuoteControls(target.value === '' ? undefined : selection.options[Number(target.value)]);
    },
  };
}
