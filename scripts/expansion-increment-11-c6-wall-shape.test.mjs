import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { affinitiesOf } from '../affinities.js';
import { describeLandingCombat, prepareCombat, resolveCombat } from '../combat.js';
import { INITIATIVE } from '../combat-abilities.js';
import { WALL_SHAPE_RESULTS } from '../direct-board-effects.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { candidates } from '../rival-candidates.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, checkSpell, checkSummon, commitSpell, executeTerritoryCommand, previewSpell } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const ordinary = readdirSync(new URL('../assets/', import.meta.url))
  .filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary, generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('assets/power-crystals-rival-only.json')),
});
const master = Object.fromEntries(read('docs/catalog/cards.json').cards.map(card => [card.id, card]));
const fresh = cardId => expandRecipe({ [cardId]: 1 })[0];
const statsOf = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const noRoll = () => assert.fail('Wall Shape has no random outcome.');
const spellId = 'card_475';
const spaceId = 3;
const otherActor = actor => actor === 'player' ? 'rival' : 'player';

function occupy(state, id, owner, cardId, element, stats = {}, level = 4) {
  const tile = state.territories[id];
  Object.assign(tile, { owner, level, ...(element && { element }),
    creature: { instance: fresh(cardId), ...statsOf(cards[cardId]), ...stats } });
  return tile;
}

function status(state, id, sourceCardId, host, actor) {
  const effect = makeStatus(id, sourceCardId, host, actor, state);
  assert.ok(applyStatus(state, effect));
  return effect;
}

function fixture(actor, crystals = 200, state = createInitialState()) {
  const other = otherActor(actor);
  const cast = fresh(spellId);
  const wallet = state.participants[actor];
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.SPELL });
  Object.assign(wallet, { crystals, hand: [cast] });
  const preview = (targetId = spaceId, selection, definitions = cards) =>
    previewSpell(state, actor, cast.instanceId, targetId, definitions, undefined, selection);
  const commit = (expected, targetId = spaceId, choiceSelection) =>
    commitSpell(state, actor, cast.instanceId, targetId, cards, expected, { rng: noRoll, choiceSelection });
  return { state, actor, other, cast, wallet, preview, commit };
}

const walls = {
  Neutral: ['card_19', 'card_57', 'Fire', 0, 30, 'death-bounty', 'card_455'],
  Fire: ['card_64', 'card_72', 'Water', 30, 50, 'terrain-bond', 'card_373'],
  Water: ['card_136', 'card_147', 'Fire', 0, 40, 'terrain-break', 'card_328'],
  Earth: ['card_181', 'card_189', 'Air', 0, 60, 'poison', 'card_393'],
  Air: ['card_229_1', 'card_233', 'Earth', 20, 50, 'death-sentence', 'card_447'],
};

test('Wall Shape has the exact published spell and wall definitions', () => {
  assert.deepEqual(WALL_SHAPE_RESULTS, { Neutral: 'card_57', Fire: 'card_72', Water: 'card_147', Earth: 'card_189', Air: 'card_233' });
  assert.deepEqual([cards[spellId].spellType, cards[spellId].rarity, cards[spellId].costCrystals, master[spellId].titheCostCrystals],
    ['Single-target instant', 'Uncommon', 80, 120]);
  for (const [affinity, [, wallId, , attack, health]] of Object.entries(walls)) {
    const definition = cards[wallId];
    const source = master[wallId];
    assert.deepEqual(affinitiesOf(definition), [affinity]);
    assert.deepEqual(statsOf(definition), { attack, health, maxHealth: health });
    assert.deepEqual(definition.forbiddenTerrains, source.forbiddenTerrains);
    assert.deepEqual(definition.forbiddenEquipment, source.forbiddenEquipment);
  }
  const match = fixture('player');
  occupy(match.state, spaceId, 'rival', 'card_19');
  const { card_233: missing, ...incomplete } = cards;
  assert.equal(match.preview(spaceId, undefined, incomplete).ok, false);
});

