import { createCheckReport } from './check-report.js';
import { landingToll } from './economy.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { button, copy, smokeFixture, stats } from './production-smoke-fixture.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const events = (record, type) => record.events.filter(event => event.type === type);
const settlement = record => events(record, 'settlement')[0];
const give = (participant, cardId) => {
  const card = copy(cardId);
  participant.hand.push(card);
  return card;
};

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });

  for (const [cardId, revivedId] of [['card_22', 'card_56'], ['card_30', 'card_18']]) {
    const { name } = cardsById[cardId];
    const revived = cardsById[revivedId];
    check(`${name} falls before ${revived.name} appears and holds the land at its final toll`, () => {
      const sounds = [];
      fixture(h => {
        const attacker = give(h.player, 'card_16');
        const tile = h.place(1, 'rival', cardId, { health: 10, maxHealth: 70, attack: 5, level: 2, status: 'poison' });
        const original = tile.creature.instance;
        const wallet = h.player.crystals;
        equal(landingToll(h.state, 'player', 1), 0, 'the original Bones occupant has a zero toll');
        const record = h.invade(attacker);
        const frames = new Map();
        const transcript = h.showResult(() => {
          const heading = h.combat.querySelector('.combat-step')?.textContent;
          const defender = h.combat.querySelector('.combat-fighter.defender');
          if (heading && defender) frames.set(heading, {
            name: defender.querySelector('h3').textContent,
            attack: defender.querySelector('.combat-stats dd').textContent,
            health: defender.querySelector('.combat-pool.persistent strong').textContent,
            defeated: defender.classList.contains('combat-defeated'),
            poisoned: Boolean(defender.querySelector('[data-combat-status="poison"]')),
          });
        });
        const confirmed = [...frames].find(([text]) => text.includes('Destruction Confirmed'))?.[1];
        const returned = [...frames].find(([text]) => text.includes('Creature Revived'))?.[1];
        equal([confirmed?.name, confirmed?.defeated], [name, true], 'the original defeated creature is rendered on its destruction frame');
        equal(returned, { name: revived.name, attack: String(revived.attack), health: `${revived.health} / ${revived.maxHealth}`,
          defeated: false, poisoned: false }, 'the replacement has printed stats and cleared status on the revival frame');
        assert(transcript.indexOf('Destruction Confirmed') < transcript.indexOf('Creature Revived') &&
          transcript.indexOf('Creature Revived') < transcript.indexOf('Territory Settlement') && transcript.includes('Landing toll: 60 C'),
          'the transcript presents destruction, revival, final ownership and actual toll in order');
        const [replacement] = events(record, 'death_replacement');
        equal([replacement.defeated.instanceId, replacement.replacement.instanceId, replacement.replacement.cardId],
          [original.instanceId, tile.creature.instance.instanceId, revivedId], 'the playback event records the old and fresh permanent copies');
        assert(tile.creature.instance.instanceId !== original.instanceId, 'the new occupant has a different match identity');
        equal([tile.owner, tile.level, tile.status ?? null, stats(tile.creature)], ['rival', 2, null, stats(revived)],
          'the revived defender holds the original level with its printed stats');
        equal(h.state.destructionHistory.map(death => death.instance.instanceId), [original.instanceId], 'the confirmed death remains on the ledger');
        equal([events(record, 'strike').length, events(record, 'landing_toll').map(event => event.amount), h.player.crystals],
          [1, [60], wallet - cardsById.card_16.costCrystals - 60], 'there is no replacement deployment fee or new strike and the final toll is paid once');
        equal(sounds.filter(id => id === 'card_destroy').length, 1, 'the original destruction plays its cue once');
        h.click(h.combat, 'Replay presentation');
        equal(h.showResult(), transcript, 'the same committed sequence can be reviewed before Continue');
        equal(sounds.filter(id => id === 'card_destroy').length, 1, 'review does not replay the original destruction cue');
        const continueButton = button(h.combat, 'Continue');
        assert(continueButton && h.state.combatResult?.record === record, 'the completed battle still requires its own Continue');
        const bounds = continueButton.getBoundingClientRect();
        assert(bounds.width > 0 && bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight,
          'Continue remains reachable in the viewport');
        h.acknowledge();
        equal(h.state.battleHistory.length, 1, 'acknowledgment does not settle the battle again');
      }, { sfx: id => sounds.push(id) });
    });
  }

  check('Ashbird returns to the player as a fresh hand card after a failed invasion', () => fixture(h => {
    const ashbird = give(h.player, 'card_95');
    h.place(1, 'rival', 'card_16');
    const record = h.invade(ashbird);
    const transcript = h.showResult();
    const [returned] = events(record, 'defeat_hand_return');
    equal([returned.defeated.instanceId, returned.controller, returned.to], [ashbird.instanceId, 'player', 'hand'],
      'the defeated original is recorded separately from the fresh return');
    const handCards = h.player.hand.filter(card => card.cardId === 'card_95');
    equal(handCards.map(card => card.instanceId), [returned.replacement.instanceId], 'the hand receives exactly one fresh Ashbird');
    assert(ashbird.instanceId !== handCards[0].instanceId && !h.state.pendingDiscard, 'there is a distinct return identity without a discard choice');
    assert(transcript.includes('Fresh Hand Return') && transcript.includes('Ashbird') && transcript.includes('hand'),
      'playback names Ashbird and its hand destination');
    equal(events(record, 'death_replacement').length, 0, 'a hand return never creates a board occupant');
    h.acknowledge();
  }));

  check('A full Rival hand automatically disposes of the fresh off-turn Ashbird', () => fixture(h => {
    const attacker = give(h.player, 'card_16');
    const tile = h.place(1, 'rival', 'card_95', { element: 'Water', level: 2 });
    const original = tile.creature.instance;
    const fullHand = Array.from({ length: 6 }, () => copy('card_347'));
    h.rival.hand.splice(0, h.rival.hand.length, ...fullHand);
    const record = h.invade(attacker);
    const transcript = h.showResult();
    const [returned] = events(record, 'defeat_hand_return');
    equal([returned.controller, returned.to, returned.defeated.instanceId], ['rival', 'spent', original.instanceId],
      'a defeated off-turn Ashbird creates a forced disposal outcome');
    equal(h.rival.hand, fullHand, 'the full hand is preserved');
    equal(h.rival.spent.filter(card => card.cardId === 'card_95').map(card => card.instanceId), [returned.replacement.instanceId],
      'only the new Ashbird copy is disposed of');
    assert(!h.state.pendingDiscard && /full/i.test(transcript) && transcript.includes('Fresh Hand Return'),
      'the committed result explains disposal without a discard prompt');
    equal([tile.owner, tile.level, tile.creature.instance, events(record, 'landing_toll').length], ['player', 2, attacker, 0],
      'the live invader takes the preserved territory without paying toll');
    h.acknowledge();
  }));

  check('Bone Brooch replaces Ashbird in combat and the failed invader returns as Skeleton Guard', () => fixture(h => {
    const ashbird = give(h.player, 'card_95');
    const brooch = give(h.player, 'card_295');
    const tile = h.place(1, 'rival', 'card_16');
    const wallet = h.player.crystals;
    const record = h.invade(ashbird, brooch);
    const transcript = h.showResult();
    const [replacement] = events(record, 'death_replacement');
    equal([replacement.source.instanceId, replacement.replacement.cardId, events(record, 'defeat_hand_return').length],
      [brooch.instanceId, 'card_50', 0], 'the committed equipment takes priority over the innate return');
    assert(transcript.includes('Bone Brooch') && transcript.includes('Skeleton Guard') && transcript.includes('Creature Revived'),
      'playback names the item and replacement');
    const returned = settlement(record).returnedCopy;
    equal([returned.cardId, returned.fromInstanceId, tile.owner], ['card_50', replacement.replacement.instanceId, 'rival'],
      'the final invader returns as the actual replacement');
    assert(h.player.hand.some(card => card.instanceId === returned.instanceId) && !h.player.hand.some(card => card.cardId === 'card_95'),
      'the fresh replacement card is received without an Ashbird copy');
    equal(h.player.spent.filter(card => card.instanceId === brooch.instanceId).length, 1, 'the original attachment is consumed once');
    equal(h.player.crystals, wallet - cardsById.card_95.costCrystals - cardsById.card_295.costCrystals - landingToll(h.state, 'player', 1),
      'only original deployment, equipment and final landing toll are charged');
    h.acknowledge();
  }));

  check('Rakshasa and Tithe Pike choices resolve before Bone Brooch revival and final Continue', () => fixture(h => {
    const attacker = give(h.player, 'card_175');
    const pike = give(h.player, 'card_281');
    h.place(3, 'player', 'card_16', { element: 'Earth' });
    const tile = h.place(1, 'rival', 'card_239', { element: 'Fire', health: 10, level: 2 });
    const original = tile.creature.instance;
    const brooch = give(h.rival, 'card_295');
    Object.assign(h.rival.shares, { Fire: 10, Water: 10 });
    h.beginInvasion(attacker, pike);
    for (const source of ['Rakshasa', 'Tithe Pike']) {
      h.drainFrames();
      h.fit(h.combat);
      const decision = h.state.combatChoice;
      assert(decision?.controller === 'player' && h.combat.querySelector('.combat-body').textContent.includes(source),
        `${source} presents the required player choice`);
      equal([events(decision.record, 'death_checkpoint').length, events(decision.record, 'death_replacement').length, tile.level],
        [1, 0, 2], 'the recorded death and reserved land persist while replacement awaits the choice');
      equal(h.state.destructionHistory.map(death => death.instance.instanceId), [original.instanceId], 'the suspended checkpoint commits the death once');
      assert(!button(h.combat, 'Continue') && !h.state.combatResult, 'the mandatory choice is separate from final Continue');
      const control = h.combat.querySelector('.combat-controls button');
      assert(control && !control.disabled, 'a current legal choice is enabled');
      control.click();
    }
    const record = h.state.combatResult?.record;
    h.showResult();
    const types = record.events.map(event => event.type);
    assert(types.lastIndexOf('victory_effect') < types.indexOf('death_replacement') && types.indexOf('death_replacement') < types.indexOf('settlement'),
      'the commitments resume at replacement and settle after it');
    equal(events(record, 'death_replacement').map(event => event.source.instanceId), [brooch.instanceId], 'the Rival’s committed Brooch provides revival');
    equal([tile.owner, tile.creature.instance.cardId, tile.level, h.state.battleHistory.length, h.state.destructionHistory.length],
      ['rival', 'card_50', 2, 1, 1], 'the actual revived guardian settles once with the original death retained');
    h.acknowledge();
  }));

  check('Burst Balloon resolves its nested death before Rat Bones replacement and settlement', () => fixture(h => {
    const attacker = give(h.player, 'card_201');
    const discard = give(h.player, 'card_19');
    h.place(3, 'player', 'card_16', { element: 'Air' });
    const tile = h.place(1, 'rival', 'card_30', { element: 'Fire', health: 10, level: 2 });
    const original = tile.creature.instance;
    const record = h.invade(attacker, null, discard);
    const transcript = h.showResult();
    equal(events(record, 'death_checkpoint').map(event => event.defeated.instanceId), [original.instanceId, attacker.instanceId],
      'the opponent death and victory self-destruction both remain confirmed');
    equal(h.state.destructionHistory.map(death => death.instance.instanceId), [original.instanceId, attacker.instanceId],
      'the ledger preserves nested death order');
    assert(transcript.lastIndexOf('Destruction Confirmed') < transcript.indexOf('Creature Revived'),
      'both death frames precede the fresh replacement frame');
    equal([tile.owner, tile.creature.instance.cardId, tile.level, events(record, 'landing_toll').map(event => event.amount)],
      ['rival', 'card_18', 2, [60]], 'the replacement holds the reserved level and charges one toll');
    h.acknowledge();
  }));

  check('The next original strike destroys the revived Rat before a second victory choice', () => {
    const sounds = [];
    fixture(h => {
      const attacker = give(h.player, 'card_175');
      const batons = give(h.player, 'card_320');
      h.place(3, 'player', 'card_16', { element: 'Earth' });
      const tile = h.place(1, 'rival', 'card_30', { element: 'Fire', level: 2 });
      const original = tile.creature.instance;
      Object.assign(h.rival.shares, { Fire: 10, Water: 10, Air: 10 });

      h.beginInvasion(attacker, batons);
      h.drainFrames();
      h.fit(h.combat);
      const first = h.state.combatChoice;
      equal([first?.defeated.instanceId, first?.options.length, events(first.record, 'death_replacement').length],
        [original.instanceId, 3, 0], 'the first victory choice suspends before the original defender revives');
      h.combat.querySelector('.combat-controls button').click();

      const resumed = new Map();
      h.drainFrames(() => {
        const step = h.combat.querySelector('.combat-step')?.textContent;
        const defender = h.combat.querySelector('.combat-fighter.defender');
        if (step && defender) resumed.set(step, [defender.querySelector('h3').textContent, defender.classList.contains('combat-defeated')]);
      });
      h.fit(h.combat);
      const second = h.state.combatChoice;
      const [replacement] = events(second.record, 'death_replacement');
      equal([second.defeated.instanceId, second.options.length, events(second.record, 'strike').map(event => event.attempt)],
        [replacement.replacement.instanceId, 2, [1, 2]], 'the second choice is caused by the later original strike on the fresh Rat');
      const revived = [...resumed].find(([step]) => step.includes('Creature Revived'));
      const destroyed = [...resumed].find(([step]) => step.includes('Destruction Confirmed'));
      equal([revived?.[1], destroyed?.[1]], [['Rat', false], ['Rat', true]],
        'resumed frames show the fresh Rat alive, then its own confirmed destruction');
      assert(destroyed[0].includes("Rat's destruction") && !button(h.combat, 'Continue') && h.state.battleHistory.length === 0,
        'the new destruction names Rat and the second choice still suspends final settlement');
      equal(sounds.filter(id => id === 'card_destroy').length, 2, 'each committed destruction plays once across the two choice segments');
      h.combat.querySelector('.combat-controls button').click();

      const record = h.state.combatResult?.record;
      const transcript = h.showResult();
      equal([tile.owner, tile.level, h.state.battleHistory.length, events(record, 'landing_toll').length],
        ['player', 2, 1, 0], 'the second confirmed death allows one final capture without toll');
      equal(h.state.destructionHistory.map(death => death.instance.instanceId), [original.instanceId, replacement.replacement.instanceId],
        'the destruction ledger retains both distinct permanent copies');
      assert(transcript.indexOf('Rat Bones\'s destruction') < transcript.indexOf('Creature Revived') &&
        transcript.indexOf('Creature Revived') < transcript.indexOf("Rat's destruction"), 'result playback keeps both deaths and the intervening revival in order');
      h.acknowledge();
    }, { sfx: id => sounds.push(id) });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not load the production dialogs (HTTP ${response.status}).`);
  return response.text();
})]).then(([{ cardsById }, html]) => {
  verify(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('C5 production controls display and acknowledge committed death replacements.');
}).catch(fail);
