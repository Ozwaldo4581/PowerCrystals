import { MAP } from './config.js';
import { createInitialState, totalPower } from './state.js';
import { chooseTurnOrder, commitRoll, stepMovement, traverse, PHASES, createSession } from './pre-spell-fixtures.js';
import { commitExchange, stepMovement as stepWithExchange } from './rules.js';
import { renderBoard, renderInspector, renderLog, renderStatus, renderTurn } from './ui.js';

import { createCheckReport } from './check-report.js';

const { equal, check, finish } = createCheckReport();

function harness(values, view = () => {}) {
  let state;
  let reads = 0;
  let now = 0;
  const queue = [];
  const game = createSession({
    render(next) { state = next; view(next, game.inspect); },
    rng() {
      if (reads >= values.length) throw new Error('Unexpected random sample');
      return values[reads++];
    },
    schedule(fn, delay) { queue.push({ fn, at: now + delay }); },
  });
  function nextTask() {
    queue.sort((a, b) => a.at - b.at);
    const next = queue.shift();
    if (!next) throw new Error('No scheduled callback');
    now = next.at;
    next.fn();
    if (state.exchangeVisit?.actor === 'player') equal(game.tradeAtExchange(state.exchangeVisit, null), true, 'pass at Exchange');
  }
  return {
    game,
    nextTask,
    get state() { return state; },
    get reads() { return reads; },
    drain() {
      let budget = 100;
      while (queue.length) {
        if (--budget === 0) throw new Error('Callbacks did not settle');
        nextTask();
      }
    },
  };
}

function participant(state, id = 'player') {
  const p = state.participants[id];
  return [p.position, p.crystals, p.lapsCompleted, p.checkpoints.A, p.checkpoints.B];
}

function fresh(state, active) {
  for (const id of ['player', 'rival']) {
    equal(participant(state, id), [0, 200, 0, false, false], id);
    equal(totalPower(state, id), 200, `${id} Total Power`);
  }
  equal([state.activeParticipant, state.round, state.phase, state.lastRoll, state.movement], [active, 1, PHASES.SPELL, null, null], 'fresh turn');
  equal(state.log.map(e => e.kind), ['system', 'turn'], 'fresh log');
  equal(state.selectedSpaceId, null, 'fresh inspector');
}

function lapRun(expected) {
  // Each human roll is a six. Rival uses its normal scheduled turn with a one.
  const h = harness([0, ...expected.flatMap(() => [0.99, 0])]);
  h.game.start();
  expected.forEach((snapshot, i) => {
    equal(h.game.roll(), true, 'legal Player Roll');
    h.drain();
    equal(participant(h.state), snapshot, `Player landing ${i + 1}`);
    equal(totalPower(h.state, 'player'), snapshot[1], 'Total Power');
    equal(h.state.lastRoll.value, 6, 'committed die');
    equal(h.game.end(), true, 'legal End Turn');
    h.drain();
    equal(h.state.round, i + 2, 'round after Rival completes');
  });
}

const firstLap = [[6, 250, 0, true, false], [12, 250, 0, true, false], [18, 300, 0, true, true], [0, 500, 1, false, false]];
const secondLap = [[6, 550, 1, true, false], [12, 550, 1, true, false], [18, 600, 1, true, true], [0, 820, 2, false, false]];

function isolated(id, position, crystals, A, B) {
  const state = createInitialState();
  chooseTurnOrder(state, () => id === 'player' ? 0 : 0.5);
  Object.assign(state.participants[id], { position, crystals, checkpoints: { A, B } });
  return state;
}

check('1. Exact board and clockwise route', () => {
  const types = 'base fire water earth air fire checkpointA water earth air fire water exchange earth air fire water earth checkpointB air fire water earth air'.split(' ');
  const coords = Array.from({ length: 24 }, (_, i) => i < 6 ? [0, i] : i < 12 ? [i - 6, 6] : i < 18 ? [6, 18 - i] : [24 - i, 0]);
  equal(MAP.gridSize, 7, 'grid size');
  equal(MAP.spaces.map(({ id, row, col, type }) => [id, row, col, type]), coords.map(([r, c], i) => [i, r, c, types[i]]), 'exact IDs, coordinates and types');
  for (const element of ['fire', 'water', 'earth', 'air']) equal(MAP.spaces.filter(s => s.type === element).length, 5, element);
  equal(traverse(0, 24), Array.from({ length: 24 }, (_, i) => (i + 1) % 24), 'full circuit');
});

