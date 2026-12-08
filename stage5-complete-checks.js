import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { ABILITY, hasAbility, INITIATIVE, INVASION } from './combat.js';
import { checkEquipment } from './equipment.js';
import { chooseRivalMovement } from './rival-fixture-tools.js';
import { createTerritoryView } from './territory-view.js';
import { renderCardDetail } from './card-detail.js';
import { cardRulesText } from './phase-40-card-text.js';
import { PHASES, chooseTurnOrder, commitRoll, stepMovement, checkSummon, checkInvasion, commitInvasion,
  executeTerritoryCommand, previewTerritoryCommand, commitEquipment, completeInvasion, acknowledgeCombat,
  previewLiquidation, liquidateTerritory, createSession } from './pre-spell-fixtures.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const MERC = 'card_16', RAT = 'card_18', GOBLIN = 'card_19', GUARD = 'card_50', FLAME = 'card_72';
const WISP = 'card_94', WATER = 'card_108', SQUIRREL = 'card_183', WALL = 'card_189', RAVEN = 'card_195';
const ARMOR = 'card_261', SCROLL = 'card_274', VEST = 'card_286', SWORD = 'card_288', MACE = 'card_289', ROCK = 'card_308';
const activate = { kind: 'activate', spaceId: 3, target: 4 };
const copy = id => expandRecipe({ [id]: 1 })[0];
const wallet = s => [s.participants.player.crystals, s.participants.rival.crystals];

