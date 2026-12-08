// Development-only driver. The real session owns setup, Rival, timers, and all commitments.
import { createSession } from './session.js';
import { usesPhase40 } from './config.js';
import { PHASES, isSpellPhase, canDiscard, canEndTurn, canFinishBoardActions, canPassPostMovement, checkSpell, previewSpell, checkSummon, checkInvasion, previewTerritoryCommand,
  previewLiquidation, previewDebtShareSale, previewExchange, commandSpacesFor, creatureNeighbors,
  activatedAbilityOptions, creatureMovementTargets } from './rules.js';
import { checkEquipment } from './equipment.js';
import { attachmentOptions } from './attachments.js';
import { enteringCombatStatus } from './status-rule-gates.js';
import { chooseMovementDice } from './rival-evaluator.js';
import { chooseSetupToken } from './rival-setup.js';
import { SHARE_ELEMENTS, deriveShareMarket } from './shares.js';
import { createMatchAudit, createRandomizedAudit, requireState } from './simulation-audit.js';

const PLAYER = 'player';
const MAX_OPERATIONS = 20000; // Diagnostic watchdog only; no synthetic match result on failure.
export const FIRST_SIMULATION_SEED = 20270701;
export const POLICY_LABEL = 'Seeded legal Player policy vs shipped Rival';

