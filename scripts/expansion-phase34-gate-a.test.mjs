import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CARD_USE, quoteCardCost } from '../card-costs.js';
import { destroyBoardCreature } from '../destruction.js';
import { landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkActivatedAbility, checkInvasion, checkSpell, checkSummon, commitSpell, HAND_LIMIT, PHASES, previewSpell } from '../rules.js';
import { applyStatus, expirePhaseStatuses, makeStatus } from '../shared-status.js';
import { deriveShareMarket, SHARE_ELEMENTS } from '../shares.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const { cardsById: cards, deckCardsById, rewardCardIds } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  rivalOnly: validateRivalOnlyCards(read('assets/power-crystals-rival-only.json')),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
});
const ids = { substitute: 'card_438', sevenWishes: 'card_482', rat: 'card_18', goblin: 'card_19', tithe: 'card_26',
  solitude: 'card_38', ward: 'card_9', leviathan: 'card_137', item: 'card_271', emberCat: 'card_68',
  swampWitch: 'card_127', raider: 'card_62', gemGolem: 'card_17', healerFungus: 'card_169', worldStorm: 'card_465' };
const wishIds = ['market-collapse', 'worldquake', 'clean-slate', 'standing-dividend', 'full-recovery', 'open-roads', 'free-casting'];
const noRng = () => assert.fail('These effects and forecasts must not sample match randomness.');

function fixture(actor, cardId) {
  const state = createInitialState();
  const other = actor === 'player' ? 'rival' : 'player';
  state.phase = PHASES.SPELL;
  state.activeParticipant = actor;
  state.turnOrder = [actor, other];
  const caster = state.participants[actor];
  const opponent = state.participants[other];
  caster.crystals = 500;
  const source = createMatchCard(cardId);
  caster.hand = [source];
  const choices = () => checkSpell(state, actor, source.instanceId, cards);
  const preview = (targetId, selection) => previewSpell(state, actor, source.instanceId, targetId, cards, undefined, selection);
  const cast = (targetId, expected, choiceSelection) => commitSpell(state, actor, source.instanceId, targetId, cards, expected,
    { rng: noRng, choiceSelection });
  return { state, actor, other, caster, opponent, source, choices, preview, cast };
}

function place(state, spaceId, owner, cardId, stats = {}, land = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: createMatchCard(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, creature, ...land });
  return creature;
}

function setStatus(state, id, target, appliedBy) {
  const status = makeStatus(id, ids.sevenWishes, target, appliedBy, state);
  assert.equal(applyStatus(state, status), true);
  return status;
}

function choose({ preview }, targetId, optionId) {
  const pending = preview(targetId);
  assert.equal(pending.ok, true, pending.reason);
  assert.equal(pending.awaitingChoice, true);
  const selected = preview(targetId, { decisionId: pending.decision.id, optionId });
  assert.equal(selected.ok, true, selected.reason);
  assert.equal(selected.awaitingChoice, undefined);
  return selected;
}

function castWish(game, wishId) {
  const selected = choose(game, game.actor, wishId);
  const result = game.cast(game.actor, selected);
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.effectResult.wishId, wishId);
  assert.equal(game.state.log.findLast(record => record.sourceCardId === ids.sevenWishes).wishId, wishId);
  assert.equal(game.caster.spent.filter(copy => copy === game.source).length, 1);
  return result;
}

test('Substitute is a Rare 120 C spell and Seven Wishes is a 100 C Special', () => {
  assert.equal(cards[ids.substitute].rarity, 'Rare');
  assert.equal(cards[ids.sevenWishes].rarity, 'Special');
  assert.equal(cards[ids.substitute].costCrystals, 120);
  assert.equal(cards[ids.sevenWishes].costCrystals, 100);
  assert.equal(deckCardsById[ids.substitute], cards[ids.substitute]);
  assert.equal(deckCardsById[ids.sevenWishes], undefined);
  assert.ok(rewardCardIds.includes(ids.substitute));
  assert.ok(!rewardCardIds.includes(ids.sevenWishes));
});

