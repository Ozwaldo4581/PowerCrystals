import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { prepareCombat, resolveCombat } from './combat.js';
import { chooseTurnOrder, commitRoll, stepMovement, commitInvasion, executeTerritoryCommand,
  commitEquipment, completeInvasion } from './pre-spell-fixtures.js';
import { createCombatView } from './combat-view.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const MERC = 'card_16', RAT = 'card_18', GOBLIN = 'card_19', GUARD = 'card_50', SMOKE = 'card_79';
const FIRE_WISP = 'card_94', WATER_WISP = 'card_108', WATER_OGRE = 'card_112', DWARF = 'card_158';
const RAVEN = 'card_195', AIR_OGRE = 'card_238', ARMOR = 'card_261', SCROLL = 'card_274';
const VEST = 'card_286', SWORD = 'card_288', ROCK = 'card_308';
const copy = id => expandRecipe({ [id]: 1 })[0];
const give = (s, actor, id) => {
  const item = copy(id);
  s.participants[actor].hand.push(item);
  return item;
};
const pools = hp => [hp.exposedBaseHealth, hp.temporaryBonusHealth, hp.terrainBonusHealth, hp.alive];
const events = (s, type) => s.combatResult.record.events.filter(entry => entry.type === type);
const logged = (s, text) => s.log.some(entry => entry.kind === 'combat-effect' && entry.text.includes(text));

