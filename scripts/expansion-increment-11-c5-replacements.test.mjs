import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { combatDeathCheckpoints } from '../combat-events.js';
import { resolveDefeatEffects, resolveVictoryEffects } from '../combat-followups.js';
import { quoteDefeatReplacement, replacementSnapshot, revivedFighter } from '../combat-replacements.js';
import { landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, commitCombatChoice, commitEquipment, commitInvasion, commitSpell,
  completeInvasion, discardCard, endTurn, executeTerritoryCommand, liquidateShares, previewDebtShareSale } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { deriveShareMarket } from '../shares.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const { cardsById } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url))
    .filter(name => name.startsWith('power-crystals-expansion-'))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('assets/power-crystals-rival-only.json')),
});

const ids = Object.freeze({
  copycat: 'card_13', mercenary: 'card_16', rat: 'card_18', ancientBones: 'card_22', ratBones: 'card_30',
  skeleton: 'card_50', stoneFigure: 'card_52', pickpocket: 'card_53', webSpider: 'card_54', thunderLizard: 'card_56',
  ashbird: 'card_95', sulfurWisp: 'card_100', oracle: 'card_119', gorgon: 'card_132',
  rakshasa: 'card_175', quakeBeast: 'card_180', siegeHorse: 'card_183', burst: 'card_201', scrapImp: 'card_204', giftImp: 'card_209',
  boltTower: 'card_202', fireLily: 'card_240', flock: 'card_247', siegeHorn: 'card_253', deathSentence: 'card_270', doomGem: 'card_279',
  tithePike: 'card_281', ironDagger: 'card_285', boneBrooch: 'card_295', bareKnuckles: 'card_371',
  gravestone: 'card_319', twinBatons: 'card_320', nullRay: 'card_333', forceBolt: 'card_409', bounty: 'card_394', mirrorWard: 'card_432',
});
const spaceId = 9;
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const rng = () => assert.fail('This scenario should consume no gameplay RNG');
const options = { cardsById, rng };
const stats = ({ attack, health, maxHealth }) => ({ attack, health, maxHealth });
const events = (record, type) => record.events.filter(event => event.type === type);
const opposed = actor => actor === 'player' ? 'rival' : 'player';

function give(participant, cardId) {
  const card = copy(cardId);
  participant.hand.push(card);
  return card;
}

function occupy(state, location, owner, cardId, terrain, overrides) {
  const creature = { instance: copy(cardId), ...stats(cardsById[cardId]), ...overrides };
  return Object.assign(state.territories[location], { owner, element: terrain, creature });
}

function status(state, statusId, sourceCardId, target, controller) {
  assert(applyStatus(state, makeStatus(statusId, sourceCardId, target, controller, state)));
}

function setup(actor, {
  invaderId = ids.mercenary, defenderId = ids.ratBones, defenderStats, level = 3, terrain = 'Water',
  invaderItemId, defenderItemId, invaderWallet = 2000,
} = {}) {
  const state = createInitialState();
  const invader = state.participants[actor], defender = state.participants[opposed(actor)];
  const landing = Object.freeze({ id: 1, visitor: actor, spaceId });
  Object.assign(state, { phase: PHASES.LANDING_DECISION, activeParticipant: actor, turnOrder: [actor, defender.id],
    turnIndex: 0, hasRolled: true, lastLanding: landing });
  Object.assign(invader, { crystals: invaderWallet, position: spaceId });
  defender.crystals = 2000;
  occupy(state, 2, actor, ids.mercenary, 'Fire');
  occupy(state, 3, actor, ids.mercenary, 'Earth');
  occupy(state, 4, actor, ids.mercenary, 'Air');
  const tile = occupy(state, spaceId, defender.id, defenderId, terrain, defenderStats);
  tile.level = level;
  return { state, invader, defender, tile, landing, defending: tile.creature.instance, entrant: give(invader, invaderId),
    invaderItem: invaderItemId && give(invader, invaderItemId), defenderItem: defenderItemId && give(defender, defenderItemId) };
}

function commit(game, random = rng) {
  const { state, invader, defender, entrant, landing, invaderItem, defenderItem } = game;
  const discards = Array.from({ length: cardsById[entrant.cardId].summonRequirements?.discardCount ?? 0 },
    () => give(invader, ids.mercenary).instanceId);
  const invasion = commitInvasion(state, invader.id, landing, entrant.instanceId, cardsById, discards);
  assert(invasion.ok, invasion.reason);
  equip(game, random);
  return state.combatEncounter;
}

function equip({ state, invader, defender, invaderItem, defenderItem }, random) {
  for (const [participant, item] of [[invader, invaderItem], [defender, defenderItem]]) {
    const result = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, random);
    assert(result.ok, result.reason);
  }
}

function finish(game, settings = options) {
  const { state } = game;
  const result = completeInvasion(state, state.combatEncounter, settings);
  assert(result.ok, result.reason);
  return result;
}

function settled(game, settings = options) {
  const { state } = game;
  const encounter = state.combatEncounter;
  const { awaitingChoice, awaitingDiscard } = finish(game, settings);
  assert(!awaitingChoice && !awaitingDiscard);
  assert.equal(completeInvasion(state, encounter, settings).ok, false);
  assert.equal(state.battleHistory.length, 1);
  return state.combatResult;
}

function assertBoardReplacement(result, role, original, targetId) {
  const [event, ...extra] = events(result.record, 'death_replacement');
  assert.equal(extra.length, 0);
  assert(event);
  const { replacement, defeated } = event;
  assert.deepEqual([event.role, defeated.instanceId, defeated.permanentCardId], [role, original.instanceId, original.cardId]);
  assert.notEqual(replacement.instanceId, original.instanceId);
  assert.deepEqual([replacement.cardId, stats(replacement)], [targetId, stats(cardsById[targetId])]);
  assert.deepEqual([result.fight[role].instanceId, result.fight[role].equipment, result.fight[role].combatStatus ?? null],
    [replacement.instanceId, null, null]);
  return event;
}

