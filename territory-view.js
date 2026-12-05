import { MAP, SPACE_TYPES } from './config.js';
import { CHAIN_ELEMENTS } from './economy.js';
import { checkCommandSite, creatureNeighbors, previewTerritoryCommand } from './rules.js';
import { ABILITY, hasAbility, LIVING_FLAME_ACTIVATION_COST } from './combat.js';
import { cardNode as node } from './card-detail.js';
import { checkEquipment } from './equipment.js';
import { createDeploymentDiscardPicker } from './deployment-cost-view.js';
import { statusDefinition } from './shared-status.js';

export function territoryCommandOptions(state, id, cardsById) {
  const tile = state.territories[id];
  const make = (value, text) => ({ value, text });
  const destinations = creatureNeighbors(id).map((spaceId, i) => {
    const land = state.territories[spaceId];
    const invasion = land?.creature && land.owner === 'rival' ? ' · Invade' : '';
    return make(spaceId, `${i ? 'Counterclockwise' : 'Clockwise'} · ${spaceId} · ${land?.element ?? SPACE_TYPES[MAP.spaces[spaceId].type].label}${invasion}`);
  });
  return {
    improve: Array.from({ length: 5 - tile.level }, (_, i) => make(tile.level + i + 1, `Level ${tile.level + i + 1}`)),
    terrain: CHAIN_ELEMENTS.filter(element => element !== tile.element).map(element => make(element, element)),
    exchange: state.participants.player.hand.flatMap(({ cardId, instanceId }, slot) => {
      const card = cardsById[cardId];
      return card?.kind === 'creature' ? [make(instanceId, `${card.name} · ${card.costCrystals} C · Hand slot ${slot + 1}`)] : [];
    }),
    move: destinations,
    activate: hasAbility(tile.creature.instance.cardId, ABILITY.ACTIVATED_MOVE) ? destinations : [],
  };
}

