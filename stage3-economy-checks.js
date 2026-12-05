import { loadFixedDecks } from './fixed-decks.js';
import { deriveEconomy } from './economy.js';
import { expandRecipe } from './opening-deal.js';
import { createInitialState, totalPower } from './state.js';
import { chooseTurnOrder, commitRoll, stepMovement, endTurn, checkSummon, canDiscard, lapPayment, ownedTerritoryCount, payLandingToll, PHASES,
  createSession, deferRivalForceBolts } from './pre-spell-fixtures.js';
import { renderStatus, renderInspector, renderTurn } from './ui.js';

import { createCheckReport } from './check-report.js';

const { assert, equal, check, finish, fail } = createCheckReport();
const FIRE = [1, 5, 10, 15, 20];
const wallet = s => ['player', 'rival'].map(id => s.participants[id].crystals);
const tollLogs = s => s.log.filter(e => e.kind === 'toll');
const row = (node, label) => [...node.querySelectorAll('.row')].find(el => el.firstElementChild.textContent === label)?.lastElementChild.textContent;
function claim(state, ids, owner = 'player', level = 1) {
  const copies = expandRecipe({ card_16: ids.length }); // Neutral creature on elemental land.
  ids.forEach((id, i) => Object.assign(state.territories[id], {
    owner, level, creature: { instance: copies[i], attack: 40, health: 40, maxHealth: 40 },
  }));
}
const values = (state, ids) => {
  const { territories } = deriveEconomy(state);
  return ids.map(id => [territories[id].value, territories[id].toll]);
};
function move(s, steps) {
  equal(commitRoll(s, s.activeParticipant, () => (steps - 0.5) / 6).value, steps, 'die');
  while (s.movement) {
    const step = stepMovement(s);
    assert(step.ok, 'movement advances');
    if (step.decision) assert(payLandingToll(s, step.decision.visitor, step.decision).ok, 'choose to pay the toll');
  }
}
function harness(reference, samples) {
  const queue = [];
  let state;
  const game = createSession({ ...reference,
    rng() { assert(samples.length, 'unexpected coin or roll'); return samples.shift(); },
    shuffleRng: () => 0.9999,
    schedule(fn) { queue.push(fn); },
    render(s) { state = s; },
  });
  return { game, queue, get state() { return state; }, drain() {
    for (let budget = 80; queue.length; queue.shift()()) assert(--budget > 0, 'timers did not settle');
  } };
}

