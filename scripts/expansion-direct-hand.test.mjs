import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HAND_SPELLS, addFreshHandCard, applyHandSpell, discardHandCard, handSpellTargets,
  returnToDrawPile, returnToHand } from '../direct-hand-effects.js';
import { createInitialState } from '../state.js';
import { expandRecipe } from '../opening-deal.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { canDiscard, checkSpell, chooseTurnOrder, commitSpell, committableSpellTarget, discardCard,
  PHASES, previewSpell } from '../rules.js';
import { rivalPublicState } from '../rival-public.js';
import { createSession } from '../session.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const cards = await readJson('../docs/catalog/cards.json');
const cardsById = Object.fromEntries(cards.cards.map(card => [card.id, card]));
const { decksById } = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const copies = (...ids) => ids.map(copy);
const idsOf = cards => cards.map(card => card.cardId);
const noRandom = () => { throw new Error('This operation should not sample the match RNG.'); };

function cast(state, id, targetId, { actor = 'player', discards = [], ...extraOps } = {}) {
  const caster = state.participants[actor];
  const instance = copy(id);
  caster.hand.push(instance);
  const spell = HAND_SPELLS[id];
  const target = handSpellTargets(state, actor, spell, cardsById, { instance, discards }).find(option => option.id === targetId);
  assert(target, `${id} target ${targetId} available before payment`);
  caster.crystals -= cardsById[id].costCrystals;
  discardHandCard(state, actor, instance.instanceId);
  for (const discard of discards) discardHandCard(state, actor, discard.instanceId);
  const result = applyHandSpell(state, actor, spell, target, { cardsById, decksById, rng: noRandom, ...extraOps });
  assert.equal(result.ok, true, result.reason);
  return { result, target, instance };
}

for (const [id, cardId, otherIds] of [
  ['card_339', 'card_254', ['card_16', 'card_347']],
  ['card_467', 'card_347', ['card_16', 'card_254']],
]) {
  test(`${cardsById[id].name} moves one chosen enemy instance of its category and preserves other copies`, () => {
    const state = createInitialState();
    const { player, rival } = state.participants;
    const selected = copy(cardId);
    const extra = copy(cardId);
    const own = copy(cardId);
    rival.hand = [...copies(...otherIds), selected, extra];
    player.hand = [own];
    state.selectedInstanceId = selected.instanceId;
    const wanted = handSpellTargets(state, 'player', HAND_SPELLS[id], cardsById);
    assert.deepEqual(wanted.map(target => target.instance), [selected, extra]);
    const { result } = cast(state, id, selected.instanceId);
    assert.equal(result.transferred, 1);
    assert.deepEqual(player.hand, [own, selected]);
    assert.deepEqual(idsOf(rival.hand), [...otherIds, cardId]);
    assert.deepEqual(rival.spent, []);
    assert.equal(state.selectedInstanceId, null);
    assert.deepEqual(state.creatureDeaths, []);
  });
}

test('Smash Gear destroys all item hand cards, and Luxury Ban uses an inclusive 100 C printed cost', () => {
  const state = createInitialState();
  const { player, rival } = state.participants;
  state.turnOrder = ['rival', 'player'];
  const item = copy('card_254'), priceyCreature = copy('card_156'), priceySpell = copy('card_480');
  const priceyItem = copy('card_297'), cheapCreature = copy('card_16');
  player.hand = [item, priceyCreature, cheapCreature];
  rival.hand = [priceyItem, priceySpell];
  const sharedPile = copies('card_297', 'card_260');
  rival.drawPile = sharedPile;
  const { result: smash } = cast(state, 'card_348', 'all');
  assert.equal(smash.destroyed, 2);
  assert.equal(player.spent.at(-1), item);
  assert.equal(rival.spent.at(-1), priceyItem);
  assert.deepEqual(player.hand, [priceyCreature, cheapCreature]);
  // Luxury Ban spends itself before applying its >=100 test to both remaining hands.
  const { result: ban } = cast(state, 'card_431', 'all');
  const destroyed = [priceyCreature, priceySpell].filter(card => cardsById[card.cardId].costCrystals >= 100);
  assert(destroyed.includes(priceyCreature));
  assert.equal(ban.destroyed, destroyed.length);
  assert.deepEqual(player.hand, [cheapCreature]);
  assert.equal(rival.drawPile, sharedPile);
  assert.deepEqual(state.creatureDeaths, []);
});

