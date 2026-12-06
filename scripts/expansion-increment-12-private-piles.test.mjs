import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard, startingDecks } from '../opening-deal.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { pickRival } from '../rival-evaluator.js';
import { PHASES, canRoll, canUseSpellPhase, checkSpell, commitPrivatePileChoice, commitSpell, discardCard,
  endTurn, finishBoardActions, getPrivatePileDecision, passSpell, previewSpell } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url)));
const cards = Object.fromEntries(read('docs/catalog/cards.json').cards.map(card => [card.id, card]));
const { decksById } = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const foretell = 'card_374';
const fateCut = 'card_424';
const noRandom = () => assert.fail('Private inspection does not sample the match RNG or shuffle a new pile.');
const copyIds = copies => copies.map(card => card.instanceId);
const opponents = { player: 'rival', rival: 'player' };
const sampleCards = ['card_19', 'card_78', 'card_16', 'card_18', 'card_19', 'card_78', 'card_50', 'card_254'];

function fixture(cardId, actor, size) {
  const other = opponents[actor];
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.SPELL });
  const source = createMatchCard(cardId);
  const caster = state.participants[actor];
  caster.hand = [source, ...sampleCards.slice(0, 5).map(createMatchCard)];
  const targetId = cardId === foretell ? 'self' : other;
  const owner = state.participants[cardId === foretell ? actor : other];
  const original = sampleCards.slice(0, size).map(createMatchCard);
  owner.drawPile = original.slice();
  const preview = () => previewSpell(state, actor, source.instanceId, targetId, cards);
  const cast = expected => commitSpell(state, actor, source.instanceId, targetId, cards, expected, { rng: noRandom, shuffleRng: noRandom, decksById });
  const observe = (controller = actor) => getPrivatePileDecision(state, controller);
  const select = (decisionId, instanceId, controller = actor) => commitPrivatePileChoice(state, controller, decisionId, instanceId, cards);
  return { state, actor, other, caster, owner, original, source, targetId, preview, cast, observe, select };
}

for (const actor of Object.keys(opponents)) {
  for (const cardId of [foretell, fateCut]) {
    const name = cards[cardId].name;
    const takes = cardId === foretell;
    for (const size of [0, 1, 2, 3, 4, 5, 6, 8]) {
      test(`${actor} ${name} with ${size} remaining cards pays once and resolves the exact authorized copy`, () => {
        const { state, other, caster, owner, original, source, preview, cast, observe, select } = fixture(cardId, actor, size);
        const paidHand = caster.hand.slice(1);
        const quote = preview();
        assert.equal(quote.cost, takes ? 40 : 20);
        assert.equal(quote.decision, undefined);
        assert.equal(observe(), null);
        for (const { instanceId } of original) assert(!JSON.stringify(quote).includes(instanceId));
        const result = cast(quote);
        assert.ok(result.ok, result.reason);
        assert.equal(caster.crystals, 200 - quote.cost);
        assert.deepEqual(caster.spent, [source]);
        assert.deepEqual(caster.hand, paidHand);
        assert.deepEqual(owner.drawPile, original);
        assert.equal(observe(other), null);
        const resumePhase = takes ? PHASES.MOVE : PHASES.SPELL;
        if (!size) {
          assert.equal(observe(), null);
          assert.equal(result.awaitingPrivatePileChoice, undefined);
          assert.equal(state.phase, resumePhase);
          return;
        }

        assert.equal(result.awaitingPrivatePileChoice, true);
        assert.equal(state.phase, PHASES.SPELL_CHOICE);
        assert.equal(canRoll(state, actor), false);
        assert.equal(canUseSpellPhase(state, actor), false);
        assert.equal(passSpell(state, actor).ok, false);
        assert.equal(cast(quote).ok, false);
        const decision = observe();
        assert.equal(observe(), decision);
        assert.equal(decision.participantId, actor);
        assert.equal(decision.pileOwnerId, owner.id);
        assert.equal(decision.sourceCardId, cardId);
        assert.equal(decision.effect, takes ? 'take' : 'destroy');
        assert.ok(Object.isFrozen(decision) && Object.isFrozen(decision.cards) && decision.cards.every(Object.isFrozen));
        assert.deepEqual(copyIds(decision.cards), copyIds(original.slice(-6).reverse()));

        const position = size === 8 ? 5 : Math.floor(decision.cards.length / 2);
        const selected = original[original.length - position - 1];
        assert.ok(select(decision.id, selected.instanceId).ok);
        assert.equal(select(decision.id, selected.instanceId).ok, false);
        assert.equal(observe(), null);
        assert.equal(state.phase, resumePhase);
        assert.equal(state.pendingDiscard, null);
        assert.deepEqual(owner.drawPile, original.filter(card => card !== selected));
        assert.equal(caster.hand.length, takes ? 6 : 5);
        assert.equal((takes ? caster.hand : owner.spent).at(-1), selected);
        assert.deepEqual(state.creatureDeaths, []);
        assert.equal(state.destructionCount, 0);
        assert.equal(state.log.filter(event => event.action === 'cast' && event.sourceCardId === cardId).length, 1);
        const event = state.log.find(entry => entry.action === 'private-pile-resolved');
        assert.deepEqual([event.actor, event.pileOwnerId, event.drawCount, event.handCount],
          [actor, owner.id, size - 1, takes ? 6 : 5]);
        for (const { instanceId } of original) assert(!JSON.stringify(state.log).includes(instanceId));
        if (!takes) assert(!event.text.includes(cards[selected.cardId].name));
      });
    }
  }
}

