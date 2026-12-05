import { canUseSpellPhase, checkSpell } from './rules.js';
import { createDeploymentDiscardPicker } from './deployment-cost-view.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';

export function createSpellView(dialog, opener, pass, roll, end, session, cardsById, onOpen = () => {}, showTargets = () => {}) {
  const cardInput = dialog.querySelector('#spell-card');
  const targetInput = dialog.querySelector('#spell-target');
  const targetField = dialog.querySelector('#spell-target-field');
  const note = dialog.querySelector('#spell-note');
  const printed = dialog.querySelector('#spell-printed');
  const discardPicker = document.createElement('div');
  discardPicker.hidden = true;
  printed.after(discardPicker);
  const confirm = dialog.querySelector('#spell-confirm');
  let state;
  let spells = [];
  let targets = [];
  let blockedNotes = '';
  let quote = null;
  let discardInstanceIds;
  const option = (label, value) => new Option(label, value);
  const selectedCard = () => spells[cardInput.selectedIndex - 1];
  const destinations = target => target?.destinations ?? (target?.destination ? [target.destination] : []);

  function refreshQuote() {
    session.cancelSpell();
    quote = null;
    confirm.disabled = true;
    confirm.textContent = 'Confirm cast';
    const spell = selectedCard();
    const target = targets[targetInput.selectedIndex - 1];
    showTargets(targets.flatMap(destinations), destinations(target));
    if (!spell || !target) return;
    const preview = session.previewSpell(spell.instanceId, target.id, discardInstanceIds);
    if (!preview.ok) { note.textContent = preview.reason; return; }
    quote = preview;
    const cost = quote.discards.length ? ` Cost includes ${quote.discards.length} discard(s).` : '';
    const payment = quote.automaticProtection ? ' Confirming still plays the card and pays the listed cost.' : '';
    const next = quote.extraCast ? 'Extra cast: cast again or pass.' : quote.spell.skipRoll && !quote.negated ? '' : 'This ends your Spell phase.';
    note.textContent = `Target: ${quote.target.label}. ${quote.summary}${cost}${payment}${next ? ` ${next}` : ''}${blockedNotes}`;
    confirm.textContent = `Confirm cast · ${quote.cost} C`;
    confirm.disabled = false;
  }

  function refreshTargets() {
    session.cancelSpell();
    quote = null;
    confirm.disabled = true;
    confirm.textContent = 'Confirm cast';
    targetField.hidden = true;
    targetInput.replaceChildren(option('Choose a target…', ''));
    showTargets();
    targets = [];
    blockedNotes = '';
    const spell = selectedCard();
    note.textContent = 'Choose a spell to see its targets and cost.';
    if (!spell) return;
    const choice = checkSpell(state, 'player', spell.instanceId, cardsById, discardInstanceIds);
    if (!choice.ok) { note.textContent = choice.reason; return; }
    if (choice.awaitingDiscards) {
      note.textContent = 'Choose the additional cards to discard before selecting a target.';
      return;
    }
    targets = choice.targets;
    const restricted = [...new Set((choice.blockedTargets ?? []).map(target => target.reason))];
    if (restricted.length) blockedNotes = ` Some targets are unavailable. ${restricted.join(' ')}`;
    targetField.hidden = false;
    targets.forEach((target, i) => targetInput.add(option(target.label, String(i))));
    showTargets(targets.flatMap(destinations));
    note.textContent = `Choose the target to preview the effect.${blockedNotes}`;
    if (targets.length === 1) {
      targetInput.selectedIndex = 1;
      refreshQuote();
    }
  }

  function refreshCard() {
    discardInstanceIds = undefined;
    discardPicker.replaceChildren();
    discardPicker.hidden = true;
    const spell = selectedCard();
    const card = spell && cardsById[spell.cardId];
    const price = card && quoteCardCost(state, 'player', card, cardsById, CARD_USE.SPELL);
    const modifiers = cardPriceExplanation(price);
    printed.textContent = card ? card.printedText + (modifiers ? ` · ${modifiers}` : '') : '';
    if (spell) {
      const choice = checkSpell(state, 'player', spell.instanceId, cardsById);
      if (choice.ok && choice.awaitingDiscards) {
        discardPicker.hidden = false;
        discardPicker.append(createDeploymentDiscardPicker(choice, state.participants.player.hand, cardsById, ids => {
          discardInstanceIds = ids;
          refreshTargets();
        }));
      }
    }
    refreshTargets();
  }

  function cancel() {
    quote = null;
    session.cancelSpell();
    showTargets();
    dialog.close();
  }

  opener.onclick = () => {
    if (!state || !canUseSpellPhase(state, 'player') || dialog.open) return;
    spells = state.participants.player.hand.flatMap((copy, slot) => cardsById[copy.cardId]?.kind === 'spell' ? [{ ...copy, slot }] : []);
    cardInput.replaceChildren(option('Choose a spell…', ''), ...spells.map((copy, i) => {
      const card = cardsById[copy.cardId];
      const price = quoteCardCost(state, 'player', card, cardsById, CARD_USE.SPELL);
      return option(`Slot ${copy.slot + 1} · ${card.name} · ${cardPriceLabel(price, card.costCrystals)}`, String(i));
    }));
    const inspected = spells.findIndex(copy => copy.instanceId === state.selectedInstanceId);
    if (inspected >= 0) cardInput.selectedIndex = inspected + 1;
    else if (spells.length === 1) cardInput.selectedIndex = 1;
    onOpen();
    refreshCard();
    dialog.showModal();
  };
  pass.onclick = () => { if (session.passSpell()) roll.focus(); };
  cardInput.onchange = refreshCard;
  targetInput.onchange = () => {
    note.textContent = `Choose the target to preview the effect.${blockedNotes}`;
    refreshQuote();
  };
  confirm.onclick = () => {
    const current = quote;
    if (!current) return;
    // Close the picker without canceling its quote before opening the reveal.
    showTargets();
    dialog.close();
    if (session.confirmSpell(current, () => {
      const nextButton = current.extraCast ? (opener.disabled ? pass : opener) : roll;
      nextButton.focus();
    })) {
      quote = null;
    } else {
      refreshCard();
      note.textContent = 'The preview is no longer current. Review the spell and target again.';
      dialog.showModal();
    }
  };
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  dialog.querySelector('#spell-cancel').onclick = cancel;

  return {
    render(next) {
      state = next;
      if (dialog.open) cancel();
      const active = canUseSpellPhase(state, 'player');
      opener.hidden = pass.hidden = !active;
      opener.disabled = !active || !state.participants.player.hand.some(copy => cardsById[copy.cardId]?.kind === 'spell');
      roll.hidden = end.hidden = active;
    },
  };
}
