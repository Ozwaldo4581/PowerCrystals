import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat } from '../combat.js';
import { combatDeathCheckpoints } from '../combat-events.js';
import { resolveSuccessfulHit } from '../combat-followups.js';
import { checkEquipment, equipmentBonuses } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe, startingDecks } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { acknowledgeCombat, checkInvasion, checkSummon, commitCombatChoice, commitEquipment, commitInvasion, completeInvasion, endTurn,
  executeTerritoryCommand, finishBoardActions, HAND_LIMIT, passSpell, PHASES, previewTerritoryCommand, summonCreature } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const { cardsById: cards } = createPlayableCatalog(fixed, {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('assets/power-crystals-rival-only.json')),
});
const ids = Object.freeze({ mercenary: 'card_16', rat: 'card_18', bones: 'card_22', ratBones: 'card_30', figure: 'card_52',
  lightning: 'card_56', ashbird: 'card_95', oracle: 'card_119', monk: 'card_139', hound: 'card_154', void: 'card_186', archer: 'card_196',
  seraph: 'card_197', tower: 'card_202', twinGolem: 'card_23_1', tome: 'card_249', horn: 'card_253', blade: 'card_256',
  pendant: 'card_265', rapier: 'card_271', scroll: 'card_274', immunity: 'card_278', pike: 'card_281', belt: 'card_293', brooch: 'card_295',
  healthBuffer: 'card_299', sleepScroll: 'card_307', thorns: 'card_312', gloves: 'card_318', bats: 'card_320', vine: 'card_239', spell: 'card_479' });
const spaceId = 9;
const opposite = actor => actor === 'player' ? 'rival' : 'player';
const copy = id => expandRecipe({ [id]: 1 })[0];
const copies = ids => ids.map(copy);
const stats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const noRng = () => assert.fail('This fixture must consume no gameplay RNG');
const effect = (result, name) => result.record.events.filter(event => event.type === name || event.effect === name);
const strike = (result, role) => result.fight.strikes.filter(strike => strike.role === role);

function place(state, position, controller, cardId, element, changes = {}) {
  const tile = state.territories[position];
  Object.assign(tile, { owner: controller, element, creature: { instance: copy(cardId), ...stats(cards[cardId]), ...changes } });
  return tile;
}

function status(state, id, source, target, controller) {
  assert(applyStatus(state, makeStatus(id, source, target, controller, state)));
}

function setup(actor, { invaderId = ids.mercenary, defenderId = ids.mercenary, defenderStats = { attack: 0, health: 45, maxHealth: 50 },
  invaderItemId, defenderItemId, terrain = 'Water', level = 3 } = {}) {
  const state = createInitialState();
  const invader = state.participants[actor], defender = state.participants[opposite(actor)];
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, defender.id], turnIndex: 0,
    phase: PHASES.LANDING_DECISION, lastLanding: landing, hasRolled: true });
  invader.position = spaceId;
  invader.crystals = defender.crystals = 2000;
  place(state, 3, actor, ids.mercenary, 'Earth');
  place(state, 4, actor, ids.mercenary, 'Air');
  const tile = place(state, spaceId, defender.id, defenderId, terrain, defenderStats);
  tile.level = level;
  const entrant = copy(invaderId), extra = copy(ids.spell);
  invader.hand = [entrant, extra];
  const invaderItem = invaderItemId && copy(invaderItemId);
  const defenderItem = defenderItemId && copy(defenderItemId);
  if (invaderItem) invader.hand.push(invaderItem);
  if (defenderItem) defender.hand.push(defenderItem);
  return { state, tile, invader, defender, entrant, extra, originalDefender: tile.creature.instance, invaderItem, defenderItem };
}