for (const actor of ['player', 'rival']) {
  for (const [affinity, [fromCardId, toCardId, terrain, , , statusId, statusSource]] of Object.entries(walls)) {
    test(`${actor} Wall Shape maps ${affinity} by board identity and preserves its territory`, () => {
      const { state, other, wallet, preview, commit, cast } = fixture(actor, 80);
      const owner = affinity === 'Fire' || affinity === 'Water' ? actor : other;
      const tile = occupy(state, spaceId, owner, fromCardId, terrain, { attack: 77, health: 3, maxHealth: 85 });
      const creature = tile.creature;
      const previousStats = statsOf(creature);
      const instanceId = creature.instance.instanceId;
      status(state, statusId, statusSource, spaceId, actor);
      const before = structuredClone(state);
      const quote = preview();
      assert.ok(quote.ok, quote.reason);
      assert.equal(quote.cost, 80);
      assert.equal(quote.decision, undefined);
      assert.match(quote.summary, new RegExp(`becomes ${cards[toCardId].name}.*clears`));
      assert.deepEqual(state, before);
      const result = commit(quote);
      assert.ok(result.ok && result.effectResult.ok, result.reason ?? result.effectResult?.reason);
      assert.deepEqual(result.effectResult.transformations, [{
        type: 'permanent_transformation', controller: owner, spaceId, instanceId, fromCardId, toCardId, previousStats,
        stats: statsOf(cards[toCardId]), clearedStatusId: statusId,
        source: { kind: 'spell', actor, cardId: spellId, instanceId: cast.instanceId, affinity },
      }]);
      assert.equal(tile.creature, creature);
      assert.deepEqual(tile.creature, { instance: { instanceId, cardId: toCardId }, ...statsOf(cards[toCardId]) });
      assert.deepEqual([tile.owner, tile.element, tile.level, tile.status], [owner, terrain, 4, undefined]);
      assert.deepEqual([wallet.crystals, wallet.hand, wallet.spent], [0, [], [cast]]);
      assert.deepEqual([state.phase, state.boardActionUsed, state.quickAction, state.destructionCount],
        [PHASES.MOVE, false, null, 0]);
      assert.deepEqual([state.creatureDeaths, state.destructionHistory], [[], []]);
      assert.deepEqual(state.log.find(entry => entry.kind === 'spell').transformations, result.effectResult.transformations);
      assert.ok(!state.log.some(entry => ['summon', 'destroy', 'bounty', 'combat'].includes(entry.kind)));
      const final = structuredClone(state);
      assert.equal(commit(quote).ok, false);
      assert.deepEqual(state, final);
    });
  }

  test(`${actor} Wall Shape requires the caster to choose an eligible constituent of the selected instance`, () => {
    const { state, other, cast, wallet, preview, commit } = fixture(actor);
    const tile = occupy(state, spaceId, other, 'card_240', 'Air');
    const duplicate = occupy(state, 4, other, 'card_244', 'Fire');
    const first = preview();
    const { decision } = first;
    assert.equal(first.awaitingChoice, true);
    assert.deepEqual([decision.kind, decision.controller], ['creature-affinity', actor]);
    assert.deepEqual(decision.options.map(({ id, label, resultCardId }) => [id, label, resultCardId]),
      [['Fire', 'Fire → Living Flame', 'card_72'], ['Earth', 'Earth → Stone Wall', 'card_189']]);
    const selection = optionId => ({ decisionId: decision.id, optionId });
    const chosenId = actor === 'player' ? 'Earth' : 'Fire';
    const selected = preview(spaceId, selection(chosenId));
    assert.equal(selected.ok, true);
    assert.equal(selected.awaitingChoice, undefined);
    assert.notEqual(preview(4).decision.id, decision.id);
    const before = structuredClone(state);
    assert.equal(commit(first).ok, false);
    assert.equal(commit(undefined, 4, selection(chosenId)).ok, false);
    assert.equal(commit(undefined, spaceId, selection('Air')).ok, false);
    assert.equal(commitSpell(state, other, cast.instanceId, spaceId, cards, selected, { rng: noRoll }).ok, false);
    assert.deepEqual(state, before);
    tile.creature.health -= 1;
    assert.match(commit(selected).reason, /changed/);
    tile.creature.instance = fresh('card_240');
    assert.match(commit(undefined, spaceId, selection(chosenId)).reason, /no longer available/);
    const currentDecision = preview().decision;
    const current = preview(spaceId, { decisionId: currentDecision.id, optionId: chosenId });
    const result = commit(current);
    assert.ok(result.ok && result.effectResult.ok);
    assert.equal(result.effectResult.transformations.length, 1);
    assert.equal(tile.creature.instance.cardId, WALL_SHAPE_RESULTS[chosenId]);
    assert.equal(duplicate.creature.instance.cardId, 'card_244');
    assert.equal(wallet.crystals, 120);
    assert.deepEqual(wallet.spent, [cast]);
    assert.deepEqual(state.log.find(entry => entry.kind === 'spell').spellChoice, {
      kind: 'creature-affinity', controller: actor, decisionId: currentDecision.id, optionId: chosenId,
    });
    assert.equal(commit(current).ok, false);
  });

  test(`${actor} Wall Shape honors creature targeting and preserves the separately scoped Spell Guard`, () => {
    const { state, other, cast, wallet, preview, commit } = fixture(actor, 1000);
    const titan = occupy(state, spaceId, other, 'card_6_1', 'Fire');
    const queen = occupy(state, 4, other, 'card_229_1', 'Earth');
    const warded = occupy(state, 5, other, 'card_19', 'Water');
    status(state, 'land-ward', 'card_405', 5, other);
    const guard = status(state, 'spell-guard', 'card_329', other, other);
    assert.match(preview().reason, /Titan Golem cannot be selected/);
    assert.match(preview(5).reason, /Land Ward prevents/);
    const before = structuredClone(state);
    assert.equal(commit(undefined).ok, false);
    assert.equal(commit(undefined, 5).ok, false);
    assert.deepEqual(state, before);
    const legal = preview(4);
    assert.ok(legal.ok && !legal.negated);
    assert.ok(commit(legal, 4).effectResult.ok);
    assert.equal(titan.creature.instance.cardId, 'card_6_1');
    assert.equal(warded.status.id, 'land-ward');
    assert.equal(queen.creature.instance.cardId, 'card_233');
    assert.equal((state.participants[other].statuses[0] ?? null), guard);
    assert.deepEqual(wallet.spent, [cast]);

    state.phase = PHASES.SPELL;
    const drain = fresh('card_356');
    wallet.hand = [drain];
    const guarded = previewSpell(state, actor, drain.instanceId, other, cards);
    const negated = commitSpell(state, actor, drain.instanceId, other, cards, guarded, { rng: noRoll });
    assert.equal(negated.effectResult.negated, true);
    assert.deepEqual(state.participants[other].statuses, []);
    assert.equal(wallet.crystals, 920 - cards.card_356.costCrystals);
    assert.deepEqual(wallet.spent, [cast, drain]);
  });
}