test('Cull Copies snapshots both hands after paying costs and preserves unique copies', () => {
  const state = createInitialState();
  const { player, rival } = state.participants;
  const paid = copy('card_260');
  player.hand = [paid, ...copies('card_16', 'card_16', 'card_348')];
  rival.hand = copies('card_260', 'card_348', 'card_397');
  const { result, target } = cast(state, 'card_362', 'all', { discards: [paid] });
  assert.match(target.summary, /Destroy 4 cards/);
  assert.equal(result.destroyed, 4);
  assert.deepEqual(player.hand, []);
  assert.deepEqual(idsOf(rival.hand), ['card_260', 'card_397']);
  assert.deepEqual(idsOf(player.spent), ['card_362', 'card_260', 'card_16', 'card_16', 'card_348']);
  assert.deepEqual(idsOf(rival.spent), ['card_348']);
});

test('Cantrip draws then creates a fresh same-ID copy, with distinct outcomes at the hand cap', () => {
  const state = createInitialState();
  const { player } = state.participants;
  player.hand = copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254');
  const top = copy('card_348');
  player.drawPile = [top];
  const { instance, result } = cast(state, 'card_370', 'self');
  assert.deepEqual([result.drawn, result.created, result.overflowed, result.pendingDiscard], [1, 0, 1, null]);
  assert.equal(player.hand.at(-1), top);
  const overflowed = player.spent.at(-1);
  assert.equal(overflowed.cardId, instance.cardId);
  assert.notEqual(overflowed.instanceId, instance.instanceId);
  assert.equal(player.drawPile.length, 0);

  player.hand.pop();
  const empty = cast(state, 'card_370', 'self');
  assert.deepEqual([empty.result.drawn, empty.result.created], [0, 1]);
  assert.equal(player.hand.at(-1).cardId, 'card_370');
  assert.notEqual(player.hand.at(-1).instanceId, empty.instance.instanceId);
});

test('Windfall credits the selected participant even from an empty pile, and routes an opposing overflow to its owner', () => {
  const state = createInitialState();
  const { player, rival } = state.participants;
  const empty = cast(state, 'card_379', 'rival');
  assert.deepEqual([empty.result.gained, empty.result.drawn, rival.crystals], [100, 0, 300]);
  rival.hand = copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254', 'card_348');
  const drawn = copy('card_347');
  rival.drawPile = [drawn];
  const requested = [];
  const { result } = cast(state, 'card_379', 'rival', { requestDiscard: (...args) => requested.push(args) });
  assert.deepEqual([result.drawn, rival.hand.length, rival.crystals], [1, 7, 400]);
  assert.deepEqual(requested, [['rival', drawn.instanceId]]);
  assert.deepEqual(result.pendingDiscard, { actor: 'rival', drawId: drawn.instanceId });
  assert.equal(rival.hand.at(-1), drawn);
  assert.deepEqual(player.hand, []);
});

test('Alms adds the 80 C bank grant and one fresh copy without touching the draw pile', () => {
  const state = createInitialState();
  const { player } = state.participants;
  const pile = copies('card_16', 'card_18');
  player.drawPile = pile;
  const { result, instance } = cast(state, 'card_434', 'self');
  assert.deepEqual([result.gained, result.drawn, result.created], [80, 0, 1]);
  assert.equal(player.crystals, 200 - cardsById.card_434.costCrystals + 80);
  assert.equal(player.hand[0].cardId, instance.cardId);
  assert.notEqual(player.hand[0].instanceId, instance.instanceId);
  assert.equal(player.drawPile, pile);
  assert.equal(player.drawPile.length, 2);
});

test('Redraw uses the remaining paid-hand count, stops at an empty pile, and retains Extra cast', () => {
  const state = createInitialState();
  const { player } = state.participants;
  player.hand = copies('card_16', 'card_18', 'card_19', 'card_50');
  player.drawPile = copies('card_254', 'card_348');
  const { result, target } = cast(state, 'card_435', 'self');
  assert.match(target.summary, /remaining 4 cards/);
  assert.deepEqual([result.destroyed, result.drawn, player.drawPile.length], [4, 2, 0]);
  assert.deepEqual(idsOf(player.hand), ['card_348', 'card_254']);
  assert.deepEqual(idsOf(player.spent), ['card_435', 'card_16', 'card_18', 'card_19', 'card_50']);
  assert.equal(HAND_SPELLS.card_435.extraCast, true);
});

