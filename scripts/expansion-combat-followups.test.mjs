import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveCreatureAfterCombat, resolveEquipmentAfterCombat, resolveSuccessfulHit } from '../combat-followups.js';
import { survivingHealth } from '../combat-preparation.js';

const equipment = (cardId, properties = {}) => ({ instance: { cardId }, ...properties });

function combatant(role, properties) {
  return { cardId: 'card_50', controller: role === 'invader' ? 'player' : 'rival', instanceId: `${role}-1`,
    permanentAttack: 40, combatAttack: 60, permanentMaxHealth: 70, exposedBaseHealth: 35,
    suppressedBaseHealth: 20, temporaryBonusHealth: 5, terrainBonusHealth: 10, alive: true, ...properties };
}

function fixture(role, actor = {}, other = {}, overrides = {}) {
  const target = role === 'invader' ? 'defender' : 'invader';
  const fighters = { [role]: combatant(role, actor), [target]: combatant(target, other) };
  const events = [], calls = [];
  const context = {
    encounter: { terrain: 'Water' }, strikes: [], emit: event => events.push(event),
    draw: (...args) => { calls.push(['draw', ...args]); return { count: 1 }; },
    destroyHandCard: (...args) => { calls.push(['destroy', ...args]); return { count: 1, cardId: 'card_8', instanceId: 'chosen' }; },
    credit: (...args) => calls.push(['credit', ...args]),
    applyStatus: (...args) => { calls.push(['status', ...args]); return true; },
    changeLevel: (...args) => { calls.push(['level', ...args]); return { from: 3, to: 3 + args[1] }; },
    defeat: (fallen, source, stats) => {
      calls.push(['defeat', fallen, source, stats]);
      fighters[fallen].alive = false;
    }, ...overrides,
  };
  const hit = (properties = {}) => resolveSuccessfulHit(fighters, { role, target, damageType: 'physical', dealt: 1,
    attempt: 1, ...properties }, context);
  return { fighters, actor: fighters[role], defender: fighters[target], target, context, events, calls, hit,
    creature: () => resolveCreatureAfterCombat(fighters, role, context),
    item: () => resolveEquipmentAfterCombat(fighters, role, context) };
}

