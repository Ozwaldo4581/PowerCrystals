import { createCheckReport } from './check-report.js';
import { deriveEconomy } from './economy.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture } from './production-smoke-fixture.js';
import { PHASES } from './rules.js';
import { makeStatus } from './shared-status.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function row(root, label) {
  return [...root.querySelectorAll('.row')].find(item => item.firstElementChild.textContent === label)?.lastElementChild.textContent;
}

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });

  check('Market Tax pays the bank in queue order and resumes after releasing land for excess cash', () => {
    fixture(h => {
      const marketTax = copy('card_354');
      h.player.hand = [marketTax];
      h.player.crystals = 100;
      h.player.shares.Earth = 5;
      h.rival.crystals = 7;
      h.rival.shares.Fire = 4;
      const land = h.place(3, 'player', 'card_16');
      const released = land.creature.instance;
      const proceeds = deriveEconomy(h.state).territories[3].value;
      h.refresh();
      h.get('spells-btn').click();
      h.fit(h.spell);
      const note = h.get('spell-note').textContent;
      assert(note.includes('Player owes 25 C to the bank') && note.includes('Rival owes 20 C to the bank'),
        'the Market Tax cast quotes both bank payments');
      h.click(h.spell, 'Confirm cast · 90 C');
      const debt = h.state.tollObligation;
      equal([debt.debtor, debt.creditor, debt.amount, debt.paid, debt.remaining, debt.source.cardId, debt.continuation.phase],
        ['player', null, 25, 10, 15, marketTax.cardId, PHASES.MOVE], 'only the first debtor pays before liquidation');
      equal(h.state.pendingObligations.map(item => [item.debtor, item.creditor, item.amount]), [['rival', null, 20]],
        'the Rival bank payment stays queued');
      equal([h.player.crystals, h.rival.crystals, h.state.phase], [0, 7, PHASES.PENDING_DEBT], 'the action blocks with intact Rival cash');
      assert(h.get('turn-info').textContent.includes('the bank for Market Tax') && h.get('turn-info').textContent.includes('1 more payment queued'),
        'the production HUD identifies the bank obligation and the next payment');
      const panel = h.get('liquidation-panel');
      assert(!panel.hidden, 'the Player sees the production liquidation panel');
      select(h.get('release-space'), '3');
      const preview = h.get('release-preview');
      equal(['Release proceeds', 'Applied to spell debt', 'Cash left from release'].map(label => row(preview, label)),
        [`${proceeds} C`, '15 C', `${proceeds - 15} C`], 'the exact land proceeds and excess are quoted');
      h.click(panel, 'Confirm release');
      assert(panel.hidden && h.get('turn-info').textContent.includes('Rival is liquidating'), 'the next debtor owns the continuation');
      equal([land.owner, land.creature, h.player.crystals, h.rival.crystals, h.state.tollObligation.remaining],
        [null, null, proceeds - 15, 0, 13], 'the release keeps excess cash and then Rival cash pays the bank');
      equal(h.player.spent.filter(item => [marketTax.instanceId, released.instanceId].includes(item.instanceId)),
        [marketTax, released], 'the action and the released creature are spent once');
      h.drainWork();
      equal([h.state.tollObligation, h.state.pendingObligations, h.state.phase, h.state.activeParticipant, h.rival.shares.Fire],
        [null, [], PHASES.MOVE, 'player', 3], 'the queued sale finishes and the original Player resumes at Roll');
      assert(h.state.log.some(entry => entry.text.includes('Rival paid 13 C to the bank for Market Tax')), 'the second debtor pays the exact remaining bank balance');
      assert(!h.get('roll-btn').disabled && h.state.destructionCount === 0, 'the production Roll control resumes without creature destruction');
    });
  });

  check('Landing toll credits partial cash and the final share sale before bankruptcy recovery', () => {
    fixture(h => {
      h.player.crystals = 10;
      h.player.shares.Fire = 1;
      h.player.position = 2;
      h.player.direction = 'counterclockwise';
      h.player.checkpoints.A = true;
      h.player.checkpoints.B = true;
      h.player.statuses = [makeStatus('hand-stipend', 'fixture', 'player', 'rival', h.state)];
      h.place(1, 'rival', 'card_16', { element: 'Water', level: 2 });
      const { territories, market } = deriveEconomy(h.state);
      const toll = territories[1].toll;
      const sale = market.Fire.price;
      const rivalWallet = h.rival.crystals;
      h.move();
      h.fit(h.combat);
      h.click(h.combat, `Pay Toll · ${toll} C`);
      const { tollObligation: debt } = h.state;
      const landingId = h.state.lastLanding.id;
      equal(debt, {
        id: `toll-${landingId}`, kind: 'toll', debtor: 'player', creditor: 'rival', amount: toll, paid: 10,
        remaining: toll - 10, status: 'pending', source: { name: 'Landing toll', controller: 'rival', spaceId: 1 },
        sourceName: 'Landing toll', trigger: { kind: 'landing', landingId, spaceId: 1 },
        continuation: { kind: 'landing', phase: PHASES.LANDING }, resumePhase: PHASES.LANDING, spaceId: 1, landingId,
      }, 'the original toll keeps immutable provenance and both parties');
      assert([debt, debt.source, debt.trigger, debt.continuation].every(Object.isFrozen), 'the toll and its provenance are frozen');
      const turn = h.get('turn-info');
      equal(['Original toll', 'Already paid', 'Remaining debt'].map(label => row(turn, label)),
        [`${toll} crystals`, '10 crystals', `${toll - 10} crystals`], 'the Player sees the exact partial toll payment');
      equal([h.player.crystals, h.rival.crystals], [0, rivalWallet + 10], 'the first payment reaches the Rival');
      assert(h.get('roll-btn').disabled && h.get('end-btn').disabled, 'the ordinary buttons stay blocked during liquidation');
      const panel = h.get('liquidation-panel');
      select(h.get('release-space'), 'shares:Fire');
      const preview = h.get('release-preview');
      equal(row(preview, 'Sale proceeds'), `${sale} C`, 'the last share uses its live market price');
      assert(preview.textContent.includes('Last asset sale') && preview.textContent.includes('returns to Base with 200'),
        'the production preview explains the imminent bankruptcy and recovery');
      h.click(panel, 'Confirm share sale');
      equal([h.player.crystals, h.player.position, h.player.direction, h.player.checkpoints, (h.player.statuses[0] ?? null), h.player.shares.Fire],
        [200, 0, 'clockwise', { A: false, B: false }, null, 0], 'the debtor recovers at Base with reset markers and status');
      equal([h.rival.crystals, h.state.activeParticipant, h.state.tollObligation, h.state.pendingObligations, h.state.matchResult],
        [rivalWallet + 10 + sale, 'rival', null, [], null], 'the Rival keeps exactly the paid toll and the match proceeds');
      assert(panel.hidden && h.state.log.some(entry => entry.text.includes(`the bank forgave ${toll - 10 - sale}`)),
        'the unpaid balance is forgiven once and the liquidation controls close');
    });
  });

  check('Spell Guard previews and cancels safely, then consumes exactly one paid spell', () => {
    fixture(h => {
      const curse = copy('card_417');
      h.player.hand = [curse];
      const guard = makeStatus('spell-guard', 'card_329', 'rival', 'rival', h.state);
      h.rival.statuses = [guard];
      const before = [h.player.crystals, h.rival.crystals];
      h.refresh();
      const openQuote = () => {
        h.get('spells-btn').click();
        h.fit(h.spell);
        const note = h.get('spell-note').textContent;
        assert(note.includes('Spell Guard will negate') && note.includes('pays the listed cost'), 'the quote shows negation and payment');
      };
      openQuote();
      h.get('spell-cancel').click();
      assert(!h.spell.open && h.rival.statuses[0] === guard && h.player.hand[0] === curse, 'cancelling keeps the spell and active Guard');
      equal([h.player.crystals, h.rival.crystals, h.state.phase, h.state.tollObligation], [...before, PHASES.SPELL, null],
        'preview and cancellation leave wallets, phase and obligations intact');
      openQuote();
      const confirm = h.get('spell-confirm');
      h.click(h.spell, 'Confirm cast · 20 C');
      confirm.click();
      equal([h.player.crystals, h.rival.crystals, (h.rival.statuses[0] ?? null), h.state.phase, h.state.pendingObligations],
        [before[0] - 20, before[1], null, PHASES.MOVE, []], 'the caster pays while the intended loss is negated');
      equal(h.player.spent.filter(item => item.instanceId === curse.instanceId), [curse], 'only one spell copy is spent');
      equal(h.state.log.filter(entry => entry.kind === 'spell' && entry.text.includes('Spell Guard negated')).length, 1,
        'the paid Guard negation commits once');
      assert(!h.spell.open && !h.get('roll-btn').disabled, 'the Player can continue to Roll');
    });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not load the production controls (HTTP ${response.status}).`);
  return response.text();
})]).then(([{ cardsById }, html]) => {
  verify(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('Increment 9 production controls cover the three historical scenarios.');
}).catch(fail);