for (const actor of ['player', 'rival']) {
  for (const [defenderId, replacementId, gearId] of [
    [ids.ancientBones, ids.thunderLizard, ids.ironDagger],
    [ids.ratBones, ids.rat, undefined],
  ]) {
    test(`${actor} confirms ${defenderId} before fresh revival, then pays the surviving defender's toll`, () => {
      const game = setup(actor, { defenderId, invaderItemId: gearId, defenderStats: { attack: 13, health: 24, maxHealth: 75 } });
      const { state, tile, defender, invader, defending, entrant } = game;
      const initialLevel = tile.level, defenderCash = defender.crystals;
      status(state, 'death-sentence', ids.deathSentence, spaceId, actor);
      status(state, 'bounty', ids.bounty, actor, actor);
      assert.equal(landingToll(state, actor, spaceId), 0);
      commit(game);
      const invaderCash = invader.crystals;
      const result = settled(game);
      const replacement = assertBoardReplacement(result, 'defender', defending, replacementId);
      assert.equal(replacement.source.kind, 'creature');
      assert.equal(replacement.source.instanceId, defending.instanceId);
      assert.equal(replacement.clearedStatusId, 'death-sentence');
      assert.equal(result.fight.strikes.length, 1);
      assert.equal(events(result.record, 'death_sentence').length, 0);
      const [death] = state.destructionHistory;
      assert.equal(death.instance, defending);
      assert.deepEqual(death.previousStats, { attack: 13, health: 24, maxHealth: 75 });
      assert.equal(death.source.instanceId, entrant.instanceId);
      assert.equal(state.destructionCount, 1);
      assert.deepEqual(result.record.events.filter(event =>
        ['death_checkpoint', 'timed_bounty', 'death_replacement', 'settlement', 'landing_toll'].includes(event.type))
        .map(event => event.type), ['death_checkpoint', 'timed_bounty', 'death_replacement', 'settlement', 'landing_toll']);
      assert.equal(tile.level, initialLevel);
      assert.equal(tile.owner, defender.id);
      assert.equal(tile.status, undefined);
      assert.deepEqual(tile.creature, { instance: { cardId: replacementId, instanceId: replacement.replacement.instanceId },
        ...stats(cardsById[replacementId]) });
      const toll = landingToll(state, actor, spaceId);
      assert(toll > 0);
      assert.equal(result.outcome, 'retreat');
      assert.equal(result.toll, toll);
      assert.equal(invader.crystals, invaderCash + 200 - toll);
      assert.equal(defender.crystals, defenderCash + toll);
      assert.equal(endTurn(state, actor, options).ok, false);
      assert(acknowledgeCombat(state, result));
      assert(!acknowledgeCombat(state, result));
    });
  }

  for (const full of [false, true]) {
    test(`${actor}'s off-turn Ashbird opponent returns a fresh copy to ${full ? 'spent when full' : 'hand with room'}`, () => {
      const game = setup(actor, { defenderId: ids.ashbird, defenderStats: { attack: 51, health: 17, maxHealth: 88 } });
      const { state, tile, defender, defending, invader } = game;
      defender.hand = expandRecipe({ [ids.rat]: full ? HAND_LIMIT : HAND_LIMIT - 1 });
      const priorHand = defender.hand.slice();
      commit(game);
      const wallet = invader.crystals;
      const result = settled(game);
      const [event] = events(result.record, 'defeat_hand_return');
      assert.deepEqual([event.role, event.controller, event.source.cardId, event.defeated.instanceId],
        ['defender', defender.id, ids.ashbird, defending.instanceId]);
      assert.equal(event.replacement.cardId, ids.ashbird);
      assert.notEqual(event.replacement.instanceId, defending.instanceId);
      assert.deepEqual(stats(event.replacement), stats(cardsById[ids.ashbird]));
      assert.equal(event.to, full ? 'spent' : 'hand');
      const fresh = { cardId: ids.ashbird, instanceId: event.replacement.instanceId };
      assert.deepEqual(defender.hand, full ? priorHand : [...priorHand, fresh]);
      assert.deepEqual(defender.spent, full ? [fresh] : []);
      assert.equal(state.pendingDiscard, null);
      assert.equal(state.destructionHistory[0].instance, defending);
      assert.equal(state.destructionCount, 1);
      assert.deepEqual([result.outcome, tile.owner, tile.level, result.toll, invader.crystals],
        ['captured', actor, 3, null, wallet]);
    });
  }

  for (const defenderId of [ids.ancientBones, ids.ratBones, ids.ashbird]) {
    test(`${actor}'s opponent uses the paid Bone Brooch before ${defenderId}'s innate effect`, () => {
      const game = setup(actor, { defenderId, defenderItemId: ids.boneBrooch, defenderStats: { health: 20 } });
      const { state, defender, defending, defenderItem, invader } = game;
      const wallet = defender.crystals;
      commit(game);
      const result = settled(game);
      const event = assertBoardReplacement(result, 'defender', defending, ids.skeleton);
      assert.deepEqual(event.source, { kind: 'equipment', ...defenderItem });
      assert.equal(events(result.record, 'defeat_hand_return').length, 0);
      assert.deepEqual(defender.hand, []);
      assert.deepEqual(defender.spent, [defenderItem]);
      assert.equal(defender.crystals, wallet - cardsById[ids.boneBrooch].costCrystals + result.toll);
      assert.equal(result.equipmentConsumptions.filter(item => item.instanceId === defenderItem.instanceId).length, 1);
      assert.equal(result.equipmentConsumptions.find(item => item.instanceId === defenderItem.instanceId).reason, 'revival');
      assert.equal(state.destructionCount, 1);
      assert.equal(result.toll, landingToll(state, invader.id, spaceId));
    });
  }

  test(`${actor}'s revived invader returns the new permanent definition when the defender holds`, () => {
    const game = setup(actor, { invaderId: ids.ashbird, invaderItemId: ids.boneBrooch, defenderId: ids.mercenary,
      defenderStats: { attack: 40, health: 50, maxHealth: 50 } });
    const { state, invader, defender, entrant, invaderItem, tile } = game;
    commit(game);
    const result = settled(game);
    const event = assertBoardReplacement(result, 'invader', entrant, ids.skeleton);
    assert.deepEqual([result.outcome, result.returned, tile.owner, tile.level], ['retreat', 'hand', defender.id, 3]);
    assert.deepEqual(result.returnedCopy, { fromInstanceId: event.replacement.instanceId,
      ...invader.hand[0] });
    assert.equal(invader.hand[0].cardId, ids.skeleton);
    assert.notEqual(invader.hand[0].instanceId, event.replacement.instanceId);
    assert.deepEqual(invader.spent, [invaderItem]);
    assert.equal(result.fight.strikes.length, 2);
    assert.equal(state.destructionHistory[0].instance, entrant);
  });
}

