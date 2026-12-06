import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CONFIG } from '../config.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';
import { canEndTurn, canPassPostMovement, canRoll, checkSpell, checkSummon, chooseTurnOrder, commitExchange, commitPrivatePileChoice,
  commitRoll, commitSpell, discardCard, endTurn, executeTerritoryCommand, finishBoardActions, getLandingDecision,
  getPrivatePileDecision, liquidateTerritory, passPostMovement, passSpell, payLandingToll, PHASES, previewLiquidation, previewSpell,
  previewTerritoryCommand, stepMovement, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const assets = new URL('../assets/', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, assets), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(file)));
const { cardsById: cards, decksById } = createPlayableCatalog(fixed, {
  ordinary, generated: validateGeneratedCards(read('power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('power-crystals-rival-only.json')),
});
const noRandom = () => assert.fail('This action must not sample match RNG.');
const other = actor => actor === 'player' ? 'rival' : 'player';
const cardOptions = { cardsById: cards };
const drawOptions = { ...cardOptions, decksById, shuffleRng: noRandom };
const upgrade = spaceId => ({ kind: 'improve', spaceId, target: 2 });

function fixture(first = 'player', drawn) {
  const state = createInitialState({ postMovementActions: true });
  if (drawn) state.participants[first].drawPile = [drawn];
  chooseTurnOrder(state, () => first === 'player' ? 0 : 0.9, drawn ? drawOptions : undefined);
  for (const participant of Object.values(state.participants)) {
    Object.assign(participant, { crystals: 1000, lapsCompleted: 1 });
  }
  return state;
}

function give(state, actor, cardId) {
  const instance = createMatchCard(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function deploy(state, actor, spaceId, cardId = 'card_16', stats = {}) {
  const instance = createMatchCard(cardId);
  const { attack, health, maxHealth } = cards[cardId];
  Object.assign(state.territories[spaceId], { owner: actor, creature: { instance, attack, health, maxHealth, ...stats } });
  return instance;
}

function cast(state, actor, source, target, discards) {
  const quote = previewSpell(state, actor, source.instanceId, target, cards, discards);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, actor, source.instanceId, target, cards, quote, { ...drawOptions, rng: noRandom });
  assert(result.ok, result.reason);
  assert.equal(commitSpell(state, actor, source.instanceId, target, cards, quote).ok, false);
  return result;
}

function summon(state, actor, source) {
  const quote = checkSummon(state, actor, source.instanceId, cards);
  assert(quote.ok, quote.reason);
  const result = summonCreature(state, actor, source.instanceId, cards, undefined, quote);
  assert(result.ok, result.reason);
  return quote;
}

function command(state, actor, action) {
  const quote = previewTerritoryCommand(state, actor, action, cards);
  assert(quote.ok, quote.reason);
  assert(executeTerritoryCommand(state, actor, action, cards, { expected: quote }).ok);
  return quote;
}

function finishMovement(state) {
  for (let remaining = 24; remaining > 0; remaining--) {
    const result = stepMovement(state);
    assert(result.ok, result.reason);
    if (result.done || result.exchangeVisit) return result;
  }
  assert.fail('Movement did not reach its next decision.');
}

function roll(state, actor) {
  assert(commitRoll(state, actor, () => 0).ok);
  return finishMovement(state);
}

function enterActions(state, actor) {
  assert(passSpell(state, actor).ok);
  roll(state, actor);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(finishBoardActions(state, actor).ok, false);
}

function assertPending(state, actor) {
  assert.equal(canPassPostMovement(state, actor, cards), false);
  assert.equal(passPostMovement(state, actor, cards).ok, false);
  assert.equal(canEndTurn(state, actor, cards), false);
  assert.equal(endTurn(state, actor, cardOptions).ok, false);
}

function assertEndsOnce(state, actor) {
  const before = state.log.filter(({ kind }) => kind === 'end').length;
  assert.equal(canPassPostMovement(state, actor, cards), false);
  assert.equal(canEndTurn(state, actor, cards), true);
  assert(endTurn(state, actor, cardOptions).ok);
  assert.equal(endTurn(state, actor, cardOptions).ok, false);
  assert.equal(state.log.filter(({ kind }) => kind === 'end').length, before + 1);
}

for (const actor of ['player', 'rival']) {
  for (const boardAction of ['summon', 'territory command']) {
    for (const spellFirst of [false, true]) {
      test(`${actor} can ${spellFirst ? `cast then ${boardAction}` : `${boardAction} then cast`} after movement`, () => {
        const state = fixture(actor);
        const spell = give(state, actor, 'card_410');
        const extraSpell = give(state, actor, 'card_410');
        const creature = give(state, actor, 'card_18');
        const secondCreature = give(state, actor, 'card_18');
        if (boardAction === 'territory command') deploy(state, actor, 1);
        enterActions(state, actor);
        const act = () => {
          if (boardAction === 'summon') {
            summon(state, actor, creature);
            assert.equal(state.territories[1].creature.instance, creature);
          } else {
            const quote = command(state, actor, upgrade(1));
            assert.equal(executeTerritoryCommand(state, actor, upgrade(1), cards, { expected: quote }).ok, false);
            assert.equal(state.territories[1].level, 2);
          }
          assert.equal(state.boardActionUsed, true);
        };
        const useSpell = () => {
          assert.equal(cast(state, actor, spell, actor).spellPhase, PHASES.SECOND_SPELL);
          assert.equal(state.postMovementSpellUsed, true);
          assert.equal(checkSpell(state, actor, extraSpell.instanceId, cards).ok, false);
          assert.equal(commitSpell(state, actor, extraSpell.instanceId, actor, cards).ok, false);
        };
        assert.equal(canEndTurn(state, actor, cards), false);
        assert.equal(passPostMovement(state, other(actor), cards).ok, false);
        if (spellFirst) {
          useSpell();
          assert.equal(state.boardActionUsed, false);
          assert(canPassPostMovement(state, actor, cards));
          act();
        } else {
          act();
          assert.equal(state.postMovementSpellUsed, false);
          assert(canPassPostMovement(state, actor, cards));
          useSpell();
        }
        assert.equal(state.phase, PHASES.POST_MOVE);
        assert.equal(summonCreature(state, actor, secondCreature.instanceId, cards).ok, false);
        assert.equal(canRoll(state, actor), false);
        assertEndsOnce(state, actor);
        assert.equal(state.activeParticipant, other(actor));
      });
    }
  }
}

test('One normal draw and die roll separate first and post-movement casts', () => {
  const actor = 'player';
  const drawn = createMatchCard('card_410');
  const state = fixture(actor, drawn);
  const second = give(state, actor, 'card_410');
  const firstPhaseQuote = previewSpell(state, actor, second.instanceId, actor, cards);
  assert(firstPhaseQuote.ok, firstPhaseQuote.reason);
  cast(state, actor, drawn, actor);
  assert.equal(state.phase, PHASES.MOVE);
  assert.equal(checkSpell(state, actor, second.instanceId, cards).ok, false);
  roll(state, actor);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(commitSpell(state, actor, second.instanceId, actor, cards, firstPhaseQuote).ok, false);
  cast(state, actor, second, actor);
  assert.equal(commitRoll(state, actor, noRandom).ok, false);
  assert.deepEqual(state.log.filter(({ kind, spellEvent }) => ['draw', 'roll'].includes(kind) || spellEvent === 'cast')
    .map(({ kind, spellPhase }) => spellPhase ?? kind), ['draw', PHASES.SPELL, 'roll', PHASES.SECOND_SPELL]);
  assertEndsOnce(state, actor);
});

test('A first-phase extra cast leaves the ordinary post-movement cast available', () => {
  const state = fixture();
  deploy(state, 'rival', 8);
  const spark = give(state, 'player', 'card_481');
  const extra = give(state, 'player', 'card_410');
  const late = give(state, 'player', 'card_410');
  cast(state, 'player', spark, 8);
  assert.equal(state.phase, PHASES.SPELL);
  cast(state, 'player', extra, 'player');
  assert.equal(state.phase, PHASES.MOVE);
  roll(state, 'player');
  assert.equal(state.postMovementSpellUsed, false);
  cast(state, 'player', late, 'player');
  assertEndsOnce(state, 'player');
});

for (const used of [null, 'summon', 'spell']) {
  test(`Pass ${used ? `after using ${used}` : 'with both entitlements available'} forfeits actions until explicit End Turn`, () => {
    const state = fixture();
    const creature = give(state, 'player', 'card_18');
    const spell = give(state, 'player', 'card_410');
    enterActions(state, 'player');
    if (used === 'summon') summon(state, 'player', creature);
    if (used === 'spell') cast(state, 'player', spell, 'player');
    assert(canPassPostMovement(state, 'player', cards));
    assert.equal(canEndTurn(state, 'player', cards), false);
    assert(passPostMovement(state, 'player', cards).ok);
    assert.deepEqual([state.activeParticipant, state.turnIndex, state.round], ['player', 0, 1]);
    assert.equal(state.log.some(({ kind }) => kind === 'end'), false);
    assert.equal(passPostMovement(state, 'player', cards).ok, false);
    assert.equal(summonCreature(state, 'player', creature.instanceId, cards).ok, false);
    assert.equal(checkSpell(state, 'player', spell.instanceId, cards).ok, false);
    assertEndsOnce(state, 'player');
  });
}

test('End Turn is immediately available when both optional actions are currently illegal', () => {
  const state = fixture();
  const player = state.participants.player;
  player.position = 5;
  player.crystals = 0;
  const creature = give(state, 'player', 'card_18');
  const spell = give(state, 'player', 'card_417');
  enterActions(state, 'player');
  assert.equal(player.position, 6);
  player.crystals = 0;
  assert.equal(checkSummon(state, 'player', creature.instanceId, cards).ok, false);
  assert.equal(checkSpell(state, 'player', spell.instanceId, cards).ok, false);
  assert.deepEqual([state.boardActionUsed, state.postMovementSpellUsed], [false, false]);
  assertEndsOnce(state, 'player');
});

test('A spell gains the crystals needed for an initially unaffordable summon', () => {
  const state = fixture();
  state.participants.player.crystals = 0;
  const creature = give(state, 'player', 'card_16');
  const spell = give(state, 'player', 'card_410');
  enterActions(state, 'player');
  assert.equal(checkSummon(state, 'player', creature.instanceId, cards).ok, false);
  assert.equal(summonCreature(state, 'player', creature.instanceId, cards).ok, false);
  assert.equal(state.boardActionUsed, false);
  cast(state, 'player', spell, 'player');
  assert.equal(state.participants.player.crystals, 50);
  summon(state, 'player', creature);
  assertEndsOnce(state, 'player');
});

test('A summon creates a previously unavailable spell target and preserves a granted extra cast', () => {
  const state = fixture();
  const creature = give(state, 'player', 'card_16');
  const spark = give(state, 'player', 'card_481');
  const dividend = give(state, 'player', 'card_410');
  const another = give(state, 'player', 'card_410');
  enterActions(state, 'player');
  assert.equal(checkSpell(state, 'player', spark.instanceId, cards).ok, false);
  assert.equal(commitSpell(state, 'player', spark.instanceId, 1, cards).ok, false);
  assert.equal(state.postMovementSpellUsed, false);
  summon(state, 'player', creature);
  cast(state, 'player', spark, 1);
  assert.equal(state.territories[1].creature.health, cards.card_16.health - 10);
  assert.equal(canEndTurn(state, 'player', cards), false);
  cast(state, 'player', dividend, 'player');
  assert.equal(checkSpell(state, 'player', another.instanceId, cards).ok, false);
  assertEndsOnce(state, 'player');
});

test('A normal entry Quick command can be used after casting and cannot reopen ordinary actions', () => {
  const state = fixture();
  const creature = give(state, 'player', 'card_62');
  const spell = give(state, 'player', 'card_410');
  enterActions(state, 'player');
  cast(state, 'player', spell, 'player');
  summon(state, 'player', creature);
  assert.equal(state.quickAction?.instanceId, creature.instanceId);
  assertPending(state, 'player');
  const quote = command(state, 'player', upgrade(1));
  assert.equal(executeTerritoryCommand(state, 'player', upgrade(1), cards, { expected: quote }).ok, false);
  assert.equal(state.quickAction, null);
  assert.equal(state.territories[1].level, 2);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.deepEqual([state.boardActionUsed, state.postMovementSpellUsed], [true, true]);
  assertEndsOnce(state, 'player');
});

for (const jumpFirst of [false, true]) {
  test(`Late Fire Jump ${jumpFirst ? 'before' : 'after'} summoning retains original entitlements and roll`, () => {
    const state = fixture();
    state.participants.player.position = 1;
    const earlier = give(state, 'player', 'card_18');
    const later = give(state, 'player', 'card_18');
    const fireJump = give(state, 'player', 'card_415');
    enterActions(state, 'player');
    assert.equal(state.participants.player.position, 2);
    const oldSummon = checkSummon(state, 'player', earlier.instanceId, cards);
    assert(oldSummon.ok, oldSummon.reason);
    if (!jumpFirst) summon(state, 'player', earlier);
    const originalRoll = state.lastRoll;
    assert.equal(cast(state, 'player', fireJump, 1).movement.kind, 'transport');
    assertPending(state, 'player');
    finishMovement(state);
    assert.equal(state.phase, PHASES.POST_MOVE);
    assert.equal(state.participants.player.position, 1);
    assert.equal(state.lastRoll, originalRoll);
    assert.equal(commitRoll(state, 'player', noRandom).ok, false);
    assert.equal(summonCreature(state, 'player', earlier.instanceId, cards, undefined, oldSummon).ok, false);
    if (jumpFirst) {
      assert.equal(state.boardActionUsed, false);
      summon(state, 'player', later);
      assert.equal(state.territories[1].creature.instance, later);
    } else {
      assert.equal(state.boardActionUsed, true);
      assert.equal(summonCreature(state, 'player', later.instanceId, cards).ok, false);
      assert.equal(state.territories[2].creature.instance, earlier);
    }
    assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 1);
    assertEndsOnce(state, 'player');
  });
}

test('Late travel revalidates command reach at the live friendly destination', () => {
  const state = fixture();
  state.participants.player.position = 1;
  deploy(state, 'player', 1);
  deploy(state, 'player', 2);
  enterActions(state, 'player');
  const stale = previewTerritoryCommand(state, 'player', upgrade(2), cards);
  assert(stale.ok, stale.reason);
  cast(state, 'player', give(state, 'player', 'card_415'), 1);
  finishMovement(state);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(executeTerritoryCommand(state, 'player', upgrade(2), cards, { expected: stale }).ok, false);
  assert.equal(state.territories[2].level, 1);
  command(state, 'player', upgrade(1));
  assert.equal(state.territories[1].level, 2);
  assertEndsOnce(state, 'player');
});

test('Late Waypoint Jump holds optional actions until the committed Exchange visit settles', () => {
  const state = fixture();
  state.participants.player.position = 10;
  const creature = give(state, 'player', 'card_18');
  enterActions(state, 'player');
  summon(state, 'player', creature);
  cast(state, 'player', give(state, 'player', 'card_463'), 12);
  const { exchangeVisit } = finishMovement(state);
  assert.equal(exchangeVisit.spaceId, 12);
  assertPending(state, 'player');
  assert(commitExchange(state, 'player', exchangeVisit, { kind: 'buy', element: 'Earth', quantity: 2 }).ok);
  assert.equal(commitExchange(state, 'player', exchangeVisit, null).ok, false);
  finishMovement(state);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.participants.player.shares.Earth, 2);
  assert.deepEqual([state.boardActionUsed, state.postMovementSpellUsed], [true, true]);
  assertEndsOnce(state, 'player');
});

test('Late Base Recall on the other participant leaves the active position and commands intact', () => {
  const state = fixture();
  Object.assign(state.participants.rival, { position: 13, crystals: 6000, checkpoints: { A: true, B: true } });
  deploy(state, 'player', 1);
  const discard = give(state, 'player', 'card_18');
  const recall = give(state, 'player', 'card_480');
  enterActions(state, 'player');
  const arrival = state.lastLanding;
  cast(state, 'player', recall, 'rival', [discard.instanceId]);
  assert.equal(state.lastLanding, arrival);
  assert.equal(state.matchResult, null);
  assert.deepEqual([state.participants.player.position, state.participants.rival.position, state.movement], [1, 0, null]);
  assert.equal(state.log.filter(({ kind }) => kind === 'land').length, 1);
  command(state, 'player', upgrade(1));
  assertEndsOnce(state, 'player');
});

test('A first-phase Fire Jump skips the normal die and preserves both post-movement entitlements', () => {
  const state = fixture();
  state.participants.player.position = 2;
  const creature = give(state, 'player', 'card_18');
  cast(state, 'player', give(state, 'player', 'card_415'), 1);
  assert.equal(commitRoll(state, 'player', noRandom).ok, false);
  finishMovement(state);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.participants.player.position, 1);
  cast(state, 'player', give(state, 'player', 'card_410'), 'player');
  summon(state, 'player', creature);
  assert.equal(state.hasRolled, false);
  assert.equal(state.log.filter(({ kind }) => kind === 'roll').length, 0);
  assertEndsOnce(state, 'player');
});

