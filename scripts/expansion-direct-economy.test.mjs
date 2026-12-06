import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ECONOMY_SPELLS, applyEconomySpell, economySpellTargets, grantCrystals, previewEconomySpell } from '../direct-economy-effects.js';
import { destroyBoardCreature } from '../destruction.js';
import { deriveEconomy } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { checkSpell, chooseTurnOrder, commitSpell, liquidateShares, PHASES, previewDebtShareSale, previewSpell } from '../rules.js';
import { deriveShareMarket, qualifyingShareDividend, quoteShareTrade } from '../shares.js';
import { createInitialState } from '../state.js';

function fixture(order = ['player', 'rival']) {
  const state = createInitialState();
  state.turnOrder = order;
  return state;
}

function occupy(state, spaceId, owner, element) {
  const tile = state.territories[spaceId];
  const [instance] = expandRecipe({ card_16: 1 });
  Object.assign(tile, { owner, element: element ?? tile.element, creature: { instance, attack: 40, health: 30, maxHealth: 40 } });
  return tile;
}

const registry = number => ECONOMY_SPELLS[`card_${number}`];
const targets = (state, actor, number) => economySpellTargets(state, actor, registry(number));
const target = (state, actor, number, targetId) => targets(state, actor, number)
  .find(option => targetId === undefined || option.id === targetId);
const preview = (state, actor, number, targetId, options) => previewEconomySpell(state, actor, registry(number),
  target(state, actor, number, targetId), options);
const apply = (state, actor, number, targetId, ops) => applyEconomySpell(state, actor, registry(number),
  target(state, actor, number, targetId), ops);

const cards = Object.fromEntries(['../Power_Crystals_Fixed_Decks.json', '../assets/power-crystals-expansion-c.json']
  .flatMap(path => JSON.parse(readFileSync(new URL(path, import.meta.url))).cards.map(card => [card.id, card])));

function startingSpell(number, actor = 'player') {
  const state = createInitialState();
  chooseTurnOrder(state, () => actor === 'player' ? 0 : 0.9);
  const [spell] = expandRecipe({ [`card_${number}`]: 1 });
  const caster = state.participants[actor];
  caster.hand.push(spell);
  return { state, spell, caster };
}

test('Market Boom and Market Slump use current prices and preserve their offsets across land changes', () => {
  const state = fixture();
  state.participants.player.shares.Fire = 2;
  state.participants.rival.shares.Fire = 1;
  const beforeSpell = JSON.stringify(state);
  assert.deepEqual(preview(state, 'player', 330).marketChanges.map(change => change.priceAfter), [18, 18, 18, 18]);
  assert.equal(JSON.stringify(state), beforeSpell);
  assert.equal(apply(state, 'player', 330).ok, true);
  assert.deepEqual(state.marketAdjustments, { Fire: 3, Water: 3, Earth: 3, Air: 3 });
  assert.equal(deriveEconomy(state).participants.player.totalPower, 236);
  assert.equal(qualifyingShareDividend(state, 'player'), 3);
  assert.equal(apply(state, 'rival', 426).ok, true);
  assert.deepEqual(state.marketAdjustments, { Fire: -3, Water: -3, Earth: -3, Air: -3 });
  assert.equal(deriveEconomy(state).participants.rival.totalPower, 212);
  state.territories[1].level = 3;
  assert.deepEqual(deriveShareMarket(state).Fire, { structuralPrice: 18, marketAdjustment: -3, price: 15 });
  state.territories[1].element = 'Water';
  assert.deepEqual(deriveShareMarket(state).Fire, { structuralPrice: 14, marketAdjustment: -3, price: 11 });
  assert.deepEqual(deriveShareMarket(state).Water, { structuralPrice: 19, marketAdjustment: -3, price: 16 });
  const sale = quoteShareTrade(state.participants.player, deriveShareMarket(state), { kind: 'sell', element: 'Fire', quantity: 1 });
  assert.equal(sale.amount, 11);
  assert.equal(Object.isFrozen(state.marketAdjustments), true);
});