function run(reference) {
  const multipliers = [10, 15, 18, 20, 22];
  const unchained = [100, 200, 400, 800, 1600];
  const rates = [20, 30, 40, 60, 80];
  for (let level = 1; level <= 5; level++) for (let n = 1; n <= 5; n++) {
    check(`Matrix · level ${level} / chain ${n}`, () => {
      const s = createInitialState();
      const ids = FIRE.slice(0, n);
      claim(s, ids, 'player', level);
      const base = unchained[level - 1];
      const multiplier = multipliers[n - 1];
      const rate = rates[level - 1];
      const value = Math.floor(base * multiplier / 10);
      const toll = Math.floor(value * rate / 100);
      const economy = deriveEconomy(s);
      for (const id of ids) equal(economy.territories[id], {
        owner: 'player', chainSize: n, multiplierTenths: multiplier, unchainedValue: base, value, tollPercent: rate, toll,
      }, `space ${id}`);
      equal(totalPower(s, 'player'), 200 + n * value, 'Total Power');
    });
  }
  for (const [label, n, value, toll] of [['A', 1, 100, 20], ['B', 2, 150, 30], ['C', 3, 180, 36]]) {
    check(`${label}. ${n} level-1 Fire claim(s): ${value} value / ${toll} toll each`, () => {
      const s = createInitialState();
      const ids = FIRE.slice(0, n);
      claim(s, ids);
      equal(values(s, ids), ids.map(() => [value, toll]), 'value and toll for every space');
    });
  }
  check('D. Opponent Fire does not count toward the Player chain', () => {
    const s = createInitialState();
    claim(s, FIRE.slice(0, 2));
    claim(s, [FIRE[2]], 'rival');
    const { participants } = deriveEconomy(s);
    equal([participants.player.chains.Fire, participants.rival.chains.Fire], [2, 1], 'independent counts');
    equal(values(s, FIRE.slice(0, 3)), [[150, 30], [150, 30], [100, 20]], 'independent values');
  });
  check('E. Five level-5 Fire claims are worth 3520 each and charge 2816', () => {
    const s = createInitialState();
    claim(s, FIRE, 'player', 5);
    equal(deriveEconomy(s).territories[1].multiplierTenths, 22, '×2.2');
    equal(values(s, FIRE), FIRE.map(() => [3520, 2816]), 'level-5 values');
  });
  check('F. Six same-element claims cap at ×2.2 but still count as six', () => {
    const s = createInitialState();
    s.territories[2].element = 'Fire'; // Fixture only: the shipped map has five of each.
    claim(s, [...FIRE, 2], 'player', 5);
    const { territories, participants } = deriveEconomy(s);
    equal([participants.player.chains.Fire, territories[2].chainSize, territories[2].multiplierTenths, territories[2].value],
      [6, 6, 22, 3520], 'uncapped count and capped value');
    equal(lapPayment(1, ownedTerritoryCount(s, 'player')), 320, 'lap income uses actual count');
  });
  check('G. Removing a claim drops the remaining value and toll without compounding', () => {
    const s = createInitialState();
    claim(s, [1, 5]);
    equal(values(s, [1]), [[150, 30]], 'before removal');
    Object.assign(s.territories[5], { creature: null, owner: null, level: 1 });
    equal(values(s, [1]), [[100, 20]], 'after removal');
    equal(deriveEconomy(s).territories[5], undefined, 'vacancy has no valuation or toll');
    s.territories[1].level = 2;
    equal(values(s, [1]), [[200, 60]], 'derived immediately from changed level');
    claim(s, [5]);
    equal(values(s, [1, 5]), [[300, 90], [150, 30]], 'unchained bases used for different levels');
    s.territories[5].element = 'Water'; // Fixture only.
    equal(values(s, [1, 5]), [[200, 60], [100, 20]], 'derived immediately from changed terrain');
    for (const terrain of ['Neutral', 'Fire/Water']) {
      s.territories[5].element = terrain;
      const { participants, territories } = deriveEconomy(s);
      equal([territories[5].chainSize, territories[5].multiplierTenths, territories[5].value, participants.player.chains.Fire],
        [0, 10, 100, 1], 'unrecognized terrain contributes land but does not chain');
    }
  });
  check('H. 160 wallet + 100 land = 260 Total Power, displayed separately', () => {
    const s = createInitialState();
    s.participants.player.crystals = 160;
    claim(s, [1]);
    equal(totalPower(s, 'player'), 260, 'Power');
    const status = document.createElement('div');
    renderStatus(status, s);
    const p = status.querySelector('.pcard');
    equal(['Wallet', 'Owned land value', 'Total Power'].map(label => row(p, label)), ['160 crystals', '100', '260 / 5,000'], 'wallet / land / Power toward the target');
    equal([...p.querySelectorAll('.chain-counts span')].map(el => el.textContent), ['Fire 1', 'Water 0', 'Earth 0', 'Air 0'], 'chain counts');
  });
  check('I. Landing transfers 30 in full without consuming the board action', () => {
    const s = createInitialState();
    claim(s, [1, 5], 'rival');
    chooseTurnOrder(s, () => 0);
    move(s, 1);
    equal(wallet(s), [170, 230], 'wallets after payment');
    equal([totalPower(s, 'player'), totalPower(s, 'rival')], [170, 530], 'updated Power for both');
    equal([s.phase, s.boardActionUsed, s.tollObligation.status], [PHASES.LANDING, false, 'paid'], 'normal landing continues');
    equal(tollLogs(s).map(e => e.text), ['Player paid Rival 30 crystals in toll at space 1 (Fire).'], 'one named payment log');
  });
  check('J. Passing enemy land or landing on friendly, vacant or special space creates no toll', () => {
    for (const [steps, friendly] of [[2, false], [2, true], [6, false]]) {
      const s = createInitialState();
      claim(s, [1, 5], 'rival');
      if (friendly) claim(s, [2]);
      chooseTurnOrder(s, () => 0);
      move(s, steps);
      equal([wallet(s), s.tollObligation, tollLogs(s).length], [[steps === 6 ? 250 : 200, 200], null, 0], 'only a qualifying checkpoint can pay');
    }
  });
  check('K. Duplicate callbacks, roll and end clicks, and inspection cannot replay a toll', () => {
    const h = harness(reference, [0, 0]);
    h.game.start();
    const s = h.state;
    claim(s, [1, 5], 'rival');
    assert(h.game.roll() && !h.game.roll(), 'one roll accepted');
    const callback = h.queue.shift();
    callback(); callback();
    assert(h.game.payToll(s.lastLanding) && !h.game.payToll(s.lastLanding), 'choose payment once');
    const obligation = s.tollObligation;
    equal(obligation.landingId, s.lastLanding.id, 'unique obligation tied to landing');
    assert(!stepMovement(s).ok && !h.game.roll(), 'landing no longer has a movement to replay');
    const inspector = document.createElement('div');
    const before = JSON.stringify({ ...s, selectedSpaceId: null });
    for (const spaceId of [1, 2, 1]) {
      h.game.inspect(spaceId);
      renderInspector(inspector, s, reference.cardsById);
      equal(row(inspector, 'Current toll'), spaceId === 1 ? '30 crystals' : undefined, 'inspector current toll only for owned');
    }
    equal(JSON.stringify({ ...s, selectedSpaceId: null }), before, 'inspection and rendering are pure');
    assert(h.game.end() && !h.game.end(), 'one turn handoff');
    equal([wallet(s), tollLogs(s).length, s.tollObligation === obligation], [[170, 230], 1, true], 'one toll only');
  });
  check('L. 10 crystals against a 30 toll freezes an exact pending obligation for either visitor', () => {
    for (const debtor of ['player', 'rival']) {
      const creditor = debtor === 'player' ? 'rival' : 'player';
      const h = harness(reference, [debtor === 'player' ? 0 : 0.5, 0]);
      h.game.start();
      const s = h.state;
      claim(s, [1, 5], creditor);
      claim(s, [8], debtor);
      s.participants[debtor].crystals = 10;
      if (debtor === 'player') assert(h.game.roll(), 'Player roll');
      else h.queue.shift()(); // Rival rolls.
      h.queue.shift()(); // Landing hop; leave any scheduled Rival release untouched.
      if (debtor === 'player') assert(h.game.payToll(s.lastLanding), 'Player chooses to pay');
      const debt = s.tollObligation;
      const landingId = s.lastLanding.id;
      equal(debt, {
        id: `toll-${landingId}`, kind: 'toll', debtor, creditor, amount: 30, paid: 10, remaining: 20, status: 'pending',
        source: { name: 'Landing toll', controller: creditor, spaceId: 1 }, sourceName: 'Landing toll',
        trigger: { kind: 'landing', landingId, spaceId: 1 },
        continuation: { kind: 'landing', phase: PHASES.LANDING }, resumePhase: PHASES.LANDING, spaceId: 1, landingId,
      }, 'exact obligation');
      assert([debt, debt.source, debt.trigger, debt.continuation].every(Object.isFrozen), 'obligation and provenance are immutable');
      equal([s.phase, s.activeParticipant, s.round, s.movement, tollLogs(s).length], [PHASES.PENDING_DEBT, debtor, 1, null, 0], 'turn blocked before full payment');
      equal([s.participants[debtor].crystals, s.participants[creditor].crystals], [0, 210], 'cash applied without negative balance');
      const before = JSON.stringify(s);
      assert(!h.game.roll() && !h.game.end() && !endTurn(s, debtor).ok && !stepMovement(s).ok &&
        !canDiscard(s, debtor, '', '') && !checkSummon(s, debtor, '', reference.cardsById).ok, 'ordinary actions blocked');
      equal(JSON.stringify(s), before, 'blocked calls do not mutate');
      Object.assign(s.territories[5], { creature: null, owner: null });
      equal([deriveEconomy(s).territories[1].toll, s.tollObligation.amount], [20, 30], 'quoted debt outlives fixture valuation change');
      const turn = document.createElement('div');
      renderTurn(turn, s);
      equal(['Original toll', 'Already paid', 'Remaining debt'].map(label => row(turn, label)), ['30 crystals', '10 crystals', '20 crystals'], 'debt HUD');
    }
  });
  check('M. First qualified Base payment with two claims is 240', () => {
    const s = createInitialState();
    claim(s, [1, 5]);
    chooseTurnOrder(s, () => 0);
    Object.assign(s.participants.player, { position: 23, checkpoints: { A: true, B: true } });
    move(s, 1);
    equal([wallet(s), s.participants.player.lapsCompleted, s.participants.player.checkpoints], [[440, 200], 1, { A: false, B: false }], 'Base income and marker reset');
  });
  check('N. Restart clears ownership and debt, and discards stale queued callbacks', () => {
    const h = harness(reference, [0, 0, 0.5, 0]);
    h.game.start();
    claim(h.state, [1, 5], 'rival');
    claim(h.state, [8]);
    h.state.participants.player.crystals = 10;
    assert(h.game.roll(), 'roll into debt'); h.drain();
    assert(h.game.payToll(h.state.lastLanding), 'choose to pay');
    assert(h.state.tollObligation?.status === 'pending', 'pending prior session');
    const landing = h.state.lastLanding.id;
    h.game.start(); // Rival-first callback remains queued in the test scheduler.
    equal(h.queue.length, 1, 'queued Rival action');
    h.game.start();
    const s = h.state;
    const before = JSON.stringify(s);
    h.drain();
    equal(JSON.stringify(s), before, 'old callbacks cannot mutate fresh state');
    equal([s.lastLanding, s.tollObligation, wallet(s), Object.keys(deriveEconomy(s).territories).length], [null, null, [200, 200], 0], 'clean economy');
    for (const p of Object.values(deriveEconomy(s).participants)) equal(Object.values(p.chains), [0, 0, 0, 0], 'cleared counts');
    move(s, 1);
    assert(s.lastLanding.id > landing, 'fresh landing identity cannot collide');
  });
  check('O. Normal summon, Rival turns, hand limit and full renewal still work together', () => {
    const h = harness(reference, Array(9).fill(0));
    h.game.start();
    const s = h.state;
    deferRivalForceBolts(s);
    const p = s.participants.player;
    equal([p.hand.length, p.drawPile.length], [5, 45], 'opening plus normal draw');
    const ratIndex = p.drawPile.findIndex(c => c.cardId === 'card_18');
    const rat = p.drawPile[ratIndex];
    [p.hand[0], p.drawPile[ratIndex]] = [rat, p.hand[0]]; // Preserve the recipe and instance count.
    const roll = () => { assert(h.game.roll(), 'normal roll'); h.drain(); };
    const handoff = () => { assert(h.game.end(), 'normal End Turn'); h.drain(); };
    const discard = copy => {
      assert(!h.game.roll(), 'movement blocked at seven cards');
      h.game.inspectCard(copy.instanceId);
      assert(h.game.confirmDiscard(copy.instanceId, s.pendingDiscard.drawId), 'mandatory discard');
    };
    roll(); h.game.inspectCard(rat.instanceId);
    assert(h.game.summon(rat.instanceId, 1), 'Rat summoned');
    handoff();
    equal([p.hand.length, s.round, s.participants.rival.position, s.participants.rival.crystals], [5, 2, 1, 180], 'Rival paid and handed back');
    roll(); handoff();
    equal(p.hand.length, 6, 'normal draw to limit');
    p.spent.push(...p.drawPile.splice(0, p.drawPile.length - 1));
    roll(); handoff();
    equal([p.hand.length, p.drawPile.length], [7, 0], 'last draw does not refill');
    discard(p.hand.at(-1));
    const six = p.hand.slice();
    roll(); handoff();
    equal([p.hand.length, p.drawPile.length], [7, 49], 'next normal draw renews all 50');
    assert(six.every((copy, slot) => p.hand[slot] === copy) && s.territories[1].creature.instance === rat, 'old instances retained');
    discard(p.hand.at(-1));
    equal([p.hand.length, p.drawPile.length, s.phase], [6, 49, PHASES.SPELL], 'normal Play resumes in Spell');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Live layout requires a separate browser check.');
}).catch(fail);