test('Draw Two pops the pile from the top in one effect, with a single discard request after both draws', () => {
  const state = createInitialState();
  const { player } = state.participants;
  player.hand = copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254');
  const [bottom, next, top] = copies('card_397', 'card_347', 'card_348');
  player.drawPile = [bottom, next, top];
  const requested = [];
  const { result } = cast(state, 'card_479', 'self', { requestDiscard: (actor, drawId) => {
    requested.push([actor, drawId, player.hand.length]);
  } });
  assert.deepEqual([result.drawn, player.drawPile], [2, [bottom]]);
  assert.deepEqual(player.hand.slice(-2), [top, next]);
  assert.deepEqual(requested, [['player', next.instanceId, 7]]);
});

test('Seek Card offers only live available kinds and pulls the first matching card while preserving remaining order', () => {
  const state = createInitialState();
  const { player } = state.participants;
  const [bottom, secondItem, firstItem, top] = copies('card_16', 'card_260', 'card_254', 'card_18');
  player.drawPile = [bottom, secondItem, firstItem, top];
  assert.deepEqual(handSpellTargets(state, 'player', HAND_SPELLS.card_427, cardsById).map(target => target.id), ['creature', 'item']);
  const { result } = cast(state, 'card_427', 'item');
  assert.equal(result.drawn, 1);
  assert.deepEqual(player.hand, [firstItem]);
  assert.deepEqual(player.drawPile, [bottom, secondItem, top]);
  const rejected = applyHandSpell(state, 'player', HAND_SPELLS.card_427, { kind: 'spell' }, { cardsById });
  assert.equal(rejected.ok, false);
  player.drawPile = [];
  assert.deepEqual(handSpellTargets(state, 'player', HAND_SPELLS.card_427, cardsById), []);
});

test('Buyout chooses from either hand except the cast instance and pays the chosen card’s owner', () => {
  const state = createInitialState();
  const { player, rival } = state.participants;
  const current = copy('card_458');
  const own = copy('card_16');
  const paid = copy('card_78');
  player.hand = [current, paid, own];
  rival.hand = copies('card_18');
  const options = handSpellTargets(state, 'player', HAND_SPELLS.card_458, cardsById,
    { instance: current, discards: [paid] });
  assert.deepEqual(options.map(target => target.instance), [own, rival.hand[0]]);
  assert.match(options[0].label, /hand slot 3/);
  // Remove the temporary cast fixture, leaving the original chosen copy.
  player.hand = [own];
  const { result } = cast(state, 'card_458', own.instanceId);
  assert.deepEqual([result.destroyed, result.gained, player.crystals, rival.crystals],
    [1, 150, 200 - cardsById.card_458.costCrystals + 150, 200]);
  assert.equal(player.spent.at(-1), own);
});

test('Erase Spell deletes exact-ID copies from both live hands and piles and preserves relative order', () => {
  const state = createInitialState();
  const { player, rival } = state.participants;
  player.hand = copies('card_347', 'card_16');
  rival.hand = copies('card_347', 'card_18');
  player.drawPile = copies('card_16', 'card_347', 'card_254');
  rival.drawPile = copies('card_254', 'card_347', 'card_18', 'card_347');
  const { result } = cast(state, 'card_460', rival.hand[0].instanceId);
  assert.deepEqual([result.destroyed, result.pileDestroyed], [2, 3]);
  assert.deepEqual(idsOf(player.hand), ['card_16']);
  assert.deepEqual(idsOf(rival.hand), ['card_18']);
  assert.deepEqual(idsOf(player.drawPile), ['card_16', 'card_254']);
  assert.deepEqual(idsOf(rival.drawPile), ['card_254', 'card_18']);
  assert.deepEqual(idsOf(player.spent), ['card_460', 'card_347', 'card_347']);
  assert.deepEqual(idsOf(rival.spent), ['card_347', 'card_347', 'card_347']);
  assert.equal(decksById.starter_fire_earth.recipe.card_347, 2);
});