check('2. Fresh setup, before any queued Rival action', () => {
  const h = harness([0.5]); h.game.start();
  fresh(h.state, 'rival');
  equal(h.reads, 1, 'coin flip only');
});

check('Coin threshold, fixed order and six equal-width die buckets', () => {
  for (const [coin, first] of [[0, 'player'], [0.5 - Number.EPSILON, 'player'], [0.5, 'rival'], [1 - Number.EPSILON, 'rival']]) {
    const state = createInitialState();
    let reads = 0;
    const rng = () => { reads++; return coin; };
    chooseTurnOrder(state, rng);
    chooseTurnOrder(state, rng);
    equal([state.activeParticipant, reads], [first, 1], 'one coin sample at the half boundary');
  }
  for (let face = 1; face <= 6; face++) {
    for (const sample of [(face - 1) / 6 + Number.EPSILON, face / 6 - Number.EPSILON]) {
      const state = isolated('player', 0, 200, false, false);
      let reads = 0;
      const roll = commitRoll(state, 'player', () => { reads++; return sample; });
      equal([roll.value, roll.path.length, reads], [face, face, 1], 'one die sample and one edge per pip');
    }
  }
});

check('3. First lap: 250 → 250 → 300 → 500', () => lapRun(firstLap));
check('4. Second lap: 820 with two laps', () => lapRun([...firstLap, ...secondLap]));

check('5. Both checkpoints pay on first arrival only', () => {
  for (const [id, key] of [[6, 'A'], [18, 'B']]) {
    for (const marked of [false, true]) {
      const state = isolated('player', id - 1, 200, false, false);
      state.participants.player.checkpoints[key] = marked;
      equal(commitRoll(state, 'player', () => 0).value, 1, 'die');
      equal(stepMovement(state).done, true, 'landing');
      equal(stepMovement(state).ok, false, 'no extra arrival');
      equal(participant(state), [id, marked ? 200 : 250, 0, key === 'A', key === 'B'], 'wallet and marker');
      equal(state.log.filter(e => e.kind === 'income').length, marked ? 0 : 1, 'number of payments');
    }
  }
});

check('6. Unqualified Base keeps incomplete markers', () => {
  const state = isolated('player', 23, 200, true, false);
  commitRoll(state, 'player', () => 0);
  stepMovement(state);
  equal(participant(state), [0, 200, 0, true, false], 'unqualified Base');
});

check('7. Eight-edge wrap settles Base before the new Checkpoint A', () => {
  const state = isolated('player', 23, 300, true, true);
  const path = traverse(23, 8);
  equal(path, [0, 1, 2, 3, 4, 5, 6, 7], 'ordered entries');
  // Isolated traversal fixture. Normal Roll still uses the 1–6 die.
  state.movement = { participant: 'player', path, index: 0 };
  stepMovement(state);
  equal(participant(state), [0, 500, 1, false, false], 'after Base');
  while (state.movement) stepMovement(state);
  equal(participant(state), [7, 550, 1, true, false], 'after path');
  equal(state.log.filter(e => e.kind === 'income').map(e => e.text.match(/\+\d+/)?.[0]), ['+200', '+50'], 'payments in order');
});

check('8. Player and Rival checkpoint wallets and markers are isolated', () => {
  for (const [actor, other] of [['player', 'rival'], ['rival', 'player']]) {
    const state = isolated(actor, 5, 200, false, false);
    commitRoll(state, actor, () => 0.2);
    while (state.movement) stepMovement(state);
    equal(participant(state, actor), [7, 250, 0, true, false], 'passes A');
    equal(participant(state, other), [0, 200, 0, false, false], 'other participant');
  }
});