test('Windfall suspends combined actions for the other actor’s mandatory discard', () => {
  const state = fixture();
  const held = Array.from({ length: 6 }, () => give(state, 'rival', 'card_18'));
  const drawn = createMatchCard('card_16');
  state.participants.rival.drawPile = [drawn];
  const creature = give(state, 'player', 'card_18');
  enterActions(state, 'player');
  cast(state, 'player', give(state, 'player', 'card_379'), 'rival');
  assert.equal(state.phase, PHASES.DRAW);
  assert.equal(state.pendingDiscard.actor, 'rival');
  assertPending(state, 'player');
  assert.equal(discardCard(state, 'player', held[0].instanceId, drawn.instanceId).ok, false);
  assert(discardCard(state, 'rival', held[0].instanceId, drawn.instanceId).ok);
  assert.equal(discardCard(state, 'rival', held[0].instanceId, drawn.instanceId).ok, false);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.activeParticipant, 'player');
  assert.equal(state.log.filter(({ kind }) => kind === 'turn').length, 1);
  summon(state, 'player', creature);
  assertEndsOnce(state, 'player');
});

test('Fate Cut resolves one private choice and returns to the combined phase with its extra cast', () => {
  const state = fixture('rival');
  const first = createMatchCard('card_16');
  const second = createMatchCard('card_16');
  state.participants.player.drawPile = [first, second];
  const creature = give(state, 'rival', 'card_18');
  const fate = give(state, 'rival', 'card_424');
  const dividend = give(state, 'rival', 'card_410');
  enterActions(state, 'rival');
  assert(cast(state, 'rival', fate, 'player').awaitingPrivatePileChoice);
  assertPending(state, 'rival');
  assert.equal(getPrivatePileDecision(state, 'player'), null);
  assert.equal(getPrivatePileDecision(rivalPublicState(state), 'rival'), null);
  const decision = getPrivatePileDecision(state, 'rival');
  assert.deepEqual(decision.cards.map(({ instanceId }) => instanceId), [second.instanceId, first.instanceId]);
  assert.equal(commitPrivatePileChoice(state, 'rival', 'stale', first.instanceId, cards).ok, false);
  assert(commitPrivatePileChoice(state, 'rival', decision.id, first.instanceId, cards).ok);
  assert.equal(commitPrivatePileChoice(state, 'rival', decision.id, first.instanceId, cards).ok, false);
  assert.deepEqual(state.participants.player.drawPile, [second]);
  assert.deepEqual(state.participants.player.spent, [first]);
  assert.equal(state.phase, PHASES.POST_MOVE);
  summon(state, 'rival', creature);
  cast(state, 'rival', dividend, 'rival');
  assertEndsOnce(state, 'rival');
});

