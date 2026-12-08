import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASE_40_RULES_VERSION } from '../config.js';
import { defenderTerrainHealth } from '../combat-preparation.js';
import { creatureWithPrintedStats } from '../creature-transformations.js';
import { deriveEconomy, landingToll } from '../economy.js';
import { calculateMatchReward, isMatchReward, MATCH_REWARD_RULES_VERSION } from '../match-rewards.js';
import { enqueueObligations } from '../obligations.js';
import { executeTerritoryCommand, liquidateShares, liquidateTerritory, PHASES, previewDebtShareSale, previewLiquidation,
  previewTerritoryCommand, processArrival, settleObligations, stepMovement } from '../rules.js';
import { deriveShareMarket, qualifyingShareDividend } from '../shares.js';
import { createInitialState } from '../state.js';

const version = PHASE_40_RULES_VERSION;
const newMatch = () => createInitialState({ rulesVersion: version, postMovementActions: true });
const creature = { id: 'card_16', name: 'Mercenary', kind: 'creature', element: 'Neutral', attack: 40, health: 40, maxHealth: 40 };
const cards = { [creature.id]: creature };

function setLand(state, id, owner, { level = 1, element = 'Fire', cardId = creature.id, status } = {}) {
  const occupant = owner ? creatureWithPrintedStats({ cardId, instanceId: `occupant-${id}` }, { ...creature, id: cardId }) : null;
  Object.assign(state.territories[id], { level, element, owner, creature: occupant, status });
}

test('Phase 40 reprices a market from occupied land, including chain formation and break', () => {
  const state = newMatch();
  const fire = () => deriveShareMarket(state).Fire.structuralPrice;
  assert.equal(fire(), 10);
  setLand(state, 1, 'player');
  setLand(state, 5, 'rival');
  assert.equal(fire(), 12);
  state.territories[5].owner = 'player';
  assert.equal(fire(), 13);
  setLand(state, 1, null);
  assert.equal(fire(), 11);
  setLand(state, 5, null);
  assert.equal(fire(), 10);
});

test('Phase 40 chain-five toll and terrain Health use the destination-level table', () => {
  const state = newMatch();
  [1, 5, 10, 15, 20].forEach((id, index) => setLand(state, id, 'rival', { level: index + 1 }));
  const quote = deriveEconomy(state);
  assert.deepEqual([1, 5, 10, 15, 20].map(id => quote.territories[id].toll), [44, 115, 264, 660, 1500]);
  assert.equal(quote.territories[20].value, 1870);
  setLand(state, 20, 'rival', { level: 5, status: { id: 'heavy-toll' } });
  assert.equal(landingToll(state, 'player', 20), 2250);
  setLand(state, 20, 'rival', { level: 5, cardId: 'card_65' });
  assert.equal(landingToll(state, 'player', 20), 3000);
  const fire = { element: 'Fire' };
  assert.deepEqual([1, 2, 3, 4, 5].map(level =>
    defenderTerrainHealth(fire, 'Fire', level, null, { rulesVersion: version })), [10, 15, 20, 25, 30]);
  assert.equal(defenderTerrainHealth(fire, 'Fire', 5, null), 50);
});

test('Phase 40 upgrade quote and commitment charge each destination level once', () => {
  const state = newMatch();
  setLand(state, 1, 'player');
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [1] });
  state.participants.player.crystals = 1600;
  const command = { kind: 'improve', spaceId: 1, target: 5 };
  const quote = previewTerritoryCommand(state, 'player', command, cards);
  assert.equal(quote.cost, 1400, quote.reason);
  assert.equal(quote.after.territories[1].value, 850);
  assert.equal(state.participants.player.crystals, 1600);
  assert(executeTerritoryCommand(state, 'player', command, cards, { expected: quote }).ok);
  assert.equal(state.participants.player.crystals, 200);
  assert.equal(state.territories[1].level, 5);
  assert.equal(executeTerritoryCommand(state, 'player', command, cards, { expected: quote }).ok, false);
});