for (const role of ['invader', 'defender']) {
  test(`${role} Temptress assigns combat Attack on each qualifying physical hit`, () => {
    const f = fixture(role, { cardId: 'card_228' });
    for (const strike of [{ dealt: 0, outgoing: 0 }, { dealt: 0, outgoing: 40, immunity: true },
      { damageType: 'scroll', dealt: 40 }, { damageType: 'status-scroll', dealt: 0 }, { damageType: 'recoil', dealt: 20 }]) f.hit(strike);
    assert.equal(f.defender.combatAttack, 60);
    assert.deepEqual(f.events, []);

    f.hit();
    f.hit({ attempt: 2 });
    assert.deepEqual([f.defender.combatAttack, f.defender.permanentAttack], [0, 40]);
    assert.deepEqual(f.events.map(({ attempt, from, to }) => [attempt, from, to]), [[1, 60, 0], [2, 0, 0]]);
  });

  test(`${role} Drain Ring removes only the surviving permanent Attack contribution`, () => {
    const f = fixture(role, { equipment: equipment('card_303') });
    f.hit({ damageType: 'scroll', dealt: 20 });
    assert.deepEqual([f.defender.combatAttack, f.defender.permanentAttack], [60, 40]);
    f.hit();
    assert.deepEqual([f.defender.combatAttack, f.defender.permanentAttack], [20, 0]);

    const assigned = fixture(role, { equipment: equipment('card_303') }, { attackContributions: [{ operation: 'set', after: 60 }] });
    assigned.hit();
    assert.deepEqual([assigned.defender.combatAttack, assigned.defender.permanentAttack], [60, 0]);

    const combined = fixture(role, { cardId: 'card_228', equipment: equipment('card_303') });
    combined.hit();
    assert.deepEqual(combined.events.map(event => event.effect), ['combat-attack', 'permanent-attack']);
    assert.deepEqual([combined.defender.combatAttack, combined.defender.permanentAttack], [0, 0]);
  });

  test(`${role} Blood Midge destroys an opposing hand card once per positive physical hit`, () => {
    const f = fixture(role, { cardId: 'card_116' });
    f.hit({ dealt: 0 });
    f.hit({ damageType: 'scroll', dealt: 10 });
    f.hit();
    f.hit({ attempt: 2 });
    f.context.destroyHandCard = () => ({ count: 0 });
    f.hit();
    assert.deepEqual(f.calls, Array(2).fill(['destroy', f.target, 'card_116']));
    assert.deepEqual(f.events.map(event => [event.target, event.attempt, event.instanceId]),
      [[f.target, 1, 'chosen'], [f.target, 2, 'chosen']]);
  });

  for (const [cardId, name, statusId] of [['card_63', 'Dusk Wight', 'sleep'], ['card_166', 'Venom Troll', 'poison']]) {
    test(`${role} ${name} applies ${statusId} to a live opposing creature after physical damage`, () => {
      const f = fixture(role, { cardId });
      f.hit({ dealt: 0 });
      f.hit({ damageType: 'scroll', dealt: 10 });
      f.hit();
      f.defender.alive = false;
      f.hit();
      assert.deepEqual(f.calls, [['status', role, f.target, statusId, cardId]]);
      assert.deepEqual(f.events.map(event => [event.type, event.target, event.statusId]), [['hit_effect', f.target, statusId]]);
    });
  }

  for (const [cardId, name] of [['card_61', 'Fire Demon'], ['card_110', 'Gulp Whale']]) {
    test(`${role} ${name} destroys a random card in its own hand only while alive`, () => {
      const f = fixture(role, { cardId });
      f.creature();
      f.actor.alive = false;
      f.creature();
      assert.deepEqual(f.calls, [['destroy', role, cardId]]);
      assert.deepEqual(f.events.map(event => [event.target, event.count, event.instanceId]), [[role, 1, 'chosen']]);
    });
  }

  test(`${role} Clay Golem loses persistent Attack and Health and can die through buffers`, () => {
    const injured = fixture(role, { cardId: 'card_81', permanentAttack: 4 });
    injured.creature();
    assert.deepEqual([injured.actor.permanentAttack, injured.actor.exposedBaseHealth, injured.actor.suppressedBaseHealth,
      injured.actor.permanentMaxHealth, injured.actor.alive], [0, 25, 20, 70, true]);

    const suppressed = fixture(role, { cardId: 'card_81', exposedBaseHealth: 4 });
    suppressed.creature();
    assert.deepEqual([suppressed.actor.exposedBaseHealth, suppressed.actor.suppressedBaseHealth, suppressed.actor.alive], [0, 14, true]);

    const lethal = fixture(role, { cardId: 'card_81', exposedBaseHealth: 4, suppressedBaseHealth: 6 });
    lethal.creature();
    assert.deepEqual([lethal.actor.exposedBaseHealth, lethal.actor.suppressedBaseHealth, lethal.actor.temporaryBonusHealth,
      lethal.actor.terrainBonusHealth, lethal.actor.alive], [0, 0, 5, 10, false]);
    assert.equal(lethal.calls[0][2].kind, 'combat-follow-up');
    assert.deepEqual(lethal.calls[0][3], { attack: 40, health: 10, maxHealth: 70 });
  });

  test(`${role} Mushroom and Iron Eater gain only capped deltas and retain injuries`, () => {
    const mushroom = fixture(role, { cardId: 'card_120', permanentMaxHealth: 95 });
    mushroom.creature();
    assert.deepEqual([mushroom.actor.permanentMaxHealth, survivingHealth(mushroom.actor), mushroom.actor.temporaryBonusHealth], [100, 60, 5]);
    mushroom.creature();
    assert.equal(mushroom.events.length, 1);

    const eater = fixture(role, { cardId: 'card_222', permanentAttack: 99, permanentMaxHealth: 97 },
      { equipment: null, equipmentAtReveal: equipment('card_50', { assist: true }), alive: false });
    eater.creature();
    assert.deepEqual([eater.actor.permanentAttack, eater.actor.permanentMaxHealth, survivingHealth(eater.actor)], [100, 100, 58]);

    const unequipped = fixture(role, { cardId: 'card_222' }, { equipment: equipment('card_270'), equipmentAtReveal: null });
    unequipped.creature();
    assert.deepEqual(unequipped.events, []);
  });

  test(`${role} Gold Slime credits actual received non-scroll strike damage only`, () => {
    const f = fixture(role, { cardId: 'card_121' });
    f.context.strikes = [
      { target: role, damageType: 'physical', dealt: 20, overkill: 10 },
      { target: role, damageType: 'physical', dealt: 0, immunity: true },
      { target: role, damageType: 'scroll', dealt: 8 },
      { target: f.target, damageType: 'physical', dealt: 10 },
    ];
    f.creature();
    assert.deepEqual(f.calls, [['credit', role, 100]]);
    assert.equal(f.events[0].amount, 100);
  });

  test(`${role} Merman draws using the reveal fact and never from an empty pile`, () => {
    const f = fixture(role, { cardId: 'card_145', equipmentAtReveal: equipment('card_306'), equipment: null });
    f.creature();
    f.context.draw = () => ({ count: 0 });
    f.creature();
    assert.deepEqual(f.calls, [['draw', role, 1, 'card_145']]);
    assert.deepEqual(f.events.map(event => [event.effect, event.count]), [['draw', 1]]);
    const unequipped = fixture(role, { cardId: 'card_145', equipment: equipment('card_306'), equipmentAtReveal: null });
    unequipped.creature();
    assert.deepEqual(unequipped.calls, []);
  });

  test(`${role} Grove Warden, Sapper and Harvest Plow quote bounded territory changes`, () => {
    const grove = fixture(role, { cardId: 'card_168', equipment: equipment('card_306') });
    grove.creature();
    grove.item();
    assert.deepEqual(grove.calls, [['level', role, 1, 'card_168'], ['level', role, 1, 'card_306']]);

    const sapper = fixture(role, { cardId: 'card_210' });
    sapper.creature();
    sapper.context.encounter.terrain = 'Air';
    sapper.creature();
    assert.deepEqual(sapper.calls, [['level', role, -1, 'card_210']]);

    grove.context.changeLevel = () => ({ from: 5, to: 5 });
    grove.creature();
    assert.equal(grove.events.length, 2);
    grove.context.changeLevel = () => ({ from: 3, to: 3, reason: 'Land Freeze' });
    grove.item();
    assert.equal(grove.events.at(-1).reason, 'Land Freeze');
  });

  test(`${role} Mist Stalker checks the current item slot and Wither Needle requires two survivors`, () => {
    const mist = fixture(role, { cardId: 'card_235', equipmentAtReveal: equipment('card_270'), equipment: null });
    mist.creature();
    mist.actor.equipment = equipment('card_270');
    mist.creature();
    mist.item();
    mist.defender.alive = false;
    mist.item();
    assert.deepEqual(mist.calls, [['status', role, 'defender', 'half-toll', 'card_235'],
      ['status', role, mist.target, 'death-sentence', 'card_270']]);

    const support = fixture(role, { cardId: 'card_235', equipment: equipment('card_33', { equipmentCreature: true }) });
    support.creature();
    assert.equal(support.events[0].statusId, 'half-toll');
  });

  test(`${role} defeated sources cannot resolve creature or equipment follow-ups`, () => {
    const f = fixture(role, { cardId: 'card_145', equipment: equipment('card_306'), alive: false });
    f.creature();
    f.item();
    assert.deepEqual(f.events, []);
    assert.deepEqual(f.calls, []);
  });
}
