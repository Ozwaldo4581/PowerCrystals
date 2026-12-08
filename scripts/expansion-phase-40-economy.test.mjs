import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG, INITIAL_PLAYTEST_RULES_VERSION, PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION, VICTORY_TARGETS, victoryTarget } from '../config.js';
import { defenderTerrainHealth } from '../combat-preparation.js';
import { creatureWithPrintedStats } from '../creature-transformations.js';
import { initializeDiceBags } from '../dice-bag.js';
import { deriveEconomy, landingToll } from '../economy.js';
import { calculateMatchReward, isMatchReward, MATCH_REWARD_RULES_VERSION } from '../match-rewards.js';
import { enqueueObligations } from '../obligations.js';
import { commitExchange, commitRoll, commitSpell, endTurn, executeTerritoryCommand, liquidateShares, liquidateTerritory, PHASES, previewDebtShareSale,
  previewExchange, previewLiquidation, previewSpell, previewTerritoryCommand, processArrival, settleObligations, stepMovement } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { catalog } from '../multiplayer/catalog.js';
import { deriveShareMarket, qualifyingShareDividend } from '../shares.js';
import { createInitialState } from '../state.js';

const version = PHASE_40_RULES_VERSION;
const newMatch = (rulesVersion = version) => createInitialState({ rulesVersion, postMovementActions: true });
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

const playtestMatch = () => newMatch(PLAYTEST_RULES_VERSION);

test('Selected targets govern Base victory using wallet, land and shares', () => {
  for (const target of VICTORY_TARGETS) {
    const state = createInitialState({ rulesVersion: PLAYTEST_RULES_VERSION, victoryTarget: target });
    const { player } = state.participants;
    setLand(state, 1, 'player');
    player.shares.Fire = 10;
    const passBase = total => {
      Object.assign(state, { activeParticipant: 'player', phase: PHASES.MOVE, hasRolled: true });
      Object.assign(player, { position: 23, crystals: total - 210 });
      state.movement = { kind: 'route', participant: 'player', index: 0, path: [0, 1], direction: 'clockwise', value: 2 };
      assert.ok(stepMovement(state).ok);
    };
    assert.equal(victoryTarget(state), target);
    passBase(target - 1);
    assert.equal(state.matchResult, null);
    passBase(target);
    const result = state.matchResult;
    assert.equal(result.victoryTarget, target);
    assert.equal(result.reason, 'base-victory');
    assert.equal(result.winner, 'player');
    assert.equal(player.position, 0);
    const { wallet, ownedValue, shareValue, totalPower } = result.participants.player;
    assert.deepEqual([wallet, ownedValue, shareValue, totalPower], [target - 210, 100, 110, target]);
    const reward = calculateMatchReward(result, 'player', MATCH_REWARD_RULES_VERSION);
    assert.deepEqual([reward.cr, reward.packCount], [target / 100, 1]);
    const lowerPower = { ...result.participants.player, wallet: wallet - 1, totalPower: target - 1 };
    assert.equal(calculateMatchReward({ ...result, participants: { ...result.participants, player: lowerPower } },
      'player', MATCH_REWARD_RULES_VERSION), null);
  }
});

test('The selected Base target has no bearing on round-100 wins or draws', () => {
  for (const [rivalPower, winner] of [[100, 'player'], [200, null], [300, 'rival']]) {
    const state = createInitialState({ rulesVersion: PLAYTEST_RULES_VERSION, victoryTarget: 7000 });
    Object.assign(state, { round: CONFIG.roundLimit, phase: PHASES.END, activeParticipant: 'rival',
      turnOrder: ['player', 'rival'], turnIndex: 1 });
    state.participants.rival.crystals = rivalPower;
    assert.ok(endTurn(state, 'rival').ok);
    assert.deepEqual([state.matchResult.reason, state.matchResult.winner, state.matchResult.victoryTarget], ['round-limit', winner, 7000]);
  }
});

test('Historical rules keep their implicit targets when the saved state has no selection', () => {
  for (const [rulesVersion, target] of [[undefined, 5000], [39, 5000], [PHASE_40_RULES_VERSION, 3000],
    [INITIAL_PLAYTEST_RULES_VERSION, 3000], [PLAYTEST_RULES_VERSION, 3000]]) {
    const recovered = JSON.parse(JSON.stringify(createInitialState({ rulesVersion })));
    assert.equal(Object.hasOwn(recovered, 'victoryTarget'), false);
    assert.equal(victoryTarget(recovered), target);
  }
  for (const invalid of [4000, '5000', null]) {
    assert.throws(() => createInitialState({ victoryTarget: invalid }), RangeError);
  }
});

