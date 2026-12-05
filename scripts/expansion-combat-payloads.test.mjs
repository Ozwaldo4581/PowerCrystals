import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { INITIATIVE, prepareCombat, resolveCombat, survivingHealth } from '../combat.js';
import { combatInitiative } from '../combat-abilities.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { createInitialState } from '../state.js';
import { expandRecipe } from '../opening-deal.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkInvasion, chooseTurnOrder, commitRoll, stepMovement, commitInvasion,
  commitEquipment, completeInvasion } from '../pre-spell-fixtures.js';

const readJson = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const expansion = async suffix => validateExpansionCards(await readJson(`../assets/power-crystals-expansion-${suffix}.json`));
const { cardsById } = createPlayableCatalog(fixed, { ordinary: [...await expansion('a'), ...await expansion('b')] });
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const mercenary = 'card_16';
const fireScroll = 'card_274';
const twinBatons = 'card_320';

function fighter(id = mercenary, role = 'invader', overrides = {}) {
  const definition = cardsById[id];
  const instance = copy(id);
  return {
    cardId: id, cardName: definition.name, instance, instanceId: instance.instanceId,
    controller: role === 'invader' ? 'player' : 'rival',
    affinities: definition.affinities ?? [definition.element],
    affinity: definition.element ?? definition.affinities.join(' + '),
    permanentAttack: definition.attack, permanentCurrentHealth: definition.health,
    permanentMaxHealth: definition.maxHealth, adjacencyAttack: 0, terrainBonusHealth: 0, ...overrides,
  };
}

function equip(id, wearerId = mercenary) {
  const instance = copy(id);
  const quote = checkEquipment({ crystals: cardsById[id].costCrystals, hand: [instance] }, wearerId, instance.instanceId, cardsById);
  assert.equal(quote.ok, true, quote.reason);
  return quote.equipment;
}

function prepare(invader, defender, equipment = {}, deployed = []) {
  return prepareCombat({ invader, defender, level: 2, terrain: 'Water', setupSnapshot: {
    participants: {}, deployed: [
      { ...defender, terrain: 'Water' },
      ...deployed,
    ],
  } }, equipment);
}

const otherFighter = overrides => fighter(mercenary, 'defender', overrides);
const firstInvaderStrike = battle => resolveCombat(battle).strikes.find(event => event.role === 'invader');

test('Shell Drake attacks with Last strike; all ranked ties favor the invader', () => {
  const ranks = [['card_144', INITIATIVE.LAST], [mercenary, INITIATIVE.ORDINARY], ['card_33', INITIATIVE.FIRST]];
  for (const [a, attackRank] of ranks) for (const [b, defenseRank] of ranks) {
    const battle = prepare(fighter(a), fighter(b, 'defender'));
    assert.deepEqual([battle.invader.initiative, battle.defender.initiative], [attackRank, defenseRank]);
    assert.equal(resolveCombat(battle).attackOrder[0], defenseRank > attackRank ? 'defender' : 'invader');
  }
});

test('Heavy Plate overrides First strike and each later initiative layer can override the preceding rank', () => {
  const heavyPlate = equip('card_269', 'card_129');
  const battle = prepare(fighter('card_129'), otherFighter(), { invader: heavyPlate });
  assert.deepEqual([battle.invader.initiative, battle.invader.initiativeSource,
    battle.invader.combatAttack, battle.invader.temporaryBonusHealth], [-1, 'equipment', 0, 60]);
  assert.equal(resolveCombat(battle).attackOrder[0], 'defender');
  const ranks = [
    [null, { creatureStatusRank: -1 }, -1, 'creature-status'],
    [null, { creatureStatusRank: -1, playerStatusRank: 1 }, 1, 'player-status'],
    [heavyPlate, { creatureStatusRank: -1, playerStatusRank: 1 }, -1, 'equipment'],
    [heavyPlate, { playerStatusRank: 1, defendingFirstStrike: 'card_49' }, 1, 'defending-global'],
  ];
  for (const [equipment, effects, initiative, initiativeSource] of ranks) {
    const result = combatInitiative('card_129', equipment, effects);
    assert.deepEqual([result.initiative, result.initiativeSource], [initiative, initiativeSource]);
  }
});

