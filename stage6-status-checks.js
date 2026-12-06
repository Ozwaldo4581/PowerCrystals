import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createInitialState } from './state.js';
import { createSession } from './session.js';
import { chooseRivalSpell } from './rival-fixture-tools.js';
import { makeMovementStatus } from './movement-status.js';
import { renderStatus, renderTurn } from './ui.js';
import { PHASES, chooseTurnOrder, checkSpell, previewSpell, commitSpell, passSpell, commitRoll, stepMovement, commitExchange,
  endTurn, discardCard, payLandingToll, summonCreature } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const SPRINT = 'card_384', DRAG = 'card_453', ONE = 'card_389', SIX = 'card_392', RAT = 'card_18';
const copy = id => expandRecipe({ [id]: 1 })[0];
const give = (s, actor, id) => {
  const card = copy(id);
  s.participants[actor].hand.push(card);
  return card;
};
const statuses = s => [s.participants.player.statuses, s.participants.rival.statuses];
const logs = (s, kind) => s.log.filter(e => e.kind === kind);
function fresh(first = 'player', round = 1) {
  const s = createInitialState({ legacySingleSpellPhase: true });
  chooseTurnOrder(s, () => first === 'player' ? 0 : .9);
  s.round = round;
  return s;
}
function hops(s) {
  const entered = [];
  while (s.movement) {
    const { participant: actor, index, path } = s.movement;
    const step = stepMovement(s);
    assert(step.ok, 'process one hop');
    if (index < path.length) entered.push(s.participants[actor].position);
    if (step.exchangeVisit) assert(commitExchange(s, actor, step.exchangeVisit, null).ok, 'pass at Exchange during the movement-spell test');
  }
  return entered;
}
function finishTurn(s, drawOptions) {
  const actor = s.activeParticipant;
  if (s.phase === PHASES.SPELL) assert(passSpell(s, actor).ok, 'visit otherwise empty Spell phase');
  assert(commitRoll(s, actor, () => 0).ok, 'commit turn roll');
  hops(s);
  assert(endTurn(s, actor, drawOptions).ok, 'hand off normally');
}