test('Private playtest land values use owner chains and preserve every Phase 40 toll', () => {
  const lands = [1, 5, 10, 15, 20, 22];
  const values = [100, 300, 600, 1000, 1500];
  const chainTenths = [10, 15, 18, 20, 22, 22];
  const historical = newMatch();
  const candidate = playtestMatch();
  for (const [index, multiplier] of chainTenths.entries()) {
    const chain = lands.slice(0, index + 1);
    for (const [levelIndex, value] of values.entries()) {
      const level = levelIndex + 1;
      for (const modifier of [{}, { status: { id: 'heavy-toll' } }, { status: { id: 'half-toll' } },
        { cardId: 'card_65' }, { cardId: 'card_65', status: { id: 'heavy-toll' } }, { status: { id: 'safe-haven' } }]) {
        for (const state of [historical, candidate]) {
          for (const id of chain) setLand(state, id, 'rival', { level, ...modifier });
        }
        const actual = deriveEconomy(candidate).territories[1];
        assert.equal(actual.value, Math.floor(value * multiplier / 10));
        assert.equal(actual.toll, deriveEconomy(historical).territories[1].toll, `level ${level} chain ${chain.length}`);
      }
    }
  }
  setLand(candidate, 1, 'rival', { level: 5 });
  assert.equal(landingToll(candidate, 'player', 1), 1500);
  setLand(candidate, 1, 'rival', { level: 5, cardId: 'card_65' });
  assert.equal(landingToll(candidate, 'player', 1), 3000);
  applyStatus(candidate, makeStatus('truce', null, 'player', 'player', candidate));
  assert.equal(landingToll(candidate, 'player', 1), 0);
});

function upgradeAtOne(state, { chain = 1, shares = 0, target = 2 } = {}) {
  const actor = 'player';
  const player = state.participants[actor];
  setLand(state, 1, actor);
  if (chain === 2) setLand(state, 5, actor);
  Object.assign(state, { activeParticipant: actor, phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [1] });
  player.crystals = 1400;
  player.shares.Fire = shares;
  const before = deriveEconomy(state);
  const command = { kind: 'improve', spaceId: 1, target };
  const quote = previewTerritoryCommand(state, actor, command, cards);
  assert.ok(quote.ok, quote.reason);
  assert.equal(player.crystals, 1400);
  assert.ok(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok);
  assert.equal(state.territories[1].level, target);
  const after = deriveEconomy(state);
  assert.deepEqual(quote.after, after);
  return { before, after, quote };
}

test('Paid upgrades have the same wallet cost for a lone land and a chain, and quote their actual Total Power', () => {
  for (const [chain, land, power] of [[1, 200, 0], [2, 300, 100]]) {
    const { before, after, quote } = upgradeAtOne(playtestMatch(), { chain });
    assert.equal(quote.cost, 200);
    assert.equal(after.participants.player.wallet - before.participants.player.wallet, -200);
    assert.equal(after.participants.player.ownedValue - before.participants.player.ownedValue, land);
    assert.equal(after.participants.player.totalPower - before.participants.player.totalPower, power);
  }
  const { after, quote } = upgradeAtOne(playtestMatch(), { target: 5 });
  assert.equal(quote.cost, 1400);
  assert.equal(after.territories[1].value, 1500);
});

test('The changed land value reprices holdings, liquidation proceeds and forced share sales', () => {
  const state = playtestMatch();
  const { before, after } = upgradeAtOne(state, { chain: 2, shares: 5 });
  assert.deepEqual([before.market.Fire.price, after.market.Fire.price], [13, 16]);
  assert.equal(after.participants.player.shareValue - before.participants.player.shareValue, 15);
  assert.equal(after.participants.player.totalPower - before.participants.player.totalPower, 115);
  state.phase = PHASES.MOVE;
  state.participants.player.position = 11;
  state.movement = { kind: 'route', participant: 'player', index: 0, path: [12], direction: 'clockwise', value: 1 };
  assert.ok(stepMovement(state).exchangeVisit);
  const exchange = previewExchange(state, 'player', state.exchangeVisit, { kind: 'sell', element: 'Fire', quantity: 4 });
  assert.ok(exchange.ok, exchange.reason);
  assert.equal(exchange.amount, 64);
  assert.ok(commitExchange(state, 'player', state.exchangeVisit, null).ok);
  assert.ok(stepMovement(state).ok);
  state.participants.player.crystals = 0;
  enqueueObligations(state, [{ kind: 'spell', debtor: 'player', creditor: 'rival', amount: 500,
    source: { name: 'Fixture' }, trigger: { kind: 'spell' } }], { kind: 'spell', phase: PHASES.POST_MOVE });
  assert(settleObligations(state).blocked);
  const sale = previewDebtShareSale(state, 'player', 'Fire', 4);
  const release = previewLiquidation(state, 'player', 1);
  assert.equal(sale.proceeds, 64);
  assert.equal(release.proceeds, 450);
  assert.deepEqual(release.priceChanges, [{ element: 'Fire', before: 16, after: 11 }]);
  assert(liquidateTerritory(state, 'player', release).blocked);
  assert.equal(liquidateShares(state, 'player', sale).ok, false);
  assert.equal(previewDebtShareSale(state, 'player', 'Fire', 4).proceeds, 44);
});