test('Only deployed Watch Stones grant defending First strike, overriding Heavy Plate with no stacking', () => {
  const a = fighter();
  const b = fighter('card_129', 'defender');
  const equipment = { defender: equip('card_269', 'card_129') };
  assert.equal(prepare(a, b, equipment).defender.initiative, INITIATIVE.LAST);
  const watches = [fighter('card_49'), fighter('card_49', 'defender')];
  const battle = prepare(a, b, equipment, watches);
  assert.deepEqual([battle.invader.initiative, battle.defender.initiative, battle.defender.initiativeSource,
    battle.defender.initiativeSourceCardId], [INITIATIVE.ORDINARY, INITIATIVE.FIRST, 'defending-global', 'card_49']);
  assert.equal(resolveCombat(battle).attackOrder[0], 'defender');
  const state = createInitialState();
  const watch = copy('card_49');
  state.participants.player.hand.push(watch);
  Object.assign(state.territories[1], { owner: 'rival', creature: { instance: b.instance, attack: 30, health: 40, maxHealth: 40 } });
  chooseTurnOrder(state, () => 0);
  assert(commitRoll(state, 'player', () => 0).ok);
  while (state.movement) assert(stepMovement(state).ok);
  assert.match(checkInvasion(state, 'player', watch.instanceId, cardsById).reason, /Defensive/);
});

test('Dancing Blade transfers First strike and all Equipment creatures contribute their printed stats', () => {
  for (const [id, attack, health, first] of [
    ['card_33', 20, 10, true], ['card_34', 0, 20, false], ['card_35', 0, 30, false], ['card_36', 20, 20, false],
  ]) {
    const supports = equip(id);
    const battle = prepare(fighter(), otherFighter(), { invader: supports });
    assert.equal(supports.equipmentCreature, true);
    assert.equal(Boolean(supports.assist), false);
    assert.deepEqual([battle.invader.equipmentAttack, battle.invader.temporaryBonusHealth,
      battle.invader.initiative, battle.invader.permanentAttack, battle.invader.permanentMaxHealth],
    [attack, health, first ? INITIATIVE.FIRST : INITIATIVE.ORDINARY, 40, 40]);
    assert.deepEqual([firstInvaderStrike(battle).damageType, firstInvaderStrike(battle).scrollAttack],
      [id === 'card_34' ? 'scroll' : 'physical', id === 'card_34' ? 20 : null]);
    const poor = checkEquipment({ crystals: supports.cost - 1, hand: [supports.instance] },
      mercenary, supports.instance.instanceId, cardsById);
    assert.match(poor.reason, /Insufficient crystals/);
  }
  const last = prepare(fighter('card_144'), otherFighter(), { invader: equip('card_33', 'card_144') });
  assert.equal(last.invader.initiative, INITIATIVE.FIRST);
  const watch = fighter('card_49', 'defender');
  const denied = prepare(fighter(), watch, { defender: equip('card_269', 'card_49') });
  assert.equal(denied.defender.initiative, INITIATIVE.FIRST);
});

test('Siege Horse allows ordinary Creature assist without transferring abilities or paying placement requirements', () => {
  const support = equip('card_219', 'card_55');
  assert.equal(support.assist, true);
  const battle = prepare(fighter('card_55'), otherFighter({ permanentCurrentHealth: 100, permanentMaxHealth: 100 }),
    { invader: support });
  const hit = firstInvaderStrike(battle);
  assert.deepEqual([hit.criticalHit, hit.terrainBypass, hit.outgoing], [false, true, 50]);
  const illegal = checkEquipment({ crystals: 200, hand: [support.instance] }, mercenary, support.instance.instanceId, cardsById);
  assert.equal(illegal.ok, false);
});

const strikesFor = battle => resolveCombat(battle).strikes.map(
  strike => [strike.role, strike.attempt, strike.attackCount, strike.damageType, strike.defeated],
);

test('Gate Hound and Twinblade Guard strike consecutively and stop after a lethal first or second attempt', () => {
  for (const id of ['card_154', 'card_232']) {
    const a = fighter(id, 'invader', { permanentAttack: 20 });
    assert.deepEqual(strikesFor(prepare(a, otherFighter({ permanentCurrentHealth: 19 }))),
      [['invader', 1, 2, 'physical', true]]);
    assert.deepEqual(strikesFor(prepare(a, otherFighter({ permanentCurrentHealth: 40 }))),
      [['invader', 1, 2, 'physical', false], ['invader', 2, 2, 'physical', true]]);
    assert.deepEqual(strikesFor(prepare(a, otherFighter({ permanentAttack: 0, permanentCurrentHealth: 45, permanentMaxHealth: 50 }))),
      [['invader', 1, 2, 'physical', false], ['invader', 2, 2, 'physical', false], ['defender', 1, 1, 'physical', false]]);
  }
  const earlyLoss = prepare(fighter('card_232'), fighter('card_33', 'defender', { permanentAttack: 40 }));
  assert.deepEqual(strikesFor(earlyLoss), [['defender', 1, 1, 'physical', true]]);
});