test('Wall Shape price modifiers, generated identity and subsequent printed restrictions use shared rules', () => {
  const taxed = fixture('player', 119);
  occupy(taxed.state, 4, taxed.other, 'card_26', 'Neutral');
  occupy(taxed.state, spaceId, taxed.actor, 'card_76_1', 'Water');
  assert.match(taxed.preview().reason, /Requires 120 C/);
  taxed.wallet.crystals += 1;
  const quote = taxed.preview();
  assert.equal(quote.cost, 120);
  assert.equal(taxed.commit(quote).effectResult.transformations[0].fromCardId, 'card_76_1');
  assert.equal(taxed.wallet.crystals, 0);

  const free = fixture('rival', 0);
  occupy(free.state, spaceId, free.actor, 'card_19', 'Earth');
  const waiver = status(free.state, 'free-casting', 'card_482', free.actor, free.actor);
  assert.equal(free.preview().cost, 0);
  assert.ok(free.commit(free.preview()).effectResult.ok);
  assert.equal(free.wallet.statuses[0], waiver);
  assert.equal(free.wallet.crystals, 0);
  assert.deepEqual(free.wallet.spent, [free.cast]);

  const prism = fresh('card_57');
  const sword = fresh('card_254');
  const payer = fresh('card_19');
  Object.assign(free.state, { phase: PHASES.LANDING, hasRolled: true });
  Object.assign(free.wallet, { position: 2, crystals: 100, hand: [prism, payer, sword] });
  const deploy = checkSummon(free.state, free.actor, prism.instanceId, cards);
  assert.equal(deploy.awaitingDiscards, true);
  assert.equal(deploy.discardCount, 1);
  assert.equal(checkEquipment(free.wallet, 'card_57', sword.instanceId, cards).ok, false);
});

