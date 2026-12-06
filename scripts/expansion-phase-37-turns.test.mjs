import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { CONFIG } from '../config.js';
import { createMatchCard } from '../opening-deal.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { createProfileStore, getUnopenedPacks } from '../profile-store.js';
import { rivalPublicState } from '../rival-public.js';
import { canEndTurn, canFinishBoardActions, canRoll, canUseSpellPhase, checkCommandSite, checkSpell, chooseTurnOrder,
  commitExchange, commitPrivatePileChoice, commitRoll, commitSpell, declineQuickAction, discardCard, endTurn,
  executeTerritoryCommand, finishBoardActions, getLandingDecision, getPrivatePileDecision, liquidateTerritory, payLandingToll,
  passSpell, PHASES, previewLiquidation, previewSpell, previewTerritoryCommand, stepMovement, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';
import { calculateReward } from './phase-39-reward-fixture.mjs';

const assets = new URL('../assets/', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, assets), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(file)));
const { cardsById: cards, decksById, deckCardsById } = createPlayableCatalog(fixed, { ordinary,
  generated: validateGeneratedCards(read('power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('power-crystals-rival-only.json')),
});
const noRandom = () => assert.fail('This action must not sample match RNG.');
const other = actor => actor === 'player' ? 'rival' : 'player';
const draws = { decksById, cardsById: cards, shuffleRng: noRandom };

function fixture(first = 'player', options) {
  const state = createInitialState(options);
  chooseTurnOrder(state, () => first === 'player' ? 0 : .9);
  for (const participant of Object.values(state.participants)) participant.crystals = 1000;
  return state;
}

function give(state, actor, cardId) {
  const card = createMatchCard(cardId);
  state.participants[actor].hand.push(card);
  return card;
}

function deploy(state, actor, spaceId, cardId = 'card_16', level = 1, stats = {}) {
  const instance = createMatchCard(cardId);
  const { attack, health, maxHealth } = cards[cardId];
  Object.assign(state.territories[spaceId], { owner: actor, level, creature: { instance, attack, health, maxHealth, ...stats } });
  return instance;
}

function cast(state, actor, card, target, discards, optionId) {
  let quote = previewSpell(state, actor, card.instanceId, target, cards, discards);
  assert(quote.ok, quote.reason);
  if (optionId !== undefined) {
    assert(quote.awaitingChoice);
    quote = previewSpell(state, actor, card.instanceId, target, cards, discards,
      { decisionId: quote.decision.id, optionId });
    assert(quote.ok && !quote.awaitingChoice, quote.reason);
  }
  const result = commitSpell(state, actor, card.instanceId, target, cards, quote, { ...draws, rng: noRandom });
  assert(result.ok, result.reason);
  assert.equal(commitSpell(state, actor, card.instanceId, target, cards, quote).ok, false);
  return result;
}

function finishMovement(state) {
  for (let steps = 24; steps > 0; steps--) {
    const result = stepMovement(state);
    assert(result.ok, result.reason);
    if (result.done || result.exchangeVisit) return result;
  }
  assert.fail('Movement did not reach its next decision.');
}

function roll(state, actor, rng = () => 0) {
  assert(commitRoll(state, actor, rng).ok);
  return finishMovement(state);
}

function enterBoard(state, actor) {
  assert(passSpell(state, actor).ok);
  roll(state, actor);
  assert.equal(state.phase, PHASES.LANDING);
}

function enterSecond(state, actor) {
  enterBoard(state, actor);
  assert(finishBoardActions(state, actor).ok);
  assert.equal(state.phase, PHASES.SECOND_SPELL);
}

function verifyBlocked(state, actor, card) {
  assert.equal(canRoll(state, actor), false);
  assert.equal(canFinishBoardActions(state, actor), false);
  assert.equal(finishBoardActions(state, actor).ok, false);
  assert.equal(canUseSpellPhase(state, actor), false);
  assert.equal(passSpell(state, actor).ok, false);
  assert.equal(canEndTurn(state, actor), false);
  assert.equal(endTurn(state, actor).ok, false);
  if (card) assert.equal(checkSpell(state, actor, card.instanceId, cards).ok, false);
}

for (const actor of ['player', 'rival']) {
  for (const [firstCast, secondCast] of [[true, true], [true, false], [false, true], [false, false]]) {
    test(`${actor} ${firstCast ? 'casts' : 'passes'} before movement and ${secondCast ? 'casts' : 'passes'} after board actions`, () => {
      const state = fixture(actor);
      const participant = state.participants[actor];
      participant.lapsCompleted = 1;
      const first = give(state, actor, 'card_410');
      const second = give(state, actor, 'card_410');
      assert.equal(state.phase, PHASES.SPELL);
      assert.equal(canUseSpellPhase(state, other(actor)), false);
      assert.equal(canEndTurn(state, actor), false);
      if (firstCast) cast(state, actor, first, actor);
      else assert(passSpell(state, actor).ok);
      assert.equal(state.phase, PHASES.MOVE);
      assert.equal(checkSpell(state, actor, second.instanceId, cards).ok, false);
      roll(state, actor);
      assert.equal(canFinishBoardActions(state, actor), true);
      assert.equal(finishBoardActions(state, other(actor)).ok, false);
      assert.equal(endTurn(state, actor).ok, false);
      assert(finishBoardActions(state, actor).ok);
      assert.equal(finishBoardActions(state, actor).ok, false);
      assert.equal(canRoll(state, actor), false);
      assert.equal(canUseSpellPhase(state, actor), true);
      assert.equal(state.boardActionUsed, false);
      assert.equal(summonCreature(state, actor, give(state, actor, 'card_18').instanceId, cards).ok, false);
      if (secondCast) cast(state, actor, second, actor);
      else assert(passSpell(state, actor).ok);
      assert.equal(state.phase, PHASES.END);
      assert.equal(canUseSpellPhase(state, actor), false);
      assert.equal(participant.crystals, 1000 + 50 * (Number(firstCast) + Number(secondCast)));
      assert.deepEqual(participant.spent, [firstCast && first, secondCast && second].filter(Boolean));
      assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 1);
      assert.equal(state.log.filter(({ kind }) => kind === 'draw').length, 0);
      assert(endTurn(state, actor).ok);
      assert.equal(state.activeParticipant, other(actor));
      assert.equal(state.phase, PHASES.SPELL);
      assert.equal(state.round, 1);
      assert.equal(endTurn(state, actor).ok, false);
    });
  }

  for (const action of ['summon', 'upgrade', 'Quick upgrade', 'Quick decline']) {
    test(`${actor} can cast after ${action} without restoring a consumed board action`, () => {
      const state = fixture(actor);
      const participant = state.participants[actor];
      participant.lapsCompleted = 1;
      const command = { kind: 'improve', spaceId: 1, target: 2 };
      if (action === 'upgrade') deploy(state, actor, 1);
      enterBoard(state, actor);
      const creature = action === 'upgrade' ? null : give(state, actor, action === 'summon' ? 'card_18' : 'card_62');
      if (creature) {
        assert(summonCreature(state, actor, creature.instanceId, cards).ok);
        assert.equal(state.territories[1].creature.instance, creature);
      }
      if (action.startsWith('Quick')) {
        const decision = state.quickAction;
        assert.equal(decision.actor, actor);
        assert.equal(canFinishBoardActions(state, actor), false);
        assert.equal(finishBoardActions(state, actor).ok, false);
        assert.equal(endTurn(state, actor).ok, false);
        if (action === 'Quick decline') {
          assert(declineQuickAction(state, actor, decision).ok);
          assert.equal(declineQuickAction(state, actor, decision).ok, false);
        }
      }
      if (action.endsWith('upgrade')) {
        const quote = previewTerritoryCommand(state, actor, command, cards);
        const balance = participant.crystals;
        assert.equal(quote.cost, 100);
        assert(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok);
        assert.equal(participant.crystals, balance - quote.cost);
        assert.equal(state.territories[1].level, 2);
        assert.equal(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok, false);
      }
      assert.equal(state.quickAction, null);
      assert(finishBoardActions(state, actor).ok);
      assert.equal(checkCommandSite(state, actor, 1).ok, false);
      const spell = give(state, actor, 'card_410');
      cast(state, actor, spell, actor);
      assert.equal(state.phase, PHASES.END);
      assert.equal(state.boardActionUsed, true);
      assert(participant.spent.includes(spell));
    });
  }

  for (const secondPhase of [false, true]) {
    test(`${actor} Fate Cut resumes its own spell phase ${secondPhase ? 'after' : 'before'} movement and protects pile identity`, () => {
      const state = fixture(actor);
      const enemy = other(actor);
      const caster = state.participants[actor];
      const owner = state.participants[enemy];
      const firstCopy = createMatchCard('card_16');
      const secondCopy = createMatchCard('card_16');
      owner.drawPile = [firstCopy, secondCopy];
      if (secondPhase) enterSecond(state, actor);
      const phase = state.phase;
      const fate = give(state, actor, 'card_424');
      const followup = give(state, actor, 'card_410');
      const result = cast(state, actor, fate, enemy);
      assert(result.awaitingPrivatePileChoice);
      assert.equal(caster.crystals, 980);
      assert.deepEqual(owner.drawPile, [firstCopy, secondCopy]);
      assert.equal(getPrivatePileDecision(state, enemy), null);
      const decision = getPrivatePileDecision(state, actor);
      assert.equal(getPrivatePileDecision(rivalPublicState(state), actor), null);
      assert.deepEqual(decision.cards.map(({ instanceId }) => instanceId), [secondCopy.instanceId, firstCopy.instanceId]);
      verifyBlocked(state, actor, followup);
      assert.equal(commitPrivatePileChoice(state, enemy, decision.id, firstCopy.instanceId, cards).ok, false);
      assert.equal(commitPrivatePileChoice(state, actor, 'stale', firstCopy.instanceId, cards).ok, false);
      assert(commitPrivatePileChoice(state, actor, decision.id, firstCopy.instanceId, cards).ok);
      assert.equal(commitPrivatePileChoice(state, actor, decision.id, firstCopy.instanceId, cards).ok, false);
      assert.deepEqual(owner.spent, [firstCopy]);
      assert.deepEqual(owner.drawPile, [secondCopy]);
      assert.equal(state.phase, phase);
      cast(state, actor, followup, actor);
      assert.equal(state.phase, secondPhase ? PHASES.END : PHASES.MOVE);
      if (!secondPhase) {
        roll(state, actor);
        assert(finishBoardActions(state, actor).ok);
        assert(canUseSpellPhase(state, actor));
      }
    });
  }

  test(`${actor} pays a guarded second-phase Fate Cut while retaining only its legal extra cast`, () => {
    const state = fixture(actor);
    const enemy = other(actor);
    const foe = state.participants[enemy];
    enterSecond(state, actor);
    const fate = give(state, actor, 'card_424');
    const insurance = give(state, actor, 'card_410');
    const guard = makeStatus('spell-guard', 'card_329', enemy, enemy, state);
    assert(applyStatus(state, guard));
    const hidden = new Proxy([], { get() { assert.fail('A guarded private pile must not be read.'); } });
    foe.drawPile = hidden;
    const result = cast(state, actor, fate, enemy);
    assert(result.effectResult.negated);
    assert.equal(state.participants[actor].crystals, 980);
    assert.deepEqual(foe.statuses, []);
    assert.equal(foe.drawPile, hidden);
    assert.equal(getPrivatePileDecision(state, actor), null);
    assert.equal(state.phase, PHASES.SECOND_SPELL);
    cast(state, actor, insurance, actor);
    assert.equal(state.phase, PHASES.END);
  });
}

test('A first-phase quote is stale in the second phase even with the same copy, unchanged cost and target', () => {
  const state = fixture();
  const actor = 'player';
  const source = give(state, actor, 'card_410');
  const old = previewSpell(state, actor, source.instanceId, actor, cards);
  assert(old.ok);
  enterSecond(state, actor);
  assert.equal(commitSpell(state, actor, source.instanceId, actor, cards, old).ok, false);
  assert.deepEqual(state.participants[actor].hand, [source]);
  assert.deepEqual(state.participants[actor].spent, []);
  cast(state, actor, source, actor);
  assert.equal(state.phase, PHASES.END);
});

test('Second-phase target protection rejects Land Ward and still permits Spark’s paid legal target and extra cast', () => {
  const state = fixture();
  const { player } = state.participants;
  deploy(state, 'rival', 3);
  deploy(state, 'player', 8);
  enterSecond(state, 'player');
  const ward = makeStatus('land-ward', 'card_405', 3, 'rival', state);
  assert(applyStatus(state, ward));
  const source = give(state, 'player', 'card_481');
  assert.deepEqual(checkSpell(state, 'player', source.instanceId, cards).targets.map(({ id }) => id), [8]);
  assert.match(previewSpell(state, 'player', source.instanceId, 3, cards).reason, /Land Ward/);
  assert.equal(commitSpell(state, 'player', source.instanceId, 3, cards).ok, false);
  assert.equal(player.crystals, 1000);
  assert.deepEqual(player.hand, [source]);
  const health = state.territories[8].creature.health;
  const result = cast(state, 'player', source, 8);
  assert.equal(result.cost, 30);
  assert.equal(player.crystals, 970);
  assert.equal(state.territories[8].creature.health, health - 10);
  assert.equal(state.territories[3].status, ward);
  assert.equal(state.phase, PHASES.SECOND_SPELL);
  assert(passSpell(state, 'player').ok);
  assert.equal(state.phase, PHASES.END);
});

test('Second-phase Windfall queues the other participant’s discard without starting a new turn', () => {
  const state = fixture();
  const { player, rival } = state.participants;
  const first = Array.from({ length: 6 }, () => give(state, 'rival', 'card_18'));
  const drawn = createMatchCard('card_16');
  rival.drawPile = [drawn];
  enterSecond(state, 'player');
  const source = give(state, 'player', 'card_379');
  cast(state, 'player', source, 'rival');
  assert.equal(player.crystals, 950);
  assert.equal(rival.crystals, 1100);
  assert.deepEqual(rival.hand, [...first, drawn]);
  assert.equal(state.phase, PHASES.DRAW);
  assert.equal(state.pendingDiscard.actor, 'rival');
  assert.equal(state.pendingDiscard.drawId, drawn.instanceId);
  verifyBlocked(state, 'player');
  assert.equal(discardCard(state, 'player', first[2].instanceId, drawn.instanceId).ok, false);
  assert.equal(discardCard(state, 'rival', first[2].instanceId, 'stale-draw').ok, false);
  assert(discardCard(state, 'rival', first[2].instanceId, drawn.instanceId).ok);
  assert.equal(discardCard(state, 'rival', first[2].instanceId, drawn.instanceId).ok, false);
  assert.deepEqual(rival.spent, [first[2]]);
  assert.equal(state.phase, PHASES.END);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.log.filter(({ kind }) => kind === 'turn').length, 1);
});