for (const actor of ['player', 'rival']) {
  test(`${actor} Substitute keeps the enemy site and chooses directly from its full public hand`, () => {
    const game = fixture(actor, ids.substitute);
    const { state, caster, other, opponent, source } = game;
    const target = place(state, 1, other, ids.rat, { attack: 81, health: 4, maxHealth: 99 }, { element: 'Fire', level: 4 });
    place(state, 8, actor, ids.tithe);
    const oldStatus = setStatus(state, 'death-bounty', 1, actor);
    const [first, incoming] = [createMatchCard(ids.leviathan), createMatchCard(ids.leviathan)];
    const others = Array.from({ length: HAND_LIMIT - 2 }, () => createMatchCard(ids.item));
    opponent.hand = [first, ...others, incoming];
    opponent.crystals = 0;
    state.commandSpaces = [8];
    const before = structuredClone(state);
    const choices = game.choices();
    assert.equal(choices.cost, 240);
    assert.deepEqual(choices.targets.map(({ id }) => id), [1]);
    assert.deepEqual(choices.targets[0].options.map(({ id }) => id), [first.instanceId, incoming.instanceId]);
    assert.equal(game.cast(1).ok, false);
    const expected = choose(game, 1, incoming.instanceId);
    assert.deepEqual(state, before);
    const result = game.cast(1, expected);
    assert.equal(result.ok, true, result.reason);
    const { outgoing, returned, returnZone } = result.effectResult.creatureExchange;
    assert.equal(outgoing, target.instance);
    assert.notEqual(returned.instanceId, outgoing.instanceId);
    assert.equal(returned.cardId, outgoing.cardId);
    assert.equal(returnZone, 'hand');
    assert.deepEqual(opponent.hand, [first, ...others, returned]);
    assert.deepEqual(opponent.spent, []);
    assert.deepEqual(caster.spent, [source]);
    assert.equal(caster.crystals, 260);
    assert.equal(opponent.crystals, 0);
    assert.deepEqual(state.territories[1].creature, { instance: incoming, attack: 60, health: 70, maxHealth: 70 });
    assert.equal(state.territories[1].owner, other);
    assert.equal(state.territories[1].element, 'Fire');
    assert.equal(state.territories[1].level, 4);
    assert.equal(state.territories[1].status, undefined, oldStatus.id);
    assert.deepEqual(state.destructionHistory, []);
    assert.equal(state.boardActionUsed, false);
    assert.deepEqual(state.commandSpaces, [8]);
    assert.equal(state.phase, PHASES.MOVE);
    assert.equal(state.combatEncounter, null);
    assert.equal(game.cast(1, expected).ok, false);
  });

  for (const cardId of [ids.swampWitch, ids.raider]) {
    test(`${actor} Substitute uses printed stats without triggering ${cardId === ids.raider ? 'Quick action' : 'entry Status'}`, () => {
      const game = fixture(actor, ids.substitute);
      const { state, caster, opponent } = game;
      place(state, 3, actor, ids.goblin);
      setStatus(state, 'poison', 3, actor);
      const incoming = createMatchCard(cardId);
      caster.hand.push(incoming);
      opponent.hand.push(createMatchCard(ids.rat));
      const selected = choose(game, 3, incoming.instanceId);
      assert.equal(game.cast(3, selected).ok, true);
      assert.equal(state.territories[3].creature.instance, incoming);
      assert.equal(state.territories[3].status, undefined);
      assert.equal(state.quickAction, null);
      assert.equal(caster.crystals, 380);
    });
  }

  test(`${actor} Substitute rejects invalid terrain, protected creatures and choices from the wrong hand`, () => {
    const game = fixture(actor, ids.substitute);
    const { state, other, caster, opponent } = game;
    place(state, 1, other, ids.goblin, {}, { element: 'Water' });
    place(state, 2, other, ids.emberCat);
    place(state, 3, other, ids.goblin);
    setStatus(state, 'land-ward', 3, other);
    caster.hand.push(createMatchCard(ids.rat));
    opponent.hand.push(createMatchCard(ids.emberCat), createMatchCard(ids.item));
    const before = structuredClone(state);
    const quote = game.choices();
    assert.equal(quote.ok, false);
    assert.deepEqual(quote.blockedTargets.map(({ id }) => id), [1, 2, 3]);
    assert.match(quote.blockedTargets[0].reason, /cannot occupy Water/);
    assert.match(quote.blockedTargets[1].reason, /cannot be selected/);
    assert.match(quote.blockedTargets[2].reason, /Land Ward/);
    assert.equal(game.cast(1).ok, false);
    assert.deepEqual(state, before);
  });

  test(`${actor} Substitute rejects wrong controller, duplicate IDs and stale exact choices before payment`, () => {
    const game = fixture(actor, ids.substitute);
    const { state, other, opponent, caster } = game;
    const outgoing = place(state, 2, other, ids.goblin);
    const incoming = createMatchCard(ids.rat);
    const unauthorized = createMatchCard(ids.rat);
    opponent.hand.push(incoming);
    caster.hand.push(unauthorized);
    const { decision } = game.preview(2);
    const choice = { decisionId: decision.id, optionId: incoming.instanceId };
    assert.equal(game.cast(2, undefined, { ...choice, controller: other }).ok, false);
    assert.equal(game.cast(2, undefined, { ...choice, optionId: unauthorized.instanceId }).ok, false);
    opponent.hand.push({ ...incoming });
    assert.equal(game.cast(2, undefined, choice).ok, false);
    opponent.hand.pop();
    const expected = choose(game, 2, incoming.instanceId);
    opponent.hand[0] = { ...incoming };
    assert.equal(game.cast(2, expected).ok, false);
    opponent.hand[0] = incoming;
    state.territories[2].creature = { ...outgoing, instance: createMatchCard(ids.goblin) };
    assert.equal(game.cast(2, expected).ok, false);
    assert.equal(caster.crystals, 500);
    assert.deepEqual(caster.spent, []);
    assert.deepEqual(opponent.hand, [incoming]);
  });

  test(`${actor} Substitute under Solitude excludes exactly the outgoing permanent instance`, () => {
    const game = fixture(actor, ids.substitute);
    const { state, other, opponent } = game;
    place(state, 2, other, ids.rat);
    Object.assign(state.territories[3], { owner: actor,
      creature: { instance: createMatchCard(ids.solitude), attack: 0, health: 20, maxHealth: 20 } });
    const incoming = createMatchCard(ids.rat);
    opponent.hand = [incoming];
    assert.equal(game.choices().ok, true);
    place(state, 4, actor, ids.rat);
    const blocked = game.choices();
    assert.equal(blocked.ok, false);
    assert.match(blocked.reason, /Solitude Stone/);
    destroyBoardCreature(state, 3, { kind: 'spell', actor, cardId: ids.worldStorm });
    assert.equal(game.choices().ok, true);
  });

  test(`${actor} Seven Wishes offers all seven typed choices and commits only one normal payment`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, other, caster } = game;
    place(state, 1, other, ids.tithe);
    const status = setStatus(state, 'spell-guard', actor, actor);
    const { decision } = game.preview(actor);
    assert.equal(decision.kind, 'seven-wishes');
    assert.equal(decision.controller, actor);
    assert.deepEqual(decision.options.map(({ id }) => id), wishIds);
    const before = structuredClone(state);
    assert.equal(game.cast(actor).ok, false);
    assert.equal(game.cast(other).ok, false);
    assert.equal(game.cast(actor, undefined, { decisionId: decision.id, optionId: wishIds }).ok, false);
    assert.equal(game.cast(actor, undefined, { decisionId: decision.id, optionId: wishIds[0], controller: other }).ok, false);
    assert.deepEqual(state, before);
    const result = castWish(game, 'full-recovery');
    assert.equal(result.cost, 200);
    assert.equal(caster.crystals, 300);
    assert.equal((caster.statuses[0] ?? null), status);
    assert.equal(game.cast(actor).ok, false);
  });

  test(`${actor} Market Collapse halves all four prices with rounding and the market floor`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, caster } = game;
    const status = setStatus(state, 'war-chant', actor, actor);
    state.marketAdjustments = { Fire: -1000, Water: 1, Earth: 6, Air: 8 };
    const before = deriveShareMarket(state);
    castWish(game, 'market-collapse');
    const after = deriveShareMarket(state);
    assert.equal(before.Fire.price, 1);
    for (const element of SHARE_ELEMENTS) assert.equal(after[element].price, Math.max(1, Math.floor(before[element].price / 2)));
    assert.equal(caster.crystals, 400);
    assert.equal((caster.statuses[0] ?? null), status);
  });

  test(`${actor} Worldquake snapshots every creature and commits qualifying deaths in board order`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, other, caster, opponent } = game;
    const status = setStatus(state, 'spell-guard', actor, actor);
    const otherStatus = setStatus(state, 'spell-guard', other, other);
    place(state, 5, other, ids.rat, { health: 16 }, { level: 3 });
    place(state, 1, actor, ids.rat, { health: 20 });
    place(state, 2, other, ids.gemGolem, { health: 7 });
    place(state, 3, other, ids.emberCat);
    place(state, 4, actor, ids.goblin, { health: 10 });
    setStatus(state, 'life-ward', 4, actor);
    setStatus(state, 'death-bounty', 5, other);
    const beforeCrystals = opponent.crystals;
    castWish(game, 'worldquake');
    assert.deepEqual(state.destructionHistory.map(({ spaceId, source }) => [spaceId, source]), [1, 5]
      .map(spaceId => [spaceId, { kind: 'spell', actor, cardId: ids.sevenWishes }]));
    assert.equal(state.territories[5].level, 1);
    assert.equal(state.territories[2].creature.health, 7);
    assert.equal(state.territories[3].creature.health, 10);
    assert.equal(state.territories[4].creature.health, 10);
    assert.equal((caster.statuses[0] ?? null), status);
    assert.equal(opponent.statuses[0], otherStatus);
    assert.equal(opponent.crystals, beforeCrystals + 5 * cards[ids.rat].maxHealth);
  });

  test(`${actor} Worldquake uses the ordinary Ward Stone spell damage adjustment`, () => {
    const game = fixture(actor, ids.sevenWishes);
    place(game.state, 1, actor, ids.ward);
    place(game.state, 2, game.other, ids.rat, { health: 15 });
    castWish(game, 'worldquake');
    assert.equal(game.state.territories[2].creature.health, 5);
  });

  test(`${actor} Clean Slate clears every owned territory status and preserves participant and area statuses`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, caster, other } = game;
    place(state, 1, actor, ids.emberCat);
    place(state, 2, actor, ids.rat);
    place(state, 3, other, ids.rat);
    const status = setStatus(state, 'spell-guard', actor, actor);
    const stipend = setStatus(state, 'hand-stipend', actor, actor);
    setStatus(state, 'land-ward', 1, actor);
    setStatus(state, 'poison', 2, actor);
    const opponentStatus = setStatus(state, 'poison', 3, other);
    const areaStatus = setStatus(state, 'land-lock', 'land-lock', actor);
    castWish(game, 'clean-slate');
    assert.deepEqual(caster.statuses, [status, stipend]);
    assert.equal(state.areaStatuses['land-lock'], areaStatus);
    assert.equal(state.territories[1].status, undefined);
    assert.equal(state.territories[2].status, undefined);
    assert.equal(state.territories[3].status, opponentStatus);
  });

  for (const [opponentPower, amount] of [[399, 200], [400, 200], [401, 400]]) {
    test(`${actor} Standing Dividend grants ${amount} C against ${opponentPower} Total Power after payment`, () => {
      const game = fixture(actor, ids.sevenWishes);
      game.opponent.crystals = opponentPower;
      const status = setStatus(game.state, 'guard-chant', actor, actor);
      const result = castWish(game, 'standing-dividend');
      assert.match(result.summary, new RegExp(`Gain ${amount} C`));
      assert.equal(game.caster.crystals, 400 + amount);
      assert.equal(game.opponent.crystals, opponentPower);
      assert.equal((game.caster.statuses[0] ?? null), status);
    });
  }

  test(`${actor} Full Recovery restores only eligible friendly creatures to permanent Max Health`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, other, caster } = game;
    place(state, 1, actor, ids.rat, { health: 4, maxHealth: 72, attack: 37 }, { level: 5 });
    place(state, 2, actor, ids.gemGolem, { health: 7 });
    place(state, 3, actor, ids.rat, { health: 4 });
    place(state, 4, other, ids.rat, { health: 3 });
    const ward = setStatus(state, 'life-ward', 3, actor);
    const status = setStatus(state, 'spell-guard', actor, actor);
    castWish(game, 'full-recovery');
    assert.equal(state.territories[1].creature.health, 72);
    assert.equal(state.territories[1].creature.attack, 37);
    assert.equal(state.territories[2].creature.health, 7);
    assert.equal(state.territories[3].creature.health, 4);
    assert.equal(state.territories[4].creature.health, 3);
    assert.equal(state.territories[3].status, ward);
    assert.equal(state.territories[1].level, 5);
    assert.equal((caster.statuses[0] ?? null), status);
  });

  test(`${actor} Open Roads spares three rounds of tolls and permits invasion after Truce expires`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, other, caster } = game;
    place(state, 1, other, ids.rat);
    const invader = createMatchCard(ids.goblin);
    caster.hand.push(invader);
    const truce = setStatus(state, 'truce', actor, other);
    castWish(game, 'open-roads');
    const [retainedTruce, openRoads] = caster.statuses;
    assert.equal(retainedTruce, truce);
    assert.equal(openRoads.id, 'open-roads');
    assert.equal(openRoads.sourceCardId, ids.sevenWishes);
    assert.deepEqual(openRoads.expiry, { kind: 'phase', round: 4, phase: PHASES.SPELL, participant: actor });
    state.phase = PHASES.LANDING_DECISION;
    state.lastLanding = { id: 1, visitor: actor, spaceId: 1 };
    caster.position = 1;
    assert.equal(landingToll(state, actor, 1), 0);
    assert.equal(checkInvasion(state, actor, invader.instanceId, cards).ok, false);
    state.round = 3;
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.deepEqual(caster.statuses, [openRoads]);
    assert.equal(checkInvasion(state, actor, invader.instanceId, cards).ok, true);
    state.round = 4;
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.deepEqual(caster.statuses, []);
    assert.ok(landingToll(state, actor, 1) > 0);
  });

  test(`${actor} Free Casting waives card crystal prices after Tithe and leaves other requirements in force`, () => {
    const game = fixture(actor, ids.sevenWishes);
    const { state, caster, other } = game;
    const leviathan = createMatchCard(ids.leviathan);
    const worldStorm = createMatchCard(ids.worldStorm);
    caster.hand.push(leviathan, worldStorm);
    place(state, 1, other, ids.tithe);
    place(state, 2, actor, ids.healerFungus);
    const doubleCost = setStatus(state, 'double-cost', actor, other);
    castWish(game, 'free-casting');
    assert.equal(caster.crystals, 300);
    const [retainedDoubleCost, freeCasting] = caster.statuses;
    assert.equal(retainedDoubleCost, doubleCost);
    assert.equal(freeCasting.id, 'free-casting');
    assert.equal(freeCasting.expiry.round, 4);
    for (const [cardId, use] of [[ids.leviathan, CARD_USE.DEPLOYMENT], [ids.item, CARD_USE.EQUIPMENT], [ids.worldStorm, CARD_USE.SPELL]]) {
      const quote = quoteCardCost(state, actor, cards[cardId], cards, use, 20);
      assert.equal(quote.cost, 0);
      assert.equal(quote.freeCasting, freeCasting);
    }
    state.phase = PHASES.SPELL;
    const spellQuote = checkSpell(state, actor, worldStorm.instanceId, cards);
    assert.equal(spellQuote.ok, true);
    assert.equal(spellQuote.awaitingDiscards, true);
    state.phase = PHASES.LANDING;
    caster.position = 4;
    state.territories[4].element = 'Fire';
    state.commandSpaces = [2];
    assert.match(checkSummon(state, actor, leviathan.instanceId, cards).reason, /Water/);
    const ability = checkActivatedAbility(state, actor, 2, cards);
    assert.equal(ability.ok, true, ability.reason);
    assert.equal(ability.cost, 40);
  });
}