test('Fate Cut can remove the first of two inspected copies of the same definition', () => {
  const { cast, observe, select, owner, original } = fixture(fateCut, 'player', 7);
  const duplicate = createMatchCard(original[2].cardId);
  owner.drawPile[6] = duplicate;
  assert.ok(cast().ok);
  const { id, cards: choices } = observe();
  assert.equal(choices[0].cardId, choices[4].cardId);
  assert.notEqual(choices[0].instanceId, choices[4].instanceId);
  assert.ok(select(id, choices[0].instanceId).ok);
  assert.equal(owner.spent[0], duplicate);
  assert.equal(owner.drawPile[2], original[2]);
});

test('An unauthorized, stale, forged, out-of-bounds or duplicate pile choice cannot move a card', () => {
  const { state, cast, observe, select, owner, original } = fixture(foretell, 'player', 8);
  assert.ok(cast().ok);
  const { id, cards: choices } = observe();
  const current = choices[0].instanceId;
  const committed = structuredClone(state);
  assert.equal(select('old decision', current).ok, false);
  assert.equal(select(id, 'forged instance').ok, false);
  assert.equal(select(id, original[1].instanceId).ok, false);
  assert.equal(select(id, current, 'rival').ok, false);
  assert.deepEqual(state, committed);
  owner.drawPile.reverse();
  assert.equal(select(id, current).ok, false);
  owner.drawPile.reverse();
  state.turnIndex++;
  assert.equal(observe(), null);
  assert.equal(select(id, current).ok, false);
  state.turnIndex--;
  const unrelated = fixture(foretell, 'player', 8);
  assert.ok(unrelated.cast().ok);
  assert.equal(unrelated.select(id, current).ok, false);
  assert.ok(select(id, current).ok);
  assert.equal(select(id, current).ok, false);
});

test('Fate Cut leaves the immutable recipe intact for the opposing normal turn-start refresh', () => {
  const { state, other, caster, owner, cast, observe, select } = fixture(fateCut, 'player', 1);
  const recipe = startingDecks(state, decksById).rival_fixed.recipe;
  const [matchingId] = Object.keys(recipe);
  const destroyed = createMatchCard(matchingId);
  owner.drawPile = [destroyed];
  assert.ok(cast().ok);
  assert.ok(select(observe().id, destroyed.instanceId).ok);
  assert.deepEqual(owner.drawPile, []);
  assert.deepEqual(owner.spent, [destroyed]);
  assert.deepEqual(recipe, decksById.rival_fixed.recipe);

  let samples = 0;
  state.phase = PHASES.LANDING;
  assert.ok(finishBoardActions(state, caster.id).ok);
  assert.ok(passSpell(state, caster.id).ok);
  assert.ok(endTurn(state, caster.id, { decksById, shuffleRng: () => { samples++; return 0; } }).ok);
  assert.equal(state.activeParticipant, other);
  assert.equal(samples, 49);
  assert.equal(owner.drawPile.length, 49);
  assert.equal(owner.hand.length, 1);
  const newCopies = [...owner.drawPile, ...owner.hand];
  assert(!newCopies.includes(destroyed));
  assert.equal(newCopies.filter(copy => copy.cardId === matchingId).length, recipe[matchingId]);
});