test('Deck Renewal replaces the remaining pile by the immutable full selected recipe with fresh instances', () => {
  const state = createInitialState();
  const { rival } = state.participants;
  rival.hand = copies('card_18', 'card_16');
  rival.spent = copies('card_18');
  const oldPile = copies('card_347');
  rival.drawPile = oldPile;
  rival.statuses = [{ id: 'roll-one' }];
  const prior = { hand: rival.hand, spent: rival.spent, statuses: rival.statuses, crystals: rival.crystals };
  let rolls = 0;
  const { result } = cast(state, 'card_440', 'rival', { shuffleRng: () => { rolls++; return 0; } });
  assert.equal(result.renewed, 50);
  assert.equal(rolls, 49);
  const counts = {};
  for (const card of rival.drawPile) counts[card.cardId] = (counts[card.cardId] ?? 0) + 1;
  assert.deepEqual(counts, { ...decksById.rival_fixed.recipe });
  assert.equal(new Set(rival.drawPile.map(card => card.instanceId)).size, 50);
  assert(!rival.drawPile.includes(prior.hand[0]) && !rival.drawPile.includes(oldPile[0]));
  for (const [key, value] of Object.entries(prior)) assert.equal(rival[key], value);
  assert.equal(applyHandSpell(state, 'player', HAND_SPELLS.card_440, { id: 'rival' }, { cardsById }).ok, false);
});

test('False Summons replaces distinct random positions, preserves all others, and accepts zero or one slot', () => {
  const state = createInitialState();
  const { rival } = state.participants;
  rival.drawPile = copies('card_16', 'card_18', 'card_254', 'card_347');
  const before = rival.drawPile.slice();
  const rolls = [0.28, 0.99];
  const { result } = cast(state, 'card_340', 'rival', { rng: () => rolls.shift() });
  assert.deepEqual([result.replaced, rolls.length], [2, 0]);
  assert.deepEqual(idsOf(rival.drawPile), ['card_16', 'card_19', 'card_254', 'card_19']);
  assert.equal(rival.drawPile[0], before[0]);
  assert.equal(rival.drawPile[2], before[2]);
  assert.notEqual(rival.drawPile[1].instanceId, rival.drawPile[3].instanceId);
  assert.deepEqual(state.creatureDeaths, []);
  rival.drawPile = copies('card_16');
  assert.equal(cast(state, 'card_340', 'rival').result.replaced, 1);
  rival.drawPile = [];
  assert.equal(cast(state, 'card_340', 'rival').result.replaced, 0);
});