test('repeated price cuts round down and clamp to 1 C without freezing future structural gains', () => {
  const state = fixture();
  delete state.marketAdjustments;
  assert.equal(deriveShareMarket(state).Earth.price, 15);
  for (const price of [10, 7, 4, 2, 1, 1]) {
    assert.equal(apply(state, 'rival', 426).ok, true);
    assert.equal(deriveShareMarket(state).Earth.price, price);
  }
  assert.equal(state.marketAdjustments.Earth, -14);
  state.territories[3].level = 5;
  assert.equal(deriveShareMarket(state).Earth.price, 16);
});

test('Land Harvest snapshots all owned territories and no land is a legal zero-gain target', () => {
  const state = fixture(['rival', 'player']);
  assert.deepEqual(preview(state, 'player', 369).gains,
    [{ playerId: 'rival', amount: 0 }, { playerId: 'player', amount: 0 }]);
  occupy(state, 1, 'rival', 'Multi');
  occupy(state, 2, 'rival', 'Neutral');
  occupy(state, 3, 'player');
  state.territories[4].owner = 'player'; // Unoccupied land never counts as owned.
  const quote = preview(state, 'player', 369);
  assert.deepEqual(quote.gains, [{ playerId: 'rival', amount: 100 }, { playerId: 'player', amount: 50 }]);
  assert.equal(apply(state, 'player', 369).ok, true);
  assert.deepEqual([state.participants.player.crystals, state.participants.rival.crystals], [250, 300]);
});

test('Sell Shares offers occupied element holdings of both sides and pays the holder at the current price', () => {
  const state = fixture();
  const player = state.participants.player, rival = state.participants.rival;
  assert.deepEqual(targets(state, 'player', 376), []);
  player.shares.Fire = 1;
  rival.shares.Fire = 3;
  rival.shares.Water = 4;
  assert.deepEqual(targets(state, 'player', 376).map(({ id }) => id), ['player/Fire', 'rival/Fire', 'rival/Water']);
  assert.equal(apply(state, 'player', 330).ok, true);
  assert.deepEqual(preview(state, 'player', 376, 'rival/Fire').sale,
    { playerId: 'rival', element: 'Fire', count: 3, price: 18, amount: 54 });
  assert.equal(apply(state, 'player', 376, 'rival/Fire').ok, true);
  assert.deepEqual([player.crystals, player.shares.Fire, rival.crystals, rival.shares.Fire, rival.shares.Water], [200, 1, 254, 0, 4]);
  assert.equal(apply(state, 'player', 376, 'rival/Fire').ok, false);
  assert.equal(deriveShareMarket(state).Fire.price, 18);
});

test('Ash Tribute reads the shared count and resetting it preserves both destruction records', () => {
  const state = fixture();
  occupy(state, 1, 'rival');
  occupy(state, 2, 'player');
  destroyBoardCreature(state, 1, { actor: 'player', cardId: 'card_333' });
  destroyBoardCreature(state, 2, { actor: 'player', cardId: 'card_333' });
  const history = state.destructionHistory.slice();
  const legacy = state.creatureDeaths.slice();
  const quote = preview(state, 'rival', 398);
  assert.equal(quote.destructionCount, 2);
  assert.deepEqual(quote.gains, [{ playerId: 'rival', amount: 40 }]);
  assert.equal(apply(state, 'rival', 398).ok, true);
  assert.deepEqual([state.participants.rival.crystals, state.destructionCount], [240, 0]);
  assert.deepEqual(state.destructionHistory, history);
  assert.deepEqual(state.creatureDeaths, legacy);
  assert.equal(preview(state, 'rival', 398).gains[0].amount, 0);
  occupy(state, 1, 'rival');
  destroyBoardCreature(state, 1, { actor: 'player', cardId: 'card_333' });
  assert.deepEqual([state.destructionHistory.length, state.destructionCount], [3, 1]);
});