test('Second-phase Foretell holds End through private selection and overflow discard', () => {
  const state = fixture();
  const { player } = state.participants;
  enterSecond(state, 'player');
  const source = give(state, 'player', 'card_374');
  const held = Array.from({ length: 6 }, () => give(state, 'player', 'card_18'));
  const chosen = createMatchCard('card_16');
  player.drawPile = [chosen];

  assert(cast(state, 'player', source, 'self').awaitingPrivatePileChoice);
  verifyBlocked(state, 'player');
  const decision = getPrivatePileDecision(state, 'player');
  assert(commitPrivatePileChoice(state, 'player', decision.id, chosen.instanceId, cards).ok);
  assert.equal(state.phase, PHASES.DRAW);
  assert.equal(state.pendingDiscard?.drawId, chosen.instanceId);
  assert.deepEqual(player.hand, [...held, chosen]);
  verifyBlocked(state, 'player');
  assert(discardCard(state, 'player', held[1].instanceId, chosen.instanceId).ok);
  assert.deepEqual(player.spent, [source, held[1]]);
  assert.equal(player.hand.length, 6);
  assert.equal(player.hand.at(-1), chosen);
  assert.equal(state.phase, PHASES.END);
});

test('Second-phase Crystal Curse holds the active turn until the other participant releases collateral', () => {
  const state = fixture('rival');
  const { player, rival } = state.participants;
  player.crystals = 0;
  const collateral = deploy(state, 'player', 13);
  enterSecond(state, 'rival');
  const source = give(state, 'rival', 'card_417');
  assert(cast(state, 'rival', source, 'player').blocked);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.equal(state.tollObligation?.debtor, 'player');
  assert.equal(state.tollObligation.remaining, 100);
  assert.equal(rival.crystals, 980);
  verifyBlocked(state, 'rival');
  assert.equal(previewLiquidation(state, 'rival', 13).ok, false);
  const release = previewLiquidation(state, 'player', 13);
  assert(release.ok, release.reason);
  assert(liquidateTerritory(state, 'player', release, draws).ok);
  assert.equal(liquidateTerritory(state, 'player', release, draws).ok, false);
  assert.deepEqual(player.spent, [collateral]);
  assert.equal(player.crystals, release.proceeds - 100);
  assert.equal(state.territories[13].creature, null);
  assert.equal(state.phase, PHASES.END);
  assert.equal(state.activeParticipant, 'rival');
});

