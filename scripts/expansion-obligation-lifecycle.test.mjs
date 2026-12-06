import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CONFIG } from '../config.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { projectObligations } from '../obligations.js';
import { expandRecipe } from '../opening-deal.js';
import { createProfile, loadProfile, PROFILE_KEY, saveDeck, selectDeck } from '../profile.js';
import { legacyRewardProfile } from './legacy-reward-fixture.mjs';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { canFinishBoardActions, commitRoll, discardCard, enqueueObligations, executeTerritoryCommand, liquidateShares, liquidateTerritory,
  PHASES, previewDebtShareSale, previewLiquidation, previewTerritoryCommand, settleObligations } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const sideIds = ['player', 'rival'];
const opposite = side => side === 'player' ? 'rival' : 'player';
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const fixed = validateFixedDecks(JSON.parse(readFileSync(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url), 'utf8')));
const cards = { ...fixed.cardsById, card_212: { id: 'card_212', name: 'Storm Lord', kind: 'creature' },
  card_236: { id: 'card_236', name: 'Hexer', kind: 'creature' } };

function fixture(activeParticipant = 'player', phase = PHASES.LANDING) {
  const state = createInitialState();
  Object.assign(state, { activeParticipant, phase, turnOrder: [activeParticipant, opposite(activeParticipant)] });
  return state;
}

function place(state, owner, spaceId, level = 1, cardId = 'card_16') {
  const instance = copy(cardId);
  Object.assign(state.territories[spaceId], { level, owner, creature: { instance, attack: 20, health: 40, maxHealth: 40 } });
  return instance;
}

function obligation(debtor, amount, creditor = null, name = 'Fixture tax') {
  return { kind: 'fixture', debtor, amount, creditor, source: { name }, trigger: { kind: 'fixture-event' } };
}

function wallets(state) {
  return sideIds.map(side => state.participants[side].crystals);
}

test('Bank and participant obligations settle in order and can fund another debtor', () => {
  const state = fixture();
  const { player, rival } = state.participants;
  player.crystals = 12;
  rival.crystals = 5;
  const specs = [obligation('player', 2), obligation('player', 10, 'rival'), obligation('rival', 15, 'player')];
  const continuation = { kind: 'landing', phase: PHASES.LANDING };
  const entries = enqueueObligations(state, specs, continuation);
  specs[1].amount = 500;
  specs[1].source.name = 'Later name';
  specs[1].trigger.kind = 'later-event';
  continuation.phase = PHASES.SPELL;
  assert.equal(entries[1].amount, 10);
  assert.equal(entries[1].source.name, 'Fixture tax');
  assert.equal(entries[1].trigger.kind, 'fixture-event');
  assert.equal(entries[1].continuation.phase, PHASES.LANDING);
  assert.equal(new Set(entries.map(entry => entry.id)).size, 3);
  assert([entries[1], entries[1].source, entries[1].trigger, entries[1].continuation].every(Object.isFrozen));
  assert.equal(canFinishBoardActions(state, 'player'), false);

  const projected = forkPublic(rivalPublicState(state));
  const forecast = projectObligations(projected, projected.pendingObligations);
  assert.deepEqual(wallets(projected), [15, 0]);
  assert.deepEqual(wallets(state), [12, 5]);
  assert.deepEqual(forecast.outcomes.map(event => [event.paid, event.remaining]), [[2, 0], [10, 0], [15, 0]]);

  const live = settleObligations(state);
  assert.deepEqual(wallets(state), wallets(projected));
  assert.deepEqual(live.outcomes.map(event => [event.obligation.id, event.paid, event.remaining]),
    entries.map(entry => [entry.id, entry.amount, 0]));
  assert.deepEqual(state.pendingObligations, []);
  assert.equal(state.phase, PHASES.LANDING);
  assert.equal(canFinishBoardActions(state, 'player'), true);
  assert.deepEqual(settleObligations(state).outcomes, []);
  assert.deepEqual(wallets(state), [15, 0]);
});