test('Foretell and Fate Cut quote and charge their respective Tithe prices', () => {
  for (const [cardId, expectedCost] of [[foretell, 40], [fateCut, 30]]) {
    const { state, caster, other, preview, cast, observe, select } = fixture(cardId, 'player', 1);
    const titheStone = cards.card_26;
    Object.assign(state.territories[3], { owner: other, creature: { instance: createMatchCard(titheStone.id),
      attack: titheStone.attack, health: titheStone.health, maxHealth: titheStone.maxHealth } });
    const quote = preview();
    assert.equal(quote.cost, expectedCost);
    assert.ok(cast(quote).ok);
    const decision = observe();
    assert.equal(select(decision.id, decision.cards[0].instanceId).cost, expectedCost);
    assert.equal(caster.crystals, 200 - expectedCost);
  }
});

test('Foretell uses owner-choice overflow when the paid hand still exceeds capacity upon transfer', () => {
  const { state, caster, owner, original, cast, observe, select } = fixture(foretell, 'player', 1);
  const discardedInstead = createMatchCard('card_254');
  caster.hand.push(discardedInstead);
  assert.ok(cast().ok);
  const { id } = observe();
  const drawn = original[0];
  assert.ok(select(id, drawn.instanceId).ok);
  assert.equal(caster.hand.length, 7);
  assert.equal(caster.hand.at(-1), drawn);
  assert.deepEqual(owner.drawPile, []);
  assert.equal(state.phase, PHASES.DRAW);
  assert.equal(state.pendingDiscard.drawId, drawn.instanceId);
  assert.ok(discardCard(state, 'player', discardedInstead.instanceId, drawn.instanceId).ok);
  assert.equal(caster.hand.length, 6);
  assert.equal(caster.hand.at(-1), drawn);
  assert.equal(caster.spent.at(-1), discardedInstead);
  assert.equal(state.phase, PHASES.MOVE);
});

for (const actor of Object.keys(opponents)) {
  test(`${actor} Fate Cut Spell Guard cancels after payment and never reads the protected pile`, () => {
    const { state, other, caster, owner, original, preview, cast, observe } = fixture(fateCut, actor, 8);
    assert.ok(applyStatus(state, makeStatus('spell-guard', 'card_329', other, other, state)));
    const pile = new Proxy(owner.drawPile, { get: () => assert.fail('A protected pile must never be observed.') });
    owner.drawPile = pile;
    const quote = preview();
    assert.ok(quote.negated);
    const result = cast(quote);
    assert.ok(result.ok && result.effectResult.negated);
    assert.equal(caster.crystals, 180);
    assert.deepEqual(owner.statuses, []);
    assert.equal(observe(), null);
    assert.equal(observe(other), null);
    assert.equal(state.phase, PHASES.SPELL);
    assert.equal(owner.drawPile, pile);
    assert.equal(state.log.some(entry => entry.action === 'private-pile-resolved'), false);
    assert.equal(state.log.some(entry => copyIds(original).some(id => entry.text.includes(id))), false);
  });
}

for (const cardId of [foretell, fateCut]) {
  test(`${cards[cardId].name} public forecast sees only the pile count, even while a private choice exists`, () => {
    const { state, owner, original, source, targetId, cast, observe } = fixture(cardId, 'rival', 8);
    const pile = owner.drawPile;
    owner.drawPile = new Proxy(pile, { get: (array, key) => {
      assert.equal(key, 'length', 'Public projection may see only the pile count.');
      return Reflect.get(array, key);
    } });
    const publicState = rivalPublicState(state);
    const projected = forkPublic(publicState);
    const resolution = commitSpell(projected, 'rival', source.instanceId, targetId, cards, undefined, { project: true, rng: noRandom });
    assert.ok(resolution.ok);
    assert.equal(resolution.effectResult.inspected, 6);
    assert.equal(projected.participants[owner.id].drawCount, 7);
    assert.equal(getPrivatePileDecision(projected, 'rival'), null);
    assert.equal(resolution.awaitingPrivatePileChoice, undefined);
    const firstPlan = pickRival(publicState, 'spell', cards);
    owner.drawPile = pile.slice().reverse();
    assert.deepEqual(pickRival(rivalPublicState(state), 'spell', cards), firstPlan);
    assert.ok(cast().awaitingPrivatePileChoice);
    const choice = observe();
    const projectedDuringChoice = rivalPublicState(state);
    assert.equal(getPrivatePileDecision(projectedDuringChoice), null);
    assert.equal(getPrivatePileDecision(projectedDuringChoice, 'rival'), null);
    assert.equal(getPrivatePileDecision(projectedDuringChoice, 'player'), null);
    const projectionJson = JSON.stringify(projectedDuringChoice);
    assert(!projectionJson.includes(choice.id));
    for (const { instanceId } of original) assert(!projectionJson.includes(instanceId));
  });
}

