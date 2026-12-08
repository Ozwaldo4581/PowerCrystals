import { createInitialState } from './state.js';
import { loadFixedDecks } from './fixed-decks.js';
import { dealOpeningHands, expandRecipe } from './opening-deal.js';
import { deriveEconomy } from './economy.js';
import { makeStatus } from './shared-status.js';
import { PHASES, chooseTurnOrder, commitRoll, stepMovement, endTurn, checkCommandSite, checkSummonSite,
  previewLiquidation, liquidateTerritory, executeTerritoryCommand, summonCreature, discardCard, payLandingToll, createSession } from './pre-spell-fixtures.js';
import { renderTurn, renderBoard } from './ui.js';
import { createLiquidationView } from './liquidation-view.js';

import { createCheckReport } from './check-report.js';

const { assert, equal: eq, check, finish, fail } = createCheckReport({ lettered: true });
const results = document.querySelector('#results');
const copy = (id = 'card_16') => expandRecipe({ [id]: 1 })[0];
const balances = s => [s.participants.player.crystals, s.participants.rival.crystals];
const count = (s, kind) => s.log.filter(line => line.kind === kind).length;
function roll(s, amount, options) {
  const result = commitRoll(s, s.activeParticipant, () => (amount - 0.5) / 6);
  assert(result.ok && result.value === amount, 'roll');
  while (s.movement) {
    const step = stepMovement(s);
    assert(step.ok, 'hop');
    if (step.decision) assert(payLandingToll(s, step.decision.visitor, step.decision, options).ok, 'choose to pay the toll');
  }
}
function harness(reference, samples) {
  let state;
  const queue = [];
  const game = createSession({ ...reference, shuffleRng: () => 0.9999,
    render(s) { state = s; }, schedule(fn) { queue.push(fn); },
    rng() { assert(samples.length, 'unexpected random call'); return samples.shift(); },
  });
  return { game, queue, get state() { return state; }, drain() {
    for (let remaining = 80; queue.length; queue.shift()()) assert(--remaining > 0, 'callback budget');
  } };
}