function run({ cardsById }) {
  function claim(s, space, id, owner, stats = {}) {
    const { attack, health, maxHealth } = cardsById[id];
    const creature = { instance: copy(id), attack, health, maxHealth, ...stats };
    return Object.assign(s.territories[space], { owner, creature });
  }

  function battle(invader, defender, { terrain = 'Earth', level = 1, mover, defending, adjacency = false } = {}) {
    const s = createInitialState();
    const space = mover ? 2 : 1;
    const tile = claim(s, space, defender, 'rival', defending);
    Object.assign(tile, { element: terrain, level });
    if (adjacency) claim(s, space + 1, GOBLIN, 'player');
    if (mover) claim(s, 1, invader, 'player', mover);
    const card = mover ? null : give(s, 'player', invader);
    chooseTurnOrder(s, () => 0);
    assert(commitRoll(s, 'player', () => 0).ok, 'roll to space 1');
    while (s.movement) assert(stepMovement(s).ok, 'advance to space 1');
    const entry = mover ? executeTerritoryCommand(s, 'player', { kind: 'move', spaceId: 1, target: space }, cardsById) :
      commitInvasion(s, 'player', s.lastLanding, card.instanceId, cardsById);
    assert(entry.ok && s.equipmentDecision, 'start combat with equipment selection');
    return { s, tile };
  }

  function equip(s, item = null, decision = s.equipmentDecision) {
    return commitEquipment(s, decision.actor, decision, item?.instanceId ?? null, cardsById);
  }

  function fight(s, invader, defender) {
    assert(equip(s, invader ? give(s, 'player', invader) : null).ok, 'invader commits');
    const reveal = equip(s, defender ? give(s, 'rival', defender) : null);
    assert(reveal.ok && reveal.encounter, 'both commitments revealed');
    assert(completeInvasion(s, reveal.encounter).ok, 'resolve and settle combat');
    return s.combatResult.fight.strikes[0];
  }

  function transcript(s) {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="combat-title" tabindex="-1"></h2><div class="combat-body"></div><footer class="combat-controls"></footer>';
    document.body.append(dialog);
    try {
      createCombatView(dialog, {}, cardsById, { reducedMotion: true }).render(s);
      return dialog.querySelector('.combat-transcript').textContent;
    } finally {
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  }

  function syntheticScroll(amount) {
    // These two packet sizes are fixtures only. No extra scrolls enter the catalog.
    const { s } = battle(MERC, DWARF, { level: 4, defending: { health: 30 } });
    return resolveCombat(prepareCombat(s.equipmentDecision.battle, { invader: { scrollAttack: amount }, defender: { health: 10 } }));
  }

  check('Water Wisp is immune to physical attacks from Max Health 30', () => {
    const { s } = battle(RAVEN, WATER_WISP, { terrain: 'Water' });
    const hit = fight(s);
    equal([hit.damageType, hit.criticalHit, hit.outgoing, hit.immunity, hit.receivedDamage, hit.dealt, hit.overkill],
      ['physical', true, 30, true, 0, 0, 0], 'physical critical is applied before full immunity');
    equal(pools(hit.health.defender), [30, 0, 10, true], 'no Health pool was touched');
    assert(logged(s, 'Physical immunity') && transcript(s).includes('Critical Hit vs 30 Max HP'), 'log and transcript explain the interaction');
    const zero = battle(MERC, WATER_WISP, { mover: { attack: 0 } });
    const idle = fight(zero.s);
    equal([idle.immunity, idle.outgoing, idle.dealt], [false, 0, 0], 'zero Attack still deals zero when immunity does not apply');
  });

  check('Max Health 40 bypasses Water Wisp immunity at current Health 10', () => {
    const { s, tile } = battle(MERC, WATER_WISP, { mover: { health: 10 }, terrain: 'Water' });
    const hit = fight(s);
    equal([hit.immunity, hit.dealt, hit.damage.terrainBonusHealth, tile.creature.health], [false, 40, 10, 10],
      'permanent Max Health is used; remaining Health persists after capture');
  });

  check('Equipment Health does not change the Water Wisp threshold', () => {
    const { s } = battle(FIRE_WISP, WATER_WISP, { terrain: 'Water' });
    const hit = fight(s, ARMOR, VEST);
    equal([pools(hit.health.invader), pools(hit.health.defender), hit.outgoing, hit.immunity, hit.dealt],
      [[30, 30, 0, true], [30, 20, 10, true], 40, true, 0], 'attacker has 60 total Health but Max Health remains 30');
  });

  check('Smoke Elemental reduces 30 physical damage to 15', () => {
    const { s } = battle(WATER_OGRE, SMOKE);
    const hit = fight(s);
    equal([hit.physicalDamage, hit.reduction, hit.receivedDamage, hit.dealt, hit.health.defender.exposedBaseHealth],
      [30, true, 15, 15, 15], 'half damage is not reapplied in cleanup');
    assert(logged(s, 'Physical damage reduction') && transcript(s).includes('floor(30 ÷ 2) = 15'), 'view and log report the reduction');
  });

  check('Smoke Elemental rounds down 35 physical damage, after any critical', () => {
    const { s } = battle(MERC, SMOKE, { mover: { attack: 35 } });
    const hit = fight(s);
    equal([hit.outgoing, hit.receivedDamage, hit.dealt], [35, 17, 17], 'odd damage rounds down');
    const critical = battle(RAVEN, SMOKE, { terrain: 'Fire' });
    const boosted = fight(critical.s, SWORD);
    equal([boosted.attack, boosted.outgoing, boosted.receivedDamage, pools(boosted.health.defender)], [50, 75, 37, [3, 0, 0, true]],
      'equipment, critical, reduction, then terrain and base');
  });

  check('Fire Scroll advertises 45 against Water Wisp and bypasses immunity and terrain', () => {
    const { s, tile } = battle(FIRE_WISP, WATER_WISP, { terrain: 'Water', level: 4 });
    const hit = fight(s, SCROLL);
    equal([hit.scrollAttack, hit.scrollCriticalHit, hit.outgoing, hit.immunity, hit.dealt, hit.overkill, pools(hit.health.defender)],
      [30, true, 45, false, 30, 15, [0, 0, 40, false]], '45 packet, 30 removed, terrain untouched, target defeated');
    equal([tile.owner, tile.level, tile.element], ['player', 4, 'Water'], 'capture retains the land');
    assert(logged(s, 'Scroll Critical Hit vs Water') && transcript(s).includes('Terrain bypassed'), 'both views explain scroll critical and bypass');
  });

  check('Fire Scroll deals 30 against Smoke Elemental without reduction', () => {
    const { s } = battle(MERC, SMOKE, { terrain: 'Fire', level: 3 });
    const hit = fight(s, SCROLL);
    equal([hit.damageType, hit.reduction, hit.receivedDamage, hit.dealt, pools(hit.health.defender)],
      ['scroll', false, 30, 30, [0, 0, 30, false]], 'Fire takes the unreduced packet');
    const reply = battle(WATER_WISP, SMOKE);
    fight(reply.s, null, SCROLL);
    equal(events(reply.s, 'strike').map(strike => [strike.role, strike.damageType, strike.receivedDamage, strike.defeated]),
      [['invader', 'physical', 10, false], ['defender', 'scroll', 45, true]], 'defending scroll uses the normal reply, not extra initiative');
  });

  check('Fire Scroll gets a 45-damage critical against Air on Fire terrain', () => {
    const { s } = battle(MERC, AIR_OGRE, { terrain: 'Fire' });
    const hit = fight(s, SCROLL, VEST);
    equal([hit.outgoing, hit.dealt, hit.scrollCriticalHit, pools(hit.health.defender)], [45, 45, true, [15, 0, 0, true]],
      'Air affinity qualifies on mismatched terrain; equipment is drained first');
  });

  check('Fire Scroll deals 30 against Earth on Water terrain and against Neutral', () => {
    const { s } = battle(MERC, DWARF, { terrain: 'Water' });
    const hit = fight(s, SCROLL);
    equal([hit.outgoing, hit.dealt, hit.scrollCriticalHit], [30, 30, false], 'Water terrain cannot cause a critical against Earth');
    const neutral = battle(MERC, GOBLIN);
    equal(fight(neutral.s, SCROLL).outgoing, 30, 'Neutral takes base scroll damage');
  });

  check('40 scroll damage defeats an Earth defender with B30/T10/L40', () => {
    const result = syntheticScroll(40);
    equal([result.strikes.length, result.strikes[0].dealt, pools(result.defender)], [1, 40, [0, 0, 40, false]],
      'remaining terrain cannot keep a scroll victim alive or allow retaliation');
  });

  check('25 scroll damage leaves B15/T0/L40 from B30/T10/L40', () => {
    const hit = syntheticScroll(25).strikes[0];
    equal([hit.damage, pools(hit.health.defender)], [{ terrainBonusHealth: 0, temporaryBonusHealth: 10, exposedBaseHealth: 15 },
      [15, 0, 40, true]], 'scroll damage drains only equipment then persistent Health');
  });

  check('Combat Attack and adjacency never increase scroll damage', () => {
    for (const adjacency of [false, true]) {
      const { s } = battle(FIRE_WISP, DWARF, { adjacency });
      const hit = fight(s, SCROLL);
      equal([hit.attack, hit.criticalHit, hit.outgoing], [adjacency ? 50 : 40, false, 30], 'Fire Wisp Attack bonuses do not enter the scroll formula');
    }
    const { s } = battle(RAVEN, GOBLIN);
    // Pure resolver fixture only: Raven is forbidden to equip scrolls in play.
    const hit = resolveCombat(prepareCombat(s.equipmentDecision.battle, { invader: { attack: 30, scrollAttack: 30 } })).strikes[0];
    equal([hit.attack, hit.criticalHit, hit.outgoing], [50, false, 30], 'ordinary Critical Hit and equipment Attack cannot modify scrolls');
  });

  check('Surviving Skeleton Guard regenerates to 40 after strikes', () => {
    const { s, tile } = battle(MERC, GUARD, { defending: { health: 18 } });
    const hit = fight(s, null, ARMOR);
    const [heal] = events(s, 'regeneration');
    equal([pools(hit.health.defender), heal.from, heal.to, pools(heal.health.defender), tile.creature.health],
      [[8, 0, 0, true], 8, 40, [40, 0, 0, true], 40], 'regeneration restores only persistent Health before final writeback');
    assert(Object.isFrozen(heal.health.defender) && logged(s, 'regenerated after the strikes') && transcript(s).includes('8 → 40'),
      'immutable regeneration frame, live log and transcript');
  });

  check('Defeated Skeleton Guard does not regenerate', () => {
    const { s, tile } = battle(MERC, GUARD);
    const original = tile.creature.instance;
    fight(s);
    equal([events(s, 'strike').length, events(s, 'regeneration').length, tile.owner, s.creatureDeaths[0].instance],
      [1, 0, 'player', original], 'lethal hit prevents retaliation and regeneration');
  });

  check('Regeneration creates no extra strike, including with First strike', () => {
    const { s, tile } = battle(DWARF, GUARD, { defending: { health: 25 } });
    fight(s, null, ROCK);
    const sequence = s.combatResult.record.events.filter(event => ['strike', 'regeneration', 'survival'].includes(event.type));
    equal(sequence.map(event => [event.type, event.role]), [['strike', 'defender'], ['strike', 'invader'],
      ['regeneration', 'defender'], ['survival', undefined]], 'two strikes precede healing');
    equal([sequence[1].health.defender.exposedBaseHealth, tile.creature.health], [5, 40], 'regeneration waits for the last strike');
  });

  check('Skeleton Guard cannot equip Fire Scroll on either side', () => {
    for (const role of ['invader', 'defender']) {
      const { s } = role === 'invader' ? battle(GUARD, MERC) : battle(MERC, GUARD);
      if (role === 'defender') assert(equip(s).ok, 'invader passes');
      const scroll = give(s, s.equipmentDecision.actor, SCROLL);
      const before = JSON.stringify(s);
      const rejected = equip(s, scroll);
      assert(!rejected.ok && rejected.reason.includes('Forbidden equipment category: Scroll'), 'Scroll category is rejected');
      equal(JSON.stringify(s), before, 'rejection is atomic');
    }
  });

  check('Fire Scroll charges and spends the exact copy once, even if never fired', () => {
    for (const loses of [false, true]) {
      const { s } = loses ? battle(MERC, RAT, { defending: { attack: 40 } }) : battle(MERC, WATER_WISP);
      const p = s.participants.player;
      const scroll = give(s, 'player', SCROLL), twin = give(s, 'player', SCROLL);
      const decision = s.equipmentDecision;
      p.crystals = 59;
      assert(equip(s, scroll).reason?.includes('requires 60 C'), 'cannot reserve at 59 C');
      p.crystals = 100;
      assert(equip(s, scroll).ok && !equip(s, twin, decision).ok, 'one concealed commitment only');
      equal([p.crystals, p.hand, p.spent, s.combatEncounter], [100, [scroll, twin], [], null], 'no cost, removal or reveal yet');
      const { encounter } = equip(s);
      assert(encounter?.invader.equipment.instance === scroll, 'reveal references the exact copy');
      equal([p.crystals, p.hand, p.spent], [40, [twin], []], 'pay 60 and remove once at reveal');
      assert(completeInvasion(s, encounter).ok && !completeInvasion(s, encounter).ok, 'settlement is one-shot');
      assert(p.spent[0] === scroll && p.hand[0] === twin, 'the exact selected copy is spent and the twin stays in hand');
      equal([p.crystals, p.spent.length, s.battleHistory.length, s.combatResult.outcome, events(s, 'strike').map(hit => hit.damageType)],
        [loses ? 20 : 40, 1, 1, loses ? 'defended' : 'captured', [loses ? 'physical' : 'scroll']], 'one item charge and only the actual strike');
    }
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Manual Play is separate.');
}).catch(fail);