test('First-phase Fire Jump skips the normal die yet still leads to board actions and a second spell', () => {
  const state = fixture();
  const actor = 'player';
  const player = state.participants[actor];
  player.position = 2;
  cast(state, actor, give(state, actor, 'card_415'), 1);
  assert.equal(commitRoll(state, actor, noRandom).ok, false);
  finishMovement(state);
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(player.position, 1);
  assert.equal(state.hasRolled, false);
  assert(finishBoardActions(state, actor).ok);
  assert(canUseSpellPhase(state, actor));
  cast(state, actor, give(state, actor, 'card_410'), actor);
  assert.equal(state.phase, PHASES.END);
  assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 0);
});

test('Second-phase Base Recall can force the opponent to Base with no bonus, victory, or new active landing', () => {
  const state = fixture();
  const { player, rival } = state.participants;
  enterSecond(state, 'player');
  Object.assign(rival, { position: 13, crystals: 6000, checkpoints: { A: true, B: true } });
  const discard = give(state, 'player', 'card_18');
  const source = give(state, 'player', 'card_480');
  const result = cast(state, 'player', source, 'rival', [discard.instanceId]);
  assert.deepEqual(result.effectResult.transport, { participant: 'rival', from: 13, to: 0 });
  assert.equal(state.movement, null);
  assert.equal(state.matchResult, null);
  assert.deepEqual([rival.position, rival.crystals, rival.lapsCompleted], [0, 6000, 0]);
  assert.deepEqual(rival.checkpoints, { A: true, B: true });
  assert.equal(player.position, 1);
  assert.equal(state.phase, PHASES.END);
  assert.equal(state.log.filter(({ kind }) => kind === 'land').length, 1);
});