function run(reference) {
  const { cardsById, decksById } = reference;
  function claim(s, id, owner = 'player', level = 1, card = 'card_16', hp) {
    const { attack, health, maxHealth } = cardsById[card];
    const creature = { instance: copy(card), attack, health: hp ?? health, maxHealth };
    Object.assign(s.territories[id], { owner, creature, level });
    return creature;
  }
  // 80, 200 and 300 aren't tolls produced by the shipped level/chain table.
  // Adjust only the source tile's base value in isolated fixtures so the full
  // real landing and quote path creates the exact requested obligations.
  function source(s, amount, creditor = 'rival', id = 1) {
    if (amount === 30) { claim(s, id, creditor); claim(s, 10, creditor); return; }
    claim(s, id, creditor, amount === 80 || amount === 200 ? 3 : 2);
    if (amount !== 60) s.territories[id].baseValue = { 80: 50, 200: 125, 300: 500 }[amount];
  }
  function setup(amount, cash, lands = []) {
    const s = createInitialState();
    chooseTurnOrder(s, () => 0);
    source(s, amount);
    for (const id of lands) claim(s, id);
    s.participants.player.crystals = cash;
    roll(s, 1);
    return s;
  }
  const quote = (s, id) => previewLiquidation(s, 'player', id);
  const release = (s, id) => { const q = quote(s, id); assert(q.ok && liquidateTerritory(s, 'player', q).ok, 'release'); return q; };

  check('Affordable toll transfers 30 with no liquidation', () => {
    const s = setup(30, 100);
    eq(balances(s), [70, 230], 'wallets');
    eq([s.tollObligation.amount, s.tollObligation.paid, s.tollObligation.remaining, s.phase, count(s, 'liquidation')], [30, 30, 0, PHASES.LANDING, 0], 'closed payment');
    assert(!quote(s, 2).ok, 'no voluntary liquidation');
  });
  check('Partial cash, then one unchained release leaves 30 excess', () => {
    const s = setup(80, 10, [8]);
    eq(balances(s), [0, 210], 'cash first');
    const q = quote(s, 8);
    eq([q.proceeds, q.remaining, q.excess], [100, 0, 30], 'projection');
    release(s, 8);
    eq([balances(s), s.territories[8].owner, s.territories[8].creature, s.territories[8].level], [[30, 280], null, null, 1], 'settled');
  });
  check('Original 300 and event identity survive a release and repricing', () => {
    const s = setup(300, 0, [5, 15]); const before = s.tollObligation;
    assert(Object.isFrozen(before), 'record immutable');
    const q = release(s, 5);
    eq([q.proceeds, q.chainsBefore.Fire, q.chainsAfter.Fire, q.collateralLoss], [150, 2, 1, 50], 'chain preview');
    // Also change the fixture-only source valuation after the landing.
    s.territories[1].baseValue = 100;
    eq([deriveEconomy(s).territories[1].toll, s.tollObligation.amount, s.tollObligation.paid, s.tollObligation.remaining], [60, 300, 150, 150], 'frozen amount');
    eq([s.tollObligation.id, s.tollObligation.landingId, before.paid], [before.id, s.lastLanding.id, 0], 'same identity; original record unchanged');
  });
  check('Sequential Fire releases pay 150 then 100, not 150 twice', () => {
    const s = setup(200, 0, [5, 15]); const stale = quote(s, 15);
    eq(release(s, 5).proceeds, 150, 'first quote');
    assert(!liquidateTerritory(s, 'player', stale).ok, 'stale quote rejected');
    eq([s.tollObligation.remaining, quote(s, 15).proceeds], [50, 100], 'repriced second quote');
    release(s, 15);
    eq([balances(s), s.tollObligation.paid, s.tollObligation.remaining], [[50, 400], 200, 0], 'no overpayment');
  });
  check('No assets: bankruptcy preserves hand, draw pile and laps; normal handoff', () => {
    const h = harness(reference, [0, 0]); h.game.start(); const s = h.state, p = s.participants.player;
    source(s, 60);
    Object.assign(p, { crystals: 10, direction: 'fixture reverse flag', lapsCompleted: 3, checkpoints: { A: true, B: true },
      statuses: [makeStatus('spell-guard', 'card_329', 'player', 'player', s)] });
    const hand = p.hand, draw = p.drawPile, handCopies = hand.slice(), drawCopies = draw.slice();
    assert(h.game.roll(), 'roll'); h.queue.shift()();
    assert(h.game.payToll(s.lastLanding), 'choose to pay');
    eq([balances(s), p.position, p.direction, p.statuses, p.lapsCompleted, p.checkpoints, s.activeParticipant, s.round, s.tollObligation],
      [[200, 210], 0, 'clockwise', [], 3, { A: false, B: false }, 'rival', 1, null], 'recovered');
    assert(p.hand === hand && p.drawPile === draw && handCopies.every((c, i) => c === p.hand[i]) && drawCopies.every((c, i) => c === p.drawPile[i]), 'original zones and copies');
    eq([s.participants.rival.hand.length, s.participants.rival.drawPile.length, count(s, 'end')], [5, 45, 1], 'next turn starts with exactly one draw');
    assert(!h.game.roll() && !h.game.end(), 'no remaining Player actions');
  });
  check('Bankruptcy after last release: creditor keeps 100; bank forgives 100', () => {
    const s = setup(200, 0, [5]); const q = quote(s, 5);
    assert(q.bankrupt && q.remaining === 100 && q.excess === 0, 'preview warns of bankruptcy');
    release(s, 5);
    eq([balances(s), s.activeParticipant, s.tollObligation], [[200, 300], 'rival', null], 'recovered with exactly 200');
    assert(s.log.some(e => e.kind === 'bankruptcy' && e.text.includes('forgave 100')), 'forgiveness logged');
  });
  check('Duplicate and superseded releases, hop callbacks, and renders do not replay payment or rescue', () => {
    const h = harness({ cardsById }, [0, 0]); h.game.start(); const s = h.state;
    source(s, 200); claim(s, 5); s.participants.player.crystals = 0;
    assert(h.game.roll(), 'roll'); const hop = h.queue.shift(); hop(); hop();
    assert(h.game.payToll(s.lastLanding), 'choose to pay');
    const turn = document.createElement('div'), board = document.createElement('div'), shell = document.createElement('div');
    shell.innerHTML = '<section><select id="release-space"></select><div id="release-preview"></div><button id="release-confirm"></button></section>';
    const panel = shell.firstElementChild, confirm = panel.querySelector('button');
    const view = createLiquidationView(panel, h.game, cardsById, document.createElement('button'));
    const before = JSON.stringify(s);
    renderTurn(turn, s); renderBoard(board, s, () => {}, cardsById); view.render(s); view.render(s);
    assert(!panel.hidden && confirm.disabled && board.querySelector('[data-space-id="5"].release-ready'), 'release available but requires a choice');
    const select = panel.querySelector('select'); select.value = '5'; select.dispatchEvent(new Event('change'));
    assert(!confirm.disabled && panel.textContent.includes('Last asset'), 'selected release consequence displayed');
    eq(JSON.stringify(s), before, 'render and selection pure');
    const old = h.game.previewRelease(5), latest = h.game.previewRelease(5);
    assert(!h.game.confirmRelease(old) && h.game.confirmRelease(latest) && !h.game.confirmRelease(latest), 'one valid confirmation');
    hop(); renderTurn(turn, s); view.render(s);
    eq([balances(s), count(s, 'liquidation'), count(s, 'bankruptcy'), count(s, 'land'), panel.hidden], [[200, 300], 1, 2, 1, true], 'one sale and recovery event pair');
  });
  check('Rival automatically selects minimal collateral, can liquidate repeatedly, and recovers', () => {
    for (const [amount, lands, expectedWallet, releases] of [[60, [5, 15, 8], 40, [8]], [200, [5, 15], 50, [5, 15]], [200, [5], 200, [5]], [60, [], 200, []]]) {
      const h = harness({ cardsById }, [0.8, 0]); h.game.start(); const s = h.state;
      source(s, amount, 'player'); for (const id of lands) claim(s, id, 'rival');
      s.participants.rival.crystals = 0;
      if (lands.length) {
        h.queue.shift()(); h.queue.shift()();
        assert(!h.game.previewRelease(lands[0]).ok, 'human cannot choose the Rival release');
      }
      h.drain();
      eq([s.activeParticipant, s.participants.rival.crystals, s.round], ['player', expectedWallet, 1], 'Rival turn unblocked');
      eq(s.log.filter(e => e.kind === 'liquidation').map(e => Number(e.text.match(/space (\d+)/)[1])), releases, 'release order');
    }
  });
  check('First qualified lap with two claims pays 240 separately from checkpoints', () => {
    const s = createInitialState({ legacySingleSpellPhase: true }); chooseTurnOrder(s, () => 0);
    claim(s, 1); claim(s, 5);
    s.participants.rival.position = 19;
    const p = s.participants.player;
    p.position = 5; roll(s, 1); eq([p.crystals, p.checkpoints.A], [250, true], 'checkpoint A paid');
    endTurn(s, 'player'); roll(s, 1); endTurn(s, 'rival');
    p.position = 17; roll(s, 1); eq([p.crystals, p.checkpoints.B], [300, true], 'checkpoint B paid');
    endTurn(s, 'player'); roll(s, 1); endTurn(s, 'rival');
    p.position = 23; roll(s, 1);
    eq([p.crystals, p.lapsCompleted, p.checkpoints], [540, 1, { A: false, B: false }], 'qualified lap only');
  });
  function baseSetup(qualified) {
    const s = createInitialState(); chooseTurnOrder(s, () => 0);
    Object.assign(s.participants.player, { position: 23, checkpoints: { A: qualified, B: true } });
    return s;
  }
  check('Exact Base landing heals owned deployed creatures once, not opposing creatures', () => {
    const s = baseSetup(true);
    const merc = claim(s, 5, 'player', 1, 'card_16', 20), wall = claim(s, 8, 'player', 1, 'card_189', 40);
    const guard = claim(s, 7, 'player', 1, 'card_50', 20), enemy = claim(s, 3, 'rival', 1, 'card_16', 6);
    const hand = copy(), spent = copy(); s.participants.player.hand.push(hand); s.participants.player.spent.push(spent);
    roll(s, 1); assert(!stepMovement(s).ok, 'no repeat landing');
    eq([merc.health, wall.health, guard.health, enemy.health, merc.attack, wall.maxHealth, count(s, 'heal')], [28, 52, 28, 6, 40, 60, 1], 'only ordinary lap healing');
    assert(s.participants.player.hand[0] === hand && s.participants.player.spent[0] === spent, 'other zones untouched');
  });
  check('Healing caps at permanent Max Health and also processes on pass-through', () => {
    const s = baseSetup(true);
    const dwarf = claim(s, 3, 'player', 1, 'card_158', 49);
    const rat = claim(s, 4, 'player', 1, 'card_18', 5);
    rat.maxHealth = 14;
    roll(s, 2);
    eq([dwarf.health, dwarf.maxHealth, rat.health, rat.maxHealth, s.lastLanding.spaceId], [50, 50, 7, 14, 1], 'cap, floored healing and unchanged maximum');
  });
  check('Unqualified Base arrival cannot pay, increment laps or heal', () => {
    const s = baseSetup(false); const injured = claim(s, 3, 'player', 1, 'card_16', 20);
    roll(s, 1);
    eq([balances(s), s.participants.player.lapsCompleted, injured.health, count(s, 'heal')], [[200, 200], 0, 20, 0], 'no qualified effects');
  });
  check('Bankruptcy relocation is not an arrival; inactive debtor does not end the active turn', () => {
    const s = createInitialState(); chooseTurnOrder(s, () => 0); source(s, 200);
    const spent = claim(s, 5, 'player', 1, 'card_16', 6);
    s.participants.player.crystals = 0; s.participants.player.checkpoints = { A: true, B: true };
    roll(s, 1); release(s, 5);
    eq([s.participants.player.position, s.lastLanding.spaceId, s.participants.player.lapsCompleted, spent.health, count(s, 'income'), count(s, 'heal')], [0, 1, 0, 6, 0, 0], 'only direct relocation');
    const inactive = setup(200, 0, [5]);
    inactive.activeParticipant = 'rival'; inactive.turnIndex = 1; // Future inactive-debt path, no new gameplay source.
    inactive.boardActionUsed = true;
    const q = quote(inactive, 5), result = liquidateTerritory(inactive, 'player', q);
    assert(result.ok && !result.turnEnded, 'inactive recovery');
    eq([inactive.activeParticipant, inactive.boardActionUsed, inactive.phase, count(inactive, 'end')], ['rival', true, PHASES.LANDING, 0], 'active turn retained');
  });
  check('Release moves the exact creature to spent, preserves terrain, and is not destruction', () => {
    const s = createInitialState(); chooseTurnOrder(s, () => 0); source(s, 60);
    const creature = claim(s, 8, 'player', 3);
    const tile = s.territories[8]; tile.element = 'Water'; tile.status = 'fixture status';
    const p = s.participants.player, card = copy(); p.hand.push(card); p.crystals = 0;
    p.creaturesDestroyed = 4;
    roll(s, 1); release(s, 8);
    const all = Object.values(s.participants).flatMap(side => [...side.hand, ...side.drawPile, ...side.spent]);
    all.push(...Object.values(s.territories).flatMap(t => t.creature ? [t.creature.instance] : []));
    assert(p.spent[0] === creature.instance && p.hand[0] === card && all.filter(c => c === creature.instance).length === 1, 'same copy, only in spent');
    eq([tile.owner, tile.level, tile.creature, tile.element, tile.status, p.creaturesDestroyed, count(s, 'destroy')], [null, 1, null, 'Water', undefined, 4, 0], 'vacancy without destruction');
  });
  check('Successful liquidation preserves unused normal action and drops released eligibility', () => {
    const s = createInitialState(); chooseTurnOrder(s, () => 0);
    claim(s, 1); claim(s, 3); claim(s, 5, 'player', 3); source(s, 60, 'rival', 4);
    s.participants.player.crystals = 0; roll(s, 4);
    assert(!endTurn(s, 'player').ok && !checkSummonSite(s, 'player').ok && !checkCommandSite(s, 'player', 3).ok, 'normal actions blocked');
    release(s, 1); // 150 from two Fire, minus 60 toll leaves 90.
    eq([s.commandSpaces, s.phase, s.boardActionUsed], [[3], PHASES.LANDING, false], 'release is not the board action');
    assert(!checkCommandSite(s, 'player', 1).ok && checkCommandSite(s, 'player', 3).ok, 'only retained land eligible');
    assert(executeTerritoryCommand(s, 'player', { kind: 'move', spaceId: 3, target: 2 }, cardsById).ok, 'unused action can commit');
  });
  check('Restart invalidates old human quote and scheduled Rival release', () => {
    const h = harness({ cardsById }, [0, 0, 0.9, 0, 0]); h.game.start(); source(h.state, 60); claim(h.state, 5);
    h.state.participants.player.crystals = 0; assert(h.game.roll(), 'roll'); h.drain();
    assert(h.game.payToll(h.state.lastLanding), 'choose to pay');
    const old = h.game.previewRelease(5); assert(old.ok, 'pending human quote');
    h.game.start(); source(h.state, 60, 'player'); claim(h.state, 5, 'rival'); h.state.participants.rival.crystals = 0;
    assert(!h.game.confirmRelease(old), 'prior match quote rejected');
    h.queue.shift()(); h.queue.shift()(); assert(h.queue.length === 1, 'Rival release queued');
    h.game.start(); const fresh = h.state, before = JSON.stringify(fresh); h.drain();
    eq(JSON.stringify(fresh), before, 'queued release cannot affect fresh match');
    eq([fresh.tollObligation, balances(fresh)], [null, [200, 200]], 'fresh debt and wallet');
  });
  check('Both turn orders: draw, movement, summons, toll, checkpoint, chains, command and renewal', () => {
    const options = { decksById, shuffleRng: () => 0.9999 };
    for (const [first, second, coin] of [['player', 'rival', 0], ['rival', 'player', 0.9]]) {
      const s = createInitialState({ legacySingleSpellPhase: true });
      dealOpeningHands(s, decksById, options.shuffleRng); chooseTurnOrder(s, () => coin, options);
      const actor = s.participants[first], other = s.participants[second];
      const end = id => assert(endTurn(s, id, options).ok, 'turn handoff');
      function summonRat(spaceId) {
        let rat = actor.hand.find(c => c.cardId === 'card_18');
        if (!rat) {
          const index = actor.drawPile.findIndex(c => c.cardId === 'card_18');
          rat = actor.drawPile[index]; [actor.hand[0], actor.drawPile[index]] = [rat, actor.hand[0]];
        }
        assert(summonCreature(s, first, rat.instanceId, cardsById).ok && s.territories[spaceId].creature.instance === rat, 'legal exact-instance summon');
      }
      eq([s.turnOrder, actor.hand.length, other.hand.length], [[first, second], 5, 4], 'coin and normal first draw');
      roll(s, 1, options); summonRat(1); end(first);
      roll(s, 1, options); eq([actor.crystals, other.crystals, s.tollObligation.paid], [220, 180, 20], 'ordinary toll'); end(second);
      roll(s, 4, options); summonRat(5); end(first);
      roll(s, 5, options); eq([other.position, other.crystals], [6, 230], 'checkpoint income separate'); end(second);
      roll(s, 1, options); eq([actor.position, actor.crystals], [6, 270], 'first actor checkpoint');
      assert(executeTerritoryCommand(s, first, { kind: 'improve', spaceId: 1, target: 2 }, cardsById).ok, 'upgrade via checkpoint');
      eq([deriveEconomy(s).territories[1].value, deriveEconomy(s).territories[1].toll, actor.crystals], [300, 90, 170], 'chain reprices');
      actor.hand.push(actor.drawPile.pop()); actor.spent.push(...actor.drawPile.splice(0));
      eq(actor.hand.length, 6, 'ready for overflow');
      end(first);
      assert(other.hand.length === 7 && discardCard(s, second, other.hand.at(-1).instanceId, s.pendingDiscard.drawId).ok, 'other participant resolves overflow');
      roll(s, 1, options); end(second);
      eq([actor.hand.length, actor.drawPile.length, s.phase], [7, 49, PHASES.DRAW], 'renew on normal draw');
      const last = actor.hand.at(-1); assert(discardCard(s, first, last.instanceId, s.pendingDiscard.drawId).ok, 'mandatory discard');
      eq([actor.hand.length, actor.spent.at(-1) === last, s.phase], [6, true, PHASES.SPELL], 'normal Spell phase resumes');
    }
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  const item = document.createElement('li'); item.textContent = 'Not run — Live desktop usability (manual checklist below).'; results.append(item);
  finish('Case R requires manual verification.');
}).catch(fail);