test('Gate Hound blocks an ordinary Scroll item and can use the Flying Scroll support creature', () => {
  const ordinary = copy(fireScroll);
  assert.match(checkEquipment({ crystals: 200, hand: [ordinary] }, 'card_154', ordinary.instanceId, cardsById).reason, /Forbidden equipment/);
  const flying = equip('card_34', 'card_154');
  const battle = prepare(fighter('card_154'), otherFighter({ permanentCurrentHealth: 40, terrainBonusHealth: 20 }), { invader: flying });
  assert.deepEqual(strikesFor(battle), [['invader', 1, 2, 'scroll', false], ['invader', 2, 2, 'scroll', true]]);
});

test('Twin Batons grants two strikes and duplicate sources keep two attempts', () => {
  for (const id of [mercenary, 'card_232']) {
    const a = fighter(id, 'invader', { permanentAttack: 0 });
    const b = otherFighter({ permanentAttack: 0 });
    const battle = prepare(a, b, { invader: equip(twinBatons, id) });
    assert.deepEqual(strikesFor(battle),
      [['invader', 1, 2, 'physical', false], ['invader', 2, 2, 'physical', false], ['defender', 1, 1, 'physical', false]]);
  }
});

test('Rival forecasting values a second strike and accounts for Watch Stone before choosing', () => {
  function equipmentChoice(watchInPlay) {
    const state = createInitialState();
    const invader = copy(mercenary);
    const batons = copy(twinBatons);
    const defender = copy(mercenary);
    state.participants.rival.hand.push(invader, batons);
    state.participants.rival.crystals = 900;
    Object.assign(state.territories[1], { owner: 'player',
      creature: { instance: defender, attack: 40, health: 50, maxHealth: 50 } });
    if (watchInPlay) Object.assign(state.territories[3], { owner: 'player',
      creature: { instance: copy('card_49'), attack: 0, health: 20, maxHealth: 20 } });
    chooseTurnOrder(state, () => .99);
    assert(commitRoll(state, 'rival', () => 0).ok);
    while (state.movement) assert(stepMovement(state).ok);
    assert(commitInvasion(state, 'rival', state.lastLanding, invader.instanceId, cardsById).ok);
    const publicState = rivalPublicState(state);
    const before = structuredClone(publicState);
    const choice = equipmentPlan(publicState, publicState.equipmentDecision.battle, 'invader', cardsById);
    assert.deepEqual(publicState, before);
    return { choice, batons };
  }
  const withoutWatch = equipmentChoice(false);
  assert.equal(withoutWatch.choice.instanceId, withoutWatch.batons.instanceId);
  assert.equal(equipmentChoice(true).choice.instanceId, null);
});

test('Twinblade Guard pays for one numerical scroll, strikes twice, and stores both chronological events', () => {
  const state = createInitialState();
  const invader = copy('card_232');
  const scroll = copy(fireScroll);
  const discard = copy(mercenary);
  const defender = copy('card_205');
  state.participants.player.hand.push(invader, scroll, discard);
  Object.assign(state.territories[1], { owner: 'rival', element: 'Air', level: 3,
    creature: { instance: defender, attack: 50, health: 50, maxHealth: 50 } });
  chooseTurnOrder(state, () => 0);
  assert(commitRoll(state, 'player', () => 0).ok);
  while (state.movement) assert(stepMovement(state).ok);
  assert(commitInvasion(state, 'player', state.lastLanding, invader.instanceId, cardsById, [discard.instanceId]).ok);
  const { player } = state.participants;
  const funded = player.crystals;
  assert(commitEquipment(state, 'player', state.equipmentDecision, scroll.instanceId, cardsById).ok);
  assert.equal(player.crystals, funded);
  const { ok, encounter } = commitEquipment(state, 'rival', state.equipmentDecision, null, cardsById);
  assert(ok);
  assert.equal(player.crystals, funded - cardsById[fireScroll].costCrystals);
  assert(completeInvasion(state, encounter).ok);
  assert.equal(completeInvasion(state, encounter).ok, false);
  assert.deepEqual(player.spent, [discard, scroll]);
  const events = state.combatResult.record.events.filter(event => event.type === 'strike');
  assert.deepEqual(events.map(event => [
    event.attempt, event.attackCount, event.scrollSource, event.outgoing, event.dealt, event.health.defender.terrainBonusHealth,
  ]), [[1, 2, 'equipment', 45, 45, 30], [2, 2, 'equipment', 45, 5, 30]]);
  assert(events.every(Object.isFrozen));
  assert.match(state.log.filter(entry => entry.kind === 'combat-effect')[1].text, /strike 2 of 2/);
  assert.equal(state.territories[1].creature.instance, invader);
});