test('Foretell session reveals after cast presentation and preserves the mandatory decision across cancellation and pause', () => {
  let state;
  let impact;
  let finishCast;
  let completed = 0;
  const game = createSession({ cardsById: cards, rng: () => 0, render: next => { state = next; },
    summonView: { reset() {}, playSpell(_event, finish, onImpact) { finishCast = finish; impact = onImpact; } } });
  game.start();
  const spell = createMatchCard(foretell);
  const caster = state.participants.player;
  caster.hand = [spell];
  caster.drawPile = sampleCards.map(createMatchCard);
  const preview = game.previewSpell(spell.instanceId, 'self');
  assert.ok(preview.ok);
  game.cancelSpell();
  assert.equal(game.confirmSpell(preview), false);
  assert.equal(caster.crystals, 200);
  const committed = game.previewSpell(spell.instanceId, 'self');
  assert.ok(game.confirmSpell(committed, () => { completed++; }));
  assert.equal(game.confirmSpell(committed), false);
  assert.equal(caster.crystals, 160);
  assert.equal(game.getPrivatePileDecision('player'), null);
  impact();
  assert.equal(game.getPrivatePileDecision('player'), null);
  finishCast();
  const decision = game.getPrivatePileDecision('player');
  const selected = decision.cards.at(-1);
  game.cancelSpell();
  assert.equal(game.getPrivatePileDecision('player'), decision);
  assert.ok(game.pauseForMenu());
  assert.equal(game.submitPrivatePileChoice('player', decision.id, selected.instanceId), false);
  assert.ok(game.resumeFromMenu());
  assert.equal(game.getPrivatePileDecision('rival'), null);
  assert.equal(game.submitPrivatePileChoice('rival', decision.id, selected.instanceId), false);
  assert.ok(game.submitPrivatePileChoice('player', decision.id, selected.instanceId));
  assert.equal(game.submitPrivatePileChoice('player', decision.id, selected.instanceId), false);
  assert.equal(completed, 1);
  assert.equal(caster.hand[0].instanceId, selected.instanceId);
  assert.equal(state.phase, PHASES.MOVE);
});

test('Rival independently commits Fate Cut and selects without displaying choices or sampling match RNG', () => {
  const queued = [];
  let state;
  let samples = 0;
  const game = createSession({ cardsById: cards, render: next => { state = next; }, schedule: run => queued.push(run),
    rng: () => { samples++; return .99; } });
  game.start();
  assert.equal(state.activeParticipant, 'rival');
  const { player, rival } = state.participants;
  const top = createMatchCard('card_19');
  const highValue = createMatchCard('card_78');
  const rest = ['card_254', 'card_479'].map(createMatchCard);
  player.drawPile = [...rest, highValue, top];
  rival.crystals = 300;
  rival.hand = [createMatchCard(fateCut)];
  assert.equal(checkSpell(state, 'rival', rival.hand[0].instanceId, cards).ok, true);
  queued.shift()();
  const choice = getPrivatePileDecision(state, 'rival');
  assert.ok(choice);
  assert.equal(game.getPrivatePileDecision('rival'), null);
  assert.equal(game.getPrivatePileDecision('player'), null);
  assert.equal(game.submitPrivatePileChoice('player', choice.id, highValue.instanceId), false);
  queued.shift()();
  assert.equal(state.phase, PHASES.SPELL);
  assert.equal(player.spent.length, 1);
  assert.equal(player.spent[0], highValue);
  assert.deepEqual(player.drawPile, [...rest, top]);
  assert.equal(samples, 1);
  assert.equal(rival.crystals, 280);
});