test('Base separately evaluates qualifying income, settled obligations and a 3,000 Total Power win', () => {
  const passBase = ({ crystals, qualified }) => {
    const state = playtestMatch();
    Object.assign(state, { activeParticipant: 'player', phase: PHASES.MOVE, hasRolled: true });
    Object.assign(state.participants.player, { crystals, position: 23, checkpoints: { A: true, B: qualified } });
    state.movement = { kind: 'route', participant: 'player', index: 0, path: [0, 1], direction: 'clockwise', value: 2 };
    assert(stepMovement(state).ok);
    return state;
  };
  for (const [crystals, qualified, won] of [[2999, false, false], [3000, false, true], [2799, true, false], [2800, true, true]]) {
    const state = passBase({ crystals, qualified });
    assert.equal(state.participants.player.lapsCompleted, Number(qualified));
    assert.equal(state.participants.player.crystals, crystals + (qualified ? 200 : 0));
    assert.equal(Boolean(state.matchResult), won);
    if (won) {
      const reward = calculateMatchReward(state.matchResult, 'player', MATCH_REWARD_RULES_VERSION);
      assert.equal(reward.matchRulesVersion, PLAYTEST_RULES_VERSION);
      assert.ok(isMatchReward(reward));
    }
  }
  const owes = playtestMatch();
  Object.assign(owes, { activeParticipant: 'player', phase: PHASES.MOVE });
  Object.assign(owes.participants.player, { crystals: 3000, position: 0 });
  enqueueObligations(owes, [{ kind: 'spell', debtor: 'player', creditor: 'rival', amount: 1,
    source: { name: 'Fixture' }, trigger: { kind: 'spell' } }], { kind: 'base-victory', phase: PHASES.MOVE });
  assert.equal(settleObligations(owes).blocked, false);
  assert.equal(owes.participants.player.crystals, 2999);
  assert.equal(owes.matchResult, null);
});

test('Playtest Base Recall off-turn pays no lap and an ordinary committed zero at Base can win', () => {
  const state = playtestMatch();
  const { player, rival } = state.participants;
  Object.assign(state, { activeParticipant: 'player', phase: PHASES.SPELL });
  Object.assign(rival, { crystals: 3000, checkpoints: { A: true, B: true }, position: 12 });
  const recall = { cardId: 'card_480', instanceId: 'recall' };
  const discard = { cardId: creature.id, instanceId: 'discard' };
  player.hand.push(recall, discard);
  const target = 'rival';
  const quote = previewSpell(state, 'player', recall.instanceId, target, catalog.cardsById, [discard.instanceId]);
  assert.ok(quote.ok, quote.reason);
  assert.ok(commitSpell(state, 'player', recall.instanceId, target, catalog.cardsById, quote).ok);
  assert.deepEqual([rival.position, rival.lapsCompleted, rival.crystals, state.matchResult], [0, 0, 3000, null]);
  const zero = playtestMatch();
  Object.assign(zero, { activeParticipant: 'player', phase: PHASES.MOVE });
  zero.participants.player.crystals = 3000;
  initializeDiceBags(zero, [], () => .1);
  applyStatus(zero, makeStatus('roll-zero', 'card_388', 'player', 'rival', zero));
  const [die] = zero.participants.player.diceBag.dice;
  assert.equal(commitRoll(zero, 'player', () => .5, [die.id]).value, 0);
  assert.equal(stepMovement(zero).matchResult?.winner, 'player');
  assert.ok(!stepMovement(zero).ok);
});
