import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { dealOpeningHands, expandRecipe } from './opening-deal.js';
import { createInitialState } from './state.js';
import { createSession } from './session.js';
import { createSpellView } from './spell-view.js';
import { createCombatView } from './combat-view.js';
import { deriveEconomy } from './economy.js';
import { PHASES, chooseTurnOrder, passSpell, commitSpell, commitRoll, stepMovement, endTurn, discardCard,
  summonCreature, executeTerritoryCommand, getLandingDecision, payLandingToll, previewLiquidation, liquidateTerritory,
  commitInvasion, commitEquipment, completeInvasion, acknowledgeCombat } from './rules.js';

const { check, equal, assert, finish, fail } = createCheckReport({ lettered: true });
const P = 'player', R = 'rival';
const MERC = 'card_16', RAT = 'card_18', GOBLIN = 'card_19', GUARD = 'card_50', WATER = 'card_108';
const OGRE = 'card_161', WALL = 'card_189', ARMOR = 'card_261', SCROLL = 'card_274', VEST = 'card_286';
const SWORD = 'card_288', MACE = 'card_289', SHATTER = 'card_347', HEAL = 'card_349', SPRINT = 'card_384';
const ONE = 'card_389', SIX = 'card_392', BOLT = 'card_409', LAP = 'card_410', DRAG = 'card_453';
const copy = id => expandRecipe({ [id]: 1 })[0];
const events = (s, kind) => s.log.filter(row => row.kind === kind);
const tally = cards => cards.reduce((counts, { cardId }) => ({ ...counts, [cardId]: (counts[cardId] ?? 0) + 1 }), {});
const ordered = object => Object.entries(object).sort(([a], [b]) => a.localeCompare(b));