test('Second-phase Fire Jump resolves the committed landing toll without reopening board actions or rolling again', () => {
  const state = fixture();
  const actor = 'player';
  const { player, rival } = state.participants;
  player.position = 1;
  deploy(state, 'rival', 1, 'card_94');
  enterSecond(state, actor);
  const source = give(state, actor, 'card_415');
  const { movement } = cast(state, actor, source, 1);
  assert.equal(movement.kind, 'transport');
  verifyBlocked(state, actor);
  finishMovement(state);
  const decision = getLandingDecision(state, actor);
  assert(decision.ok, decision.reason);
  assert.equal(decision.landing.spaceId, 1);
  verifyBlocked(state, actor);
  assert(payLandingToll(state, actor, decision.landing).ok);
  assert.equal(payLandingToll(state, actor, decision.landing).ok, false);
  assert.equal(state.phase, PHASES.END);
  assert.equal(player.position, 1);
  assert.equal(player.crystals, 980 - decision.toll);
  assert.equal(rival.crystals, 1000 + decision.toll);
  assert.equal(state.hasRolled, true);
  assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 1);
  assert.equal(state.log.filter(({ kind }) => kind === 'land').length, 2);
  assert.equal(summonCreature(state, actor, give(state, actor, 'card_18').instanceId, cards).ok, false);
});