test('New obligations wait behind an unresolved one while live assets reprice against its frozen amount', () => {
  const state = fixture();
  const { player, rival } = state.participants;
  player.crystals = 0;
  player.shares.Fire = 1;
  rival.crystals = 0;
  const releasedFirst = place(state, 'player', 5, 2);
  const releasedLast = place(state, 'player', 15);
  assert(applyStatus(state, makeStatus('half-toll', 'fixture', 5, 'player', state)));
  const [frozen] = enqueueObligations(state, [obligation('player', 400, 'rival')], { kind: 'landing', phase: PHASES.LANDING });
  assert.equal(settleObligations(state).blocked, true);
  const [waiting] = enqueueObligations(state, [obligation('rival', 25)], { kind: 'landing', phase: PHASES.LANDING });
  assert.equal(state.tollObligation, frozen);
  assert.deepEqual(state.pendingObligations, [waiting]);
  const saleBefore = previewDebtShareSale(state, 'player', 'Fire', 1);
  const releaseBefore = previewLiquidation(state, 'player', 15);
  const release = previewLiquidation(state, 'player', 5);
  assert.equal(release.proceeds, 300);
  assert.equal(liquidateTerritory(state, 'player', release).blocked, true);
  assert.deepEqual([rival.crystals, state.tollObligation.amount, state.tollObligation.remaining], [300, 400, 100]);
  assert.equal(state.territories[5].status, undefined);
  assert.equal(state.territories[5].level, 1);
  assert.equal(liquidateShares(state, 'player', saleBefore).ok, false);
  assert.equal(liquidateTerritory(state, 'player', releaseBefore).ok, false);

  const sale = previewDebtShareSale(state, 'player', 'Fire', 1);
  assert.deepEqual([saleBefore.price, sale.price], [16, 15]);
  assert.equal(liquidateShares(state, 'player', sale).blocked, true);
  const finalRelease = previewLiquidation(state, 'player', 15);
  assert.deepEqual([releaseBefore.proceeds, finalRelease.proceeds, finalRelease.payment, finalRelease.excess], [150, 100, 85, 15]);
  assert.equal(liquidateTerritory(state, 'player', finalRelease).blocked, false);
  assert.deepEqual(wallets(state), [15, 375]);
  assert.deepEqual(player.spent, [releasedFirst, releasedLast]);
  assert.deepEqual([state.destructionCount, state.creatureDeaths.length, state.destructionHistory.length], [0, 0, 0]);
  assert.equal(frozen.paid, 0);
  assert.equal(state.tollObligation, null);
});

test('A stale sale is rejected when its payment outcomes change without a new asset price or obligation', () => {
  const state = fixture();
  const { player } = state.participants;
  player.crystals = 0;
  player.shares.Fire = 1;
  place(state, 'player', 5, 2);
  enqueueObligations(state, [obligation('player', 400)], { kind: 'landing', phase: PHASES.LANDING });
  settleObligations(state);
  const sale = previewDebtShareSale(state, 'player', 'Fire', 1);
  const release = previewLiquidation(state, 'player', 5);
  player.crystals = 5;
  assert.equal(previewDebtShareSale(state, 'player', 'Fire', 1).price, sale.price);
  assert.equal(previewLiquidation(state, 'player', 5).proceeds, release.proceeds);
  assert.equal(state.tollObligation, sale.obligation);
  assert.equal(liquidateShares(state, 'player', sale).ok, false);
  assert.equal(liquidateTerritory(state, 'player', release).ok, false);
  assert.deepEqual([player.crystals, player.shares.Fire, state.territories[5].owner], [5, 1, 'player']);
});

