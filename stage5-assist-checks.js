import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { chooseTurnOrder, commitRoll, stepMovement, commitInvasion, executeTerritoryCommand,
  commitEquipment, completeInvasion, acknowledgeCombat } from './pre-spell-fixtures.js';
import { chooseRivalEquipment } from './rival-fixture-tools.js';
import { createCombatView } from './combat-view.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const MERC = 'card_16', RAT = 'card_18', GOBLIN = 'card_19', GUARD = 'card_50', FLAME = 'card_72';
const MINOTAUR = 'card_91', WATER = 'card_108', SQUIRREL = 'card_183', WALL = 'card_189', TREEFOLK = 'card_193';
const ARMOR = 'card_261', SCROLL = 'card_274', SWORD = 'card_288', SPELL = 'card_347';
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const give = (s, actor, cardId) => {
  const card = copy(cardId);
  s.participants[actor].hand.push(card);
  return card;
};

function run({ cardsById }) {
  function battle(invader, defender, { actor = 'player', terrain = 'Fire', defending = {}, moving = false, defs = cardsById } = {}) {
    const s = createInitialState();
    const opponent = actor === 'player' ? 'rival' : 'player';
    const space = moving ? 2 : 1;
    const claim = (id, cardId, owner, stats = {}) => {
      const { attack, health, maxHealth } = defs[cardId];
      return Object.assign(s.territories[id], { owner, creature: { instance: copy(cardId), attack, health, maxHealth, ...stats } });
    };
    const tile = claim(space, defender, opponent, defending);
    tile.element = terrain;
    const origin = moving ? claim(1, invader, actor) : null;
    const deployed = moving ? origin.creature.instance : give(s, actor, invader);
    chooseTurnOrder(s, () => actor === 'player' ? 0 : .9);
    assert(commitRoll(s, actor, () => 0).ok, 'commit roll to space 1');
    while (s.movement) assert(stepMovement(s).ok, 'advance movement');
    const entry = moving ? executeTerritoryCommand(s, actor, { kind: 'move', spaceId: 1, target: space }, defs) :
      commitInvasion(s, actor, s.lastLanding, deployed.instanceId, defs);
    assert(entry.ok && s.equipmentDecision, 'enter shared equipment phase');
    return { s, tile, origin, deployed, defs, battle: s.equipmentDecision.battle };
  }

  const equip = (f, card = null, decision = f.s.equipmentDecision) =>
    commitEquipment(f.s, decision.actor, decision, card?.instanceId ?? null, f.defs);
  function reveal(f, invader = null, defender = null) {
    assert(equip(f, invader).ok, 'invader locks its slot');
    const { encounter } = equip(f, defender);
    assert(encounter, 'defender commits and both reveal');
    return encounter;
  }
  function resolve(f, encounter) {
    assert(completeInvasion(f.s, encounter).ok, 'resolve and settle once');
    return f.s.combatResult;
  }

  check('Only Squirrel and Treefolk can use a supporting creature instead of an item', () => {
    for (const [wearer, forbidden, category] of [[SQUIRREL, SCROLL, 'Scroll'], [TREEFOLK, SWORD, 'Weapon']]) {
      const f = battle(wearer, MERC);
      const support = give(f.s, 'player', GOBLIN);
      const item = give(f.s, 'player', forbidden);
      const spell = give(f.s, 'player', SPELL);
      assert(equip(f, item).reason?.includes(`Forbidden equipment category: ${category}`), 'ordinary equipment restriction still applies');
      assert(!equip(f, spell).ok, 'spells are not assists');
      const { equipment } = reveal(f, support).invader;
      assert(equipment.assist && equipment.instance === support, 'legal creature assist despite item restriction');
    }
  });

  check('Mercenary cannot use a creature assist', () => {
    const f = battle(MERC, GOBLIN);
    const support = give(f.s, 'player', SQUIRREL);
    const before = JSON.stringify(f.s);
    assert(equip(f, support).reason?.includes('does not have Creature assist'), 'ability must belong to combatant, not support');
    equal(JSON.stringify(f.s), before, 'illegal assist leaves state untouched');
  });

  check('Squirrel with Mercenary has 60 Attack and 70 non-terrain Health', () => {
    const f = battle(SQUIRREL, GOBLIN);
    const invader = reveal(f, give(f.s, 'player', MERC)).invader;
    equal([invader.combatAttack, invader.exposedBaseHealth + invader.temporaryBonusHealth, invader.adjacencyAttack,
      invader.permanentAttack, invader.permanentMaxHealth], [60, 70, 0, 20, 30], 'assist adds printed 40 Attack and 40 Health without changing permanent or adjacency stats');
  });

  check('Defending Treefolk with Stone Wall has 30 Attack and 90 non-terrain Health', () => {
    const f = battle(MERC, TREEFOLK, { terrain: 'Earth' });
    const defender = reveal(f, null, give(f.s, 'rival', WALL)).defender;
    equal([defender.combatAttack, defender.exposedBaseHealth + defender.temporaryBonusHealth, defender.terrainBonusHealth,
      defender.adjacencyAttack, defender.equipmentAttack, defender.permanentMaxHealth], [30, 90, 10, 0, 0, 30], '0 Attack and 60 temporary Health; terrain remains separate');
  });

  check('Supporting Rat contributes stats but not First strike or an attack', () => {
    const f = battle(SQUIRREL, RAT);
    const e = reveal(f, give(f.s, 'player', RAT));
    const { fight } = resolve(f, e);
    equal([e.invader.equipmentAttack, e.invader.temporaryBonusHealth, e.invader.initiative, e.defender.initiative,
      fight.strikes.map(hit => hit.role)], [20, 10, 0, 1, ['defender', 'invader']], 'only the actual Rat has First strike');
  });

  check('Supporting Skeleton Guard does not grant regeneration', () => {
    const f = battle(GOBLIN, TREEFOLK, { defending: { health: 10 } });
    const e = reveal(f, null, give(f.s, 'rival', GUARD));
    const { fight } = resolve(f, e);
    equal([e.defender.equipmentAttack, e.defender.temporaryBonusHealth, fight.regeneration.length, f.tile.creature.health],
      [30, 40, 0, 10], 'an injured Treefolk stays injured');
  });

  check('Defensive Living Flame can support without becoming a combatant', () => {
    const f = battle(SQUIRREL, GOBLIN);
    const flame = give(f.s, 'player', FLAME);
    const e = reveal(f, flame);
    const result = resolve(f, e);
    equal([e.invader.equipmentAttack, e.invader.temporaryBonusHealth, result.fight.strikes.length, f.tile.creature.instance],
      [30, 50, 1, f.deployed], 'capture deploys only the original Squirrel');
  });

  check('Assistance ignores terrain, territory ownership and summon-only discards', () => {
    const defs = { ...cardsById, [FLAME]: { ...cardsById[FLAME], health: 5, summonRequirements: { ownedTerrains: ['Earth'], discardCount: 2 } } };
    const f = battle(TREEFOLK, GOBLIN, { terrain: 'Water', defs });
    assert(defs[FLAME].forbiddenTerrains.includes(f.tile.element), 'fixture puts Living Flame on a forbidden deployment terrain');
    const flame = give(f.s, 'player', FLAME);
    const e = reveal(f, flame);
    equal([e.invader.equipment.instance, e.invader.temporaryBonusHealth, f.s.participants.player.hand.length], [flame, 50, 0],
      'uses printed Max Health, no owned Earth land or additional cards needed');
  });

  check('The same slot cannot combine two assists or an assist and an item', () => {
    for (const firstIsAssist of [true, false]) {
      const f = battle(SQUIRREL, MERC);
      const assist = give(f.s, 'player', GOBLIN), second = give(f.s, 'player', RAT), item = give(f.s, 'player', ARMOR);
      const first = firstIsAssist ? assist : item;
      const decision = f.s.equipmentDecision;
      assert(equip(f, first).ok, 'first choice locked');
      for (const rejected of [firstIsAssist ? item : assist, second, null]) assert(!equip(f, rejected, decision).ok, 'locked slot cannot be overwritten');
      assert(equip(f).encounter?.invader.equipment.instance === first, 'reveal contains exactly the original choice');
    }
  });

  check('Unaffordable support and a card from the opposing hand are rejected atomically', () => {
    const f = battle(SQUIRREL, GOBLIN);
    const own = give(f.s, 'player', MERC), foreign = give(f.s, 'rival', GOBLIN);
    f.s.participants.player.crystals = 39;
    const before = JSON.stringify(f.s);
    assert(equip(f, own).reason?.includes('requires 40 C'), 'needs full printed cost');
    assert(equip(f, foreign).reason?.includes('your own hand'), 'must be a physical copy in your own hand');
    equal(JSON.stringify(f.s), before, 'no commitment, charges or removals on failure');
  });

  check('The exact supporting copy is paid and spent once, without destruction', () => {
    const f = battle(SQUIRREL, MERC);
    const p = f.s.participants.player;
    const support = give(f.s, 'player', MERC), twin = give(f.s, 'player', MERC), armor = give(f.s, 'rival', ARMOR);
    const initialCash = p.crystals;
    assert(equip(f, support).ok, 'commit privately');
    equal([p.crystals, p.hand, p.spent, f.s.combatEncounter], [initialCash, [support, twin], [], null], 'concealed until both lock');
    const { encounter } = equip(f, armor);
    equal([p.crystals, p.hand, p.spent], [initialCash - 40, [twin], []], 'pay and remove the selected copy at reveal');
    const result = resolve(f, encounter);
    assert(!completeInvasion(f.s, encounter).ok && p.spent[0] === support && !p.hand.includes(support), 'single spend, no support return');
    equal([result.outcome, result.toll, p.crystals, p.spent.length, f.s.creatureDeaths.length, f.s.battleHistory.length],
      ['retreat', 20, initialCash - 60, 1, 0, 1], 'only toll follows; no deaths or duplicate settlement');
    assert(Object.isFrozen(result.record.fighters.invader.equipment) && result.record.fighters.invader.equipment.assist,
      'record keeps the revealed assist as an immutable loadout');
  });

  check('Unused assist Health disappears without healing injuries', () => {
    const f = battle(GOBLIN, SQUIRREL, { defending: { health: 12 } });
    const result = resolve(f, reveal(f, null, give(f.s, 'rival', WALL)));
    const cleanup = result.record.events.find(event => event.type === 'settlement').health.defender;
    equal([result.fight.defender.temporaryBonusHealth, cleanup.temporaryBonusHealth, f.tile.creature.health,
      f.tile.creature.maxHealth, f.tile.creature.attack], [40, 0, 12, 30, 20], 'remaining support buffer is discarded, not converted to Health');
  });

  check('Rival and a human defender use the same concealed assist rules', () => {
    const f = battle(SQUIRREL, TREEFOLK, { actor: 'rival' });
    give(f.s, 'rival', MINOTAUR); // Same stats as Mercenary, higher cost, earlier in hand.
    const merc = give(f.s, 'rival', MERC);
    const selected = chooseRivalEquipment(f.s, f.battle, 'invader', cardsById);
    equal(selected, merc.instanceId, 'Rival compares Pass and affordable assists, preferring the cheaper equivalent assist');
    const wall = give(f.s, 'player', WALL);
    const publicParticipants = () => Object.fromEntries(Object.entries(f.s.participants)
      .map(([id, { crystals, hand }]) => [id, { crystals, hand: [...hand] }]));
    const before = publicParticipants();
    assert(equip(f, merc).ok, 'Rival can lock the assist through the same rules');
    equal(publicParticipants(), before, 'wallets and hands stay public but unchanged until reveal');

    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="combat-title" tabindex="-1"></h2><div class="combat-body"></div><footer class="combat-controls"></footer>';
    document.body.append(dialog);
    const session = { chooseEquipment: (decision, id) => commitEquipment(f.s, 'player', decision, id, cardsById).ok };
    const view = createCombatView(dialog, session, cardsById, { reducedMotion: true });
    const body = dialog.querySelector('.combat-body');
    try {
      view.render(f.s);
      assert(!body.textContent.includes('Mercenary') && body.textContent.includes('Equipment: Not revealed'), 'human cannot see the sealed Rival assist');
      const button = [...dialog.querySelectorAll('button')].find(el => el.textContent === 'Assist with Stone Wall');
      assert(button && !button.disabled && body.textContent.includes('Combat ATK +0 · Temporary HP +60'), 'human sees the legal assist and both exact bonuses');
      button.click();
      const encounter = f.s.combatEncounter;
      assert(encounter?.invader.equipment.instance === merc && encounter.defender.equipment.instance === wall, 'both exact copies revealed together');
      view.render(f.s);
      assert(body.textContent.includes('Creature assist: Mercenary') && body.textContent.includes('Creature assist: Stone Wall'), 'both assists identified at reveal');
      resolve(f, encounter);
      view.render(f.s);
      assert(body.querySelector('.combat-transcript').textContent.includes('Defender chose Stone Wall') &&
        f.s.combatResult.record.fighters.defender.equipment.assist, 'transcript identifies the defender’s recorded assist card');
    } finally {
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  });

  check('Movement settlement, scrolls and intrinsic physical defenses still work with assists', () => {
    const f = battle(SQUIRREL, WATER, { moving: true, terrain: 'Water' });
    const e = reveal(f, give(f.s, 'player', MERC), give(f.s, 'rival', SCROLL));
    const result = resolve(f, e);
    equal(result.fight.strikes.map(hit => [hit.damageType, hit.immunity, hit.dealt, hit.damage.temporaryBonusHealth]),
      [['physical', true, 0, 0], ['scroll', false, 30, 30]], 'Water Wisp checks permanent Max Health; its scroll drains assist Health');
    equal([f.origin.owner, f.origin.creature, f.tile.owner, f.tile.creature.health, result.outcome, result.toll],
      [null, null, 'rival', 30, 'retreat', null], 'movement origin remains vacant; no landing toll after hold');
    assert(acknowledgeCombat(f.s, result) && !acknowledgeCombat(f.s, result), 'Continue acknowledges exactly once');
    const opposite = battle(RAT, TREEFOLK);
    const hit = resolve(opposite, reveal(opposite, null, give(opposite.s, 'rival', WATER))).fight.strikes[0];
    equal([hit.immunity, hit.dealt, hit.damage.temporaryBonusHealth], [false, 20, 20], 'supporting Water Wisp does not transfer immunity');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Manual Play is separate.');
}).catch(fail);