test('Wall Shape sees an earlier permanent change and Copycat snapshots the new wall before a later temporary form', () => {
  const { state, actor, other, preview, commit, wallet } = fixture('player');
  const tile = occupy(state, spaceId, other, 'card_136', 'Air');
  const petrify = fresh('card_444');
  const discard = fresh('card_19');
  wallet.hand.push(petrify, discard);
  wallet.crystals = 400;
  tile.creature.maxHealth = 30;
  const origin = tile.creature.instance.instanceId;
  const petrifyPreview = previewSpell(state, actor, petrify.instanceId, 'area', cards, [discard.instanceId]);
  assert.ok(commitSpell(state, actor, petrify.instanceId, 'area', cards, petrifyPreview, { rng: noRoll }).effectResult.ok);
  assert.equal(tile.creature.instance.cardId, 'card_52');
  state.phase = PHASES.SPELL;
  assert.ok(commit(preview()).effectResult.ok);
  assert.deepEqual(tile.creature.instance, { instanceId: origin, cardId: 'card_57' });
  status(state, 'beast-form', 'card_413', other, actor);
  const battle = describeLandingCombat(state, { visitor: actor, spaceId }, fresh('card_13'), cards.card_13, cards);
  const { invader, defender } = prepareCombat(battle);
  assert.equal(invader.identity.combatDefinition.id, 'card_57');
  assert.equal(defender.identity.permanentDefinition.id, 'card_57');
  assert.equal(defender.identity.combatDefinition.id, 'card_56');
});

test('The five resulting walls use their complete printed defensive, preparation and movement abilities', () => {
  for (const [affinity, [from, result, terrain]] of Object.entries(walls)) {
    const { state, actor, other, wallet, preview, commit } = fixture('player', 200);
    const tile = occupy(state, spaceId, actor, from, terrain);
    assert.ok(commit(preview()).effectResult.ok);
    const instanceId = tile.creature.instance.instanceId;
    Object.assign(state, { phase: PHASES.LANDING, hasRolled: true, commandSpaces: [spaceId] });
    wallet.position = spaceId;
    assert.match(executeTerritoryCommand(state, actor, { kind: 'move', spaceId, target: 2 }, cards, { rng: noRoll }).reason, /Defensive/);
    if (affinity === 'Fire') {
      state.territories[2].element = 'Water';
      assert.match(executeTerritoryCommand(state, actor, { kind: 'activate', spaceId, target: 2 }, cards, { rng: noRoll }).reason, /cannot occupy Water/);
      state.territories[2].element = 'Fire';
      const moved = executeTerritoryCommand(state, actor, { kind: 'activate', spaceId, target: 2 }, cards, { rng: noRoll });
      assert.ok(moved.ok, moved.reason);
      assert.deepEqual([wallet.crystals, state.territories[2].creature.instance.instanceId], [90, instanceId]);
      continue;
    }
    const attack = (id, loadout) => prepareCombat(
      describeLandingCombat(state, { visitor: other, spaceId }, fresh(id), cards[id], cards), loadout,
    );
    const prepared = attack('card_64');
    assert.equal(prepared.defender.identity.permanentDefinition.id, result);
    if (affinity === 'Neutral') {
      for (const id of ['card_64', 'card_136', 'card_181', 'card_229_1']) {
        const combat = resolveCombat(attack(id), { rng: noRoll });
        const strike = combat.strikes.find(strike => strike.role === 'invader');
        assert.deepEqual([strike.response?.kind, strike.response?.source.cardId, strike.dealt], ['immunity', result, 0]);
      }
      assert.ok(resolveCombat(attack('card_2'), { rng: noRoll }).strikes.find(strike => strike.role === 'invader').dealt > 0);
    } else if (affinity === 'Water') {
      assert.deepEqual([prepared.defender.exposedBaseHealth, prepared.defender.temporaryBonusHealth], [40, 30]);
    } else if (affinity === 'Earth') {
      assert.deepEqual([prepared.defender.exposedBaseHealth, prepared.defender.temporaryBonusHealth], [60, 0]);
    } else {
      assert.deepEqual([prepared.defender.combatAttack, prepared.defender.exposedBaseHealth, prepared.defender.suppressedBaseHealth,
        prepared.defender.initiative], [50, 40, 10, INITIATIVE.FIRST]);
    }
  }
});

