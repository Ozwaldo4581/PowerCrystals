import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ABILITY, INITIATIVE, hasAbility, prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { createInitialState } from '../state.js';
import { expandRecipe } from '../opening-deal.js';
import { chooseTurnOrder, commitRoll, stepMovement, commitInvasion, commitEquipment, completeInvasion } from '../pre-spell-fixtures.js';

const readJson = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = validateExpansionCards(await readJson('../assets/power-crystals-expansion-a.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });

const mercenary = 'card_16';
const fireScroll = 'card_274';
const plateArmor = 'card_299';
const greatsword = 'card_262';
const copy = id => expandRecipe({ [id]: 1 })[0];

function fighter(cardId = mercenary, values = {}) {
  const { name, health, maxHealth, attack, element } = cardsById[cardId];
  return {
    cardId, cardName: name, affinity: element, permanentCurrentHealth: health, permanentMaxHealth: maxHealth,
    permanentAttack: attack, adjacencyAttack: 0, terrainBonusHealth: 0, ...values,
  };
}

function equipment(id, wearerId = mercenary) {
  const quote = checkEquipment({ hand: [{ cardId: id, instanceId: 'item' }], crystals: cardsById[id].costCrystals },
    wearerId, 'item', cardsById);
  assert.equal(quote.ok, true, quote.reason);
  return quote.equipment;
}

function prepare(invader = fighter(), defender = fighter(), loadouts = {}, terrain = 'Earth') {
  return prepareCombat({ terrain, invader, defender }, loadouts);
}

function invaderHit(invader, defender, loadouts) {
  return resolveCombat(prepare(invader, defender, loadouts)).strikes.find(strike => strike.role === 'invader');
}

const itemStats = [
  ['card_254', 40, 0], ['card_259', 0, 0], ['card_260', 30, 30], ['card_262', 50, 0], ['card_266', 30, 20],
  ['card_271', 30, 0, INITIATIVE.FIRST], ['card_272', 0, 0], ['card_273', 0, 0], ['card_277', 0, 0],
  ['card_280', 20, 20], ['card_284', 0, 0], ['card_287', 20, 30], ['card_291', 0, 20], ['card_292', 20, 0],
  ['card_294', 30, 10], ['card_297', 0, 0], ['card_299', 0, 50], ['card_304', 0, 40], ['card_315', 0, 20],
  ['card_316', 20, 0], ['card_321', 0, 0], ['card_322', 40, 10], ['card_324', 30, 0],
  ['card_325', 0, 0], ['card_326', 0, 0],
];

test('Equipment fixtures cover all enabled expansion items', () => {
  assert.deepEqual(itemStats.map(([id]) => id).sort(), ordinary.filter(card => card.kind === 'item').map(card => card.id).sort());
});

for (const [id, attack, health, initiative = INITIATIVE.ORDINARY] of itemStats) {
  test(`${cardsById[id].name} applies the printed combat contribution and requires legal use`, () => {
    const item = equipment(id);
    const battle = prepare(fighter(), fighter(), { invader: item });
    assert.deepEqual([battle.invader.combatAttack, battle.invader.temporaryBonusHealth, battle.invader.initiative],
      [40 + attack, health, initiative]);
    assert.deepEqual([battle.invader.permanentAttack, battle.invader.permanentMaxHealth, battle.defender.combatAttack], [40, 40, 40]);
    const participant = { hand: [item.instance], crystals: item.cost - 1 };
    assert.match(checkEquipment(participant, mercenary, 'item', cardsById).reason, /Insufficient crystals/);
    const restricted = { ...cardsById, [mercenary]: { forbiddenEquipment: [cardsById[id].itemType] } };
    assert.match(checkEquipment({ ...participant, crystals: item.cost }, mercenary, 'item', restricted).reason, /Forbidden equipment/);
  });
}

test('Swift Rapier grants First strike: the equipped defender strikes first; a tie keeps the invader first', () => {
  const rapier = equipment('card_271');
  assert.equal(resolveCombat(prepare(undefined, undefined, { defender: rapier })).attackOrder[0], 'defender');
  assert.equal(resolveCombat(prepare(fighter('card_129'), undefined, { defender: rapier })).attackOrder[0], 'invader');
});

test('Frost Scroll checks the opposing affinity, ignores attack and terrain, and deals base damage on a miss', () => {
  const frost = equipment('card_277');
  const raven = fighter('card_195', { permanentAttack: 100, adjacencyAttack: 20 });
  for (const affinity of ['Fire', 'Earth', 'Water', 'Air', 'Neutral']) {
    const hit = invaderHit(raven, fighter(mercenary, {
      affinity, permanentCurrentHealth: 30, permanentMaxHealth: 30, terrainBonusHealth: 30,
    }), { invader: frost });
    const critical = ['Fire', 'Earth'].includes(affinity);
    assert.deepEqual([hit.damageType, hit.criticalHit, hit.scrollCriticalHit, hit.outgoing, hit.damage.terrainBonusHealth],
      ['scroll', false, critical, critical ? 45 : 30, 0]);
  }
});

test('Sunfire Scroll uses 50 damage across affinities and skips physical immunity and reduction', () => {
  const scroll = equipment('card_297');
  for (const defender of ['card_108', 'card_79', 'card_57', mercenary]) {
    const shield = defender === mercenary ? equipment('card_321') : null;
    const hit = invaderHit(fighter('card_94'), fighter(defender, { terrainBonusHealth: 30 }), { invader: scroll, defender: shield });
    assert.deepEqual([hit.damageType, hit.scrollCriticalHit, hit.outgoing, hit.immunity, hit.reduction, hit.damage.terrainBonusHealth],
      ['scroll', false, 50, false, false, 0]);
  }
});

const shieldThresholds = [
  ['card_259', 30, 31], ['card_284', 40, 39],
];
for (const [id, qualifies, misses] of shieldThresholds) {
  test(`${cardsById[id].name} uses the inclusive permanent Attack threshold, before item and adjacency bonuses`, () => {
    const shield = equipment(id);
    const loadouts = { invader: equipment(greatsword), defender: shield };
    const onBoundary = invaderHit(fighter(mercenary, { permanentAttack: qualifies, adjacencyAttack: 10 }), fighter(), loadouts);
    assert.deepEqual([onBoundary.outgoing, onBoundary.immunity, onBoundary.receivedDamage], [qualifies + 60, true, 0]);
    const offBoundary = invaderHit(fighter(mercenary, { permanentAttack: misses, adjacencyAttack: 10 }), fighter(), loadouts);
    assert.deepEqual([offBoundary.outgoing, offBoundary.immunity], [misses + 60, false]);
    assert.equal(invaderHit(fighter(mercenary, { permanentAttack: qualifies }), fighter(),
      { invader: equipment(fireScroll), defender: shield }).immunity, false);
  });
}

const elementalShields = [
  ['card_272', 'Earth'], ['card_273', 'Fire'], ['card_325', 'Water'], ['card_326', 'Air'],
];
for (const [id, affinity] of elementalShields) {
  test(`${cardsById[id].name} blocks its named attacker or covers all physical attackers for a matching wearer`, () => {
    const defender = equipment(id);
    const matching = fighter(mercenary, { affinity });
    const neutral = fighter();
    assert.equal(invaderHit(matching, neutral, { defender }).immunity, true);
    assert.equal(invaderHit(neutral, matching, { defender }).immunity, true);
    assert.equal(invaderHit(neutral, neutral, { defender }).immunity, false);
    const hit = invaderHit(matching, matching, { invader: equipment(fireScroll), defender });
    assert.deepEqual([hit.immunity, hit.receivedDamage > 0], [false, true]);
  });
}

for (const [id, affinities] of [['card_291', ['Fire', 'Earth']], ['card_315', ['Water', 'Air']]]) {
  test(`${cardsById[id].name} checks the attacker’s affinity and supplies temporary Health even on a miss`, () => {
    const defender = equipment(id);
    for (const affinity of ['Fire', 'Earth', 'Water', 'Air', 'Neutral']) {
      const hit = invaderHit(fighter(mercenary, { affinity }), fighter(), { defender });
      const immune = affinities.includes(affinity);
      assert.deepEqual([hit.immunity, hit.damage.temporaryBonusHealth], [immune, immune ? 0 : 20]);
    }
    assert.equal(invaderHit(fighter(), fighter(mercenary, { affinity: affinities[0] }), { defender }).immunity, false);
    assert.equal(invaderHit(fighter(mercenary, { affinity: affinities[0] }), fighter(),
      { invader: equipment(fireScroll), defender }).immunity, false);
  });
}

for (const [id, affinities, sameSource] of [['card_292', ['Fire', 'Earth'], 'card_80'], ['card_316', ['Water', 'Air'], 'card_142']]) {
  test(`${cardsById[id].name} bases Critical Hit on the wearer’s affinity and never doubles the multiplier`, () => {
    const item = equipment(id);
    for (const affinity of ['Fire', 'Earth', 'Water', 'Air', 'Neutral']) {
      const hit = invaderHit(fighter(mercenary, { affinity }), fighter(), { invader: item });
      const critical = affinities.includes(affinity);
      assert.deepEqual([hit.criticalHit, hit.outgoing], [critical, critical ? 90 : 60]);
    }
    const wearer = fighter(sameSource);
    const result = invaderHit(wearer, fighter(mercenary, { affinity: 'Fire' }), { invader: item });
    assert.equal(result.outgoing, Math.floor((wearer.permanentAttack + 20) * 1.5));
  });
}

test('Giant Slayer adds Attack and uses permanent Max Health ≥40 for Critical Hit', () => {
  const weapon = equipment('card_324');
  for (const maxHealth of [39, 40]) {
    const hit = invaderHit(fighter(), fighter(mercenary, { permanentCurrentHealth: 5, permanentMaxHealth: maxHealth }),
      { invader: weapon, defender: equipment(plateArmor) });
    assert.deepEqual([hit.criticalHit, hit.outgoing], [maxHealth === 40, maxHealth === 40 ? 105 : 70]);
  }
  const stackAttempt = invaderHit(fighter('card_208'), fighter('card_205'), { invader: weapon });
  assert.equal(stackAttempt.outgoing, 120);
});

test('Heavy Shield halves post-critical physical damage once, rounds down, and grants no scroll protection', () => {
  const shield = equipment('card_321');
  const invader = fighter('card_195', { permanentAttack: 35 });
  const defender = fighter(mercenary, { permanentCurrentHealth: 30, permanentMaxHealth: 30 });
  const critical = invaderHit(invader, defender, { defender: shield });
  assert.deepEqual([critical.outgoing, critical.reduction, critical.receivedDamage], [52, true, 26]);
  const odd = invaderHit(fighter(mercenary, { permanentAttack: 35 }), defender, { defender: shield });
  assert.deepEqual([odd.outgoing, odd.reduction, odd.receivedDamage], [35, true, 17]);
  const scroll = invaderHit(invader, defender, { invader: equipment(fireScroll), defender: shield });
  assert.deepEqual([scroll.reduction, scroll.receivedDamage], [false, 30]);
  const immune = invaderHit(fighter('card_94'), fighter('card_40'), { defender: equipment('card_321', 'card_40') });
  assert.deepEqual([immune.immunity, immune.reduction, immune.receivedDamage], [true, false, 0]);
});

const affinityCriticals = [
  ['card_40', ['Water', 'Earth']], ['card_78', ['Water']], ['card_80', ['Fire', 'Water', 'Earth', 'Air']],
  ['card_142', ['Fire']], ['card_219', ['Neutral']],
];
for (const [id, affinities] of affinityCriticals) {
  test(`${cardsById[id].name} gets one physical Critical Hit for each matching opponent affinity`, () => {
    const invader = fighter(id);
    for (const affinity of ['Fire', 'Water', 'Earth', 'Air', 'Neutral']) {
      const hit = invaderHit(invader, fighter(mercenary, { affinity }));
      const critical = affinities.includes(affinity);
      assert.deepEqual([hit.criticalHit, hit.outgoing], [critical, Math.floor(invader.permanentAttack * (critical ? 1.5 : 1))]);
    }
  });
}

for (const [id, affinities] of [['card_40', ['Fire', 'Air']], ['card_57', ['Fire', 'Water', 'Earth', 'Air']], ['card_122', ['Fire', 'Earth']]]) {
  test(`${cardsById[id].name} blocks only the specified physical affinities`, () => {
    for (const affinity of ['Fire', 'Water', 'Earth', 'Air', 'Neutral']) {
      assert.equal(invaderHit(fighter(mercenary, { affinity }), fighter(id)).immunity, affinities.includes(affinity));
    }
    const hit = invaderHit(fighter(mercenary, { affinity: affinities[0] }), fighter(id), { invader: equipment(fireScroll) });
    assert.equal(hit.immunity, false);
  });
}

test('Marsh Troll reads permanent Attack ≤20 and Giant Hunter reads permanent Max Health ≥50', () => {
  const troll = fighter('card_123');
  const hunter = fighter('card_208');
  for (const attack of [20, 21]) {
    const hit = invaderHit(troll, fighter(mercenary, { permanentAttack: attack, adjacencyAttack: 20 }),
      { defender: equipment(greatsword) });
    assert.equal(hit.criticalHit, attack === 20);
  }
  for (const maxHealth of [49, 50]) {
    const hit = invaderHit(hunter, fighter(mercenary, { permanentCurrentHealth: 1, permanentMaxHealth: maxHealth, terrainBonusHealth: 20 }),
      { defender: equipment(plateArmor) });
    assert.equal(hit.criticalHit, maxHealth === 50);
  }
});

for (const id of ['card_129', 'card_206']) {
  test(`${cardsById[id].name} attacks first defending against an ordinary invader and ties another First strike`, () => {
    assert.equal(resolveCombat(prepare(fighter(), fighter(id))).attackOrder[0], 'defender');
    assert.equal(resolveCombat(prepare(fighter('card_18'), fighter(id))).attackOrder[0], 'invader');
  });
}

test('Boarfolk adds 30 Attack as invader and none as defender', () => {
  assert.equal(prepare(fighter('card_190')).invader.combatAttack, 50);
  assert.equal(prepare(fighter(), fighter('card_190')).defender.combatAttack, 20);
});

test('Marsh Hydra regenerates if alive outside Fire land; Holy Knight regenerates on Fire land', () => {
  for (const [id, terrain, regenerates] of [
    ['card_125', 'Water', true], ['card_125', 'Fire', false], ['card_219', 'Fire', true],
  ]) {
    const fight = resolveCombat(prepare(fighter(mercenary, { permanentAttack: 5 }),
      fighter(id, { permanentCurrentHealth: 25 }), {}, terrain));
    assert(fight.defender.alive);
    assert.equal(fight.regeneration.some(event => event.role === 'defender'), regenerates);
    assert.equal(survivingHealth(fight.defender), regenerates ? 50 : 20);
  }
  const lethal = resolveCombat(prepare(fighter(), fighter('card_125', { permanentCurrentHealth: 15 })));
  assert.equal(lethal.defender.alive, false);
  assert.deepEqual(lethal.regeneration, []);
});

test('Thunder Lizard, Bone Dragon and Griffin bring only printed stats into combat', () => {
  for (const id of ['card_56', 'card_156', 'card_205']) {
    assert.equal(Object.values(ABILITY).some(ability => hasAbility(id, ability)), false);
    const battle = prepare(fighter(id));
    assert.equal(battle.invader.combatAttack, cardsById[id].attack);
    assert.equal(battle.invader.exposedBaseHealth, cardsById[id].health);
    assert.equal(battle.invader.initiative, INITIATIVE.ORDINARY);
  }
  assert(hasAbility('card_57', ABILITY.DEFENSIVE));
});

test('Committed expansion equipment remains sealed, then charges once and records the resolved outcome', () => {
  const state = createInitialState();
  const invader = copy('card_190');
  const axe = copy('card_254');
  const shield = copy('card_321');
  Object.assign(state.territories[1], {
    owner: 'rival', element: 'Fire', creature: { instance: copy(mercenary), attack: 40, health: 40, maxHealth: 40 },
  });
  state.participants.player.hand.push(invader, axe);
  state.participants.rival.hand.push(shield);
  chooseTurnOrder(state, () => 0);
  assert(commitRoll(state, 'player', () => 0).ok);
  while (state.movement) assert(stepMovement(state).ok);
  assert(commitInvasion(state, 'player', state.lastLanding, invader.instanceId, cardsById).ok);
  const { player, rival } = state.participants;
  const wallet = player.crystals;
  assert(commitEquipment(state, 'player', state.equipmentDecision, axe.instanceId, cardsById).ok);
  assert.equal(player.crystals, wallet);
  assert(player.hand.includes(axe));
  const revealed = commitEquipment(state, 'rival', state.equipmentDecision, shield.instanceId, cardsById);
  assert(revealed.ok);
  assert.equal(player.crystals, wallet - cardsById[axe.cardId].costCrystals);
  assert(!player.hand.includes(axe) && !rival.hand.includes(shield));
  assert(completeInvasion(state, revealed.encounter).ok);
  assert.equal(completeInvasion(state, revealed.encounter).ok, false);
  assert.equal(player.spent.filter(card => card === axe).length, 1);
  assert.equal(rival.spent.filter(card => card === shield).length, 1);
  const strike = state.combatResult.record.events.find(event => event.type === 'strike');
  assert.deepEqual([strike.outgoing, strike.receivedDamage, strike.defeated], [90, 45, true]);
  assert.equal(state.territories[1].creature.instance, invader);
  assert(state.log.some(event => event.text.includes('floor(90 ÷ 2) = 45')));
});