test('A full simultaneous Doom Gem batch confirms both deaths before the ordered replacements', () => {
  const game = setup('player', { invaderId: ids.ashbird, invaderItemId: ids.doomGem,
    defenderStats: { attack: 15, health: 80, maxHealth: 80 } });
  const { state, entrant, defending, invader, defender, tile } = game;
  status(state, 'bounty', ids.bounty, invader.id, invader.id);
  commit(game);
  const result = settled(game);
  assert.deepEqual(result.record.events.filter(event => ['death_checkpoint', 'defeat_hand_return', 'death_replacement'].includes(event.type))
    .map(({ type, role }) => [type, role]), [
    ['death_checkpoint', 'invader'], ['death_checkpoint', 'defender'],
    ['defeat_hand_return', 'invader'], ['death_replacement', 'defender'],
  ]);
  assert.deepEqual(state.destructionHistory.map(death => death.instance), [entrant, defending]);
  assert.deepEqual(events(result.record, 'timed_bounty').map(event => event.instanceId), [defending.instanceId]);
  assert.equal(invader.hand[0].cardId, ids.ashbird);
  assert.deepEqual([result.outcome, tile.owner, tile.level, tile.creature.instance.cardId], ['defended', defender.id, 3, ids.rat]);
});

test('Burst Balloon resolves its victory self-destruction before the newly dead opponent revives', () => {
  const game = setup('rival', { invaderId: ids.ashbird, invaderItemId: ids.boneBrooch, defenderId: ids.burst,
    defenderStats: { attack: 40, health: 50, maxHealth: 50 } });
  const { state, entrant, defending, tile, invader, defender } = game;
  status(state, 'bounty', ids.bounty, defender.id, defender.id);
  commit(game);
  const result = settled(game);
  const replacement = assertBoardReplacement(result, 'invader', entrant, ids.skeleton);
  assert.deepEqual(result.record.events.filter(event => ['death_checkpoint', 'victory_effect', 'death_replacement'].includes(event.type))
    .map(({ type, role }) => [type, role]), [
    ['death_checkpoint', 'invader'], ['victory_effect', 'defender'], ['death_checkpoint', 'defender'], ['death_replacement', 'invader'],
  ]);
  assert.deepEqual(state.destructionHistory.map(death => death.instance), [entrant, defending]);
  assert.deepEqual(events(result.record, 'timed_bounty').map(event => event.instanceId), [entrant.instanceId]);
  assert.deepEqual([result.outcome, tile.owner, tile.level, tile.creature.instance.instanceId, result.toll],
    ['captured', invader.id, 3, replacement.replacement.instanceId, null]);
  assert.equal(state.quickAction, null);
});

test('An existing creature defeat effect and its nested death finish before an equipped replacement', () => {
  const game = setup('player', { invaderId: ids.rat, invaderItemId: ids.ironDagger,
    defenderId: ids.sulfurWisp, defenderItemId: ids.boneBrooch });
  const { state, entrant, defending, defender, tile } = game;
  commit(game);
  const result = settled(game);
  assertBoardReplacement(result, 'defender', defending, ids.skeleton);
  assert.deepEqual(result.record.events.filter(event => ['death_checkpoint', 'defeat_effect', 'death_replacement'].includes(event.type))
    .map(({ type, role }) => [type, role]), [
    ['death_checkpoint', 'defender'], ['defeat_effect', 'defender'], ['death_checkpoint', 'invader'], ['death_replacement', 'defender'],
  ]);
  assert.deepEqual(state.destructionHistory.map(death => death.instance), [defending, entrant]);
  assert.equal(state.destructionHistory[1].source.cardId, ids.sulfurWisp);
  assert.deepEqual([result.outcome, tile.owner, tile.level, result.fight.strikes.length], ['defended', defender.id, 3, 1]);
});

