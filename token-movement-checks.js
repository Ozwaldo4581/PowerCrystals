import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { PHASES } from './rules.js';
import { createSession } from './session.js';
import { renderBoard } from './ui.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const colors = { player: '#5fd3f3', rival: '#e86a6a' };

function run({ cardsById }) {
  function withMove(actor, options, test) {
    const { start = 0, distance = 2, fast = false, reduce = false, enemy = false, wallet = 200 } = options;
    const turns = [], pulses = [], frames = [];
    const board = document.createElement('div');
    let state, calls = 0, reveal;
    const game = createSession({ cardsById, animateTokens: true, fastRival: () => fast, reducedMotion: () => reduce,
      rollView: { reset() { reveal = null; }, play(_, done) { reveal = done; } },
      rng: () => calls++ === 0 ? (actor === 'player' ? 0 : .9) : (distance - .5) / 6,
      schedule(fn, ms) { turns.push({ fn, ms }); },
      render(s, pulse) {
        state = s;
        renderBoard(board, s, id => game.inspect(id), cardsById, pulse);
        const position = s.participants[actor].position;
        if (!pulse) { frames.push({ position, phase: s.phase, exchange: s.exchangeVisit !== null }); return; }
        const markers = [...board.querySelectorAll('.token[data-pulse]')];
        const token = markers[0];
        pulses.push([pulse.stage, pulse.actor, position, pulse.duration]);
        equal(markers.length, 1, 'only the moving token pulses');
        equal([token.title, token.closest('.space').dataset.spaceId, token.dataset.pulse, token.style.getPropertyValue('--pulse-color')],
          [s.participants[actor].name, String(position), pulse.stage, colors[actor]], 'pulse is on the correct token and tile with its own accent');
        equal(token.querySelector('svg').getAttribute('width'), '22', 'pulse does not alter token geometry');
      },
    });
    function next(ms, duplicate = false) {
      const task = turns.shift();
      assert(task, 'expected a scheduled callback');
      equal(task.ms, ms, 'scheduled delay');
      task.fn();
      if (duplicate) task.fn();
    }
    try {
      game.start();
      Object.assign(state.participants[actor], { position: start, crystals: wallet });
      if (enemy) {
        const [instance] = expandRecipe({ card_18: 1 });
        const { attack, maxHealth } = cardsById.card_18;
        Object.assign(state.territories[(start + distance) % 24], {
          owner: actor === 'player' ? 'rival' : 'player', creature: { instance, attack, health: maxHealth, maxHealth },
        });
      }
      if (actor === 'player') assert(game.passSpell() && game.roll(), 'Player roll accepted');
      else next(fast ? 35 : 800);
      equal([pulses.length, turns.length], [0, 0], 'token motion waits for dice playback');
      reveal();
      test({ game, state, turns, pulses, frames, next, position: () => state.participants[actor].position,
        count: kind => state.log.filter(e => e.kind === kind).length });
    } finally { game.stop(); }
  }

  for (const actor of ['player', 'rival']) {
    check(`${actor} pulses at both ends without changing route, income, or hop cadence`, () => {
      withMove(actor, { start: 5 }, ({ game, pulses, next, position, count, state, frames, turns }) => {
        equal([pulses, position(), state.movement.index], [[['departure', actor, 5, 320]], 5, 0], 'departure before stepping');
        next(320, true);
        equal([position(), turns.length], [5, 1], 'pulse ends before the existing first-hop pause');
        next(300); equal([position(), count('income'), pulses.length], [6, 1, 1], 'checkpoint still pays on passage without a pulse');
        next(300);
        equal([position(), pulses[1], turns.length, count('land')], [7, ['arrival', actor, 7, 320], 1, 1], 'one landing and no continuation scheduled during the pulse');
        assert(!game.end() && frames.at(-1).position === 6, 'landing controls still not published');
        next(320, true);
        equal([frames.at(-1).phase, game.isTokenPulsing(), turns.length], [PHASES.LANDING, false, actor === 'rival' ? 1 : 0], 'landing published once, followed by any Rival action');
        if (actor === 'player') assert(game.end(), 'End Turn now enabled');
        else next(800);
      });
    });

    check(`${actor} landing on enemy land delays the choice or toll`, () => {
      withMove(actor, { distance: 1, enemy: true }, ({ game, state, frames, next, count }) => {
        const previouslyRendered = frames.at(-1);
        next(320); next(300);
        equal([state.phase, count('toll')], [PHASES.LANDING_DECISION, 0], 'the landing is pending before toll settlement');
        assert(frames.at(-1) === previouslyRendered, 'the landing decision remains unpublished during the pulse');
        assert(!game.payToll(state.lastLanding), 'cannot pay before the pulse');
        next(320);
        if (actor === 'player') {
          equal(frames.at(-1).phase, PHASES.LANDING_DECISION, 'Player now sees the landing decision');
          assert(game.payToll(state.lastLanding), 'Player can now pay');
        }
        equal(count('toll'), 1, 'one toll after the presentation');
      });
    });

    check(`${actor} starts Exchange only after arrival and does not pulse again after trading`, () => {
      withMove(actor, { start: 11, distance: 1 }, ({ game, state, frames, pulses, next, count }) => {
        next(320); next(300);
        assert(state.exchangeVisit && !frames.at(-1).exchange && !game.tradeAtExchange(state.exchangeVisit, null), 'visit unexposed and no early trade');
        next(320);
        assert(frames.at(-1).exchange, 'Exchange now available');
        if (actor === 'player') assert(game.tradeAtExchange(state.exchangeVisit, null), 'Player passes');
        else next(800);
        next(300);
        equal([count('exchange'), count('land'), pulses.length, state.lastLanding.spaceId], [1, 1, 2, 12], 'one transaction, one landing, no second pulse');
      });
    });

    check(`${actor} passing through the Exchange opens no visit`, () => {
      withMove(actor, { start: 11 }, ({ state, next, pulses, position }) => {
        next(320); next(300);
        equal([position(), state.exchangeVisit, pulses.length], [12, null, 1], 'passage is still a normal hop');
        next(300); next(320);
        equal([position(), state.exchangeVisit, pulses.length], [13, null, 2], 'only the destination pulses');
      });
    });

    check(`${actor} reduced motion skips extra waits and pulses`, () => {
      withMove(actor, { distance: 1, reduce: true }, ({ next, pulses, position, frames }) => {
        next(300);
        equal([position(), pulses.length, frames.at(-1).phase], [1, 0, PHASES.LANDING], 'existing hop and immediate landing');
      });
    });
  }

  check('Fast Rival shortens its pulses while preserving fast hops', () => {
    withMove('rival', { distance: 1, fast: true }, ({ next, pulses, frames }) => {
      next(160); next(35); next(160);
      equal([pulses.map(p => p[3]), frames.at(-1).phase], [[160, 160], PHASES.LANDING], 'both pulses are shortened');
      next(35);
    });
  });

  check('A winning Base hop shows its arrival before the result; restart invalidates the old pulse', () => {
    for (const restart of [false, true]) withMove('player', { start: 23, wallet: 7000 }, ({ game, state, next, frames, pulses, position }) => {
      next(320); next(300);
      equal([position(), state.matchResult?.reason, frames.at(-1).phase, pulses[1][0]], [0, 'base-victory', PHASES.MOVE, 'arrival'], 'winning hop settles without opening results early');
      if (restart) game.start();
      next(320, true);
      equal(frames.filter(f => f.phase === PHASES.FINISHED).length, restart ? 0 : 1, 'no stale or duplicate result');
    });
  });

  finish('Live motion and layout are covered by the manual checklist.');
}

loadFixedDecks().then(run).catch(fail);