test('Active bankruptcy finishes queued payments and mandatory hand overflow before ending the turn', () => {
  const state = fixture('player', PHASES.DRAW);
  const { player, rival } = state.participants;
  Object.assign(player, { crystals: 7, position: 5, direction: 'counterclockwise', checkpoints: { A: true, B: true } });
  assert(applyStatus(state, makeStatus('spell-guard', 'fixture', 'player', 'player', state)));
  rival.crystals = 0;
  rival.shares.Air = 3;
  rival.hand = expandRecipe({ card_16: 7 });
  const drawn = rival.hand.at(-1).instanceId;
  state.pendingDiscard = { actor: 'rival', drawId: drawn, remaining: [], resumePhase: PHASES.MOVE };
  enqueueObligations(state, [obligation('player', 25, 'rival'), obligation('rival', 40), obligation('player', 8, 'rival')],
    { kind: 'spell', phase: PHASES.DRAW });
  const first = settleObligations(state);
  assert.equal(first.blocked, true);
  assert.equal(first.turnEnded, false);
  assert.deepEqual(first.outcomes[0].bankruptcy, { paid: 7, forgiven: 18 });
  assert.deepEqual(wallets(state), [200, 0]);
  assert.deepEqual([player.position, player.direction, player.checkpoints, (player.statuses[0] ?? null)], [0, 'clockwise', { A: false, B: false }, null]);
  assert.equal(state.tollObligation.paid, 7);
  assert.equal(state.tollObligation.remaining, 33);
  assert.equal(discardCard(state, 'rival', drawn, drawn).ok, false);
  const liquidation = liquidateShares(state, 'rival', previewDebtShareSale(state, 'rival', 'Air', 3));
  assert.equal(liquidation.turnEnded, false);
  assert.deepEqual(wallets(state), [192, 20]);
  assert.deepEqual(liquidation.outcomes.map(event => [event.obligation.debtor, event.paid]), [['rival', 40], ['player', 8]]);
  assert.deepEqual([state.activeParticipant, state.phase, state.tollObligation], ['player', PHASES.DRAW, null]);
  assert.deepEqual(discardCard(state, 'rival', drawn, drawn), { ok: true, turnEnded: true });
  assert.equal(discardCard(state, 'rival', drawn, drawn).ok, false);
  assert.deepEqual([state.activeParticipant, state.phase, rival.hand.length], ['rival', PHASES.SPELL, 6]);
  assert.equal(state.log.filter(entry => entry.kind === 'end').length, 1);
  assert.equal(state.log.filter(entry => entry.kind === 'discard').length, 1);
});

for (const debtor of sideIds) {
  test(`${debtor}: an inactive last-asset bankruptcy preserves the active turn and shared rules`, () => {
    const actor = opposite(debtor);
    const state = fixture(actor, PHASES.MOVE);
    const payer = state.participants[debtor];
    payer.crystals = 0;
    payer.shares.Fire = 1;
    payer.position = 7;
    payer.hand = expandRecipe({ card_16: 3 });
    payer.drawPile = expandRecipe({ card_16: 2 });
    const { hand, drawPile } = payer;
    const creditor = state.participants[actor];
    creditor.crystals = 20;
    enqueueObligations(state, [obligation(debtor, 60, actor)], { kind: 'spell', phase: PHASES.MOVE });
    assert.equal(settleObligations(state).blocked, true);
    assert.equal(commitRoll(state, actor, () => 0).ok, false);
    assert.equal(previewDebtShareSale(state, actor, 'Fire', 1).ok, false);
    const sale = previewDebtShareSale(state, debtor, 'Fire', 1);
    assert.equal(sale.bankrupt, true);
    const settled = liquidateShares(state, debtor, sale);
    assert.deepEqual(settled.bankruptcy, { paid: 15, forgiven: 45 });
    assert.deepEqual([state.activeParticipant, state.phase, settled.turnEnded, creditor.crystals, payer.crystals, payer.position],
      [actor, PHASES.MOVE, false, 35, 200, 0]);
    assert.equal(payer.hand, hand);
    assert.equal(payer.drawPile, drawPile);
    assert.equal(commitRoll(state, actor, () => 0).ok, true);
  });

  test(`${debtor}: Storm Lord's mandatory target loss and Hexer's bounded theft preserve the voluntary activation fee`, () => {
    const actor = opposite(debtor);
    const state = fixture(actor);
    const source = place(state, actor, 2, 1, 'card_212');
    state.commandSpaces = [2];
    state.participants[actor].crystals = 59;
    const payer = state.participants[debtor];
    payer.crystals = 0;
    payer.shares.Fire = 5;
    const command = { kind: 'activate', spaceId: 2, target: debtor };
    assert.equal(previewTerritoryCommand(state, actor, command, cards).ok, false);
    state.participants[actor].crystals += 1;
    const taxed = executeTerritoryCommand(state, actor, command, cards);
    assert.equal(taxed.blocked, true);
    assert.deepEqual(taxed.outcomes[0].obligation.source, { name: 'Storm Lord', cardId: 'card_212', controller: actor, instanceId: source.instanceId, spaceId: 2 });
    assert.deepEqual(taxed.outcomes[0].obligation.trigger, { kind: 'activated-ability', spaceId: 2, targetId: debtor });
    assert.equal(taxed.outcomes[0].remaining, 25);
    assert.equal(liquidateShares(state, debtor, previewDebtShareSale(state, debtor, 'Fire', 2)).blocked, false);

    place(state, actor, 2, 1, 'card_236');
    state.boardActionUsed = false;
    state.participants[actor].crystals = 30;
    payer.hand = expandRecipe({ card_261: 2 });
    assert.equal(payer.crystals, 5);
    const stolen = executeTerritoryCommand(state, actor, command, cards);
    assert.equal(stolen.ok, true);
    assert.equal(stolen.effectResult.theft.amount, 5);
    assert.equal(payer.crystals, 0);
    assert.equal(payer.shares.Fire, 3);
    assert.equal(state.tollObligation, null);
  });
}

