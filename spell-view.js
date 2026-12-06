import { canUseSpellPhase, checkSpell, PHASES } from './rules.js';
import { createDeploymentDiscardPicker } from './deployment-cost-view.js';
import { CARD_USE, quoteCardCost } from './card-costs.js';
import { cardPriceExplanation, cardPriceLabel } from './card-price-view.js';
import { cardNode as node } from './card-detail.js';
import { renderCardFace } from './card-face.js';

export function createSpellView(dialog, opener, pass, roll, end, session, cardsById, onOpen = () => {}, showTargets = () => {}, {
  inspectedId,
  focusTurn = () => [opener, pass, roll, end].find(button => !button.hidden && !button.disabled)?.focus(),
} = {}) {
  const cardInput = dialog.querySelector('#spell-card');
  const targetInput = dialog.querySelector('#spell-target');
  const targetField = dialog.querySelector('#spell-target-field');
  const targetLabel = dialog.querySelector('#spell-target-label');
  const choiceField = dialog.querySelector('#spell-affinity-field');
  const choiceInput = dialog.querySelector('#spell-affinity');
  const choiceLabel = dialog.querySelector('#spell-choice-label');
  const note = dialog.querySelector('#spell-note');
  const printed = dialog.querySelector('#spell-printed');
  const discardPicker = document.createElement('div');
  discardPicker.hidden = true;
  printed.after(discardPicker);
  const confirm = dialog.querySelector('#spell-confirm');
  const castControls = dialog.querySelector('#spell-cast-controls');
  const pileControls = dialog.querySelector('#spell-pile-choice');
  const pileTitle = dialog.querySelector('#spell-pile-title');
  const pileNote = dialog.querySelector('#spell-pile-note');
  const pileOptions = dialog.querySelector('#spell-pile-options');
  const pileText = dialog.querySelector('#spell-pile-text');
  const pileError = dialog.querySelector('#spell-pile-error');
  const pileConfirm = dialog.querySelector('#spell-pile-confirm');
  let state;
  let available;
  let spells = [];
  let targets = [];
  let blockedNotes = '';
  let quote = null;
  let decision;
  let discardInstanceIds;
  let shownPileChoice;
  let selectedPileCard;
  const option = (label, value) => new Option(label, value);
  const selectedCard = () => spells[cardInput.selectedIndex - 1];
  const destinations = target => target?.destinations ?? (target?.destination ? [target.destination] : []);

  function resetChoice() {
    decision = undefined;
    choiceField.hidden = true;
    choiceInput.replaceChildren();
  }

  function showPreviewTargets(target, preview) {
    if (!preview?.decision) {
      showTargets(targets.flatMap(destinations), destinations(target));
      return;
    }
    const options = preview.decision.options.flatMap(({ plan }) => destinations(plan));
    const selected = preview.awaitingChoice ? destinations(target) : destinations(preview.target);
    showTargets([...targets.flatMap(destinations), ...options], selected);
  }

  function showChoice(nextDecision) {
    if (decision?.id === nextDecision.id) return;
    decision = nextDecision;
    choiceField.hidden = false;
    const [label, prompt] = {
      'creature-affinity': ['Affinity', 'Choose an affinity…'],
      'movement-destination': ['Destination', 'Choose a destination…'],
      'ambush-creature': ['Creature from your hand', 'Choose a creature…'],
      'substitute-creature': ['Substitute from the owner’s hand', 'Choose a creature…'],
      'seven-wishes': ['Wish', 'Choose a wish…'],
    }[decision.kind] ?? ['Option', 'Choose an option…'];
    if (choiceLabel) choiceLabel.textContent = label;
    choiceInput.replaceChildren(option(prompt, ''), ...decision.options.map(({ id, label }) => option(label, id)));
  }

  function refreshQuote(choiceSelection) {
    session.cancelSpell();
    quote = null;
    confirm.disabled = true;
    confirm.textContent = 'Confirm cast';
    const spell = selectedCard();
    const target = targets[targetInput.selectedIndex - 1];
    if (!spell || !target) {
      showPreviewTargets(target);
      return;
    }
    const preview = session.previewSpell(spell.instanceId, target.id, discardInstanceIds, choiceSelection);
    showPreviewTargets(target, preview);
    if (!preview.ok) { note.textContent = preview.reason; return; }
    const cost = preview.discards.length ? ` Cost includes ${preview.discards.length} discard(s).` : '';
    const payment = preview.automaticProtection ? ' Confirming still plays the card and pays the listed cost.' : '';
    const next = preview.extraCast ? 'Extra cast: cast again or pass.' : state.phase === PHASES.POST_MOVE ?
      'Any remaining actions are available after this spell resolves.' : state.phase === PHASES.SECOND_SPELL ?
      'This completes your second spell phase.' : preview.spell.skipRoll && !preview.negated ? '' : 'This completes your first spell phase.';
    note.textContent = `Target: ${preview.target.label}. ${preview.summary}${cost}${payment}${next ? ` ${next}` : ''}${blockedNotes}`;
    const total = preview.cost + (preview.negated ? 0 : preview.target.deployment?.cost ?? 0);
    confirm.textContent = `Confirm cast · ${total} C`;
    if (preview.awaitingChoice) {
      showChoice(preview.decision);
      return;
    }
    quote = preview;
    confirm.disabled = false;
  }

  function refreshTargets() {
    session.cancelSpell();
    quote = null;
    confirm.disabled = true;
    confirm.textContent = 'Confirm cast';
    targetField.hidden = true;
    resetChoice();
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
    const [label, prompt] = choice.spell.family === 'structural' ? {
      move: ['Creature on the board', 'Choose a creature…'],
      invade: ['Enemy territory', 'Choose a territory…'],
      exchange: ['Creature on the board', 'Choose a creature…'],
    }[choice.spell.action] : ['Target', 'Choose a target…'];
    if (targetLabel) targetLabel.textContent = label;
    targetInput.replaceChildren(option(prompt, ''));
    const restricted = [...new Set((choice.blockedTargets ?? []).map(target => target.reason))];
    if (restricted.length) blockedNotes = ` Some targets are unavailable. ${restricted.join(' ')}`;
    targetField.hidden = choice.spell.effect === 'seven-wishes';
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

  function renderPileChoice(pending) {
    if (shownPileChoice !== pending.id) {
      shownPileChoice = pending.id;
      selectedPileCard = undefined;
      castControls.hidden = true;
      pileControls.hidden = false;
      dialog.setAttribute('aria-labelledby', pileTitle.id);
      const take = pending.effect === 'take';
      pileTitle.textContent = pending.sourceName;
      pileNote.textContent = take ? 'Choose one card from the top of your draw pile to take into your hand.' :
        'Choose one card from the top of Rival’s draw pile to destroy.';
      pileText.textContent = '';
      pileError.textContent = '';
      pileConfirm.textContent = take ? 'Take selected card' : 'Destroy selected card';
      pileConfirm.disabled = true;
      const options = pending.cards.map(({ instanceId, cardId }, index) => {
        const card = cardsById[cardId];
        const button = renderCardFace(node('button'), card);
        button.type = 'button';
        button.setAttribute('aria-label', `Position ${index + 1}, ${card.name}`);
        button.setAttribute('aria-pressed', 'false');
        const position = node('span', index + 1, 'spell-pile-position');
        position.setAttribute('aria-hidden', 'true');
        button.prepend(position);
        button.onclick = () => {
          selectedPileCard = instanceId;
          for (const current of options) current.setAttribute('aria-pressed', String(current === button));
          pileText.textContent = card.printedText;
          pileError.textContent = '';
          pileConfirm.disabled = false;
        };
        return button;
      });
      pileOptions.replaceChildren(...options);
    }
    if (!dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
      pileTitle.focus();
    }
  }

  function clearPileChoice() {
    shownPileChoice = selectedPileCard = undefined;
    pileOptions.replaceChildren();
    pileText.textContent = pileError.textContent = '';
    pileConfirm.disabled = true;
    pileControls.hidden = true;
    castControls.hidden = false;
    dialog.setAttribute('aria-labelledby', 'spell-title');
    if (dialog.open) dialog.close();
  }

  function open(instanceId = inspectedId ? inspectedId() : state?.selectedInstanceId) {
    if (!state || !canUseSpellPhase(state, 'player') || dialog.open) return;
    spells = state.participants.player.hand.flatMap((copy, slot) =>
      cardsById[copy.cardId]?.kind === 'spell' && (!available || available.has(copy.instanceId)) ? [{ ...copy, slot }] : []);
    if (!spells.length) return;
    cardInput.replaceChildren(option('Choose a spell…', ''), ...spells.map(copy => {
      const card = cardsById[copy.cardId];
      const price = quoteCardCost(state, 'player', card, cardsById, CARD_USE.SPELL);
      return option(`Slot ${copy.slot + 1} · ${card.name} · ${cardPriceLabel(price, card.costCrystals)}`, copy.instanceId);
    }));
    const inspected = spells.findIndex(copy => copy.instanceId === instanceId);
    if (inspected >= 0) cardInput.selectedIndex = inspected + 1;
    else if (spells.length === 1) cardInput.selectedIndex = 1;
    onOpen();
    refreshCard();
    dialog.showModal();
  }
  opener.onclick = () => open();
  pass.onclick = () => { if (session.passSpell()) focusTurn(); };
  cardInput.onchange = refreshCard;
  targetInput.onchange = () => {
    note.textContent = `Choose the target to preview the effect.${blockedNotes}`;
    resetChoice();
    refreshQuote();
  };
  choiceInput.onchange = () => {
    const selected = decision?.options.find(({ id }) => String(id) === choiceInput.value);
    refreshQuote(selected && { decisionId: decision.id, optionId: selected.id });
  };
  confirm.onclick = () => {
    const current = quote;
    if (!current) return;
    // Close the picker without canceling its quote before opening the reveal.
    showTargets();
    dialog.close();
    if (session.confirmSpell(current, focusTurn)) {
      quote = null;
    } else {
      refreshCard();
      note.textContent = 'The preview is no longer current. Review the spell and target again.';
      dialog.showModal();
    }
  };
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!shownPileChoice) cancel();
  });
  dialog.querySelector('#spell-cancel').onclick = cancel;
  pileConfirm.onclick = () => {
    if (!shownPileChoice || !selectedPileCard) return;
    if (!session.submitPrivatePileChoice('player', shownPileChoice, selectedPileCard)) {
      pileError.textContent = 'The selection is no longer available.';
    }
  };

  return {
    open,
    render(next, legalInstanceIds) {
      state = next;
      available = legalInstanceIds;
      const pending = session.getPrivatePileDecision('player');
      if (pending) renderPileChoice(pending);
      else if (shownPileChoice) clearPileChoice();
      else if (dialog.open) cancel();
      if (available) return;
      const active = canUseSpellPhase(state, 'player');
      opener.hidden = pass.hidden = !active;
      pass.disabled = !active;
      opener.disabled = !active || !state.participants.player.hand.some(copy => cardsById[copy.cardId]?.kind === 'spell');
      roll.hidden = end.hidden = active || state.phase === PHASES.SPELL_CHOICE;
    },
  };
}