test('Second-phase Waypoint Jump offers one Exchange decision and cannot restore the ordinary board entitlement', () => {
  const state = fixture();
  const actor = 'player';
  state.participants[actor].position = 10;
  enterBoard(state, actor);
  const creature = give(state, actor, 'card_18');
  assert(summonCreature(state, actor, creature.instanceId, cards).ok);
  assert(finishBoardActions(state, actor).ok);
  cast(state, actor, give(state, actor, 'card_463'), 12);
  const { exchangeVisit } = finishMovement(state);
  assert.equal(exchangeVisit.spaceId, 12);
  verifyBlocked(state, actor);
  const trade = { kind: 'buy', element: 'Earth', quantity: 2 };
  assert(commitExchange(state, actor, exchangeVisit, trade).ok);
  assert.equal(commitExchange(state, actor, exchangeVisit, trade).ok, false);
  finishMovement(state);
  assert.equal(state.participants[actor].shares.Earth, 2);
  assert.equal(state.territories[11].creature.instance, creature);
  assert.equal(state.phase, PHASES.END);
  assert.equal(state.boardActionUsed, true);
  assert.equal(state.exchangeVisit, null);
});

test('Second-phase Nudge moves the exact deployed instance without moving the token or granting a new board action', () => {
  const state = fixture();
  const actor = 'player';
  const moving = deploy(state, actor, 8, 'card_16', 2);
  enterSecond(state, actor);
  const spell = give(state, actor, 'card_462');
  const { effectResult } = cast(state, actor, spell, 8, undefined, '9');
  assert.equal(effectResult.structuralMovement.destinationId, 9);
  assert.equal(state.territories[8].creature, null);
  assert.equal(state.territories[9].creature.instance, moving);
  assert.equal(state.participants[actor].position, 1);
  assert.equal(state.participants[actor].crystals, 900);
  assert.equal(checkCommandSite(state, actor, 9).ok, false);
  assert.equal(state.phase, PHASES.END);
});

test('A second-phase next-roll spell waits through the other turn and is consumed by one eligible die result', () => {
  const actor = 'player';
  const enemy = other(actor);
  const state = fixture(actor);
  const player = state.participants[actor];
  enterSecond(state, actor);
  cast(state, actor, give(state, actor, 'card_389'), actor);
  const pending = (player.statuses[0] ?? null);
  assert.equal(pending.id, 'roll-one');
  assert.equal(pending.expiry.kind, 'next-roll');
  assert(endTurn(state, actor).ok);
  assert.equal((player.statuses[0] ?? null), pending);
  enterSecond(state, enemy);
  assert(passSpell(state, enemy).ok);
  assert(endTurn(state, enemy).ok);
  assert.equal(state.round, 2);
  assert.equal((player.statuses[0] ?? null), pending);
  assert(passSpell(state, actor).ok);
  assert.equal(commitRoll(state, actor, noRandom).value, 1);
  assert.deepEqual(player.statuses, []);
  finishMovement(state);
  assert.equal(player.position, 2);
  assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 3);
});

test('A timed status cast after board actions expires at the matching second spell boundary', () => {
  const actor = 'player';
  const state = fixture(actor);
  const player = state.participants[actor];
  enterSecond(state, actor);
  cast(state, actor, give(state, actor, 'card_384'), actor);
  const sprint = (player.statuses[0] ?? null);
  assert.deepEqual([sprint.expiry.round, sprint.expiry.phase, sprint.expiry.participant], [3, PHASES.SECOND_SPELL, actor]);
  assert(endTurn(state, actor).ok);
  for (const active of ['rival', 'player', 'rival']) {
    state.participants[active].position = 0;
    enterSecond(state, active);
    assert.equal((player.statuses[0] ?? null), sprint);
    assert(passSpell(state, active).ok);
    assert(endTurn(state, active).ok);
  }
  assert.equal(state.round, 3);
  assert.equal((player.statuses[0] ?? null), sprint);
  player.position = 0;
  assert(passSpell(state, actor).ok);
  assert.equal(commitRoll(state, actor, () => .5).value, 7);
  finishMovement(state);
  assert(finishBoardActions(state, actor).ok);
  assert.deepEqual(player.statuses, []);
  assert.equal(state.log.filter(({ text }) => text.includes('Sprint expired')).length, 1);
});

test('A late timed status reaches its expiry deadline when bankruptcy skips the caster’s second phase', () => {
  const state = fixture();
  const { player, rival } = state.participants;
  enterSecond(state, 'player');
  cast(state, 'player', give(state, 'player', 'card_384'), 'rival');
  const sprint = (rival.statuses[0] ?? null);
  assert.deepEqual(sprint.expiry, { kind: 'phase', round: 3, phase: PHASES.SECOND_SPELL, participant: 'player' });
  assert(endTurn(state, 'player').ok);
  for (const actor of ['rival', 'player', 'rival']) {
    state.participants[actor].position = 0;
    enterSecond(state, actor);
    assert.equal((rival.statuses[0] ?? null), sprint);
    assert(passSpell(state, actor).ok);
    assert(endTurn(state, actor).ok);
  }

  assert.equal(state.round, 3);
  player.position = 0;
  player.crystals = 0;
  deploy(state, 'rival', 1);
  assert(passSpell(state, 'player').ok);
  roll(state, 'player');
  const decision = getLandingDecision(state, 'player');
  assert(decision.ok, decision.reason);
  const result = payLandingToll(state, 'player', decision.landing);
  assert(result.ok && result.turnEnded);
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(state.phase, PHASES.SPELL);
  assert.equal(state.round, 3);
  assert.deepEqual(rival.statuses, []);
  assert.equal(state.log.filter(({ text }) => text.includes('Sprint expired')).length, 1);
});