const bypassCandidates = [
  ['card_55', null], ['card_89', ['Water']], ['card_118', null], ['card_185', ['Air']],
  ['card_217', null], ['card_247', ['Water', 'Air']], ['card_250', ['Fire', 'Water']], ['card_255', ['Air', 'Earth']],
];
for (const [id, qualifiers] of bypassCandidates) {
  test(`${cardsById[id].name} preserves terrain Health only for a qualifying physical bypass`, () => {
    const item = cardsById[id].kind === 'item';
    const a = fighter(item ? mercenary : id, 'invader', { adjacencyAttack: 10 });
    const equipment = item ? { invader: equip(id) } : {};
    for (const affinity of ['Fire', 'Water', 'Air', 'Earth', 'Neutral']) {
      const b = otherFighter({ affinities: [affinity], affinity, terrainBonusHealth: 30 });
      const hit = firstInvaderStrike(prepare(a, b, equipment, [{ ...a, terrain: 'Water' }]));
      const bypass = !qualifiers || qualifiers.includes(affinity);
      assert.deepEqual([hit.damageType, hit.terrainBypass, hit.damage.terrainBonusHealth],
        ['physical', bypass, bypass ? 0 : Math.min(hit.outgoing, 30)]);
    }
    const b = otherFighter({ affinity: 'Fire', affinities: ['Fire', 'Water'], terrainBonusHealth: 30 });
    const hit = firstInvaderStrike(prepare(a, b, equipment, [{ ...a, terrain: 'Water' }]));
    assert.equal(hit.terrainBypass, !qualifiers || qualifiers.some(element => ['Fire', 'Water'].includes(element)));
  });
}

test('Bog Beast stops physical bypass; Smoke Lantern also stops scrolls; normal physical hits still go through', () => {
  for (const [target, shield] of [['card_114', null], [mercenary, equip('card_309')]]) {
    const b = fighter(target, 'defender', { terrainBonusHealth: 30, permanentAttack: 0 });
    const blocked = firstInvaderStrike(prepare(fighter('card_217'), b, { defender: shield }));
    assert.deepEqual([blocked.terrainBypass, blocked.immunity, blocked.dealt, blocked.health.defender.terrainBonusHealth], [true, true, 0, 30]);
    const normal = firstInvaderStrike(prepare(fighter(), b, { defender: shield }));
    assert.deepEqual([normal.immunity, normal.damage.terrainBonusHealth], [false, 30]);
    const scroll = firstInvaderStrike(prepare(fighter(), b, { invader: equip(fireScroll), defender: shield }));
    assert.deepEqual([scroll.terrainBypass, scroll.immunity, scroll.damage.terrainBonusHealth], [false, Boolean(shield), 0]);
  }
});

for (const [id, base, critical] of [['card_34', 20, false], ['card_99', 20, true], ['card_103', 60, false], ['card_117', 50, false]]) {
  test(`${cardsById[id].name} uses its documented intrinsic scroll only with an empty equipment slot`, () => {
    const invader = fighter(id, 'invader', { adjacencyAttack: 20 });
    const b = otherFighter({ permanentAttack: 0, terrainBonusHealth: 40 });
    const hit = firstInvaderStrike(prepare(invader, b));
    assert.deepEqual([hit.scrollSource, hit.scrollAttack, hit.scrollCriticalHit, hit.outgoing, hit.damage.terrainBonusHealth],
      ['intrinsic', base, critical, critical ? base * 1.5 : base, 0]);
    const rock = equip('card_308', id);
    assert.equal(firstInvaderStrike(prepare(invader, b, { invader: rock })).damageType, 'physical');
    const scroll = id === 'card_34' ? equip('card_34', id) : equip(fireScroll, id);
    const replacement = firstInvaderStrike(prepare(invader, b, { invader: scroll }));
    assert.equal(replacement.scrollSource, 'equipment');
    assert.equal(replacement.scrollAttack, id === 'card_34' ? 20 : 30);
    if (id === 'card_103' || id === 'card_117') {
      const affinity = id === 'card_103' ? 'Fire' : 'Water';
      const matching = fighter(mercenary, 'invader', { affinity, affinities: [affinity] });
      const defense = fighter(id, 'defender', { permanentAttack: 0 });
      assert(firstInvaderStrike(prepare(matching, defense)).immunity);
      assert.equal(firstInvaderStrike(prepare(fighter(), defense)).immunity, false);
    }
  });
}

