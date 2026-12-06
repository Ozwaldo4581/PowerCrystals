import { createCheckReport } from './check-report.js';
import { destroyBoardCreature } from './destruction.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture, stats } from './production-smoke-fixture.js';
import { makeStatus } from './shared-status.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const events = (record, type) => record.events.filter(event => event.type === type);
const ids = cards => cards.map(card => card.instanceId);
const give = (participant, cardId) => {
  const card = copy(cardId);
  participant.hand.push(card);
  return card;
};

function verify(cardsById, decksById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });

  check('Bone Mage pays once and creates a fresh copy of the last destroyed permanent form', () => fixture(h => {
    h.place(1, 'player', 'card_172', { element: 'Earth' });
    h.place(2, 'rival', 'card_23_1', { attack: 10, health: 5, maxHealth: 65 });
    const death = destroyBoardCreature(h.state, 2, { actor: 'player', cardId: 'card_389' });
    const crystals = h.player.crystals;
    h.move();
    h.openCommand(1);
    select(h.get('command-kind'), 'activate');
    h.fit(h.command);
    const confirm = h.get('command-confirm');
    const name = cardsById.card_23_1.name;
    assert(!confirm.disabled && confirm.textContent.includes('30 C') && h.get('command-preview').textContent.includes(name),
      'the command previews the recorded permanent definition and the activation fee');
    confirm.click();
    confirm.click();
    const [created] = h.player.hand;
    equal([h.player.crystals, h.player.hand.length, created.cardId], [crystals - 30, 1, death.cardId],
      'one activation creates one copy of the defeated definition for 30 C');
    assert(created.instanceId !== death.instance.instanceId, 'the created copy has its own identity');
    equal(h.state.destructionHistory, [death], 'the original confirmed destruction stays on the shared record');
    const commands = h.state.log.filter(entry => entry.kind === 'command');
    equal(commands.length, 1, 'the command commits exactly once');
    equal(commands[0].activationCreation?.card, created, 'the committed command identifies the exact created card');
    assert(commands[0].text.includes(name) && /hand/i.test(commands[0].text), 'the committed command names the hand card');
    assert(!h.command.open && h.state.boardActionUsed && !h.get('end-btn').disabled, 'ordinary turn controls resume');
  }));

  check('Void Horror removes every matching current copy and records only the confirmed creature death', () => fixture(h => {
    const attacker = give(h.player, 'card_186');
    const discard = give(h.player, 'card_19');
    h.place(3, 'player', 'card_16', { element: 'Earth' });
    const tile = h.place(1, 'rival', 'card_18', { element: 'Fire', level: 2, attack: 1, health: 60, maxHealth: 60 });
    const defeated = tile.creature.instance;
    const otherTile = h.place(4, 'rival', 'card_18');
    const otherRat = otherTile.creature.instance;
    const hand = ['card_18', 'card_347', 'card_18', 'card_19'].map(copy);
    const pile = ['card_365', 'card_18', 'card_435', 'card_18', 'card_18', 'card_374'].map(copy);
    h.rival.hand = [...hand];
    h.rival.drawPile = [...pile];

    const record = h.invade(attacker, null, discard);
    const transcript = h.showResult();
    const [removal] = events(record, 'victory_effect').filter(entry => entry.effect === 'remove-matching-copies');
    assert(removal, `the matching removal follows the confirmed victory (${record.events.map(event => event.effect ?? event.type).join(', ')})`);
    equal([removal.cardId, ids(removal.handRemoved), removal.pileRemoved], ['card_18', ids([hand[0], hand[2]]), 3],
      'victory names the defeated permanent definition and records the public hand removals and pile count');
    equal([ids(h.rival.hand), ids(h.rival.drawPile)], [ids([hand[1], hand[3]]), ids([pile[0], pile[2], pile[5]])],
      'the surviving hand and pile copies keep their order');
    equal(ids(h.rival.spent), ids([hand[0], hand[2], pile[1], pile[3], pile[4]]),
      'only exact matching instances are removed from the two zones');
    equal([h.state.destructionCount, ids(h.state.destructionHistory.map(death => death.instance)), otherTile.creature.instance],
      [1, [defeated.instanceId], otherRat], 'the shared death record and other deployed copies are preserved');
    assert(transcript.includes('On Victory') && transcript.includes('Rat') && /draw pile/i.test(transcript) &&
      !transcript.includes(cardsById.card_365.name), 'playback summarizes the removals and keeps unrelated pile cards private');
    equal([tile.owner, tile.level, tile.creature.instance, events(record, 'landing_toll').length],
      ['player', 2, attacker, 0], 'the surviving invader settles at the original land level without toll');
    h.acknowledge();
    equal(h.state.battleHistory.length, 1, 'Continue keeps the committed battle and its effects');
  }));

  for (const count of [2, 6]) {
    const atCapacity = count === 6;
    check(atCapacity ? 'Seraph sends a forced return to spent when the off-turn hand is full' :
      'Seraph reverts a temporary form before returning a fresh creature at printed stats', () => {
      const sounds = [];
      fixture(h => {
        const seraph = give(h.player, 'card_197');
        h.place(3, 'player', 'card_16', { element: 'Air' });
        const tile = h.place(1, 'rival', atCapacity ? 'card_52' : 'card_16', { element: 'Earth', level: 3, attack: 9, health: 13 });
        if (!atCapacity) h.rival.statuses = [makeStatus('beast-form', 'card_413', 'rival', 'rival', h.state)];
        const original = tile.creature.instance;
        const definition = cardsById[original.cardId];
        const hand = Array.from({ length: count }, () => copy('card_347'));
        h.rival.hand = [...hand];
        const record = h.invade(seraph);
        let returnedFrame;
        const transcript = h.showResult(() => {
          if (h.combat.querySelector('.combat-step')?.textContent.includes('Forced Return')) {
            const defender = h.combat.querySelector('.combat-fighter.defender');
            returnedFrame = [defender.classList.contains('combat-returned'), defender.classList.contains('combat-defeated')];
          }
        });
        const [returned] = events(record, 'forced_hand_return');
        const zone = atCapacity ? 'spent' : 'hand';
        equal([returned.controller, returned.to, returned.from.instanceId, returned.returnedCard.cardId, stats(returned.returnedCard)],
          ['rival', zone, original.instanceId, original.cardId, stats(definition)], 'return uses the original definition and resets its stats');
        const freshId = returned.returnedCard.instanceId;
        assert(freshId !== original.instanceId, 'the card created by the return has a fresh identity');
        equal(ids(h.rival.hand), [...ids(hand), ...(zone === 'hand' ? [freshId] : [])], 'the hand changes only if the incoming card fits');
        equal(ids(h.rival.spent), zone === 'spent' ? [freshId] : [], 'full-hand disposal affects only the new copy');
        equal([h.state.destructionCount, events(record, 'death_checkpoint').length, events(record, 'death_replacement').length,
          events(record, 'victory_effect').length, events(record, 'timed_bounty').length, h.state.pendingDiscard],
          [0, 0, 0, 0, 0, null], 'a forced return creates no death-related effect or overflow choice');
        equal(events(record, 'strike').map(event => event.role), ['invader'], 'the returned defender loses its remaining attack');
        equal(returnedFrame, [true, false], 'the playback marks the participant as returned');
        assert(transcript.includes('Forced Return') && transcript.includes(definition.name) &&
          (zone === 'hand' || /full/i.test(transcript)), 'playback shows the fresh return and its destination');
        if (!atCapacity) {
          const [reversion] = events(record, 'temporary_reversion');
          equal([reversion.from.cardId, reversion.to.cardId, reversion.escaped], ['card_56', original.cardId, true],
            'the eligible current form reverts to the underlying card with printed Max Health below 50');
          assert(record.events.indexOf(reversion) < record.events.indexOf(returned) &&
            transcript.includes('Thunder Lizard reverted to Mercenary before its forced return.'), 'playback shows the reversion before the return');
        }
        equal(sounds.filter(cue => cue === 'card_destroy').length, 0, 'the return plays without a death cue');
        equal([tile.owner, tile.level, tile.creature.instance, events(record, 'landing_toll').length],
          ['player', 3, seraph, 0], 'the surviving invader takes the reserved land at the original level without toll');
        h.acknowledge();
      }, { sfx: cue => sounds.push(cue) });
    });
  }

  check('Defending Seraph returns the invader and holds the original territory at its landing toll', () => fixture(h => {
    const pumpkin = give(h.player, 'card_244');
    h.place(2, 'player', 'card_16', { element: 'Earth' });
    h.place(3, 'player', 'card_16', { element: 'Fire' });
    const tile = h.place(1, 'rival', 'card_197', { element: 'Earth', level: 2 });
    const defender = tile.creature.instance;
    const crystals = h.player.crystals;
    const record = h.invade(pumpkin);
    const transcript = h.showResult();
    const [returned] = events(record, 'forced_hand_return');
    equal([returned.role, returned.controller, returned.from.instanceId, ids(h.player.hand)],
      ['invader', 'player', pumpkin.instanceId, [returned.returnedCard.instanceId]], 'the invader enters hand as one fresh copy');
    equal([tile.owner, tile.level, tile.creature.instance, events(record, 'strike').map(event => event.role)],
      ['rival', 2, defender, ['defender']], 'Rival keeps the original guardian and no returned invader strikes');
    const [toll] = events(record, 'landing_toll');
    equal(h.player.crystals, crystals - cardsById.card_244.costCrystals - toll.amount, 'settlement pays only deployment and landing toll');
    assert(transcript.includes('Forced Return') && transcript.includes(`Landing toll: ${toll.amount} C`) &&
      h.combat.querySelector('#combat-title').textContent === 'Defender Holds', 'the result shows the return, surviving defender and toll');
    h.acknowledge();
    equal(h.state.destructionHistory.length, 0, 'acknowledgment leaves the destruction ledger empty');
  }));

  check('A Rival-recipe Chaos Blade redraws six exact copies before the next committed strike', () => {
    const recipe = { ...decksById.rival_fixed.recipe, card_16: decksById.rival_fixed.recipe.card_16 - 1, card_256: 1 };
    fixture(h => {
      const blade = [...h.rival.hand, ...h.rival.drawPile].find(card => card.cardId === 'card_256');
      assert(blade, 'the explicit test Rival recipe supplies Chaos Blade');
      h.rival.hand = [blade];
      h.rival.drawPile = h.rival.drawPile.filter(card => card.instanceId !== blade.instanceId);
      h.player.hand = [];
      const attacker = give(h.player, 'card_191');
      const hand = ['card_347', 'card_19', 'card_435'].map(cardId => give(h.player, cardId));
      const pile = ['card_365', 'card_18', 'card_18', 'card_19', 'card_16', 'card_374', 'card_424'].map(copy);
      h.player.drawPile = [...pile];
      const tile = h.place(1, 'rival', 'card_18', { element: 'Water', attack: 5, health: 30, maxHealth: 30, level: 2 });
      const defender = tile.creature.instance;

      const record = h.invade(attacker);
      const transcript = h.showResult();
      const equipped = record.fighters.defender.equipment;
      equal([equipped.instanceId, equipped.attack, equipped.health, equipped.cost], [blade.instanceId, 40, 40, 80],
        'the Rival equipment reveal uses the exact Special copy, bonuses and fee');
      const [redraw] = events(record, 'hit_effect').filter(entry => entry.effect === 'redraw-hand');
      const expectedDraws = pile.slice(1).reverse();
      equal([ids(redraw.discarded), ids(redraw.drawn)], [ids(hand), ids(expectedDraws)],
        'the committed effect discards the post-deployment hand and draws the exact top six instances');
      equal([ids(h.player.hand), ids(h.player.drawPile)], [ids(expectedDraws), [pile[0].instanceId]],
        'the six-card hand and the unseen remainder are preserved through settlement');
      const [first, second] = events(record, 'strike');
      assert(first.role === 'defender' && second.role === 'invader' &&
        record.events.indexOf(first) < record.events.indexOf(redraw) && record.events.indexOf(redraw) < record.events.indexOf(second),
      'the card replacement commits before the other creature strikes');
      assert(transcript.includes('Chaos Blade') && /discard/i.test(transcript) && /(?:draw|drew)/i.test(transcript) &&
        !transcript.includes(cardsById.card_365.name), 'the committed text shows the hand change and keeps remaining order private');
      equal([tile.owner, tile.level, tile.creature.instance, h.state.destructionCount],
        ['rival', 2, defender, 0], 'both combatants survive and no discard enters the creature destruction ledger');
      h.acknowledge();
    }, { decksById: { ...decksById, rival_fixed: { ...decksById.rival_fixed, recipe } } });
  });
}

try {
  const [{ cardsById, decksById }, markup] = await Promise.all([
    loadPlayableCatalog(),
    fetch('./index.html').then(response => response.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
  ]);
  verify(cardsById, decksById, markup);
  finish('D2 production controls display committed hand, pile and combat changes.');
} catch (error) { fail(error); }
