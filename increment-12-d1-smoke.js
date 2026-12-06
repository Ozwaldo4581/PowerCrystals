import { createCheckReport } from './check-report.js';
import { createHandsView } from './hands-view.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture } from './production-smoke-fixture.js';
import { PHASES } from './rules.js';
import { makeStatus } from './shared-status.js';
import { renderLog } from './ui.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const FORETELL = 'card_374';
const FATE_CUT = 'card_424';
const options = dialog => [...dialog.querySelectorAll('#spell-pile-options button')];
const pileView = dialog => dialog.querySelector('#spell-pile-choice');
const resolution = (state, spell) => state.log.filter(entry =>
  entry.action === 'private-pile-resolved' && entry.sourceInstanceId === spell.instanceId);

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });
  const seedPile = (owner, ids) => {
    const topFirst = ids.map(copy);
    owner.drawPile = [...topFirst].reverse();
    return topFirst;
  };
  const order = owner => [...owner.drawPile].reverse();
  function openSpell(h, source) {
    h.refresh();
    h.get('spells-btn').click();
    h.fit(h.spell);
    if (source) {
      const picker = h.get('spell-card');
      const chosen = [...picker.options].find(option => option.textContent.includes(source));
      assert(chosen, `${source} is available to cast`);
      select(picker, chosen.value);
    }
    equal([options(h.spell).length, pileView(h.spell).hidden], [0, true], 'the cast quote exposes no pile cards');
  }
  function assertAccessible(control) {
    const bounds = control.getBoundingClientRect();
    assert(bounds.height > 0 && bounds.left >= 0 && bounds.top >= 0 && bounds.right <= innerWidth &&
      bounds.bottom <= innerHeight, 'the choice control is reachable in the viewport');
  }
  function handCount(owner) {
    const hand = document.createElement('section');
    hand.innerHTML = '<h3 id="hands-title"></h3><span class="hand-count"></span>';
    createHandsView(hand).show({ ...owner, remaining: owner.drawPile.length }, cardsById, null, () => {}, new Set());
    return hand.querySelector('.hand-count').textContent;
  }

  check('Foretell offers six exact copies after payment and carries the chosen sixth card into hand', () => {
    let calls = 0;
    fixture(h => {
      const spell = copy(FORETELL);
      const carried = ['card_16', 'card_19', 'card_95', 'card_261', 'card_289'].map(copy);
      const top = seedPile(h.player, ['card_18', 'card_189', 'card_261', 'card_308', 'card_288', 'card_18', 'card_14']);
      h.player.hand = [spell, ...carried];
      const before = [h.player.crystals, calls];
      openSpell(h);
      h.get('spell-cancel').click();
      equal([h.player.crystals, order(h.player), h.player.hand, calls], [before[0], top, [spell, ...carried], before[1]],
        'cancel before confirmation preserves the pile, source card, payment and RNG');
      openSpell(h);
      const cast = h.get('spell-confirm');
      h.click(h.spell, 'Confirm cast · 40 C');
      h.fit(h.spell);
      const choices = options(h.spell);
      equal(choices.map(button => button.querySelector('.hand-name').textContent), top.slice(0, 6).map(card => cardsById[card.cardId].name),
        'the production card faces reveal the exact permitted order, including two separately selectable Rats');
      equal([h.player.crystals, h.state.phase, h.player.hand, h.player.spent, h.player.drawPile.length],
        [before[0] - 40, PHASES.SPELL_CHOICE, carried, [spell], 7], 'payment and source removal happen before the choice');
      const escape = new Event('cancel', { cancelable: true });
      h.spell.dispatchEvent(escape);
      assert(escape.defaultPrevented && h.spell.open && h.get('spell-pile-confirm').disabled && h.get('spell-cast-controls').hidden,
        'the committed choice stays open and requires an explicit selection');
      assert(!h.session.roll() && !h.session.passSpell(), 'movement and other casting remain blocked by the choice');
      choices.forEach(assertAccessible);
      equal(choices[5].getAttribute('aria-label'), 'Position 6, Rat', 'duplicate cards have distinguishable accessible selection labels');
      choices[5].click();
      const confirm = h.get('spell-pile-confirm');
      assertAccessible(confirm);
      h.refresh();
      assert(options(h.spell)[5] === choices[5] && choices[5].getAttribute('aria-pressed') === 'true', 'render keeps the commitment and exact selected copy');
      h.click(h.spell, 'Take selected card');
      cast.click();
      confirm.click();
      equal([h.player.hand, order(h.player), h.player.spent, h.player.crystals, h.state.pendingDiscard, calls],
        [[...carried, top[5]], top.filter((_, index) => index !== 5), [spell], before[0] - 40, null, before[1]],
        'the exact sixth instance fills the vacated source slot and every other card retains its order');
      equal([resolution(h.state, spell).length, handCount(h.player), options(h.spell).length, h.spell.open, h.state.phase],
        [1, '6 in hand · 6 in draw pile', 0, false, PHASES.MOVE], 'the result updates counts and clears private presentation once');
      assert(!h.get('roll-btn').hidden && !h.get('roll-btn').disabled, 'ordinary Roll resumes');
    }, { rng: () => { calls++; return 0; } });
  });

  check('Fate Cut destroys exactly the selected enemy copy and grants Extra cast', () => fixture(h => {
    const spell = copy(FATE_CUT);
    const top = seedPile(h.rival, ['card_18', 'card_189', 'card_18']);
    const next = copy(FORETELL);
    h.player.hand = [spell, next];
    const wallet = h.player.crystals;
    openSpell(h, 'Fate Cut');
    h.click(h.spell, 'Confirm cast · 20 C');
    h.fit(h.spell);
    assert(h.get('spell-pile-note').textContent.includes('Rival’s draw pile'), 'the choice names the opposing pile');
    equal(options(h.spell).map(button => button.querySelector('.hand-name').textContent), ['Rat', 'Stone Wall', 'Rat'],
      'the short pile shows all three remaining instances');
    options(h.spell)[2].click();
    assertAccessible(h.get('spell-pile-confirm'));
    h.click(h.spell, 'Destroy selected card');
    equal([h.player.crystals, h.player.spent, order(h.rival), h.rival.spent, h.state.destructionCount, h.state.phase],
      [wallet - 20, [spell], top.slice(0, 2), [top[2]], 0, PHASES.SPELL], 'one paid cast destroys one exact hidden copy and leaves the spell phase open');
    const log = document.createElement('div');
    renderLog(log, h.state);
    assert(log.textContent.includes('Destroyed one card from Rival') && log.textContent.includes('Extra cast') && !log.textContent.includes('Rat'),
      'the public log describes removal without naming inspected or destroyed cards');
    equal([handCount(h.rival), options(h.spell).length], ['0 in hand · 2 in draw pile', 0], 'the current enemy pile count updates and private faces are cleared');
    openSpell(h);
    assert(h.get('spell-card').selectedOptions[0].textContent.includes('Foretell'), 'the production opener permits another spell');
    h.get('spell-cancel').click();
    h.get('pass-spells-btn').click();
    assert(h.state.phase === PHASES.MOVE && !h.get('roll-btn').disabled, 'passing the extra opportunity continues the turn');
  }));

  check('Spell Guard cancels a paid Fate Cut before any private cards are rendered', () => {
    let privateRenders = 0;
    fixture(h => {
      const spell = copy(FATE_CUT);
      h.player.hand = [spell];
      const top = seedPile(h.rival, ['card_14', 'card_16', 'card_18']);
      h.rival.statuses = [makeStatus('spell-guard', 'card_329', 'rival', 'rival', h.state)];
      const wallet = h.player.crystals;
      openSpell(h);
      assert(h.get('spell-note').textContent.includes('Spell Guard'), 'the production cast previews the active protection');
      h.click(h.spell, 'Confirm cast · 20 C');
      equal([privateRenders, h.player.crystals, h.player.spent, (h.rival.statuses[0] ?? null), order(h.rival), h.rival.spent, h.state.phase],
        [0, wallet - 20, [spell], null, top, [], PHASES.SPELL], 'Spell Guard consumes the paid cast without a private choice and Extra cast remains available');
      equal([h.spell.open, options(h.spell).length, resolution(h.state, spell)], [false, 0, []], 'the protected pile is never rendered or logged');
      h.get('pass-spells-btn').click();
      assert(h.state.phase === PHASES.MOVE && !h.get('roll-btn').disabled, 'the protected cast continues normally');
    }, { observeRender(state) { if (state.phase === PHASES.SPELL_CHOICE) privateRenders++; } });
  });

  for (const spellId of [FORETELL, FATE_CUT]) {
    const { name, costCrystals } = cardsById[spellId];
    const take = spellId === FORETELL;
    check(`Rival resolves ${name} without displaying a private choice to Player`, () => {
      let privateRenders = 0;
      let first = true;
      fixture(h => {
        const spell = copy(spellId);
        const owner = take ? h.rival : h.player;
        const top = seedPile(owner, ['card_261', 'card_274', 'card_286', 'card_289', 'card_288', 'card_308', 'card_14']);
        h.rival.hand = [spell];
        h.rival.crystals = 300;
        const wallet = h.rival.crystals;
        h.refresh();
        h.drainWork();
        const receivingZone = take ? h.rival.hand : h.player.spent;
        const [removed] = receivingZone;
        assert(privateRenders > 0 && top.slice(0, 6).includes(removed), 'the autonomous caster selects an exact copy from the authorized observation');
        equal([receivingZone, order(owner), h.rival.spent, h.rival.crystals, h.state.activeParticipant, h.state.phase],
          [[removed], top.filter(card => card !== removed), [spell], wallet - costCrystals, 'player', PHASES.SPELL],
          'Rival pays once, moves one copy and reaches the following Player turn');
        const publicResult = resolution(h.state, spell);
        equal(publicResult.map(({ actor, drawCount, effect }) => [actor, drawCount, effect]), [['rival', 6, take ? 'take' : 'destroy']],
          'the public result records the committed action and current pile count');
        assert(top.every(card => !JSON.stringify(publicResult).includes(card.instanceId)), 'the public result contains no inspected instance identities');
      }, { rng: () => {
        const roll = first ? 0.9 : 0;
        first = false;
        return roll;
      }, observeRender(state, spell) {
        if (state.phase !== PHASES.SPELL_CHOICE) return;
        privateRenders++;
        equal([state.activeParticipant, spell.open, options(spell).length, pileView(spell).hidden], ['rival', false, 0, true],
          'a Rival decision renders none of its private card information for Player');
      } });
    });
  }

  check('Foretell commits with an empty current pile and advances without showing a choice', () => fixture(h => {
    const spell = copy(FORETELL);
    h.player.hand = [spell];
    openSpell(h);
    h.click(h.spell, 'Confirm cast · 40 C');
    equal([h.player.hand, h.player.spent, h.player.drawPile, options(h.spell), h.spell.open, h.state.phase],
      [[], [spell], [], [], false, PHASES.MOVE], 'no card is chosen and the current pile is left empty');
    assert(!h.get('roll-btn').disabled, 'empty inspection does not block movement');
  }));
}

try {
  const [{ cardsById }, markup] = await Promise.all([
    loadPlayableCatalog(),
    fetch('./index.html').then(response => response.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
  ]);
  verify(cardsById, markup);
  finish('D1 production controls reveal authorized cards and resume after the committed result.');
} catch (error) { fail(error); }
