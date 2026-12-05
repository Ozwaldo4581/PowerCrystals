import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture, stats } from './production-smoke-fixture.js';
import { PHASES } from './rules.js';
import { renderInspector, renderLog } from './ui.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const events = (record, type) => record.events.filter(event => event.type === type);
const onlyGate = new URLSearchParams(location.search).get('gate');
const gateCheck = (gate, label, run) => {
  if (!onlyGate || onlyGate === gate) check(label, run);
};

function give(participant, cardId) {
  const card = copy(cardId);
  participant.hand.push(card);
  return card;
}

function choose(picker, text) {
  const option = [...picker.options].find(candidate => candidate.value && candidate.textContent.includes(text));
  assert(option, `${picker.id} offers ${text}`);
  select(picker, option.value);
}

function openSpell(h, name) {
  h.refresh();
  h.get('spells-btn').click();
  const picker = h.get('spell-card');
  if (!picker.selectedOptions[0]?.textContent.includes(name)) choose(picker, name);
  h.fit(h.spell);
}

function commit(h, cost) {
  const confirm = h.get('spell-confirm');
  equal([confirm.disabled, confirm.textContent], [false, `Confirm cast · ${cost} C`], 'The production quote shows the exact payment');
  confirm.click();
  confirm.click();
  h.drainWork();
}

function summary(h) {
  const log = document.createElement('div');
  renderLog(log, h.state);
  return log.textContent;
}