test('Ogre Chief and Fire Mage use one Scroll Critical Hit multiplier even with an item match', () => {
  for (const id of ['card_42', 'card_99']) {
    const a = fighter(id);
    const scroll = equip(fireScroll, id);
    const b = otherFighter({ affinity: 'Water', affinities: ['Water', 'Air'] });
    const noMatch = otherFighter();
    for (const target of [b, noMatch]) {
      const hit = firstInvaderStrike(prepare(a, target, { invader: scroll }));
      assert.deepEqual([hit.criticalHit, hit.scrollCriticalHit, hit.outgoing], [false, true, 45]);
    }
  }
  assert.equal(firstInvaderStrike(prepare(fighter('card_42'), otherFighter())).damageType, 'physical');
});

test('Leviathan uses permanent Max Health; Naiad checks matching Water; Grey Cloak changes only combat affinity', () => {
  for (const max of [49, 50]) {
    const attacker = fighter(mercenary, 'invader', { permanentCurrentHealth: 5, permanentMaxHealth: max });
    const defender = fighter('card_137', 'defender');
    assert.equal(firstInvaderStrike(prepare(attacker, defender, { invader: equip('card_299') })).immunity, max === 50);
  }
  const naiad = fighter('card_146', 'defender');
  const water = fighter(mercenary, 'invader', { affinity: 'Water', affinities: ['Water', 'Air'] });
  assert(firstInvaderStrike(prepare(water, naiad)).immunity);
  assert.equal(firstInvaderStrike(prepare(fighter(), naiad)).immunity, false);
  const local = otherFighter({ affinity: 'Water', affinities: ['Water'], terrainBonusHealth: 20 });
  const cloak = equip('card_296');
  const s = equip(fireScroll);
  const covered = prepare(fighter(), local, { invader: s, defender: cloak });
  assert.equal(covered.defender.affinity, 'Neutral');
  assert.equal(covered.defender.terrainBonusHealth, 20);
  assert.equal(local.affinity, 'Water');
  assert.equal(firstInvaderStrike(covered).scrollCriticalHit, false);
  assert(firstInvaderStrike(prepare(fighter(), local, { invader: s })).scrollCriticalHit);
});

test('Flame Newt repairs persistent injury first, then adds excess temporary Health', () => {
  const target = fighter('card_97', 'defender', { permanentCurrentHealth: 20, terrainBonusHealth: 20 });
  const fire = fighter('card_94');
  const hit = firstInvaderStrike(prepare(fire, target));
  assert.deepEqual([hit.outgoing, hit.absorbed, hit.dealt, hit.health.defender.exposedBaseHealth,
    hit.health.defender.temporaryBonusHealth, hit.health.defender.terrainBonusHealth], [40, 40, 0, 50, 10, 20]);
  assert.equal(survivingHealth(resolveCombat(prepare(fire, target)).defender), 50);
  assert.equal(firstInvaderStrike(prepare(fighter(), target)).absorbed, 0);
  assert.equal(firstInvaderStrike(prepare(fire, target, { invader: equip(fireScroll, 'card_94') })).absorbed, 0);
  const potion = equip('card_278', 'card_97');
  const immune = firstInvaderStrike(prepare(fire, target, { defender: potion }));
  assert.deepEqual([immune.immunity, immune.absorbed, immune.health.defender.exposedBaseHealth], [true, 0, 20]);
});

test('Mist Potion sets its wearer’s Attack before adjacency, blocks physical bypass and allows scroll damage', () => {
  const defender = otherFighter({ adjacencyAttack: 20 });
  const potion = equip('card_278');
  const blocked = prepare(fighter('card_217'), defender, { defender: potion });
  assert.equal(blocked.defender.combatAttack, 20);
  assert(firstInvaderStrike(blocked).immunity);
  const scroll = prepare(fighter(), defender, { invader: equip(fireScroll), defender: potion });
  assert.deepEqual([firstInvaderStrike(scroll).immunity, firstInvaderStrike(scroll).dealt], [false, 30]);
});