test('Oracle draws before Gravestone refills, while the other side still receives its ordered replacement', () => {
  const game = setup('rival', { invaderId: ids.ashbird, invaderItemId: ids.doomGem, defenderId: ids.oracle,
    defenderItemId: ids.gravestone, defenderStats: { attack: 15, health: 80, maxHealth: 80 }, terrain: 'Earth' });
  const { defender, invader, state, entrant, defending } = game;
  const draws = expandRecipe({ [ids.rat]: HAND_LIMIT });
  defender.drawPile = draws.slice();
  commit(game);
  const result = settled(game);
  assert.deepEqual(result.record.events.filter(event => ['death_checkpoint', 'defeat_effect', 'defeat_hand_return'].includes(event.type))
    .map(({ type, role, sourceCardId, count }) => [type, role, sourceCardId, count]), [
    ['death_checkpoint', 'invader', undefined, undefined], ['death_checkpoint', 'defender', undefined, undefined],
    ['defeat_effect', 'defender', ids.oracle, 1], ['defeat_effect', 'defender', ids.gravestone, HAND_LIMIT - 1],
    ['defeat_hand_return', 'invader', undefined, undefined],
  ]);
  assert.equal(defender.hand.length, HAND_LIMIT);
  assert.equal(state.pendingDiscard, null);
  assert.deepEqual(state.destructionHistory.map(death => death.instance), [entrant, defending]);
  assert.equal(invader.hand[0].cardId, ids.ashbird);
  assert.equal(result.outcome, 'vacant');
});

test('Off-turn Oracle overflow resumes once and keeps its paid revival', () => {
  const game = setup('player', { defenderId: ids.oracle, defenderItemId: ids.boneBrooch, terrain: 'Earth' });
  const { state, defender, tile, defending } = game;
  defender.hand.push(...expandRecipe({ [ids.rat]: HAND_LIMIT }));
  const drawn = copy(ids.mercenary);
  defender.drawPile = [drawn];
  commit(game);
  const encounter = state.combatEncounter;
  assert(finish(game).awaitingDiscard);
  assert.equal(state.pendingDiscard.actor, defender.id);
  assert.equal(tile.creature.instance, defending);
  assert.equal(state.battleHistory.length, 0);
  assert.equal(completeInvasion(state, encounter, options).ok, false);
  const discard = discardCard(state, defender.id, drawn.instanceId, drawn.instanceId);
  assert(discard.ok, discard.reason);
  const result = settled(game);
  assertBoardReplacement(result, 'defender', defending, ids.skeleton);
  assert.equal(state.destructionCount, 1);
  assert.equal(events(result.record, 'defeat_effect').length, 1);
  assert.equal(defender.spent.filter(card => card === drawn).length, 1);
  assert.equal(defender.spent.filter(card => card === game.defenderItem).length, 1);
});

test('Scrap Imp destroys Bone Brooch before the defeat boundary and Ashbird regains its innate return', () => {
  const game = setup('player', { invaderId: ids.scrapImp, invaderItemId: ids.ironDagger,
    defenderId: ids.ashbird, defenderItemId: ids.boneBrooch });
  const { defender, defenderItem, defending } = game;
  const wallet = defender.crystals;
  commit(game);
  const result = settled(game);
  assert.equal(events(result.record, 'death_replacement').length, 0);
  assert.deepEqual(events(result.record, 'equipment_conflict').map(event =>
    [event.operation, event.outcome, event.equipment.instanceId]), [['destroy', 'destroyed', defenderItem.instanceId]]);
  assert.equal(events(result.record, 'defeat_hand_return')[0].source.instanceId, defending.instanceId);
  assert.deepEqual(defender.spent, [defenderItem]);
  assert.equal(defender.crystals, wallet - 60);
  assert.deepEqual(result.equipmentConsumptions.filter(item => item.cardId === ids.boneBrooch).map(item => item.reason), ['destroyed']);
});

for (const [transfer, scenario, revivedRole] of [
  ['steal', { invaderId: ids.pickpocket, defenderId: ids.mercenary, defenderItemId: ids.boneBrooch,
    defenderStats: { attack: 100, health: 70, maxHealth: 70 } }, 'invader'],
  ['gift', { invaderId: ids.giftImp, invaderItemId: ids.boneBrooch, defenderId: ids.mercenary, defenderItemId: ids.doomGem,
    defenderStats: { health: 10 } }, 'defender'],
]) {
  test(`A ${transfer} transfers Bone Brooch eligibility and consumption to its current wearer`, () => {
    const game = setup('rival', scenario);
    const { invader, defender, entrant, defending, invaderItem, defenderItem } = game;
    const originalWearer = revivedRole === 'invader' ? defender : invader;
    const expectedWearer = revivedRole === 'invader' ? invader : defender;
    const brooch = revivedRole === 'invader' ? defenderItem : invaderItem;
    commit(game);
    const result = settled(game);
    const revived = assertBoardReplacement(result, revivedRole, revivedRole === 'invader' ? entrant : defending, ids.skeleton);
    assert.equal(revived.controller, expectedWearer.id);
    assert.equal(revived.source.instanceId, brooch.instanceId);
    const [event] = events(result.record, 'equipment_conflict');
    assert.deepEqual([event.operation, event.outcome, event.equipment.instanceId], [transfer, 'transferred', brooch.instanceId]);
    if (transfer === 'gift') assert.equal(event.displaced.instanceId, defenderItem.instanceId);
    assert(!originalWearer.spent.includes(brooch));
    assert.equal(expectedWearer.spent.filter(item => item === brooch).length, 1);
    const [consumed] = result.equipmentConsumptions.filter(item => item.instanceId === brooch.instanceId);
    assert.deepEqual([consumed.controller, consumed.reason], [expectedWearer.id, 'revival']);
    assert.deepEqual(events(result.record, 'equipment_reveal')[0].equipmentCommitments.filter(item => item.instanceId === brooch.instanceId)
      .map(item => [item.controller, item.cost]), [[originalWearer.id, 60]]);
  });
}