function run({ cardsById, decksById, catalogCounts }, markup) {
  const fresh = (first = P) => {
    const s = createInitialState({ legacySingleSpellPhase: true });
    chooseTurnOrder(s, () => first === P ? 0 : .99);
    return s;
  };
  const give = (s, actor, id) => {
    const card = copy(id); s.participants[actor].hand.push(card); return card;
  };
  function claim(s, space, actor, id, level = 1, health = cardsById[id].health) {
    const { attack, maxHealth } = cardsById[id];
    const creature = { instance: copy(id), attack, health, maxHealth };
    Object.assign(s.territories[space], { owner: actor, level, creature });
    return creature;
  }
  function cast(s, id, target) {
    const actor = s.activeParticipant;
    const card = give(s, actor, id);
    const quote = commitSpell(s, actor, card.instanceId, target, cardsById);
    assert(quote.ok, `${cardsById[id].name}: ${quote.reason ?? 'committed'}`);
    return quote;
  }
  function move(s, sample = 0) {
    const actor = s.activeParticipant;
    if (s.phase === PHASES.SPELL) assert(passSpell(s, actor).ok, 'pass spells');
    const result = commitRoll(s, actor, () => sample);
    assert(result.ok && !commitRoll(s, actor).ok, 'one committed roll');
    while (s.movement) assert(stepMovement(s).ok, 'one step on the committed path');
    return result;
  }
  function end(s, options) {
    assert(endTurn(s, s.activeParticipant, options).ok, 'normal turn handoff');
  }
  function invade(s, card) {
    const committed = commitInvasion(s, s.activeParticipant, s.lastLanding, card.instanceId, cardsById);
    assert(committed.ok, 'commit the exact invasion card');
    return committed;
  }
  function settle(s, invaderItem = null, defenderItem = null) {
    const submit = copy => commitEquipment(s, s.equipmentDecision.actor, s.equipmentDecision, copy?.instanceId ?? null, cardsById);
    assert(submit(invaderItem).ok, 'lock invader choice');
    const ready = submit(defenderItem);
    assert(ready.ok && completeInvasion(s, ready.encounter).ok, 'reveal and resolve');
    assert(!completeInvasion(s, ready.encounter).ok, 'a completed battle cannot resolve twice');
    return s.combatResult;
  }
  const command = (s, kind, spaceId, target) => executeTerritoryCommand(s, s.activeParticipant, { kind, spaceId, target }, cardsById);
  function harness(samples = [0, 0], onRender) {
    const queue = [];
    let state;
    const game = createSession({ cardsById, rng: () => samples.shift() ?? 0, schedule: fn => queue.push(fn), render(s) {
      state = s; onRender?.(s);
    } });
    function drain() {
      for (let budget = 50; queue.length;) {
        if (--budget === 0) throw new Error('Scheduled phase work did not settle');
        queue.shift()();
      }
    }
    return { game, drain, queue, get state() { return state; } };
  }

  check('Shatter removes the exact opposing Sword and permits Heal in the same Spell phase', () => {
    const s = fresh(), injured = claim(s, 2, P, GUARD, 2, 12);
    const sword = give(s, R, SWORD), second = give(s, R, SWORD);
    assert(cast(s, SHATTER, sword.instanceId).extraCast && s.phase === PHASES.SPELL, 'Extra cast available');
    cast(s, HEAL, 2);
    equal([s.participants.rival.hand, s.participants.rival.spent, s.participants.player.crystals, injured.health, s.phase, s.creatureDeaths],
      [[second], [sword], 160, 40, PHASES.MOVE, []], 'exact copy removed; healing pays once and closes Spell');
  });

  check('Two Shatters can precede Sprint without reopening or duplicating the phase', () => {
    const s = fresh(), a = give(s, R, SWORD), b = give(s, R, DRAG);
    const first = cast(s, SHATTER, a.instanceId), second = cast(s, SHATTER, b.instanceId);
    const sprint = cast(s, SPRINT, P);
    assert(!commitSpell(s, P, first.instance.instanceId, b.instanceId, cardsById).ok, 'spent copy cannot recast');
    equal([s.participants.player.crystals, s.participants.player.spent, s.participants.rival.spent, s.phase, move(s, .99).value],
      [90, [first.instance, second.instance, sprint.instance], [a, b], PHASES.MOVE, 8], 'three legal casts and the ordinary move step');
  });

  check('Force Bolt clears Level 3 and an exact hand copy can deploy on the vacated land', () => {
    const s = fresh(), defeated = claim(s, 1, R, WATER, 3, 20);
    cast(s, BOLT, 1);
    const tile = s.territories[1];
    equal([tile.owner, tile.creature, tile.level, tile.element, s.creatureDeaths.map(d => d.instance), s.participants.rival.spent],
      [null, null, 1, 'Fire', [defeated.instance], []], 'death recorded only in destruction; terrain preserved');
    const rat = give(s, P, RAT); move(s);
    assert(summonCreature(s, P, rat.instanceId, cardsById).ok && tile.creature.instance === rat, 'normal deployment on the same turn');
  });

  check('Force Bolt breaks an elemental chain before movement and the actual toll uses the smaller chain', () => {
    const s = fresh(); claim(s, 1, R, OGRE, 2); claim(s, 5, R, RAT, 1, 10);
    equal(deriveEconomy(s).territories[1].toll, 90, 'original two-land chain toll');
    cast(s, BOLT, 5);
    equal([deriveEconomy(s).participants.rival.chains.Fire, deriveEconomy(s).territories[1].toll], [1, 60], 'new chain priced before roll');
    move(s);
    assert(getLandingDecision(s, P).toll === 60 && payLandingToll(s, P, s.lastLanding).ok, 'pay actual lower toll');
    equal([s.participants.player.crystals, s.participants.rival.crystals], [90, 260], 'only one payment at the updated rate');
  });

  check('Heal restores a deployed defender before the next battle takes its stat snapshot', () => {
    const s = fresh(), defender = claim(s, 1, P, MERC, 1, 9);
    cast(s, HEAL, 1); move(s); end(s);
    const rivalRat = give(s, R, RAT); move(s); invade(s, rivalRat);
    const result = settle(s);
    equal([result.encounter.defender.permanentCurrentHealth, result.outcome, defender.health], [40, 'defended', 20], 'the healed defender survives and persists the injury');
  });

  check('Sprint traverses eight spaces and pays Checkpoint B before Base’s qualified lap', () => {
    const s = fresh(), p = s.participants.player;
    p.position = 17; p.checkpoints.A = true;
    cast(s, SPRINT, P); const roll = move(s, .99);
    equal([roll.path, p.position, p.crystals, p.lapsCompleted, p.checkpoints], [[18, 19, 20, 21, 22, 23, 0, 1], 1, 400, 1, { A: false, B: false }], 'all eight spaces processed');
    assert(events(s, 'income')[0]?.text.includes('Checkpoint B') && events(s, 'income')[1]?.text.includes('completed lap') && events(s, 'income').length === 2, 'event order and cardinality');
  });

  check('Roll 6 takes precedence over Drag and consumes on the committed roll', () => {
    const s = fresh(R);
    const drag = cast(s, DRAG, P).status;
    move(s); end(s);
    cast(s, SIX, P);
    const roll = move(s, 0);
    equal([roll.value, roll.source, s.participants.player.statuses], [6, 'roll-six', [drag]], 'only Roll 6 expires on the roll');
    assert(events(s, 'status-consumed').some(row => row.text.includes('Roll 6')), 'consumption logged');
  });

  check('A newly applied status affects only the intended participant', () => {
    const s = fresh(); const fixed = cast(s, ONE, R).status;
    equal([move(s, .99).value, s.participants.player.statuses, s.participants.rival.statuses], [6, [], [fixed]], 'caster uses normal die');
    end(s);
    equal([move(s, .99).value, s.participants.rival.statuses], [1, []], 'only target uses and consumes the spell');
  });

  check('Bankruptcy clears the debtor’s timed status without Base income or a new roll', () => {
    const s = fresh(), p = s.participants.player;
    claim(s, 1, R, MERC); p.crystals = 20; p.checkpoints.A = p.checkpoints.B = true;
    cast(s, DRAG, P); move(s);
    assert(p.statuses[0]?.id === 'drag' && payLandingToll(s, P, s.lastLanding).bankruptcy, 'actual debt recovery clears the status');
    equal([p.position, p.crystals, p.lapsCompleted, p.statuses, p.checkpoints, events(s, 'income').length, events(s, 'roll').length],
      [0, 200, 0, [], { A: false, B: false }, 0, 1], 'direct relocation is not die or arrival');
  });

  check('Skeleton Guard regenerates in battle and uses ordinary 20% healing on a later lap', () => {
    const s = fresh(R), guard = claim(s, 1, P, GUARD, 1, 32), rat = give(s, R, RAT);
    move(s); invade(s, rat); const result = settle(s);
    equal([result.outcome, result.fight.regeneration[0]?.from, guard.health], ['defended', 12, 40], 'surviving Guard regenerates to full');
    assert(acknowledgeCombat(s, result), 'acknowledge result'); end(s); move(s, .99); end(s);
    cast(s, BOLT, 1); move(s); end(s);
    Object.assign(s.participants.player, { position: 23, checkpoints: { A: true, B: true } });
    assert(guard.health === 20, 'spell injury does not trigger combat regeneration'); move(s);
    equal([s.participants.player.lapsCompleted, guard.health], [1, 28], 'qualified lap restores 8 of 40 Max Health');
  });

  check('Move preserves injury, exchange resets the returned card, and capture preserves the committed copy', () => {
    const s = fresh(), ogre = claim(s, 1, P, OGRE, 1, 26);
    s.participants.rival.position = 8;
    move(s);
    assert(command(s, 'move', 1, 2).ok && !command(s, 'move', 2, 3).ok, 'one legal command per turn');
    equal([s.territories[2].creature.instance, s.territories[2].creature.health], [ogre.instance, 26], 'vacant movement preserves the exact injured copy');
    end(s); move(s); end(s); move(s);
    const rat = give(s, P, RAT);
    assert(command(s, 'exchange', 2, rat.instanceId).ok && s.participants.player.hand.includes(ogre.instance), 'exchange returns the original definition-only card');
    end(s); move(s); end(s); move(s);
    assert(summonCreature(s, P, ogre.instance.instanceId, cardsById).ok && s.territories[3].creature.health === 40, 'redeployment resets to printed HP');
    end(s); cast(s, BOLT, 3); move(s); end(s);
    const defeated = claim(s, 4, R, GOBLIN, 2, 10);
    move(s, .4); // End on checkpoint 6; command the owned origin remotely.
    assert(command(s, 'move', 3, 4).ok, 'commit the injured creature to movement combat');
    const result = settle(s);
    equal([result.outcome, s.territories[4].level, s.territories[4].creature.instance, s.territories[4].creature.health,
      s.creatureDeaths.map(d => d.instance)], ['captured', 2, ogre.instance, 20, [defeated.instance]], 'capture keeps Health/identity; only the defeated defender dies');
  });

  check('Fire Scroll kills through unconsumed terrain protection at reveal', () => {
    const s = fresh(), defender = claim(s, 2, R, WATER, 4), merc = give(s, P, MERC), scroll = give(s, P, SCROLL);
    move(s, .2); invade(s, merc);
    const result = settle(s, scroll); const hit = result.fight.strikes[0];
    equal([result.outcome, hit.damageType, hit.outgoing, hit.health.defender.terrainBonusHealth, hit.defeated,
      s.participants.player.spent, s.creatureDeaths.map(d => d.instance)], ['captured', 'scroll', 45, 40, true, [scroll], [defender.instance]], 'terrain remains untouched; only the creature dies');
  });

  check('An unsuccessful landing invasion creates at most one toll, including after liquidation', () => {
    const s = fresh(); const rat = give(s, P, RAT); claim(s, 1, R, WALL, 3);
    const asset = claim(s, 3, P, RAT); s.participants.player.crystals = 75;
    move(s); invade(s, rat); const result = settle(s);
    equal([result.outcome, result.toll, s.tollObligation.remaining, s.phase], ['retreat', 160, 85, PHASES.PENDING_DEBT], 'one unpaid remainder from the landing');
    assert(acknowledgeCombat(s, result) && !acknowledgeCombat(s, result), 'Continue once');
    const quote = previewLiquidation(s, P, 3);
    assert(liquidateTerritory(s, P, quote).ok && !liquidateTerritory(s, P, quote).ok, 'release and settle once');
    assert(!payLandingToll(s, P, s.lastLanding).ok, 'landing cannot charge again');
    equal([s.participants.rival.crystals, s.participants.player.crystals, s.participants.player.spent, events(s, 'toll').length, s.creatureDeaths],
      [360, 15, [asset.instance], 1, []], 'settled exact toll, no liquidation or retreat death');
  });

  check('A successful movement-command invasion creates no landing toll or summon payment', () => {
    const s = fresh(), merc = claim(s, 1, P, MERC, 2, 28); claim(s, 2, R, GOBLIN, 3);
    move(s); const landing = s.lastLanding;
    assert(command(s, 'move', 1, 2).ok, 'commit movement invasion');
    const result = settle(s);
    equal([result.outcome, result.toll, s.tollObligation, s.participants.player.crystals, s.participants.rival.crystals,
      s.participants.player.position, s.territories[2].creature.instance, s.territories[2].level, s.lastLanding],
      ['captured', null, null, 200, 200, 1, merc.instance, 3, landing], 'movement attacks do not move the participant or reopen landing');
  });

  check('Rival attacking and defending loadouts stay sealed; human defense resumes Rival only once', () => {
    for (const rivalAttacks of [false, true]) {
      const h = harness(rivalAttacks ? [.99, 0] : [0, 0]); h.game.start();
      const s = h.state, { game } = h;
      let humanItem, rivalItem;
      if (rivalAttacks) {
        claim(s, 1, P, RAT); give(s, R, RAT);
        humanItem = give(s, P, VEST); rivalItem = give(s, R, MACE);
        h.drain();
        equal([s.activeParticipant, s.equipmentDecision.actor, s.equipmentDecision.role, h.queue.length, s.combatEncounter],
          [R, P, 'defender', 0, null], 'Rival lock waits for human without revealing equipment');
        assert(s.participants.rival.hand.includes(rivalItem), 'sealed Rival choice is still public hand only');
      } else {
        claim(s, 1, R, OGRE); const merc = give(s, P, MERC);
        humanItem = give(s, P, SWORD); rivalItem = give(s, R, ARMOR);
        assert(game.passSpell() && game.roll(), 'advance through Spell and commit a roll'); h.drain();
        assert(game.confirmInvasion(game.previewInvasion(merc.instanceId)), 'Player enters combat');
      }
      const decision = s.equipmentDecision;
      assert(!Object.hasOwn(decision.battle.invader, 'equipment') && !Object.hasOwn(decision.battle.defender, 'equipment'), 'neither choice is on public matchup');
      assert(game.chooseEquipment(decision, humanItem.instanceId) && !game.chooseEquipment(decision, humanItem.instanceId), 'human commits once');
      if (!rivalAttacks) {
        equal([s.equipmentDecision.actor, s.combatEncounter, s.participants.player.hand.includes(humanItem), s.participants.rival.crystals],
          [R, null, true, 200], 'no removal or Rival payment while waiting for the second lock');
        h.queue.shift()();
      }
      const revealed = s.combatEncounter;
      assert(revealed[rivalAttacks ? 'invader' : 'defender'].equipment.instance === rivalItem &&
        revealed[rivalAttacks ? 'defender' : 'invader'].equipment.instance === humanItem, 'both exact copies appear together at reveal');
      assert(!s.participants.rival.hand.includes(rivalItem) && !s.participants.rival.spent.includes(rivalItem), 'committed equipment is in its combat slot, not hand or spent');
      h.drain(); const result = s.combatResult;
      assert(s.participants.rival.spent.includes(rivalItem) && s.participants.player.spent.includes(humanItem), 'both revealed copies move to spent exactly once');
      assert(game.continueCombat(result) && !game.continueCombat(result), 'acknowledgment is single-use'); h.drain();
      equal([s.activeParticipant, events(s, 'end').length], [P, Number(rivalAttacks)], 'Rival resumes its own turn once, Player stays on own turn otherwise');
    }
  });

  check('Spell commitment consumes no board action and repeated actions are rejected', () => {
    const s = fresh(); const lap = cast(s, LAP, P); const rat = give(s, P, RAT);
    assert(!s.boardActionUsed && !commitSpell(s, P, lap.instance.instanceId, P, cardsById).ok, 'one spell, board action untouched');
    move(s); assert(summonCreature(s, P, rat.instanceId, cardsById).ok, 'summoning remains legal');
    assert(!command(s, 'improve', 1, 2).ok && !summonCreature(s, P, rat.instanceId, cardsById).ok, 'one board action');
    end(s); assert(!endTurn(s, P).ok, 'stale End rejected');
  });

  check('A new match closes open spell and combat dialogs, invalidating old choices and callbacks', () => {
    const shell = document.createElement('section');
    const names = ['spells-btn', 'pass-spells-btn', 'roll-btn', 'end-btn', 'spell-dialog', 'combat-dialog'];
    for (const name of names) shell.append(document.importNode(markup.getElementById(name), true));
    document.body.append(shell);
    try {
      const [opener, pass, roll, endButton, spell, combat] = shell.children;
      let spellView, combatView;
      const h = harness([0, 0, 0, 0], s => { spellView.render(s); combatView.render(s); });
      const { game } = h;
      spellView = createSpellView(spell, opener, pass, roll, endButton, game, cardsById);
      combatView = createCombatView(combat, game, cardsById, { reducedMotion: true });
      game.start();
      const spellState = h.state, lap = give(spellState, P, LAP);
      spellView.render(spellState); opener.click();
      assert(spell.open && !spell.querySelector('#spell-confirm').disabled, 'a cast is ready to confirm');
      const oldQuote = game.previewSpell(lap.instanceId, P);
      game.start();
      assert(h.state !== spellState && !spell.open && !game.confirmSpell(oldQuote), 'old spell choice cannot enter new match');
      const combatState = h.state;
      claim(combatState, 1, R, RAT); const rat = give(combatState, P, RAT);
      assert(game.passSpell() && game.roll(), 'advance through Spell and commit a roll'); h.drain();
      assert(game.confirmInvasion(game.previewInvasion(rat.instanceId)), 'enter equipment selection');
      assert(game.chooseEquipment(combatState.equipmentDecision, null), 'queue Rival defender selection');
      const stale = combatState.equipmentDecision;
      assert(combat.open, 'combat modal open'); game.start(); h.drain();
      assert(h.state !== combatState && !combat.open && !game.chooseEquipment(stale, null), 'stale choice and queued callback discarded');
      equal([h.state.phase, h.state.equipmentDecision, h.state.combatEncounter, h.state.battleHistory, h.state.creatureDeaths],
        [PHASES.SPELL, null, null, [], []], 'new match has a valid continuation and no old records');
    } finally { shell.remove(); }
  });

  check('Catalog retains the 32 v1.2 names and IDs, Common rarity and both exact 50-copy recipes', () => {
    const approved = { 16: 'Mercenary', 18: 'Rat', 19: 'Briar Goblin', 50: 'Skeleton Guard', 72: 'Living Flame',
      79: 'Smoke Elemental', 91: 'Minotaur Guard', 94: 'Fire Wisp', 96: 'Fire Ogre', 108: 'Water Wisp', 112: 'Water Ogre',
      158: 'Dwarf Guard', 161: 'Earth Ogre', 183: 'Squirrel', 189: 'Stone Wall', 193: 'Treefolk', 195: 'Raven', 238: 'Air Ogre',
      261: 'Chainmail', 274: 'Fire Scroll', 286: 'Leather Vest', 288: 'Sword', 289: 'Iron Mace', 308: 'Rock',
      347: 'Shatter', 349: 'Heal', 384: 'Sprint', 389: 'Roll 1', 392: 'Roll 6', 409: 'Force Bolt', 410: 'Lap Bonus', 453: 'Drag' };
    const cards = Object.values(cardsById);
    equal(ordered(Object.fromEntries(cards.map(card => [card.id, card.name]))), ordered(Object.fromEntries(Object.entries(approved).map(([id, name]) => [`card_${id}`, name]))), 'exact stable ID/name pairs');
    equal([catalogCounts, cards.length, new Set(cards.map(card => card.name)).size, cards.every(card => card.rarity === 'Common')],
      [{ creature: 18, item: 6, spell: 8 }, 32, 32, true], 'catalog distribution and rarity');
    for (const { recipe, counts } of Object.values(decksById)) assert(Object.isFrozen(recipe) && counts.total === 50, 'loader validates and freezes each per-ID recipe');
    for (const card of cards.filter(card => card.kind === 'creature')) {
      const s = fresh(), actual = give(s, P, card.id); move(s);
      assert(summonCreature(s, P, actual.instanceId, cardsById).ok, `${card.name} deploys through shared rules`);
      const fighter = s.territories[1].creature;
      equal([fighter.instance, fighter.attack, fighter.health, fighter.maxHealth], [actual, card.attack, card.health, card.maxHealth], `${card.name} starts at printed stats`);
    }
  });

  check('Renewal leaves existing hand and deployed copies untouched; ordinary discard is not a death', () => {
    const s = createInitialState({ legacySingleSpellPhase: true });
    const opts = { decksById, shuffleRng: () => .999 };
    dealOpeningHands(s, decksById, () => .37);
    const zones = p => [...p.hand, ...p.drawPile];
    const p = s.participants.player, r = s.participants.rival;
    const recipes = [decksById.starter_fire_earth.recipe, decksById.rival_fixed.recipe];
    for (const [participant, recipe] of [[p, recipes[0]], [r, recipes[1]]]) {
      equal([participant.hand.length, participant.drawPile.length, ordered(tally(zones(participant)))], [4, 46, ordered(recipe)], 'shuffled recipe expands to exact opening copies');
    }
    const originals = new Set([...zones(p), ...zones(r)].map(card => card.instanceId));
    equal(originals.size, 100, 'unique identities across both starting recipes');
    chooseTurnOrder(s, () => 0, opts);
    if (!p.hand.some(c => c.cardId === MERC)) {
      const i = p.drawPile.findIndex(c => c.cardId === MERC);
      [p.hand[0], p.drawPile[i]] = [p.drawPile[i], p.hand[0]];
    }
    const merc = p.hand.find(c => c.cardId === MERC); move(s);
    assert(summonCreature(s, P, merc.instanceId, cardsById).ok, 'deploy a starting recipe copy');
    const deployed = s.territories[1].creature; deployed.health = 17;
    p.hand.push(...p.drawPile.splice(0, 6 - p.hand.length)); p.spent.push(...p.drawPile.splice(0));
    const oldHand = p.hand.slice(), oldSpent = p.spent.slice();
    r.position = 7; end(s, opts); move(s); end(s, opts);
    const drawn = p.hand.at(-1), renewed = [...p.drawPile, drawn];
    equal([s.phase, p.hand.length, p.drawPile.length, ordered(tally(renewed))], [PHASES.DRAW, 7, 49, ordered(recipes[0])], 'only the next normal draw renews the full recipe');
    assert(renewed.every(card => !originals.has(card.instanceId)) && new Set(renewed.map(c => c.instanceId)).size === 50 &&
      p.hand.slice(0, 6).every((c, i) => c === oldHand[i]) && p.spent.every((c, i) => c === oldSpent[i]) &&
      s.territories[1].creature === deployed && deployed.health === 17, 'renewal touches no old physical copy or deployed stats');
    assert(!commitRoll(s, P).ok && discardCard(s, P, drawn.instanceId, s.pendingDiscard.drawId).ok && !discardCard(s, P, drawn.instanceId, drawn.instanceId).ok, 'overflow blocks Roll and discards once');
    equal([s.phase, p.hand, p.spent.at(-1), s.creatureDeaths], [PHASES.SPELL, oldHand, drawn, []], 'discard enters the same turn’s Spell without a death or new draw');
  });

  check('Retreat provenance links committed originals to fresh cards, including full-hand discards', () => {
    for (const full of [false, true]) {
      const s = fresh(); const attacker = claim(s, 1, P, OGRE, 1, 35); claim(s, 2, R, OGRE);
      if (full) for (let i = 0; i < 6; i++) give(s, P, RAT);
      move(s);
      assert(command(s, 'move', 1, 2).ok && s.equipmentDecision.battle.invader.instance === attacker.instance && !s.territories[1].creature,
        'original left deployment and is now the committed invader');
      const result = settle(s); const zone = full ? 'spent' : 'hand'; const returned = s.participants.player[zone].at(-1);
      const provenance = result.record.events.find(event => event.type === 'settlement').returnedCopy;
      equal([result.outcome, result.returned, provenance, s.creatureDeaths],
        ['retreat', zone, { fromInstanceId: attacker.instance.instanceId, instanceId: returned.instanceId, cardId: OGRE }, []], 'return ledger links both identities; no death');
      assert(provenance.fromInstanceId !== provenance.instanceId && Object.isFrozen(provenance), 'fresh copy and immutable history');
      if (!full) {
        assert(acknowledgeCombat(s, result), 'Continue after retreat');
        // Land on space 3 next turn; avoid the defending territory on either turn.
        s.participants.rival.position = 7; end(s); move(s); end(s); move(s, .2);
        assert(summonCreature(s, P, returned.instanceId, cardsById).ok && s.territories[3].creature.health === 40, 'returned creature redeploys at printed HP');
      } else equal(s.participants.player.hand.length, 6, 'full hand stays at six');
    }
  });
  finish('Ordinary Play at 1280×720 is a separate manual check.');
}

Promise.all([loadFixedDecks(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error('Could not load the shipped dialog markup.');
  return response.text();
}).then(html => new DOMParser().parseFromString(html, 'text/html'))])
  .then(([reference, markup]) => run(reference, markup)).catch(fail);
