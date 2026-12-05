import { createCheckReport } from './check-report.js';
import { createHandsView } from './hands-view.js';
import { createLiquidationView } from './liquidation-view.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture } from './production-smoke-fixture.js';
import { canDiscard } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function verify(cards, markup) {
  const fixture = smokeFixture(cards, markup, { assert, equal });
  const history = state => state.destructionHistory.map(death => death.cardId);
  function setHand(participant, ...ids) {
    participant.hand = ids.map(copy);
    return participant.hand;
  }

  check('B1 Blood Noble heals persistent Health through a successful physical Hit', () => {
    fixture(h => {
      const [rat] = setHand(h.player, 'card_18');
      const tile = h.place(1, 'rival', 'card_187', { element: 'Fire', health: 25 });
      const record = h.invade(rat);
      assert(h.showResult().includes('Blood Noble gained 10 Health from its hit'), 'the combat dialog attributes the successful drain');
      const drain = record.events.find(event => event.type === 'hit_effect' && event.sourceCardId === 'card_187');
      equal([drain.from, drain.to, tile.creature.health, history(h.state)], [5, 15, 15, ['card_18']],
        'First strike damage and later base healing are each applied once');
      h.acknowledge();
    });
  });

  check('B1 Sulfur Wisp confirms revenge destruction before vacancy and toll', () => {
    fixture(h => {
      const [rat] = setHand(h.player, 'card_18');
      const tile = h.place(1, 'rival', 'card_100', { element: 'Air', level: 4, health: 10 });
      const record = h.invade(rat);
      assert(h.showResult().includes('Sulfur Wisp removed'), 'the defeat retaliation appears in the transcript');
      equal(history(h.state), ['card_100', 'card_18'], 'retaliation is confirmed after the original death');
      equal([tile.owner, tile.level, record.events.some(event => event.type === 'landing_toll')], [null, 1, false],
        'the vacant territory resets without toll');
      h.acknowledge();
    });
  });

  check('B1 Blight Knife destroys a Regenerates defender before the final capture', () => {
    fixture(h => {
      const [rat, knife] = setHand(h.player, 'card_18', 'card_264');
      const tile = h.place(1, 'rival', 'card_188', { element: 'Earth', attack: 0, level: 3 });
      const record = h.invade(rat, knife);
      assert(h.showResult().includes('Blight Knife destroyed Poison Cap'), 'the anti-regeneration effect has a playback frame');
      const death = h.state.destructionHistory[0];
      equal([death.cardId, death.previousStats.health, tile.owner, tile.level], ['card_188', 50, 'player', 3],
        'the full-Health defender dies and the Rat captures the reserved land');
      assert(record.events.every(event => event.type !== 'landing_toll'), 'capture carries no toll');
      h.acknowledge();
    });
  });

  check('B1 Oracle suspends a Rival invasion for the off-turn Player’s overflow choice', () => {
    let samples = 0;
    fixture(h => {
      const playerCards = setHand(h.player, 'card_19', 'card_18', 'card_16', 'card_16', 'card_16', 'card_16');
      const retired = playerCards[0];
      const drawn = copy('card_50');
      h.player.drawPile = [drawn];
      setHand(h.rival, 'card_16');
      h.rival.crystals = 500;
      const tile = h.place(1, 'player', 'card_119', { element: 'Fire', level: 3, health: 1 });
      h.spell.close();
      h.drainWork();
      h.click(h.combat, 'Pass · 0 C');
      h.drainWork();
      const pending = h.state.pendingDiscard;
      equal([pending?.actor, pending?.drawId, h.state.activeParticipant, h.player.hand.length, h.state.battleHistory.length],
        ['player', drawn.instanceId, 'rival', 7, 0], 'the Player, on the Rival turn, must resolve the newly drawn copy first');
      assert(!h.combat.open && tile.owner === 'player', 'the fight has not settled behind the overflow');

      const container = document.importNode(markup.getElementById('public-hands'), true);
      const discard = document.importNode(markup.getElementById('confirm-discard'), true);
      h.command.parentElement.append(container, discard);
      const view = createHandsView(container, document.createElement('div'));
      view.show({ ...h.player, remaining: h.player.drawPile.length }, cards, null, instanceId => {
        h.session.inspectCard(instanceId);
        discard.disabled = !canDiscard(h.state, 'player', instanceId, pending.drawId);
        discard.onclick = () => h.session.confirmDiscard(instanceId, pending.drawId);
      }, new Set());
      container.querySelector('.hand-slot button').click();
      assert(!discard.disabled, 'the selected original card can be discarded through the hand control');
      discard.click();
      assert(h.showResult().includes('Oracle'), 'the committed original fight resumes');
      equal([tile.owner, h.player.hand.length, h.player.hand.includes(drawn), h.player.spent.includes(retired), h.state.battleHistory.length],
        ['rival', 6, true, true, 1], 'overflow and the original battle each settle exactly once');
      h.acknowledge();
    }, { rng: () => samples++ === 0 ? .75 : 0 });
  });

  check('B1 Gravestone uses the defeated wearer’s current draw pile', () => {
    fixture(h => {
      const [rat, gravestone, retained] = setHand(h.player, 'card_18', 'card_319', 'card_19');
      const drawn = ['card_16', 'card_18', 'card_50'].map(copy);
      h.player.drawPile = drawn.slice();
      h.place(1, 'rival', 'card_16', { element: 'Fire' });
      const record = h.invade(rat, gravestone);
      assert(h.showResult().includes('Gravestone'), 'the reveal and defeat draws are presented');
      equal([h.player.hand, h.player.drawPile, history(h.state)], [[retained, ...drawn.toReversed()], [], ['card_18']],
        'the tool draws from only the current pile');
      const effect = record.events.find(event => event.type === 'defeat_effect' && event.sourceCardId === 'card_319');
      equal([effect?.count, h.player.spent.includes(gravestone)], [3, true], 'the equipped copy is paid and resolved once');
      h.acknowledge();
    });
  });

  check('B2 Ferryman protects with an empty wallet before liquidation and the frozen landing toll', () => {
    fixture(h => {
      const [rat] = setHand(h.player, 'card_18');
      h.player.crystals = h.rival.crystals = 0;
      h.rival.shares.Water = 8;
      const tile = h.place(1, 'rival', 'card_115', { element: 'Fire', attack: 0, level: 2 });
      const asset = h.place(3, 'player', 'card_16', { level: 4 });
      const record = h.invade(rat);
      const toll = record.events.find(event => event.type === 'landing_toll');
      assert(h.showResult().includes('Ferryman prevented all 20 damage and incurred a 40 C obligation'), 'the protected strike freezes its price');
      const debts = [h.state.tollObligation, ...h.state.pendingObligations];
      equal([tile.creature.health, debts.map(({ kind, amount }) => [kind, amount])],
        [30, [['combat-immunity', 40], ['toll', toll.amount]]], 'the toll waits behind the paid protection');
      h.acknowledge();
      h.drainWork();
      equal([h.state.tollObligation.debtor, h.state.tollObligation.amount, h.state.tollObligation.remaining],
        ['player', toll.amount, toll.amount], 'liquidation restores the original toll quote');

      const panel = document.importNode(markup.getElementById('liquidation-panel'), true);
      h.command.parentElement.append(panel);
      createLiquidationView(panel, h.session, cards, h.get('end-btn')).render(h.state);
      assert(!panel.hidden, 'the production liquidation panel exposes the due toll');
      select(panel.querySelector('#release-space'), '3');
      h.click(panel, 'Confirm release');
      equal([asset.owner, h.state.tollObligation.status, h.state.pendingObligations.length, h.state.battleHistory.length],
        [null, 'paid', 0, 1], 'the selected asset pays the frozen toll with no duplicate battle');
    });
  });

  check('B2 Bounty cast credits one lethal Mirror Pendant reflection', () => {
    fixture(h => {
      const [rat, mirror, bounty] = setHand(h.player, 'card_18', 'card_265', 'card_394');
      const tile = h.place(1, 'rival', 'card_16', { element: 'Fire' });
      h.session.inspectCard(bounty.instanceId);
      h.get('spells-btn').click();
      const picker = h.get('spell-target');
      select(picker, [...picker.options].find(option => option.textContent.includes('Player')).value);
      const confirm = h.get('spell-confirm');
      assert(!confirm.disabled, 'Bounty has a legal Player target');
      confirm.click();
      const wallet = h.player.crystals;
      const record = h.invade(rat, mirror);
      const transcript = h.showResult();
      const payouts = record.events.filter(event => event.type === 'timed_bounty');
      assert(transcript.includes('Reflection') && transcript.includes('Bounty awarded 200 C'), 'confirmed reflection and Bounty appear in playback');
      equal([tile.owner, payouts.length, h.player.crystals], ['player', 1, wallet - cards.card_265.costCrystals + 200],
        'the reflection capture pays only once');
      h.acknowledge();
    });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not load the production dialogs (HTTP ${response.status}).`);
  return response.text();
})]).then(([{ cardsById }, html]) => {
  verify(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('B1–B2 scenarios drive the production session and controls.');
}).catch(fail);
