import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture, stats } from './production-smoke-fixture.js';
import { PHASES } from './rules.js';
import { makeStatus } from './shared-status.js';
import { renderInspector } from './ui.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });
  function openWallShape(h) {
    const spell = copy('card_475');
    h.player.hand = [spell];
    h.refresh();
    h.get('spells-btn').click();
    h.fit(h.spell);
    assert(h.get('spell-card').selectedOptions[0].textContent.includes('Wall Shape'), 'the production picker selects Wall Shape from the actual hand');
    return spell;
  }
  function chooseTerritory(h, name) {
    const picker = h.get('spell-target');
    const option = [...picker.options].find(option => option.value && option.textContent.includes(name));
    assert(option, `${name} is an available target`);
    select(picker, option.value);
  }
  function verifyOccupant(h, spaceId, original, cardId, owner, terrain, level) {
    const tile = h.state.territories[spaceId];
    const definition = cardsById[cardId];
    const { attack, health, maxHealth } = definition;
    equal([tile.creature.instance.instanceId, tile.creature.instance.cardId, tile.owner, tile.element, tile.level, tile.status],
      [original, cardId, owner, terrain, level, undefined], 'the named outcome keeps its match identity, controller and land while clearing status');
    equal(stats(tile.creature), stats(definition), 'the permanent stats are reset to their printed values');
    h.session.inspect(spaceId);
    const inspector = h.get('inspector');
    renderInspector(inspector, h.state, cardsById);
    const fields = Object.fromEntries([...inspector.querySelectorAll('.row')].map(row => [row.firstChild.textContent, row.lastChild.textContent]));
    equal([fields.Creature, fields.Attack, fields.Health, fields.Terrain, fields.Level, fields.Status],
      [definition.name, String(attack), `${health} / ${maxHealth}`, terrain, String(level), undefined],
      'the production Inspector renders the result and its exact stats without the old status');
    equal([h.state.destructionHistory.length, h.state.battleHistory.length, h.state.quickAction],
      [0, 0, null], 'the named change produces no destruction, combat or quick action');
  }
  function verifyPaidSpell(h, spell, wallet, result, affinity) {
    equal([h.player.crystals, h.player.hand, h.player.spent.filter(copy => copy.instanceId === spell.instanceId),
      h.state.phase, h.state.boardActionUsed, h.spell.open], [wallet - 80, [], [spell], PHASES.MOVE, false, false],
      'exactly one payment and hand removal advance the spell phase without spending the board action');
    assert(!h.get('roll-btn').hidden && !h.get('roll-btn').disabled, 'Roll is available following the spell');
    const casts = h.state.log.filter(entry => entry.sourceInstanceId === spell.instanceId && entry.action === 'cast');
    equal(casts.map(entry => [entry.cost, entry.transformations.map(change => change.toCardId), entry.spellChoice?.optionId]),
      [[80, [result], affinity]], 'one logged cast records the exact transformation and any selected affinity');
  }

  check('Dragon Egg previews and cancels safely, then pays 100 C for the one committed dragon', () => {
    let calls = 0;
    let sample = 0;
    fixture(h => {
      const tile = h.place(1, 'player', 'card_14', { element: 'Water', level: 3, attack: 20, health: 8, maxHealth: 50, status: 'life-ward' });
      const original = tile.creature.instance.instanceId;
      const wallet = h.player.crystals;
      h.move();
      const before = calls;
      const openAbility = () => {
        h.openCommand(1);
        select(h.get('command-kind'), 'activate');
        h.fit(h.command);
        assert(!h.get('command-confirm').disabled && h.get('command-confirm').textContent.includes('100 C') &&
          h.get('command-preview').textContent.includes('five dragons with equal probability'),
          'the production command quotes the legal 100 C activation and its possible outcomes');
      };
      openAbility();
      h.get('command-cancel').click();
      equal([h.player.crystals, tile.creature.instance.cardId, tile.status?.id, h.state.boardActionUsed, calls],
        [wallet, 'card_14', 'life-ward', false, before], 'the uncommitted preview and cancel preserve state, payment and RNG');
      openAbility();
      sample = 0.25;
      const confirm = h.get('command-confirm');
      confirm.click();
      confirm.click();
      equal([h.player.crystals, h.command.open, h.state.boardActionUsed, calls], [wallet - 100, false, true, before + 1],
        'the button commits one command, one fee and one RNG sample');
      sample = 0.9;
      for (let render = 0; render < 2; render++) {
        h.refresh();
        verifyOccupant(h, 1, original, 'card_103', 'player', 'Water', 3);
      }
      const committed = h.state.log.filter(entry => entry.kind === 'command' && entry.sourceCardId === 'card_14');
      equal(committed.map(entry => [entry.cost, entry.transformation?.toCardId]), [[100, 'card_103']],
        'one logged command records the fee and sampled definition');
      assert(committed[0].text.includes('Magma Dragon'), 'the visible event log names the sampled Magma Dragon');
      equal(calls, before + 1, 'repeated rendering cannot reroll the dragon');
      assert(!h.get('end-btn').disabled, 'the ordinary end-turn control is available after evolution');
    }, { rng: () => { calls++; return sample; } });
  });

  check('Wall Shape applies a single-affinity transformation using the occupant instead of terrain', () => {
    let calls = 0;
    fixture(h => {
      const tile = h.place(1, 'player', 'card_151', { element: 'Air', level: 4, attack: 70, health: 8, maxHealth: 90, status: 'terrain-bond' });
      const original = tile.creature.instance.instanceId;
      const wallet = h.player.crystals;
      const before = calls;
      const spell = openWallShape(h);
      assert(h.get('spell-note').textContent.includes('Stone Wall'), 'the single Earth affinity previews Stone Wall on Air terrain');
      equal(getComputedStyle(h.get('spell-affinity-field')).display, 'none', 'single-affinity casting keeps the choice control hidden');
      h.click(h.spell, 'Confirm cast · 80 C');
      verifyPaidSpell(h, spell, wallet, 'card_189');
      verifyOccupant(h, 1, original, 'card_189', 'player', 'Air', 4);
      equal(calls, before, 'preview, casting and inspection require no random draw');
      h.get('roll-btn').click();
      h.drainWork();
      equal([h.player.position, h.state.activeParticipant, h.state.phase], [1, 'player', PHASES.LANDING], 'turn continues to the ordinary board action');
      assert(!h.get('end-btn').disabled, 'End Turn is available after movement');
    }, { rng: () => { calls++; return 0; } });
  });

  check('Wall Shape offers both Blood Vine affinities and transforms an opposing target as chosen', () => {
    let calls = 0;
    fixture(h => {
      const tile = h.place(3, 'rival', 'card_239', { element: 'Water', level: 2, attack: 77, health: 12, maxHealth: 80, status: 'terrain-break' });
      const original = tile.creature.instance.instanceId;
      const guard = makeStatus('spell-guard', 'card_329', 'rival', 'rival', h.state);
      h.rival.statuses = [guard];
      const wallet = h.player.crystals;
      const before = calls;
      const spell = openWallShape(h);
      const picker = h.get('spell-affinity');
      const confirm = h.get('spell-confirm');
      equal([...picker.options].filter(option => option.value).map(option => [option.value, option.textContent]),
        [['Fire', 'Fire → Living Flame'], ['Earth', 'Earth → Stone Wall']], 'only the constituent affinities and their named outcomes are selectable');
      assert(getComputedStyle(h.get('spell-affinity-field')).display !== 'none' && confirm.disabled,
        'the visible affinity picker requires an explicit selection for the dual-affinity target');
      h.fit(h.spell);
      const bounds = picker.getBoundingClientRect();
      assert(bounds.height > 0 && bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight,
        'the affinity selector is reachable in the viewport');
      select(picker, 'Earth');
      assert(!confirm.disabled && h.get('spell-note').textContent.includes('Stone Wall'), 'the caster can preview the Earth choice');
      h.get('spell-cancel').click();
      equal([tile.creature.instance.cardId, tile.status?.id, h.player.crystals, h.player.hand, calls],
        ['card_239', 'terrain-break', wallet, [spell], before], 'canceling the selected choice leaves the spell, target and RNG intact');
      h.get('spells-btn').click();
      assert(confirm.disabled, 'a previous canceled choice does not commit a new cast');
      select(picker, 'Fire');
      assert(h.get('spell-note').textContent.includes('Living Flame'), 'the Fire choice previews the named result');
      h.click(h.spell, 'Confirm cast · 80 C');
      confirm.click();
      verifyPaidSpell(h, spell, wallet, 'card_72', 'Fire');
      verifyOccupant(h, 3, original, 'card_72', 'rival', 'Water', 2);
      equal([(h.rival.statuses[0] ?? null), calls], [guard, before], 'the creature-targeted spell preserves the player’s Spell Guard and uses no random tie-break');
    }, { rng: () => { calls++; return 0; } });
  });

  check('The Wall Shape picker blocks Titan Golem and Land Ward and permits Sword Queen', () => fixture(h => {
    const titan = h.place(1, 'rival', 'card_6_1');
    const ward = h.place(2, 'rival', 'card_107', { status: 'land-ward' });
    const queen = h.place(3, 'rival', 'card_229_1', { status: 'life-ward' });
    const original = queen.creature.instance.instanceId;
    const wallet = h.player.crystals;
    const spell = openWallShape(h);
    const options = [...h.get('spell-target').options].filter(option => option.value).map(option => option.textContent);
    assert(options.length === 1 && options[0].includes('Sword Queen'), 'only the legal Sword Queen appears in the production picker');
    const note = h.get('spell-note').textContent;
    assert(note.includes('Titan Golem cannot be selected') && note.includes('Land Ward prevents single-target selection'),
      'the production spell explains the targeting protections');
    h.click(h.spell, 'Confirm cast · 80 C');
    verifyPaidSpell(h, spell, wallet, 'card_233');
    verifyOccupant(h, 3, original, 'card_233', 'rival', 'Earth', 1);
    equal([titan.creature.instance.cardId, ward.creature.instance.cardId, ward.status?.id],
      ['card_6_1', 'card_107', 'land-ward'], 'the two protected targets remain as they were');
  }));

  check('A protected target cannot receive a stale Wall Shape choice or consume the spell', () => fixture(h => {
    const tile = h.place(3, 'rival', 'card_239');
    h.place(2, 'rival', 'card_107');
    const wallet = h.player.crystals;
    const spell = openWallShape(h);
    chooseTerritory(h, 'Blood Vine');
    select(h.get('spell-affinity'), 'Earth');
    assert(!h.get('spell-confirm').disabled, 'the earlier choice was legal');
    tile.status = makeStatus('land-ward', 'card_329', 3, 'rival', h.state);
    h.get('spell-confirm').click();
    h.fit(h.spell);
    assert(h.get('spell-note').textContent.includes('no longer current'), 'the stale choice returns to the spell picker');
    equal([h.player.crystals, h.player.hand, h.player.spent, tile.creature.instance.cardId, tile.status?.id, h.state.phase],
      [wallet, [spell], [], 'card_239', 'land-ward', PHASES.SPELL], 'the protected target, spell and turn state are retained');
    h.get('spell-cancel').click();
    h.get('pass-spells-btn').click();
    assert(h.state.phase === PHASES.MOVE && !h.get('roll-btn').disabled, 'cancel then Pass continues the turn');
  }));
}

try {
  const [{ cardsById }, markup] = await Promise.all([
    loadPlayableCatalog(),
    fetch('./index.html').then(response => response.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
  ]);
  verify(cardsById, markup);
  finish('C6 production controls display the committed forms and preserve turn continuation.');
} catch (error) { fail(error); }
