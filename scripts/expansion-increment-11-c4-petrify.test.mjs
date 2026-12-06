import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, checkSpell, commitSpell, previewSpell } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { checkStatusTarget, territoryProtectionReason } from '../status-protections.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), { ordinary, generated });
const fresh = cardId => expandRecipe({ [cardId]: 1 })[0];
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const resultId = 'card_52';
const spellId = 'card_444';

function occupy(state, id, owner, cardId, stats = {}, level = 1) {
  const tile = state.territories[id];
  Object.assign(tile, { owner, level, creature: { instance: fresh(cardId), ...statsOf(cards[cardId]), ...stats } });
  return tile;
}

function status(state, id, sourceCardId, host, actor) {
  const effect = makeStatus(id, sourceCardId, host, actor, state);
  assert(applyStatus(state, effect));
  return effect;
}

function fixture(actor, crystals = 200) {
  const state = createInitialState();
  const other = actor === 'player' ? 'rival' : 'player';
  const [cast, chosen, spared, opposingCard] = [spellId, 'card_19', 'card_286', 'card_286'].map(fresh);
  const player = state.participants[actor];
  const opponent = state.participants[other];
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.SPELL });
  Object.assign(player, { crystals, hand: [cast, chosen, spared] });
  opponent.hand = [opposingCard];
  const check = ids => checkSpell(state, actor, cast.instanceId, cards, ids);
  const preview = (targetId = 'area', ids = [chosen.instanceId]) => previewSpell(state, actor, cast.instanceId, targetId, cards, ids);
  const commit = (expected, ids = [chosen.instanceId]) => commitSpell(state, actor, cast.instanceId, 'area', cards, expected, {
    discardInstanceIds: ids, rng: () => assert.fail('Petrify has no random effect.'),
  });
  return { state, other, cast, chosen, spared, opposingCard, player, opponent, check, preview, commit };
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Petrify snapshots living eligible occupants in board order and clears only their territory statuses`, () => {
    const { state, other, cast, chosen, spared, player, opponent, check, preview, commit } = fixture(actor);
    const sameDefinition = occupy(state, 23, other, resultId, { attack: 60, health: 12, maxHealth: 30 }, 5);
    const lowCurrent = occupy(state, 14, actor, 'card_19', { health: 1, maxHealth: 31 }, 2);
    const damageProtected = occupy(state, 11, other, 'card_229_1', { health: 29, maxHealth: 30 }, 2);
    const bounty = occupy(state, 9, actor, 'card_136', { health: 1 }, 4);
    const lifeWard = occupy(state, 5, other, 'card_173');
    const healthProtected = occupy(state, 4, other, 'card_17', {}, 3);
    const untargetable = occupy(state, 3, actor, 'card_150');
    const exact = occupy(state, 2, other, 'card_19', { attack: 77, health: 8 }, 4);
    const guard = status(state, 'spell-guard', 'card_329', actor, actor);
    const otherGuard = status(state, 'spell-guard', 'card_329', other, other);
    status(state, 'death-bounty', 'card_455', 9, other);
    status(state, 'life-ward', 'card_421', 5, other);
    status(state, 'sanctum', 'card_386', 4, other);
    status(state, 'land-ward', 'card_405', 3, actor);
    status(state, 'poison', 'card_393', 2, actor);
    assert.equal(checkStatusTarget({ state, target: 3, kind: 'creature' }).ok, false);
    assert.match(territoryProtectionReason(state, 4, 'health'), /prevents direct Health/);
    assert.match(territoryProtectionReason(state, 11, 'damage'), /prevents spell and activated-ability damage/);
    const eligible = [exact, untargetable, healthProtected, lifeWard, bounty, damageProtected, sameDefinition];
    const eligibleIds = [2, 3, 4, 5, 9, 11, 23];
    const before = eligible.map(({ owner, creature, status, element, level }) => ({ owner, instance: creature.instance,
      stats: statsOf(creature), status, element, level }));
    const unaffected = structuredClone(lowCurrent);
    const original = structuredClone(state);

    const unconfirmed = check();
    assert.equal(unconfirmed.cost, 150);
    assert.equal(unconfirmed.awaitingDiscards, true);
    assert.deepEqual(unconfirmed.discardOptions, [chosen, spared]);
    assert.equal(preview(2).ok, false);
    const quote = preview();
    assert(quote.ok, quote.reason);
    assert.equal(quote.negated, undefined);
    assert.deepEqual(quote.target.changes.map(change => change.id), eligibleIds);
    assert.deepEqual(quote.target.destinations, eligibleIds.map(id => ({ kind: 'territory', id })));
    assert.match(quote.summary, /Briar Goblin becomes Stone Figure on Space 2 .*clears Poison/);
    assert.deepEqual(state, original);

    const resolved = commit(quote);
    assert(resolved.ok && resolved.effectResult.ok, resolved.effectResult.reason);
    const { transformations } = resolved.effectResult;
    assert.deepEqual(transformations.map(event => event.spaceId), eligibleIds);
    for (const [index, tile] of eligible.entries()) {
      const prior = before[index];
      assert.equal(tile.creature.instance.instanceId, prior.instance.instanceId);
      assert.equal(tile.creature.instance.cardId, resultId);
      assert.deepEqual(statsOf(tile.creature), statsOf(cards[resultId]));
      assert.deepEqual([tile.owner, tile.element, tile.level, tile.status], [prior.owner, prior.element, prior.level, undefined]);
      assert.deepEqual(transformations[index], {
        type: 'permanent_transformation', controller: prior.owner, spaceId: eligibleIds[index], instanceId: prior.instance.instanceId,
        fromCardId: prior.instance.cardId, toCardId: resultId, previousStats: prior.stats, stats: statsOf(cards[resultId]),
        clearedStatusId: prior.status?.id ?? null, source: { kind: 'spell', actor, cardId: spellId, instanceId: cast.instanceId },
      });
    }
    assert.deepEqual(lowCurrent, unaffected);
    assert.equal((player.statuses[0] ?? null), guard);
    assert.equal(opponent.statuses[0], otherGuard);
    assert.equal(player.crystals, 50);
    assert.equal(opponent.crystals, 200);
    assert.deepEqual(player.hand, [spared]);
    assert.deepEqual(player.spent, [cast, chosen]);
    assert.deepEqual(state.creatureDeaths, []);
    assert.deepEqual(state.destructionHistory, []);
    assert.equal(state.destructionCount, 0);
    assert.equal(state.quickAction, null);
    assert.equal(state.phase, PHASES.MOVE);
    const spellLog = state.log.filter(entry => entry.kind === 'spell');
    assert.equal(spellLog.length, 1);
    assert.deepEqual(spellLog[0].transformations, transformations);
    assert.deepEqual(spellLog[0].discardedInstanceIds, [chosen.instanceId]);
    assert.equal(state.log.some(entry => ['summon', 'status-applied', 'destroy'].includes(entry.kind) &&
      /Stone Figure/.test(entry.text)), false);
    const final = structuredClone(state);
    assert.equal(commit(quote).ok, false);
    assert.deepEqual(state, final);
  });

  test(`${actor} Petrify rejects stale board snapshots and invalid additional discards before payment`, () => {
    const { state, other, cast, chosen, spared, opposingCard, preview, commit } = fixture(actor);
    const occupant = occupy(state, 3, other, 'card_19');
    const stale = preview();
    occupant.creature.maxHealth += 1;
    const before = structuredClone(state);
    assert.match(commit(stale).reason, /Preview it again/);
    for (const ids of [[], [cast.instanceId], [opposingCard.instanceId], [chosen.instanceId, spared.instanceId]]) {
      assert.equal(commit(undefined, ids).ok, false);
    }
    assert.deepEqual(state, before);
    const fresh = preview();
    assert.equal(fresh.summary, 'No board changes.');
    const paid = commit(fresh);
    assert(paid.ok && paid.effectResult.ok);
    assert.deepEqual(paid.effectResult.transformations, []);
    assert.equal(state.participants[actor].crystals, 50);
    assert.deepEqual(state.participants[actor].spent, [cast, chosen]);
    assert.deepEqual(state.territories[3], before.territories[3]);
  });

  test(`${actor} Petrify pays the Tithe Stone reference and still requires its discard under Free Casting`, () => {
    const { state, other, cast, chosen, player, check, preview, commit } = fixture(actor, 299);
    occupy(state, 3, other, 'card_26');
    assert.match(check().reason, /Requires 300 C/);
    player.crystals = 300;
    const quote = preview();
    assert.equal(quote.cost, 300);
    const taxed = commit(quote);
    assert(taxed.ok && taxed.effectResult.ok);
    assert.equal(player.crystals, 0);
    assert.equal(state.territories[3].creature.instance.cardId, resultId);
    const free = fixture(actor, 0);
    occupy(free.state, 3, free.other, 'card_26');
    const waiver = status(free.state, 'free-casting', 'card_482', actor, actor);
    assert.equal(free.check().awaitingDiscards, true);
    assert.equal(free.check().cost, 0);
    assert.equal(free.commit(undefined, []).ok, false);
    assert.equal(free.commit(free.preview()).ok, true);
    assert.equal((free.player.statuses[0] ?? null), waiver);
    assert.deepEqual(free.player.spent, [free.cast, free.chosen]);
    assert.deepEqual(player.spent, [cast, chosen]);
  });
}

test('Rival scores Petrify on both controllers’ territories without mutating the match or sampling randomness', () => {
  const { state, cast, spared } = fixture('rival', 750);
  const waiver = status(state, 'free-casting', 'card_482', 'rival', 'rival');
  for (const [theirs, ours] of [[3, 2], [8, 7], [13, 14], [17, 16], [22, 21]]) {
    occupy(state, theirs, 'player', 'card_136', { attack: 100 }, 5).element = 'Water';
    occupy(state, ours, 'rival', 'card_19', { attack: 0, health: 1 }, 5);
    status(state, 'death-sentence', 'card_447', ours, 'player');
  }
  const random = Math.random;
  Math.random = () => assert.fail('A public forecast cannot sample live randomness.');
  try {
    const view = rivalPublicState(state);
    const before = structuredClone(state);
    const choice = pickRival(view, 'spell', cards);
    assert.equal(choice.instanceId, cast.instanceId);
    assert.equal(choice.targetId, 'area');
    assert.deepEqual(choice.discardInstanceIds, [spared.instanceId]);
    assert.equal(choice.quote.price.freeCasting.id, waiver.id);
    assert.deepEqual(view, rivalPublicState(state));
    assert.deepEqual(state, before);
    for (const tile of Object.values(state.territories).filter(tile => tile.owner)) {
      tile.owner = tile.owner === 'player' ? 'rival' : 'player';
    }
    assert.equal(pickRival(rivalPublicState(state), 'spell', cards).type, 'pass');
  } finally {
    Math.random = random;
  }
});