function randomStream(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deploymentDiscards(quote) {
  if (!quote.awaitingDiscards) return undefined;
  return quote.discardOptions.slice(0, quote.discardCount).map(copy => copy.instanceId);
}

function choosePlayerSpell(s, game, cards, rng, pick, run) {
  const choices = s.participants.player.hand.flatMap(copy => {
    const initial = checkSpell(s, PLAYER, copy.instanceId, cards);
    if (!initial.ok) return [];
    const discards = deploymentDiscards(initial);
    const quote = discards ? checkSpell(s, PLAYER, copy.instanceId, cards, discards) : initial;
    return quote.ok ? quote.targets.flatMap(target => {
      const cast = [copy.instanceId, target.id, discards];
      if (usesPhase40(s) || !target.choiceKind) return [cast];
      const { decision } = previewSpell(s, PLAYER, copy.instanceId, target.id, cards, discards);
      return decision ? decision.options.map(option => [...cast, { decisionId: decision.id, optionId: option.id }]) : [cast];
    }) : [];
  });
  if (choices.length && rng() < .75) {
    return run('cast legal Player spell', () => game.confirmSpell(game.previewSpell(...pick(choices))));
  }
}

function choosePlayerBoardAction(s, game, cards, rng, pick, run) {
  if (!usesPhase40(s) && s.boardActionUsed) return;
  const { hand, position } = s.participants.player;
  const summon = pick(hand.map(copy => ({ copy, quote: checkSummon(s, PLAYER, copy.instanceId, cards) }))
    .filter(({ quote }) => quote.ok));
  if (summon) return run('summon Player creature', () => {
    const { copy, quote } = summon;
    game.inspectCard(copy.instanceId);
    return game.summon(copy.instanceId, position, deploymentDiscards(quote));
  });
  const commands = commandSpacesFor(s, PLAYER).flatMap(spaceId => {
    const moves = creatureMovementTargets(s, PLAYER, spaceId, cards).filter(option => option.ok);
    const abilities = activatedAbilityOptions(s, PLAYER, spaceId, cards);
    // Keep the original adjacent-target order for the fixed-deck seed baseline.
    const targets = new Set([...creatureNeighbors(spaceId), ...moves.map(option => option.id), ...abilities.map(option => option.id)]);
    return [{ kind: 'improve', spaceId, target: s.territories[spaceId].level + 1 },
      ...[...targets].flatMap(target => ['move', 'activate'].map(kind => ({ kind, spaceId, target })))];
  }).filter(command => previewTerritoryCommand(s, PLAYER, command, cards).ok);
  const command = commands.length && rng() < .8 ? pick(commands) : null;
  if (command) return run(`Player ${command.kind} command`, () => {
    game.inspect(command.spaceId);
    return game.confirmCommand(game.previewCommand(command));
  });
}

function playerAction(s, game, cards, rng, exchangePolicy, seed) {
  const pick = values => values[Math.floor(rng() * values.length)];
  const { hand, crystals, shares } = s.participants.player;
  const run = (label, fn) => ({ label, fn });
  if (s.combatResult) return run('acknowledge combat', () => game.continueCombat(s.combatResult));
  const decision = s.equipmentDecision;
  if (decision?.actor === PLAYER) {
    const { battle, role } = decision;
    const fighter = battle[role];
    const status = enteringCombatStatus(battle, role);
    const items = hand.filter(c => checkEquipment(s.participants.player, fighter.cardId, c.instanceId, cards, s, status, fighter.attachment).ok);
    const choice = items.length && rng() < .75 ? pick(items).instanceId : null;
    return run('choose Player equipment or pass', () => game.chooseEquipment(decision, choice));
  }
  if (s.pendingDiscard?.actor === PLAYER) {
    const { drawId } = s.pendingDiscard;
    const copy = pick(hand.filter(c => canDiscard(s, PLAYER, c.instanceId, drawId)));
    return run('discard Player overflow', () => {
      if (!copy) return false;
      game.inspectCard(copy.instanceId);
      return game.confirmDiscard(copy.instanceId, drawId);
    });
  }
  if (s.combatChoice?.controller === PLAYER) {
    const { id, options } = s.combatChoice;
    return run('resolve Player combat choice', () => game.chooseCombatOption(id, pick(options).id));
  }
  const privatePile = game.getPrivatePileDecision(PLAYER);
  if (privatePile) {
    const card = pick(privatePile.cards);
    return run('resolve Player private card choice', () =>
      game.submitPrivatePileChoice(PLAYER, privatePile.id, card.optionId ?? card.instanceId));
  }
  if (s.phase === PHASES.PENDING_DEBT && s.tollObligation?.debtor === PLAYER) {
    const market = deriveShareMarket(s);
    const sharesToSell = SHARE_ELEMENTS.map(element => [element,
      Math.min(shares[element], Math.ceil(s.tollObligation.remaining / market[element].price))]);
    const sale = sharesToSell.find(([element, quantity]) => previewDebtShareSale(s, PLAYER, element, quantity).ok);
    const release = Object.keys(s.territories).map(Number).find(id => previewLiquidation(s, PLAYER, id).ok);
    return run('resolve Player liquidation', () => sale ? game.confirmRelease(game.previewDebtShareSale(...sale)) :
      release !== undefined && game.confirmRelease(game.previewRelease(release)));
  }
  if (s.activeParticipant !== PLAYER) return;
  if (isSpellPhase(s.phase)) return choosePlayerSpell(s, game, cards, rng, pick, run) ?? run('pass Player spells', game.passSpell);
  if (s.exchangeVisit?.actor === PLAYER) {
    const visit = s.exchangeVisit;
    if (exchangePolicy) return run('resolve Player Exchange', () => game.tradeAtExchange(visit, exchangePolicy(s, rng)));
    const market = deriveShareMarket(s);
    const trades = SHARE_ELEMENTS.flatMap(element => {
      const quantity = Math.min(50, Math.floor((crystals - 100) / market[element].price));
      return [{ kind: 'buy', element, quantity }, { kind: 'sell', element, quantity: shares[element] }];
    }).filter(trade => trade.quantity > 0 && previewExchange(s, PLAYER, visit, trade).ok);
    const choices = trades.filter(t => t.kind === (crystals < 100 ? 'sell' : 'buy'));
    const trade = choices.length && rng() < .8 ? pick(choices) : null;
    return run('resolve Player Exchange', () => game.tradeAtExchange(visit, trade));
  }
  if (s.movement?.kind === 'choosing-direction' && s.movement.participant === PLAYER) {
    return run('choose Player movement direction', () => game.chooseDirection(pick(s.movement.directions)));
  }
  if (s.phase === PHASES.MOVE && !s.movement && !s.hasRolled) {
    if (!usesPhase40(s)) return run('roll Player die', game.roll);
    const dieIds = chooseMovementDice(s, PLAYER, cards);
    return run('commit Player movement dice', () => game.roll(dieIds));
  }
  if (s.phase === PHASES.LANDING_DECISION) {
    const invaders = hand.map(copy => ({ copy, quote: checkInvasion(s, PLAYER, copy.instanceId, cards) }))
      .filter(({ quote }) => quote.ok);
    if (invaders.length && rng() < .72) return run('commit Player landing invasion', () => {
      const { copy, quote } = pick(invaders);
      return game.confirmInvasion(game.previewInvasion(copy.instanceId, deploymentDiscards(quote)));
    });
    return run('pay Player landing toll', () => game.payToll(s.lastLanding));
  }
  if (s.phase === PHASES.END && canEndTurn(s, PLAYER)) return run('end Player turn', game.end);
  if (![PHASES.LANDING, PHASES.POST_MOVE].includes(s.phase) || s.movement) return;
  if (s.quickAction?.actor === PLAYER) {
    const decision = s.quickAction;
    const { spaceId } = decision;
    const { level } = s.territories[spaceId];
    const commands = [
      ...Array.from({ length: 5 - level }, (_, offset) => ({ kind: 'improve', spaceId, target: level + offset + 1 })),
      ...SHARE_ELEMENTS.map(target => ({ kind: 'terrain', spaceId, target })),
      ...creatureMovementTargets(s, PLAYER, spaceId, cards).map(({ id: target }) => ({ kind: 'move', spaceId, target })),
      ...activatedAbilityOptions(s, PLAYER, spaceId, cards).map(({ id: target }) => ({ kind: 'activate', spaceId, target })),
    ].filter(command => previewTerritoryCommand(s, PLAYER, command, cards).ok);
    const command = commands.length && rng() < .8 ? pick(commands) : null;
    return command ? run(`Player Quick action ${command.kind}`, () => {
      game.inspect(spaceId);
      return game.confirmCommand(game.previewCommand(command));
    }) : run('decline Player Quick action', () => game.declineQuickAction(decision));
  }
  const chooseBoard = () => choosePlayerBoardAction(s, game, cards, rng, pick, run);
  if (s.phase === PHASES.POST_MOVE) {
    if (canEndTurn(s, PLAYER, cards)) return run('end Player turn', game.end);
    const chooseSpell = () => choosePlayerSpell(s, game, cards, rng, pick, run);
    // Alternate the preference without advancing either RNG stream. Each choice is rechecked after settlement.
    const optional = (seed + s.round) % 2 ? chooseSpell() ?? chooseBoard() : chooseBoard() ?? chooseSpell();
    if (optional) return optional;
    if (usesPhase40(s) && !s.turnAllowances?.equipment) {
      const choices = attachmentOptions(s, PLAYER, cards).filter(option => !option.displaced);
      const option = choices.length && rng() < .75 ? pick(choices) : null;
      if (option) return run('attach Player equipment', () =>
        game.confirmAttachment(game.previewAttachment(option.spaceId, option.instance.instanceId)));
    }
    if (canPassPostMovement(s, PLAYER, cards)) return run('pass Player post-movement actions', game.passPostMovement);
    return;
  }
  const board = chooseBoard();
  if (board) return board;
  if (canFinishBoardActions(s, PLAYER)) return run('finish Player board actions', game.finishBoardActions);
  if (canEndTurn(s, PLAYER)) return run('end Player turn', game.end);
}

// Yield to the browser regularly without changing the order of engine callbacks.
export function* simulateMatch(seed, { cardsById, decksById }, observe, {
  exchangePolicy, observeMatchRandom, initialization = 'legacy', setupSeed = (seed ^ 0xb7e15162) >>> 0,
  setupPolicySeed = (seed ^ 0x85a308d3) >>> 0, legacySingleSpellPhase = false,
  rulesVersion, includeDiceSetupToken = true,
  postMovementActions = initialization === 'randomized' && !legacySingleSpellPhase,
} = {}) {
  const audit = createMatchAudit(cardsById, { twoSpellPhases: !legacySingleSpellPhase, postMovementActions,
    auditParticipantStatuses: true });
  const queue = [], recent = [];
  const setupAudit = initialization === 'randomized' ? createRandomizedAudit() : null;
  const policyRng = randomStream(seed ^ 0x3c6ef372);
  const matchRng = randomStream(seed);
  const shuffleRng = randomStream(seed ^ 0x9e3779b9);
  let state, playerView, operations = 0, action = 'start match';
  let matchSamples = 0, shuffleSamples = 0;
  const rng = observeMatchRandom || setupAudit ? () => {
    const value = matchRng();
    matchSamples++;
    observeMatchRandom?.(value, state?.log.length ?? 0);
    return value;
  } : matchRng;
  function observeState(s) {
    state = s;
    if (setupAudit && s.setup?.status !== 'finalized') return;
    setupAudit?.observe(s);
    audit.observe(s);
    observe?.(s);
  }
  const game = createSession({ cardsById, decksById, rng, legacySingleSpellPhase, rulesVersion,
    setupRng: setupAudit ? randomStream(setupSeed) : undefined,
    shuffleRng: setupAudit ? () => { shuffleSamples++; return shuffleRng(); } : shuffleRng,
    observeAuthority(s) { if (usesPhase40(s)) observeState(s); },
    schedule: fn => queue.push(fn), render(s) {
      playerView = s;
      if (!usesPhase40(s)) observeState(s);
    } });
  try {
    if (setupAudit) {
      const policy = randomStream(setupPolicySeed);
      const checkSetup = () => setupAudit.observePending(state, { matchSamples, shuffleSamples, queued: queue.length });
      const started = game.startSetup({ postMovementActions, rulesVersion });
      requireState(started.ok, started.reason);
      setupAudit.recordStart(started.setup, state);
      checkSetup();
      action = 'commit setup coin flip';
      const flipped = game.flipSetupCoin(started.setup.id);
      requireState(flipped.ok, flipped.reason);
      setupAudit.recordCoin(flipped.setup);
      checkSetup();
      let setup = flipped.setup;
      const rivalRecipe = Object.freeze({ ...decksById.rival_fixed.recipe });
      for (const actor of setup.placementOrder) {
        action = `commit ${actor} setup token`;
        // Paired runs retain the original token selection pool on both rules versions.
        const legalTokens = includeDiceSetupToken ? setup.legalTokens : setup.legalTokens.filter(({ id, jumpElement }) => id !== 'd4' && !jumpElement);
        const tokenId = actor === PLAYER ? legalTokens[Math.floor(policy() * legalTokens.length)].id :
          chooseSetupToken({ ...setup, legalTokens }, rivalRecipe, cardsById);
        const committed = game.commitSetupToken(setup.id, actor, tokenId);
        requireState(committed.ok, committed.reason);
        setupAudit.recordToken(setup, committed);
        checkSetup();
        setup = committed.setup;
      }
      action = 'finalize setup';
      const launched = game.finalizeSetup(setup.id);
      requireState(launched.ok, launched.reason);
      requireState(matchSamples === 0 && shuffleSamples === 98, 'Unexpected RNG use during finalization');
      requireState(!game.finalizeSetup(setup.id).ok, 'Setup finalized more than once');
    } else {
      requireState(initialization === 'legacy', `Unknown initialization mode: ${initialization}`);
      game.startLegacy({ postMovementActions });
    }
    while (!state.matchResult) {
      action = 'select next action';
      requireState(++operations <= MAX_OPERATIONS, `Watchdog: exceeded ${MAX_OPERATIONS} operations without a result`);
      // A human input is offered only after queued engine work has caught up.
      // This avoids treating an intermediate render as an invitation to act.
      if (queue.length) {
        action = 'queued engine callback';
        queue.shift()();
      } else {
        const next = playerAction(playerView, game, cardsById, policyRng, exchangePolicy, seed);
        requireState(next, 'Stall: no queued engine work and no eligible Player decision');
        action = next.label;
        requireState(next.fn(), `Stall: engine rejected ${action}`);
      }
      recent.push(action);
      if (recent.length > 8) recent.shift();
      audit.observe(state);
      if (operations % 24 === 0) yield { round: state.round, operations };
    }
    const final = state.matchResult;
    action = 'drain queued callbacks and reject actions after result';
    const snapshot = JSON.stringify(state);
    while (queue.length) {
      requireState(++operations <= MAX_OPERATIONS, 'Watchdog: post-result callbacks did not drain');
      queue.shift()();
    }
    requireState(!game.roll() && !game.end() && !game.finishBoardActions() && (!postMovementActions || !game.passPostMovement()) &&
      !game.requestConcession() && JSON.stringify(state) === snapshot,
      'Completed match accepted another action or changed after the result');
    return { seed, winner: final.winner, reason: final.reason, finalRound: final.finalRound,
      completedRounds: audit.completedRounds, power: [final.participants.player.totalPower, final.participants.rival.totalPower],
      stats: audit.stats, operations, failure: null, pacing: audit.pacing, ...(audit.spells && { spells: audit.spells }),
      ...(audit.postMovement && { postMovement: audit.postMovement }),
      participantStatuses: audit.participantStatuses,
      ...(setupAudit && { setup: { seed: setupSeed, policySeed: setupPolicySeed, ...setupAudit.summary } }) };
  } catch (error) {
    return { seed, operations, stats: audit.stats, ...(audit.spells && { spells: audit.spells }),
      ...(audit.postMovement && { postMovement: audit.postMovement }),
      participantStatuses: audit.participantStatuses,
      failure: `${error.message}\nStep: ${action} · Round ${state?.round ?? '—'} · ${state?.activeParticipant ?? 'no actor'} · ${state?.phase ?? 'no phase'} · queued ${queue.length}`,
      trace: [...recent, ...playerView?.log.slice(-10).map(e => `R${e.round} ${e.text}`) ?? []] };
  } finally { game.stop(); }
}