test('A displaced Bone Brooch stays spent and cannot override the current wearer’s innate return', () => {
  const game = setup('player', { invaderId: ids.giftImp, invaderItemId: ids.doomGem,
    defenderId: ids.ashbird, defenderItemId: ids.boneBrooch, defenderStats: { health: 10 } });
  const { defending, defender, defenderItem } = game;
  commit(game);
  const result = settled(game);
  const [event] = events(result.record, 'equipment_conflict');
  assert.equal(event.displaced.instanceId, defenderItem.instanceId);
  assert.equal(events(result.record, 'death_replacement').length, 0);
  assert.equal(events(result.record, 'defeat_hand_return')[0].defeated.instanceId, defending.instanceId);
  assert.equal(defender.spent.filter(item => item === defenderItem).length, 1);
  assert.equal(result.equipmentConsumptions.find(item => item.instanceId === defenderItem.instanceId).reason, 'displaced');
});

for (const [statusId, source, equipBrooch, expected] of [
  ['paralysis', ids.webSpider, false, null],
  ['paralysis', ids.webSpider, true, ids.skeleton],
  ['bare-knuckles', ids.bareKnuckles, true, null],
]) {
  test(`${statusId} gates ${equipBrooch ? 'equipped' : 'innate'} replacement at confirmed death`, () => {
    const paralysisHit = statusId === 'paralysis' && equipBrooch;
    const game = setup('player', { invaderId: paralysisHit ? ids.webSpider : ids.mercenary,
      defenderItemId: equipBrooch ? ids.boneBrooch : undefined });
    const { state, invader, defending, defender, defenderItem } = game;
    if (!paralysisHit) status(state, statusId, source, spaceId, invader.id);
    status(state, 'bounty', ids.bounty, invader.id, invader.id);
    commit(game);
    const result = settled(game);
    if (expected) assert.equal(assertBoardReplacement(result, 'defender', defending, expected).clearedStatusId, statusId);
    else assert.equal(events(result.record, 'death_replacement').length, 0);
    assert.equal(state.destructionHistory[0].instance, defending);
    assert.equal(events(result.record, 'timed_bounty').length, statusId === 'bare-knuckles' ? 0 : 1);
    assert.equal(result.outcome, expected ? 'retreat' : 'captured');
    assert.equal(defender.spent.filter(item => item === defenderItem).length, Number(equipBrooch));
  });
}

test('Poison can confirm a defeat, consumes no old status on revival and does not trigger a second checkpoint', () => {
  const game = setup('rival', { invaderId: ids.ashbird, defenderId: ids.ancientBones, defenderStats: { health: 42 } });
  const { state, defending, invader, tile } = game;
  status(state, 'poison', 'card_422', spaceId, invader.id);
  commit(game);
  const result = settled(game);
  const replacement = assertBoardReplacement(result, 'defender', defending, ids.thunderLizard);
  assert.equal(replacement.clearedStatusId, 'poison');
  assert.equal(events(result.record, 'poison').length, 1);
  assert.equal(state.destructionCount, 1);
  assert.equal(state.destructionHistory[0].source.kind, 'status');
  assert.equal(tile.status, undefined);
});

test('A reflected original defeat and a later Fire Lily defeat earn distinct Timed Bounties, without a second revival', () => {
  const game = setup('player', { invaderId: ids.ashbird, invaderItemId: ids.boneBrooch, defenderId: ids.fireLily,
    defenderStats: { attack: 0 } });
  const { state, defender, entrant, invaderItem } = game;
  status(state, 'mirror-ward', ids.mirrorWard, spaceId, defender.id);
  status(state, 'bounty', ids.bounty, defender.id, defender.id);
  commit(game);
  const wallet = defender.crystals;
  const result = settled(game);
  const event = assertBoardReplacement(result, 'invader', entrant, ids.skeleton);
  assert.deepEqual(result.fight.strikes.map(({ role, dealt }) => [role, dealt]), [['invader', 0], ['defender', 0]]);
  assert.equal(result.fight.invader.alive, false);
  assert.equal(events(result.record, 'defeat_hand_return').length, 0);
  assert.deepEqual(state.destructionHistory.map(death => [death.instance.instanceId, death.source.actor, death.source.kind]), [
    [entrant.instanceId, defender.id, 'combat-reflection'],
    [event.replacement.instanceId, defender.id, 'combat-follow-up'],
  ]);
  assert.deepEqual(events(result.record, 'timed_bounty').map(event => event.instanceId),
    [entrant.instanceId, event.replacement.instanceId]);
  assert.equal(defender.crystals, wallet + result.toll + 400);
  assert.equal(game.invader.spent.filter(item => item === invaderItem).length, 1);
});

test('A later Doom Gem destroys the revived defender and leaves ownership vacant at final settlement', () => {
  const game = setup('player', { invaderId: ids.rat, invaderItemId: ids.doomGem,
    defenderStats: { attack: 25, health: 15, maxHealth: 30 }, level: 5 });
  const { state, tile, entrant, defending, invader } = game;
  status(state, 'bounty', ids.bounty, invader.id, invader.id);
  commit(game);
  const result = settled(game);
  const event = assertBoardReplacement(result, 'defender', defending, ids.rat);
  assert.deepEqual(state.destructionHistory.map(death => death.instance.instanceId),
    [defending.instanceId, entrant.instanceId, event.replacement.instanceId]);
  assert.equal(state.destructionHistory.at(-1).source.cardId, ids.doomGem);
  assert.deepEqual([result.outcome, tile.owner, tile.level, tile.creature, result.toll], ['vacant', null, 1, null, null]);
  assert.deepEqual(events(result.record, 'timed_bounty').map(event => event.instanceId),
    [defending.instanceId, event.replacement.instanceId]);
});