test('the Share Tax, Market Tax and Crystal Curse requests are compulsory bank losses, never theft', () => {
  const state = fixture(['rival', 'player']);
  state.participants.player.crystals = 5;
  state.participants.rival.crystals = 2;
  state.participants.player.shares.Fire = 2;
  state.participants.rival.shares.Water = 3;
  state.participants.rival.shares.Air = 1;
  assert.equal(apply(state, 'player', 330).ok, true);
  assert.deepEqual(targets(state, 'rival', 345).map(({ id }) => id), ['player']);
  assert.deepEqual(preview(state, 'player', 345).losses, [{ debtor: 'rival', creditor: null, amount: 40 }]);
  assert.deepEqual(preview(state, 'rival', 417).losses, [{ debtor: 'player', creditor: null, amount: 100 }]);
  assert.equal(apply(state, 'rival', 417, 'player').ok, false);
  let pending;
  const result = apply(state, 'player', 354, 'area', { mandatoryLosses(losses) { pending = losses; return { blocked: true }; } });
  assert.equal(result.blocked, true);
  assert.deepEqual(pending, [{ debtor: 'rival', creditor: null, amount: 20 }, { debtor: 'player', creditor: null, amount: 10 }]);
  assert.deepEqual([state.participants.player.crystals, state.participants.rival.crystals], [5, 2]);
});

test('Curse Tax counts only occupied player status slots and measures the caster after the card price', () => {
  const state = fixture(['rival', 'player']);
  const { player, rival } = state.participants;
  player.crystals = 101;
  rival.crystals = 97;
  assert.deepEqual(preview(state, 'player', 443, 'area', { cost: 20 }).losses, []);
  player.statuses = [{ id: 'sprint' }];
  rival.statuses = [{ id: 'drag' }];
  const quote = preview(state, 'player', 443, 'area', { cost: 20 });
  assert.deepEqual(quote.losses, [{ debtor: 'rival', amount: 29, creditor: null }, { debtor: 'player', amount: 24, creditor: null }]);
  player.crystals -= 20;
  const result = apply(state, 'player', 443, 'area', { mandatoryLosses(losses) {
    assert.deepEqual(losses, quote.losses);
    for (const { debtor, amount } of losses) state.participants[debtor].crystals -= amount;
    return {};
  } });
  assert.equal(result.commitKey, quote.commitKey);
  assert.deepEqual([player.crystals, rival.crystals, player.statuses[0].id, rival.statuses[0].id], [57, 68, 'sprint', 'drag']);
  assert.equal(grantCrystals(state, 'rival', 100), 100);
  assert.equal(rival.crystals, 168);
});

test('Share Tax freezes the inactive debtor obligation, sells at the current price and resumes the caster’s move', () => {
  const { state, spell, caster } = startingSpell(345);
  const rival = state.participants.rival;
  rival.crystals = 5;
  rival.shares.Fire = 5;
  rival.shares.Earth = 3;
  rival.position = 7;
  rival.checkpoints.A = true;
  const quote = previewSpell(state, 'player', spell.instanceId, 'rival', cards);
  assert.match(quote.summary, /owes 80 C to the bank/);
  rival.shares.Earth++;
  const beforeStale = JSON.stringify(state);
  assert.equal(commitSpell(state, 'player', spell.instanceId, 'rival', cards, quote).ok, false);
  assert.equal(JSON.stringify(state), beforeStale);
  rival.shares.Earth--;
  const result = commitSpell(state, 'player', spell.instanceId, 'rival', cards, quote);
  assert.equal(result.ok, true);
  assert.equal(result.blocked, true);
  assert.equal(state.phase, PHASES.PENDING_DEBT);
  assert.deepEqual([state.tollObligation.debtor, state.tollObligation.creditor, state.tollObligation.remaining], ['rival', null, 75]);
  assert.deepEqual(caster.spent, [spell]);
  assert.equal(caster.crystals, 110);
  const sale = previewDebtShareSale(state, 'rival', 'Fire', 5);
  assert.deepEqual([sale.price, sale.amount, sale.remaining], [15, 75, 0]);
  assert.equal(liquidateShares(state, 'rival', sale).ok, true);
  assert.deepEqual([state.phase, state.activeParticipant, state.tollObligation, state.spellDebtQueue], [PHASES.MOVE, 'player', null, null]);
  assert.deepEqual([rival.crystals, rival.shares.Fire, rival.shares.Earth, rival.position, rival.checkpoints.A], [0, 0, 3, 7, true]);
  assert.equal(caster.crystals, 110);
  assert.equal(state.log.some(entry => entry.kind === 'income'), false);
});

