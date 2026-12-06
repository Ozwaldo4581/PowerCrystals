import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyBoardSpell, boardSpellTargets, BOARD_PROTECTION, BOARD_SPELLS } from '../direct-board-effects.js';
import { CONFIG } from '../config.js';
import { expandRecipe } from '../opening-deal.js';
import { checkSpell, commitRoll, commitSpell, executeTerritoryCommand, PHASES, previewSpell, stepMovement } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';
import { checkStatusTarget, territoryProtectionReason } from '../status-protections.js';

const master = JSON.parse(readFileSync(new URL('../docs/catalog/cards.json', import.meta.url)));
const cards = Object.fromEntries(master.cards.map(card => [card.id, card]));
const copy = id => expandRecipe({ [id]: 1 })[0];

function fixture(actor = 'player') {
  const state = createInitialState();
  const enemy = actor === 'player' ? 'rival' : 'player';
  state.activeParticipant = actor;
  state.turnOrder = [actor, enemy];
  state.phase = PHASES.SPELL;
  state.participants[actor].crystals = 1000;
  state.participants[enemy].crystals = 1000;
  return { state, actor, enemy, caster: state.participants[actor] };
}

function occupy(state, spaceId, owner, cardId = 'card_16', stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

function status(state, id, target, source = 'card_421') {
  applyStatus(state, makeStatus(id, source, target, state.activeParticipant, state));
}

function drawSpell(state, actor, cardId) {
  state.phase = PHASES.SPELL;
  const instance = copy(cardId);
  state.participants[actor].hand.push(instance);
  return instance.instanceId;
}

function cast(state, actor, cardId, target) {
  const id = drawSpell(state, actor, cardId);
  const quote = previewSpell(state, actor, id, target, cards);
  assert.equal(quote.ok, true, quote.reason);
  const result = commitSpell(state, actor, id, target, cards, quote);
  assert.equal(result.ok, true, result.reason);
  assert.notEqual(result.effectResult?.ok, false, result.effectResult?.reason);
  return result;
}

for (const side of ['player', 'rival']) {
  test(`${side} distinguishes Titan Golem's targeting immunity from Sword Queen's damage immunity`, () => {
    const { state, actor, enemy } = fixture(side);
    const titan = occupy(state, 1, enemy, 'card_6_1');
    const queen = occupy(state, 2, enemy, 'card_229_1');
    const bolt = drawSpell(state, actor, 'card_409');
    const choices = checkSpell(state, actor, bolt, cards);
    assert.deepEqual(choices.blockedTargets.map(target => target.id), [1]);
    assert.deepEqual(choices.targets.map(target => target.id), [2]);
    assert.match(choices.targets[0].protectionReason, /Sword Queen/);
    cast(state, actor, 'card_409', 2);
    assert.equal(queen.health, 40);
    cast(state, actor, 'card_465', 'area');
    assert.deepEqual([titan.health, queen.health], [60, 40]);

    assert.match(checkStatusTarget({ state, target: 1, kind: 'creature', channel: 'activated' }).reason, /Titan Golem/);
    assert.equal(checkStatusTarget({ state, target: 2, kind: 'creature', channel: 'activated' }).ok, true);
    assert.equal(territoryProtectionReason(state, 1, 'damage', { channel: 'activated' }), null);
    assert.match(territoryProtectionReason(state, 2, 'damage', { channel: 'activated' }), /Sword Queen/);
    assert.equal(territoryProtectionReason(state, 2, 'damage', { channel: 'combat' }), null);
    assert.equal(territoryProtectionReason(state, 2, 'healing', { channel: 'activated' }), null);
    placeActivator('card_92');
    assert.equal(executeTerritoryCommand(state, actor, { kind: 'activate', spaceId: 3, target: 'area' }, cards).ok, true);
    assert.deepEqual([titan.health, queen.health], [50, 40]);
    placeActivator('card_194');
    queen.health = 20;
    assert.equal(executeTerritoryCommand(state, actor, { kind: 'activate', spaceId: 3, target: 2 }, cards).ok, true);
    assert.equal(state.territories[2].creature, null);
    assert.equal(state.destructionHistory[0].instance.cardId, 'card_229_1');

    function placeActivator(cardId) {
      occupy(state, 3, actor, cardId);
      state.phase = PHASES.LANDING;
      state.commandSpaces = [3];
      state.hasRolled = true;
      state.boardActionUsed = false;
    }
  });

  test(`${side} applies the same single-target protections to Beast Golem, Ember Cat, Flame Sylph, Familiar and Winged Horse`, () => {
    const { state, actor, enemy } = fixture(side);
    const traits = ['card_6', 'card_68', 'card_93', 'card_162', 'card_220'];
    const recipients = traits.map((cardId, index) => occupy(state, index + 1, enemy, cardId, { health: 30, maxHealth: 30 }));
    occupy(state, 7, enemy);
    const bolt = drawSpell(state, actor, 'card_409');
    const choice = checkSpell(state, actor, bolt, cards);
    assert.deepEqual(choice.targets.map(target => target.id), [7]);
    assert.deepEqual(choice.blockedTargets.map(target => target.id), [1, 2, 3, 4, 5]);
    for (const [index, id] of traits.entries()) {
      const { name } = cards[id];
      assert.match(previewSpell(state, actor, bolt, index + 1, cards).reason, new RegExp(name));
      assert.match(checkStatusTarget({ state, target: index + 1, kind: 'creature', channel: 'activated' }).reason, new RegExp(name));
    }
    cast(state, actor, 'card_465', 'area');
    assert.deepEqual(recipients.map(creature => creature.health), [10, 10, 10, 10, 10]);
  });

  test(`${side} distinguishes Stone Giant status selection from instant damage and mass application`, () => {
    const { state, actor, enemy } = fixture(side);
    const stone = occupy(state, 1, enemy, 'card_11', { health: 50, maxHealth: 50 });
    occupy(state, 2, enemy);
    const lifeWard = drawSpell(state, actor, 'card_421');
    assert.match(previewSpell(state, actor, lifeWard, 1, cards).reason, /Stone Giant/);
    const landWard = drawSpell(state, actor, 'card_405');
    assert.match(previewSpell(state, actor, landWard, 1, cards).reason, /Stone Giant/);
    assert.equal(checkStatusTarget({ state, target: 1, kind: 'creature', appliesStatus: true, channel: 'activated' }).ok, false);
    cast(state, actor, 'card_409', 1);
    assert.equal(stone.health, 30);
    cast(state, actor, 'card_412', 'area');
    assert.equal(state.territories[1].status.id, 'life-ward');
  });

  test(`${side} separates Land Ward and Curse Ward from area effects, instant effects and explicit cleansing`, () => {
    const { state, actor, enemy } = fixture(side);
    const land = occupy(state, 1, enemy);
    const cursed = occupy(state, 2, enemy);
    occupy(state, 3, enemy);
    cast(state, actor, 'card_405', 1);
    status(state, 'half-toll', 2);
    cast(state, actor, 'card_385', enemy);
    const single = drawSpell(state, actor, 'card_421');
    const preview = checkSpell(state, actor, single, cards);
    assert.deepEqual(preview.targets.map(target => target.id), [3]);
    assert.match(previewSpell(state, actor, single, 1, cards).reason, /Land Ward/);
    assert.match(previewSpell(state, actor, single, 2, cards).reason, /Curse Ward/);
    cast(state, actor, 'card_409', 2);
    assert.equal(cursed.health, 20);
    cast(state, actor, 'card_428', 'area');
    assert.equal(land.health, 20);
    assert.equal(state.territories[2].creature, null);
    cast(state, actor, 'card_342', 1);
    assert.equal(state.territories[1].status, undefined);
    cast(state, actor, 'card_405', 1);
    cast(state, actor, 'card_412', 'area');
    assert.deepEqual([1, 3].map(id => state.territories[id].status.id), ['life-ward', 'life-ward']);
    assert.equal(state.participants[enemy].statuses[0].id, 'curse-ward');
  });

  test(`${side} resolves Gem Golem, Wicker Doll, Sanctum and Life Ward Health protection by mutation type`, () => {
    const { state, actor, enemy } = fixture(side);
    const gem = occupy(state, 1, enemy, 'card_17', { attack: 18, health: 14, maxHealth: 35 });
    const wicker = occupy(state, 2, actor, 'card_173', { attack: 18, health: 14, maxHealth: 35 });
    const sanctum = occupy(state, 3, actor, 'card_16', { attack: 0, health: 14, maxHealth: 35 });
    const ward = occupy(state, 4, enemy, 'card_16', { attack: 18, health: 14, maxHealth: 35 });
    cast(state, actor, 'card_386', 3);
    cast(state, actor, 'card_421', 4);
    const lifePaid = cast(state, actor, 'card_349', 2);
    assert.match(lifePaid.summary, /Wicker Doll/);
    cast(state, actor, 'card_433', 'area');
    cast(state, actor, 'card_409', 1);
    cast(state, actor, 'card_408', 3);
    cast(state, actor, 'card_411', 'area');
    cast(state, actor, 'card_436', 'area');
    assert.deepEqual([gem, wicker, sanctum, ward].map(c => [c.attack, c.health, c.maxHealth]),
      [[28, 14, 35], [28, 14, 35], [10, 14, 35], [28, 14, 35]]);
    assert.match(territoryProtectionReason(state, 4, 'max-health', { channel: 'activated' }), /Life Ward/);
    assert.equal(territoryProtectionReason(state, 4, 'damage', { channel: 'combat' }), null);
    cast(state, actor, 'card_333', 1);
    cast(state, actor, 'card_333', 3);
    assert.deepEqual(state.destructionHistory.map(event => event.instance), [gem.instance, sanctum.instance]);
  });

  test(`${side} resolves Curse Fire and Stout Heart against the initial eligible status-bearing creatures`, () => {
    const { state, actor, enemy } = fixture(side);
    const atBoundary = occupy(state, 1, actor, 'card_16', { health: 12, maxHealth: 30 });
    const overBoundary = occupy(state, 2, enemy, 'card_16', { health: 28, maxHealth: 31 });
    const protectedHealth = occupy(state, 3, enemy, 'card_16', { health: 12, maxHealth: 25 });
    const noStatus = occupy(state, 4, actor, 'card_16', { health: 12, maxHealth: 25 });
    const first = occupy(state, 5, actor, 'card_16', { health: 20, maxHealth: 40 });
    const second = occupy(state, 7, enemy, 'card_16', { health: 19, maxHealth: 40 });
    status(state, 'land-ward', 1);
    status(state, 'terrain-break', 2);
    status(state, 'life-ward', 3);
    status(state, 'fever', 5);
    status(state, 'heavy-toll', 7);
    cast(state, actor, 'card_441', 'area');
    assert.deepEqual([atBoundary, overBoundary, protectedHealth, noStatus].map(c => [c.health, c.maxHealth]),
      [[22, 40], [28, 31], [12, 25], [12, 25]]);
    const resolved = cast(state, actor, 'card_428', 'area');
    assert.deepEqual(resolved.effectResult.changes.map(change => change.id), [1, 2, 5, 7]);
    assert.deepEqual(state.destructionHistory.map(death => death.instance), [first.instance, second.instance]);
    assert.deepEqual([atBoundary, overBoundary, protectedHealth, noStatus].map(c => c.health), [2, 8, 12, 12]);
  });

  test(`${side} Dismiss returns the exact eligible creature or discards on overflow without a death`, () => {
    const { state, actor, enemy } = fixture(side);
    const resident = occupy(state, 1, enemy, 'card_16', { attack: 99, health: 4, maxHealth: 20 });
    occupy(state, 2, enemy, 'card_93');
    occupy(state, 3, enemy);
    const full = occupy(state, 4, actor);
    status(state, 'half-toll', 1);
    status(state, 'half-toll', 2);
    status(state, 'half-toll', 4);
    state.territories[1].level = 5;
    state.commandSpaces.push(1);
    state.participants[enemy].hand = expandRecipe({ card_19: 6 });
    const id = drawSpell(state, actor, 'card_364');
    assert.deepEqual(checkSpell(state, actor, id, cards).targets.map(target => target.id), [1, 4]);
    const resolution = commitSpell(state, actor, id, 1, cards);
    assert.equal(resolution.ok, true, resolution.reason);
    assert.equal(state.participants[enemy].spent[0], resident.instance);
    assert.equal(state.territories[1].level, 1);
    assert.equal(state.territories[1].status, undefined);
    assert.deepEqual(state.commandSpaces, []);
    cast(state, actor, 'card_364', 4);
    assert.equal(state.participants[actor].hand[0], full.instance);
    assert.equal(state.destructionHistory.length, 0);
  });

  test(`${side} Checkpoint Pass changes the markers before the next qualifying Base arrival`, () => {
    const { state, actor, enemy, caster } = fixture(side);
    const price = cards.card_420.costCrystals;
    caster.position = 23;
    caster.crystals = CONFIG.victoryTarget + price;
    caster.checkpoints.B = true;
    const id = drawSpell(state, actor, 'card_420');
    const quote = previewSpell(state, actor, id, actor, cards);
    assert.equal(quote.ok, true);
    assert.deepEqual(caster.checkpoints, { A: false, B: true });
    assert.equal(previewSpell(state, actor, id, enemy, cards).ok, false);
    assert.equal(commitSpell(state, actor, id, actor, cards, quote).ok, true);
    assert.deepEqual(caster.checkpoints, { A: true, B: true });
    assert.deepEqual(state.participants[enemy].checkpoints, { A: false, B: false });
    assert.equal(caster.position, 23);
    assert.equal(caster.crystals, CONFIG.victoryTarget);
    assert.equal(caster.lapsCompleted, 0);
    assert.equal(state.matchResult, null);
    assert.equal(state.boardActionUsed, false);
    assert.equal(commitRoll(state, actor, () => 0).value, 1);
    const arrival = stepMovement(state);
    assert.equal(arrival.matchResult.winner, actor);
    assert.equal(caster.lapsCompleted, 1);
    assert.equal(caster.crystals, CONFIG.victoryTarget + CONFIG.lapBaseIncome);
    assert.deepEqual(caster.checkpoints, { A: false, B: false });
  });
}

for (const side of ['player', 'rival']) {
  test(`${side} Spell Guard intercepts one player-targeted effect and survives previews and other scopes`, () => {
    const { state, actor, enemy, caster } = fixture(side);
    cast(state, actor, 'card_329', enemy);
    const protect = (state.participants[enemy].statuses[0] ?? null);
    const share = drawSpell(state, actor, 'card_376');
    state.participants[enemy].shares.Fire = 2;
    const quote = previewSpell(state, actor, share, `${enemy}/Fire`, cards);
    assert.equal(quote.negated, true);
    assert.equal((state.participants[enemy].statuses[0] ?? null), protect);
    cast(state, actor, 'card_369', 'area');
    assert.equal((state.participants[enemy].statuses[0] ?? null), protect);
    const gear = copy('card_286');
    state.participants[enemy].hand.push(gear);
    cast(state, actor, 'card_347', gear.instanceId);
    assert.equal(state.participants[enemy].spent.includes(gear), true);
    assert.equal((state.participants[enemy].statuses[0] ?? null), protect);
    state.phase = PHASES.SPELL;
    const before = caster.crystals;
    const resolved = commitSpell(state, actor, share, `${enemy}/Fire`, cards);
    assert.equal(resolved.effectResult.negated, true);
    assert.equal(caster.crystals, before - cards.card_376.costCrystals);
    assert.equal(state.participants[enemy].shares.Fire, 2);
    assert.deepEqual(state.participants[enemy].statuses, []);
    cast(state, actor, 'card_356', enemy);
    assert.ok(state.participants[enemy].crystals < 1000);
    cast(state, actor, 'card_329', actor);
    const windfall = cast(state, actor, 'card_379', actor);
    assert.equal(windfall.effectResult.negated, true);
  });
}

test('Damage-only protection leaves Health assignment and healing available', () => {
  const { state, actor, enemy } = fixture();
  const creature = occupy(state, 1, enemy, 'card_229_1', { health: 20, maxHealth: 65 });
  cast(state, actor, 'card_409', 1);
  cast(state, actor, 'card_465', 'area');
  assert.equal(creature.health, 20);
  cast(state, actor, 'card_353', 'area');
  assert.equal(creature.health, 10);
  cast(state, actor, 'card_349', 1);
  assert.equal(creature.health, 65);
});

test('Typed Max Health, healing and permanent-stat gates preserve unrelated components', () => {
  const { state, actor } = fixture();
  const creature = occupy(state, 1, actor, 'card_16', { attack: 30, health: 24, maxHealth: 40 });
  const quote = (cardId, protection) => {
    const spell = BOARD_SPELLS[cardId];
    const ops = { isBoardEffectBlocked: (_, __, ___, land, mutation) => land.id === 1 && mutation === protection };
    const [target] = boardSpellTargets(state, actor, spell, cards, ops);
    return applyBoardSpell(state, actor, spell, target, ops);
  };
  quote('card_367', BOARD_PROTECTION.MAX_HEALTH);
  assert.deepEqual([creature.attack, creature.health, creature.maxHealth], [10, 24, 40]);
  quote('card_433', BOARD_PROTECTION.MAX_HEALTH);
  assert.equal(creature.health, 40);
  quote('card_465', BOARD_PROTECTION.HEALING);
  quote('card_433', BOARD_PROTECTION.HEALING);
  assert.equal(creature.health, 20);
  quote('card_436', BOARD_PROTECTION.PERMANENT_STATS);
  assert.equal(creature.attack, 10);
});

test('A board batch rechecks protections after commitment without adding new recipients', () => {
  const { state, actor, enemy } = fixture();
  occupy(state, 1, enemy, 'card_16', { health: 10 });
  const later = occupy(state, 2, enemy, 'card_16', { health: 20 });
  const storm = BOARD_SPELLS.card_465;
  const target = boardSpellTargets(state, actor, storm, cards)[0];
  let newCreature;
  const result = applyBoardSpell(state, actor, storm, target, {
    destroyCreature(id) {
      assert.equal(id, 1);
      status(state, 'life-ward', 2);
      newCreature = occupy(state, 3, enemy, 'card_16', { health: 10 });
    },
  });
  assert.deepEqual(result.changes.map(change => change.id), [1]);
  assert.equal(later.health, 20);
  assert.equal(newCreature.health, 10);
  assert.match(result.summary, /Life Ward/);
});