export function createTerritoryView(dialog, session, cardsById, inspector) {
  const heading = dialog.querySelector('#territory-title');
  const kind = dialog.querySelector('#command-kind');
  const target = dialog.querySelector('#command-target');
  const label = dialog.querySelector('#target-label');
  const details = dialog.querySelector('#command-preview');
  const confirm = dialog.querySelector('#command-confirm');
  let selection = null;
  let quote = null;
  let discardPicker = null;

  function close() {
    session.cancelCommand();
    selection = quote = null;
    discardPicker?.remove();
    discardPicker = null;
    if (dialog.open) dialog.close();
  }

  function preview() {
    if (!selection) return;
    discardPicker?.remove();
    discardPicker = null;
    const { state, id, options } = selection;
    const option = options[Number(target.value)];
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
      discardPicker = createDeploymentDiscardPicker(quote, state.participants.player.hand, cardsById, update);
      details.before(discardPicker);
    }
  }

  function renderQuote(option) {
    const { id } = selection;
    confirm.disabled = !quote?.ok || quote.awaitingDiscards;
    confirm.textContent = quote?.battle ? 'Confirm movement invasion' : 'Confirm command';
    details.replaceChildren();
    if (!quote?.ok) {
      details.append(node('p', quote?.reason ?? selection.empty, 'command-reason'));
      return;
    }
    const { before, after, cost, description, battle } = quote;
    const activated = kind.value === 'activate';
    if (activated || kind.value === 'move' || kind.value === 'exchange') {
      const status = statusDefinition(selection.state.territories[id].status?.id);
      if (status) details.append(node('p', `${status.name} will clear when the creature ${kind.value === 'exchange' ? 'returns to your hand' : 'moves'}.`, 'command-reason'));
    }
    if (activated && !battle) {
      const origin = selection.state.territories[id];
      const destination = selection.state.territories[option.value];
      details.append(node('p', `Origin: Space ${id} · ${origin.element} · Level ${origin.level} → vacant Level 1. ` +
        `Destination: vacant Space ${option.value} · ${destination.element} · Level ${destination.level}. ` +
        'Living Flame keeps its current Health. Your token stays in place.', 'command-reason'));
    }
    if (battle) {
      const { state } = selection;
      const origin = state.territories[id];
      const { invader, defender } = battle;
      const name = fighter => cardsById[fighter.cardId].name;
      const options = fighter => {
        const owner = { ...state.participants[fighter.controller], crystals: after.participants[fighter.controller].wallet };
        const legal = owner.hand.flatMap(copy => {
          const choice = checkEquipment(owner, fighter.cardId, copy.instanceId, cardsById);
          return choice.ok ? [`${cardsById[copy.cardId].name} (${choice.equipment.assist ? 'Assist · ' : ''}${choice.equipment.cost} C)`] : [];
        });
        return ['Pass', ...new Set(legal)].join(', ');
      };
      const facts = node('dl', undefined, 'command-economy');
      for (const [label, value] of [
        ['Origin', `Space ${id} · ${origin.element} · Level ${origin.level}`],
        ['Value lost at origin', `${before.territories[id].value} C → 0 C`],
        ['Moving creature', `${name(invader)} · ATK ${invader.permanentAttack} · HP ${invader.permanentCurrentHealth}/${invader.permanentMaxHealth}`],
        ['Destination', `Space ${battle.spaceId} · ${battle.terrain} · Level ${battle.level}`],
        ['Defender', `${name(defender)} · HP ${defender.permanentCurrentHealth}/${defender.permanentMaxHealth}`],
        ['Your equipment options', options(invader)],
        ['Rival equipment options', options(defender)],
      ]) facts.append(node('dt', label), node('dd', value));
      details.append(node('p', 'The origin becomes vacant and resets to Level 1 even if the invasion fails. The creature never returns there automatically.', 'command-reason'),
        facts, node('p', `${activated ? 'Activated movement' : 'Normal movement'} pays no printed summon cost and creates no landing toll. ` +
          'Both sides choose equipment after confirmation; only chosen cards are paid for.'));
    }
    const previous = before.participants.player;
    const projected = after.participants.player;
    const change = (a, b) => `${a} → ${b}`;
    const economy = node('dl', undefined, 'command-economy');
    for (const [name, value] of [
      ['Cost', `${cost} crystals`],
      ['Wallet', change(previous.wallet, projected.wallet)],
      [battle ? 'Owned land value after vacating' : 'Owned land value', change(previous.ownedValue, projected.ownedValue)],
      ['Share value', change(previous.shareValue, projected.shareValue)],
      [battle ? 'Total Power after vacating' : 'Total Power', change(previous.totalPower, projected.totalPower)],
    ]) economy.append(node('dt', name), node('dd', value));
    details.append(node('p', description[0].toUpperCase() + description.slice(1), 'command-result'), economy);
    const prices = CHAIN_ELEMENTS.filter(element => before.market[element].price !== after.market[element].price);
    if (prices.length) details.append(node('p', `Share prices · ${prices.map(element => `${element} ${change(before.market[element].price, after.market[element].price)} C`).join(' / ')}`, 'command-chain'));
    if (kind.value === 'terrain' || kind.value === 'move' || activated) {
      const chains = CHAIN_ELEMENTS.map(element => `${element} ${change(previous.chains[element], projected.chains[element])}`);
      details.append(node('p', `${battle ? 'Chains after vacating' : 'Chains'} · ${chains.join('  /  ')}`, 'command-chain'));
      if (battle) {
        const captured = quote.ifCaptured.participants.player;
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
        if (old?.owner !== 'player' && next?.owner !== 'player') continue;
        if (space.id !== id && old?.value === next?.value && old?.toll === next?.toll) continue;
        const row = body.insertRow();
        for (const text of [space.id, change(old?.value ?? 0, next?.value ?? 0), change(old?.toll ?? 0, next?.toll ?? 0)]) row.append(node('td', text));
      }
      details.append(table);
    }
  }

  function fillTargets() {
    if (!selection) return;
    const { state, id } = selection;
    const options = territoryCommandOptions(state, id, cardsById)[kind.value];
    label.textContent = { improve: 'Target level', terrain: 'New element', exchange: 'Incoming creature', move: 'Destination', activate: 'Destination' }[kind.value];
    selection.options = options;
    selection.empty = kind.value === 'improve' ? 'This territory is already at level 5.' : 'You have no creatures in hand.';
    target.replaceChildren(...options.map(({ text }, i) => new Option(text, String(i))));
    if (!options.length) target.add(new Option('No choices available', ''));
    target.disabled = !options.length;
    if (kind.value === 'activate') {
      const legal = options.findIndex(option => previewTerritoryCommand(state, 'player',
        { kind: 'activate', spaceId: id, target: option.value }, cardsById).ok);
      if (legal >= 0) target.selectedIndex = legal;
    }
    preview();
  }

  kind.addEventListener('change', fillTargets);
  target.addEventListener('change', preview);
  dialog.querySelector('#command-cancel').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  confirm.addEventListener('click', () => {
    if (!quote?.ok || quote.awaitingDiscards) return;
    const invasion = Boolean(quote.battle);
    if (session.confirmCommand(quote)) {
      if (!invasion) inspector.focus({ preventScroll: true });
    } else {
      confirm.disabled = true;
      quote = null;
      details.replaceChildren(node('p', 'That command is no longer available. Choose another option or close this panel.', 'command-reason'));
    }
  });
  return {
    open(state, id) {
      if (dialog.open || !checkCommandSite(state, 'player', id).ok) return;
      selection = { state, id };
      const { level, element, creature } = state.territories[id];
      const activation = kind.querySelector('option[value="activate"]');
      if (activation) {
        activation.hidden = activation.disabled = !hasAbility(creature.instance.cardId, ABILITY.ACTIVATED_MOVE);
        activation.textContent = `Activated Ability · ${LIVING_FLAME_ACTIVATION_COST} C`;
      }
      heading.textContent = `Space ${id} · ${element} · Level ${level}`;
      kind.value = 'improve';
      fillTargets();
      dialog.showModal();
    },
    reset() { if (dialog.open) close(); },
  };
}