test('Spell obligations block passing and ending until the other participant liquidates', () => {
  const state = fixture('rival');
  state.participants.player.crystals = 0;
  const collateral = deploy(state, 'player', 13);
  const creature = give(state, 'rival', 'card_18');
  enterActions(state, 'rival');
  assert(cast(state, 'rival', give(state, 'rival', 'card_417'), 'player').blocked);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.equal(state.tollObligation.debtor, 'player');
  assertPending(state, 'rival');
  const release = previewLiquidation(state, 'player', 13);
  assert(release.ok, release.reason);
  assert(liquidateTerritory(state, 'player', release, drawOptions).ok);
  assert.equal(liquidateTerritory(state, 'player', release, drawOptions).ok, false);
  assert.deepEqual(state.participants.player.spent, [collateral]);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal(state.activeParticipant, 'rival');
  summon(state, 'rival', creature);
  assertEndsOnce(state, 'rival');
});

function sessionFixture(t, randomized = false) {
  const work = [];
  let state;
  const game = createSession({ cardsById: cards, setupRng: () => 0, render: current => { state = current; },
    schedule: run => work.push(run), rng: () => 0 });
  t.after(() => game.stop());
  if (randomized) {
    const { setup } = game.startSetup();
    assert(game.flipSetupCoin(setup.id).ok);
    assert(game.commitSetupToken(setup.id, 'rival', 'skip').ok);
    assert(game.commitSetupToken(setup.id, 'player', 'skip').ok);
    assert(game.finalizeSetup(setup.id).ok);
  } else game.startLegacy({ postMovementActions: true });
  state.participants.player.crystals = 1000;
  return { game, state, flush() {
    for (let remaining = 80; work.length; remaining--) {
      assert(remaining > 0, 'The session did not reach its next decision.');
      work.shift()();
    }
  } };
}