function verify(cardsById, decksById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });

  gateCheck('A', 'Substitute selects the exact opposing hand copy and shows the fresh exchange', () => fixture(h => {
    const target = h.place(1, 'rival', 'card_18', { element: 'Earth', level: 3, status: 'paralysis' });
    const leaving = target.creature.instance;
    const first = give(h.rival, 'card_40');
    const incoming = give(h.rival, 'card_40');
    const spell = give(h.player, 'card_438');
    const wallets = [h.player.crystals, h.rival.crystals];
    openSpell(h, 'Substitute');
    assert(h.get('spell-target').selectedOptions[0].textContent.includes('Space 1'), 'The only legal target is selected');
    const choices = h.get('spell-affinity');
    equal([...choices.options].slice(1).map(option => option.textContent), ['Slot 1 · Templar', 'Slot 2 · Templar'],
      'The production control distinguishes identical hand definitions by slot');
    assert(h.get('spell-confirm').disabled, 'Substitute requires an incoming copy');
    choose(choices, 'Slot 2');
    h.fit(h.spell);
    commit(h, 120);
    equal([target.owner, target.element, target.level, target.creature.instance, target.status ?? null, stats(target.creature)],
      ['rival', 'Earth', 3, incoming, null, stats(cardsById.card_40)], 'The opposing controller keeps the land and the committed, printed replacement');
    equal([h.rival.hand.length, h.rival.hand[0], h.rival.hand[1].cardId, h.player.spent, h.player.crystals, h.rival.crystals],
      [2, first, leaving.cardId, [spell], wallets[0] - 120, wallets[1]], 'The selected slot is consumed before the old creature returns and only the caster pays');
    assert(h.rival.hand[1].instanceId !== leaving.instanceId && !h.get('roll-btn').disabled, 'The returned creature is fresh and Roll resumes');
    assert(/Substitute/.test(summary(h)) && /Templar/.test(summary(h)), 'The event log names the committed exchange');
  }));

  gateCheck('A', 'Seven Wishes offers seven distinct choices and commits only Worldquake', () => fixture(h => {
    const spell = give(h.player, 'card_482');
    const ally = h.place(1, 'player', 'card_16', { health: 38 });
    const enemy = h.place(2, 'rival', 'card_16', { health: 33 });
    const before = h.player.crystals;
    openSpell(h, 'Seven Wishes');
    const choices = h.get('spell-affinity');
    equal([...choices.options].slice(1).map(option => option.textContent),
      ['Market Collapse', 'Worldquake', 'Clean Slate', 'Standing Dividend', 'Full Recovery', 'Open Roads', 'Free Casting'],
      'The production Wish picker lists each printed choice in order');
    assert(h.get('spell-confirm').disabled, 'A choice is required to pay');
    choose(choices, 'Worldquake');
    h.fit(h.spell);
    commit(h, 100);
    equal([ally.creature.health, enemy.creature.health, h.player.crystals, h.player.spent, h.state.phase, h.spell.open],
      [18, 13, before - 100, [spell], PHASES.MOVE, false], 'The chosen area damage commits once and leaves Roll available');
    assert(summary(h).includes('Worldquake') && !h.get('roll-btn').disabled, 'The played wish and the next action are visible');
  }));

  gateCheck('B', 'Sanctuary Stone blocks Fate Cut before payment or private disclosure', () => fixture(h => {
    h.place(4, 'rival', 'card_21');
    h.rival.drawPile = [copy('card_16'), copy('card_18')];
    const spell = give(h.player, 'card_424');
    const before = [...h.rival.drawPile];
    const wallet = h.player.crystals;
    openSpell(h, 'Fate Cut');
    assert(h.get('spell-note').textContent.includes('Sanctuary Stone'), 'The disabled Fate Cut quote explains the deployed source');
    assert(h.get('spell-confirm').disabled && h.get('spell-pile-choice').hidden && !h.get('spell-pile-options').children.length,
      'The protected target and its pile do not enter the decision controls');
    h.get('spell-cancel').click();
    equal([h.player.hand, h.player.spent, h.player.crystals, h.rival.drawPile], [[spell], [], wallet, before],
      'No payment or private mutation occurs');
  }));

  gateCheck('B', 'Solitude Stone filters a duplicate from the opposing Substitute options', () => fixture(h => {
    h.place(5, 'rival', 'card_38');
    h.place(2, 'player', 'card_40');
    const leaving = h.place(1, 'rival', 'card_18').creature.instance;
    give(h.rival, 'card_40');
    const sameDefinition = give(h.rival, 'card_18');
    give(h.player, 'card_438');
    openSpell(h, 'Substitute');
    choose(h.get('spell-target'), 'Space 1');
    const choices = h.get('spell-affinity');
    equal([...choices.options].slice(1).map(option => option.textContent), ['Slot 2 · Rat'],
      'The other deployed definition is excluded and replacing the outgoing copy with its own definition is legal');
    choose(choices, 'Slot 2');
    commit(h, 120);
    equal(h.state.territories[1].creature.instance, sameDefinition, 'The confirmed same-definition swap replaces the exact instance');
    assert(h.rival.hand.some(card => card.cardId === 'card_18' && card.instanceId !== leaving.instanceId), 'The outgoing copy is returned fresh');
  }));

  gateCheck('B', 'Hush Stone shows a blocked Ashbird defeat replacement in the committed battle', () => fixture(h => {
    h.place(4, 'rival', 'card_5');
    h.place(1, 'rival', 'card_95', { element: 'Earth', attack: 0, health: 4 });
    const invader = give(h.player, 'card_16');
    const record = h.invade(invader);
    const transcript = h.showResult();
    assert(events(record, 'global_effect_suppression').length > 0 && transcript.includes('Hush Stone'), 'The playback names the suppression that prevented a return');
    assert(!h.rival.hand.some(card => card.cardId === 'card_95') && h.state.territories[1].creature.instance === invader,
      'The blocked replacement leaves the captured territory with the committed invader');
    h.acknowledge();
  }));

  gateCheck('B', 'Renewal Stone names its source and restores the injured defender during playback', () => fixture(h => {
    h.place(4, 'player', 'card_43');
    const defender = h.place(1, 'rival', 'card_16', { element: 'Earth', attack: 5, health: 45, maxHealth: 80 });
    const record = h.invade(give(h.player, 'card_16'));
    const transcript = h.showResult();
    equal(defender.creature.health, 80, 'The surviving permanent defender regains all persistent Health');
    assert(events(record, 'regeneration').some(event => event.role === 'defender') && transcript.includes('Renewal Stone'),
      'Combat playback attributes the actual regeneration to the deployed source');
    h.acknowledge();
  }));

  gateCheck('B', 'Coal Golem pays the opposing owner for its Fire census before spell destruction', () => fixture(h => {
    const coal = h.place(1, 'rival', 'card_70', { element: 'Fire', health: 20, level: 3 });
    h.place(5, 'rival', 'card_16', { element: 'Fire' });
    h.place(8, 'rival', 'card_16', { element: 'Earth' });
    give(h.player, 'card_465');
    const discard = give(h.player, 'card_18');
    const wallet = h.rival.crystals;
    openSpell(h, 'World Storm');
    h.spell.querySelector(`.deployment-discards input[value="${discard.instanceId}"]`).click();
    commit(h, 200);
    equal([coal.owner, coal.creature, coal.level, h.rival.crystals], [null, null, 1, wallet + 100],
      'The destruction pays for both Fire territories including the one vacated by the spell');
    assert(summary(h).includes('Coal Golem') && summary(h).includes('100 C'), 'The public event log shows the payout once');
  }));

  gateCheck('B', 'Pyre Hound shows the outgoing physical halving against a Water creature', () => fixture(h => {
    h.place(1, 'rival', 'card_112', { element: 'Fire', attack: 0, health: 60, maxHealth: 60 });
    const record = h.invade(give(h.player, 'card_83'));
    const strike = events(record, 'strike').find(event => event.role === 'invader');
    const transcript = h.showResult();
    equal([strike.damageType, strike.attack, strike.outgoing], ['physical', 50, 25],
      'The committed attack halves 50 physical damage before defense');
    assert(transcript.includes('× 0.5 Pyre Hound'), 'The transcript displays the actual outgoing modifier');
    h.acknowledge();
  }));

  gateCheck('C', 'Shifter Ring shows the sampled form, reversion and manual Continue', () => fixture(h => {
    h.place(1, 'rival', 'card_16', { element: 'Earth', attack: 0, health: 60, maxHealth: 60 });
    const fighter = give(h.player, 'card_16');
    const ring = give(h.player, 'card_301');
    const record = h.invade(fighter, ring);
    const [change] = events(record, 'temporary_transformation');
    const [reversion] = events(record, 'temporary_reversion');
    const transcript = h.showResult();
    equal([change.layer, change.sourceInstanceId, change.to.cardId, reversion.to.cardId],
      ['equipment', ring.instanceId, 'card_1', fighter.cardId], 'The first random sample chooses Priest and only the permanent Mercenary returns');
    assert(transcript.includes('Shifter Ring') && transcript.includes('Priest') && transcript.includes('Mercenary'),
      'The combat sequence names the source, committed form and restored creature');
    h.acknowledge();
  }));

  gateCheck('C', 'Shapeshift selects an exact discard and shows the permanent outcome and unchanged land', () => fixture(h => {
    const spell = give(h.player, 'card_425');
    const discard = give(h.player, 'card_18');
    const target = h.place(1, 'rival', 'card_16', { element: 'Earth', level: 2, status: 'paralysis' });
    const original = target.creature.instance.instanceId;
    const wallet = h.player.crystals;
    openSpell(h, 'Shapeshift');
    assert(h.get('spell-confirm').disabled, 'The additional discard is required');
    h.spell.querySelector(`.deployment-discards input[value="${discard.instanceId}"]`).click();
    commit(h, 80);
    equal([target.owner, target.element, target.level, target.creature.instance.instanceId, target.creature.instance.cardId,
      target.status ?? null, stats(target.creature), h.player.spent.map(card => card.instanceId).sort(), h.player.crystals],
      ['rival', 'Earth', 2, original, 'card_1', null, stats(cardsById.card_1), [spell.instanceId, discard.instanceId].sort(), wallet - 80],
      'The new form and printed stats follow the exact hand discard and one payment');
    h.session.inspect(1);
    const inspector = h.get('inspector');
    renderInspector(inspector, h.state, cardsById);
    assert(inspector.textContent.includes('Priest') && summary(h).includes('Priest') && !h.get('roll-btn').disabled,
      'The production inspector and event log agree on the committed outcome');
  }));

  gateCheck('D', 'Doomsayer charges its activation fee, damages the board, and destroys itself', () => fixture(h => {
    const source = h.place(1, 'player', 'card_41');
    const target = h.place(3, 'rival', 'card_16', { health: 41, maxHealth: 51 });
    h.move();
    const wallet = h.player.crystals;
    h.openCommand(1);
    select(h.get('command-kind'), 'activate');
    h.fit(h.command);
    const confirm = h.get('command-confirm');
    assert(!confirm.disabled && confirm.textContent.includes('100 C'), 'The activation control shows the fee');
    confirm.click();
    confirm.click();
    equal([h.player.crystals, source.creature, target.creature.health, h.state.destructionCount],
      [wallet - 100, null, 16, 1], 'The action pays once, rounds each damage down, and separately destroys the source');
    assert(summary(h).includes('Doomsayer') && !h.get('end-btn').disabled, 'The committed activation appears in the event log and the turn can end');
  }));

  gateCheck('A', 'Seven Wishes can be committed by Rival from its explicit test recipe', () => {
    let first = true;
    const recipe = { ...decksById.rival_fixed.recipe, card_16: decksById.rival_fixed.recipe.card_16 - 1, card_482: 1 };
    fixture(h => {
      const wishes = [...h.rival.hand, ...h.rival.drawPile].find(card => card.cardId === 'card_482');
      assert(wishes, 'Only the explicit recipe supplied Seven Wishes');
      h.rival.hand = [wishes];
      h.rival.drawPile = h.rival.drawPile.filter(card => card !== wishes);
      h.refresh();
      h.drainWork();
      equal(h.rival.spent.filter(card => card === wishes).length, 1, 'Rival uses the actual Special instance once');
      assert(summary(h).includes('Seven Wishes') && !h.spell.open && h.state.activeParticipant === 'player',
        'The autonomous decision appears as a committed spell and resumes the Player turn');
    }, { decksById: { ...decksById, rival_fixed: { ...decksById.rival_fixed, recipe } },
      rng() {
        const result = first ? 0.9 : 0;
        first = false;
        return result;
      } });
  });
}

try {
  const [{ cardsById, decksById }, markup] = await Promise.all([
    loadPlayableCatalog(),
    fetch('./index.html').then(response => response.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
  ]);
  verify(cardsById, decksById, markup);
  finish('Production controls report committed exchanges, global effects, transformations and Special effects.');
} catch (error) {
  fail(error);
}