test('Rival forecasts every wish and both creatures in a public opposing hand without mutating live state', () => {
  const game = fixture('rival', ids.sevenWishes);
  const { state, caster, opponent } = game;
  caster.crystals = 300;
  opponent.crystals = 600;
  place(state, 1, 'player', ids.rat);
  const before = structuredClone(state);
  const projected = rivalPublicState(state);
  for (const id of wishIds) {
    const option = pickRival(projected, 'spell', cards, action => action.choiceSelection?.optionId === id);
    assert.equal(option.choiceSelection.optionId, id);
    assert.ok(Number.isFinite(option.score));
  }
  const wish = pickRival(projected, 'spell', cards);
  assert.equal(wish.choiceSelection.optionId, 'standing-dividend');
  assert.deepEqual(state, before);

  const substitute = fixture('rival', ids.substitute);
  place(substitute.state, 1, 'player', ids.leviathan, { health: 55 }, { element: 'Water', level: 5 });
  const rat = createMatchCard(ids.rat);
  const goblin = createMatchCard(ids.goblin);
  substitute.opponent.hand.push(rat, goblin);
  const substituteBefore = structuredClone(substitute.state);
  const publicBoard = rivalPublicState(substitute.state);
  const chosen = pickRival(publicBoard, 'spell', cards, action => action.type === 'spell');
  assert.equal(chosen.choiceSelection.optionId, rat.instanceId);
  assert.deepEqual(substitute.state, substituteBefore);
  const result = substitute.cast(chosen.targetId, undefined, chosen.choiceSelection);
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.effectResult.creatureExchange.incoming, rat);
});
