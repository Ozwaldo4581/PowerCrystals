import { createCheckReport } from './check-report.js';
import { createDiceRollView, FLIP_DELAYS } from './dice-roll-view.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { makeMovementStatus } from './movement-status.js';
import { PHASES } from './rules.js';
import { createSession } from './session.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const variants = [
  { source: 'normal', faces: [1, 2, 3, 4, 5, 6], value: 4 },
  { source: 'sprint', cardId: 'card_384', faces: [6, 7, 8], value: 7 },
  { source: 'drag', cardId: 'card_453', faces: [1, 2, 3], value: 2 },
  { source: 'roll-one', cardId: 'card_389', faces: [1], value: 1 },
  { source: 'roll-two', cardId: 'card_390', faces: [2], value: 2 },
  { source: 'roll-three', cardId: 'card_391', faces: [3], value: 3 },
  { source: 'roll-five', cardId: 'card_372', faces: [5], value: 5, lasting: true },
  { source: 'roll-six', cardId: 'card_392', faces: [6], value: 6 },
  { source: 'roll-eight', cardId: 'card_393', faces: [8], value: 8 },
];

function run({ cardsById }) {
  function withRoll(actor, roll, options, test) {
    const frames = [], turns = [];
    let state, rngCalls = 0, renders = 0;
    const fastRival = () => Boolean(options.fast);
    const view = createDiceRollView(cardsById, {
      fastRival, reducedMotion: () => Boolean(options.reduce),
      schedule(fn, ms) { frames.push({ fn, ms }); return fn; },
      cancel() { /* Allow delivery of stale timers to exercise reset guards. */ },
    });
    const dialog = document.getElementById('dice-roll-dialog');
    let resume;
    const game = createSession({ cardsById, fastRival,
      rollView: { play(roll, onDone) { resume = onDone; view.play(roll, onDone); }, reset: view.reset },
      schedule(fn) { turns.push(fn); },
      rng: () => rngCalls++ === 0 ? (actor === 'player' ? 0 : .9) : .51,
      render(s) { state = s; renders++; },
    });
    try {
      game.start();
      const status = roll.cardId ? makeMovementStatus(roll.source, roll.cardId, actor, actor, 1, PHASES.SPELL) : null;
      state.participants[actor].statuses = status ? [status] : [];
      if (actor === 'player') assert(game.passSpell() && game.roll(), 'Player commits a legal roll');
      else turns.shift()();
      test({ game, dialog, frames, turns, status, get state() { return state; }, get renders() { return renders; },
        get rngCalls() { return rngCalls; }, get number() { return Number(dialog.querySelector('.dice-face span').textContent); },
        resume: () => resume() });
    } finally {
      game.stop();
      dialog.remove();
    }
  }

  for (const actor of ['player', 'rival']) for (const roll of variants) {
    const card = cardsById[roll.cardId];
    check(`${actor} · ${card?.name ?? 'Normal roll'} gates movement until the result`, () => withRoll(actor, roll, {}, t => {
      const { dialog, frames, turns, state, game } = t;
      const fixed = roll.faces.length === 1;
      const commitRenders = t.renders;
      equal([dialog.open, dialog.dataset.participant, dialog.querySelector('h2').textContent],
        [true, actor, `${state.participants[actor].name} rolling`], 'modal opens promptly with the right participant');
      const cancel = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(cancel);
      assert(cancel.defaultPrevented && dialog.open, 'Escape cannot dismiss an in-flight roll');
      equal([dialog.querySelector('.dice-card').textContent, dialog.querySelector('#dice-roll-effect').textContent],
        [card?.name ?? '', card?.printedText ?? 'Normal roll'], 'modifier copy uses the card definition, including consumed fixed spells');
      equal([state.lastRoll, state.movement.path.length, state.movement.index, state.participants[actor].statuses, t.rngCalls],
        [{ participant: actor, value: roll.value, source: roll.source }, roll.value, 0, t.status && (!fixed || roll.lasting) ? [t.status] : [], fixed ? 1 : 2],
        'one authoritative result and route; only random rolls sample the die RNG');
      assert(!game.roll() && !game.end() && !game.pauseForMenu() && !game.requestConcession(), 'no duplicate roll or turn/menu interruption');

      const faces = new Set();
      const delays = [];
      while (dialog.dataset.stage === 'rolling' && delays.length < 20) {
        faces.add(t.number);
        equal([state.participants[actor].position, state.movement.index, turns.length, t.renders, t.rngCalls],
          [0, 0, 0, commitRenders, 2], 'a preview never moves, rerenders the board, or samples RNG');
        const { fn, ms } = frames.shift();
        delays.push(ms);
        fn();
      }
      if (fixed) equal(delays.length, 0, 'fixed result skips cycling');
      else {
        equal([...faces].sort(), roll.faces, 'all and only eligible faces appear');
        const duration = delays.reduce((sum, delay) => sum + delay, 0);
        assert(duration >= 1000 && duration <= 1500 && delays.every((ms, i) => !i || ms > delays[i - 1]), 'cycling decelerates over 1–1.5 seconds');
      }
      equal([dialog.open, dialog.dataset.stage, t.number, state.participants[actor].position, turns.length],
        [true, 'result', roll.value, 0, 0], 'committed result holds before movement');
      const dismiss = frames.shift();
      equal(dismiss.ms, 1440, 'standard pulse plus one extra second of result visibility');
      dismiss.fn(); dismiss.fn(); t.resume();
      equal([dialog.open, frames.length, turns.length], [false, 0, 1], 'auto-dismiss releases exactly one queued first hop');
      turns.shift()();
      equal([state.participants[actor].position, state.log.filter(e => e.kind === 'roll').length, t.rngCalls],
        [1, 1, fixed ? 1 : 2], 'movement begins once with no second roll');
    }));
  }

  check('Fast Rival shortens Rival playback without changing Player cadence', () => {
    function timing(actor, fast) {
      let duration;
      withRoll(actor, variants[0], { fast }, ({ frames }) => {
        duration = 0;
        while (frames.length) { const { fn, ms } = frames.shift(); duration += ms; fn(); }
      });
      return duration;
    }
    assert(timing('rival', true) < timing('rival', false), 'Rival roll and result interval are shorter');
    equal(timing('player', true), timing('player', false), 'Player cadence stays the same');
  });

  check('Reduced motion shows a static committed result for either participant', () => {
    for (const actor of ['player', 'rival']) withRoll(actor, variants[1], { fast: true, reduce: true }, t => {
      equal([t.dialog.open, t.dialog.dataset.stage, t.number, t.dialog.getAnimations({ subtree: true }).length, t.frames.length, t.turns.length],
        [true, 'result', 7, 0, 1, 0], 'no flip or pulse; only a readable result hold');
      const dismiss = t.frames.shift();
      equal(dismiss.ms, 1520, 'static result also gets the additional second');
      dismiss.fn();
      assert(!t.dialog.open && t.turns.length === 1, 'static result still gates movement');
    });
  });

  check('Restart clears the dialog and rejects a stale frame or completion', () => withRoll('player', variants[0], {}, t => {
    const old = t.state;
    const stale = t.frames.shift().fn;
    t.game.start();
    stale(); t.resume();
    equal([t.dialog.open, t.frames.length, t.state === old, t.state.lastRoll, old.participants.player.position, t.state.participants.rival.position],
      [false, 0, false, null, 0, 0], 'old work cannot reopen the dialog or move a new match');
    equal(t.turns.length, 1, 'only the new Rival turn is queued');
  }));

  check('A shared bag roll cycles each die and reveals the committed faces together', () => {
    const frames = [];
    const view = createDiceRollView(cardsById, {
      reducedMotion: () => false,
      schedule(fn, ms) { frames.push({ fn, ms }); },
    });
    const { dialog } = view;
    let settled = 0, completed = 0;
    const dice = [{ sides: 6, faceMin: 1, value: 4 }, { sides: 6, faceMin: 1, value: 4 }, { sides: 4, faceMin: 1, value: 3 }];
    const numbers = () => [...dialog.querySelectorAll('.dice-face span')].map(face => Number(face.textContent));
    try {
      view.playBag({ participant: 'player', name: 'Player', dice }, () => settled++, () => completed++);
      equal([dialog.open, dialog.dataset.mode, dialog.dataset.stage, numbers()], [true, 'bag', 'rolling', [1, 2, 3]], 'all dice roll in one modal');
      const delays = [];
      while (dialog.dataset.stage === 'rolling') {
        equal([settled, completed], [0, 0], 'no committed face update during the flips');
        const { fn, ms } = frames.shift();
        delays.push(ms);
        fn();
      }
      equal(delays, FLIP_DELAYS, 'the original deceleration is shared by every face');
      equal([numbers(), settled, completed], [[4, 4, 3], 1, 0], 'duplicate committed faces settle with the third die');
      frames.shift().fn();
      equal([dialog.open, settled, completed], [false, 1, 1], 'the result holds before releasing the bag presentation');
    } finally {
      view.reset();
      dialog.remove();
    }
  });

  check('Committing a settled die reveals movement without replaying a roll animation', () => {
    const view = createDiceRollView(cardsById, { reducedMotion: () => false });
    const { dialog } = view;
    try {
      view.play({ participant: 'player', name: 'Player', source: 'bag', value: 6,
        selectedDice: [{ value: 4 }], possibleDistances: [4, 5, 6] });
      equal([dialog.open, dialog.dataset.stage, dialog.querySelector('.dice-face').textContent,
        dialog.getAnimations({ subtree: true }).length], [true, 'result', '6', 0], 'a changed movement value is presented as a settled result');
    } finally {
      view.reset();
      dialog.remove();
    }
  });
  finish('Live timing, focus and layout are separate manual checks.');
}

loadPlayableCatalog().then(run).catch(fail);