test('Second-phase Remote Command lasts through the caster’s next complete turn', () => {
  const state = fixture();
  const { player } = state.participants;
  deploy(state, 'player', 9);
  enterSecond(state, 'player');
  const source = give(state, 'player', 'card_461');
  cast(state, 'player', source, 'player');
  const status = (player.statuses[0] ?? null);
  assert.equal(status.id, 'quick-command');
  assert.deepEqual(status.expiry, { kind: 'next-complete-turn', round: 2, participant: 'player' });
  assert.deepEqual(player.drawPile, [source]);
  assert(endTurn(state, 'player').ok);
  assert.equal((player.statuses[0] ?? null), status);
  enterSecond(state, 'rival');
  assert(passSpell(state, 'rival').ok);
  assert(endTurn(state, 'rival').ok);
  enterBoard(state, 'player');
  const command = { kind: 'improve', spaceId: 9, target: 2 };
  assert(executeTerritoryCommand(state, 'player', command, cards).ok);
  assert.equal(state.territories[9].level, 2);
  assert(finishBoardActions(state, 'player').ok);
  assert(passSpell(state, 'player').ok);
  assert.equal((player.statuses[0] ?? null), status);
  assert(endTurn(state, 'player').ok);
  assert.deepEqual(player.statuses, []);
  assert.equal(state.log.filter(({ text }) => text.includes('Remote command expired')).length, 1);
});

test('Round 100 waits for the final second spell and settles once from post-spell Total Power', () => {
  const state = fixture();
  state.round = CONFIG.roundLimit;
  const { player, rival } = state.participants;
  player.crystals = 1050;
  enterSecond(state, 'player');
  assert(passSpell(state, 'player').ok);
  assert(endTurn(state, 'player').ok);
  assert.equal(state.phase, PHASES.SPELL);
  assert.equal(state.round, CONFIG.roundLimit);
  enterSecond(state, 'rival');
  assert.equal(endTurn(state, 'rival').ok, false);
  cast(state, 'rival', give(state, 'rival', 'card_417'), 'player');
  assert.deepEqual([player.crystals, rival.crystals], [950, 980]);
  assert.equal(state.matchResult, null);
  assert(endTurn(state, 'rival').ok);
  assert.deepEqual([state.phase, state.matchResult.reason, state.matchResult.winner, state.round],
    [PHASES.FINISHED, 'round-limit', 'rival', CONFIG.roundLimit]);
  assert.equal(endTurn(state, 'rival').ok, false);
  assert.equal(state.log.filter(({ kind }) => kind === 'end').length, 2);
});

test('Phase 36 setup enters the new turn flow, and second-phase Base Recall victory rewards the profile once', async () => {
  const values = new Map();
  const store = createProfileStore({ decksById, deckCardsById, locks: null, rng: noRandom,
    storage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } });
  const { profile } = await store.initialize();
  let state;
  const game = createSession({ cardsById: cards, decksById, setupRng: () => 0, shuffleRng: () => 0,
    rng: noRandom, render: current => { state = current; } });
  try {
    const { setup } = game.startSetup({ postMovementActions: false });
    assert(game.flipSetupCoin(setup.id).ok);
    assert.deepEqual(state.setup.placementOrder, ['rival', 'player']);
    assert.equal(state.activeParticipant, null);
    assert(game.commitSetupToken(setup.id, 'rival', 'fire').ok);
    assert(game.commitSetupToken(setup.id, 'player', 'skip').ok);
    assert(game.finalizeSetup(setup.id).ok);
    const { player, rival } = state.participants;
    assert.deepEqual([player.hand.length, rival.hand.length, player.crystals], [5, 4, 250]);
    assert.equal(state.phase, PHASES.SPELL);
    player.position = 8;
    const paidCard = give(state, 'player', 'card_18');
    const source = give(state, 'player', 'card_480');
    enterSecond(state, 'player');
    player.crystals = 4900;
    player.checkpoints = { A: true, B: true };
    assert.equal(checkSpell(state, 'player', source.instanceId, cards).awaitingDiscards, true);
    const unpaid = previewSpell(state, 'player', source.instanceId, 'player', cards);
    assert.equal(unpaid.ok, false);
    assert.equal(previewSpell(state, 'player', source.instanceId, 'player', cards, [source.instanceId]).ok, false);
    const result = cast(state, 'player', source, 'player', [paidCard.instanceId]);
    assert.equal(result.cost, 80);
    assert.equal(result.matchResult, state.matchResult);
    assert.deepEqual([state.phase, state.matchResult.reason, state.matchResult.winner, player.position, player.lapsCompleted],
      [PHASES.FINISHED, 'base-victory', 'player', 0, 1]);
    assert.deepEqual(player.spent, [source, paidCard]);
    assert.equal(state.log.filter(({ kind }) => kind === 'draw').length, 1);
    assert.deepEqual(store.read(), profile);
    const claim = calculateReward(state.matchResult);
    const reward = await store.claimMatchReward(profile.profileId, claim);
    const duplicate = await store.claimMatchReward(profile.profileId, claim);
    assert.deepEqual([reward.status, duplicate.status], ['credited', 'already-credited']);
    assert.deepEqual(duplicate.receipt, reward.receipt);
    assert.equal(store.read().crystalShards, profile.crystalShards + reward.cr);
    assert.equal(getUnopenedPacks(store.read()).length, getUnopenedPacks(profile).length + 1);
    assert.deepEqual(store.read().collection, profile.collection);
  } finally {
    game.stop();
  }
});