test('Market Tax finishes both frozen obligations before ending an active participant’s bankrupt turn', () => {
  const { state, spell, caster } = startingSpell(354);
  const rival = state.participants.rival;
  caster.crystals = 100;
  caster.shares.Fire = 10;
  caster.position = 5;
  caster.checkpoints = { A: true, B: true };
  caster.lapsCompleted = 2;
  rival.crystals = 1;
  rival.shares.Air = 1;
  rival.position = 11;
  rival.checkpoints = { A: true, B: true };
  rival.lapsCompleted = 3;
  state.marketAdjustments = Object.freeze({ Fire: -14, Air: -14 });
  const quote = previewSpell(state, 'player', spell.instanceId, 'area', cards);
  assert.match(quote.summary, /Player owes 50 C to the bank\. Rival owes 5 C to the bank/);
  const result = commitSpell(state, 'player', spell.instanceId, 'area', cards, quote);
  assert.equal(result.ok, true);
  assert.deepEqual([state.activeParticipant, state.phase, state.tollObligation.debtor, state.tollObligation.remaining],
    ['player', PHASES.PENDING_DEBT, 'player', 40]);
  assert.deepEqual([caster.crystals, rival.crystals], [0, 1]);
  const playerSale = previewDebtShareSale(state, 'player', 'Fire', 10);
  assert.equal(playerSale.price, 1);
  assert.equal(liquidateShares(state, 'player', playerSale).blocked, true);
  assert.deepEqual([state.activeParticipant, state.phase, state.tollObligation.debtor, state.tollObligation.remaining],
    ['player', PHASES.PENDING_DEBT, 'rival', 4]);
  assert.equal(state.spellDebtQueue.activeBankrupt, true);
  assert.deepEqual([caster.crystals, caster.position, caster.lapsCompleted], [200, 0, 2]);
  const rivalSale = previewDebtShareSale(state, 'rival', 'Air', 1);
  assert.equal(liquidateShares(state, 'rival', rivalSale).turnEnded, true);
  assert.deepEqual([state.activeParticipant, state.phase, state.tollObligation, state.spellDebtQueue], ['rival', PHASES.SPELL, null, null]);
  assert.deepEqual([rival.crystals, rival.position, rival.lapsCompleted], [200, 0, 3]);
  assert.deepEqual(caster.checkpoints, { A: false, B: false });
  assert.deepEqual(rival.checkpoints, { A: false, B: false });
  assert.equal(state.log.some(entry => entry.kind === 'income'), false);
  assert.deepEqual(caster.spent, [spell]);
});

test('Sell Shares uses the selected copy as its additional spell cost before settling current holdings', () => {
  const { state, spell, caster } = startingSpell(376, 'rival');
  const [retained, discarded] = expandRecipe({ card_18: 2 });
  caster.hand.push(retained, discarded);
  state.participants.player.shares.Water = 3;
  const targetId = 'player/Water';
  const noPayment = checkSpell(state, 'rival', spell.instanceId, cards);
  assert.equal(noPayment.awaitingDiscards, true);
  assert.equal(commitSpell(state, 'rival', spell.instanceId, targetId, cards).ok, false);
  const quote = previewSpell(state, 'rival', spell.instanceId, targetId, cards, [discarded.instanceId]);
  assert.equal(quote.ok, true);
  assert.equal(commitSpell(state, 'rival', spell.instanceId, targetId, cards, quote).ok, true);
  assert.deepEqual([caster.crystals, caster.hand, caster.spent], [130, [retained], [spell, discarded]]);
  assert.deepEqual([state.participants.player.crystals, state.participants.player.shares.Water], [245, 0]);
});
