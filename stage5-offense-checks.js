import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { INVASION, prepareCombat } from './combat.js';
import { chooseTurnOrder, commitRoll, stepMovement, commitInvasion, executeTerritoryCommand, commitEquipment,
  completeInvasion } from './pre-spell-fixtures.js';
import { createCombatView } from './combat-view.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const RAT = 'card_18', MERC = 'card_16', GOBLIN = 'card_19', WISP = 'card_94', RAVEN = 'card_195';
const ROCK = 'card_308', ARMOR = 'card_261', SWORD = 'card_288';
const copy = id => expandRecipe({ [id]: 1 })[0];
const give = (s, actor, id) => {
  const card = copy(id);
  s.participants[actor].hand.push(card);
  return card;
};
const event = (s, type) => s.combatResult.record.events.find(entry => entry.type === type);
const order = result => result.fight.strikes.map(strike => strike.role);

function run({ cardsById }) {
  function claim(s, space, id, owner, stats = {}) {
    const { attack, health, maxHealth } = cardsById[id];
    const creature = { instance: copy(id), attack, health, maxHealth, ...stats };
    return Object.assign(s.territories[space], { owner, creature });
  }

  function rollTo(s, space) {
    chooseTurnOrder(s, () => 0);
    assert(commitRoll(s, 'player', () => (space - .5) / 6).ok, 'roll to fixture territory');
    while (s.movement) assert(stepMovement(s).ok, 'traverse the route');
  }

  function landing(invader, defender, stats, { ally = false } = {}) {
    const s = createInitialState();
    claim(s, 1, defender, 'rival', stats);
    if (ally) claim(s, 2, GOBLIN, 'player');
    const card = give(s, 'player', invader);
    rollTo(s, 1);
    assert(commitInvasion(s, 'player', s.lastLanding, card.instanceId, cardsById).ok, 'commit landing invasion');
    return s;
  }

  function moving(invader, defender, { stats, ally = false, terrain } = {}) {
    const s = createInitialState();
    claim(s, 1, invader, 'player', stats).level = 3;
    const tile = claim(s, 2, defender, 'rival');
    if (terrain) tile.element = terrain;
    if (ally) claim(s, 3, GOBLIN, 'player');
    rollTo(s, 1);
    const command = executeTerritoryCommand(s, 'player', { kind: 'move', spaceId: 1, target: 2 }, cardsById);
    assert(command.ok && command.battle?.kind === INVASION.MOVEMENT, 'commit ordinary movement invasion');
    return s;
  }

  function equip(s, item = null, decision = s.equipmentDecision) {
    return commitEquipment(s, decision.actor, decision, item?.instanceId ?? null, cardsById);
  }

  function settle(s, encounter) {
    assert(completeInvasion(s, encounter).ok, 'resolve and settle shared combat');
    return s.combatResult;
  }

  function fight(s, invader = null, defender = null) {
    assert(equip(s, invader).ok, 'invader commits');
    const reveal = equip(s, defender);
    assert(reveal.ok && reveal.encounter, 'defender commits; both reveal');
    return settle(s, reveal.encounter);
  }

  function resultText(s) {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="combat-title" tabindex="-1"></h2><div class="combat-body"></div><footer class="combat-controls"></footer>';
    document.body.append(dialog);
    try {
      createCombatView(dialog, {}, cardsById, { reducedMotion: true }).render(s);
      return dialog.querySelector('.combat-body').textContent;
    } finally {
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  }

  check('Defending Rat attacks before an ordinary invader', () => {
    const s = landing(MERC, RAT);
    const result = fight(s);
    equal([result.encounter.invader.initiative, result.encounter.defender.initiative, order(result)],
      [0, 1, ['defender', 'invader']], 'rank beats role');
    equal(s.territories[1].creature.health, 20, 'Rat injury persists on the captured territory');
    assert(resultText(s).includes('Defender strikes first: First strike (+1) vs Ordinary (0)'), 'view explains defender-first order');
  });

  check('Rat versus Rat goes invader first on equal initiative', () => {
    const s = landing(RAT, RAT);
    const result = fight(s);
    equal([result.encounter.invader.initiative, result.encounter.defender.initiative, event(s, 'prepare').attackOrder, order(result)],
      [1, 1, ['invader', 'defender'], ['invader']], 'first-strike tie and no reply after defeat');
  });

  check('Rat with Rock has rank +1 and can strike only once', () => {
    const s = landing(RAT, RAT);
    const result = fight(s, give(s, 'player', ROCK), give(s, 'rival', ARMOR));
    equal([result.encounter.invader.intrinsicFirstStrike, result.encounter.invader.equipment.firstStrike,
      result.encounter.invader.initiative, result.encounter.defender.initiative, order(result)],
      [true, true, 1, 1, ['invader', 'defender']], 'both sources are present without stacking rank or strikes');
    assert(resultText(s).includes('First strike (+1) · Rat + Rock'), 'view shows both sources as one rank');
    const bothLive = landing(RAT, 'card_189');
    const held = fight(bothLive, give(bothLive, 'player', ROCK));
    equal([order(held), held.outcome], [['invader', 'defender'], 'retreat'], 'no extra attack even when both survive');
  });

  check('Rock gives an ordinary creature First strike, +10 Attack and +10 temporary Health', () => {
    const s = landing(MERC, GOBLIN);
    const result = fight(s, null, give(s, 'rival', ROCK));
    const { defender } = result.encounter;
    equal([cardsById[ROCK].itemType, defender.initiative, defender.intrinsicFirstStrike, defender.equipmentAttack,
      defender.combatAttack, defender.temporaryBonusHealth, defender.permanentMaxHealth, order(result)],
      ['Tool', 1, false, 10, 30, 10, 30, ['defender', 'invader']], 'all Rock effects on an otherwise ordinary defender');
  });

  check('Rock costs 40 and its exact copy is consumed once', () => {
    const s = landing(MERC, GOBLIN);
    const p = s.participants.player;
    const rock = give(s, 'player', ROCK), twin = give(s, 'player', ROCK);
    const first = s.equipmentDecision;
    p.crystals = 39;
    const before = JSON.stringify(s);
    assert(equip(s, rock).reason?.includes('requires 40 C'), '39 C is insufficient');
    equal(JSON.stringify(s), before, 'unaffordable attempt leaves public state untouched');
    p.crystals = 40;
    assert(equip(s, rock).ok && !equip(s, twin, first).ok, 'exactly one commitment with exact funds');
    equal([p.crystals, p.hand, p.spent, s.combatEncounter, s.equipmentDecision.battle.invader.initiative],
      [40, [rock, twin], [], null, undefined], 'choice still concealed before defender commits');
    const second = s.equipmentDecision;
    const { encounter } = equip(s);
    assert(encounter?.invader.equipment.instance === rock && !equip(s, null, second).ok, 'exact copy revealed once');
    equal([p.crystals, p.hand, p.spent], [0, [twin], []], 'pay once on reveal; not yet spent');
    settle(s, encounter);
    assert(!completeInvasion(s, encounter).ok && p.spent[0] === rock, 'exact copy spent; second settlement rejected');
    equal([p.crystals, p.hand, p.spent.length], [0, [twin], 1], 'no duplicate charge or spend');
  });

  check('Invading Fire Wisp has 40 Attack before equipment and adjacency', () => {
    const s = landing(WISP, MERC, undefined, { ally: true });
    const { invader } = fight(s, give(s, 'player', SWORD)).encounter;
    equal([invader.permanentAttack, invader.intrinsicAttack, invader.permanentAttack + invader.intrinsicAttack,
      invader.equipmentAttack, invader.adjacencyAttack, invader.combatAttack], [20, 20, 40, 30, 10, 80], 'invasion Attack combines with other sources');
    assert(resultText(s).includes('Invasion bonus: +20 combat ATK'), 'view identifies the temporary bonus');
  });

  check('Defending Fire Wisp has 20 Attack before equipment and adjacency', () => {
    const s = landing(GOBLIN, WISP);
    const result = fight(s);
    const { permanentAttack, intrinsicAttack, combatAttack } = result.encounter.defender;
    equal([permanentAttack, intrinsicAttack, combatAttack, result.fight.strikes[1]?.attack], [20, 0, 20, 20], 'no invasion bonus on defense');
  });

  check('Fire Wisp also gains +20 Attack during a movement invasion', () => {
    const s = moving(WISP, GOBLIN);
    const instance = s.equipmentDecision.battle.invader.instance;
    const result = fight(s);
    equal([result.encounter.invader.combatAttack, result.encounter.invader.adjacencyAttack, result.record.deploymentCost,
      result.outcome, s.territories[1].level, s.territories[1].owner, result.toll],
      [40, 0, 0, 'captured', 1, null, null], 'free movement invasion with origin vacated before adjacency');
    assert(s.territories[2].creature.instance === instance, 'same mover captures');
  });

  check('Raven deals 30 with Attack 20 against a Max Health 30 creature', () => {
    const s = landing(RAVEN, GOBLIN);
    const { attack, physicalDamage, dealt, criticalHit } = fight(s).fight.strikes[0];
    equal([attack, physicalDamage, dealt, criticalHit], [20, 30, 30, true], 'critical multiplies damage, not Attack');
    equal(s.territories[1].creature.attack, 20, 'captured Raven keeps its permanent Attack');
    assert(resultText(s).includes('Critical Hit vs 30 Max HP'), 'strike transcript explains the threshold');
  });

  check('Raven deals 20 against Max Health 40, even at 20 current Health', () => {
    const s = landing(RAVEN, MERC, { health: 20 });
    const { attack, physicalDamage, dealt, criticalHit } = fight(s).fight.strikes[0];
    equal([attack, physicalDamage, dealt, criticalHit], [20, 20, 20, false], 'current Health is not the threshold');
  });

  check('Terrain and Armor cannot turn off a qualifying critical hit', () => {
    const s = landing(RAVEN, WISP);
    const strike = fight(s, null, give(s, 'rival', ARMOR)).fight.strikes[0];
    equal([strike.criticalHit, strike.physicalDamage, strike.damage],
      [true, 30, { terrainBonusHealth: 10, temporaryBonusHealth: 20, exposedBaseHealth: 0 }], 'critical passes through normal damage pools');
    const odd = moving(RAVEN, WISP, { stats: { attack: 21 }, ally: true, terrain: 'Fire' });
    const rounded = fight(odd, give(odd, 'player', ROCK), give(odd, 'rival', ARMOR)).fight.strikes[0];
    equal([rounded.attack, rounded.physicalDamage, rounded.dealt, rounded.criticalHit], [41, 61, 61, true],
      'full Attack includes equipment and adjacency, then critical rounds down');
  });

  check('A creature defeated by First strike never retaliates', () => {
    const s = landing(GOBLIN, RAT, { attack: 30 });
    const result = fight(s);
    equal([order(result), result.outcome, s.territories[1].creature.health, result.toll],
      [['defender'], 'defended', 10, 20], 'lethal defending First strike skips invader attack and preserves landing toll');
  });

  check('Combat cleanup removes temporary modifiers without changing permanent stats', () => {
    const s = moving(WISP, GOBLIN, { ally: true, stats: { health: 24 } });
    const result = fight(s, give(s, 'player', ROCK));
    const { combatAttack, temporaryBonusHealth, initiative } = result.fight.invader;
    equal([combatAttack, temporaryBonusHealth, initiative], [60, 10, 1], 'fight used invasion, adjacency and Rock bonuses');
    const survivor = s.territories[2].creature;
    equal([survivor.attack, survivor.health, survivor.maxHealth, Object.keys(survivor).sort(), s.combatEncounter],
      [20, 24, 30, ['attack', 'health', 'instance', 'maxHealth'], null], 'board keeps only identity and persistent stats');
    const cleanup = event(s, 'settlement').health.invader;
    equal([cleanup.exposedBaseHealth, cleanup.temporaryBonusHealth, cleanup.terrainBonusHealth], [24, 0, 0], 'record shows protection removed without healing');
    const next = landing(GOBLIN, WISP, { attack: survivor.attack, health: survivor.health, maxHealth: survivor.maxHealth });
    const { defender } = prepareCombat(next.equipmentDecision.battle);
    equal([defender.combatAttack, defender.temporaryBonusHealth, defender.initiative], [20, 0, 0], 'subsequent defense does not inherit any modifiers');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Manual Play is separate.');
}).catch(fail);