function commitBattle(game, rng = noRng) {
  const { state, invader, defender, entrant, extra, invaderItem, defenderItem } = game;
  const discard = entrant.cardId === ids.void ? [extra.instanceId] : undefined;
  const invasion = commitInvasion(state, invader.id, state.lastLanding, entrant.instanceId, cards, discard);
  assert(invasion.ok, invasion.reason);
  for (const [actor, item] of [[invader, invaderItem], [defender, defenderItem]]) {
    const equipment = commitEquipment(state, actor.id, state.equipmentDecision, item?.instanceId ?? null, cards, rng);
    assert(equipment.ok, equipment.reason);
  }
  return state.combatEncounter;
}

function resolve(game, rng = noRng) {
  const { state } = game;
  const encounter = commitBattle(game, rng);
  const ended = completeInvasion(state, encounter, { cardsById: cards, rng });
  assert(ended.ok, ended.reason);
  assert.equal(ended.awaitingChoice, undefined);
  assert.equal(ended.awaitingDiscard, undefined);
  assert.equal(state.battleHistory.length, 1);
  assert.equal(completeInvasion(state, encounter, { cardsById: cards, rng }).ok, false);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  for (const mode of ['summon', 'invasion', 'exchange']) {
    test(`${actor} Void Horror's Earth ownership and extra discard govern ${mode}`, () => {
      const game = setup(actor, { invaderId: ids.void });
      const { state, invader, tile, entrant, extra } = game;
      const earth = state.territories[3];
      earth.owner = opposite(actor);
      if (mode !== 'invasion') state.phase = PHASES.LANDING;
      if (mode === 'summon') Object.assign(tile, { owner: null, creature: null });
      if (mode === 'exchange') {
        tile.owner = actor;
        state.commandSpaces = [spaceId];
      }
      const command = discardInstanceIds => ({ kind: 'exchange', spaceId, target: entrant.instanceId, discardInstanceIds });
      const quote = discard => mode === 'summon' ? checkSummon(state, actor, entrant.instanceId, cards, discard) :
        mode === 'invasion' ? checkInvasion(state, actor, entrant.instanceId, cards, discard) :
          previewTerritoryCommand(state, actor, command(discard), cards);
      const commit = discard => mode === 'summon' ? summonCreature(state, actor, entrant.instanceId, cards, discard) :
        mode === 'invasion' ? commitInvasion(state, actor, state.lastLanding, entrant.instanceId, cards, discard) :
          executeTerritoryCommand(state, actor, command(discard), cards);
      assert.match(quote().reason, /Requires owned terrain: Earth/);
      earth.owner = actor;
      assert.equal(quote().discardCount, 1);
      const expectedCost = quote().cost;
      assert.equal(expectedCost, 20);
      assert.equal(commit([entrant.instanceId]).ok, false);
      assert.equal(commit(undefined).ok, false);
      assert.equal(commit([extra.instanceId]).ok, true);
      assert.equal(invader.crystals, 2000 - expectedCost);
      assert(invader.spent.includes(extra));
    });
  }

  test(`${actor} Void Horror bars weapons and ordinary Creature assist bypasses its prerequisites`, () => {
    const { state, invader, entrant } = setup(actor, { invaderId: ids.void });
    state.territories[3].owner = opposite(actor);
    const rapier = copy(ids.rapier), tool = copy(ids.tome);
    invader.hand.push(rapier, tool);
    assert.equal(checkEquipment(invader, ids.void, rapier.instanceId, cards, state).ok, false);
    assert.equal(checkEquipment(invader, ids.void, tool.instanceId, cards, state).ok, true);
    const assist = checkEquipment(invader, ids.twinGolem, entrant.instanceId, cards, state);
    assert.equal(assist.ok, true);
    assert.equal(assist.equipment.assist, true);
    assert.equal(assist.equipment.attack, 40);
    assert.equal(assist.equipment.health, 10);
  });

  for (const [roll, passed] of [[0.699999, true], [0.7, false]]) {
    test(`${actor} Void Horror resolves Last strike and one 70% check at ${roll}`, () => {
      const game = setup(actor, { invaderId: ids.void });
      const { state, invader, defender, originalDefender } = game;
      const [keepA, removeA, keepB, removeB] = copies([ids.spell, ids.mercenary, ids.rat, ids.mercenary]);
      const [bottom, pileA, middle, pileB, top] = copies([ids.rat, ids.mercenary, ids.bones, ids.mercenary, ids.spell]);
      defender.hand = [keepA, removeA, keepB, removeB];
      defender.drawPile = [bottom, pileA, middle, pileB, top];
      const matchingBoard = place(state, 15, defender.id, ids.mercenary, 'Water').creature.instance;
      status(state, 'bounty', 'card_394', actor, actor);
      let samples = 0;
      const result = resolve(game, () => { samples++; return roll; });
      assert.deepEqual(result.fight.attackOrder, ['defender', 'invader']);
      assert.equal(samples, 1);
      assert.deepEqual(effect(result, 'instant-death').map(event => [event.chance, event.succeeded]), [[70, passed]]);
      assert.equal(state.territories[15].creature.instance, matchingBoard);
      if (!passed) {
        assert.deepEqual(effect(result, 'remove-matching-copies'), []);
        assert.deepEqual(defender.hand, [keepA, removeA, keepB, removeB]);
        assert.deepEqual(defender.drawPile, [bottom, pileA, middle, pileB, top]);
        assert.equal(state.destructionCount, 0);
        return;
      }
      const [event, ...extra] = effect(result, 'remove-matching-copies');
      assert.equal(extra.length, 0);
      assert.deepEqual([event.cardId, event.handRemoved, event.pileRemoved], [ids.mercenary, [removeA, removeB], 2]);
      assert(!JSON.stringify(result.record).includes(pileA.instanceId));
      assert.deepEqual(defender.hand, [keepA, keepB]);
      assert.deepEqual(defender.drawPile, [bottom, middle, top]);
      assert.deepEqual(defender.spent, [removeA, removeB, pileA, pileB]);
      assert.equal(state.destructionCount, 1);
      assert.equal(result.deaths[0].instance.instanceId, originalDefender.instanceId);
      assert.equal(invader.crystals, 2180);
      assert.equal(effect(result, 'timed_bounty').length, 1);
    });
  }

  test(`${actor} Void Horror uses permanent Hit transformation identity and leaves immutable renewal intact`, () => {
    const game = setup(actor, { invaderId: ids.void, invaderItemId: ids.tome });
    const { state, defender, originalDefender } = game;
    const [oldForm, finalForm] = copies([ids.mercenary, ids.figure]);
    defender.hand = [oldForm];
    defender.drawPile = [finalForm];
    const deck = { recipe: { [ids.figure]: 2, [ids.rat]: 48 } };
    const recipe = startingDecks(state, { starter_fire_earth: deck, rival_fixed: deck });
    const result = resolve(game, () => 0);
    const [event] = effect(result, 'remove-matching-copies');
    assert.equal(event.cardId, ids.figure);
    assert.deepEqual(defender.hand, [oldForm]);
    assert.deepEqual(defender.drawPile, []);
    assert(defender.spent.includes(finalForm));
    assert.deepEqual([result.deaths[0].instance.cardId, result.deaths[0].instance.instanceId], [ids.figure, originalDefender.instanceId]);
    assert.equal(state.destructionCount, 1);
    acknowledgeCombat(state, result);
    assert(finishBoardActions(state, actor).ok);
    assert(passSpell(state, actor).ok);
    assert(endTurn(state, actor, { cardsById: cards, rng: () => 0 }).ok);
    const renewed = [...defender.hand.slice(1), ...defender.drawPile];
    assert.equal(renewed.length, 50);
    assert.equal(renewed.filter(copy => copy.cardId === ids.figure).length, 2);
    assert(!renewed.includes(finalForm));
    assert.equal(startingDecks(state), recipe);
  });

  test(`${actor} Void Horror ignores the temporary identity and purges before Bone Brooch replacement`, () => {
    const game = setup(actor, { invaderId: ids.void, invaderItemId: ids.healthBuffer, defenderItemId: ids.brooch, defenderId: ids.ratBones });
    const { state, defender, originalDefender } = game;
    status(state, 'beast-form', 'card_413', defender.id, defender.id);
    const [temporaryCopy, permanentCopy] = copies([ids.lightning, ids.ratBones]);
    defender.hand.push(temporaryCopy, permanentCopy);
    const result = resolve(game, () => 0);
    const [event] = effect(result, 'remove-matching-copies');
    const [replacement] = effect(result, 'death_replacement');
    assert.equal(event.cardId, ids.ratBones);
    assert.deepEqual(event.handRemoved, [permanentCopy]);
    assert.deepEqual(defender.hand, [temporaryCopy]);
    assert.equal(replacement.defeated.instanceId, originalDefender.instanceId);
    assert.equal(replacement.defeated.cardId, ids.lightning);
    assert(result.record.events.indexOf(event) < result.record.events.indexOf(replacement));
    assert.equal(result.fight.defender.revived, true);
    assert.equal(result.outcome, 'retreat');
    assert(result.toll > 0);
    assert.equal(state.destructionCount, 1);
  });

  for (const item of [ids.immunity, ids.pendant, ids.scroll, ids.sleepScroll]) {
    test(`${actor} Void Horror never checks Instant Death from ${cards[item].name}`, () => {
      const offensive = [ids.scroll, ids.sleepScroll].includes(item);
      const result = resolve(setup(actor, { invaderId: ids.void, invaderItemId: offensive ? item : undefined,
        defenderItemId: offensive ? undefined : item }));
      assert.equal(effect(result, 'instant-death').length, 0);
    });
  }

  test(`${actor} effect-free combat suppresses Void Horror's chance and matching removal`, () => {
    const game = setup(actor, { invaderId: ids.void, defenderId: ids.monk, terrain: 'Air',
      defenderStats: { attack: 0, health: 20, maxHealth: 40 } });
    game.defender.hand = [copy(ids.monk)];
    const result = resolve(game);
    assert.equal(game.state.destructionCount, 1);
    assert.equal(effect(result, 'instant-death').length, 0);
    assert.equal(effect(result, 'remove-matching-copies').length, 0);
    assert.equal(game.defender.hand[0].cardId, ids.monk);
  });

  test(`${actor} Void Horror completes a confirmed victory when there are zero matching copies`, () => {
    const result = resolve(setup(actor, { invaderId: ids.void }), () => 0);
    const [event, ...extra] = effect(result, 'remove-matching-copies');
    assert.deepEqual([event.handRemoved, event.pileRemoved, extra.length], [[], 0, 0]);
    assert.equal(result.deaths.length, 1);
  });

  test(`${actor} Void Horror clears an Oracle overflow when it removes the seventh card`, () => {
    const game = setup(actor, { invaderId: ids.void, defenderId: ids.oracle });
    const prior = copies(Array(HAND_LIMIT).fill(ids.spell));
    const seventh = copy(ids.oracle);
    game.defender.hand = prior.slice();
    game.defender.drawPile = [seventh];
    const result = resolve(game, () => 0);
    const [draw] = effect(result, 'draw');
    const [removal] = effect(result, 'remove-matching-copies');
    assert(draw && result.record.events.indexOf(draw) < result.record.events.indexOf(removal));
    assert.deepEqual(removal.handRemoved, [seventh]);
    assert.deepEqual(game.defender.hand, prior);
    assert.deepEqual(game.defender.spent, [seventh]);
    assert.equal(game.state.pendingDiscard, null);
    assert.equal(result.outcome, 'captured');
  });

  test(`${actor} Void Horror purges exactly once before the stolen Tithe Pike choice resumes`, () => {
    const game = setup(actor, { invaderId: ids.vine, invaderItemId: ids.pike, defenderId: ids.void, defenderItemId: ids.gloves,
      defenderStats: { health: 80, maxHealth: 80, attack: 40 } });
    const { state, invader, defender, originalDefender, invaderItem } = game;
    const [handMatch, pileMatch, kept] = copies([ids.vine, ids.vine, ids.spell]);
    invader.hand.push(handMatch);
    invader.drawPile = [kept, pileMatch];
    let checks = 0;
    const rng = () => { checks++; return 0; };
    const encounter = commitBattle(game, rng);
    assert.equal(encounter.defender.equipment.instance, invaderItem);
    assert(completeInvasion(state, encounter, { cardsById: cards, rng }).awaitingChoice);
    const choice = state.combatChoice;
    assert.equal(choice.controller, defender.id);
    assert.deepEqual(choice.options.map(option => option.id), ['Fire', 'Earth']);
    assert.equal(choice.sourceCardId, ids.pike);
    assert.equal(state.destructionCount, 1);
    assert.equal(state.battleHistory.length, 0);
    assert.deepEqual(invader.hand, [game.extra]);
    assert.deepEqual(invader.drawPile, [kept]);
    assert.deepEqual(invader.spent, [handMatch, pileMatch]);
    assert.equal(choice.record.events.filter(event => event.effect === 'remove-matching-copies').length, 1);
    assert.equal(commitCombatChoice(state, invader.id, choice.id, 'Fire').ok, false);
    assert.equal(commitCombatChoice(state, defender.id, choice.id, 'Water').ok, false);
    assert(commitCombatChoice(state, defender.id, choice.id, 'Fire').ok);
    assert.equal(commitCombatChoice(state, defender.id, choice.id, 'Fire').ok, false);
    const result = state.combatResult;
    const [first, second] = effect(result, 'victory_effect');
    assert.deepEqual([first.effect, second.effect], ['remove-matching-copies', 'share-price']);
    assert.equal(result.fight.defender.instance, originalDefender);
    assert.equal(result.outcome, 'defended');
    assert.equal(state.destructionCount, 1);
    assert.equal(checks, 1);
    assert.deepEqual(invader.spent, [handMatch, pileMatch]);
  });

  test(`${actor} Seraph requires owned Air and may use ordinary equipment`, () => {
    const { state, invader, entrant } = setup(actor, { invaderId: ids.seraph, invaderItemId: ids.rapier });
    state.territories[4].owner = opposite(actor);
    assert.match(checkInvasion(state, actor, entrant.instanceId, cards).reason, /Requires owned terrain: Air/);
    state.territories[4].owner = actor;
    assert.equal(checkInvasion(state, actor, entrant.instanceId, cards).cost, 30);
    assert.equal(checkEquipment(invader, ids.seraph, invader.hand.at(-1).instanceId, cards, state).ok, true);
  });

  for (const [maxHealth, chance, returns] of [[49, null, false], [50, 0.599999, true], [50, 0.6, false], [51, 0, true]]) {
    test(`${actor} Seraph uses current Max Health ${maxHealth} and the exact 60% check`, () => {
      const game = setup(actor, { invaderId: ids.seraph, defenderStats: { attack: 1, health: 12, maxHealth } });
      const { state, defender, originalDefender } = game;
      let samples = 0;
      const result = resolve(game, chance === null ? noRng : () => { samples++; return chance; });
      assert.equal(samples, Number(chance !== null));
      const [event] = effect(result, 'forced_hand_return');
      assert.equal(Boolean(event), returns);
      assert.equal(effect(result, 'forced-return').length, Number(chance !== null && !returns));
      if (!returns) return;
      assert.equal(event.chance, 60);
      assert.equal(event.from, originalDefender);
      assert.equal(event.to, 'hand');
      assert.notEqual(event.returnedCard.instanceId, originalDefender.instanceId);
      assert.deepEqual(stats(event.returnedCard), stats(cards[ids.mercenary]));
      assert.deepEqual(defender.hand.map(card => card.instanceId), [event.returnedCard.instanceId]);
      assert.equal(strike(result, 'defender').length, 0);
      assert.equal(state.destructionCount, 0);
      assert.equal(result.toll, null);
      assert.equal(result.outcome, 'captured');
      assert.equal(result.record.events.find(event => event.type === 'settlement').health.defender.escaped, true);
    });
  }

  test(`${actor} Seraph reverts a qualifying temporary form before the fresh generated return`, () => {
    const game = setup(actor, { invaderId: ids.seraph, invaderItemId: ids.rapier, defenderItemId: ids.brooch,
      defenderId: ids.twinGolem, defenderStats: { attack: 0, health: 4, maxHealth: 50 } });
    const { state, defender, defenderItem } = game;
    status(state, 'beast-form', 'card_413', defender.id, defender.id);
    status(state, 'bounty', 'card_394', actor, actor);
    const result = resolve(game, () => 0);
    const [event] = effect(result, 'forced_hand_return');
    const [reversion, ...extra] = effect(result, 'temporary_reversion');
    assert.equal(extra.length, 0);
    assert.deepEqual([reversion.from.cardId, reversion.to.cardId], [ids.lightning, ids.twinGolem]);
    assert(result.record.events.indexOf(reversion) < result.record.events.indexOf(event));
    assert.equal(event.returnedCard.cardId, ids.twinGolem);
    assert.deepEqual(stats(event.returnedCard), stats(cards[ids.twinGolem]));
    assert.equal(effect(result, 'death_replacement').length, 0);
    assert.equal(effect(result, 'timed_bounty').length, 0);
    assert.equal(state.destructionCount, 0);
    assert(defender.spent.includes(defenderItem));
  });

  test(`${actor} a later reserved transformation cannot reintroduce Seraph's returned opponent`, () => {
    const game = setup(actor, { invaderId: ids.seraph, invaderItemId: ids.tome });
    const result = resolve(game, () => 0);
    assert.equal(effect(result, 'forced_hand_return').length, 1);
    assert.equal(effect(result, 'permanent_transformation').filter(event => event.role === 'defender').length, 0);
    assert.equal(result.fight.defender.escaped, true);
    assert.equal(result.fight.defender.cardId, ids.mercenary);
  });

  test(`${actor} Chaos Blade redraws after the earlier reserved Seraph effect returns its opponent`, () => {
    const game = setup(actor, { invaderId: ids.seraph, invaderItemId: ids.blade });
    const prior = copy(ids.rat), next = copy(ids.spell);
    game.defender.hand = [prior];
    game.defender.drawPile = [next];
    const result = resolve(game, () => 0);
    const [returned] = effect(result, 'forced_hand_return');
    const [redraw] = effect(result, 'redraw-hand');
    assert(result.record.events.indexOf(returned) < result.record.events.indexOf(redraw));
    assert.equal(returned.to, 'hand');
    assert.deepEqual(redraw.discarded.map(copy => copy.instanceId), [prior.instanceId, returned.returnedCard.instanceId]);
    assert.deepEqual(game.defender.hand, [next]);
    assert.equal(game.state.destructionCount, 0);
  });

  test(`${actor} Seraph's lethal forced return spends a full-hand fresh card without a death or overflow`, () => {
    const game = setup(actor, { invaderId: ids.seraph, invaderItemId: ids.horn, defenderId: ids.tower,
      defenderStats: { attack: 0, health: 1, maxHealth: 50 } });
    const { state, defender } = game;
    const full = copies(Array(HAND_LIMIT).fill(ids.spell));
    defender.hand = full.slice();
    const result = resolve(game, () => 0.1);
    const [returned] = effect(result, 'forced_hand_return');
    assert.equal(result.fight.strikes[0].defeated, true);
    assert.equal(result.fight.strikes[0].provisionalDefeat, true);
    assert.equal(returned.to, 'spent');
    assert.deepEqual(defender.hand, full);
    assert.deepEqual(defender.spent.map(card => card.instanceId), [returned.returnedCard.instanceId]);
    assert.equal(state.pendingDiscard, null);
    assert.equal(state.destructionCount, 0);
    assert.equal(effect(result, 'instant-death').length, 0);
    assert.equal(effect(result, 'death_checkpoint').length, 0);
  });

  test(`${actor} Seraph returns an attacker before its queued strike and the surviving defender collects toll`, () => {
    const game = setup(actor, { invaderId: ids.hound, defenderId: ids.seraph, defenderItemId: ids.rapier,
      defenderStats: stats(cards[ids.seraph]) });
    // The equipped Seraph's ordinary physical Hit may deal lethal damage to a high-Max-Health invader.
    const trainedDefinition = { ...cards[ids.hound], health: 30, maxHealth: 50 };
    const { state, tile, invader, defender, entrant, defenderItem } = game;
    const fixtureCards = { ...cards, [ids.hound]: trainedDefinition };
    const record = () => state.combatResult;
    const invasion = commitInvasion(state, actor, state.lastLanding, entrant.instanceId, fixtureCards);
    assert(invasion.ok, invasion.reason);
    assert(commitEquipment(state, actor, state.equipmentDecision, null, fixtureCards, noRng).ok);
    assert(commitEquipment(state, defender.id, state.equipmentDecision, defenderItem.instanceId, fixtureCards, noRng).ok);
    assert(completeInvasion(state, state.combatEncounter, { cardsById: fixtureCards, rng: () => 0 }).ok);
    assert.equal(strike(record(), 'invader').length, 0);
    assert.equal(effect(record(), 'forced_hand_return')[0].role, 'invader');
    assert.equal(record().outcome, 'defended');
    assert.equal(tile.owner, defender.id);
    assert(record().toll > 0);
    assert.equal(invader.hand.filter(card => card.cardId === ids.hound).length, 1);
    assert.equal(state.destructionCount, 0);
  });

  for (const [item, expected] of [[ids.immunity, 0], [ids.pendant, 0], [ids.scroll, 0], [ids.sleepScroll, 0]]) {
    test(`${actor} Seraph never checks return on ${cards[item].name}`, () => {
      const offensive = [ids.scroll, ids.sleepScroll].includes(item);
      const result = resolve(setup(actor, { invaderId: ids.seraph, invaderItemId: offensive ? item : undefined,
        defenderItemId: offensive ? undefined : item }));
      assert.equal(effect(result, 'forced_hand_return').length, expected);
      assert.equal(effect(result, 'forced-return').length, expected);
    });
  }

  test(`${actor} Seraph does not use underlying Max Health if Shape Belt's current form is below 50`, () => {
    const result = resolve(setup(actor, { invaderId: ids.seraph, invaderItemId: ids.healthBuffer, defenderItemId: ids.belt,
      defenderStats: { attack: 1, health: 40, maxHealth: 80 } }));
    assert.equal(result.encounter.defender.currentMaxHealth, 40);
    assert(strike(result, 'invader')[0].dealt > 0);
    assert.equal(effect(result, 'forced_hand_return').length, 0);
    assert.equal(effect(result, 'forced-return').length, 0);
  });

  for (const pileSize of [0, 3, 8]) {
    test(`${actor} Chaos Blade discards exact hand copies then draws from its ${pileSize}-card opposing pile`, () => {
      const game = setup(actor, { invaderItemId: ids.blade, defenderStats: { attack: 1, health: 95, maxHealth: 95 } });
      const { state, defender } = game;
      const prior = copies([ids.mercenary, ids.spell, ids.spell]);
      const pile = copies([ids.mercenary, ids.rat, ids.figure, ids.rat, ids.ashbird, ids.figure, ids.spell, ids.rat].slice(0, pileSize));
      defender.hand = prior.slice();
      defender.drawPile = pile.slice();
      const result = resolve(game);
      const [redraw, ...extra] = effect(result, 'redraw-hand');
      const drawCount = Math.min(6, pileSize);
      const drawn = pile.slice(pileSize - drawCount).reverse();
      assert.equal(extra.length, 0);
      assert.deepEqual(redraw.discarded, prior);
      assert.deepEqual(redraw.drawn, drawn);
      assert.deepEqual(defender.hand, drawn);
      assert.deepEqual(defender.drawPile, pile.slice(0, pileSize - drawCount));
      assert.deepEqual(defender.spent, prior);
      assert.equal(state.destructionCount, 0);
      assert(result.record.events.indexOf(redraw) < result.record.events.findIndex(event => event.type === 'strike' && event.role === 'defender'));
      assert.equal(result.encounter.invader.combatAttack, cards[ids.mercenary].attack + 40);
      assert.equal(result.encounter.invader.temporaryBonusHealth, 40);
    });
  }
}