function enterSessionActions({ game, state, flush }) {
  assert(game.passSpell());
  assert(game.roll());
  flush();
  assert.equal(state.phase, PHASES.POST_MOVE);
}

test('Production setup defaults to combined actions and canceling a spell consumes neither entitlement', t => {
  const h = sessionFixture(t, true);
  const { game, state } = h;
  const creature = give(state, 'player', 'card_18');
  const spell = give(state, 'player', 'card_410');
  enterSessionActions(h);
  const canceled = game.previewSpell(spell.instanceId, 'player');
  assert(canceled.ok, canceled.reason);
  game.cancelSpell();
  assert.equal(game.confirmSpell(canceled), false);
  assert.deepEqual([state.boardActionUsed, state.postMovementSpellUsed], [false, false]);
  summon(state, 'player', creature);
  const quote = game.previewSpell(spell.instanceId, 'player');
  assert(game.confirmSpell(quote));
  assert.equal(game.confirmSpell(quote), false);
  assert(game.end());
  assert.equal(game.end(), false);
});

for (const spellFirst of [false, true]) {
  test(`Nudge combat ${spellFirst ? 'before' : 'after'} summoning holds through equipment, combat choice and Continue`, t => {
    const h = sessionFixture(t);
    const { game, state } = h;
    const creature = give(state, 'player', 'card_18');
    const moving = deploy(state, 'player', 8, 'card_175');
    const defeated = deploy(state, 'rival', 9, 'card_248', { attack: 0, health: 5, maxHealth: 5 });
    Object.assign(state.participants.rival.shares, { Fire: 10, Water: 10 });
    enterSessionActions(h);
    if (!spellFirst) summon(state, 'player', creature);
    const spell = give(state, 'player', 'card_462');
    const initial = game.previewSpell(spell.instanceId, 8);
    assert(initial.ok && initial.awaitingChoice, initial.reason);
    const quote = game.previewSpell(spell.instanceId, 8, undefined, { decisionId: initial.decision.id, optionId: '9' });
    assert(quote.ok && !quote.awaitingChoice, quote.reason);
    assert(game.confirmSpell(quote));
    assert.equal(game.confirmSpell(quote), false);
    const equipment = state.equipmentDecision;
    assert.equal(equipment.actor, 'player');
    assertPending(state, 'player');
    assert(game.chooseEquipment(equipment, null));
    assert.equal(game.chooseEquipment(equipment, null), false);
    h.flush();
    const choice = state.combatChoice;
    assert.equal(state.phase, PHASES.COMBAT_CHOICE);
    assert.deepEqual([choice.controller, choice.kind, choice.defeated.instanceId], ['player', 'share-loss', defeated.instanceId]);
    assertPending(state, 'player');
    assert.equal(game.chooseCombatOption('stale', 'Fire'), false);
    assert(game.chooseCombatOption(choice.id, 'Water'));
    assert.equal(game.chooseCombatOption(choice.id, 'Water'), false);
    assert.deepEqual([state.participants.rival.shares.Fire, state.participants.rival.shares.Water], [10, 7]);
    const result = state.combatResult;
    assert.equal(result.outcome, 'captured');
    assert.equal(state.territories[9].creature.instance, moving);
    assertPending(state, 'player');
    assert(game.continueCombat(result));
    assert.equal(game.continueCombat(result), false);
    assert.equal(state.phase, PHASES.POST_MOVE);
    assert.equal(state.boardActionUsed, !spellFirst);
    if (spellFirst) summon(state, 'player', creature);
    assert.equal(state.territories[1].creature.instance, creature);
    assert.equal(state.battleHistory.length, 1);
    assertEndsOnce(state, 'player');
  });
}

