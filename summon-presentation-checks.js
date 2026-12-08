import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createSession } from './session.js';
import { createHandsView } from './hands-view.js';
import { createSummonView } from './summon-view.js';
import { renderBoard } from './ui.js';

const { assert, equal, check, finish, fail } = createCheckReport();
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

function run({ cardsById }) {
  function fixture(actor, { fast = false, reduce = false, exchange = false } = {}, verify) {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-10000px;width:400px';
    host.innerHTML = '<div class="fixture-board"></div><div class="fixture-hand"><span id="hands-title"></span><span class="hand-count"></span></div><div class="fixture-origin"></div>';
    document.body.append(host);
    const [board, hand, panel] = host.children;
    const handsView = createHandsView(hand);
    hand.querySelector('.hand-cards').getBoundingClientRect = () => rect(580, 480, 120, 120);
    panel.getBoundingClientRect = () => rect(620, 30, 160, 80);
    const cell = () => board.querySelector('[data-space-id="1"]');
    const [copy, other] = expandRecipe(actor === 'player' ? { card_72: 1, card_18: 1 } : { card_94: 1, card_18: 1 });
    const definition = cardsById[copy.cardId];
    const [outgoing] = exchange ? expandRecipe({ card_16: 1 }) : [];
    const animations = [], tasks = [];
    let hold, state, done, renders = 0, flips = 0;
    const realAnimate = Element.prototype.animate;
    const realBounds = Element.prototype.getBoundingClientRect;
    // Drive the Web Animations finish callbacks explicitly, even inside the runner's hidden iframe.
    Element.prototype.animate = function (frames, options) {
      const playback = { element: this, frames, options, onfinish: null, cancel() {} };
      animations.push(playback);
      return playback;
    };
    Element.prototype.getBoundingClientRect = function () {
      return this.classList.contains('summon-card') ? rect(250, 75, 300, 450) : realBounds.call(this);
    };
    const view = createSummonView({
      handCard: handsView.visibleCard,
      participantPanel(id) { equal(id, actor, 'fallback belongs to the summoner'); return panel; },
      territoryCell(id) { equal(id, 1, 'flight queries the committed destination'); return cell(); },
      fastRival: () => fast,
      reducedMotion: () => reduce,
      schedule(fn, ms) { hold = { fn, ms }; return 1; },
      cancel() { hold = undefined; },
    });
    const dialog = document.querySelector('.summon-dialog');
    const game = createSession({ cardsById,
      fastRival: () => fast,
      summonView: {
        ...view,
        play(event, callback) {
          equal([event.actor, event.instanceId, event.definition.id, event.spaceId], [actor, copy.instanceId, copy.cardId, 1], 'presentation receives the committed copy and cell');
          done = callback;
          view.play(event, callback);
        },
        playExchange(event, callback) {
          equal([event.actor, event.instanceId, event.definition.id, event.spaceId], [actor, outgoing.instanceId, outgoing.cardId, 1], 'presentation receives the outgoing copy and its original cell');
          done = callback;
          view.playExchange(event, callback);
        },
      },
      rng: () => flips++ === 0 && actor === 'rival' ? .9 : 0,
      schedule(fn, ms) { tasks.push({ fn, ms }); },
      render(s) {
        state = s;
        renders++;
        renderBoard(board, s, () => {}, cardsById);
        cell().getBoundingClientRect = () => rect(40, 50, 100, 100);
        const { id, name, hand: cards } = s.participants.player;
        handsView.show({ id, name, hand: cards, remaining: 0 }, cardsById, s.selectedInstanceId, () => {}, new Set());
        for (const button of hand.querySelectorAll('.hand-card')) button.getBoundingClientRect = () => rect(600, 490, 64, 96);
      },
    });
    function step(ms) {
      const task = tasks.shift();
      equal(task?.ms, ms, 'scheduled gameplay step');
      task.fn();
    }
    try {
      game.start();
      state.participants.player.hand = actor === 'player' ? [copy, other] : [other];
      if (outgoing) {
        const { attack, health, maxHealth } = cardsById[outgoing.cardId];
        Object.assign(state.territories[1], { owner: actor, level: 1,
          creature: { instance: outgoing, attack, health, maxHealth } });
        assert(game.passSpell() && game.roll(), 'Player moves normally to their occupied territory');
        step(300);
        game.inspect(1);
        verify({ game, dialog, animations, cell, copy, outgoing, definition, state,
          get done() { return done; }, get hold() { return hold; }, get renders() { return renders; } });
        return;
      }
      if (actor === 'player') {
        assert(game.passSpell(), 'Player passes spells');
        assert(!game.summon(copy.instanceId, 1) && !dialog.open, 'unavailable summon does not play');
        assert(game.roll(), 'Player commits roll');
        step(300);
        game.inspectCard(copy.instanceId);
        assert(game.summon(copy.instanceId, 1), 'Player commits summon');
      } else {
        state.participants.rival.hand = [copy];
        step(fast ? 35 : 800);
        step(fast ? 35 : 300);
        step(fast ? 35 : 800);
      }
      assert(dialog.open, 'native modal is open');
      equal([dialog.dataset.participant, hand.dataset.owner, state.activeParticipant, tasks.length],
        [actor, 'player', actor, 0], 'summoner accent and no hand switch or queued turn progress');
      const escape = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(escape);
      assert(escape.defaultPrevented && dialog.open, 'Escape cannot dismiss playback');
      assert(!cell().classList.contains('owned') && !cell().querySelector('.cell-creature'), 'old board stays visible until the flight lands');
      assert(state.territories[1].creature?.instance === copy, 'underlying rules placed the exact copy');
      equal([state.territories[1].owner, state.participants[actor].crystals, state.participants[actor].hand.includes(copy)],
        [actor, 200 - definition.costCrystals, false], 'payment and removal committed once');
      const before = renders;
      assert(!game.end() && !game.pauseForMenu() && !game.requestConcession(), 'interactive actions cannot interrupt playback');
      game.inspect(2);
      game.inspectCard(other.instanceId);
      assert(!game.summon(copy.instanceId, 1), 'duplicate submission denied');
      equal(renders, before, 'no render during playback');
      verify({ game, dialog, animations, done, cell, hand, copy, definition, state, get currentState() { return state; },
        get hold() { return hold; }, get renders() { return renders; } });
    } finally {
      game.stop();
      dialog.remove();
      host.remove();
      Element.prototype.animate = realAnimate;
      Element.prototype.getBoundingClientRect = realBounds;
    }
  }

  for (const [actor, fast] of [['player', false], ['rival', false], ['rival', true]]) {
    const fromPanel = actor === 'rival';
    check(`${fast ? 'Fast Rival' : actor} flies from its visible slot or panel, holds, and reveals ownership only on landing`, () => {
      fixture(actor, { fast }, h => {
        const { dialog, animations, hand, definition, cell, state, game, done } = h;
        const [departure, dim] = animations;
        const duration = fast ? 190 : 420;
        equal([dialog.dataset.stage, departure.options.duration, dim.frames.map(frame => frame.opacity)],
          ['departure', duration, [0, 1]], 'flight in and dimming cadence');
        assert(departure.frames[0].transform.startsWith(fromPanel ? 'translate(300px, -230px)' : 'translate(232px, 238px)'), 'starts from the exact hand slot or the Rival panel');
        equal(Boolean(hand.querySelector('.summon-source')), !fromPanel, 'only a visible source card is temporarily hidden');
        departure.onfinish();
        equal([dialog.dataset.stage, h.hold.ms], ['reveal', fast ? 650 : 1550], 'centered review hold');
        equal(dialog.querySelector('.hand-name').textContent, definition.name, 'card title');
        equal(dialog.querySelector('.hand-summary').textContent, definition.printedText, 'complete printed effect');
        assert(dialog.querySelector('.hand-art') && dialog.querySelector('.hand-cost') && dialog.querySelector('.hand-effect'), 'existing full card face and artwork well');
        h.hold.fn();
        equal([dialog.dataset.stage, animations[2].options.duration], ['landing', duration], 'flight out');
        assert(animations[2].frames[1].transform.startsWith('translate(-310px, -200px)'), 'shrinks toward the landed territory center');
        assert(!cell().classList.contains('owned') && state.activeParticipant === actor, 'no reveal or continuation during flight out');
        animations[2].onfinish();
        const rendered = h.renders;
        done();
        equal(h.renders, rendered, 'duplicate completion ignored');
        assert(!dialog.open && cell().classList.contains('owned') && cell().querySelector('.cell-creature').textContent === definition.name, 'modal closed and deployed creature visible');
        equal([hand.dataset.owner, state.activeParticipant, state.log.filter(e => e.kind === 'summon').length], ['player', 'player', 1], 'hand unchanged, Rival hands off, one summon recorded');
        if (actor === 'player') assert(game.end(), 'Player can end the turn after playback');
      });
    });
  }

  check('Reduced motion shows a static reveal and still gates territory display', () => {
    fixture('player', { reduce: true }, h => {
      equal([h.dialog.dataset.stage, h.animations.length, h.hold.ms], ['reveal', 0, 1050], 'static review, no flights');
      h.hold.fn();
      assert(!h.dialog.open && h.cell().classList.contains('owned'), 'auto-dismiss reveals the claimed territory');
    });
  });

  check('Creature exchange animates the prior board copy after confirmation and replaces it once', () => {
    fixture('player', { exchange: true }, h => {
      const { game, dialog, animations, cell, copy, outgoing, definition, state } = h;
      const participant = state.participants.player;
      const request = { kind: 'exchange', spaceId: 1, target: copy.instanceId };
      const quote = game.previewCommand(request);
      assert(quote.ok, 'legal creature exchange');
      game.cancelCommand();
      assert(!game.confirmCommand(quote) && !dialog.open, 'cancelling the quote prevents presentation');
      equal([participant.crystals, state.territories[1].creature.instance], [200, outgoing], 'cancel preserves wallet and occupant');
      const approved = game.previewCommand(request);
      assert(game.confirmCommand(approved), 'confirmed exchange');
      assert(!game.confirmCommand(approved) && !game.end(), 'repeat input is blocked during presentation');
      equal([dialog.dataset.action, cell().querySelector('.cell-creature.summon-source').textContent,
        dialog.querySelector('.hand-name').textContent], ['creature-exchange', 'Mercenary', 'Mercenary'], 'animation uses the outgoing board card');
      equal(state.territories[1].creature.instance, copy, 'replacement is already committed');
      const [departure] = animations;
      equal(departure.options.duration, 420, 'existing departure timing');
      assert(departure.frames[0].transform.startsWith('translate(-310px, -200px)'), 'playback starts from the occupied territory');
      departure.onfinish();
      equal(h.hold.ms, 1550, 'existing card reveal timing');
      h.hold.fn();
      assert(animations[2].frames[1].transform.startsWith('translate(300px, -230px)'), 'outgoing creature flies toward its owner’s panel');
      animations[2].onfinish();
      const rendered = h.renders;
      h.done();
      equal(h.renders, rendered, 'duplicate completion is ignored');
      equal([dialog.open, cell().querySelector('.cell-creature').textContent, participant.crystals, participant.hand.filter(card => card === outgoing).length],
        [false, definition.name, 200 - definition.costCrystals, 1], 'new creature, single payment and returned copy');
    });
  });

  check('Restart clears the overlay and rejects old presentation callbacks', () => {
    fixture('player', {}, h => {
      const staleFlight = h.animations[0].onfinish;
      h.game.start();
      const rendered = h.renders;
      staleFlight();
      h.done();
      assert(!h.dialog.open && !h.hold && !h.hand.querySelector('.summon-source') && !h.cell().classList.contains('owned'), 'no overlay, hidden source, or old claim in the rematch');
      assert(h.currentState !== h.state && h.renders === rendered, 'old flight and completion cannot render the fresh match');
    });
  });
  finish('Follow the live checklist for browser motion and layout.');
}

loadFixedDecks().then(run).catch(fail);