test('Seraph preserves an explicit or confirmed destruction and never rolls for the destroyed copy', () => {
  const fighters = { invader: { cardId: ids.seraph, instanceId: 'attacker', alive: true },
    defender: { cardId: ids.mercenary, permanentMaxHealth: 50, instanceId: 'target', alive: true } };
  const deaths = combatDeathCheckpoints(fighters, () => ({}), { onDeath() {}, onDefeat() {}, *onVictory() {} });
  deaths.stage('defender', { kind: 'fixture-destruction' }, {}, true);
  const context = { explicitlyDestroyed: deaths.explicitlyDestroyed, checkChance: noRng,
    forceHandReturn: () => assert.fail('The explicitly destroyed target must never be returned') };
  const hit = { role: 'invader', target: 'defender', damageType: 'physical', dealt: 1, attempt: 1 };
  resolveSuccessfulHit(fighters, hit, context);
  assert.equal(deaths.confirm().next().done, true);
  resolveSuccessfulHit(fighters, hit, context);
  assert.equal(deaths.confirmed.length, 1);
});

function forecast(game) {
  const { state, entrant } = game;
  const matchup = describeLandingCombat(state, state.lastLanding, entrant, cards[entrant.cardId], cards, 0);
  const s = rivalPublicState(state);
  const battle = publicBattle(matchup);
  const prior = structuredClone([state, s, battle]);
  const random = Math.random;
  Math.random = noRng;
  try {
    const plan = equipmentPlan(s, battle, 'invader', cards);
    assert.deepEqual([state, s, battle], prior);
    return plan;
  } finally {
    Math.random = random;
  }
}