test('Late landing invasion uses the remaining ordinary allowance and permits the capture’s Quick command', t => {
  const h = sessionFixture(t);
  const { game, state } = h;
  state.participants.player.position = 1;
  const defender = deploy(state, 'rival', 1, 'card_94', { attack: 1, health: 1, maxHealth: 1 });
  const raider = give(state, 'player', 'card_62');
  const jump = give(state, 'player', 'card_415');
  enterSessionActions(h);
  const quote = game.previewSpell(jump.instanceId, 1);
  assert(quote.ok, quote.reason);
  assert(game.confirmSpell(quote));
  h.flush();
  assert.equal(state.phase, PHASES.LANDING_DECISION);
  assertPending(state, 'player');
  const invasion = game.previewInvasion(raider.instanceId);
  assert(invasion.ok, invasion.reason);
  assert(game.confirmInvasion(invasion));
  assert.equal(game.confirmInvasion(invasion), false);
  assert(game.chooseEquipment(state.equipmentDecision, null));
  h.flush();
  const result = state.combatResult;
  assert.equal(result.outcome, 'captured');
  assert.equal(result.record.fighters.defender.instanceId, defender.instanceId);
  assert(game.continueCombat(result));
  assert.equal(state.boardActionUsed, true);
  assert.equal(state.quickAction?.instanceId, raider.instanceId);
  assertPending(state, 'player');
  command(state, 'player', upgrade(1));
  assert.equal(state.territories[1].level, 2);
  assert.equal(state.quickAction, null);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assertEndsOnce(state, 'player');
});

