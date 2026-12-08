import { createInitialState } from './state.js';
import { attachmentOptions, quoteAttachment } from './attachments.js';
import { isVictoryTarget, usesPhase40 } from './config.js';
import { dealOpeningHands } from './opening-deal.js';
import { matchDecks } from './match-deck.js';
import { cancelMatchSetup, commitMatchSetupToken, finalizeMatchSetup, flipMatchSetupCoin, getPublicSetup,
  setupIsPending, startMatchSetup } from './prematch.js';
import { chooseTurnOrder, commitRoll, chooseMovementDirection, stepMovement, finishBoardActions, endTurn, discardCard, summonCreature,
  previewTerritoryCommand, executeTerritoryCommand, previewLiquidation, liquidateTerritory,
  payLandingToll, checkInvasion, commitInvasion, commitAttachment, commitEquipment, completeInvasion, commitCombatChoice, acknowledgeCombat,
  canChoosePostMovement, canUseSpellPhase, passSpell, passPostMovement, previewSpell, commitSpell, committableSpellTarget, previewExchange, commitExchange,
  getPrivatePileDecision, commitPrivatePileChoice, previewDebtShareSale, liquidateShares, concedeMatch, devSkipToVictory,
  declineQuickAction, PHASES } from './rules.js';
import { chooseMovementDice, choosePreMoveLlama, evaluateRival, pickRival, pickRivalCombatChoice, scoreKnownHandAddition } from './rival-evaluator.js';
import { rivalPublicState } from './rival-public.js';
import { eligibleSeekKinds } from './direct-hand-effects.js';
import { visibleDiscard, visibleHand, visibleLogEntry } from './hand-visibility.js';

export function chooseRivalRelease(state, cards) {
  const quote = pickRival(rivalPublicState(state), 'debt', cards)?.quote;
  if (!quote) return;
  return quote.kind === 'sell' ? previewDebtShareSale(state, 'rival', quote.element, quote.quantity) :
    previewLiquidation(state, 'rival', quote.spaceId);
}

const STEP_MS = 300;
const RIVAL_THINK_MS = 800;
const TOKEN_PULSE_MS = 320;
const FAST_TOKEN_PULSE_MS = 160;