test('Copycat can acquire Ashbird defeat return, while the fresh card and destruction keep Copycat’s permanent definition', () => {
  const game = setup('player', { invaderId: ids.copycat, defenderId: ids.ashbird,
    defenderStats: { attack: 50, health: 70, maxHealth: 70 } });
  const { state, invader, entrant } = game;
  commit(game);
  const result = settled(game);
  const [event] = events(result.record, 'defeat_hand_return');
  assert.deepEqual([event.source.cardId, event.defeated.cardId, event.defeated.permanentCardId, event.replacement.cardId],
    [ids.ashbird, ids.ashbird, ids.copycat, ids.copycat]);
  assert.deepEqual([event.defeated.instanceId, state.destructionHistory[0].instance], [entrant.instanceId, entrant]);
  assert.deepEqual(invader.hand, [{ cardId: ids.copycat, instanceId: event.replacement.instanceId }]);
});

test('Copycat acquires the Bones board replacement without replacing the permanent death record', () => {
  const game = setup('rival', { invaderId: ids.copycat, defenderId: ids.ancientBones,
    defenderStats: { attack: 60, health: 70, maxHealth: 70 } });
  const { state, invader, entrant } = game;
  commit(game);
  const result = settled(game);
  const event = assertBoardReplacement(result, 'invader', entrant, ids.thunderLizard);
  assert.equal(event.source.cardId, ids.ancientBones);
  assert.equal(event.defeated.cardId, ids.ancientBones);
  assert.equal(state.destructionHistory[0].instance, entrant);
  assert.equal(invader.hand[0].cardId, ids.thunderLizard);
});

for (const withBrooch of [false, true]) {
  test(`A permanent Hit transformation retires outdated Bones ability${withBrooch ? ' and keeps eligible equipment' : ''}`, () => {
    const game = setup('rival', { invaderId: ids.gorgon, invaderItemId: ids.siegeHorn,
      defenderItemId: withBrooch ? ids.boneBrooch : undefined });
    const { state, defending } = game;
    commit(game);
    const result = settled(game);
    const [change] = events(result.record, 'permanent_transformation');
    assert.equal(change.toCardId, ids.stoneFigure);
    const [death] = state.destructionHistory;
    assert.deepEqual([death.cardId, death.instance.instanceId, death.source.cardId],
      [ids.stoneFigure, defending.instanceId, ids.siegeHorn]);
    if (withBrooch) {
      const event = assertBoardReplacement(result, 'defender', { ...defending, cardId: ids.stoneFigure }, ids.skeleton);
      assert.equal(event.source.cardId, ids.boneBrooch);
    } else {
      assert.equal(events(result.record, 'death_replacement').length, 0);
      assert.equal(result.outcome, 'captured');
    }
  });
}

test('A normal movement invasion can revive the defender without creating a landing toll', () => {
  const game = setup('rival');
  const { state, tile, invader, defender, defending } = game;
  const origin = spaceId + 1;
  occupy(state, origin, invader.id, ids.mercenary, 'Water');
  Object.assign(state, { phase: PHASES.LANDING, commandSpaces: [origin], lastLanding: null });
  invader.position = origin;
  const wallet = invader.crystals;
  const started = executeTerritoryCommand(state, invader.id, { kind: 'move', spaceId: origin, target: spaceId }, cardsById);
  assert(started.ok, started.reason);
  equip(game, rng);
  const result = settled(game);
  assertBoardReplacement(result, 'defender', defending, ids.rat);
  assert.deepEqual([tile.owner, tile.level, result.outcome, result.toll], [defender.id, 3, 'retreat', null]);
  assert.equal(state.tollObligation, null);
  assert.equal(invader.crystals, wallet);
});

for (const [defenderId, spellId] of [[ids.ancientBones, ids.nullRay], [ids.ashbird, ids.forceBolt]]) {
  test(`Spell destruction of ${defenderId} does not trigger a combat replacement`, () => {
    const game = setup('player', { defenderId, defenderStats: { health: 15 } });
    const { state, tile, invader, defender, defending } = game;
    Object.assign(state, { phase: PHASES.SPELL, hasRolled: false });
    const spell = give(invader, spellId);
    const result = commitSpell(state, invader.id, spell.instanceId, spaceId, cardsById);
    assert(result.ok, result.reason);
    assert.equal(state.destructionHistory[0].instance, defending);
    assert.deepEqual([tile.owner, tile.creature, tile.level], [null, null, 1]);
    assert.deepEqual(defender.hand, []);
    assert.deepEqual(state.battleHistory, []);
  });
}

test('Twin Batons gives the original attacker two distinct strikes across a revival', () => {
  const game = setup('player', { invaderItemId: ids.twinBatons });
  const { state, tile, defending, invader, entrant } = game;
  status(state, 'bounty', ids.bounty, invader.id, invader.id);
  commit(game);
  const result = settled(game);
  const event = assertBoardReplacement(result, 'defender', defending, ids.rat);
  const sequence = result.record.events.filter(event =>
    ['strike', 'death_checkpoint', 'death_replacement', 'timed_bounty'].includes(event.type));
  assert.deepEqual(sequence.map(event => event.type),
    ['strike', 'death_checkpoint', 'timed_bounty', 'death_replacement', 'strike', 'death_checkpoint', 'timed_bounty']);
  assert.deepEqual(result.fight.strikes.map(strike => [strike.role, strike.attempt]), [['invader', 1], ['invader', 2]]);
  assert.deepEqual(state.destructionHistory.map(death => [death.instance.instanceId, death.source.attempt]),
    [[defending.instanceId, 1], [event.replacement.instanceId, 2]]);
  assert.deepEqual(events(result.record, 'timed_bounty').map(event => event.instanceId),
    [defending.instanceId, event.replacement.instanceId]);
  assert.deepEqual([result.outcome, tile.owner, tile.level, tile.creature.instance, result.toll],
    ['captured', invader.id, 3, entrant, null]);
});