test('The second-spell status boundary follows mandatory landing and does not repeat after late travel', () => {
  const state = fixture();
  enterActions(state, 'player');
  cast(state, 'player', give(state, 'player', 'card_384'), 'rival');
  const sprint = (state.participants.rival.statuses[0] ?? null);
  assert.deepEqual(sprint.expiry, { kind: 'phase', round: 3, phase: PHASES.SECOND_SPELL, participant: 'player' });
  assertEndsOnce(state, 'player');
  for (const actor of ['rival', 'player', 'rival']) {
    state.participants[actor].position = 0;
    enterActions(state, actor);
    assert.equal((state.participants.rival.statuses[0] ?? null), sprint);
    assertEndsOnce(state, actor);
  }
  assert.equal(state.round, 3);
  state.participants.player.position = 0;
  deploy(state, 'rival', 1);
  assert(passSpell(state, 'player').ok);
  roll(state, 'player');
  const decision = getLandingDecision(state, 'player');
  assert(decision.ok, decision.reason);
  assert.equal((state.participants.rival.statuses[0] ?? null), sprint);
  assertPending(state, 'player');
  assert(payLandingToll(state, 'player', decision.landing).ok);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.deepEqual(state.participants.rival.statuses, []);
  assert.equal(state.log.filter(({ text }) => text.includes('Sprint expired')).length, 1);

  // A due fixture installed after entry would disappear if a late arrival replayed the boundary.
  const due = makeStatus('drag', 'card_393', 'rival', 'player', { ...state, round: 1, phase: PHASES.SECOND_SPELL });
  assert(applyStatus(state, due));
  const payment = give(state, 'player', 'card_18');
  cast(state, 'player', give(state, 'player', 'card_480'), 'player', [payment.instanceId]);
  finishMovement(state);
  assert.equal(state.phase, PHASES.POST_MOVE);
  assert.equal((state.participants.rival.statuses[0] ?? null), due);
  assertEndsOnce(state, 'player');
});