function run({ cardsById }) {
  function claim(s, id, actor, cardId, { level = 1, ...stats } = {}) {
    const { attack, health, maxHealth } = cardsById[cardId];
    return Object.assign(s.territories[id], { owner: actor, level, creature: { instance: copy(cardId), attack, health, maxHealth, ...stats } });
  }
  function give(s, actor, cardId) {
    const card = copy(cardId);
    s.participants[actor].hand.push(card);
    return card;
  }
  function land(s, actor = 'player', start = 0) {
    chooseTurnOrder(s, () => actor === 'player' ? 0 : .8);
    s.participants[actor].position = start;
    assert(commitRoll(s, actor, () => 0).ok && stepMovement(s).done, 'complete a one-space roll');
  }
  function moving({ actor = 'player', level = 3, card = FLAME } = {}) {
    const s = createInitialState();
    const origin = claim(s, 3, actor, card, { level });
    origin.status = 'fixture status';
    land(s, actor, 2);
    return { s, origin, instance: origin.creature.instance };
  }
  const preview = (s, command = activate) => previewTerritoryCommand(s, s.activeParticipant, command, cardsById);
  const commit = (s, command = activate) => executeTerritoryCommand(s, s.activeParticipant, command, cardsById);
  function landing(attacker, defender, { element = 'Fire', level = 1, health } = {}) {
    const s = createInitialState();
    const tile = claim(s, 1, 'rival', defender, { level, ...(health === undefined ? {} : { health }) });
    tile.element = element;
    const card = give(s, 'player', attacker);
    land(s);
    assert(commitInvasion(s, 'player', s.lastLanding, card.instanceId, cardsById).ok, 'landing invasion committed');
    return { s, tile };
  }
  function lock(s, item = null) {
    const decision = s.equipmentDecision;
    return commitEquipment(s, decision.actor, decision, item?.instanceId ?? null, cardsById);
  }
  function settle(s, encounter) {
    assert(encounter && completeInvasion(s, encounter).ok, 'settle revealed encounter');
    assert(!completeInvasion(s, encounter).ok, 'cannot settle a second time');
    return s.combatResult;
  }
  function fight(s, invader = null, defender = null) {
    assert(lock(s, invader && give(s, 'player', invader)).ok, 'lock invader choice');
    return settle(s, lock(s, defender && give(s, 'rival', defender)).encounter);
  }

  check('Living Flame can activate, but cannot move normally or invade from hand', () => {
    const { s, origin } = moving();
    assert(preview(s, { ...activate, kind: 'move' }).reason.includes('Defensive') && preview(s).ok, 'only its activated movement bypasses Defensive');
    for (const [field, value] of [['commandSpaces', []], ['boardActionUsed', true], ['phase', PHASES.MOVE], ['activeParticipant', 'rival'], ['tollObligation', { status: 'pending' }]]) {
      const old = s[field]; s[field] = value;
      assert(!previewTerritoryCommand(s, 'player', activate, cardsById).ok, `${field} blocks activation`);
      s[field] = old;
    }
    origin.creature.instance = copy(GOBLIN);
    assert(!preview(s).ok, 'no other creature may activate');
    const enemy = createInitialState(); claim(enemy, 1, 'rival', GOBLIN);
    const flame = give(enemy, 'player', FLAME); land(enemy);
    assert(checkInvasion(enemy, 'player', flame.instanceId, cardsById).reason.includes('Defensive'), 'hand invasion remains forbidden');
    const { name, rarity, element, attack, health, maxHealth, costCrystals, forbiddenTerrains, forbiddenEquipment } = cardsById[FLAME];
    equal([name, rarity, element, attack, health, maxHealth, costCrystals, forbiddenTerrains, forbiddenEquipment],
      ['Living Flame', 'Common', 'Fire', 30, 50, 50, 40, ['Water'], ['Armor', 'Scroll']], 'printed definition');
  });
  check('Vacant movement costs 30, preserves an injured instance, and cancel is atomic', () => {
    const queue = [];
    let s;
    const game = createSession({ cardsById, rng: () => 0, schedule: fn => queue.push(fn), render: state => { s = state; } });
    game.start();
    const p = s.participants.player;
    p.position = 2; p.crystals = 29;
    const origin = claim(s, 3, 'player', FLAME, { level: 3, attack: 34, health: 17, maxHealth: 54 });
    origin.status = 'old';
    const { instance } = origin.creature;
    assert(game.roll(), 'roll'); queue.shift()(); game.inspect(3);
    assert(!game.previewCommand(activate).ok && !commit(s).ok, '29 C is insufficient');
    p.crystals = 30;
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="territory-title"></h2><select id="command-kind"><option value="improve">Improve</option><option value="activate" hidden disabled>Activated Ability</option></select><label id="target-label"></label><select id="command-target"></select><div id="command-preview"></div><button id="command-confirm">Confirm</button><button id="command-cancel">Cancel</button>';
    document.body.append(dialog);
    try {
      const view = createTerritoryView(dialog, game, cardsById, document.createElement('div'));
      const before = JSON.stringify(s), landingEvent = s.lastLanding;
      const option = dialog.querySelector('option[value="activate"]');
      view.open(s, 3);
      assert(!option.hidden && !option.disabled, 'activation shown for Living Flame');
      option.parentElement.value = 'activate'; option.parentElement.dispatchEvent(new Event('change'));
      const text = dialog.querySelector('#command-preview').textContent;
      for (const phrase of ['Space 3', 'vacant Level 1', 'vacant Space 4', '30 crystals']) assert(text.includes(phrase), `preview shows ${phrase}`);
      dialog.querySelector('#command-cancel').click();
      equal(JSON.stringify(s), before, 'cancel leaves wallet, occupancy and action alone');
      const quote = game.previewCommand(activate);
      assert(quote.ok && game.confirmCommand(quote) && !game.confirmCommand(quote) && !commit(s).ok, 'one confirmation and one board action');
      equal([p.crystals, p.position, origin.owner, origin.creature, origin.level, origin.status, origin.element],
        [0, 3, null, null, 1, undefined, 'Earth'], 'exact payment and origin reset, token unchanged');
      const moved = s.territories[4].creature;
      assert(moved.instance === instance && s.lastLanding === landingEvent && s.boardActionUsed, 'same physical copy and arrival event');
      equal([moved.attack, moved.health, moved.maxHealth], [34, 17, 54], 'preserved permanent stats and injury');
    } finally { dialog.remove(); }
  });
  check('Water, special spaces, jumps and friendly occupants are illegal', () => {
    const { s } = moving();
    const back = { ...activate, target: 2 };
    assert(preview(s, back).reason.includes('Water'), 'vacant Water rejected');
    claim(s, 2, 'rival', GOBLIN);
    assert(preview(s, back).reason.includes('Water'), 'enemy Water rejected');
    claim(s, 4, 'player', GOBLIN);
    assert(preview(s).reason.includes('occupied') && !preview(s, { ...activate, target: 5 }).ok, 'friendly occupant and jump rejected');
    claim(s, 5, 'player', FLAME); s.commandSpaces.push(5);
    assert(preview(s, { kind: 'activate', spaceId: 5, target: 6 }).reason.includes('special'), 'no checkpoint entry');
    assert(!s.boardActionUsed && s.participants.player.crystals === 200, 'rejections do not spend');
  });
  check('An enemy neighbor enters normal concealed combat; Rival can also activate', () => {
    const { s, origin, instance } = moving();
    const enemy = claim(s, 4, 'rival', GOBLIN, { level: 2 });
    const sword = give(s, 'player', SWORD);
    const q = preview(s);
    equal([q.cost, q.battle.kind, q.battle.defender.cardId, q.battle.invader.adjacencyAttack], [30, INVASION.MOVEMENT, GOBLIN, 0], 'quoted matchup after origin loss');
    assert(commit(s).ok && !origin.creature && enemy.owner === 'rival' && s.phase === PHASES.EQUIPMENT, 'reserved defender and vacant origin');
    const first = s.equipmentDecision;
    assert(first.battle.invader.instance === instance && lock(s, sword).ok, 'same physical mover seals an exact copy');
    equal([wallet(s), s.participants.player.hand, s.combatEncounter], [[170, 200], [sword], null], 'paid activation only; Sword still sealed');
    assert(!commitEquipment(s, 'player', first, null, cardsById).ok, 'cannot reselect');
    const result = settle(s, lock(s).encounter);
    equal([result.outcome, result.record.deploymentCost, result.record.activationCost, enemy.level], ['captured', 0, 30, 2], 'capture keeps level, with no deployment cost');

    const r = moving({ actor: 'rival', level: 1 }).s;
    claim(r, 4, 'player', GOBLIN, { level: 2, health: 10 });
    equal(chooseRivalMovement(r, cardsById), activate, 'Rival selects profitable activation');
    r.participants.rival.crystals = 29;
    equal(chooseRivalMovement(r, cardsById), undefined, 'Rival cannot activate at 29 C');
    r.participants.rival.crystals = 30;
    r.territories[4].creature.health = 40;
    r.territories[4].creature.maxHealth = 40;
    const rivalSword = give(r, 'rival', SWORD);
    equal(chooseRivalMovement(r, cardsById), undefined, 'Rival accounts for post-activation equipment budget');
    r.participants.rival.crystals = 40;
    equal(chooseRivalMovement(r, cardsById), activate, 'now Sword is affordable');
    assert(commit(r).ok && r.equipmentDecision.actor === 'rival' && lock(r, rivalSword).ok && r.equipmentDecision.actor === 'player', 'Rival activation pauses for human defense');
    const vacant = moving({ actor: 'rival', level: 1 }).s;
    claim(vacant, 9, 'rival', GOBLIN); // The Air chain makes relocating into Air worthwhile.
    equal(chooseRivalMovement(vacant, cardsById), activate, 'Rival considers profitable vacant relocation');
    assert(commit(vacant).ok && vacant.territories[4].owner === 'rival', 'Rival can relocate without combat');
  });
  check('A failed activated invasion leaves no toll; a survivor returns fresh subject to the hand cap', () => {
    for (const full of [false, true]) {
      const { s, origin, instance } = moving();
      origin.creature.health = 45;
      const enemy = claim(s, 4, 'rival', MERC);
      if (full) for (let i = 0; i < 6; i++) give(s, 'player', GOBLIN);
      assert(commit(s).ok, 'activation committed');
      const result = fight(s);
      equal([result.outcome, result.toll, s.tollObligation, enemy.creature.health, origin.creature, origin.level, wallet(s), s.creatureDeaths.length],
        ['retreat', null, null, 10, null, 1, [170, 200], 0], 'defender keeps injuries; no toll, death or origin restoration');
      const zone = full ? 'spent' : 'hand';
      equal(result.returned, zone, 'hand cap governs the destination');
      const fresh = s.participants.player[zone].at(-1);
      assert(fresh.cardId === FLAME && fresh.instanceId !== instance.instanceId, 'returned copy is fresh');
      equal(Object.keys(fresh).sort(), ['cardId', 'instanceId'], 'only printed definition and identity follow the return to cards');
    }
  });
  check('Leather Vest absorbs 20 before a surviving Skeleton Guard regenerates', () => {
    const { s, tile } = landing(MERC, GUARD, { health: 32 });
    const { fight: combat } = fight(s, null, VEST);
    equal([combat.strikes[0].damage.temporaryBonusHealth, combat.regeneration[0].from, combat.regeneration[0].to, tile.creature.health], [20, 12, 40, 40], 'equipment first, regeneration restores persistent HP only');
  });
  check('Raven with Rock strikes first at Attack 30 and deals 45 before defenses', () => {
    const { s } = landing(RAVEN, GOBLIN);
    const { encounter, fight: combat } = fight(s, ROCK);
    equal([encounter.invader.initiative, encounter.invader.adjacencyAttack, encounter.invader.equipmentAttack, combat.strikes[0].attack, combat.strikes[0].outgoing],
      [INITIATIVE.FIRST, 0, 10, 30, 45], 'First strike, no adjacency, then printed critical');
  });
  check('Water Wisp blocks even that Raven critical physical strike', () => {
    const { s } = landing(RAVEN, WATER, { element: 'Water' });
    const hit = fight(s, ROCK).fight.strikes[0];
    equal([hit.outgoing, hit.immunity, hit.receivedDamage, hit.health.defender.terrainBonusHealth], [45, true, 0, 10], 'full immunity at Raven Max HP 30');
  });
  check('Fire Scroll bypasses Water Wisp immunity and matching terrain Health', () => {
    const { s } = landing(WISP, WATER, { element: 'Water', level: 4 });
    const result = fight(s, SCROLL);
    const hit = result.fight.strikes[0];
    equal([hit.outgoing, hit.immunity, hit.damage.terrainBonusHealth, hit.health.defender.terrainBonusHealth, result.outcome],
      [45, false, 0, 40, 'captured'], '45 scroll damage through both defenses');
  });
  check('Invading Fire Wisp with Sword has Attack 70 before adjacency', () => {
    const { s } = landing(WISP, MERC);
    const { invader } = fight(s, SWORD).encounter;
    equal([invader.permanentAttack, invader.intrinsicAttack, invader.equipmentAttack, invader.adjacencyAttack, invader.combatAttack], [20, 20, 30, 0, 70], 'printed Attack plus invasion and Sword');
  });
  check('Rat supports Squirrel with stats but grants no First strike', () => {
    const { s } = landing(SQUIRREL, RAT);
    const { encounter, fight: combat } = fight(s, RAT);
    equal([encounter.invader.combatAttack, encounter.invader.temporaryBonusHealth, encounter.invader.initiative, combat.attackOrder],
      [40, 10, INITIATIVE.ORDINARY, ['defender', 'invader']], 'only the actual Rat defender has First strike');
  });
  check('Stone Wall can defend with Rock but cannot invade or move', () => {
    const { s } = landing(MERC, WALL, { element: 'Earth' });
    const result = fight(s, null, ROCK);
    equal([result.fight.strikes[0].role, result.encounter.defender.combatAttack, result.outcome], ['defender', 10, 'retreat'], 'defending with legal Tool');
    const wall = moving({ card: WALL }).s;
    assert(!preview(wall).ok && preview(wall, { ...activate, kind: 'move' }).reason.includes('Defensive'), 'neither movement command works');
    const enemy = createInitialState(); claim(enemy, 1, 'rival', GOBLIN);
    const card = give(enemy, 'player', WALL); land(enemy);
    assert(checkInvasion(enemy, 'player', card.instanceId, cardsById).reason.includes('Defensive'), 'cannot invade from hand');
  });
  check('Defeated creatures cannot strike or regenerate', () => {
    const { s } = landing(MERC, GUARD);
    const result = fight(s);
    equal([result.fight.strikes.length, result.fight.strikes[0].defeated, result.fight.regeneration.length, result.outcome],
      [1, true, 0, 'captured'], 'defeated Guard cannot retaliate or revive');
  });
  check('Activation, item, assist, capture, injuries and tolls settle exactly once', () => {
    const { s, origin, instance } = moving();
    origin.creature.health = 23;
    const enemy = claim(s, 4, 'rival', SQUIRREL, { level: 2 });
    const sword = give(s, 'player', SWORD), support = give(s, 'rival', WISP);
    assert(commit(s).ok && lock(s, sword).ok, 'activation and Sword commitment');
    equal(wallet(s), [170, 200], 'only activation paid while sealed');
    const reveal = lock(s, support);
    equal([wallet(s), s.participants.player.hand.length, s.participants.rival.hand.length], [[160, 170], 0, 0], 'exact equipment and assist costs paid once at reveal');
    const result = settle(s, reveal.encounter);
    assert(enemy.creature.instance === instance && acknowledgeCombat(s, result) && !acknowledgeCombat(s, result), 'original copy captures and Continue is single-use');
    equal([wallet(s), enemy.creature.health, enemy.level, s.participants.player.spent, s.participants.rival.spent, s.creatureDeaths.length, s.battleHistory.length],
      [[160, 170], 23, 2, [sword], [support], 1, 1], 'capture, injuries and exact spent copies are final');
    const hold = landing(MERC, GUARD, { health: 32 });
    const held = fight(hold.s, null, VEST);
    assert(acknowledgeCombat(hold.s, held), 'acknowledge landing hold');
    equal([held.toll, wallet(hold.s), hold.s.log.filter(event => event.kind === 'toll').length], [20, [140, 220], 1], 'one landing toll on a hold, no repeat on Continue');
  });
  check('Unpaid post-combat toll still leads through liquidation to bankruptcy recovery', () => {
    const { s } = landing(RAT, WALL, { element: 'Earth', level: 5 });
    const p = s.participants.player;
    p.crystals = 0;
    claim(s, 3, 'player', GOBLIN);
    const hold = fight(s);
    equal([hold.outcome, hold.toll, s.phase, s.tollObligation.remaining], ['retreat', 1280, PHASES.PENDING_DEBT, 1280], 'landing debt frozen at the defending toll');
    assert(!previewLiquidation(s, 'player', 3).ok && acknowledgeCombat(s, hold), 'Continue opens mandatory liquidation');
    const q = previewLiquidation(s, 'player', 3);
    const released = liquidateTerritory(s, 'player', q);
    assert(released.ok && released.turnEnded && !liquidateTerritory(s, 'player', q).ok, 'one liquidation and turn handoff');
    equal([released.bankruptcy.paid, released.bankruptcy.forgiven, p.position, p.crystals, s.activeParticipant, s.tollObligation],
      [100, 1180, 0, 200, 'rival', null], 'bankruptcy recovers at Base once');
  });

  check('Foundation catalog audit: all creatures, equipment and spells have their proper card roles', () => {
    const expected = {
      card_18: [ABILITY.FIRST_STRIKE], card_50: [ABILITY.REGENERATES], card_72: [ABILITY.DEFENSIVE, ABILITY.ACTIVATED_MOVE],
      card_79: [ABILITY.PHYSICAL_REDUCTION], card_94: [ABILITY.INVASION_ATTACK], card_108: [ABILITY.PHYSICAL_IMMUNITY],
      card_183: [ABILITY.CREATURE_ASSIST], card_189: [ABILITY.DEFENSIVE], card_193: [ABILITY.CREATURE_ASSIST], card_195: [ABILITY.CRITICAL_HIT],
    };
    const equipment = {
      [ARMOR]: ['Armor', 10, 0, 30], [SCROLL]: ['Scroll', 60, 0, 0, false, 30, ['Water', 'Air']], [VEST]: ['Armor', 0, 0, 20],
      [SWORD]: ['Weapon', 10, 30, 0], [MACE]: ['Weapon', 0, 20, 0], [ROCK]: ['Tool', 40, 10, 10, true],
    };
    const counts = { creature: 0, item: 0, spell: 0 };
    for (const card of Object.values(cardsById)) {
      counts[card.kind]++;
      const s = createInitialState();
      const instance = give(s, 'player', card.id);
      const participant = s.participants.player;
      if (card.kind === 'creature') {
        equal(Object.values(ABILITY).filter(ability => hasAbility(card.id, ability)).sort(), [...(expected[card.id] ?? [])].sort(), card.name);
      } else if (card.kind === 'item') {
        const { equipment: loadout, ok } = checkEquipment(participant, MERC, instance.instanceId, cardsById);
        assert(ok, `${card.name} is legal on an unrestricted creature`);
        const stats = [card.itemType, loadout.cost, loadout.attack, loadout.health];
        if (loadout.firstStrike || loadout.scrollAttack) stats.push(Boolean(loadout.firstStrike));
        if (loadout.scrollAttack) stats.push(loadout.scrollAttack, loadout.scrollCriticalAffinities);
        equal(stats, equipment[card.id], `${card.name} printed effects and cost`);
        for (const creature of Object.values(cardsById).filter(value => value.kind === 'creature')) {
          equal(checkEquipment(participant, creature.id, instance.instanceId, cardsById).ok,
            !creature.forbiddenEquipment.includes(card.itemType), `${creature.name} restrictions for ${card.name}`);
        }
      } else {
        const detail = document.createElement('div');
        renderCardDetail(detail, card);
        const availability = 'Playable during your Spell phase';
        assert(detail.textContent.includes(cardRulesText(card)) && detail.textContent.includes(availability), `${card.name} can be inspected with current availability`);
        land(s);
        assert(!checkSummon(s, 'player', instance.instanceId, cardsById).ok &&
          !checkEquipment(participant, SQUIRREL, instance.instanceId, cardsById).ok, `${card.name} neither deploys nor equips`);
      }
    }
    equal(counts, { creature: 18, item: 6, spell: 8 }, 'unchanged foundation catalog');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('A–O plus the catalog audit. The manual Play checklist is separate.');
}).catch(fail);