test('Both mandatory victory choices use the defeated affinity before paid revival and frozen toll settlement', () => {
  const game = setup('player', { invaderId: ids.flock, invaderItemId: ids.boneBrooch,
    defenderId: ids.rakshasa, defenderItemId: ids.tithePike, defenderStats: { attack: 50, health: 100, maxHealth: 100 },
    level: 2, invaderWallet: cardsById[ids.flock].costCrystals + cardsById[ids.boneBrooch].costCrystals });
  const { state, invader, defender, tile, entrant, invaderItem } = game;
  Object.assign(invader.shares, { Fire: 20, Water: 20, Earth: 1 });
  const encounter = commit(game);
  const toll = landingToll(state, invader.id, spaceId);
  const defenderWallet = defender.crystals;
  const poison = makeStatus('poison', 'card_422', spaceId, defender.id, state);
  const preChoicePrice = deriveShareMarket(state).Water.price;
  // A moving creature can take Poison in combat after a paid defense. Isolate the two effects in the prepared frame.
  state.combatEncounter = { ...encounter, cardDefinitions: encounter.cardDefinitions,
    invader: { ...encounter.invader, exposedBaseHealth: 10, combatStatus: poison,
      paidImmunity: { costPerPoint: 2, source: { name: 'Paid protection fixture', cardId: 'card_450', controller: invader.id } } } };
  assert(finish(game).awaitingChoice);
  const rakshasa = state.combatChoice;
  assert.equal(rakshasa.sourceCardId, ids.rakshasa);
  assert.equal(rakshasa.controller, defender.id);
  assert.deepEqual([rakshasa.defeated.instanceId, rakshasa.defeated.permanentCardId, rakshasa.defeated.affinities],
    [entrant.instanceId, ids.flock, ['Water', 'Air']]);
  assert.equal(state.destructionCount, 1);
  assert.equal(tile.level, 2);
  assert.equal(tile.owner, defender.id);
  assert.equal(events(rakshasa.record, 'death_replacement').length, 0);
  assert.equal(commitCombatChoice(state, invader.id, rakshasa.id, 'Water').ok, false);
  assert(commitCombatChoice(state, defender.id, rakshasa.id, 'Water').awaitingChoice);
  const pike = state.combatChoice;
  assert.equal(pike.sourceCardId, ids.tithePike);
  assert.deepEqual(pike.defeated, rakshasa.defeated);
  assert.equal(events(pike.record, 'death_replacement').length, 0);
  assert.equal(commitCombatChoice(state, defender.id, rakshasa.id, 'Water').ok, false);
  assert(commitCombatChoice(state, defender.id, pike.id, 'Water').blocked);
  const result = state.combatResult;
  assertBoardReplacement(result, 'invader', entrant, ids.skeleton);
  assert.deepEqual(result.record.events.filter(event =>
    ['death_checkpoint', 'victory_effect', 'death_replacement', 'settlement', 'landing_toll'].includes(event.type))
    .map(event => event.type), ['death_checkpoint', 'victory_effect', 'victory_effect', 'death_replacement', 'settlement', 'landing_toll']);
  assert.deepEqual([result.outcome, result.toll, state.destructionCount, state.battleHistory.length], ['retreat', toll, 1, 1]);
  assert.deepEqual([state.tollObligation.kind, state.tollObligation.amount], ['combat-immunity', 140]);
  assert.deepEqual(state.pendingObligations.map(obligation => [obligation.kind, obligation.amount]), [['toll', toll]]);
  assert.equal(invader.spent.filter(item => item === invaderItem).length, 1);
  assert.equal(invader.hand[0].cardId, ids.skeleton);
  assert.equal(previewDebtShareSale(state, invader.id, 'Water', 10).ok, false);
  assert(acknowledgeCombat(state, result));
  const sale = previewDebtShareSale(state, invader.id, 'Water', 10);
  assert(sale.ok, sale.reason);
  assert.equal(sale.price, Math.floor(preChoicePrice / 2));
  assert(liquidateShares(state, invader.id, sale, options).ok);
  assert.equal(state.tollObligation.amount, 140);
  assert.equal(state.tollObligation.remaining, 140 - sale.proceeds);
  const finalSale = previewDebtShareSale(state, invader.id, 'Fire', 20);
  assert(finalSale.ok, finalSale.reason);
  assert(liquidateShares(state, invader.id, finalSale, options).ok);
  assert.equal(defender.crystals, defenderWallet + toll);
  assert.deepEqual([state.tollObligation.kind, state.tollObligation.status, state.tollObligation.remaining], ['toll', 'paid', 0]);
  assert.equal(state.battleHistory.length, 1);
});

for (const assisted of [ids.ancientBones, ids.ratBones, ids.ashbird]) {
  test(`A ${assisted} Creature assist contributes equipment stats without its own defeat ability`, () => {
    const game = setup('rival', { invaderId: ids.siegeHorse, invaderItemId: assisted, defenderId: ids.mercenary,
      defenderStats: { attack: 100, health: 100, maxHealth: 100 } });
    const { state, invader, entrant, invaderItem } = game;
    const encounter = commit(game);
    assert.equal(encounter.invader.equipment.assist, true);
    const result = settled(game);
    assert.deepEqual([result.outcome, events(result.record, 'death_replacement'), events(result.record, 'defeat_hand_return')],
      ['defended', [], []]);
    assert.deepEqual(state.destructionHistory.map(death => death.instance), [entrant]);
    assert.deepEqual(invader.hand, []);
    assert.deepEqual(invader.spent, [invaderItem]);
  });
}