test('A skipped combined phase still reaches the scheduled expiry on bankruptcy', () => {
  const state = fixture();
  const { player, rival } = state.participants;
  const sprint = makeStatus('sprint', 'card_384', 'rival', 'player',
    { ...state, round: state.round - 2, phase: PHASES.SECOND_SPELL });
  assert(applyStatus(state, sprint));
  player.crystals = 0;
  deploy(state, 'rival', 1);
  assert(passSpell(state, 'player').ok);
  roll(state, 'player');
  const decision = getLandingDecision(state, 'player');
  assert(decision.ok, decision.reason);
  assert.equal((rival.statuses[0] ?? null), sprint);
  assert(payLandingToll(state, 'player', decision.landing).turnEnded);
  assert.equal(state.activeParticipant, 'rival');
  assert.deepEqual(rival.statuses, []);
  assert.equal(state.log.filter(({ text }) => text.includes('Sprint expired')).length, 1);
});

test('A post-movement next-roll status waits for the next eligible roll', () => {
  const state = fixture();
  enterActions(state, 'player');
  cast(state, 'player', give(state, 'player', 'card_389'), 'player');
  const status = (state.participants.player.statuses[0] ?? null);
  assert.equal(status.expiry.kind, 'next-roll');
  assertEndsOnce(state, 'player');
  enterActions(state, 'rival');
  assertEndsOnce(state, 'rival');
  assert.equal((state.participants.player.statuses[0] ?? null), status);
  assert(passSpell(state, 'player').ok);
  assert.equal(commitRoll(state, 'player', noRandom).value, 1);
  assert.deepEqual(state.participants.player.statuses, []);
  finishMovement(state);
  assert.equal(state.phase, PHASES.POST_MOVE);
});