function run({ cardsById, decksById }) {
  const cast = (s, id, target) => {
    const actor = s.activeParticipant;
    const card = give(s, actor, id);
    const made = commitSpell(s, actor, card.instanceId, target, cardsById);
    assert(made.ok, `cast ${cardsById[id].name} on ${target}`);
    return made;
  };
  function distribution(id, outcomes, source) {
    const size = outcomes.length;
    const counts = Object.fromEntries(outcomes.map(value => [value, 0]));
    let calls = 0;
    // Midpoints from equally spaced samples exercise every equal-width bucket.
    for (let i = 0; i < size * 6; i++) {
      const s = fresh();
      const applied = id ? cast(s, id, 'player').status : undefined;
      if (!id) passSpell(s, 'player');
      const roll = commitRoll(s, 'player', () => { calls++; return (i + .5) / (size * 6); });
      if (!roll.ok || roll.source !== source || !Object.hasOwn(counts, roll.value) || s.participants.player.statuses[0] !== applied) {
        throw new Error(`Unexpected roll or status at sample ${i}: ${JSON.stringify(roll)}`);
      }
      counts[roll.value]++;
    }
    equal(Object.values(counts), outcomes.map(() => 6), 'same count in each legal outcome bucket');
    equal(calls, size * 6, 'one RNG sample per random roll');
  }
  function fixed(id, amount, source) {
    const s = fresh();
    const made = cast(s, id, 'player');
    equal([made.status.expiry, s.lastRoll], [{ kind: 'next-roll' }, null], 'untimed status, no early roll');
    const roll = commitRoll(s, 'player', () => { throw new Error('fixed roll sampled RNG'); });
    equal([roll.value, roll.source, roll.path.length, ...statuses(s)], [amount, source, amount, [], []], 'fixed result and immediate consumption');
    hops(s);
    assert(endTurn(s, 'player').ok, 'end first turn');
    finishTurn(s);
    assert(passSpell(s, 'player').ok && commitRoll(s, 'player', () => .3).value === 2, 'next turn uses the normal die');
  }

  check('Ordinary rolls are equally distributed over 1–6', () => distribution(null, [1, 2, 3, 4, 5, 6], 'normal'));
  check('Sprint uses only 6, 7 and 8, equally likely, without consumption', () => distribution(SPRINT, [6, 7, 8], 'sprint'));
  check('Drag uses only 1, 2 and 3, equally likely, without consumption', () => distribution(DRAG, [1, 2, 3], 'drag'));
  check('Roll 1 commits exactly 1 and is consumed', () => fixed(ONE, 1, 'roll-one'));
  check('Roll 6 commits exactly 6 and is consumed', () => fixed(SIX, 6, 'roll-six'));

  check('Roll 6 takes precedence over Sprint without removing it or changing the other participant', () => {
    const s = fresh('rival');
    const other = cast(s, DRAG, 'rival').status;
    finishTurn(s);
    const sprint = cast(s, SPRINT, 'player').status;
    finishTurn(s); finishTurn(s);
    const newStatus = cast(s, SIX, 'player').status;
    equal(statuses(s), [[sprint, newStatus], [other]], 'independent collections preserve both movement effects');
    finishTurn(s); finishTurn(s);
    equal(statuses(s), [[], []], 'fixed result is consumed and both timed modifiers expire on their own boundaries');
    assert(logs(s, 'status-consumed').some(e => e.text.includes('Roll 6')), 'fixed status consumption was logged');
    assert(logs(s, 'status').some(e => e.text.includes('Sprint expired')), 'Sprint expiration was logged');
  });

  check('The newer Drag controls the result while Sprint remains active', () => {
    const s = fresh();
    const sprint = cast(s, SPRINT, 'rival').status;
    finishTurn(s);
    const drag = cast(s, DRAG, 'rival').status;
    const roll = commitRoll(s, 'rival', () => .99);
    equal([roll.value, roll.source, ...statuses(s)], [3, 'drag', [], [sprint, drag]], 'only Drag affects this roll');
  });

  check('Round 4 Player Sprint expires immediately before Player’s round 6 Spell, after any discard', () => {
    const s = fresh('player', 4);
    const status = cast(s, SPRINT, 'player').status;
    equal(status, { id: 'sprint', identity: 'sprint', sourceCardId: SPRINT, target: 'player', appliedBy: 'player', round: 4, phase: PHASES.SPELL,
      expiry: { kind: 'phase', round: 6, phase: PHASES.SPELL, participant: 'player' } }, 'status carries complete clock metadata');
    finishTurn(s); finishTurn(s);
    equal([s.round, s.activeParticipant, s.phase, (s.participants.player.statuses[0] ?? null)], [5, 'player', PHASES.SPELL, status], 'round 5 Spell does not expire it');
    finishTurn(s);
    equal([s.lastRoll.source, (s.participants.player.statuses[0] ?? null)], ['sprint', status], 'second Sprint roll retains status');
    for (let i = 0; i < 6; i++) give(s, 'player', RAT);
    s.participants.player.drawPile.push(copy(RAT));
    finishTurn(s, { decksById });
    equal([s.round, s.activeParticipant, s.phase, (s.participants.player.statuses[0] ?? null)], [6, 'player', PHASES.DRAW, status], 'round advance and Draw do not expire it');
    const pending = s.pendingDiscard;
    assert(discardCard(s, 'player', pending.drawId, pending.drawId).ok, 'finish mandatory discard');
    equal([s.phase, (s.participants.player.statuses[0] ?? null), logs(s, 'status').length], [PHASES.SPELL, null, 1], 'expires on entry once');
    assert(passSpell(s, 'player').ok && commitRoll(s, 'player', () => 0).source === 'normal', 'round 6 roll after expiry');
  });

  check('Cross-target durations use the caster’s Spell boundary with Rival first or second', () => {
    for (const first of ['player', 'rival']) for (const caster of ['player', 'rival']) {
      const target = caster === 'player' ? 'rival' : 'player';
      const s = fresh(first, 4);
      if (s.activeParticipant !== caster) finishTurn(s);
      const timed = cast(s, SPRINT, target).status;
      let affected = 0;
      for (let turn = 0; turn < 4; turn++) {
        equal((s.participants[target].statuses[0] ?? null), timed, 'status survives every earlier phase boundary');
        const active = s.activeParticipant;
        const round = s.round;
        finishTurn(s);
        if (active === target) {
          equal(s.lastRoll.source, 'sprint', `target still rolls Sprint in round ${round}`);
          affected++;
        }
      }
      equal([affected, s.round, s.activeParticipant, s.phase, (s.participants[target].statuses[0] ?? null), logs(s, 'status').length],
        [2, 6, caster, PHASES.SPELL, null, 1], 'only the applying participant’s due Spell expires the effect');
    }
  });

  check('An eight-space Sprint crosses both kinds of checkpoint, Base and Rest through the normal path', () => {
    for (const [start, expected, wallet, laps, markers, incomes] of [
      [17, [18, 19, 20, 21, 22, 23, 0, 1], 400, 1, { A: false, B: false }, 2],
      [5, [6, 7, 8, 9, 10, 11, 12, 13], 200, 0, { A: true, B: false }, 1],
    ]) {
      const s = fresh(); const p = s.participants.player;
      p.position = start;
      p.checkpoints.A = start === 17;
      // Enemy land can be crossed without charging a toll; only landing matters.
      Object.assign(s.territories[expected[1]], { owner: 'rival', creature: { instance: copy(RAT), health: 20, maxHealth: 20 } });
      cast(s, SPRINT, 'player');
      const roll = commitRoll(s, 'player', () => .99);
      equal([roll.value, roll.path], [8, expected], 'all eight entered spaces in order');
      equal(hops(s), expected, 'one event per committed hop');
      equal([p.position, p.crystals, p.lapsCompleted, p.checkpoints, logs(s, 'income').length, logs(s, 'land').length,
        s.tollObligation, stepMovement(s).ok], [expected.at(-1), wallet, laps, markers, incomes, 1, null, false], 'income and landing settle once');
    }
  });

  check('Inspection, rendering and rejected Roll never consume a pending fixed result', () => {
    let s;
    const statusPanel = document.createElement('div'), turnPanel = document.createElement('div');
    const game = createSession({ cardsById, rng: () => 0, render(next) {
      s = next; renderStatus(statusPanel, s); renderTurn(turnPanel, s);
    } });
    game.start();
    const card = give(s, 'player', ONE);
    const quote = game.previewSpell(card.instanceId, 'rival');
    assert(quote.ok && game.confirmSpell(quote), 'give Rival the next-roll status');
    const [pending] = s.participants.rival.statuses;
    game.inspect(12); game.inspect(0);
    assert(!commitRoll(s, 'rival', () => { throw new Error('wrong turn sampled RNG'); }).ok, 'Rival is not eligible to roll');
    equal([(s.participants.rival.statuses[0] ?? null), s.lastRoll, logs(s, 'roll').length], [pending, null, 0], 'all views and attempts are non-consuming');
    const rivalCard = statusPanel.querySelectorAll('.pcard')[1];
    assert(rivalCard.textContent.includes('RIVAL') && rivalCard.textContent.includes('Next roll is exactly 1') && rivalCard.textContent.includes('Consumed on next roll'), 'Rival status, effect and deadline are visible');
    s.round = 4; // Simulate elapsed rounds with no eligible Rival roll.
    finishTurn(s);
    equal((s.participants.rival.statuses[0] ?? null), pending, 'no timed expiry on the target’s eventual Spell entry');
    assert(passSpell(s, 'rival').ok && commitRoll(s, 'rival', () => { throw new Error('fixed roll sampled RNG'); }).value === 1,
      'the eventual committed roll still uses the fixed result');
    equal(s.participants.rival.statuses, [], 'consumed only by the actual roll');
  });

  check('Bankruptcy clears only the debtor’s status, with no die or arrival on direct relocation', () => {
    const s = fresh();
    const p = s.participants.player;
    const rivalStatus = cast(s, SPRINT, 'rival').status;
    Object.assign(s.territories[1], { owner: 'rival', creature: { instance: copy(RAT), health: 20, maxHealth: 20 } });
    p.crystals = 0;
    assert(commitRoll(s, 'player', () => 0).ok && stepMovement(s).done, 'ordinary roll to enemy land');
    // Seed a pending fixed status after that real roll, to isolate the no-die relocation path.
    p.statuses = [makeMovementStatus('roll-six', SIX, 'player', 'rival', 1, PHASES.SPELL)];
    const lastRoll = s.lastRoll;
    const result = payLandingToll(s, 'player', s.lastLanding);
    assert(result.ok && result.bankruptcy, 'recovery through the actual debt resolver');
    equal([p.position, ...statuses(s), s.lastRoll, logs(s, 'roll').length, logs(s, 'land').length, logs(s, 'income').length],
      [0, [], [rivalStatus], lastRoll, 1, 1, 0], 'cleared by bankruptcy without a relocation roll');
    assert(logs(s, 'status').some(e => e.text.includes('cleared by bankruptcy')), 'explicit clear is visible');
  });

  check('Restart clears both collections, stale previews and old scheduled movement', () => {
    let s;
    const queue = [];
    const game = createSession({ cardsById, rng: () => 0, schedule: fn => queue.push(fn), render: next => { s = next; } });
    game.start();
    const old = s;
    cast(s, SPRINT, 'rival');
    assert(game.roll(), 'queue a movement hop');
    s.participants.player.statuses = [makeMovementStatus('roll-one', ONE, 'player', 'rival', 1, PHASES.SPELL)];
    assert(statuses(s).every(active => active.length === 1), 'both participants have a status before restart');
    game.start();
    queue.shift()();
    equal([s === old, ...statuses(s), s.lastRoll, s.movement, logs(s, 'status').length], [false, [], [], null, null, 0], 'fresh state ignores old work');
    const card = give(s, 'player', SPRINT);
    const stale = game.previewSpell(card.instanceId, 'rival');
    game.start();
    assert(stale.ok && !game.confirmSpell(stale), 'pre-restart quote cannot apply a status');
    for (let i = 0; i < 5; i++) finishTurn(s);
    equal([s.round, ...statuses(s), logs(s, 'status').length], [3, [], [], 0], 'old expiry cannot fire in the new match');
  });

  check('Movement spells spend printed cost and the spell allowance, not the board action', () => {
    for (const [id, cost] of [[SPRINT, 50], [DRAG, 20], [ONE, 20], [SIX, 10]]) {
      const s = fresh();
      const card = give(s, 'player', id), other = give(s, 'player', ONE), rat = give(s, 'player', RAT);
      const p = s.participants.player;
      p.crystals = cost - 1;
      assert(!checkSpell(s, 'player', card.instanceId, cardsById).ok, 'cannot afford printed cost');
      p.crystals = 200;
      const choice = checkSpell(s, 'player', card.instanceId, cardsById);
      equal([choice.cost, choice.targets.map(t => t.id), choice.extraCast], [cost, ['player', 'rival'], false], 'printed cost and either participant, no Extra cast');
      const invalid = previewSpell(s, 'player', card.instanceId, 1, cardsById);
      assert(!invalid.ok, 'space is not a legal player target');
      assert(commitSpell(s, 'player', card.instanceId, 'rival', cardsById).ok, 'cast using normal allowance');
      equal([p.crystals, p.spent, s.phase, s.boardActionUsed], [200 - cost, [card], PHASES.MOVE, false], 'only spell allowance spent');
      assert(!commitSpell(s, 'player', other.instanceId, 'player', cardsById).ok, 'cannot cast twice');
      assert(commitRoll(s, 'player', () => 0).value === 1 && stepMovement(s).done, 'unaffected Player lands on vacant Fire');
      assert(summonCreature(s, 'player', rat.instanceId, cardsById).ok && s.boardActionUsed, 'normal summon is available');
    }
  });

  check('Duplicate confirmations, roll clicks and timer callbacks have no duplicate effects', () => {
    let s, calls = 0;
    const queue = [];
    const game = createSession({ cardsById, rng: () => { calls++; return 0; }, schedule: fn => queue.push(fn), render: next => { s = next; } });
    game.start();
    const card = give(s, 'player', SIX);
    const first = game.previewSpell(card.instanceId, 'rival');
    const live = game.previewSpell(card.instanceId, 'player');
    assert(first.ok && live.ok && !game.confirmSpell(first), 'superseded preview is rejected');
    assert(game.confirmSpell(live) && !game.confirmSpell(live), 'one successful confirmation');
    assert(game.roll() && !game.roll() && s.participants.player.statuses.length === 0, 'one successful fixed roll and consumption');
    while (queue.length) { const hop = queue.shift(); hop(); hop(); }
    assert(!game.roll(), 'no post-landing roll');
    equal([s.participants.player.position, s.participants.player.crystals, s.participants.player.spent, calls, logs(s, 'spell').length,
      logs(s, 'roll').length, logs(s, 'income').length, logs(s, 'land').length], [6, 240, [card], 1, 1, 1, 1, 1], 'one cost, six hops, one income, one landing; only coin samples RNG');
    const turn = document.createElement('div'); renderTurn(turn, s);
    assert(turn.textContent.includes('6 · Roll 6 (Player)'), 'consumed spell remains the visible source of the committed result');
  });

  check('Rival can choose each status by public route outcomes, only when useful and affordable', () => {
    for (const [id, target, position, markers, expectedRoll] of [
      [SPRINT, 'rival', 17, { A: true, B: false }, 8],
      [DRAG, 'player', 19, { A: true, B: true }, 3],
      [ONE, 'player', 19, { A: true, B: true }, 1],
      [SIX, 'rival', 19, { A: true, B: true }, 6],
    ]) {
      let s, calls = 0;
      const queue = [];
      const game = createSession({ cardsById, rng: () => { calls++; return .99; }, schedule: fn => queue.push(fn), render: next => { s = next; } });
      game.start();
      const rival = s.participants.rival;
      const card = give(s, 'rival', id);
      s.participants.player.position = rival.position = 6;
      assert(!chooseRivalSpell(s, cardsById), 'pass when none of the outcomes changes income or toll exposure');
      Object.assign(s.participants[target], { position, checkpoints: { ...markers } });
      const cost = cardsById[id].costCrystals;
      rival.crystals = cost - 1;
      assert(!chooseRivalSpell(s, cardsById), 'wallet limits Rival');
      rival.crystals = cost;
      const before = JSON.stringify(s);
      const decision = chooseRivalSpell(s, cardsById);
      equal([decision?.instanceId, decision?.targetId, calls, JSON.stringify(s)], [card.instanceId, target, 1, before], 'policy inspects public outcomes without committing or sampling');
      queue.shift()();
      equal([rival.crystals, rival.spent], [0, [card]], 'Rival commits through shared cost and hand rules');
      if (target === 'player') {
        while (queue.length) queue.shift()();
        assert(game.passSpell() && game.roll(), 'Player commits affected roll');
      }
      equal([s.lastRoll.participant, s.lastRoll.value], [target, expectedRoll], 'the chosen target gets the real effect');
    }
  });
  finish('Ordinary Play at 1280×720 requires a separate manual check.');
}

loadFixedDecks().then(run).catch(fail);