test('Round-cap settlement counts the completed transfer before deciding the game', () => {
  const state = fixture('player');
  Object.assign(state, { round: CONFIG.roundLimit, turnOrder: ['rival', 'player'], turnIndex: 1 });
  state.participants.player.crystals = 100;
  state.participants.player.shares.Fire = 1;
  state.participants.rival.crystals = 90;
  enqueueObligations(state, [obligation('player', 110, 'rival')], { kind: 'end-turn', phase: PHASES.END });
  assert.equal(settleObligations(state).blocked, true);
  assert.equal(state.matchResult, null);
  const payment = liquidateShares(state, 'player', previewDebtShareSale(state, 'player', 'Fire', 1));
  assert.equal(payment.turnEnded, true);
  assert.deepEqual([state.matchResult.winner, state.matchResult.reason, ...wallets(state)], ['rival', 'round-limit', 5, 200]);
});

test('A Base victory check waits for the frozen obligation and the required discard', () => {
  const state = fixture('player', PHASES.DRAW);
  const { player } = state.participants;
  player.crystals = CONFIG.victoryTarget + 30;
  player.hand = expandRecipe({ card_16: 7 });
  const drawId = player.hand.at(-1).instanceId;
  state.pendingDiscard = { actor: 'player', drawId, remaining: [], resumePhase: PHASES.MOVE };
  enqueueObligations(state, [obligation('player', 20)], { kind: 'base-victory', phase: PHASES.DRAW });
  assert.equal(settleObligations(state).blocked, false);
  assert.equal(state.matchResult, null);
  assert.equal(player.crystals, CONFIG.victoryTarget + 10);
  const discarded = discardCard(state, 'player', drawId, drawId);
  assert.equal(discarded.matchResult, state.matchResult);
  assert.deepEqual([state.matchResult.winner, state.matchResult.reason], ['player', 'base-victory']);
  assert.equal(discardCard(state, 'player', drawId, drawId).ok, false);
});

test('Obligation settlement leaves saved collection, deck selection and recorded rewards isolated', () => {
  const initial = createProfile(fixed.decksById, 100);
  const rewarded = legacyRewardProfile(initial, 'older-match', 'card_16');
  const starter = rewarded.decks[rewarded.selectedDeckId];
  const custom = { ...starter, id: 'a-saved-deck', name: 'Saved Deck' };
  const selected = selectDeck(saveDeck(rewarded, custom), custom.id, fixed.cardsById);
  assert.equal(selected.selectedDeckId, custom.id);
  const stored = JSON.stringify(selected);
  const storage = { getItem: key => key === PROFILE_KEY ? stored : null, setItem: () => assert.fail('Match wrote the stored profile') };
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    const state = fixture();
    state.participants.player.crystals = 0;
    state.participants.player.shares.Fire = 1;
    enqueueObligations(state, [obligation('player', 90)], { kind: 'landing', phase: PHASES.LANDING });
    assert.equal(settleObligations(state).blocked, true);
    assert.equal(liquidateShares(state, 'player', previewDebtShareSale(state, 'player', 'Fire', 1)).turnEnded, true);
    assert.deepEqual(loadProfile().profile, selected);
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  }
});