for (const locked of [false, true]) {
  test(`A reserved land level ${locked ? 'obeys Land Lock' : 'changes before revival'} and sets the final toll`, () => {
    const game = setup('rival', { defenderId: ids.quakeBeast, defenderStats: { health: 15 }, defenderItemId: ids.boneBrooch });
    const { state, invader, defender, tile, defending } = game;
    if (locked) status(state, 'land-lock', 'card_351', 'land-lock', defender.id);
    commit(game);
    const result = settled(game);
    assertBoardReplacement(result, 'defender', defending, ids.skeleton);
    const [quake] = events(result.record, 'defeat_effect');
    assert.deepEqual([quake.sourceCardId, quake.effect, quake.from, quake.to], [ids.quakeBeast, 'territory-level', 3, locked ? 3 : 2]);
    if (locked) assert.match(quake.reason, /Land Lock/);
    assert.deepEqual(result.record.events.filter(event =>
      ['death_checkpoint', 'defeat_effect', 'death_replacement', 'settlement', 'landing_toll'].includes(event.type))
      .map(event => event.type), ['death_checkpoint', 'defeat_effect', 'death_replacement', 'settlement', 'landing_toll']);
    assert.deepEqual([tile.owner, tile.level, result.toll], [defender.id, locked ? 3 : 2, landingToll(state, invader.id, spaceId)]);
  });
}

test('A later checkpoint with Burst Balloon confirms the destruction of an existing revival as a new death', () => {
  function fighter(cardId, controller) {
    const { name: cardName, attack, health, maxHealth, element } = cardsById[cardId];
    const instance = copy(cardId);
    return { instance, cardId, cardName, instanceId: instance.instanceId, controller, affinities: [element],
      permanentAttack: attack, permanentMaxHealth: maxHealth, exposedBaseHealth: health, alive: true };
  }

  const fighters = { invader: fighter(ids.mercenary, 'player'), defender: fighter(ids.ratBones, 'rival') };
  const original = fighters.defender.instance;
  const replacements = [];
  const history = [];
  const context = { fighters, encounter: { cardDefinitions: cardsById }, effectSuppressed: () => false,
    explicitlyDestroyed: role => checkpoints.explicitlyDestroyed(role),
    defeat: (role, source) => checkpoints.stage(role, source, undefined, true),
    emit: ({ type, sourceCardId }) => history.push([type, sourceCardId]),
  };
  const checkpoints = combatDeathCheckpoints(fighters, fighter => ({
    attack: fighter.permanentAttack, health: fighter.exposedBaseHealth, maxHealth: fighter.permanentMaxHealth,
  }), {
    onDeath: record => history.push(['death', record.instance.instanceId]),
    onDefeat: role => resolveDefeatEffects(fighters, role, context),
    *onVictory(role) { resolveVictoryEffects(fighters, role, context); },
    quoteReplacement: (role, defeated) => quoteDefeatReplacement(context, role, defeated),
    onReplacement(role, _defeated, { definition }) {
      const instance = copy(definition.id);
      fighters[role] = revivedFighter(fighters[role], instance, definition, replacementSnapshot(instance, definition));
      replacements.push(instance);
      history.push(['replacement', instance.instanceId]);
    },
  });
  checkpoints.stage('defender', { kind: 'combat-strike', actor: 'player' });
  Array.from(checkpoints.confirm());
  const [revived] = replacements;
  assert.equal(revived.cardId, ids.rat);

  // Seed the later checkpoint directly. It starts with the replacement already alive and the
  // other side about to lose Burst Balloon, independent of any specific earlier route to that frame.
  const burst = fighter(ids.burst, 'player');
  fighters.invader = burst;
  // A synthetic eligible slot makes the once-per-side gate observable after the nested defeat.
  fighters.defender.equipment = { instance: copy(ids.boneBrooch) };
  checkpoints.stage('invader', { kind: 'combat-end', actor: 'player' });
  Array.from(checkpoints.confirm());
  assert.deepEqual(history, [
    ['death', original.instanceId], ['replacement', revived.instanceId], ['death', burst.instanceId],
    ['defeat_effect', ids.burst], ['death', revived.instanceId],
  ]);
  assert.deepEqual(replacements, [revived]);
  assert.equal(fighters.defender.alive, false);
  assert.deepEqual(checkpoints.confirmed.at(-1).source, { kind: 'combat-follow-up', actor: 'player',
    cardId: ids.burst, instanceId: burst.instanceId });
});

test('An activated noncombat destruction keeps the Bones death and has no replacement', () => {
  const game = setup('rival', { defenderStats: { health: 8 } });
  const { state, invader, tile, defending } = game;
  const origin = 8;
  occupy(state, origin, invader.id, ids.boltTower, 'Fire');
  Object.assign(state, { phase: PHASES.LANDING, commandSpaces: [origin], lastLanding: null });
  invader.position = origin;
  const result = executeTerritoryCommand(state, invader.id, { kind: 'activate', spaceId: origin, target: spaceId }, cardsById);
  assert(result.ok, result.reason);
  const [death] = state.destructionHistory;
  assert.equal(death.instance, defending);
  assert.deepEqual([death.source.kind, death.source.cardId, tile.owner, tile.creature, tile.level],
    ['activated-ability', ids.boltTower, null, null, 1]);
  assert.deepEqual(state.battleHistory, []);
});