test('Late Remote Command opens an ordinary command and lasts through its caster’s next complete turn', () => {
  const state = fixture();
  const { player } = state.participants;
  deploy(state, 'player', 9);
  const remote = give(state, 'player', 'card_461');
  enterActions(state, 'player');
  assert.equal(previewTerritoryCommand(state, 'player', upgrade(9), cards).ok, false);
  cast(state, 'player', remote, 'player');
  const status = (player.statuses[0] ?? null);
  assert.deepEqual(status.expiry, { kind: 'next-complete-turn', round: 2, participant: 'player' });
  command(state, 'player', upgrade(9));
  assertEndsOnce(state, 'player');
  assert.equal((player.statuses[0] ?? null), status);
  enterActions(state, 'rival');
  assertEndsOnce(state, 'rival');
  enterActions(state, 'player');
  command(state, 'player', { ...upgrade(9), target: 3 });
  assert.equal((player.statuses[0] ?? null), status);
  assertEndsOnce(state, 'player');
  assert.deepEqual(player.statuses, []);
});

test('Late Base victory settles immediately from the transported arrival and blocks optional actions', () => {
  const state = fixture();
  const { player } = state.participants;
  player.position = 8;
  enterActions(state, 'player');
  Object.assign(player, { crystals: 4900, checkpoints: { A: true, B: true } });
  const payment = give(state, 'player', 'card_18');
  const recall = give(state, 'player', 'card_480');
  const result = cast(state, 'player', recall, 'player', [payment.instanceId]);
  assert.equal(result.matchResult, state.matchResult);
  assert.deepEqual([state.phase, state.matchResult.reason, state.matchResult.winner, player.position],
    [PHASES.FINISHED, 'base-victory', 'player', 0]);
  assertPending(state, 'player');
  assert.equal(state.log.filter(({ kind }) => kind === 'end').length, 0);
});

test('Round-limit settlement waits for combined actions and ends the match exactly once', () => {
  const state = fixture();
  state.round = CONFIG.roundLimit;
  state.participants.player.crystals = 1050;
  enterActions(state, 'player');
  assertEndsOnce(state, 'player');
  assert.equal(state.round, CONFIG.roundLimit);
  const creature = give(state, 'rival', 'card_18');
  const spell = give(state, 'rival', 'card_417');
  enterActions(state, 'rival');
  cast(state, 'rival', spell, 'player');
  assert.equal(canEndTurn(state, 'rival', cards), false);
  assert.equal(state.matchResult, null);
  summon(state, 'rival', creature);
  assertEndsOnce(state, 'rival');
  assert.deepEqual([state.phase, state.matchResult.reason, state.matchResult.winner, state.round],
    [PHASES.FINISHED, 'round-limit', 'rival', CONFIG.roundLimit]);
  assert.equal(state.log.filter(({ kind }) => kind === 'end').length, 2);
});