test('Player cancels the spell choice before payment and confirms a fresh choice exactly once via the session', () => {
  let state;
  const game = createSession({ cardsById: cards, render: value => { state = value; }, rng: () => 0, schedule: () => {} });
  game.start();
  const { actor, cast, wallet } = fixture('player', 80, state);
  const tile = occupy(state, spaceId, actor, 'card_243', 'Water');
  const initial = game.previewSpell(cast.instanceId, spaceId);
  const select = optionId => ({ decisionId: initial.decision.id, optionId });
  const aborted = game.previewSpell(cast.instanceId, spaceId, undefined, select('Air'));
  const before = structuredClone(state);
  game.cancelSpell();
  assert.equal(game.confirmSpell(aborted), false);
  assert.deepEqual(state, before);
  const confirmed = game.previewSpell(cast.instanceId, spaceId, undefined, select('Earth'));
  assert.equal(game.confirmSpell(confirmed), true);
  assert.equal(game.confirmSpell(confirmed), false);
  assert.equal(tile.creature.instance.cardId, 'card_189');
  assert.equal(wallet.crystals, 0);
});

test('Public Rival evaluation enumerates legal Wall Shape choices, picks by board value and preserves the live state', () => {
  const { state, other, cast, commit } = fixture('rival', 750);
  const target = occupy(state, spaceId, other, 'card_244', 'Earth', { attack: 90, health: 90, maxHealth: 90 }, 5);
  status(state, 'free-casting', 'card_482', 'rival', 'rival');
  state.participants.player.drawPile = [fresh('card_2'), fresh('card_19')];
  const publicState = rivalPublicState(state);
  const before = structuredClone(state);
  const random = Math.random;
  Math.random = noRoll;
  try {
    const available = [...candidates(publicState, 'spell', cards, {})].filter(action => action.type === 'spell');
    assert.deepEqual(available.map(action => action.quote.spellChoice.optionId), ['Fire', 'Earth']);
    const best = pickRival(publicState, 'spell', cards);
    assert.deepEqual([best.instanceId, best.targetId, best.choiceSelection.optionId], [cast.instanceId, spaceId, 'Fire']);
    assert.deepEqual(publicState, rivalPublicState(state));
    assert.deepEqual(state, before);
    state.participants.player.drawPile.reverse();
    assert.deepEqual(pickRival(rivalPublicState(state), 'spell', cards).choiceSelection, best.choiceSelection);
    assert.ok(commit(undefined, spaceId, best.choiceSelection).effectResult.ok);
    assert.equal(target.creature.instance.cardId, 'card_72');
  } finally {
    Math.random = random;
  }
});
