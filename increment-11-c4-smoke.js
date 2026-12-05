import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { button, copy, select, smokeFixture, stats } from './production-smoke-fixture.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });

  check('Gorgon and Rat Charm show both ordered permanent Hit forms and settle the landing', () => {
    fixture(h => {
      const attacker = copy('card_132');
      const equipment = copy('card_302');
      const discard = copy('card_19');
      h.player.hand.push(attacker, equipment, discard);
      const tile = h.place(1, 'rival', 'card_16', { element: 'Fire', level: 2, status: 'life-ward' });
      const original = tile.creature.instance.instanceId;
      const record = h.invade(attacker, equipment, discard);
      const transcript = h.showResult();
      const creatureEffect = transcript.indexOf('Gorgon permanently changed');
      const itemEffect = transcript.indexOf('Rat Charm permanently changed');
      assert(creatureEffect >= 0 && itemEffect > creatureEffect && transcript.includes('Life Ward was cleared'),
        'the transcript shows creature, then item, and the cleared status');
      equal([tile.owner, tile.element, tile.level, tile.status, tile.creature.instance.instanceId, tile.creature.instance.cardId],
        ['rival', 'Fire', 2, null, original, 'card_18'], 'the original defender holds the original land as Rat');
      equal(stats(tile.creature), stats(cardsById.card_18), 'the landed Rat has its printed stats');
      assert(record.events.some(event => event.type === 'landing_toll') && h.state.pendingObligations.length === 0,
        'the surviving defender’s landing toll settles once');
      equal(h.player.spent.filter(card => [discard.instanceId, equipment.instanceId].includes(card.instanceId)).length,
        2, 'the selected discard and original equipment are spent exactly once');
      h.acknowledge();
    });
  });

  check('Basilisk makes a non-Defensive target eligible for Siege Horn in the same Hit', () => {
    fixture(h => {
      const attacker = copy('card_155');
      const equipment = copy('card_253');
      h.player.hand.push(attacker, equipment);
      h.place(3, 'player', 'card_16', { element: 'Earth' });
      const tile = h.place(1, 'rival', 'card_16', { element: 'Fire', maxHealth: 60, health: 60 });
      const record = h.invade(attacker, equipment);
      const transcript = h.showResult();
      const transformation = transcript.indexOf('Basilisk permanently changed');
      const death = transcript.indexOf('Instant Death', transformation);
      assert(transformation >= 0 && death > transformation && transcript.includes('Stone Wall'),
        'the playback resolves the Stone Wall form before Instant Death');
      equal([tile.owner, tile.creature.instance.cardId], ['player', 'card_155'], 'Siege Horn capture settles to Basilisk');
      const deathEvent = record.events.find(event => event.type === 'death_checkpoint');
      assert(deathEvent?.defeated?.permanentCardId === 'card_189' && h.state.destructionHistory.some(entry => entry.cardId === 'card_189'),
        'the committed defeat identifies Stone Wall');
      h.acknowledge();
    });
  });

  check('Statue Tome transforms its opponent on Hit and the surviving wearer after combat', () => {
    fixture(h => {
      const attacker = copy('card_18');
      const tome = copy('card_249');
      h.player.hand.push(attacker, tome);
      const tile = h.place(1, 'rival', 'card_16', { element: 'Fire', attack: 15, health: 30, maxHealth: 70, status: 'life-ward' });
      const original = tile.creature.instance.instanceId;
      const record = h.invade(attacker, tome);
      const transcript = h.showResult();
      const hit = transcript.indexOf('Permanent Hit Transformation');
      const after = transcript.indexOf('Wearer Transformation');
      assert(hit >= 0 && after > hit && transcript.includes('Statue Tome permanently changed'),
        'both committed Statue Tome effects appear in chronological order');
      equal([tile.owner, tile.creature.instance.instanceId, tile.creature.instance.cardId, tile.status],
        ['rival', original, 'card_52', null], 'the surviving defender retains its copy and position');
      const settlement = record.events.find(event => event.type === 'settlement');
      equal([settlement.health.invader.exposedBaseHealth, settlement.returnedCopy.cardId], [cardsById.card_52.health, 'card_52'],
        'the wearer retains its printed Health reset through final settlement and returns as Stone Figure');
      assert(h.player.spent.some(card => card.instanceId === tome.instanceId), 'the equipped Tome is spent in settlement');
      h.acknowledge();
    });
  });

  check('Elder Mimic waits for an explicit tied board copy and charges its command once', () => {
    fixture(h => {
      const elder = h.place(1, 'player', 'card_136', { level: 3, health: 6, maxHealth: 40, status: 'life-ward' });
      const original = elder.creature.instance.instanceId;
      h.place(3, 'rival', 'card_18', { health: 3, maxHealth: 40, attack: 34 });
      h.place(5, 'player', 'card_18', { health: 4, maxHealth: 40 });
      h.move();
      h.openCommand(1);
      h.fit(h.command);
      select(h.get('command-kind'), 'activate');
      const target = h.get('command-target');
      const confirm = h.get('command-confirm');
      const options = [...target.options].filter(option => !option.disabled);
      equal(options.length, 3, 'the control lists all tied instances including itself and duplicate Rat definitions');
      assert(options.some(option => option.textContent.includes('Elder Mimic')) && confirm.disabled,
        'no tied option is preselected');
      const rival = options.find(option => option.textContent.includes('Rival'));
      assert(rival?.textContent.includes('Rat'), 'the opposing Rat is identifiable by controller');
      select(target, rival.value);
      assert(!confirm.disabled && confirm.textContent.includes('60 C') && h.get('command-preview').textContent.includes('Rat'),
        'the chosen public reference leads to an exact quote');
      const wallet = h.player.crystals;
      confirm.click();
      confirm.click();
      equal([h.player.crystals, h.state.boardActionUsed, h.command.open], [wallet - 60, true, false],
        'the command pays once and closes');
      equal([elder.creature.instance.instanceId, elder.creature.instance.cardId, elder.owner, elder.level, elder.status],
        [original, 'card_18', 'player', 3, null], 'the result keeps Mimic’s own copy and land and clears its status');
      equal(stats(elder.creature), stats(cardsById.card_18), 'the selected Rat’s training and injuries are excluded');
    });
  });

  check('Petrify requires an exact discard and transforms both participants in the same area cast', () => {
    fixture(h => {
      const petrify = copy('card_444');
      const other = copy('card_19');
      const discard = copy('card_18');
      h.player.hand.push(petrify, other, discard);
      const first = h.place(1, 'player', 'card_18', { level: 3, maxHealth: 30, health: 1, status: 'life-ward' });
      const second = h.place(3, 'rival', 'card_136', { maxHealth: 30, health: 6 });
      const trained = h.place(5, 'rival', 'card_18', { maxHealth: 31, health: 1 });
      const originals = [first, second].map(tile => tile.creature.instance.instanceId);
      h.refresh();
      h.get('spells-btn').click();
      h.fit(h.spell);
      const confirm = h.get('spell-confirm');
      assert(confirm.disabled && h.get('spell-note').textContent.includes('discard'), 'the casting dialog requires a discard before approval');
      h.spell.querySelector(`.deployment-discards input[value="${discard.instanceId}"]`).click();
      assert(!confirm.disabled && confirm.textContent.includes('150 C') && h.get('spell-note').textContent.includes('Stone Figure'),
        'the committed area quote displays the printed cost and transformation');
      const wallet = h.player.crystals;
      confirm.click();
      confirm.click();
      equal([h.player.crystals, h.player.hand, h.spell.open], [wallet - 150, [other], false], 'one approved spell and discard are consumed');
      equal(h.player.spent.filter(card => [petrify.instanceId, discard.instanceId].includes(card.instanceId)), [petrify, discard],
        'payment consumes the selected copy and the casting card');
      equal([first, second].map(tile => [tile.owner, tile.creature.instance.instanceId, tile.creature.instance.cardId, tile.status, stats(tile.creature)]),
        [['player', originals[0], 'card_52', null, stats(cardsById.card_52)], ['rival', originals[1], 'card_52', null, stats(cardsById.card_52)]],
        'both eligible occupants keep their identities and reset to printed Stone Figure stats');
      equal([first.level, trained.creature.instance.cardId, trained.creature.health, trained.creature.maxHealth],
        [3, 'card_18', 1, 31], 'the land level and above-threshold creature stay intact');
    });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not load the production dialogs (HTTP ${response.status}).`);
  return response.text();
})]).then(([{ cardsById }, html]) => {
  verify(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('C4 production controls use the shared session, rules and views.');
}).catch(fail);
