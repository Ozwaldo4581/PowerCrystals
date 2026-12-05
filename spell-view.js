import { canUseSpellPhase, checkSpell } from './rules.js';

export function createSpellView(dialog, opener, pass, roll, end, session, cardsById, onOpen = () => {}) {
  const cardInput = dialog.querySelector('#spell-card');
  const targetInput = dialog.querySelector('#spell-target');
  const targetField = dialog.querySelector('#spell-target-field');
  const note = dialog.querySelector('#spell-note');
  const printed = dialog.querySelector('#spell-printed');
  const confirm = dialog.querySelector('#spell-confirm');
  let state;
  let spells = [];
  let targets = [];
  let quote = null;
  const option = (label, value) => new Option(label, value);
  const selectedCard = () => spells[cardInput.selectedIndex - 1];

  function refreshQuote() {
    session.cancelSpell();
    quote = null;
    confirm.disabled = true;
    confirm.textContent = 'Confirm cast';
    const spell = selectedCard();
    const target = targets[targetInput.selectedIndex - 1];
    if (!spell || !target) return;
    const preview = session.previewSpell(spell.instanceId, target.id);
    if (!preview.ok) { note.textContent = preview.reason; return; }
    quote = preview;
    note.textContent = `Target: ${quote.target.label}. ${quote.summary} ${quote.extraCast
      ? 'Extra cast: cast again or pass.' : 'This ends your Spell phase.'}`;
    confirm.textContent = `Confirm cast · ${quote.cost} C`;
    confirm.disabled = false;
  }

  function refreshCard() {
    session.cancelSpell();
    quote = null;
    confirm.disabled = true;
    confirm.textContent = 'Confirm cast';
    targetField.hidden = true;
    targetInput.replaceChildren(option('Choose a target…', ''));
    targets = [];
    const spell = selectedCard();
    printed.textContent = spell ? cardsById[spell.cardId].printedText : '';
    note.textContent = 'Choose a spell to see its targets and cost.';
    if (!spell) return;
    const choice = checkSpell(state, 'player', spell.instanceId, cardsById);
    if (!choice.ok) { note.textContent = choice.reason; return; }
    targets = choice.targets;
    targetField.hidden = false;
    targets.forEach((target, i) => targetInput.add(option(target.label, String(i))));
    note.textContent = 'Choose the target to preview the effect.';
    if (targets.length === 1) {
      targetInput.selectedIndex = 1;
      refreshQuote();
    }
  }

  function cancel() {
    quote = null;
    session.cancelSpell();
    dialog.close();
  }

  opener.onclick = () => {
    if (!state || !canUseSpellPhase(state, 'player') || dialog.open) return;
    spells = state.participants.player.hand.flatMap((copy, slot) => cardsById[copy.cardId]?.kind === 'spell' ? [{ ...copy, slot }] : []);
    cardInput.replaceChildren(option('Choose a spell…', ''), ...spells.map((copy, i) => {
      const card = cardsById[copy.cardId];
      return option(`Slot ${copy.slot + 1} · ${card.name} · ${card.costCrystals} C`, String(i));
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
    note.textContent = 'Choose the target to preview the effect.';
    refreshQuote();
  };
  confirm.onclick = () => {
    const current = quote;
    if (!current) return;
    // Close the picker without canceling its quote before opening the reveal.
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