test('All Phase 40 holders earn 15 percent per element on their own qualified lap', () => {
  const state = newMatch();
  const { player, rival } = state.participants;
  Object.assign(player.shares, { Fire: 3, Air: 1, Earth: 1 });
  Object.assign(rival.shares, { Fire: 4, Air: 1 });
  state.marketAdjustments = { Fire: 10, Water: 0, Earth: -9, Air: 0 };
  assert.equal(qualifyingShareDividend(state, 'player'), 10);
  assert.equal(qualifyingShareDividend(state, 'rival'), 13);
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.MOVE });
  player.checkpoints = { A: true, B: true };
  processArrival(state, 'player', 0);
  assert.deepEqual([player.crystals, player.lapsCompleted, rival.crystals, rival.lapsCompleted], [410, 1, 200, 0]);
  processArrival(state, 'player', 0);
  assert.equal(player.crystals, 410);
});

test('A forced release breaks the chain and reprices the next share sale without changing the committed debt', () => {
  const state = newMatch();
  const { player, rival } = state.participants;
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.POST_MOVE, hasRolled: true });
  setLand(state, 1, 'player');
  setLand(state, 5, 'player');
  player.crystals = 0;
  player.shares.Fire = 20;
  enqueueObligations(state, [{ kind: 'spell', debtor: 'player', creditor: 'rival', amount: 250,
    source: { name: 'Fixture' }, trigger: { kind: 'spell' } }], { kind: 'spell', phase: PHASES.POST_MOVE });
  assert(settleObligations(state).blocked);
  const oldSale = previewDebtShareSale(state, 'player', 'Fire', 10);
  assert.equal(oldSale.price, 13);
  const release = previewLiquidation(state, 'player', 1);
  assert.equal(release.proceeds, 150);
  assert.deepEqual(release.priceChanges, [{ element: 'Fire', before: 13, after: 11 }]);
  assert(liquidateTerritory(state, 'player', release).blocked);
  assert.equal(state.tollObligation.amount, 250);
  assert.equal(state.tollObligation.remaining, 100);
  assert.equal(liquidateShares(state, 'player', oldSale).ok, false);
  const current = previewDebtShareSale(state, 'player', 'Fire', 10);
  assert.equal(current.proceeds, 110);
  assert(liquidateShares(state, 'player', current).ok);
  assert.deepEqual([player.crystals, player.shares.Fire, rival.crystals], [10, 10, 450]);
});

test('Phase 40 Base passage and settled obligation use the 3000 threshold and preserve reward validation', () => {
  const state = newMatch();
  const { player, rival } = state.participants;
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.MOVE, hasRolled: true });
  const passBase = () => {
    player.position = 23;
    state.movement = { kind: 'route', participant: 'player', index: 0, path: [0, 1], direction: 'clockwise', value: 2 };
    assert(stepMovement(state).ok);
  };
  player.crystals = 2999;
  passBase();
  assert.equal(state.matchResult, null);
  player.crystals = 3000;
  passBase();
  assert.equal(state.matchResult?.reason, 'base-victory');
  assert.equal(player.position, 0);
  const reward = calculateMatchReward(state.matchResult, 'player', MATCH_REWARD_RULES_VERSION);
  assert.equal(reward.cr, 30);
  assert.equal(reward.packCount, 1);
  assert(isMatchReward(reward));
  const { rulesVersion, ...legacyResult } = state.matchResult;
  assert.equal(calculateMatchReward(legacyResult, 'player', MATCH_REWARD_RULES_VERSION), null);

  const owed = newMatch();
  Object.assign(owed, { activeParticipant: 'player', phase: PHASES.MOVE });
  owed.participants.player.crystals = 2999;
  enqueueObligations(owed, [{ kind: 'spell', debtor: 'rival', creditor: 'player', amount: 1,
    source: { name: 'Fixture' }, trigger: { kind: 'spell' } }], { kind: 'base-victory', phase: PHASES.MOVE });
  assert.equal(settleObligations(owed).matchResult?.winner, 'player');
  assert.equal(rival.crystals, 200);
});