test('The test-only single-phase fixture keeps its independently selectable fixed-board flow', () => {
  const state = fixture('player', { legacySingleSpellPhase: true });
  enterBoard(state, 'player');
  assert.equal(canFinishBoardActions(state, 'player'), false);
  assert.equal(canEndTurn(state, 'player'), true);
  assert(endTurn(state, 'player').ok);
  assert.equal(state.phase, PHASES.SPELL);
  assert.equal(state.activeParticipant, 'rival');
});

function sessionFixture(t, first = 'player') {
  const work = [];
  let state;
  let renderedPhase;
  let samples = 0;
  const game = createSession({ cardsById: cards, render: next => { state = next; renderedPhase = next.phase; },
    schedule: run => work.push(run), rng: () => ++samples === 1 && first === 'rival' ? .9 : 0 });
  t.after(() => game.stop());
  game.startLegacy({ legacySingleSpellPhase: false });
  assert.equal(state.activeParticipant, first);
  for (const participant of Object.values(state.participants)) participant.crystals = 400;
  return { game, state, get samples() { return samples; }, get renderedPhase() { return renderedPhase; },
    flush() {
      for (let remaining = 80; work.length; remaining--) {
        assert(remaining > 0, 'Session did not reach its next decision.');
        const next = work.shift();
        next();
        next();
      }
    },
  };
}

function advancePlayerSession(h) {
  assert(h.game.passSpell());
  assert(h.game.roll());
  h.flush();
  assert.equal(h.state.phase, PHASES.LANDING);
  assert.equal(h.game.end(), false);
  assert(h.game.finishBoardActions());
  assert.equal(h.state.phase, PHASES.SECOND_SPELL);
}

test('Late Cart Ride waits for manual combat Continue and off-turn liquidation before returning the exact spell copy', t => {
  const h = sessionFixture(t);
  const { game, state } = h;
  const { player, rival } = state.participants;
  player.position = 14;
  rival.position = 19;
  rival.crystals = 0;
  const moving = deploy(state, 'player', 1);
  const ferryman = deploy(state, 'rival', 3, 'card_115', 3);
  advancePlayerSession(h);

  const source = give(state, 'player', 'card_341');
  const initial = game.previewSpell(source.instanceId, 1);
  assert(initial.ok && initial.awaitingChoice, initial.reason);
  const choice = { decisionId: initial.decision.id, optionId: '3' };
  const cancelled = game.previewSpell(source.instanceId, 1, undefined, choice);
  assert(cancelled.ok && !cancelled.awaitingChoice, cancelled.reason);
  game.cancelSpell();
  assert.equal(game.confirmSpell(cancelled), false);
  assert.equal(state.phase, PHASES.SECOND_SPELL);
  assert.equal(game.finishBoardActions(), false);
  assert.deepEqual(player.spent, []);
  assert.equal(h.samples, 2);

  const quote = game.previewSpell(source.instanceId, 1, undefined, choice);
  assert(game.confirmSpell(quote));
  assert.equal(game.confirmSpell(quote), false);
  const equipment = state.equipmentDecision;
  assert.deepEqual([equipment.actor, equipment.role, equipment.battle.invader.instance], ['player', 'invader', moving]);
  verifyBlocked(state, 'player');
  assert(game.chooseEquipment(equipment, null));
  assert.equal(game.chooseEquipment(equipment, null), false);
  h.flush();
  const result = state.combatResult;
  assert.equal(result.outcome, 'retreat');
  assert.equal(result.toll, null);
  assert.equal(result.record.events.find(event => event.type === 'combat_obligation').obligation.debtor, 'rival');
  assert.equal(state.territories[3].creature.instance, ferryman);
  assert.deepEqual(player.drawPile, []);
  assert(player.spent.includes(source));
  assert.equal(game.end(), false);
  assert(game.continueCombat(result));
  assert.equal(game.continueCombat(result), false);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.equal(state.tollObligation.debtor, 'rival');
  assert.equal(state.activeParticipant, 'player');
  assert.equal(game.end(), false);
  assert.deepEqual(player.drawPile, []);
  h.flush();

  assert.equal(state.phase, PHASES.END);
  assert.deepEqual([state.activeParticipant, state.turnIndex, state.round], ['player', 0, 1]);
  assert.deepEqual([player.position, rival.position], [15, 19]);
  assert.equal(state.territories[3].creature, null);
  assert.equal(rival.spent.includes(ferryman), true);
  assert.equal(player.crystals, 350);
  assert.deepEqual(player.drawPile, [source]);
  assert.equal(player.spent.includes(source), false);
  assert.equal(state.log.filter(entry => entry.action === 'spell-returned').length, 1);
  assert.equal(state.log.filter(entry => entry.action === 'spell-combat-resolved').length, 1);
  assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 1);
  assert.equal(state.log.filter(({ kind }) => kind === 'end').length, 0);
  assert(game.end());
  assert.equal(state.activeParticipant, 'rival');
  assert.equal(game.end(), false);
});

