import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { affinitiesOf, affinityLabel, hasAffinity, hasTerrainAffinity, matchesAnyAffinity, MULTI_TERRAIN, sameAffinities } from '../affinities.js';
import { describeLandingCombat, prepareCombat, resolveCombat, settleCombat } from '../combat.js';
import { matchingCombatPredicate, opponentAffinities, wearerAffinities } from '../combat-abilities.js';
import { deriveEconomy, ownedTerrainCount, ownedTerritoryCount } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { checkSpell, checkSummon, chooseTurnOrder, commitSpell, PHASES } from '../rules.js';
import { createInitialState } from '../state.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const earlier = validateExpansionCards(await readJson('../assets/power-crystals-expansion-a.json'));
const additions = validateExpansionCards(await readJson('../assets/power-crystals-expansion-b.json'));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary: [...earlier, ...additions] });
const PLAYER = 'player', DEFENDER = 'rival';

function give(s, actor, id) {
  const [copy] = expandRecipe({ [id]: 1 });
  s.participants[actor].hand.push(copy);
  return copy;
}

function deploy(s, spaceId, cardId, terrain, level, owner = DEFENDER) {
  const [instance] = expandRecipe({ [cardId]: 1 });
  const { attack, health, maxHealth } = cards[cardId];
  return Object.assign(s.territories[spaceId], { level, element: terrain, owner, creature: { instance, attack, health, maxHealth } });
}

function battleWithDefender(cardId, terrain, level) {
  const s = createInitialState();
  deploy(s, 1, cardId, terrain, level);
  const copy = give(s, PLAYER, 'card_245');
  return describeLandingCombat(s, { spaceId: 1, visitor: PLAYER }, copy, cards[copy.cardId], cards);
}

test('Affinity matching is an OR over both affinities, while exact-set comparisons are order-independent', () => {
  const lava = cards.card_245;
  assert.deepEqual(affinitiesOf(lava), ['Fire', 'Earth']);
  assert.equal(affinityLabel(lava), 'Fire + Earth');
  assert.deepEqual(affinitiesOf(cards.card_161), ['Earth']);
  assert.deepEqual(affinitiesOf({ affinity: 'Earth' }), ['Earth']);
  assert(hasAffinity(lava, 'Earth') && hasAffinity(lava, 'Fire'));
  assert(matchesAnyAffinity(lava, ['Earth', 'Fire']));
  assert(!matchesAnyAffinity(lava, ['Water', 'Air']));
  assert(sameAffinities(lava, { affinities: ['Earth', 'Fire'] }));
  assert(!sameAffinities(lava, cards.card_161));
  assert(sameAffinities(cards.card_16, { affinity: 'Neutral' }));
  assert(!matchesAnyAffinity(cards.card_16, ['Fire', 'Earth']));
  assert(hasTerrainAffinity(cards.card_247, MULTI_TERRAIN));
  assert(!hasTerrainAffinity(cards.card_16, MULTI_TERRAIN));
  assert(!hasTerrainAffinity(cards.card_16, 'Neutral'));
});

for (const [id, pair, other] of [
  ['card_245', ['Fire', 'Earth'], 'Water'],
  ['card_246', ['Water', 'Air'], 'Fire'],
  ['card_247', ['Water', 'Air'], 'Earth'],
]) {
  test(`${id} defends with terrain Health for each applicable affinity`, () => {
    for (const [terrain, expected] of [...pair.map(element => [element, 30]), [other, 0], [MULTI_TERRAIN, 30], ['Neutral', 0]]) {
      const battle = battleWithDefender(id, terrain, 3);
      assert.deepEqual(battle.defender.affinities, pair);
      assert.equal(battle.defender.terrainBonusHealth, expected);
      assert.equal(battle.invader.terrainBonusHealth, 0);
    }
  });
}

test('Chameleon gains terrain Health as defender on any ordinary element and still matches Neutral predicates', () => {
  for (const element of ['Air', 'Water', 'Fire', 'Earth']) {
    const { defender, invader } = battleWithDefender('card_24', element, 4);
    assert.equal(defender.terrainBonusHealth, 40);
    assert.deepEqual(defender.affinities, ['Neutral']);
    assert(matchingCombatPredicate([opponentAffinities('Neutral')], invader, defender));
    assert(!matchingCombatPredicate([opponentAffinities(element)], invader, defender));
    assert(!matchingCombatPredicate([wearerAffinities(element)], defender, invader));
  }
  assert.equal(battleWithDefender('card_24', 'Neutral', 4).defender.terrainBonusHealth, 0);
});

test('Combat and spell filters read dual affinities without duplicating one matching creature', () => {
  const s = createInitialState();
  chooseTurnOrder(s, () => 0);
  const lava = deploy(s, 2, 'card_245', 'Water', 1);
  deploy(s, 3, 'card_247', 'Earth', 1);
  const iceShard = give(s, PLAYER, 'card_378');
  assert.deepEqual(checkSpell(s, PLAYER, iceShard.instanceId, cards).targets.map(t => t.id), [2]);
  assert(commitSpell(s, PLAYER, iceShard.instanceId, 2, cards).ok);
  assert.equal(s.creatureDeaths.length, 1);
  assert.equal(lava.creature, null);
  const { defender, invader } = battleWithDefender('card_247', 'Fire', 1);
  const waterOrAir = opponentAffinities('Water', 'Air');
  assert.equal(matchingCombatPredicate([waterOrAir], invader, defender), waterOrAir);
  assert.equal(matchingCombatPredicate([opponentAffinities('Fire')], invader, defender), undefined);
});

