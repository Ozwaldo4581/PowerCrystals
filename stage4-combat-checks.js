import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { deriveEconomy } from './economy.js';
import { PHASES, chooseTurnOrder, commitRoll, stepMovement, checkInvasion, commitInvasion, commitEquipment, completeInvasion,
  acknowledgeCombat, payLandingToll, endTurn, checkCommandSite, executeTerritoryCommand,
  previewLiquidation, liquidateTerritory, createSession } from './pre-spell-fixtures.js';
import { applyPhysicalDamage, resolveCombat } from './combat.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const copy = id => expandRecipe({ [id]: 1 })[0];
const wallets = s => [s.participants.player.crystals, s.participants.rival.crystals];
const logs = (s, kind) => s.log.filter(event => event.kind === kind).length;

function run({ cardsById }) {
  function claim(s, space, cardId, owner = 'rival', level = 1, health) {
    const def = cardsById[cardId];
    const creature = { instance: copy(cardId), attack: def.attack, health: health ?? def.health, maxHealth: def.maxHealth };
    Object.assign(s.territories[space], { owner, level, creature });
    return creature;
  }
  function setup({ space = 1, defender = 'card_16', level = 1, health, crystals = 200, invader = 'card_18', friendly = [] } = {}) {
    const s = createInitialState({ legacySingleSpellPhase: true });
    const deployed = claim(s, space, defender, 'rival', level, health);
    for (const id of friendly) claim(s, id, 'card_16', 'player');
    const instance = copy(invader);
    const p = s.participants.player;
    p.hand.push(instance); p.crystals = crystals;
    chooseTurnOrder(s, () => 0);
    assert(commitRoll(s, 'player', () => (space - .5) / 6).ok, 'roll to the contested space');
    while (s.movement) assert(stepMovement(s).ok, 'movement advances');
    equal([s.phase, s.tollObligation, p.crystals], [PHASES.LANDING_DECISION, null, crystals], 'enemy landing waits without transferring money');
    return { s, p, instance, deployed, tile: s.territories[space] };
  }
  const preview = ({ s, instance }, defs = cardsById) => checkInvasion(s, 'player', instance.instanceId, defs);
  function commit({ s, instance }) {
    const action = commitInvasion(s, 'player', s.lastLanding, instance.instanceId, cardsById);
    assert(action.ok, 'invader committed');
    assert(commitEquipment(s, 'player', s.equipmentDecision, null, cardsById).ok, 'invader passes equipment');
    const revealed = commitEquipment(s, 'rival', s.equipmentDecision, null, cardsById);
    assert(revealed.ok, 'defender passes equipment');
    return revealed.encounter;
  }
  function fight(fixture) {
    const encounter = commit(fixture);
    assert(completeInvasion(fixture.s, encounter).ok, 'combat settled');
    return fixture.s.combatResult;
  }
  function harness(samples = []) {
    const queue = [];
    let state;
    const game = createSession({ cardsById, rng: () => samples.shift() ?? 0,
      schedule(fn) { queue.push(fn); }, render(s) { state = s; } });
    game.start();
    return { game, get state() { return state; }, next() { assert(queue.length, 'scheduled callback exists'); queue.shift()(); } };
  }
  function humanLanding(h, id = 'card_16') {
    claim(h.state, 1, 'card_18');
    const instance = copy(id);
    h.state.participants.player.hand.push(instance);
    assert(h.game.roll(), 'session roll'); h.next();
    return instance;
  }

  check('Defensive creatures cannot invade from hand', () => {
    for (const invader of ['card_72', 'card_189']) {
      const f = setup({ invader });
      assert(preview(f).reason?.includes('Defensive'), 'specific Defensive rejection');
    }
  });
  check('Unaffordable and terrain-restricted invasions leave the match intact', () => {
    const poor = setup({ invader: 'card_16', crystals: 39 });
    const wet = setup({ space: 2, invader: 'card_16' });
    // The only shipped forbidden-terrain creatures are already Defensive. Use a
    // fixture definition to isolate the distinct terrain legality check.
    const restricted = { ...cardsById, card_16: { ...cardsById.card_16, forbiddenTerrains: ['Water'] } };
    for (const [f, defs, reason] of [[poor, cardsById, '40 crystals'], [wet, restricted, 'Water']]) {
      const before = JSON.stringify(f.s);
      const result = commitInvasion(f.s, 'player', f.s.lastLanding, f.instance.instanceId, defs);
      assert(!result.ok && result.reason.includes(reason), 'ineligible commit rejected');
      equal(JSON.stringify(f.s), before, 'match unchanged');
    }
  });
  check('A canceled invasion keeps the pending landing, hand and wallet', () => {
    const h = harness(); const instance = humanLanding(h); const s = h.state;
    const before = JSON.stringify(s);
    const quote = h.game.previewInvasion(instance.instanceId);
    assert(quote.ok, 'preview succeeds');
    h.game.cancelInvasion();
    assert(!h.game.confirmInvasion(quote), 'cancel invalidates preview');
    equal(JSON.stringify(s), before, 'decision and wallet intact');
  });
  check('Commit pays once and reserves the exact hand copy and contested defender', () => {
    const f = setup({ invader: 'card_16', level: 3 });
    const twin = copy('card_16'); f.p.hand.push(twin);
    const e = commit(f);
    assert(!commitInvasion(f.s, 'player', f.s.lastLanding, twin.instanceId, cardsById).ok, 'duplicate commit rejected');
    equal([wallets(f.s), f.p.hand, f.s.phase, f.tile.level, f.s.boardActionUsed, f.s.tollObligation], [[160, 200], [twin], PHASES.COMBAT, 3, true, null], 'only printed cost leaves wallet');
    assert(e.invader.instance === f.instance && f.tile.creature === f.deployed && !endTurn(f.s, 'player').ok, 'reserved territory remains occupied pending settlement');
  });
  check('Matching level-3 defender receives +30 temporary Health while an off-terrain invader remains legal', () => {
    const f = setup({ defender: 'card_96', level: 3, invader: 'card_112' });
    const { invader, defender } = preview(f).encounter;
    equal([defender.terrainBonusHealth, defender.permanentMaxHealth, invader.terrainBonusHealth], [30, 40, 0], 'defender terrain only');
    equal(preview(setup({ invader: 'card_96' })).encounter.invader.terrainBonusHealth, 0, 'matching invader also receives no bonus');
  });
  check('Mismatched and Neutral defenders have no bonus Health', () => {
    for (const defender of ['card_16', 'card_161']) equal(preview(setup({ defender, level: 5 })).encounter.defender.terrainBonusHealth, 0, 'no ordinary terrain bonus');
  });
  check('Both sides count two real owned adjacent ordinary territories for +20 Attack', () => {
    for (const controller of ['player', 'rival']) {
      const f = setup({ space: 2, invader: 'card_16' });
      claim(f.s, 1, 'card_16', controller); claim(f.s, 3, 'card_16', controller);
      const { invader, defender } = preview(f).encounter;
      equal([invader.combatAttack, defender.combatAttack], controller === 'player' ? [60, 40] : [40, 60], 'friendly adjacency and nothing for opponent');
    }
    const f = setup(); claim(f.s, 2, 'card_16', 'player');
    f.s.territories[0] = { ...f.s.territories[2] }; // Even a bogus claim on Base grants nothing.
    equal(preview(f).encounter.invader.adjacencyAttack, 10, 'Base never counts');
  });
  check('Invader wins tied initiative; a defeated defender cannot retaliate', () => {
    const result = fight(setup({ defender: 'card_18' }));
    equal(result.fight.strikes.map(({ role, dealt, defeated }) => [role, dealt, defeated]), [['invader', 10, true]], 'one damaging strike, no retaliation');
  });
  check('Capture preserves existing level, terrain and physical invader; no toll and chains reprice', () => {
    const f = setup({ space: 3, level: 4, defender: 'card_19', invader: 'card_16' });
    claim(f.s, 8, 'card_16', 'player'); claim(f.s, 13, 'card_16');
    const r = fight(f);
    equal([r.outcome, f.tile.owner, f.tile.level, f.tile.element, f.tile.creature.health, r.toll, f.s.tollObligation], ['captured', 'player', 4, 'Earth', 40, null, null], 'captured unchanged land');
    assert(f.tile.creature.instance === f.instance && f.s.creatureDeaths.length === 1 && f.s.creatureDeaths[0].instance === f.deployed.instance && !f.s.participants.rival.spent.length, 'death is recorded separately from spent');
    const economy = deriveEconomy(f.s);
    equal([economy.territories[3].value, economy.territories[13].value, economy.participants.player.totalPower], [1200, 100, 1510], 'both chains and Total Power recalculate');
  });
  check('Defender victory preserves existing injuries plus base damage, and charges one toll', () => {
    const f = setup({ space: 3, defender: 'card_161', health: 31, invader: 'card_94' });
    const e = commit(f);
    claim(f.s, 8, 'card_16'); // Fixture-only chain change proves the toll is not frozen at landing or commitment.
    assert(completeInvasion(f.s, e).ok && !completeInvasion(f.s, e).ok, 'settlement once only');
    equal([f.s.combatResult.outcome, f.tile.creature.health, f.tile.level, f.tile.element, f.tile.owner], ['defended', 1, 1, 'Earth', 'rival'], 'injured defender stays injured');
    assert(f.tile.creature === f.deployed && f.s.creatureDeaths[0].instance === f.instance, 'only invader defeated');
    equal([f.s.tollObligation.amount, f.s.tollObligation.paid, logs(f.s, 'toll'), wallets(f.s)], [30, 30, 1, [140, 230]], 'one chain-adjusted toll from the final board');
  });
  check('Both survive: return a fresh, injury-free card and charge a single toll', () => {
    const f = setup({ invader: 'card_112', defender: 'card_161' });
    const result = fight(f); const returned = f.p.hand[0];
    equal([result.outcome, result.fight.invader.exposedBaseHealth, f.tile.creature.health, result.returned, logs(f.s, 'toll')], ['retreat', 10, 10, 'hand', 1], 'both survive; no takeover');
    assert(returned.cardId === f.instance.cardId && returned.instanceId !== f.instance.instanceId && Object.keys(returned).length === 2, 'fresh identity has only printed definition reference');
    equal(f.s.creatureDeaths.length, 0, 'no deaths for retreat');
  });
  check('Full hand sends the freshly returned instance to spent, not the death ledger', () => {
    const f = setup({ invader: 'card_112', defender: 'card_161' });
    const e = commit(f);
    // Inject a full hand between commitment and settlement (future effect path).
    for (let i = 0; i < 6; i++) f.p.hand.push(copy('card_18'));
    assert(completeInvasion(f.s, e).ok, 'full-hand retreat resolved');
    equal([f.p.hand.length, f.p.spent.map(c => c.cardId), f.s.combatResult.returned, logs(f.s, 'toll'), f.s.creatureDeaths.length], [6, ['card_112'], 'spent', 1, 0], 'return discarded, not destroyed');
    assert(f.p.spent[0].instanceId !== f.instance.instanceId, 'discarded return is fresh');
  });
  check('Mutual destruction empties and resets the territory without changing terrain or charging toll', () => {
    const f = setup({ level: 5 }); f.tile.status = 'fixture';
    const e = commit(f);
    for (const actor of [e.invader, e.defender]) applyPhysicalDamage(actor, 999); // Future simultaneous effect.
    assert(completeInvasion(f.s, e).ok, 'mutual defeat uses regular settlement');
    equal([f.tile.creature, f.tile.owner, f.tile.level, f.tile.element, f.tile.status, f.s.combatResult.toll, f.s.creatureDeaths.length], [null, null, 1, 'Fire', undefined, null, 2], 'vacancy, two deaths, no toll');
  });
  check('Damage consumes terrain, temporary then base; cleanup cannot promote bonuses or subtract twice', () => {
    const f = setup({ space: 3, level: 2, defender: 'card_161', invader: 'card_112' });
    claim(f.s, 4, 'card_16');
    const result = fight(f);
    equal([result.encounter.defender.combatAttack, f.tile.creature.attack, f.tile.creature.health, f.tile.creature.maxHealth], [40, 30, 30, 40], '20 terrain absorbed, then 10 persistent damage; adjacency is temporary');
    const shielded = setup({ space: 3, level: 5, defender: 'card_189', health: 22 });
    const shieldResult = fight(shielded);
    equal([shieldResult.fight.defender.terrainBonusHealth, shielded.tile.creature.health, shieldResult.fight.strikes[1].dealt], [30, 22, 0], 'unused terrain protection never heals; zero attack deals zero');
    const e = preview(setup({ space: 3, level: 2, defender: 'card_161', invader: 'card_112' })).encounter;
    e.defender.temporaryBonusHealth = 7;
    equal(resolveCombat(e).strikes[0].damage, { terrainBonusHealth: 20, temporaryBonusHealth: 7, exposedBaseHealth: 3 }, 'temporary pool precedes persistent Health');
  });
  check('Failed invasion consumes board action even after acknowledging a paid result', () => {
    const f = setup({ space: 2, friendly: [1] });
    const result = fight(f);
    assert(!endTurn(f.s, 'player').ok, 'continue required');
    assert(acknowledgeCombat(f.s, result) && !acknowledgeCombat(f.s, result), 'result acknowledged exactly once');
    assert(f.s.boardActionUsed && !checkCommandSite(f.s, 'player', 1).ok && endTurn(f.s, 'player').ok, 'no second board action; turn can end');
  });
  check('Unaffordable post-combat toll uses mandatory cash transfer, release or bankruptcy', () => {
    const f = setup({ space: 3, defender: 'card_158', invader: 'card_94', crystals: 35, friendly: [2] });
    const result = fight(f);
    equal([wallets(f.s), f.s.phase, f.s.tollObligation.amount, f.s.tollObligation.remaining], [[0, 205], PHASES.PENDING_DEBT, 20, 15], 'only available cash paid; 15 remains');
    assert(acknowledgeCombat(f.s, result), 'dismiss result before liquidation');
    assert(liquidateTerritory(f.s, 'player', previewLiquidation(f.s, 'player', 2)).ok, 'regular release settles debt');
    equal([wallets(f.s), f.s.boardActionUsed, f.s.tollObligation.remaining, logs(f.s, 'toll')], [[85, 220], true, 0, 1], 'excess retained without restoring action');
    const empty = setup({ space: 3, defender: 'card_161', invader: 'card_94', crystals: 35 });
    const recovery = fight(empty);
    equal([recovery.turnEnded, empty.p.position, wallets(empty.s), empty.s.activeParticipant], [true, 0, [200, 205], 'rival'], 'no-asset recovery and normal handoff');
  });
  check('Restart rejects unfinished combat callbacks, settlement results and stale landing quotes', () => {
    const h = harness();
    const instance = humanLanding(h); const quote = h.game.previewInvasion(instance.instanceId);
    assert(h.game.confirmInvasion(quote), 'start invasion');
    assert(h.game.chooseEquipment(h.state.equipmentDecision, null), 'player passes equipment'); h.next();
    h.game.start(); const snapshot = JSON.stringify(h.state); h.next();
    assert(!h.game.confirmInvasion(quote) && !h.game.payToll(quote.encounter.landing), 'stale controls rejected');
    equal(JSON.stringify(h.state), snapshot, 'stale callback does not affect restart');
    const fresh = humanLanding(h); assert(h.game.confirmInvasion(h.game.previewInvasion(fresh.instanceId)), 'new invasion');
    assert(h.game.chooseEquipment(h.state.equipmentDecision, null), 'player passes equipment'); h.next(); h.next();
    const result = h.state.combatResult; assert(result, 'result shown');
    h.game.start(); assert(!h.game.continueCombat(result), 'old Continue rejected');
    equal([h.state.combatResult, h.state.creatureDeaths.length, wallets(h.state)], [null, 0, [200, 200]], 'clean fresh session');
  });
  check('Ordinary Pay Toll still enables commands; Rival can choose a capture using public cards', () => {
    const f = setup({ space: 2, friendly: [1] });
    assert(payLandingToll(f.s, 'player', f.s.lastLanding).ok && !payLandingToll(f.s, 'player', f.s.lastLanding).ok, 'pay once');
    assert(executeTerritoryCommand(f.s, 'player', { kind: 'improve', spaceId: 1, target: 2 }, cardsById).ok, 'eligible improvement after toll');
    const h = harness([.8, 0]);
    claim(h.state, 1, 'card_18', 'player'); h.state.participants.rival.hand.push(copy('card_18'));
    h.next(); h.next(); h.next();
    assert(h.game.chooseEquipment(h.state.equipmentDecision, null), 'human defender passes equipment'); h.next();
    const result = h.state.combatResult;
    equal([result?.outcome, h.state.territories[1].owner, wallets(h.state)], ['captured', 'rival', [200, 200]], 'Rival makes a cost-effective capture');
    assert(h.game.continueCombat(result) && !h.game.continueCombat(result), 'Continue does not replay'); h.next();
    equal(h.state.activeParticipant, 'player', 'Rival ends normally');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Run the other regression suites and live Play checklist separately.');
}).catch(fail);
