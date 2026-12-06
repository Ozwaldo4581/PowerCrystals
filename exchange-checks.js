import { createCheckReport } from './check-report.js';
import { MAP } from './config.js';
import { createInitialState, totalPower } from './state.js';
import { deriveEconomy } from './economy.js';
import { deriveShareMarket, qualifyingShareDividend, SHARE_ELEMENTS } from './shares.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createSession, chooseRivalRelease } from './session.js';
import { createExchangeView } from './exchange-view.js';
import { createLiquidationView } from './liquidation-view.js';
import { renderStatus } from './ui.js';
import { PHASES, chooseTurnOrder, passSpell, commitRoll, stepMovement, previewExchange, commitExchange,
  canEndTurn, checkSummonSite, checkCommandSite, executeTerritoryCommand, payLandingToll,
  previewDebtShareSale, liquidateShares, previewLiquidation, liquidateTerritory, commitSpell,
  commitInvasion, commitEquipment, completeInvasion, acknowledgeCombat } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const P = 'player', R = 'rival', FIRE = 'Fire';
const prices = s => SHARE_ELEMENTS.map(e => deriveShareMarket(s)[e].price);
const value = (s, actor = P) => deriveEconomy(s).participants[actor].shareValue;
const buy = quantity => ({ kind: 'buy', element: FIRE, quantity });
const sell = quantity => ({ kind: 'sell', element: FIRE, quantity });
function fresh(position = 11, actor = P) {
  const s = createInitialState({ legacySingleSpellPhase: true });
  chooseTurnOrder(s, () => actor === P ? 0 : .9);
  s.participants[actor].position = position;
  return s;
}
function roll(s, steps) {
  const actor = s.activeParticipant;
  if (s.phase === PHASES.SPELL) assert(passSpell(s, actor).ok, 'pass spell phase');
  assert(commitRoll(s, actor, () => (steps - .5) / 6).ok, 'commit die');
}
function visit(s, steps = 1) {
  roll(s, steps);
  for (let i = 1; i < steps; i++) {
    const hop = stepMovement(s);
    assert(hop.ok && !hop.done && !hop.exchangeVisit, 'no visit before the final step');
  }
  const final = stepMovement(s);
  assert(final.ok && !final.done && final.exchangeVisit, 'final step opens one Exchange visit');
  return final.exchangeVisit;
}
function drainRoute(s) {
  let result;
  for (let n = 0; s.movement && n < 10; n++) {
    result = stepMovement(s);
    assert(result.ok, 'advance route');
  }
  assert(result?.done, 'land exactly once');
  return result;
}
function copy(cardId) { return expandRecipe({ [cardId]: 1 })[0]; }
function claim(s, id, owner, level = 1, cardId = 'card_18', health) {
  const definition = cards[cardId];
  Object.assign(s.territories[id], { owner, level, creature: { instance: copy(cardId), attack: definition.attack,
    health: health ?? definition.health, maxHealth: definition.maxHealth } });
}
function improve(s) {
  assert(executeTerritoryCommand(s, P, { kind: 'improve', spaceId: 1, target: 3 }, cards).ok, 'legal Level 3 upgrade');
}
function upgraded() {
  const s = fresh(0);
  claim(s, 1, P); claim(s, 5, P);
  s.participants.player.crystals = 500;
  s.phase = PHASES.LANDING;
  s.commandSpaces = [1];
  return s;
}
function debt(s, steps = 1) {
  const actor = s.activeParticipant;
  roll(s, steps);
  const { decision } = drainRoute(s);
  const result = payLandingToll(s, actor, decision);
  assert(result.ok, 'apply cash to toll');
  return result;
}
let cards;
function run({ cardsById }, playMarkup) {
  cards = cardsById;
  check('All four prices start at 15; the unchanged space 12 is special', () => {
    const s = fresh();
    equal([MAP.spaces.length, MAP.spaces[12], s.territories[12]], [24, { id: 12, row: 6, col: 6, type: 'exchange' }, undefined], 'map position and no territory');
    equal(prices(s), [15, 15, 15, 15], 'four market prices');
    equal(Object.values(deriveShareMarket(s)).map(p => p.marketAdjustment), [0, 0, 0, 0], 'market adjustments');
    for (const p of Object.values(s.participants)) equal(p.shares, { Fire: 0, Water: 0, Earth: 0, Air: 0 }, 'new holdings');
  });
  check('Buying ten Fire shares at 15 costs 150 and creates 150 share value', () => {
    const s = fresh(), v = visit(s);
    const q = previewExchange(s, P, v, buy(10));
    equal([q.ok, q.price, q.amount, q.walletAfter], [true, 15, 150, 50], 'buy quote');
    for (const bad of [buy(1.5), buy(51), buy(-1), buy(14), sell(1), { ...buy(1), element: 'Neutral' }]) {
      assert(!commitExchange(s, P, v, bad).ok, 'invalid trade leaves the visit open');
    }
    assert(commitExchange(s, P, v, buy(10)).ok, 'commit valid buy');
    equal([s.participants.player.crystals, s.participants.player.shares.Fire, value(s), prices(s)], [50, 10, 150, [15, 15, 15, 15]], 'settled holdings and price');
  });
  check('An immediate purchase leaves Total Power unchanged and HUD separates the assets', () => {
    const s = fresh(), v = visit(s), before = totalPower(s, P);
    assert(commitExchange(s, P, v, buy(10)).ok, 'buy');
    equal(totalPower(s, P), before, 'Power conserved');
    const hud = document.createElement('div');
    renderStatus(hud, s);
    equal([...hud.querySelector('.pcard').querySelectorAll('.row')].slice(0, 4).map(row => row.textContent),
      ['Wallet50 crystals', 'Owned land value0', 'Share value150', 'Total Power200 / 5,000'], 'four distinct HUD values');
  });
  check('A Level 1 → 3 Fire upgrade raises structural price from 15 to 18 without chains', () => {
    const s = upgraded();
    equal(deriveShareMarket(s).Fire.structuralPrice, 15, 'chains excluded');
    improve(s);
    equal([deriveShareMarket(s).Fire.structuralPrice, prices(s)], [18, [18, 15, 15, 15]], 'price after improvement');
    s.boardActionUsed = false;
    assert(executeTerritoryCommand(s, P, { kind: 'terrain', spaceId: 1, target: 'Water' }, cards).ok === false, 'terrain change initially unaffordable');
    s.participants.player.crystals = 500;
    assert(executeTerritoryCommand(s, P, { kind: 'terrain', spaceId: 1, target: 'Water' }, cards).ok, 'legal terrain change');
    equal(prices(s), [14, 19, 15, 15], 'value moves to the new element');
    Object.assign(s.territories[1], { element: 'Neutral' });
    Object.assign(s.territories[5], { element: 'Fire/Water' });
    s.territories[12] = { element: FIRE, level: 5 };
    equal(prices(s), [13, 15, 15, 15], 'exclude neutral, multi-element and special');
  });
  check('Ten Fire shares revalue to 180 and the Rival portfolio revalues too', () => {
    const s = upgraded();
    s.participants.player.shares.Fire = 10; s.participants.rival.shares.Fire = 5;
    equal([value(s), value(s, R)], [150, 75], 'original share value');
    improve(s);
    equal([value(s), value(s, R), totalPower(s, R)], [180, 90, 290], 'marked to current market on both sides');
  });
  check('Qualified Base pays the 18 C Fire dividend on top of lap income', () => {
    const s = fresh(23), p = s.participants.player;
    claim(s, 1, P, 3); p.shares.Fire = 10; s.participants.rival.shares.Fire = 5;
    p.checkpoints = { A: true, B: true }; p.lapsCompleted = 1;
    equal(qualifyingShareDividend(s, P), 18, 'share dividend');
    roll(s, 1); drainRoute(s);
    equal([p.crystals, p.lapsCompleted, p.checkpoints], [458, 2, { A: false, B: false }], '200 wallet + 200 base + 20 second lap + 20 land + 18 shares');
  });
  check('Ties pay neither side; no dividend without a qualified Base arrival', () => {
    const s = fresh(23), p = s.participants.player;
    p.shares.Fire = s.participants.rival.shares.Fire = 10;
    equal([qualifyingShareDividend(s, P), qualifyingShareDividend(s, R)], [0, 0], 'equal quantities');
    p.shares.Water = 1; p.shares.Earth = 1;
    equal(qualifyingShareDividend(s, P), 2, 'round each qualifying element down before summing');
    p.checkpoints.A = true; roll(s, 1); drainRoute(s);
    equal(p.crystals, 200, 'unqualified Base');
    const checkpoint = fresh(5); checkpoint.participants.player.shares.Fire = 5;
    roll(checkpoint, 1); drainRoute(checkpoint);
    equal(checkpoint.participants.player.crystals, 250, 'only ordinary checkpoint income');
  });
  check('Selling pays current market value; only purchases are capped per visit', () => {
    const s = fresh(); claim(s, 1, P, 3); s.participants.player.shares.Fire = 60;
    const v = visit(s);
    assert(commitExchange(s, P, v, sell(60)).ok, 'sell more than 50 at one visit');
    equal([s.participants.player.crystals, s.participants.player.shares.Fire, prices(s)[0]], [1280, 0, 18], 'no fee or repricing');
    const other = fresh(); other.participants.player.crystals = 1000; other.participants.player.shares.Fire = 50;
    assert(commitExchange(other, P, visit(other), buy(50)).ok, '50 more shares legal');
    equal(other.participants.player.shares.Fire, 100, 'no holdings cap');
  });
  check('Player and Rival each get exactly one visit on their final step', () => {
    for (const [actor, other, trade] of [[P, R, null], [R, P, buy(0)]]) {
      const s = fresh(10, actor), v = visit(s, 2);
      equal([v.actor, v.spaceId, s.movement.index], [actor, 12, 2], 'active participant reached the end of the route');
      assert(!commitExchange(s, other, v, null).ok && !stepMovement(s).ok && !canEndTurn(s, actor), 'decision locks landing, end and opponent');
      assert(commitExchange(s, actor, v, trade).ok, 'pass or confirm a zero buy');
      assert(!commitExchange(s, actor, v, buy(1)).ok, 'visit consumed');
      drainRoute(s);
      equal([s.exchangeVisit, s.lastLanding.visitor, s.lastLanding.spaceId, s.log.filter(e => e.kind === 'exchange').length],
        [null, actor, 12, 1], 'one visit resolved and landing recorded');
      const departure = fresh(12, actor); roll(departure, 1); drainRoute(departure);
      equal(departure.exchangeVisit, null, 'no visit from external placement or departure');
    }
  });
  check('Player and Rival pass through without a decision, interruption, or transaction', () => {
    for (const actor of [P, R]) {
      let s; const queue = [], rng = [actor === P ? 0 : .9, .45];
      const game = createSession({ rng: () => rng.shift(), schedule(fn) { queue.push(fn); }, render(next) { s = next; } });
      game.start();
      const p = s.participants[actor]; p.position = 11; p.crystals = 320; p.shares.Fire = 5;
      if (actor === P) assert(game.passSpell() && game.roll(), 'Player rolls three');
      else queue.shift()(); // Rival starts its roll.
      queue.shift()();
      equal([p.position, s.movement.index, s.exchangeVisit, queue.length], [12, 1, null, 1], 'next movement step is already scheduled');
      for (const trade of [buy(1), sell(1)]) {
        assert(!previewExchange(s, actor, s.exchangeVisit, trade).ok && !commitExchange(s, actor, s.exchangeVisit, trade).ok, 'no trades while passing through');
      }
      const hop = queue.shift(); hop(); hop();
      equal([p.position, queue.length], [13, 1], 'next callback moves once; no Exchange work intervenes');
      queue.shift()();
      equal([p.position, p.crystals, p.shares.Fire, s.lastLanding.spaceId, s.phase], [14, 320, 5, 14, PHASES.LANDING], 'actual landing, no transaction');
      assert(!s.log.some(e => e.kind === 'exchange'), 'no Exchange event');
    }
  });
  check('Checkpoint and Base pass-through income still resolves for both participants', () => {
    for (const actor of [P, R]) {
      const checkpoint = fresh(17, actor), p = checkpoint.participants[actor];
      roll(checkpoint, 2); drainRoute(checkpoint);
      equal([p.position, p.crystals, p.checkpoints.B], [19, 250, true], 'Checkpoint B pays on passage');
      const base = fresh(23, actor), lapper = base.participants[actor];
      lapper.checkpoints = { A: true, B: true }; lapper.shares.Fire = 10;
      roll(base, 2); drainRoute(base);
      equal([lapper.position, lapper.crystals, lapper.lapsCompleted, lapper.checkpoints],
        [1, 415, 1, { A: false, B: false }], 'Base pays lap income and dividend on passage');
    }
  });
  check('Trading leaves the board action intact and the Exchange grants no global access', () => {
    const s = fresh(); claim(s, 1, P);
    assert(commitExchange(s, P, visit(s), buy(1)).ok, 'buy on the final step'); drainRoute(s);
    assert(!s.boardActionUsed && canEndTurn(s, P), 'trade did not consume the board action or lock the turn');
    assert(!checkSummonSite(s, P).ok && !checkCommandSite(s, P, 1).ok && !checkCommandSite(s, P, 12).ok, 'no territory actions granted by Exchange');
  });
  check('Share-only liquidation at an enemy landing settles the frozen toll and keeps excess cash', () => {
    const s = fresh(0); claim(s, 1, R);
    s.participants.player.crystals = 6; s.participants.player.shares.Fire = 2;
    assert(debt(s).blocked, 'debt blocks without land');
    const sale = previewDebtShareSale(s, P, FIRE, 1);
    equal([sale.price, sale.proceeds, sale.remaining, sale.excess], [15, 15, 0, 1], 'share sale quote');
    assert(liquidateShares(s, P, sale).ok && !liquidateShares(s, P, sale).ok, 'settle once');
    equal([s.tollObligation.amount, s.tollObligation.paid, s.participants.player.crystals, s.exchangeVisit, s.boardActionUsed], [20, 20, 1, null, false], 'no visit or action used');
  });
  check('Last land release reprices shares; recovery waits until every asset is exhausted', () => {
    const s = fresh(1);
    claim(s, 1, P, 3); claim(s, 2, R, 5);
    s.participants.player.crystals = 0; s.participants.player.shares.Fire = 2;
    assert(debt(s).blocked, 'cash shortfall');
    const original = s.tollObligation.amount;
    const earlier = previewDebtShareSale(s, P, FIRE, 1), land = previewLiquidation(s, P, 1);
    equal([earlier.price, land.bankrupt, land.priceChanges], [18, false, [{ element: FIRE, before: 18, after: 15 }]], 'land release consequences');
    assert(liquidateTerritory(s, P, land).blocked && !liquidateShares(s, P, earlier).ok, 'requote after land release');
    const part = previewDebtShareSale(s, P, FIRE, 1);
    equal([part.price, s.tollObligation.amount], [15, original], 'new price, original toll');
    assert(liquidateShares(s, P, part).blocked && s.participants.player.position === 2, 'one remaining share still blocks recovery');
    const last = previewDebtShareSale(s, P, FIRE, 1);
    assert(last.bankrupt && liquidateShares(s, P, last).turnEnded, 'last share triggers normal bankruptcy');
    equal([s.participants.player.position, s.participants.player.crystals, s.exchangeVisit, s.participants.player.lapsCompleted], [0, 200, null, 0], 'direct relocation without route or dividend');
  });
  check('Restart resets holdings and prices, invalidates a pending visit and queued Rival decision', () => {
    let s; const queue = [], rng = [.9, 0, 0, 0, 0];
    const game = createSession({ rng: () => rng.shift(), schedule(fn) { queue.push(fn); }, render(next) { s = next; } });
    game.start(); s.participants.rival.position = 11;
    s.participants.rival.shares.Fire = 5; s.participants.player.shares.Water = 2; claim(s, 1, R, 3);
    queue.shift()(); queue.shift()(); const stale = s.exchangeVisit;
    assert(stale?.actor === R && queue.length === 1, 'Rival Exchange callback queued');
    game.start(); queue.shift()();
    equal([prices(s), value(s), value(s, R), s.exchangeVisit, s.participants.rival.position], [[15, 15, 15, 15], 0, 0, null, 0], 'fresh match unaffected');
    s.participants.player.position = 11;
    assert(game.passSpell() && game.roll(), 'queue a Player visit'); queue.shift()();
    const v = s.exchangeVisit;
    assert(v?.actor === P, 'Player visit pending');
    game.start();
    assert(!game.tradeAtExchange(v, buy(1)) && !game.tradeAtExchange(stale, null), 'old visits rejected');
  });
  check('A spell can reprice shares before a direct Exchange landing', () => {
    const s = fresh(8), p = s.participants.player;
    claim(s, 1, R, 3, 'card_18', 1);
    const bolt = copy('card_409'); p.hand.push(bolt);
    assert(commitSpell(s, P, bolt.instanceId, 1, cards).ok, 'lethal Force Bolt');
    const v = visit(s, 4);
    equal(previewExchange(s, P, v, buy(1)).price, 15, 'lethal reset reprices Fire from 18 to 15');
    assert(commitExchange(s, P, v, buy(1)).ok, 'trade at the new price');
  });
  check('Passing through the Exchange does not change later combat and toll settlement', () => {
    const s = fresh(8), p = s.participants.player;
    claim(s, 14, R, 1, 'card_96');
    const rat = copy('card_18'); p.hand.push(rat);
    roll(s, 6);
    const { decision } = drainRoute(s);
    assert(commitInvasion(s, P, decision, rat.instanceId, cards).ok, 'invade with normal board action');
    assert(commitEquipment(s, P, s.equipmentDecision, null, cards).ok, 'invader passes equipment');
    const { encounter } = commitEquipment(s, R, s.equipmentDecision, null, cards);
    const settled = completeInvasion(s, encounter);
    assert(settled.ok && settled.toll === 20 && acknowledgeCombat(s, s.combatResult), 'defender holds, toll paid, result closes');
    equal([p.crystals, p.shares.Fire, s.phase, s.battleHistory.length], [180, 0, PHASES.LANDING, 1], 'one normal battle and toll; no trade');
  });
  check('Rival evaluator buys, sells or passes and compares both debt assets', () => {
    for (const [wallet, holding, expected] of [[320, 0, 'bought'], [168, 5, 'sold'], [200, 0, 'passed']]) {
      const queue = []; let s;
      const rng = [.6, 0]; // Rival wins initiative and rolls one to land on the Exchange.
      const game = createSession({ rng: () => rng.shift(), schedule(fn) { queue.push(fn); }, render(next) { s = next; } });
      game.start();
      const rival = s.participants.rival;
      rival.position = 11; rival.crystals = wallet; rival.checkpoints.A = true; rival.shares.Fire = holding;
      for (let i = 0; queue.length && i < 15; i++) queue.shift()();
      assert(s.log.some(e => e.kind === 'exchange' && e.text.includes(expected)), `Rival ${expected}`);
      assert(rival.position === 12 && rival.crystals >= 200 && s.activeParticipant === P, 'trades only at its landing, keeps reserve and finishes turn');
    }
    for (const [holding, expected] of [[3, 'sell'], [0, 'land']]) {
      const s = fresh(0, R); claim(s, 1, P); claim(s, 5, R);
      s.participants.rival.crystals = 0; s.participants.rival.shares.Fire = holding;
      assert(debt(s).blocked, 'Rival owes a toll');
      equal(chooseRivalRelease(s).kind ?? 'land', expected, 'Rival considers both asset types');
    }
  });
  check('Shipped Exchange dialog and debt sale controls submit through the real session', () => {
    const dialog = playMarkup.querySelector('#exchange-dialog').cloneNode(true);
    const shell = document.createElement('div'), debtPanel = playMarkup.querySelector('#liquidation-panel').cloneNode(true);
    shell.append(dialog, debtPanel); document.body.append(shell);
    try {
      let s; const queue = [], rng = [0, .45];
      const game = createSession({ rng: () => rng.shift() ?? 0, schedule(fn) { queue.push(fn); }, render(next) { s = next; view.render(s); liquidation.render(s); } });
      const view = createExchangeView(dialog, game);
      const liquidation = createLiquidationView(debtPanel, game, cards, document.createElement('button'));
      game.start(); s.participants.player.position = 11;
      assert(game.passSpell() && game.roll(), 'roll past the Exchange'); queue.shift()();
      equal([s.participants.player.position, dialog.open], [12, false], 'passing through never opens the modal');
      while (queue.length) queue.shift()();
      equal(s.lastLanding.spaceId, 14, 'Player moves on to the actual landing');
      game.start(); s.participants.player.position = 11;
      assert(game.passSpell() && game.roll(), 'roll directly onto the Exchange'); queue.shift()();
      const quantity = dialog.querySelector('#exchange-quantity'), confirm = dialog.querySelector('#exchange-confirm');
      assert(dialog.open && queue.length === 0, 'modal opens only at the final step and waits for confirmation');
      quantity.value = '1.5'; quantity.dispatchEvent(new Event('input')); assert(confirm.disabled, 'fraction rejected');
      quantity.value = '13'; quantity.dispatchEvent(new Event('input')); confirm.click();
      assert(!dialog.open && s.participants.player.shares.Fire === 13, 'modal bought shares and closed');
      const finishLanding = queue.shift(); finishLanding(); finishLanding();
      equal([s.lastLanding.spaceId, s.participants.player.position, s.log.filter(e => e.kind === 'exchange').length], [12, 12, 1], 'same landing, no extra movement or trade');
      assert(game.end(), 'end after the Exchange'); while (queue.length) queue.shift()();
      claim(s, 13, R); assert(game.passSpell() && game.roll(), 'roll onto an enemy next space'); queue.shift()();
      assert(game.payToll(s.lastLanding) && !debtPanel.hidden, 'debt panel enabled without land');
      const assets = debtPanel.querySelector('select'); assets.value = 'shares:Fire'; assets.dispatchEvent(new Event('change'));
      debtPanel.querySelector('#release-confirm').click();
      equal([debtPanel.hidden, s.participants.player.shares.Fire, s.tollObligation.status], [true, 12, 'paid'], 'one share settled remaining 15 C');
    } finally { shell.remove(); }
  });
}

Promise.all([loadFixedDecks(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error('Unable to read ordinary Play markup.');
  return response.text();
})]).then(([reference, html]) => {
  run(reference, new DOMParser().parseFromString(html, 'text/html'));
  finish('Live Play at 1280×720 is a separate manual check.');
}).catch(fail);
