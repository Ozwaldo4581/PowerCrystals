import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { defenderTerrainHealth, prepareCombat, resolveCombat } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { activatedAbilityOptions, executeTerritoryCommand, PHASES, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const cards = Object.fromEntries([read('Power_Crystals_Fixed_Decks.json'),
  ...['b', 'd', 'i', 'k'].map(wave => read(`assets/power-crystals-expansion-${wave}.json`))]
  .flatMap(({ cards }) => cards.map(card => [card.id, card])));
const copy = id => expandRecipe({ [id]: 1 })[0];
const priestSpace = 2;
const landWardSpace = 8;
const untargetableSpace = 9;
const cleanSpace = 3;
const otherRole = role => role === 'invader' ? 'defender' : 'invader';
const controller = role => role === 'invader' ? 'player' : 'rival';

function occupy(state, id, owner, cardId) {
  const { attack, health, maxHealth } = cards[cardId];
  Object.assign(state.territories[id], { owner, creature: { instance: copy(cardId), attack, health, maxHealth } });
}

function placeStatus(state, id, cardId, target, actor) {
  const status = makeStatus(id, cardId, target, actor, state);
  assert(applyStatus(state, status));
  return status;
}

function fighter(role, cardId, attack = cards[cardId].attack) {
  const { name, element, affinities = [element] } = cards[cardId];
  const instance = copy(cardId);
  return { controller: controller(role), cardId, cardName: name, instanceId: instance.instanceId, instance,
    affinities, affinity: affinities.join(' + '), permanentAttack: attack, permanentCurrentHealth: 90,
    permanentMaxHealth: 90, adjacencyAttack: 0, terrainBonusHealth: 0 };
}

function haloStrike(role, wearerId, targetId) {
  const enemy = otherRole(role);
  const battle = { [role]: fighter(role, wearerId), [enemy]: fighter(enemy, targetId, 0), spaceId: 2, level: 2, terrain: 'Fire' };
  battle.defender.terrainBonusHealth = defenderTerrainHealth(battle.defender, battle.terrain, battle.level);
  const instance = copy('card_317');
  const choice = checkEquipment({ id: controller(role), hand: [instance], crystals: 80 }, wearerId, instance.instanceId, cards);
  assert(choice.ok, choice.reason);
  assert.equal(choice.equipment.cost, 80);
  const prepared = prepareCombat(battle, { [role]: choice.equipment });
  return resolveCombat(prepared, { rng: () => assert.fail('Halo Scroll spent live chance') }).strikes.find(strike => strike.role === role);
}

for (const role of ['invader', 'defender']) {
  const actor = controller(role);
  const enemy = controller(otherRole(role));

  test(`${actor} Priest cleanses for exactly 50 C with the shared targeting exceptions`, () => {
    const state = createInitialState();
    Object.assign(state, { phase: PHASES.LANDING, activeParticipant: actor, commandSpaces: [priestSpace], hasRolled: true });
    const participant = state.participants[actor];
    participant.position = priestSpace;
    participant.crystals = 49;
    occupy(state, priestSpace, actor, 'card_1');
    occupy(state, landWardSpace, enemy, 'card_16');
    occupy(state, untargetableSpace, enemy, 'card_6');
    occupy(state, cleanSpace, actor, 'card_16');
    const ward = placeStatus(state, 'land-ward', 'card_405', landWardSpace, enemy);
    const untargetableStatus = placeStatus(state, 'poison', 'card_422', untargetableSpace, enemy);
    const spellGuard = placeStatus(state, 'spell-guard', 'card_329', enemy, enemy);
    const request = target => ({ kind: 'activate', spaceId: priestSpace, target });
    assert.match(previewTerritoryCommand(state, actor, request(landWardSpace), cards).reason, /Requires 50 crystals/);
    assert.equal(executeTerritoryCommand(state, actor, request(landWardSpace), cards).ok, false);
    assert.equal(participant.crystals, 49);
    participant.crystals = 50;

    const before = JSON.stringify(state);
    assert.deepEqual(activatedAbilityOptions(state, actor, priestSpace, cards).map(({ id }) => id), [landWardSpace]);
    assert.match(previewTerritoryCommand(state, actor, request(untargetableSpace), cards).reason, /cannot be selected/);
    assert.equal(previewTerritoryCommand(state, actor, request(cleanSpace), cards).ok, false);
    const quote = previewTerritoryCommand(state, actor, request(landWardSpace), cards);
    assert.equal(quote.cost, 50);
    assert.match(quote.summary, /Remove Land Ward/);
    assert.equal(quote.after.participants[actor].wallet, 0);
    assert.equal(JSON.stringify(state), before);

    const result = executeTerritoryCommand(state, actor, request(landWardSpace), cards, { expected: quote });
    assert(result.ok, result.reason);
    assert.equal(result.sourceCardId, 'card_1');
    assert.strictEqual(result.effectResult.statusChanges[0].previousStatus, ward);
    assert.equal(participant.crystals, 0);
    assert.equal(state.territories[landWardSpace].status, undefined);
    assert.strictEqual(state.territories[untargetableSpace].status, untargetableStatus);
    assert.strictEqual((state.participants[enemy].statuses[0] ?? null), spellGuard);
    assert.equal(state.boardActionUsed, true);
    assert.equal(executeTerritoryCommand(state, actor, request(landWardSpace), cards).ok, false);
  });

  test(`${actor} Halo Scroll assigns 30 and checks the wearer for scroll Critical Hit`, () => {
    for (const [wearerId, targetId, total] of [
      ['card_16', 'card_94', 30],
      ['card_94', 'card_16', 45],
      ['card_242', 'card_16', 45],
    ]) {
      const strike = haloStrike(role, wearerId, targetId);
      assert.deepEqual([strike.damageType, strike.scrollAttack, strike.scrollCriticalHit, strike.outgoing, strike.dealt],
        ['scroll', 30, total === 45, total, total]);
      assert.equal(strike.damage.terrainBonusHealth, 0);
    }
  });

  test(`${actor} Halo Scroll follows ordinary scroll immunity and terminal reflection`, () => {
    const immune = haloStrike(role, 'card_94', 'card_6');
    assert.deepEqual([immune.response.kind, immune.outgoing, immune.dealt], ['immunity', 45, 0]);
    const reflected = haloStrike(role, 'card_94', 'card_32');
    assert.deepEqual([reflected.response.kind, reflected.outgoing, reflected.dealt, reflected.reflected.dealt],
      ['reflection', 45, 0, 45]);
  });
}