test('A second-phase jump can resolve a legal landing invasion and the captured creature’s Quick action', t => {
  const h = sessionFixture(t);
  const { game, state } = h;
  const { player } = state.participants;
  player.position = 1;
  const defender = deploy(state, 'rival', 1, 'card_94', 2, { attack: 1, health: 1, maxHealth: 1 });
  advancePlayerSession(h);
  const raider = give(state, 'player', 'card_62');
  const source = give(state, 'player', 'card_415');
  const spell = game.previewSpell(source.instanceId, 1);
  assert(spell.ok, spell.reason);
  assert(game.confirmSpell(spell));
  h.flush();
  assert.equal(state.phase, PHASES.LANDING_DECISION);
  const invasion = game.previewInvasion(raider.instanceId);
  assert(invasion.ok, invasion.reason);
  assert(game.confirmInvasion(invasion));
  assert.equal(game.confirmInvasion(invasion), false);
  const equipment = state.equipmentDecision;
  assert.equal(equipment.actor, 'player');
  assert(game.chooseEquipment(equipment, null));
  h.flush();
  const result = state.combatResult;
  assert.equal(result.outcome, 'captured');
  assert.equal(result.record.fighters.defender.instanceId, defender.instanceId);
  assert.equal(state.territories[1].creature.instance, raider);
  assert.equal(game.end(), false);
  assert(game.continueCombat(result));
  assert.equal(state.quickAction?.instanceId, raider.instanceId);
  assert.equal(game.end(), false);
  const command = { kind: 'improve', spaceId: 1, target: 3 };
  game.inspect(1);
  const improvement = game.previewCommand(command);
  assert(improvement.ok, improvement.reason);
  assert(game.confirmCommand(improvement));
  assert.equal(game.confirmCommand(improvement), false);
  assert.equal(state.phase, PHASES.END);
  assert.equal(h.renderedPhase, PHASES.END);
  assert.equal(state.quickAction, null);
  assert.equal(state.territories[1].level, 3);
  assert.equal(state.boardActionUsed, true);
  assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 1);
  assert.equal(game.roll(), false);
});

test('Second-phase creature movement holds for a combat choice before manual Continue', t => {
  const h = sessionFixture(t);
  const { game, state } = h;
  const { rival } = state.participants;
  const moving = deploy(state, 'player', 8, 'card_175');
  const defeated = deploy(state, 'rival', 9, 'card_248', 1, { attack: 0, health: 5, maxHealth: 5 });
  Object.assign(rival.shares, { Fire: 10, Water: 10 });
  advancePlayerSession(h);
  const source = give(state, 'player', 'card_462');
  const initial = game.previewSpell(source.instanceId, 8);
  assert(initial.ok && initial.awaitingChoice, initial.reason);
  const quote = game.previewSpell(source.instanceId, 8, undefined, { decisionId: initial.decision.id, optionId: '9' });
  assert(quote.ok && !quote.awaitingChoice, quote.reason);
  assert(game.confirmSpell(quote));
  assert(game.chooseEquipment(state.equipmentDecision, null));
  h.flush();

  const choice = state.combatChoice;
  assert.equal(state.phase, PHASES.COMBAT_CHOICE);
  assert.deepEqual([choice.controller, choice.kind, choice.defeated.instanceId], ['player', 'share-loss', defeated.instanceId]);
  assert.equal(state.combatResult, null);
  assert.equal(game.end(), false);
  assert.equal(game.chooseCombatOption('stale', 'Fire'), false);
  assert.equal(game.chooseCombatOption(choice.id, 'Earth'), false);
  assert.deepEqual([rival.shares.Fire, rival.shares.Water], [10, 10]);
  assert(game.chooseCombatOption(choice.id, 'Water'));
  assert.equal(game.chooseCombatOption(choice.id, 'Water'), false);
  assert.deepEqual([rival.shares.Fire, rival.shares.Water], [10, 7]);
  const result = state.combatResult;
  assert.equal(result.outcome, 'captured');
  assert.equal(state.territories[9].creature.instance, moving);
  assert.equal(game.end(), false);
  assert(game.continueCombat(result));
  assert.equal(state.phase, PHASES.END);
  assert.equal(state.battleHistory.length, 1);
});

test('Rival commits spell decisions independently before and after its board action', t => {
  const h = sessionFixture(t, 'rival');
  const { state } = h;
  const { rival, player } = state.participants;
  const curse = give(state, 'rival', 'card_417');
  const harvest = give(state, 'rival', 'card_369');
  const creature = give(state, 'rival', 'card_18');
  assert.equal(state.territories[1].owner, null);
  assert.equal(h.samples, 1);
  h.flush();

  assert.deepEqual(rival.spent, [curse, harvest]);
  assert.equal(state.territories[1].creature.instance, creature);
  assert.deepEqual([player.crystals, rival.crystals], [300, 410]);
  const phases = state.log.filter(entry => entry.spellEvent === 'cast').map(({ spellActor, spellPhase }) => [spellActor, spellPhase]);
  assert.deepEqual(phases, [['rival', PHASES.SPELL], ['rival', PHASES.SECOND_SPELL]]);
  const kinds = state.log.filter(({ kind, spellEvent }) => spellEvent === 'cast' || ['roll', 'summon', 'end'].includes(kind)).map(({ kind }) => kind);
  assert.deepEqual(kinds, ['spell', 'roll', 'summon', 'spell', 'end']);
  assert.equal(h.samples, 2);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.phase, PHASES.SPELL);
});
