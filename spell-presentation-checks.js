import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createSession } from './session.js';
import { createHandsView } from './hands-view.js';
import { createSummonView } from './summon-view.js';
import { renderBoard } from './ui.js';
import { makeMovementStatus } from './movement-status.js';
import { PHASES, previewSpell } from './rules.js';

const { assert, equal, check, finish, fail } = createCheckReport();
const SHATTER = 'card_347', HEAL = 'card_349', BOLT = 'card_409', LAP = 'card_410';
const SPRINT = 'card_384', DRAG = 'card_453', ONE = 'card_389', SIX = 'card_392';
const statusIds = { [SPRINT]: 'sprint', [DRAG]: 'drag', [ONE]: 'roll-one', [SIX]: 'roll-six' };
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

function run({ cardsById }) {
  function fixture(actor, id, { fast = false, reduce = false, noDestination = false } = {}, verify) {
    const opponent = actor === 'player' ? 'rival' : 'player';
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-10000px;width:400px';
    host.innerHTML = '<div></div><div><span id="hands-title"></span><span class="hand-count"></span></div><div></div><div></div>';
    document.body.append(host);
    const [board, hand, playerPanel, rivalPanel] = host.children;
    const hands = createHandsView(hand);
    hand.querySelector('.hand-cards').getBoundingClientRect = () => rect(580, 480, 120, 120);
    playerPanel.getBoundingClientRect = () => rect(400, 30, 160, 80);
    rivalPanel.getBoundingClientRect = () => rect(620, 30, 160, 80);
    const panel = pid => pid === 'player' ? playerPanel : rivalPanel;
    const cell = () => board.querySelector('[data-space-id="1"]');
    const token = pid => board.querySelector(`.token[data-participant="${pid}"]`);
    const center = () => board.querySelector('.center');
    const definition = cardsById[id], spell = copy(id);
    const followUp = id === SHATTER ? copy(LAP) : null;
    const removed = id === SHATTER ? copy(LAP) : null;
    const animations = [], tasks = [];
    let hold, state, done, renders = 0, rolls = 0;
    const realAnimate = Element.prototype.animate;
    const realBounds = Element.prototype.getBoundingClientRect;
    // Advance animation completion explicitly; this also works in a hidden runner iframe.
    Element.prototype.animate = function (frames, options) {
      const playback = { element: this, frames, options, onfinish: null, cancel() {} };
      animations.push(playback);
      return playback;
    };
    Element.prototype.getBoundingClientRect = function () {
      return this.classList.contains('summon-card') ? rect(250, 75, 300, 450) : realBounds.call(this);
    };
    const view = createSummonView({ handCard: hands.visibleCard,
      participantPanel: pid => noDestination ? null : panel(pid),
      territoryCell: cell, participantToken: token, boardCenter: center,
      fastRival: () => fast, reducedMotion: () => reduce,
      schedule(fn, ms) { hold = { fn, ms }; return 1; }, cancel() { hold = undefined; },
    });
    const dialog = document.querySelector('.summon-dialog');
    const game = createSession({ cardsById, fastRival: () => fast,
      summonView: { ...view, playSpell(event, callback, impact) {
        done = callback;
        view.playSpell(event, callback, impact);
      } },
      rng: () => rolls++ === 0 && actor === 'rival' ? .99 : 0,
      schedule(fn, ms) { tasks.push({ fn, ms }); },
      render(next) {
        state = next;
        renders++;
        renderBoard(board, next, () => {}, cardsById);
        cell().getBoundingClientRect = () => rect(40, 50, 100, 100);
        center().getBoundingClientRect = () => rect(60, 160, 300, 280);
        for (const pid of ['player', 'rival']) token(pid).getBoundingClientRect = () => rect(pid === 'player' ? 95 : 125, 105, 24, 24);
        hands.show({ ...next.participants.player, remaining: 0 }, cardsById, next.selectedInstanceId, () => {}, new Set());
        for (const button of hand.querySelectorAll('.hand-card')) button.getBoundingClientRect = () => rect(600, 490, 64, 96);
      },
    });
    try {
      game.start();
      const caster = state.participants[actor], enemy = state.participants[opponent];
      caster.crystals = 300;
      caster.lapsCompleted = 1;
      caster.hand = followUp ? [spell, followUp] : [spell];
      if (removed) {
        enemy.hand = [removed];
        enemy.lapsCompleted = 5; // A valuable target makes the production Rival prefer Shatter to Lap Bonus.
      }
      const tile = state.territories[1];
      if (id === HEAL || id === BOLT) {
        Object.assign(tile, { owner: id === HEAL ? actor : opponent, level: 3,
          creature: { instance: copy('card_189'), health: id === HEAL ? 1 : 19, maxHealth: 60, attack: 0 } });
      }
      const statusTarget = id === DRAG || id === ONE ? opponent : actor;
      if (actor === 'rival' && statusIds[id]) {
        // Public routes that make each status useful to the shipped Rival evaluator.
        caster.position = enemy.position = 6;
        Object.assign(state.participants[statusTarget], { position: id === SPRINT ? 17 : 19,
          checkpoints: { A: true, B: id !== SPRINT } });
      } else if (statusIds[id]) {
        state.participants[statusTarget].statuses = [makeMovementStatus('roll-six', SIX, statusTarget, opponent, 1, PHASES.SPELL)];
      }
      game.inspect(1); // Paint the seeded board and hand before the cast.
      const oldTarget = id === HEAL || id === BOLT ? cell() : statusIds[id] ? token(statusTarget) : panel(id === SHATTER ? opponent : actor);
      const targetId = id === SHATTER ? removed.instanceId : id === LAP ? actor : statusIds[id] ? statusTarget : 1;
      const startedAt = renders;
      const expected = previewSpell(state, actor, spell.instanceId, targetId, cardsById);
      assert(expected.ok, 'rules accept the seeded spell and exact target');
      if (actor === 'player') {
        assert(!game.previewSpell(spell.instanceId, null).ok && !dialog.open, 'invalid target never opens a reveal');
        const quote = game.previewSpell(spell.instanceId, targetId);
        assert(quote.ok && !dialog.open, 'legal target can be previewed without casting');
        assert(game.confirmSpell(quote) && !game.confirmSpell(quote), 'confirmed once');
      } else {
        const task = tasks.shift();
        equal(task?.ms, fast ? 35 : 800, 'Rival starts after its usual delay');
        task.fn();
      }
      const after = () => id === HEAL || id === BOLT ? cell() : statusIds[id] ? token(statusTarget) : oldTarget;
      equal([dialog.open, dialog.dataset.action, dialog.dataset.participant, hand.dataset.owner, tasks.length, renders],
        [true, 'spell', actor, 'player', 0, startedAt], 'native cast modal opens with original hand and board; no queued turn work');
      const escape = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(escape);
      assert(escape.defaultPrevented && dialog.open, 'Escape cannot skip the cast');
      equal([caster.crystals, caster.spent, state.log.filter(e => e.kind === 'spell').length, state.lastRoll],
        [300 - definition.costCrystals + (id === LAP ? 50 : 0), [spell], 1, null], 'one cost, one exact spent copy, one spell, no roll');
      if (id === BOLT) equal([tile.creature, state.creatureDeaths.length, Boolean(cell().querySelector('.cell-creature'))], [null, 1, true], 'lethal effect committed but old creature display stays until impact');
      if (id === HEAL) equal(tile.creature.health, 60, 'recovered printed maximum Health');
      if (id === SHATTER) equal([state.phase, enemy.spent, enemy.hand], [PHASES.SPELL, [removed], []], 'Shatter removes the exact target and grants Extra cast');
      if (statusIds[id]) {
        const existing = actor === 'player' && statusIds[id] !== 'roll-six' ? ['roll-six'] : [];
        const active = state.participants[statusTarget].statuses;
        equal(active.map(status => status.id), [...existing, expected.status.id], 'distinct statuses remain active before the roll');
        equal(active.at(-1), expected.status, 'applied the exact status and expiry metadata before any roll');
      }
      function locked() {
        assert(!game.roll() && !game.passSpell() && !game.end() && !game.pauseForMenu() && !game.requestConcession(), 'gameplay cannot interrupt playback');
        const before = renders;
        game.inspect(2);
        assert(before === renders, 'inspection cannot redraw the board');
      }
      locked();
      verify({ game, state, dialog, animations, tasks, hand, after, done, locked, followUp,
        get hold() { return hold; }, get renders() { return renders; }, get currentState() { return state; } });
    } finally {
      game.stop(); dialog.remove(); host.remove();
      Element.prototype.animate = realAnimate;
      Element.prototype.getBoundingClientRect = realBounds;
    }
  }

  for (const actor of ['player', 'rival']) for (const id of [SHATTER, HEAL, BOLT, LAP, SPRINT, DRAG, ONE, SIX]) {
    const definition = cardsById[id];
    const fast = actor === 'rival' && id === SIX;
    check(`${actor}: ${definition.name} reveals, flies to its legal target, pulses and resumes`, () => {
      fixture(actor, id, { fast }, h => {
        const [departure, dim] = h.animations;
        const duration = fast ? 190 : 420;
        equal([h.dialog.dataset.stage, departure.options.duration, dim.frames.map(k => k.opacity)],
          ['departure', duration, [0, 1]], 'shared flight timing and dimming');
        assert(departure.frames[0].transform.startsWith(actor === 'rival' ? 'translate(300px, -230px)' : 'translate(232px, 238px)'), 'starts at the visible card or the hidden Rival hand fallback');
        equal(Boolean(h.hand.querySelector('.summon-source')), actor === 'player', 'only the displayed source is hidden');
        departure.onfinish();
        equal([h.dialog.dataset.stage, h.hold.ms], ['reveal', fast ? 650 : 1550], 'centered reading time');
        equal(h.dialog.querySelector('.hand-summary').textContent, definition.printedText, 'complete printed effect');
        assert(h.dialog.querySelector('.hand-art') && h.dialog.querySelector('.hand-name').textContent === definition.name, 'original portrait face and artwork well');
        const before = h.renders;
        const { left, top, width, height } = h.after().getBoundingClientRect();
        h.hold.fn();
        const landing = h.animations[2];
        assert(landing.frames[1].transform.startsWith(`translate(${left + width / 2 - 400}px, ${top + height / 2 - 300}px)`), 'flies to the visible target center');
        equal([landing.options.duration, h.dialog.dataset.stage, h.renders], [duration, 'landing', before], 'no effect render in flight');
        landing.onfinish();
        const pulse = h.animations[4];
        assert(pulse.element === h.after(), 'pulses the current target after rendering the effect');
        equal([pulse.options.duration, h.dialog.open, h.dialog.dataset.stage, h.renders, h.tasks.length, h.state.lastRoll],
          [fast ? 160 : 320, true, 'impact', before + 1, 0, null], 'effect displayed with controls still gated');
        if (id === BOLT) assert(!h.after().querySelector('.cell-creature'), 'destroyed creature disappears at impact');
        h.locked();
        pulse.onfinish();
        const settled = h.renders;
        h.done();
        equal([h.dialog.open, h.hand.dataset.owner, h.renders, h.state.log.filter(e => e.kind === 'spell').length],
          [false, 'player', settled, 1], 'modal clears, completion cannot repeat and hand stays selected');
        if (id === SHATTER) {
          if (actor === 'player') {
            const next = h.game.previewSpell(h.followUp.instanceId, actor);
            assert(next.ok && h.game.confirmSpell(next), 'the human can take the Extra cast');
          } else {
            assert(h.tasks.length === 1 && !h.state.lastRoll, 'next Rival spell decision, not a roll, is queued');
            h.tasks.shift().fn();
          }
          assert(h.dialog.open && h.dialog.querySelector('.hand-name').textContent === cardsById[LAP].name && !h.state.lastRoll, 'the Extra cast gets its own reveal before any roll');
        } else if (actor === 'player') {
          assert(h.game.roll(), 'Roll is available after playback');
        } else {
          assert(h.state.lastRoll?.participant === 'rival' && h.tasks.length === 1, 'Rival rolls and queues movement only after playback');
        }
      });
    });
  }

  for (const actor of ['player', 'rival']) {
    check(`${actor}: reduced motion shows a static card and skips flights and pulse`, () => {
      fixture(actor, LAP, { reduce: true }, h => {
        equal([h.dialog.dataset.stage, h.animations.length, h.hold.ms], ['reveal', 0, 1050], 'static review');
        h.hold.fn();
        const resumed = actor === 'player' ? h.game.roll() : h.state.lastRoll?.participant === 'rival';
        assert(!h.dialog.open && h.animations.length === 0 && resumed, 'auto-dismiss resumes play without motion');
      });
    });
  }
  check('A missing visible target shrinks and fades at board center without a pulse', () => {
    fixture('player', LAP, { noDestination: true }, h => {
      h.animations[0].onfinish(); h.hold.fn();
      equal(h.animations[2].frames[1], { transform: 'translate(-190px, 0px) scale(0.12)', opacity: 0 }, 'board-center fade');
      h.animations[2].onfinish();
      assert(!h.dialog.open && h.animations.length === 4 && h.game.roll(), 'no target pulse or extra gate');
    });
  });
  check('Restart during impact drops the gate and invalidates stale callbacks', () => {
    fixture('rival', LAP, {}, h => {
      h.animations[0].onfinish(); h.hold.fn(); h.animations[2].onfinish();
      const oldPulse = h.animations[4].onfinish;
      h.game.start();
      const renders = h.renders;
      oldPulse(); h.done();
      assert(!h.dialog.open && h.currentState !== h.state && h.renders === renders && !h.currentState.lastRoll, 'old cast cannot roll or render the new game');
    });
  });
  finish('Follow the live checklist for browser motion and layout.');
}

loadFixedDecks().then(run).catch(fail);