// The browser uses real randomness and timers. A separate development page
// supplies a deterministic clock and random source to drive this same loop.
export function createSession({ render: renderView, observeAuthority, rng = Math.random, schedule = setTimeout, decksById, cardsById = {}, deckCardsById = cardsById, shuffleRng = Math.random, setupRng,
  legacySingleSpellPhase, postMovementActions, rulesVersion,
  fastRival = () => false, chunkRival = false, rollView, summonView, animateTokens = false, reducedMotion = () => false }) {
  let state;
  let generation = 0;
  let pendingCommand = null; // UI-only quotes; never persisted in match state.
  let pendingRelease = null;
  let pendingInvasion = null;
  let pendingSpell = null;
  let onBattleDone;
  let resumeAfterCombat = null;
  let resumeAfterExchange;
  let resumeAfterPlayerLanding;
  let resumeAfterPlayerQuick;
  let resumeAfterPlayerDebt;
  let resumeAfterPlayerDraw;
  let resumeAfterPrivatePile;
  const drawOptions = { decksById, shuffleRng, rng, cardsById };
  let setupRecipes;
  let concession = null;
  let menuPaused = false;
  let rollPending = false;
  let diceBagPresentationPending = false;
  let cardPresentationPending = false;
  let tokenPulse = null;
  const isTokenPulsing = () => tokenPulse !== null;
  const isActionPresentationPending = () => isTokenPulsing() || rollPending || diceBagPresentationPending || cardPresentationPending;
  const deferred = [];

  function render(current, pulse) {
    observeAuthority?.(current, pulse);
    if (!usesPhase40(current)) { renderView(current, pulse); return; }
    const viewer = 'player';
    const { identityKey, matchSequences, participants, pendingDiscard, combatChoice, ...publicState } = current;
    const visibleParticipants = Object.fromEntries(Object.entries(participants).map(([id, participant]) => {
      const { drawPile, spent, hand, ...visible } = participant;
      return [id, { ...visible, ...visibleHand(participant, viewer, true), drawCount: drawPile.length,
        ...(id === viewer && canUseSpellPhase(current, viewer) && hand.some(copy => copy.cardId === 'card_427') && {
          seekKinds: eligibleSeekKinds(drawPile, cardsById),
        }) }];
    }));
    renderView({ ...publicState, participants: visibleParticipants, log: current.log.map(visibleLogEntry),
      pendingDiscard: visibleDiscard(pendingDiscard, viewer, true),
      combatChoice: combatChoice && (combatChoice.controller === viewer ? combatChoice : { ...combatChoice, options: [] }) }, pulse);
  }

  function whenResumed(fn) {
    if (!state || state.matchResult) return;
    if (concession || menuPaused || diceBagPresentationPending) deferred.push(fn);
    else fn();
  }

  function resumeDeferred() {
    if (concession || menuPaused || diceBagPresentationPending) return;
    for (const fn of deferred.splice(0)) later(fn, 0);
  }

  function guardWork(fn) {
    const queuedGeneration = generation;
    let fired = false;
    return () => {
      if (fired || queuedGeneration !== generation || !state || state.matchResult) return;
      fired = true;
      whenResumed(fn);
    };
  }

  function later(fn, ms) {
    schedule(guardWork(fn), ms > 0 && (state.activeParticipant === 'rival' || ms === RIVAL_THINK_MS) && fastRival() ? Math.min(ms, 35) : ms);
  }

  function rivalView() {
    const view = rivalPublicState(state);
    if (usesPhase40(state) && canUseSpellPhase(state, 'rival')) {
      const { hand, drawPile } = state.participants.rival;
      if (hand.some(copy => copy.cardId === 'card_427')) view.participants.rival.seekKinds = eligibleSeekKinds(drawPile, cardsById);
    }
    return view;
  }

  const decide = kind => pickRival(rivalView(), kind, cardsById);
  function plan(kind, apply) {
    if (!chunkRival) { apply(decide(kind)); return; }
    const task = evaluateRival(rivalView(), kind, cardsById);
    function advance() {
      const start = performance.now();
      for (let n = 0; n < 24; n++) {
        const step = task.next();
        if (step.done) { apply(step.value); return; }
        if (performance.now() - start >= 5) break;
      }
      later(advance, 0);
    }
    advance();
  }

  function finishLanding(result, onDone) {
    if (state.matchResult || result.turnEnded) { afterTurnChange(); return; }
    render(state);
    if (!result.blocked) { onDone?.(); return; }
    const debt = state.tollObligation;
    if (debt.debtor === 'player') {
      resumeAfterPlayerDebt = onDone;
      return;
    }
    later(() => {
      if (state.tollObligation !== debt) return;
      const choice = chooseRivalRelease(state, cardsById);
      // A pending debt always has a legal asset: the rules otherwise recover immediately.
      const released = choice?.kind === 'sell' ? liquidateShares(state, 'rival', choice, drawOptions) :
        liquidateTerritory(state, 'rival', choice, drawOptions);
      if (released.ok) finishLanding(released, onDone);
    }, RIVAL_THINK_MS);
  }

  function advanceEquipment(encounter) {
    const decision = state.equipmentDecision;
    render(state);
    if (decision?.actor === 'rival') {
      later(() => {
        if (state.equipmentDecision !== decision) return;
        const choice = decide('equipment');
        const expected = choice && Object.hasOwn(choice, 'equipment') ? { ok: true, equipment: choice.equipment } : undefined;
        let committed = commitEquipment(state, 'rival', decision, choice?.instanceId ?? null, cardsById, rng, expected);
        if (!committed.ok && state.equipmentDecision === decision && choice?.instanceId != null) {
          committed = commitEquipment(state, 'rival', decision, null, cardsById, rng);
        }
        if (committed.ok || state.equipmentDecision !== decision) advanceEquipment(committed.encounter);
      }, RIVAL_THINK_MS);
    } else if (encounter) later(() => finishCombat(encounter), STEP_MS);
  }

  function finishCombat(encounter) {
    presentCombatProgress(completeInvasion(state, encounter, { ...drawOptions, cardsById }), encounter);
  }

  function presentCombatProgress(settled, encounter) {
    if (!settled.ok) return false;
    if (settled.awaitingDiscard) {
      continueAfterDiscards(() => finishCombat(encounter));
      return true;
    }
    if (settled.awaitingChoice) {
      const pending = state.combatChoice;
      render(state);
      if (pending.controller === 'rival') later(() => {
        if (state.combatChoice !== pending) return;
        const { record, ...decision } = pending;
        const option = pickRivalCombatChoice(rivalPublicState(state), decision, cardsById);
        presentCombatProgress(commitCombatChoice(state, 'rival', pending.id, option), encounter);
      }, RIVAL_THINK_MS);
      return true;
    }
    resumeAfterCombat = { settled, onDone: onBattleDone };
    onBattleDone = undefined;
    render(state);
    return true;
  }

  function startCombat(committed, onDone) {
    if (!committed.ok) return false;
    onBattleDone = onDone;
    advanceEquipment();
    return true;
  }

  function finishRivalTurn() {
    if (endTurn(state, 'rival', drawOptions).ok) afterTurnChange();
  }

  function finishRivalBoardActions() {
    if (finishBoardActions(state, 'rival').ok) {
      render(state);
      later(rivalSpellPhase, RIVAL_THINK_MS);
    } else finishRivalTurn();
  }

  function rivalPostMovement() {
    if (!canChoosePostMovement(state, 'rival')) return;
    plan('post-movement', choice => {
      if (!canChoosePostMovement(state, 'rival')) return;
      if (choice?.type === 'summon' && commitSummon('rival', choice.instanceId, continueRivalPostMovement, choice.discardInstanceIds, choice.quote)) return;
      if (choice?.type === 'command' && commitRivalCommand(choice, continueRivalPostMovement)) return;
      if (choice?.type === 'spell' && commitRivalSpell(choice, continueRivalPostMovement)) return;
      const publicState = rivalPublicState(state);
      const attachment = attachmentOptions(publicState, 'rival', cardsById).find(option =>
        !option.displaced && publicState.participants.rival.crystals - option.cost >= 120);
      if (attachment && commitAttachment(state, 'rival', attachment.spaceId, attachment.instance.instanceId, cardsById, attachment).ok) {
        continueRivalPostMovement();
        return;
      }
      passPostMovement(state, 'rival', cardsById);
      finishRivalTurn();
    });
  }

  function continueRivalPostMovement() {
    render(state);
    afterRivalMovement();
  }

  function commitSummon(actor, instanceId, onDone, discardInstanceIds, expected) {
    if (!summonCreature(state, actor, instanceId, cardsById, discardInstanceIds, expected).ok) return false;
    if (!summonView) { finishEntry(onDone); return true; }

    // Commit once, but keep the previous board and hand DOM for the flight.
    const { name, position: spaceId } = state.participants[actor];
    const { cardId } = state.territories[spaceId].creature.instance;
    cardPresentationPending = true;
    summonView.play(Object.freeze({ actor, name, instanceId, spaceId, definition: cardsById[cardId],
      phase40: usesPhase40(state) }), guardWork(() => {
      cardPresentationPending = false;
      finishEntry(onDone);
    }));
    return true;
  }

  function rivalBoardAction() {
    plan('board', choice => {
      if (choice?.type === 'summon' && commitSummon('rival', choice.instanceId, finishRivalBoardActions, choice.discardInstanceIds, choice.quote)) return;
      if (choice?.type === 'command' && commitRivalCommand(choice, finishRivalBoardActions)) return;
      finishRivalBoardActions();
    });
  }

  function commitRivalCommand(choice, onDone) {
    const requiresQuote = choice.command.kind === 'exchange' || choice.quote?.activationChoice ||
      choice.quote?.target?.transformationOutcomes || choice.quote?.target?.destructionReference;
    const expected = requiresQuote ? choice.quote : undefined;
    const committed = executeTerritoryCommand(state, 'rival', choice.command, cardsById, { ...drawOptions, expected });
    if (!committed.ok) return false;
    if (committed.battle) return startCombat(committed, onDone);
    finishCommand(committed, onDone);
    return true;
  }

  function finishEntry(onDone, rendered = false) {
    const decision = state.quickAction;
    if (!decision) { onDone?.(); return; }
    if (decision.actor === 'player') resumeAfterPlayerQuick = { decision, onDone };
    if (!rendered) render(state);
    if (decision.actor === 'player') return;
    later(() => plan('quick', choice => {
      if (state.quickAction !== decision) return;
      if (choice?.type === 'command' && commitRivalCommand(choice, onDone)) return;
      if (declineQuickAction(state, 'rival', decision).ok) onDone?.();
    }), RIVAL_THINK_MS);
  }

  function takeQuickContinuation(decision) {
    if (!decision || resumeAfterPlayerQuick?.decision !== decision) return;
    const { onDone } = resumeAfterPlayerQuick;
    resumeAfterPlayerQuick = undefined;
    return onDone;
  }

  function finishCommand(result, onDone) {
    if (result.awaitingPrivatePileChoice) {
      presentPrivateChoice(state.activeParticipant, settled => finishCommand(settled, onDone));
      return;
    }
    const resume = () => continueAfterDiscards(() => finishEntry(onDone ?? (() => render(state))));
    if (state.matchResult || result.blocked || result.turnEnded) finishLanding(result, resume);
    else if (result.creatureExchange && summonView?.playExchange) {
      const { actor, spaceId, cardId, instanceId } = result.creatureExchange;
      cardPresentationPending = true;
      summonView.playExchange(Object.freeze({ actor, name: state.participants[actor].name, spaceId, instanceId,
        definition: cardsById[cardId], phase40: usesPhase40(state) }), guardWork(() => {
        cardPresentationPending = false;
        resume();
      }));
    } else resume();
  }

  function presentTokenPulse(actor, stage, onDone) {
    if (!animateTokens || reducedMotion()) return false;
    const duration = actor === 'rival' && fastRival() ? FAST_TOKEN_PULSE_MS : TOKEN_PULSE_MS;
    const pulse = Object.freeze({ actor, stage, duration });
    tokenPulse = pulse;
    render(state, pulse);
    const resume = () => {
      if (tokenPulse !== pulse) return;
      tokenPulse = null;
      onDone();
    };
    // A winning hop has already settled. It still displays its arrival pulse
    // before revealing the result, even though normal scheduled work is closed.
    schedule(state.matchResult ? resume : guardWork(resume), duration);
    return true;
  }

  function finishMovement(result, onDone) {
    if (result.exchangeVisit) {
      const visit = result.exchangeVisit;
      if (visit.actor === 'player') resumeAfterExchange = onDone;
      render(state);
      if (visit.actor === 'rival') later(() => plan('exchange', choice => {
        if (!commitExchange(state, 'rival', visit, choice?.trade ?? null).ok) return;
        render(state);
        animateMovement(onDone);
      }), RIVAL_THINK_MS);
      return;
    }
    const landing = result.decision;
    if (!landing) { finishLanding(result, onDone); return; }
    if (landing.visitor === 'player') {
      resumeAfterPlayerLanding = onDone;
      render(state);
      return;
    }
    const choice = decide('landing');
    if (choice?.type === 'invade' && startCombat(commitInvasion(state, 'rival', landing, choice.instanceId, cardsById,
      choice.discardInstanceIds, choice.quote), onDone)) return;
    const payment = payLandingToll(state, 'rival', landing, drawOptions);
    if (payment.ok) finishLanding(payment, onDone);
  }

  function animateMovement(onDone) {
    later(() => {
      const move = state.movement;
      const tookStep = move && move.index < move.path.length;
      const result = stepMovement(state);
      if (!result.ok) return;
      if (!result.done && !result.exchangeVisit) { render(state); animateMovement(onDone); return; }
      const finish = () => finishMovement(result, onDone);
      // Finishing the already-exhausted path after an Exchange visit is not a hop.
      if (tookStep && presentTokenPulse(move.participant, 'arrival', finish)) return;
      finish();
    }, STEP_MS);
  }

  function castSpell(actor, instanceId, targetId, expected, onDone, discardInstanceIds, choiceSelection) {
    const result = commitSpell(state, actor, instanceId, targetId, cardsById, expected,
      { ...drawOptions, discardInstanceIds, choiceSelection });
    if (!result.ok) return false;
    function complete(result) {
      if (state.matchResult) {
        const transport = result.effectResult?.transport;
        if (transport && transport.from !== transport.to && presentTokenPulse(transport.participant, 'arrival', afterTurnChange)) return;
        afterTurnChange();
        return;
      }
      if (result.awaitingPrivatePileChoice) {
        presentPrivateChoice(actor, complete);
        return;
      }
      const continueSpell = () => continueAfterDiscards(() => onDone(result));
      if (result.battle) startCombat(result, continueSpell);
      else if (result.turnEnded || result.blocked) finishLanding(result, continueSpell);
      else continueSpell();
    }
    if (state.matchResult || !summonView?.playSpell) { complete(result); return true; }

    const { destination, definition } = result;
    // Rules settle once; the old DOM provides the origin and stays visible until impact.
    cardPresentationPending = true;
    summonView.playSpell(Object.freeze({ actor, name: state.participants[actor].name, instanceId, definition,
      target: destination, phase40: usesPhase40(state) }), guardWork(() => {
      cardPresentationPending = false;
      complete(result);
    }), guardWork(() => { if (!result.battle) render(state); }));
    return true;
  }

  function presentPrivateChoice(actor, complete) {
    const decision = getPrivatePileDecision(state, actor);
    resumeAfterPrivatePile = complete;
    render(state);
    if (actor !== 'rival') return;
    later(() => {
      if (getPrivatePileDecision(state, actor) !== decision) return;
      const publicState = rivalPublicState(state);
      const handOwner = decision.handOwnerId ?? decision.pileOwnerId;
      const seeksWeakest = decision.effect === 'exchange' || handOwner === actor && decision.effect === 'destroy';
      const direction = seeksWeakest ? -1 : 1;
      const best = decision.cards.map(card => ({ card,
        value: direction * scoreKnownHandAddition(publicState, handOwner, { ...card, instanceId: card.optionId ?? card.instanceId }, cardsById),
      })).reduce((best, candidate) => candidate.value > best.value + 1e-8 ? candidate : best);
      resolvePrivatePileChoice(actor, decision.id, best.card.optionId ?? best.card.instanceId);
    }, RIVAL_THINK_MS);
  }

  function resolvePrivatePileChoice(actor, decisionId, instanceId) {
    if (!resumeAfterPrivatePile || cardPresentationPending || concession || menuPaused) return false;
    const result = commitPrivatePileChoice(state, actor, decisionId, instanceId, cardsById, drawOptions);
    if (!result.ok) return false;
    const resume = resumeAfterPrivatePile;
    resumeAfterPrivatePile = undefined;
    resume(result);
    return true;
  }

  function rivalRoll() {
    const publicState = usesPhase40(state) && rivalPublicState(state);
    if (publicState) {
      const activation = choosePreMoveLlama(publicState, 'rival', cardsById);
      if (activation && commitRivalCommand(activation, rivalRoll)) return;
    }
    rollAndMove('rival', afterRivalMovement, publicState ? chooseMovementDice(publicState, 'rival', cardsById) : undefined);
  }

  function afterRivalMovement() {
    later(state.postMovementActions ? rivalPostMovement : rivalBoardAction, RIVAL_THINK_MS);
  }

  function continueTransportation(result, onDone) {
    const transport = result.transport ?? result.effectResult?.transport;
    const resume = () => {
      render(state);
      if (result.movement) animateMovement(onDone);
      else onDone?.();
    };
    if (transport && transport.from !== transport.to && presentTokenPulse(transport.participant, 'arrival', resume)) return;
    resume();
  }

  function commitRivalSpell(choice, onDone) {
    const { instanceId, discardInstanceIds } = choice;
    const targetId = committableSpellTarget(state, 'rival', instanceId, choice.targetId, cardsById, discardInstanceIds);
    return castSpell('rival', instanceId, targetId, undefined, result => {
      if (result.effectResult?.transport) continueTransportation(result, onDone);
      else onDone();
    }, discardInstanceIds, choice.choiceSelection);
  }

  function rivalSpellPhase() {
    if (canUseSpellPhase(state, 'rival')) {
      const choice = decide('spell');
      if (choice?.type === 'spell' && commitRivalSpell(choice, advanceRivalAfterSpell)) return;
      passSpell(state, 'rival', drawOptions);
    }
    advanceRivalAfterSpell();
  }

  function advanceRivalAfterSpell() {
    if (state.activeParticipant !== 'rival') return;
    if ([PHASES.LANDING, PHASES.POST_MOVE].includes(state.phase)) afterRivalMovement();
    else if (canUseSpellPhase(state, 'rival')) {
      render(state);
      later(rivalSpellPhase, RIVAL_THINK_MS);
    } else if (state.phase === PHASES.MOVE) {
      // A Rival pass can refill the bag immediately before movement is chosen.
      if (rollView?.playBag && usesPhase40(state)) render(state);
      whenResumed(rivalRoll);
    } else if (state.phase === PHASES.END) finishRivalTurn();
  }

  function beginRoute(actor, path, onDone) {
    const move = () => animateMovement(onDone);
    if (path.length && presentTokenPulse(actor, 'departure', move)) return;
    render(state);
    move();
  }

  function rollAndMove(actor, onDone, dieIds) {
    if (!state || rollPending || diceBagPresentationPending || cardPresentationPending || menuPaused || concession) return false;
    const { name } = state.participants[actor];
    const committed = commitRoll(state, actor, rng, dieIds);
    if (!committed.ok) return false;
    if (committed.transport) {
      continueTransportation(committed, onDone);
      return true;
    }

    function beginMovement() {
      rollPending = false;
      if (committed.directionChoice) {
        render(state);
        if (actor === 'rival') plan('direction', choice => {
          const route = chooseMovementDirection(state, actor, choice?.direction ?? committed.directions[0]);
          if (route.ok) beginRoute(actor, route.path, onDone);
        });
      } else beginRoute(actor, committed.path, onDone);
    }
    if (rollView) {
      // Keep the previous board on screen so Turn Controls cannot spoil the reveal.
      rollPending = true;
      const { source, value, sourceCardId, dieSource, directionStatusId, directionSourceCardId, selectedDice, possibleDistances } = committed;
      rollView.play(Object.freeze({ participant: actor, name, source, value, sourceCardId,
        ...(selectedDice && { selectedDice, possibleDistances }),
        ...(directionStatusId && { dieSource, directionStatusId, directionSourceCardId }),
      }),
        guardWork(beginMovement));
    } else beginMovement();
    return true;
  }

  function clearDecisions() {
    pendingCommand = null;
    pendingRelease = null;
    pendingInvasion = null;
    pendingSpell = null;
    onBattleDone = undefined;
    resumeAfterCombat = null;
    resumeAfterExchange = undefined;
    resumeAfterPlayerLanding = undefined;
    resumeAfterPlayerQuick = undefined;
    resumeAfterPlayerDebt = undefined;
    resumeAfterPrivatePile = undefined;
  }

  // Session-level presentation pause: never edits the match or pending decisions.
  function pauseForMenu() {
    if (!state || !state.activeParticipant || state.matchResult || concession || menuPaused || rollPending || cardPresentationPending) return false;
    menuPaused = true;
    return true;
  }

  function resumeFromMenu() {
    if (!menuPaused) return false;
    menuPaused = false;
    resumeDeferred();
    return true;
  }

  function invalidateWork() {
    generation++;
    rollPending = false;
    diceBagPresentationPending = false;
    rollView?.reset();
    cardPresentationPending = false;
    summonView?.reset();
    tokenPulse = null;
    concession = null;
    menuPaused = false;
    deferred.length = 0;
    resumeAfterPlayerDraw = undefined;
    clearDecisions();
  }

  function continueAfterDiscards(onDone) {
    const pending = state.pendingDiscard;
    if (!pending) { onDone(); return; }
    if (pending.actor === 'player') {
      resumeAfterPlayerDraw = onDone;
      render(state);
      return;
    }
    const choice = decide('discard');
    if (!choice) return;
    const discarded = discardCard(state, 'rival', choice.instanceId, pending.drawId, drawOptions);
    if (!discarded.ok) return;
    if (discarded.turnEnded || state.matchResult) { afterTurnChange(); return; }
    if (state.pendingDiscard) later(() => continueAfterDiscards(onDone), RIVAL_THINK_MS);
    else {
      if (pending.resumePhase && pending.resumePhase !== PHASES.COMBAT) render(state);
      onDone();
    }
  }

  function afterTurnChange() {
    if (state.matchResult) invalidateWork();
    else clearDecisions();
    render(state);
    if (state.matchResult || state.activeParticipant !== 'rival') return;
    later(() => continueAfterDiscards(rivalSpellPhase), RIVAL_THINK_MS);
  }

  /** Historical fixtures deal and start immediately with the fixed board and gameplay coin stream. */
  function startLegacy({ playerDeck = null, postMovementActions: flexible = postMovementActions ?? false,
    legacySingleSpellPhase: legacyFlow = legacySingleSpellPhase ?? !flexible } = {}) {
    const matchRecipes = decksById ? matchDecks(decksById, playerDeck, deckCardsById) : decksById;
    stop();
    state = createInitialState({ legacySingleSpellPhase: legacyFlow, postMovementActions: flexible });
    drawOptions.decksById = matchRecipes;
    // The movement-only development harness can omit decks. Ordinary Play supplies both.
    if (decksById) dealOpeningHands(state, drawOptions.decksById, shuffleRng);
    chooseTurnOrder(state, rng, drawOptions);
    afterTurnChange();
  }

  function stop() {
    if (setupIsPending(state)) cancelMatchSetup(state, state.setup.id);
    invalidateWork();
    setupRecipes = undefined;
    state = null;
  }

  function renderSetup(result) {
    if (!result.ok) return result;
    const setup = getPublicSetup(state);
    render(state);
    return { ...result, setup };
  }

  return {
    start: startLegacy,
    startLegacy,
    startSetup({ playerDeck = null, rulesVersion: version = rulesVersion, legacySingleSpellPhase: legacyFlow = legacySingleSpellPhase ?? false,
      postMovementActions: flexible = postMovementActions ?? !legacyFlow, victoryTarget } = {}) {
      if (setupIsPending(state)) return { ok: false, reason: 'A setup is already pending.' };
      if (victoryTarget !== undefined && !isVictoryTarget(victoryTarget)) return { ok: false, reason: 'Invalid victory target.' };
      let recipes;
      try {
        recipes = decksById ? matchDecks(decksById, playerDeck, deckCardsById) : decksById;
      } catch (error) {
        return { ok: false, reason: error.message };
      }
      const nextState = createInitialState({ legacySingleSpellPhase: legacyFlow, postMovementActions: flexible,
        rulesVersion: version, victoryTarget });
      const started = startMatchSetup(nextState, setupRng);
      if (!started.ok) return started;
      stop();
      state = nextState;
      setupRecipes = recipes;
      drawOptions.decksById = undefined;
      return renderSetup(started);
    },
    flipSetupCoin(setupId) {
      return renderSetup(flipMatchSetupCoin(state, setupId, setupRng));
    },
    commitSetupToken(setupId, actor, tokenId, { victoryTarget } = {}) {
      if (victoryTarget !== undefined && !isVictoryTarget(victoryTarget)) return { ok: false, reason: 'Invalid victory target.' };
      const result = commitMatchSetupToken(state, setupId, actor, tokenId, setupRng);
      if (result.ok && victoryTarget !== undefined) state.victoryTarget = victoryTarget;
      return renderSetup(result);
    },
    finalizeSetup(setupId, { playerDeck } = {}) {
      if (state?.setup?.id !== setupId || state?.setup?.status !== 'ready') {
        return { ok: false, reason: 'This setup is no longer ready to launch.' };
      }
      let recipes = setupRecipes;
      try {
        if (playerDeck !== undefined && decksById) recipes = matchDecks(decksById, playerDeck, deckCardsById);
      } catch (error) {
        return { ok: false, reason: error.message };
      }
      const finalized = finalizeMatchSetup(state, setupId, { ...drawOptions, setupRng, decksById: recipes });
      if (!finalized.ok) return finalized;
      setupRecipes = undefined;
      drawOptions.decksById = recipes;
      const setup = getPublicSetup(state);
      afterTurnChange();
      return { ...finalized, setup };
    },
    cancelSetup(setupId) {
      const cancelled = cancelMatchSetup(state, setupId);
      if (!cancelled.ok) return cancelled;
      const setup = getPublicSetup(state);
      stop();
      return { ...cancelled, setup };
    },
    stop,
    guardWork,
    whenResumed,
    isTokenPulsing,
    isActionPresentationPending,
    setDicePresentationBlocked(blocked) {
      diceBagPresentationPending = blocked;
      if (!blocked) resumeDeferred();
    },
    pauseForMenu,
    resumeFromMenu,
    requestConcession() {
      if (!state || !state.activeParticipant || state.matchResult || concession || rollPending || cardPresentationPending) return null;
      concession = Object.freeze({ matchId: state.matchId });
      return concession;
    },
    cancelConcession(token) {
      if (!token || token !== concession) return false;
      concession = null;
      resumeDeferred();
      return true;
    },
    confirmConcession(token) {
      if (!token || token !== concession || !concedeMatch(state).ok) return false;
      afterTurnChange();
      return true;
    },
    skipToVictory() {
      if (!state || state.matchResult || concession || rollPending || cardPresentationPending) return false;
      if (!devSkipToVictory(state).ok) return false;
      afterTurnChange();
      return true;
    },
    passSpell() {
      if (!state || isActionPresentationPending() || menuPaused || concession || !passSpell(state, 'player', drawOptions).ok) return false;
      pendingSpell = null;
      render(state);
      return true;
    },
    passPostMovement() {
      if (!state || isActionPresentationPending() || menuPaused || concession || !passPostMovement(state, 'player', cardsById).ok) return false;
      pendingCommand = pendingInvasion = pendingSpell = null;
      render(state);
      return true;
    },
    previewSpell(instanceId, targetId, discardInstanceIds, choiceSelection) {
      pendingSpell = null;
      if (isActionPresentationPending() || menuPaused || concession) return { ok: false, reason: 'Another action is in progress.' };
      if (!state) return { ok: false, reason: 'No active game.' };
      const quote = previewSpell(state, 'player', instanceId, targetId, cardsById, discardInstanceIds, choiceSelection);
      if (quote.ok) pendingSpell = { quote, instanceId, targetId };
      return quote;
    },
    cancelSpell() {
      pendingSpell = null;
    },
    getPrivatePileDecision(actor) {
      if (actor !== 'player' || !state || !resumeAfterPrivatePile || cardPresentationPending) return null;
      return getPrivatePileDecision(state, actor);
    },
    submitPrivatePileChoice(actor, decisionId, instanceId) {
      return actor === 'player' && resolvePrivatePileChoice(actor, decisionId, instanceId);
    },
    confirmSpell(quote, onDone) {
      if (isActionPresentationPending() || menuPaused || concession || !pendingSpell || pendingSpell.quote !== quote) return false;
      const { instanceId, targetId } = pendingSpell;
      pendingSpell = null;
      return castSpell('player', instanceId, targetId, quote, result => {
        const finish = () => {
          render(state);
          onDone?.();
        };
        if (result.effectResult?.transport) continueTransportation(result, finish);
        else finish();
      });
    },
    roll(dieIds) {
      return rollAndMove('player', undefined, dieIds);
    },
    previewAttachment(spaceId, instanceId) {
      if (!state || !canChoosePostMovement(state, 'player') || state.quickAction || isActionPresentationPending() || menuPaused || concession) {
        return { ok: false, reason: 'Equipment is unavailable during the current decision.' };
      }
      return quoteAttachment(state, 'player', spaceId, instanceId, cardsById);
    },
    confirmAttachment(quote) {
      if (!state || !quote?.ok || isActionPresentationPending() || menuPaused || concession) return false;
      const result = commitAttachment(state, 'player', quote.spaceId, quote.instance.instanceId, cardsById, quote);
      if (result.ok) render(state);
      return result.ok;
    },
    chooseDirection(direction) {
      if (!state || rollPending || cardPresentationPending || menuPaused || concession) return false;
      const route = chooseMovementDirection(state, 'player', direction);
      if (!route.ok) return false;
      beginRoute('player', route.path);
      return true;
    },
    previewExchange(visit, trade) {
      if (tokenPulse) return { ok: false, reason: 'Movement presentation is in progress.' };
      return state && previewExchange(state, 'player', visit, trade);
    },
    tradeAtExchange(visit, trade) {
      if (!state || tokenPulse || !commitExchange(state, 'player', visit, trade).ok) return false;
      const onDone = resumeAfterExchange;
      resumeAfterExchange = undefined;
      render(state);
      animateMovement(onDone);
      return true;
    },
    finishBoardActions() {
      if (!state || isActionPresentationPending() || menuPaused || concession || !finishBoardActions(state, 'player').ok) return false;
      pendingCommand = pendingInvasion = null;
      render(state);
      return true;
    },
    end() {
      if (!state || isActionPresentationPending() || menuPaused || concession || !endTurn(state, 'player', drawOptions).ok) return false;
      afterTurnChange();
      return true;
    },
    summon(instanceId, spaceId, discardInstanceIds, expected) {
      if (!state || tokenPulse || cardPresentationPending || state.selectedInstanceId !== instanceId || state.participants.player.position !== spaceId) return false;
      return commitSummon('player', instanceId, () => render(state), discardInstanceIds, expected);
    },
    previewCommand(command) {
      pendingCommand = null;
      if (cardPresentationPending) return { ok: false, reason: 'Card presentation is in progress.' };
      if (tokenPulse) return { ok: false, reason: 'Movement presentation is in progress.' };
      if (!state || !command || state.selectedSpaceId !== command.spaceId) return { ok: false, reason: 'Select an eligible territory first.' };
      const request = { ...command };
      if (Array.isArray(request.discardInstanceIds)) request.discardInstanceIds = [...request.discardInstanceIds];
      const quote = previewTerritoryCommand(state, 'player', request, cardsById);
      if (quote.ok && !quote.awaitingDiscards) pendingCommand = { request, quote };
      return quote;
    },
    cancelCommand() {
      pendingCommand = null;
    },
    declineQuickAction(decision = state?.quickAction) {
      if (!state || tokenPulse || cardPresentationPending || !declineQuickAction(state, 'player', decision).ok) return false;
      pendingCommand = null;
      const onDone = takeQuickContinuation(decision);
      if (onDone) onDone();
      else render(state);
      return true;
    },
    confirmCommand(quote) {
      if (tokenPulse || cardPresentationPending || !pendingCommand || pendingCommand.quote !== quote) return false;
      const { request } = pendingCommand;
      pendingCommand = null;
      if (state.selectedSpaceId !== request.spaceId) return false;
      const decision = state.quickAction;
      const committed = executeTerritoryCommand(state, 'player', request, cardsById, { ...drawOptions, expected: quote });
      if (!committed.ok) return false;
      const onDone = takeQuickContinuation(decision);
      if (committed.battle) return startCombat(committed, onDone);
      finishCommand(committed, onDone);
      return true;
    },
    payToll(landing) {
      if (!state || tokenPulse) return false;
      const result = payLandingToll(state, 'player', landing, drawOptions);
      if (!result.ok) return false;
      pendingInvasion = null;
      const onDone = resumeAfterPlayerLanding;
      resumeAfterPlayerLanding = undefined;
      finishLanding(result, onDone);
      return true;
    },
    previewInvasion(instanceId, discardInstanceIds) {
      pendingInvasion = null;
      if (tokenPulse) return { ok: false, reason: 'Movement presentation is in progress.' };
      if (!state) return { ok: false, reason: 'No active game.' };
      const quote = checkInvasion(state, 'player', instanceId, cardsById, discardInstanceIds);
      if (quote.ok && !quote.awaitingDiscards) {
        pendingInvasion = { quote, landing: quote.encounter.landing, instanceId, discardInstanceIds: quote.discards.map(copy => copy.instanceId) };
      }
      return quote;
    },
    cancelInvasion() {
      pendingInvasion = null;
    },
    confirmInvasion(quote) {
      if (tokenPulse || !pendingInvasion || pendingInvasion.quote !== quote) return false;
      const { landing, instanceId, discardInstanceIds } = pendingInvasion;
      pendingInvasion = null;
      const committed = commitInvasion(state, 'player', landing, instanceId, cardsById, discardInstanceIds, quote);
      if (!committed.ok) return false;
      const onDone = resumeAfterPlayerLanding;
      resumeAfterPlayerLanding = undefined;
      return startCombat(committed, onDone);
    },
    chooseEquipment(decision, instanceId, expected) {
      if (!state || cardPresentationPending || concession || menuPaused) return false;
      const wasCurrent = state.equipmentDecision === decision;
      const committed = commitEquipment(state, 'player', decision, instanceId, cardsById, rng, expected);
      if (committed.ok || (wasCurrent && state.equipmentDecision !== decision)) advanceEquipment(committed.encounter);
      return committed.ok;
    },
    chooseCombatOption(decisionId, optionId) {
      if (!state || concession || menuPaused) return false;
      const encounter = state.combatEncounter;
      return presentCombatProgress(commitCombatChoice(state, 'player', decisionId, optionId), encounter);
    },
    continueCombat(result) {
      if (!state || concession || menuPaused || !resumeAfterCombat) return false;
      const { settled, onDone } = resumeAfterCombat;
      const turnOwner = state.activeParticipant;
      if (!acknowledgeCombat(state, result)) return false;
      resumeAfterCombat = null;
      if (state.activeParticipant !== turnOwner) afterTurnChange();
      else finishLanding(settled, () => continueAfterDiscards(() => finishEntry(onDone, true)));
      return true;
    },
    previewRelease(spaceId) {
      const quote = state && previewLiquidation(state, 'player', spaceId);
      pendingRelease = quote?.ok ? quote : null;
      return quote;
    },
    previewDebtShareSale(element, quantity) {
      const quote = state && previewDebtShareSale(state, 'player', element, quantity);
      pendingRelease = quote?.ok ? quote : null;
      return quote;
    },
    confirmRelease(quote) {
      if (cardPresentationPending || !pendingRelease || pendingRelease !== quote) return false;
      pendingRelease = null;
      const result = quote.kind === 'sell' ? liquidateShares(state, 'player', quote, drawOptions) :
        liquidateTerritory(state, 'player', quote, drawOptions);
      if (!result.ok) return false;
      const onDone = resumeAfterPlayerDebt;
      resumeAfterPlayerDebt = undefined;
      finishLanding(result, onDone);
      return true;
    },
    confirmDiscard(instanceId, drawId) {
      const pausedCombat = state?.pendingDiscard?.resumePhase === PHASES.COMBAT;
      if (!state || cardPresentationPending || state.selectedInstanceId !== instanceId) return false;
      const discarded = discardCard(state, 'player', instanceId, drawId, drawOptions);
      if (!discarded.ok) return false;
      if (discarded.turnEnded || state.matchResult) {
        resumeAfterPlayerDraw = undefined;
        afterTurnChange();
        return true;
      }
      const onDone = resumeAfterPlayerDraw;
      if (!pausedCombat || !onDone) render(state);
      if (onDone) {
        resumeAfterPlayerDraw = undefined;
        continueAfterDiscards(onDone);
      }
      return true;
    },
    inspect(id) {
      if (!state || !state.activeParticipant || state.matchResult || tokenPulse || cardPresentationPending) return;
      pendingCommand = null;
      state.selectedSpaceId = id;
      state.selectedInstanceId = null;
      render(state);
    },
    inspectCard(instanceId) {
      if (!state || state.matchResult || tokenPulse || cardPresentationPending) return;
      const eligible = usesPhase40(state) ? [state.participants.player] : Object.values(state.participants);
      if (!eligible.some(p => p.hand.some(card => card.instanceId === instanceId))) return;
      pendingCommand = null;
      state.selectedSpaceId = null;
      state.selectedInstanceId = instanceId;
      render(state);
    },
  };
}