test('Automatic hand returns preserve card identity, discard on overflow, and creation uses fresh identity', () => {
  const { player } = createInitialState().participants;
  const returnable = copy('card_258');
  assert.equal(returnToHand(player, returnable), 'hand');
  assert.equal(player.hand[0], returnable);
  player.hand.push(...copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254'));
  const overflowed = copy('card_310');
  assert.equal(returnToHand(player, overflowed), 'spent');
  assert.equal(player.spent[0], overflowed);
  const created = addFreshHandCard(player, 'card_370');
  assert.equal(created.zone, 'spent');
  assert.equal(created.instance, player.spent.at(-1));
  assert.equal(new Set([...player.hand, ...player.spent].map(instance => instance.instanceId)).size, 8);
});

test('Draw-pile returns choose each gap with equal width and keep all unaffected order', () => {
  const { player } = createInitialState().participants;
  const originals = copies('card_16', 'card_18', 'card_19');
  const returned = copy('card_260');
  for (let index = 0; index <= originals.length; index++) {
    for (const value of [.0001, .9999]) {
      player.drawPile = originals.slice();
      const selected = returnToDrawPile(player, returned, () => (index + value) / (originals.length + 1));
      assert.equal(selected, index);
      assert.equal(player.drawPile[index], returned);
      assert.deepEqual(player.drawPile.filter(instance => instance !== returned), originals);
    }
  }
  player.drawPile = [];
  assert.equal(returnToDrawPile(player, returned, noRandom), 0);
  assert.equal(player.drawPile[0], returned);
});

test('Public projections use draw counts and known hand effects, without consulting private piles or RNG', () => {
  const state = createInitialState();
  for (const participant of Object.values(state.participants)) {
    Object.defineProperty(participant, 'drawPile', { get() { throw new Error('Projected effect read a hidden pile'); } });
    participant.drawCount = 3;
  }
  const { player, rival } = state.participants;
  const ops = { cardsById, project: true, rng: noRandom, shuffleRng: noRandom, createCard: noRandom, requestDiscard: noRandom };
  const seek = HAND_SPELLS.card_427;
  const options = handSpellTargets(state, 'player', seek, cardsById, { project: true });
  assert.deepEqual(options.map(target => target.kind), ['creature', 'item', 'spell']);
  assert.equal(applyHandSpell(state, 'player', seek, options[1], ops).drawn, 1);
  assert.deepEqual([player.drawCount, player.hand.length], [2, 0]);
  assert.equal(applyHandSpell(state, 'player', HAND_SPELLS.card_479, { id: 'self' }, ops).drawn, 2);
  assert.equal(player.drawCount, 0);
  assert.equal(applyHandSpell(state, 'player', HAND_SPELLS.card_340, { id: 'rival' }, ops).replaced, 2);
  assert.equal(rival.drawCount, 3);
  assert.equal(applyHandSpell(state, 'player', HAND_SPELLS.card_440, { id: 'rival' }, ops).renewed, 50);
  assert.equal(rival.drawCount, 50);
});

test('Deck and creation previews preserve state and consume no match-card instance IDs', () => {
  const state = createInitialState();
  chooseTurnOrder(state, () => 0);
  const { player } = state.participants;
  player.hand = copies('card_370', 'card_440', 'card_340', 'card_427');
  player.drawPile = copies('card_16', 'card_254');
  state.participants.rival.drawPile = copies('card_16', 'card_18', 'card_19');
  const lastSequence = Number(state.participants.rival.drawPile.at(-1).instanceId.split('-').at(-1));
  const untouched = structuredClone(state);
  for (const [index, target] of [[0, 'self'], [1, 'rival'], [2, 'rival'], [3, 'creature']]) {
    assert(previewSpell(state, 'player', player.hand[index].instanceId, target, cardsById).ok);
    assert(previewSpell(state, 'player', player.hand[index].instanceId, target, cardsById).ok);
  }
  assert.deepEqual(state, untouched);
  assert.equal(Number(copy('card_16').instanceId.split('-').at(-1)), lastSequence + 1);
});

test('Rival Seek Card forecasts from public draw count and reconciles an unavailable kind only at live commitment', () => {
  const state = createInitialState();
  chooseTurnOrder(state, () => 0.99);
  const { rival } = state.participants;
  const seek = copy('card_427');
  const onlyCreature = copy('card_16');
  rival.hand = [seek];
  rival.drawPile = [onlyCreature];
  const view = rivalPublicState(state);
  assert.equal(view.participants.rival.drawCount, 1);
  assert.equal(Object.hasOwn(view.participants.rival, 'drawPile'), false);
  assert.deepEqual(checkSpell(view, 'rival', seek.instanceId, cardsById).targets.map(target => target.id),
    ['creature', 'item', 'spell']);
  const actual = committableSpellTarget(state, 'rival', seek.instanceId, 'spell', cardsById);
  assert.equal(actual, 'creature');
  const result = commitSpell(state, 'rival', seek.instanceId, actual, cardsById, undefined, { decksById, rng: noRandom });
  assert(result.ok);
  assert.deepEqual(rival.hand, [onlyCreature]);
  assert.equal(state.phase, PHASES.MOVE);
});

test('Rival Windfall lets the off-turn Player discard and resumes the Rival’s move', () => {
  const state = createInitialState();
  chooseTurnOrder(state, () => 0.99);
  const { player, rival } = state.participants;
  const windfall = copy('card_379');
  rival.hand = [windfall];
  player.hand = copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254', 'card_348');
  const top = copy('card_347');
  const oldCard = player.hand[0];
  player.drawPile = [top];
  const result = commitSpell(state, 'rival', windfall.instanceId, 'player', cardsById, undefined, { decksById, rng: noRandom });
  assert(result.ok);
  assert.deepEqual([state.phase, state.activeParticipant, state.pendingDiscard.actor, state.pendingDiscard.drawId],
    [PHASES.DRAW, 'rival', 'player', top.instanceId]);
  assert.equal(canDiscard(state, 'rival', oldCard.instanceId, top.instanceId), false);
  assert(canDiscard(state, 'player', oldCard.instanceId, top.instanceId));
  assert(discardCard(state, 'player', oldCard.instanceId, top.instanceId).ok);
  assert.deepEqual([state.phase, state.activeParticipant, state.pendingDiscard], [PHASES.MOVE, 'rival', null]);
  assert.equal(player.spent.at(-1), oldCard);
  assert.equal(player.hand.length, 6);
});

test('A live Player Windfall lets the off-turn Rival discard automatically and resumes the Player spell callback', () => {
  let state;
  let completed = 0;
  const game = createSession({
    cardsById, decksById, rng: () => 0, shuffleRng: () => 0, schedule: noRandom,
    render(next) { state = next; },
  });
  game.start();
  const { player, rival } = state.participants;
  const spell = copy('card_379');
  player.hand = [spell];
  rival.hand = copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254', 'card_348');
  rival.drawPile = copies('card_347');
  const quote = game.previewSpell(spell.instanceId, 'rival');
  assert(quote.ok);
  assert(game.confirmSpell(quote, () => completed++));
  assert.deepEqual([rival.hand.length, rival.drawPile.length, rival.spent.length], [6, 0, 1]);
  assert.deepEqual([state.phase, state.activeParticipant, state.pendingDiscard, completed],
    [PHASES.MOVE, 'player', null, 1]);
  assert.deepEqual(player.spent, [spell]);
  game.stop();
});

test('Draw Two pauses a live session once until the Player discards and resumes the move phase exactly once', () => {
  let state;
  let completed = 0;
  const game = createSession({
    cardsById, decksById, rng: () => 0, shuffleRng: () => 0,
    schedule() { throw new Error('An unresolved Player discard must not schedule movement.'); },
    render(next) { state = next; },
  });
  game.start();
  const { player } = state.participants;
  const spell = copy('card_479');
  player.hand = [...copies('card_16', 'card_18', 'card_19', 'card_50', 'card_254'), spell];
  player.drawPile = copies('card_347', 'card_348');
  const [drawnLast] = player.drawPile;
  const quote = game.previewSpell(spell.instanceId, 'self');
  assert(quote.ok);
  assert(game.confirmSpell(quote, () => completed++));
  assert.deepEqual([state.phase, state.pendingDiscard.drawId, player.hand.length, completed],
    [PHASES.DRAW, drawnLast.instanceId, 7, 0]);
  assert.equal(game.roll(), false);
  const oldCard = player.hand[0];
  game.inspectCard(oldCard.instanceId);
  assert(game.confirmDiscard(oldCard.instanceId, drawnLast.instanceId));
  assert.deepEqual([state.phase, state.pendingDiscard, player.hand.length, player.drawPile.length, completed],
    [PHASES.MOVE, null, 6, 0, 1]);
  assert.equal(game.confirmDiscard(oldCard.instanceId, drawnLast.instanceId), false);
  assert.deepEqual(player.spent, [spell, oldCard]);
  game.stop();
});

test('An empty pile refreshes from the immutable starting recipe only at normal turn-start draw', () => {
  const state = createInitialState();
  const { player } = state.participants;
  const spent = copy('card_347');
  player.spent = [spent];
  let samples = 0;
  chooseTurnOrder(state, () => 0, { decksById, shuffleRng: () => { samples++; return 0; } });
  assert.equal(state.phase, PHASES.SPELL);
  assert.equal(samples, 49);
  assert.equal(player.drawPile.length, 49);
  assert.equal(player.hand.length, 1);
  const quantities = {};
  for (const card of [...player.drawPile, ...player.hand]) quantities[card.cardId] = (quantities[card.cardId] ?? 0) + 1;
  assert.deepEqual(quantities, { ...decksById.starter_fire_earth.recipe });
  assert.deepEqual(player.spent, [spent]);
  assert(![...player.drawPile, ...player.hand].includes(spent));
});