check('9. Both coin outcomes, automatic Rival and round boundary', () => {
  for (const coin of [0, 0.5]) {
    const h = harness([coin, 0, 0, ...(coin === 0.5 ? [0] : [])]);
    h.game.start();
    const rivalFirst = coin === 0.5;
    equal(h.state.turnOrder, rivalFirst ? ['rival', 'player'] : ['player', 'rival'], 'fixed order');
    h.drain();
    equal([h.state.activeParticipant, h.state.round, h.reads], ['player', 1, rivalFirst ? 2 : 1], 'awaits human');
    h.game.roll(); h.drain(); h.game.end();
    equal([h.state.activeParticipant, h.state.round], ['rival', rivalFirst ? 2 : 1], 'round at Player end');
    h.drain();
    equal([h.state.activeParticipant, h.state.round], ['player', 2], 'round after Rival');
    equal(h.state.log.filter(e => e.kind === 'end' && e.text.startsWith('Rival')).length, rivalFirst ? 2 : 1, 'Rival completed turns');
  }
});

check('10. Duplicate actions and rendering do not resample, move or pay', () => {
  const [board, inspector, status, turn, log] = Array.from({ length: 5 }, () => document.createElement('div'));
  const h = harness([0, 0.99], (state, inspect) => {
    const before = JSON.stringify(state);
    renderBoard(board, state, inspect); renderInspector(inspector, state);
    renderStatus(status, state); renderTurn(turn, state); renderLog(log, state);
    equal(JSON.stringify(state), before, 'render purity');
  });
  h.game.start();
  equal(h.game.roll(), true, 'first roll');
  equal(h.game.roll(), false, 'duplicate roll');
  equal(h.game.end(), false, 'End Turn during movement');
  board.querySelector('[data-space-id="6"]').click();
  equal([h.state.selectedSpaceId, ...participant(h.state)], [6, 0, 200, 0, false, false], 'inspection during movement');
  h.drain();
  equal(participant(h.state), [6, 250, 0, true, false], 'only committed move');
  equal(h.game.roll(), false, 'roll at landing');
  equal(h.game.end(), true, 'first legal End Turn');
  equal(h.game.end(), false, 'duplicate End Turn');
  equal([h.reads, h.state.activeParticipant, h.state.round], [2, 'rival', 1], 'one roll and one transition');
});

check('11. Restart discards stale movement and Rival timers', () => {
  const moving = harness([0, 0.99, 0]);
  moving.game.start(); moving.game.roll(); moving.nextTask();
  equal(participant(moving.state)[0], 1, 'mid-move position');
  moving.game.start(); moving.drain();
  fresh(moving.state, 'player');
  equal(moving.reads, 3, 'no stale movement randomness');

  const rival = harness([0.5, 0, 0.5, 0]);
  rival.game.start(); rival.game.start(); rival.drain();
  fresh(rival.state, 'player');
  equal(rival.reads, 2, 'stale Rival roll did not sample');
  rival.game.start(); rival.drain();
  equal([rival.state.activeParticipant, rival.state.round, rival.reads], ['player', 1, 4], 'new Rival takes exactly one turn');
  equal(participant(rival.state, 'rival'), [1, 200, 0, false, false], 'new Rival moves');
});

check('12. Exchange landing renders both tokens and choosing Pass grants no income', () => {
  const state = isolated('player', 11, 250, true, false);
  state.participants.rival.position = 12;
  commitRoll(state, 'player', () => 0);
  const { exchangeVisit } = stepWithExchange(state);
  equal(exchangeVisit?.actor, 'player', 'only the moving participant can trade');
  equal(commitExchange(state, 'player', exchangeVisit, null).ok, true, 'pass');
  equal(stepWithExchange(state).done, true, 'finish the same landing');
  equal(participant(state), [12, 250, 0, true, false], 'Player at Exchange');
  equal(participant(state, 'rival'), [12, 200, 0, false, false], 'Rival at Exchange');
  equal(state.phase, PHASES.LANDING, 'usual landing phase');
  equal(state.log.filter(e => e.kind === 'income').length, 0, 'no payout');
  const board = document.createElement('div');
  renderBoard(board, state, () => {});
  equal([...board.querySelectorAll('[data-space-id="12"] .token')].map(el => el.title), ['Player', 'Rival'], 'both token nodes on Exchange');
});

finish('Desktop usability and live preview interaction require manual verification.');