test('Rival models Chaos Blade bounded redraws without accessing unseen pile order', () => {
  assert.deepEqual(equipmentBonuses(ids.blade), { attack: 40, health: 40 });
  const game = setup('rival', { invaderItemId: ids.blade });
  game.defender.hand = copies(Array(HAND_LIMIT).fill(ids.spell));
  game.defender.drawPile = copies([ids.rat, ids.mercenary, ids.spell]);
  const short = forecast(game);
  assert.equal(short.instanceId, game.invaderItem.instanceId);
  game.defender.drawPile.reverse();
  assert.deepEqual(forecast(game), short);
  game.defender.drawPile.length = 0;
  const empty = forecast(game);
  assert.equal(empty.instanceId, game.invaderItem.instanceId);
  assert(empty.score > short.score);
});

test('Rival uses Void Horror public hand matches without inspecting the draw pile', () => {
  const game = setup('rival', { invaderId: ids.void });
  game.defender.hand = copies([ids.spell, ids.mercenary, ids.mercenary]);
  game.defender.drawPile = copies([ids.rat, ids.mercenary, ids.spell]);
  const matches = forecast(game);
  game.defender.drawPile = copies([ids.rat, ids.rat, ids.rat]);
  assert.deepEqual(forecast(game), matches);
  game.defender.hand = copies([ids.spell]);
  assert(matches.score > forecast(game).score);
});

test('Rival enumerates Seraph current-form and successful-return territory outcomes', () => {
  const game = setup('rival', { invaderId: ids.seraph });
  game.tile.creature.maxHealth = 49;
  const below = forecast(game);
  game.tile.creature.maxHealth = 50;
  const atThreshold = forecast(game);
  assert(atThreshold.score > below.score);
  game.defender.drawPile = copies([ids.seraph, ids.rat]);
  const withPile = forecast(game);
  game.defender.drawPile.reverse();
  assert.deepEqual(forecast(game), withPile);
});
