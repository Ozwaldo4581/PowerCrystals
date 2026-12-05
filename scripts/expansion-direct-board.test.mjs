import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { applyBoardSpell, BOARD_PROTECTION, BOARD_SPELLS, boardSpellTargets } from '../direct-board-effects.js';
import { addFreshHandCard, returnToHand } from '../direct-hand-effects.js';
import { deriveEconomy } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { checkSpell, commitSpell, PHASES, previewSpell, summonCreature } from '../rules.js';
import { createInitialState } from '../state.js';

const master = JSON.parse(await readFile(new URL('../docs/catalog/cards.json', import.meta.url), 'utf8'));
const cards = Object.fromEntries(master.cards.map(card => [card.id, card]));
const actor = 'player';
const enemy = 'rival';
const runtimeCards = Object.fromEntries((await Promise.all([
  '../Power_Crystals_Fixed_Decks.json', '../assets/power-crystals-expansion-c.json',
].map(async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'))))).flatMap(data => data.cards.map(card => [card.id, card])));

function fixture() {
  const state = createInitialState();
  state.activeParticipant = actor;
  return state;
}

function occupy(state, id, cardId, owner = actor, stats = {}, land = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const [instance] = expandRecipe({ [cardId]: 1 });
  const creature = { instance, attack, health, maxHealth, ...stats };
  Object.assign(state.territories[id], { owner, creature, ...land });
  return creature;
}

function rulesOps(state, options = {}) {
  function vacate(id) {
    const tile = state.territories[id];
    Object.assign(tile, { owner: null, level: 1, creature: null });
    delete tile.status;
    state.commandSpaces = state.commandSpaces.filter(spaceId => spaceId !== id);
  }
  return {
    rng: () => 0,
    destroyCreature(id) {
      const { creature, owner } = state.territories[id];
      state.creatureDeaths.push({ id, owner, ...creature });
      vacate(id);
    },
    returnCreature(id) {
      const { creature, owner } = state.territories[id];
      vacate(id);
      return { zone: returnToHand(state.participants[owner], creature.instance) };
    },
    addCreatedCardToHand: (owner, id) => addFreshHandCard(state.participants[owner], id),
    ...options,
  };
}

function targets(state, id, ops) {
  assert(BOARD_SPELLS[id], `${id} is missing from the board registry`);
  return boardSpellTargets(state, actor, BOARD_SPELLS[id], cards, ops);
}

function cast(state, id, targetId, options) {
  const ops = rulesOps(state, options);
  const choices = targets(state, id, ops);
  const target = targetId === undefined ? choices[0] : choices.find(choice => choice.id === targetId);
  assert(target, `${id} has no matching target ${targetId}`);
  const result = applyBoardSpell(state, actor, BOARD_SPELLS[id], target, ops);
  assert(result.ok, result.reason);
  return { result, target };
}

const damageCases = [
  ['card_327', 30, ['card_72', 'card_189'], 'card_16'],
  ['card_331', 30, ['card_72', 'card_108'], 'card_16', { level: 5 }],
  ['card_338', 20, ['card_246', 'card_108'], 'card_94'],
  ['card_377', 20, ['card_245', 'card_158'], 'card_108'],
  ['card_387', 20, ['card_16', 'card_18'], 'card_94'],
  ['card_401', 20, ['card_16', 'card_108'], 'card_94', {}, { health: 50, maxHealth: 60 }],
  ['card_445', 20, ['card_72', 'card_72'], 'card_18'],
  ['card_454', 20, ['card_18', 'card_129'], 'card_49'],
  ['card_465', 20, ['card_16', 'card_108'], null],
];

for (const [id, amount, matches, other, tile, stats] of damageCases) {
  test(`${cards[id].name} damages each qualifying board creature exactly once`, () => {
    const state = fixture();
    const before = { health: 50, maxHealth: 50, ...stats };
    const first = occupy(state, 2, matches[0], actor, before, tile);
    const second = occupy(state, 11, matches[1], enemy, before, tile);
    const excluded = other && occupy(state, 23, other, actor, { health: 50, maxHealth: 50 });
    const preview = targets(state, id)[0];
    assert.equal(preview.id, 'area');
    assert.deepEqual(preview.changes.map(change => change.id), [2, 11]);
    assert.equal(first.health, 50);
    assert.equal(second.health, 50);
    cast(state, id, 'area');
    assert.equal(first.health, 50 - amount);
    assert.equal(second.health, 50 - amount);
    if (excluded) assert.equal(excluded.health, 50);
  });
}

test('A legal empty area resolves cleanly and area deaths keep pre-destruction stats in space order', () => {
  const state = fixture();
  assert.equal(cast(state, 'card_327').result.summary, 'No board changes.');
  const later = occupy(state, 10, 'card_16', actor, { health: 19 }, { level: 5, status: { id: 'inert' } });
  const earlier = occupy(state, 2, 'card_108', enemy, { health: 20 }, { level: 4 });
  const originalOps = rulesOps(state);
  cast(state, 'card_465', 'area', {
    destroyCreature(id) {
      originalOps.destroyCreature(id);
      if (id === 2) occupy(state, 4, 'card_16', actor, { health: 2 });
    },
  });
  assert.deepEqual(state.creatureDeaths.map(({ id, instance, health }) => [id, instance, health]), [
    [2, earlier.instance, 20], [10, later.instance, 19],
  ]);
  assert.equal(state.territories[4].creature.health, 2);
  assert.deepEqual(state.territories[10], { owner: null, element: 'Fire', level: 1, baseValue: 100, creature: null });
});

test('Weaken floors permanent Attack and Sap Strength sets one target to zero with Extra cast', () => {
  const state = fixture();
  const first = occupy(state, 1, 'card_16', actor, { attack: 11, health: 30 });
  const second = occupy(state, 3, 'card_16', enemy, { attack: 42 });
  cast(state, 'card_346');
  assert.equal(first.attack, 0);
  assert.equal(second.attack, 22);
  cast(state, 'card_350', 3);
  assert.equal(second.attack, 0);
  assert.equal(second.health, 40);
  assert.equal(first.health, 30);
  assert.equal(BOARD_SPELLS.card_350.extraCast, true);
});

test('Giant Pox checks printed-scale Max Health and floors current Health alone', () => {
  const state = fixture();
  const injured = occupy(state, 1, 'card_16', actor, { health: 23, maxHealth: 60 });
  const safe = occupy(state, 2, 'card_16', enemy, { health: 23, maxHealth: 59 });
  occupy(state, 3, 'card_16', enemy, { health: 1, maxHealth: 80 });
  cast(state, 'card_353');
  assert.equal(injured.health, 11);
  assert.equal(injured.maxHealth, 60);
  assert.equal(safe.health, 23);
  assert.equal(state.territories[3].creature, null);
  assert.equal(state.creatureDeaths[0].health, 1);
});

test('Terrain Curse compares actual affinities on ordinary, Neutral, and Multi terrain', () => {
  const state = fixture();
  const matchingDual = occupy(state, 1, 'card_245', actor, { health: 25 });
  const matchingNeutral = occupy(state, 2, 'card_16', enemy, { health: 25 }, { element: 'Neutral' });
  const chameleon = occupy(state, 3, 'card_24', actor, { health: 25 });
  const matchingMulti = occupy(state, 4, 'card_246', enemy, { health: 25 }, { element: 'Multi' });
  const mismatchedMulti = occupy(state, 5, 'card_16', enemy, { health: 25 }, { element: 'Multi' });
  cast(state, 'card_360');
  assert.deepEqual([matchingDual, matchingNeutral, chameleon, matchingMulti, mismatchedMulti].map(creature => creature.health),
    [25, 25, 12, 25, 12]);
});

test('Bulk Up has no unstated cap and Vital Bloom adds only the actual capped Max Health gain', () => {
  const state = fixture();
  const trained = occupy(state, 1, 'card_16', actor, { attack: 12, health: 85, maxHealth: 95 });
  const almostCapped = occupy(state, 2, 'card_16', enemy, { health: 90, maxHealth: 98 });
  const ordinary = occupy(state, 3, 'card_16', enemy, { health: 60, maxHealth: 80 });
  cast(state, 'card_367', 1);
  assert.deepEqual([trained.attack, trained.health, trained.maxHealth], [0, 105, 115]);
  assert.equal(BOARD_SPELLS.card_367.extraCast, true);
  cast(state, 'card_411');
  assert.deepEqual([trained.health, trained.maxHealth], [105, 115]);
  assert.deepEqual([almostCapped.health, almostCapped.maxHealth], [92, 100]);
  assert.deepEqual([ordinary.health, ordinary.maxHealth], [65, 85]);
});

test('Swap Stats uses the old Attack and current Health atomically and zero old Attack is lethal', () => {
  const state = fixture();
  const ordinary = occupy(state, 1, 'card_16', actor, { attack: 40, health: 10, maxHealth: 50 });
  const unarmed = occupy(state, 2, 'card_189', enemy, { attack: 0, health: 43 });
  cast(state, 'card_408', 1);
  assert.deepEqual([ordinary.attack, ordinary.health, ordinary.maxHealth], [10, 40, 40]);
  cast(state, 'card_408', 2);
  assert.equal(state.territories[2].creature, null);
  assert.equal(state.creatureDeaths[0].instance, unarmed.instance);
  assert.equal(state.creatureDeaths[0].health, 43);
});

test('Mass Heal recovers injuries, Rally caps increases, and Restore Stats uses the active definition', () => {
  const state = fixture();
  const first = occupy(state, 1, 'card_16', actor, { attack: 96, health: 12, maxHealth: 70 }, { status: { id: 'inert' } });
  const second = occupy(state, 2, 'card_108', enemy, { attack: 110, health: 5, maxHealth: 100 });
  cast(state, 'card_433');
  assert.deepEqual([first.health, second.health], [70, 100]);
  cast(state, 'card_436');
  assert.deepEqual([first.attack, second.attack], [100, 110]);
  cast(state, 'card_468');
  assert.deepEqual([first.attack, first.health, first.maxHealth], [40, 40, 40]);
  assert.deepEqual([second.attack, second.health, second.maxHealth], [20, 30, 30]);
  assert.equal(state.territories[1].status.id, 'inert');
});

test('Wither lowers an enemy’s Max Health with one clamp and Measure Life adjusts the actual Health delta', () => {
  const state = fixture();
  const own = occupy(state, 1, 'card_16', actor, { health: 20, maxHealth: 25 });
  const injured = occupy(state, 2, 'card_16', enemy, { attack: 8, health: 23, maxHealth: 40 });
  const healthy = occupy(state, 3, 'card_16', enemy, { health: 38, maxHealth: 40 });
  occupy(state, 4, 'card_18', enemy, { health: 6, maxHealth: 10 });
  assert.deepEqual(targets(state, 'card_448').map(target => target.id), [2, 3, 4]);
  for (const id of [2, 3, 4]) cast(state, 'card_448', id);
  assert.deepEqual([injured.attack, injured.health, injured.maxHealth], [0, 23, 30]);
  assert.deepEqual([healthy.health, healthy.maxHealth], [30, 30]);
  assert.equal(state.territories[4].creature, null);
  cast(state, 'card_464', 1);
  assert.deepEqual([own.health, own.maxHealth], [25, 30]);
  const higher = occupy(state, 5, 'card_16', actor, { health: 45, maxHealth: 50 });
  cast(state, 'card_464', 5);
  assert.deepEqual([higher.health, higher.maxHealth], [30, 30]);
});

test('Board target protection is separate from typed mutation and Swap Stats is all-or-nothing', () => {
  const state = fixture();
  const first = occupy(state, 1, 'card_16', actor, { attack: 10, health: 20, maxHealth: 40 });
  const second = occupy(state, 2, 'card_16', enemy, { attack: 20, health: 30, maxHealth: 40 });
  const protect = { isBoardEffectBlocked: (_, __, ___, land, type) =>
    land.id === 1 && type === BOARD_PROTECTION.SELECTION || land.id === 2 && type === BOARD_PROTECTION.HEALTH };
  assert.deepEqual(targets(state, 'card_367', protect).map(target => target.id), [2]);
  cast(state, 'card_408', 2, protect);
  assert.deepEqual([second.attack, second.health, second.maxHealth], [20, 30, 40]);
  cast(state, 'card_367', 2, protect);
  assert.deepEqual([second.attack, second.health, second.maxHealth], [0, 30, 40]);
  cast(state, 'card_433', 'area', protect);
  assert.deepEqual([first.health, second.health], [40, 30]);
});

test('Meteor, Decay, and Land Blight change levels only, with a Level 1 floor', () => {
  const state = fixture();
  const resident = occupy(state, 2, 'card_16', enemy, {}, { level: 2, status: { id: 'preserve' } });
  occupy(state, 1, 'card_16', actor, {}, { level: 3 });
  occupy(state, 4, 'card_16', enemy, {}, { level: 3 });
  occupy(state, 3, 'card_16', enemy, {}, { level: 5 });
  assert.deepEqual(targets(state, 'card_343').map(target => target.id), [2, 3, 4]);
  cast(state, 'card_343', 2);
  cast(state, 'card_352');
  cast(state, 'card_407', 3);
  assert.deepEqual([1, 2, 3, 4].map(id => state.territories[id].level), [2, 1, 4, 2]);
  assert.equal(state.territories[2].creature, resident);
  assert.equal(state.territories[2].status.id, 'preserve');
});

test('Raise Land may improve an unowned Level 1 territory, which increases the structural share price', () => {
  const state = fixture();
  const initialFirePrice = deriveEconomy(state).market.Fire.price;
  assert(!targets(state, 'card_361').some(target => [0, 6, 12, 18].includes(target.id)));
  cast(state, 'card_361', 5);
  assert.equal(state.territories[5].level, 2);
  assert.equal(state.territories[5].owner, null);
  assert.equal(deriveEconomy(state).market.Fire.price, initialFirePrice + 1);
  assert(!targets(state, 'card_361').some(target => target.id === 5));
});

test('Land Shift exposes tied leading Ordinary elements and allows all four when none count', () => {
  const state = fixture();
  const creature = occupy(state, 1, 'card_16', enemy, {}, { element: 'Fire', level: 3 });
  occupy(state, 2, 'card_16', enemy);
  occupy(state, 3, 'card_16', actor, {}, { element: 'Multi' });
  const options = targets(state, 'card_399').map(option => option.id);
  assert.deepEqual(options.filter(id => id.startsWith('1:')), ['1:Fire', '1:Water']);
  assert.deepEqual(options.filter(id => id.startsWith('3:')), ['3:Fire', '3:Water', '3:Earth', '3:Air']);
  assert(!options.some(id => id.startsWith('5:')));
  cast(state, 'card_399', '1:Water');
  assert.deepEqual([state.territories[1].element, state.territories[1].level, state.territories[1].creature], ['Water', 3, creature]);
});

test('Blend Land and all four Rites preserve occupants and separate terrain, chains, and market structure', () => {
  const state = fixture();
  const resident = occupy(state, 1, 'card_72', actor, {}, { level: 2 });
  const before = deriveEconomy(state);
  cast(state, 'card_430', 1);
  const multi = deriveEconomy(state);
  assert.equal(state.territories[1].element, 'Multi');
  assert.equal(multi.market.Fire.price, before.market.Fire.price - 2);
  assert.equal(multi.participants.player.chains.Fire, 0);
  for (const [id, element] of [['card_451', 'Water'], ['card_473', 'Fire'], ['card_477', 'Air'], ['card_478', 'Earth']]) {
    cast(state, id, 1);
    assert.deepEqual([state.territories[1].element, state.territories[1].level, state.territories[1].creature], [element, 2, resident]);
  }
});

test('Peakfall offers only the enemy’s tied highest-level lands', () => {
  const state = fixture();
  occupy(state, 1, 'card_16', actor, {}, { level: 5 });
  occupy(state, 2, 'card_16', enemy, {}, { level: 4 });
  occupy(state, 3, 'card_16', enemy, {}, { level: 4 });
  occupy(state, 4, 'card_16', enemy, {}, { level: 3 });
  assert.deepEqual(targets(state, 'card_459').map(target => target.id), [2, 3]);
  cast(state, 'card_459', 3);
  assert.deepEqual([2, 3, 4].map(id => state.territories[id].level), [4, 3, 3]);
});

test('Land Trade swaps control of an equal-level pair without moving either resident or its status', () => {
  const state = fixture();
  const own = occupy(state, 1, 'card_16', actor, { health: 25 }, { level: 2, status: { id: 'preserve-own' } });
  const other = occupy(state, 2, 'card_108', enemy, { health: 18 }, { level: 2, status: { id: 'preserve-other' } });
  occupy(state, 3, 'card_16', enemy, {}, { level: 3 });
  state.commandSpaces = [1];
  assert.deepEqual(targets(state, 'card_470').map(target => target.id), ['1:2']);
  cast(state, 'card_470', '1:2');
  assert.deepEqual([state.territories[1].owner, state.territories[2].owner], [enemy, actor]);
  assert.deepEqual([state.territories[1].creature, state.territories[2].creature], [own, other]);
  assert.deepEqual([state.territories[1].status.id, state.territories[2].status.id], ['preserve-own', 'preserve-other']);
  assert.deepEqual(state.commandSpaces, []);
  assert.equal(state.creatureDeaths.length, 0);
});

test('Recall Weak offers each owner’s tied weakest creatures and preserves the actual instance on overflow', () => {
  const state = fixture();
  occupy(state, 1, 'card_16', actor, { maxHealth: 50 });
  occupy(state, 2, 'card_108', actor, { maxHealth: 30 });
  const returned = occupy(state, 3, 'card_18', enemy, {}, { level: 3, status: { id: 'remove' } });
  occupy(state, 4, 'card_18', enemy);
  state.participants.rival.hand = expandRecipe({ card_16: 6 });
  assert.deepEqual(targets(state, 'card_368').map(target => target.id), [2, 3, 4]);
  const { result } = cast(state, 'card_368', 3);
  assert.match(result.summary, /hand is full/);
  assert.deepEqual(state.participants.rival.spent, [returned.instance]);
  assert.equal(state.participants.rival.hand.length, 6);
  assert.deepEqual(state.territories[3], { owner: null, element: 'Earth', level: 1, baseValue: 100, creature: null });
  assert.deepEqual(state.creatureDeaths, []);
});

test('Hidden Camp creates an independent hand copy even when its conditional placement cannot occur', () => {
  const state = fixture();
  state.participants.player.position = 1;
  state.territories[1].level = 2;
  const { result } = cast(state, 'card_380');
  const creature = state.territories[1].creature;
  assert.equal(result.placedSpaceId, 1);
  assert.equal(creature.instance.cardId, 'card_19');
  assert.equal(state.territories[1].level, 2);
  assert.equal(state.participants.player.hand[0].cardId, 'card_380');
  assert.notEqual(state.participants.player.hand[0].instanceId, creature.instance.instanceId);
  assert.equal(state.boardActionUsed, false);
  assert.equal(cast(state, 'card_380').result.placedSpaceId, null);
  assert.equal(state.participants.player.hand.length, 2);
  state.participants.player.position = 12;
  state.participants.player.hand.push(...expandRecipe({ card_16: 4 }));
  assert.equal(cast(state, 'card_380').result.placedSpaceId, null);
  assert.equal(state.participants.player.spent[0].cardId, 'card_380');
});

test('Raise Skeleton samples exactly once among sorted legal vacancies and projection consumes no RNG', () => {
  for (const [sample, expected] of [[0, 2], [0.499, 2], [0.5, 19], [0.9999, 19]]) {
    const state = fixture();
    for (const id of Object.keys(state.territories).map(Number)) if (id !== 2 && id !== 19) occupy(state, id, 'card_16', enemy);
    let calls = 0;
    const options = { rng: () => { calls++; return sample; } };
    assert.deepEqual(targets(state, 'card_456', options)[0].vacantSpaceIds, [2, 19]);
    assert.equal(calls, 0);
    const { result } = cast(state, 'card_456', undefined, options);
    assert.equal(calls, 1);
    assert.equal(result.placedSpaceId, expected);
    assert.equal(state.territories[expected].creature.instance.cardId, 'card_50');
    assert.equal(state.territories[expected].owner, actor);
    assert.equal(state.boardActionUsed, false);
    const remaining = expected === 2 ? 19 : 2;
    const projection = cast(state, 'card_456', undefined, { project: true, projectSpaceId: remaining,
      rng: () => assert.fail('Projection consumed random outcome') });
    assert.equal(projection.result.placedSpaceId, remaining);
    assert.deepEqual(targets(state, 'card_456'), []);
  }
});

function castingFixture(spellId, discard = false) {
  const state = fixture();
  state.phase = PHASES.SPELL;
  state.turnOrder = [actor, enemy];
  state.participants.player.crystals = 1000;
  const [spell, payment] = expandRecipe({ [spellId]: 1, ...(discard ? { card_16: 1 } : {}) });
  state.participants.player.hand = payment ? [spell, payment] : [spell];
  return { state, spell, payment };
}

test('Integrated Hidden Camp pays its spell cost and exact discard once before creating its two copies', () => {
  const { state, spell, payment } = castingFixture('card_380', true);
  const caster = state.participants.player;
  caster.position = 5;
  state.territories[5].level = 2;
  const pending = checkSpell(state, actor, spell.instanceId, runtimeCards);
  assert(pending.ok && pending.awaitingDiscards);
  assert(!checkSpell(state, actor, spell.instanceId, runtimeCards, [spell.instanceId]).ok);
  const chosen = [payment.instanceId];
  const quote = previewSpell(state, actor, spell.instanceId, actor, runtimeCards, chosen);
  assert(quote.ok);
  assert.deepEqual(quote.destination, { kind: 'territory', id: 5 });
  const result = commitSpell(state, actor, spell.instanceId, actor, runtimeCards, quote, { rng: () => assert.fail('Hidden Camp sampled RNG') });
  assert(result.ok);
  assert.equal(caster.crystals, 1000 - runtimeCards.card_380.costCrystals);
  assert.deepEqual(caster.spent, [spell, payment]);
  assert.equal(caster.hand.length, 1);
  assert.equal(caster.hand[0].cardId, 'card_380');
  assert.notEqual(caster.hand[0].instanceId, spell.instanceId);
  assert.equal(state.territories[5].creature.instance.cardId, 'card_19');
  assert.equal(state.territories[5].level, 2);
  assert.equal(state.boardActionUsed, false);
  assert.equal(state.phase, PHASES.MOVE);
  assert(!commitSpell(state, actor, spell.instanceId, actor, runtimeCards, quote).ok);
});

test('Integrated Raise Skeleton rejects a stale vacancy snapshot without payment or RNG use', () => {
  const { state, spell, payment } = castingFixture('card_456', true);
  const discards = [payment.instanceId];
  const [selection] = checkSpell(state, actor, spell.instanceId, runtimeCards, discards).targets;
  const old = previewSpell(state, actor, spell.instanceId, selection.id, runtimeCards, discards);
  occupy(state, 1, 'card_16', enemy);
  const stale = commitSpell(state, actor, spell.instanceId, selection.id, runtimeCards, old, { rng: () => assert.fail('Stale quote sampled RNG') });
  assert(!stale.ok);
  assert.equal(state.participants.player.crystals, 1000);
  assert.deepEqual(state.participants.player.hand, [spell, payment]);
  const fresh = previewSpell(state, actor, spell.instanceId, selection.id, runtimeCards, discards);
  assert(fresh.ok);
  let rolls = 0;
  const result = commitSpell(state, actor, spell.instanceId, selection.id, runtimeCards, fresh, { rng: () => { rolls++; return 0; } });
  assert(result.ok);
  assert.equal(rolls, 1);
  assert.equal(state.territories[2].creature.instance.cardId, 'card_50');
  assert.equal(state.participants.player.crystals, 1000 - runtimeCards.card_456.costCrystals);
  assert.deepEqual(state.participants.player.spent, [spell, payment]);
});

test('Integrated Recall Weak quotes the owner’s post-payment hand capacity', () => {
  const { state, spell } = castingFixture('card_368');
  const owner = state.participants.player;
  owner.hand.push(...expandRecipe({ card_16: 5 }));
  state.participants.rival.hand = expandRecipe({ card_16: 6 });
  const own = occupy(state, 1, 'card_18');
  occupy(state, 2, 'card_18', enemy);
  const ownQuote = previewSpell(state, actor, spell.instanceId, 1, runtimeCards);
  const enemyQuote = previewSpell(state, actor, spell.instanceId, 2, runtimeCards);
  assert.match(ownQuote.summary, /returned to its owner’s hand/);
  assert.match(enemyQuote.summary, /discarded because its owner’s hand is full/);
  assert(commitSpell(state, actor, spell.instanceId, 1, runtimeCards, ownQuote).ok);
  assert.equal(owner.hand.length, 6);
  assert.equal(owner.hand.at(-1), own.instance);
  assert.equal(state.territories[1].creature, null);
  assert.equal(state.destructionCount, 0);
});

test('Integrated World Storm records both deaths and original statistics after one spell payment', () => {
  const { state, spell, payment } = castingFixture('card_465', true);
  const own = occupy(state, 1, 'card_18');
  const other = occupy(state, 2, 'card_16', enemy, { health: 18 });
  const quote = previewSpell(state, actor, spell.instanceId, 'area', runtimeCards, [payment.instanceId]);
  assert(quote.ok);
  assert(commitSpell(state, actor, spell.instanceId, 'area', runtimeCards, quote).ok);
  assert.equal(state.participants.player.crystals, 1000 - runtimeCards.card_465.costCrystals);
  assert.deepEqual(state.participants.player.spent, [spell, payment]);
  assert.equal(state.destructionCount, 2);
  assert.deepEqual(state.destructionHistory.map(({ instance, source, previousStats }) => [instance, source.cardId, previousStats.health]), [
    [own.instance, 'card_465', 10], [other.instance, 'card_465', 18],
  ]);
});

test('Integrated Raise Land leaves its vacant upgrade available to a later legal summon', () => {
  const { state, spell } = castingFixture('card_361');
  const quote = previewSpell(state, actor, spell.instanceId, 1, runtimeCards);
  assert(quote.ok);
  assert(commitSpell(state, actor, spell.instanceId, 1, runtimeCards, quote).ok);
  const [claim] = expandRecipe({ card_16: 1 });
  const participant = state.participants.player;
  participant.hand.push(claim);
  participant.position = 1;
  state.phase = PHASES.LANDING;
  assert(summonCreature(state, actor, claim.instanceId, runtimeCards).ok);
  assert.equal(state.territories[1].level, 2);
  assert.equal(state.territories[1].creature.instance, claim);
});
