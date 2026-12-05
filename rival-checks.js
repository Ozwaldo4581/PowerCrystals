import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createInitialState } from './state.js';
import { createSession } from './session.js';
import { rivalPublicState } from './rival-public.js';
import { pickRival, RIVAL_WEIGHTS } from './rival-evaluator.js';
import { candidates } from './rival-candidates.js';
import { deriveEconomy } from './economy.js';
import { prepareCombat, resolveCombat } from './combat.js';
import { checkEquipment } from './equipment.js';
import { PHASES, chooseTurnOrder, checkSummon, summonCreature, commitInvasion, commitEquipment,
  commitSpell, getLandingDecision, payLandingToll } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const R = 'rival', P = 'player';
const copy = id => expandRecipe({ [id]: 1 })[0];
function give(s, actor, id) { const c = copy(id); s.participants[actor].hand.push(c); return c; }
function run({ cardsById: cards }) {
  function fresh(actor = R, phase = PHASES.LANDING, space = 1) {
    const s = createInitialState();
    chooseTurnOrder(s, () => actor === R ? .8 : .1);
    s.phase = phase;
    s.participants[actor].position = space;
    if (phase === PHASES.LANDING_DECISION) s.lastLanding = { id: 1, visitor: actor, spaceId: space };
    return s;
  }
  function claim(s, space, owner, cardId, level = 1, health) {
    const def = cards[cardId];
    Object.assign(s.territories[space], { owner, level, creature: {
      instance: copy(cardId), attack: def.attack, health: health ?? def.health, maxHealth: def.maxHealth,
    } });
  }
  const pick = (s, kind) => pickRival(rivalPublicState(s), kind, cards);
  function harness(options = {}) {
    const queue = [], delays = [];
    let state, calls = 0;
    const game = createSession({ cardsById: cards, rng: () => calls++ ? 0 : .9,
      schedule(fn, ms) { queue.push(fn); delays.push(ms); }, render(s) { state = s; }, ...options });
    game.start();
    return { game, queue, delays, get s() { return state; }, get calls() { return calls; }, drain() {
      let remaining = 80;
      while (queue.length && remaining--) queue.shift()();
      assert(!queue.length, 'scheduled work converges');
    } };
  }

  check('Unaffordable action candidates are excluded; a legal off-affinity claim works', () => {
    const s = fresh();
    s.participants[R].crystals = 0;
    const ogre = give(s, R, 'card_96'), goblin = give(s, R, 'card_19');
    assert(!checkSummon(s, R, ogre.instanceId, cards).ok, 'printed cost blocks Fire Ogre');
    equal(pick(s, 'board').instanceId, goblin.instanceId, 'free Neutral creature on Fire');
  });

  check('One board action is shared by summons and every command', () => {
    const s = fresh();
    claim(s, 5, R, 'card_96'); s.commandSpaces = [5];
    const goblin = give(s, R, 'card_19');
    assert(summonCreature(s, R, goblin.instanceId, cards).ok, 'commit once');
    equal(pick(s, 'board').type, 'pass', 'no second action');
  });

  check('Invasion projection uses shared ability, affinity and equipment outcomes', () => {
    const s = fresh(R, PHASES.LANDING_DECISION, 2);
    claim(s, 2, P, 'card_108', 2);
    const wisp = give(s, R, 'card_94');
    const scroll = give(s, R, 'card_274');
    const attack = pick(s, 'landing');
    equal(attack.instanceId, wisp.instanceId, 'Fire Wisp can capture with the right loadout');
    const bare = resolveCombat(prepareCombat(attack.battle));
    equal([bare.strikes[0].attack, bare.strikes[0].immunity, bare.defender.terrainBonusHealth], [40, true, 20], 'invasion bonus, immunity, level-two terrain pool');
    assert(commitInvasion(s, R, s.lastLanding, wisp.instanceId, cards).ok, 'live invasion');
    equal(pick(s, 'equipment').instanceId, scroll.instanceId, 'Fire Scroll bypasses immunity and terrain');
    const q = checkEquipment(s.participants[R], wisp.cardId, scroll.instanceId, cards);
    const hit = resolveCombat(prepareCombat(attack.battle, { invader: q.equipment }));
    equal([hit.strikes[0].outgoing, hit.defender.alive], [45, false], 'shared scroll critical strike');
  });

  check('Rival can develop a solid defender and cast a useful economy spell', () => {
    const s = fresh(R, PHASES.LANDING, 0);
    claim(s, 3, R, 'card_189');
    s.commandSpaces = [3]; s.participants[R].crystals = 350;
    equal(pick(s, 'board').command?.kind, 'improve', 'one defended territory has a worthwhile improvement');
    s.phase = PHASES.SPELL;
    s.participants[R].lapsCompleted = 3;
    const lap = give(s, R, 'card_410');
    const choice = pick(s, 'spell');
    equal([choice.instanceId, choice.quote.target.gain], [lap.instanceId, 150], 'exact immediate lap gain');
  });

  check('Rival can decline invasion and still develop after paying toll', () => {
    const s = fresh(R, PHASES.LANDING_DECISION, 2);
    claim(s, 2, P, 'card_108'); claim(s, 1, R, 'card_72');
    s.commandSpaces = [1]; s.participants[R].crystals = 450;
    give(s, R, 'card_94');
    equal(pick(s, 'landing').type, 'toll', 'without a scroll small Wisp cannot beat Water Wisp');
    const decision = getLandingDecision(s, R);
    assert(payLandingToll(s, R, decision.landing).ok && !s.boardActionUsed, 'toll leaves board action available');
    assert(pick(s, 'board').type !== 'pass', 'fresh command evaluation after the transfer');
  });

  check('Rival defends with a legal creature assist when it saves the territory', () => {
    const s = fresh(P, PHASES.LANDING_DECISION, 1);
    claim(s, 1, R, 'card_193', 3);
    const merc = give(s, P, 'card_16'), assist = give(s, R, 'card_19');
    assert(commitInvasion(s, P, s.lastLanding, merc.instanceId, cards).ok, 'invasion');
    assert(commitEquipment(s, P, s.equipmentDecision, null, cards).ok, 'human locks Pass');
    equal(pick(s, 'equipment').instanceId, assist.instanceId, 'assist survives and retaliates');
  });

  check('Human sealed equipment is not in the decision API', () => {
    const base = fresh(P, PHASES.LANDING_DECISION, 1);
    claim(base, 1, R, 'card_193', 3);
    const merc = give(base, P, 'card_16'), sword = give(base, P, 'card_288'); give(base, R, 'card_19');
    const inputs = [null, sword.instanceId].map(selected => {
      const s = structuredClone(base);
      assert(commitInvasion(s, P, s.lastLanding, merc.instanceId, cards).ok, 'commit invasion');
      assert(commitEquipment(s, P, s.equipmentDecision, selected, cards).ok, 'lock actual hidden choice');
      return rivalPublicState(s);
    });
    equal(inputs[0], inputs[1], 'same public matchup, hand and wallet');
    equal(pickRival(inputs[0], 'equipment', cards), pickRival(inputs[1], 'equipment', cards), 'same evaluation');
  });

  check('Only deck counts enter the evaluator, even if hidden piles differ', () => {
    const s = fresh(); give(s, R, 'card_19');
    const a = copy('card_16'), b = copy('card_18');
    s.participants[P].drawPile = [a, b];
    const first = rivalPublicState(s);
    s.participants[P].drawPile = new Proxy([b, a], { get(target, key) {
      if (key === 'length') return target.length;
      throw new Error(`Attempted to inspect hidden draw field ${String(key)}`);
    } });
    const second = rivalPublicState(s);
    equal(second, first, 'no order or references from either pile');
    equal(pickRival(first, 'board', cards), pickRival(second, 'board', cards), 'same choice');
  });

  check('Simulation leaves live state and random sampling alone', () => {
    const h = harness(), s = h.s;
    s.participants[R].position = 19; s.participants[R].checkpoints = { A: true, B: true };
    for (const id of ['card_384', 'card_453', 'card_389', 'card_392']) give(s, R, id);
    const before = JSON.stringify(s);
    assert(pick(s, 'spell')?.type === 'spell', 'qualified Base route is worth changing');
    equal([JSON.stringify(s), h.calls], [before, 1], 'no payment, card transfer, RNG call or scheduled simulation');
    equal(h.queue.length, 1, 'only the original turn callback was scheduled');
    const board = fresh(R, PHASES.LANDING, 3);
    claim(board, 3, R, 'card_72'); claim(board, 4, P, 'card_19', 2, 10);
    board.commandSpaces = [3]; give(board, R, 'card_288');
    const boardBefore = JSON.stringify(board);
    assert(pick(board, 'board')?.type === 'command', 'includes a simulated movement battle');
    equal(JSON.stringify(board), boardBefore, 'board, origin, wallet and equipment unchanged');
  });

  check('Session automatically sells and releases, then processes bankruptcy normally', () => {
    const h = harness({ fastRival: () => true }), s = h.s, r = s.participants[R];
    claim(s, 1, P, 'card_96', 5); claim(s, 10, R, 'card_96');
    r.crystals = 0; r.shares.Water = 1;
    h.drain();
    equal([s.activeParticipant, r.position, r.crystals, r.shares.Water, s.territories[10].owner], [P, 0, 200, 0, null], 'normal no-asset recovery');
    for (const kind of ['liquidation', 'bankruptcy']) assert(s.log.some(e => e.kind === kind), `${kind} recorded`);
    assert(h.delays.slice(1).every(ms => ms <= 35), 'fast mode shortens scheduling, not gameplay');
  });

  check('Extra cast re-plans; no-op spells and commands lose to Pass', () => {
    const s = fresh(R, PHASES.SPELL);
    s.participants[R].lapsCompleted = 1; s.participants[P].lapsCompleted = 5;
    const shatter = give(s, R, 'card_347'), lap = give(s, R, 'card_410'), threat = give(s, P, 'card_410');
    const first = pick(s, 'spell');
    equal([first.instanceId, first.targetId], [shatter.instanceId, threat.instanceId], 'deny high public economy gain');
    assert(commitSpell(s, R, first.instanceId, first.targetId, cards).extraCast, 'same rules retain allowance');
    equal(pick(s, 'spell').instanceId, lap.instanceId, 'remaining spell re-evaluated');
    s.participants[R].lapsCompleted = 0;
    equal(pick(s, 'spell').type, 'pass', 'zero payout does not waste a card');
    const board = fresh(R, PHASES.LANDING, 20);
    board.participants[R].crystals = 0; board.commandSpaces = [20];
    claim(board, 20, R, 'card_19');
    equal(pick(board, 'board').type, 'pass', 'an equivalent relocation cannot trigger a no-benefit loop');
  });

  check('Player and Rival share identical deployment legality', () => {
    for (const pid of [P, R]) {
      const s = fresh(pid, PHASES.LANDING, 2);
      const flame = give(s, pid, 'card_72'), goblin = give(s, pid, 'card_19');
      const before = JSON.stringify(s);
      assert(!summonCreature(s, pid, flame.instanceId, cards).ok && JSON.stringify(s) === before, 'forbidden terrain is an atomic rejection');
      assert(summonCreature(s, pid, goblin.instanceId, cards).ok, 'off-affinity is legal for both');
    }
  });

  check('Candidate enumeration covers ordinary movement, Living Flame, and development commands', () => {
    const s = fresh(); s.participants[R].crystals = 2000; s.commandSpaces = [3, 8];
    claim(s, 3, R, 'card_72'); claim(s, 8, R, 'card_96'); give(s, R, 'card_19');
    const view = rivalPublicState(s);
    const choices = [...candidates(view, 'board', cards, { economy: deriveEconomy(view), reserve: RIVAL_WEIGHTS.reserve })];
    equal([...new Set(choices.flatMap(c => c.command ? [c.command.kind] : []))].sort(),
      ['activate', 'exchange', 'improve', 'move', 'terrain'], 'all command kinds included');
    assert(!choices.some(c => c.command?.kind === 'move' && c.command.spaceId === 3), 'Defensive exception applies only to activation');
  });

  check('Overflow values an affordable expansion creature and trims redundant unusable spells', () => {
    const s = fresh(R, PHASES.DRAW);
    s.participants[R].crystals = 25;
    give(s, R, 'card_410'); const goblin = give(s, R, 'card_19');
    for (const id of ['card_410', 'card_410', 'card_286', 'card_409', 'card_392']) give(s, R, id);
    s.pendingDiscard = { actor: R, drawId: s.participants[R].hand.at(-1).instanceId };
    const discard = pick(s, 'discard');
    equal(discard.cardId, 'card_410', 'redundant zero-lap spell is expendable');
    assert(discard.instanceId !== goblin.instanceId, 'keep the affordable expansion copy');
  });

  check('Production session waits for the human equipment choice, then proceeds', () => {
    const h = harness(), s = h.s; claim(s, 1, P, 'card_18');
    give(s, R, 'card_94'); h.drain();
    equal([s.equipmentDecision?.actor, s.equipmentDecision?.role, s.battleHistory.length], [P, 'defender', 0], 'no auto-selection for human');
    assert(h.game.chooseEquipment(s.equipmentDecision, null), 'human explicitly passes');
    h.drain();
    assert(s.combatResult && h.game.continueCombat(s.combatResult), 'presentation acknowledges settlement once');
    h.drain();
    equal([s.activeParticipant, s.territories[1].owner], [P, R], 'capture settled and Rival hands back turn');
  });

  finish('Deterministic scenarios use the same validators, evaluator and combat engine as Play.');
}
loadFixedDecks().then(run).catch(fail);