test('Grey Cloak changes the combat affinity after terrain qualification and leaves the board card unchanged', () => {
  const s = createInitialState();
  const tile = deploy(s, 1, 'card_247', 'Air', 3);
  const original = tile.creature.instance;
  const invader = give(s, PLAYER, 'card_16');
  const cloak = give(s, DEFENDER, 'card_296');
  const battle = describeLandingCombat(s, { spaceId: 1, visitor: PLAYER }, invader, cards[invader.cardId], cards);
  const defender = checkEquipment(s.participants[DEFENDER], original.cardId, cloak.instanceId, cards).equipment;
  assert(defender);
  const encounter = prepareCombat(battle, { defender });
  assert.deepEqual(encounter.defender.affinities, ['Neutral']);
  assert.equal(encounter.defender.terrainBonusHealth, 30);
  assert.equal(encounter.defender.temporaryBonusHealth, 20);
  assert.equal(settleCombat(s, encounter, resolveCombat(encounter), 6).outcome, 'defended');
  assert.equal(tile.creature.instance, original);
  assert.deepEqual(affinitiesOf(cards[original.cardId]), ['Water', 'Air']);
  assert.equal(tile.creature.health, 40);
});

test('Prism Staff compares complete live affinity sets after the equipment form layer', () => {
  for (const [defenderId, cloak, expectedAttack] of [
    ['card_246', false, 50], ['card_112', false, 90], ['card_246', true, 90],
  ]) {
    const s = createInitialState();
    deploy(s, 1, defenderId, 'Water', 2);
    const invader = give(s, PLAYER, 'card_247');
    const staff = give(s, PLAYER, 'card_300');
    const equipment = { invader: checkEquipment(s.participants[PLAYER], invader.cardId, staff.instanceId, cards).equipment };
    assert(equipment.invader);
    if (cloak) {
      const copy = give(s, DEFENDER, 'card_296');
      equipment.defender = checkEquipment(s.participants[DEFENDER], defenderId, copy.instanceId, cards).equipment;
      assert(equipment.defender);
    }
    const battle = describeLandingCombat(s, { spaceId: 1, visitor: PLAYER }, invader, cards[invader.cardId], cards);
    const encounter = prepareCombat(battle, equipment);
    assert.equal(encounter.invader.combatAttack, expectedAttack);
    assert.equal(encounter.invader.temporaryBonusHealth, expectedAttack === 90 ? 40 : 0);
    assert.equal(encounter.defender.terrainBonusHealth, 20);
  }
});

test('Land ownership and share prices use terrain, independent of occupying creature affinities', () => {
  const s = createInitialState();
  deploy(s, 1, 'card_247', 'Fire', 2);
  deploy(s, 2, 'card_245', MULTI_TERRAIN, 2);
  deploy(s, 3, 'card_246', 'Neutral', 2);
  assert.equal(ownedTerritoryCount(s, DEFENDER), 3);
  assert.equal(ownedTerrainCount(s, DEFENDER, 'Fire'), 1);
  assert.equal(ownedTerrainCount(s, DEFENDER, 'Water'), 0);
  assert.equal(ownedTerrainCount(s, DEFENDER, 'Earth'), 0);
  assert.equal(ownedTerrainCount(s, DEFENDER, MULTI_TERRAIN), 0);
  assert.equal(ownedTerrainCount(s, DEFENDER, 'Neutral'), 0);
  const economy = deriveEconomy(s);
  assert.deepEqual(economy.participants[DEFENDER].chains, { Fire: 1, Water: 0, Earth: 0, Air: 0 });
  assert.equal(economy.market.Fire.price, 16);
  assert.equal(economy.market.Water.price, 14);
  assert.equal(economy.market.Earth.price, 14);
});

test('Dual-affinity summons require both documented ordinary lands, regardless of their occupants', () => {
  for (const [id, first, second] of [['card_245', 'Fire', 'Earth'], ['card_246', 'Water', 'Air']]) {
    const s = createInitialState();
    chooseTurnOrder(s, () => 0);
    s.phase = PHASES.LANDING;
    s.participants[PLAYER].position = 4;
    const copy = give(s, PLAYER, id);
    deploy(s, 1, 'card_16', first, 1, PLAYER);
    deploy(s, 2, id, MULTI_TERRAIN, 1, PLAYER);
    deploy(s, 3, 'card_16', second, 1, DEFENDER);
    const blocked = checkSummon(s, PLAYER, copy.instanceId, cards);
    assert(!blocked.ok);
    assert.match(blocked.reason, new RegExp(second));
    deploy(s, 3, 'card_16', second, 1, PLAYER);
    assert(checkSummon(s, PLAYER, copy.instanceId, cards).ok);
  }
});
