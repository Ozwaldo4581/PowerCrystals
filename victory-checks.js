import { createCheckReport } from './check-report.js';
import { createInitialState, totalPower } from './state.js';
import { CONFIG, PHASE_40_VICTORY_TARGET } from './config.js';
import { createSession } from './session.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { makeMovementStatus } from './movement-status.js';
import { renderStatus, renderMatchResult, renderStaticStatus, renderMenuTurn } from './ui.js';
import { createHandsView } from './hands-view.js';
import { PHASES, chooseTurnOrder, passSpell, commitRoll, stepMovement, endTurn, executeTerritoryCommand,
  payLandingToll, previewDebtShareSale, liquidateShares, concedeMatch, processArrival, commitInvasion,
  commitEquipment, completeInvasion, acknowledgeCombat } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const P = 'player', R = 'rival', GOAL = CONFIG.victoryTarget, LAST = CONFIG.roundLimit;
const copy = id => expandRecipe({ [id]: 1 })[0];

function fresh(first = P) {
  const s = createInitialState({ legacySingleSpellPhase: true });
  chooseTurnOrder(s, () => first === P ? 0 : .99);
  return s;
}
function roll(s, steps = 1) {
  const actor = s.activeParticipant;
  assert(passSpell(s, actor).ok && commitRoll(s, actor, () => (steps - .5) / 6).ok, 'commit a real roll');
}
function move(s, steps = 1) {
  roll(s, steps);
  while (s.movement) assert(stepMovement(s).ok, 'advance committed route');
}
function claim(s, space, actor, id = 'card_161', health = 50) {
  Object.assign(s.territories[space], { owner: actor, creature: { instance: copy(id), attack: 40, health, maxHealth: 50 } });
}
function harness(cardsById, rng = () => 0) {
  let s;
  const queue = [];
  const game = createSession({ cardsById, rng, schedule: fn => queue.push(fn), render: state => { s = state; } });
  game.start();
  return { game, queue, get s() { return s; }, drain() {
    let budget = 30;
    while (queue.length && budget--) queue.shift()();
    assert(!queue.length, 'scheduled work converges');
  } };
}

function run({ cardsById: cards, decksById }) {
  check('Reaching 5,000 at a checkpoint does not win; HUD asks for Return to Base', () => {
    const s = fresh(), p = s.participants[P];
    p.position = 5; p.crystals = GOAL - CONFIG.checkpointIncome;
    move(s);
    equal([p.position, totalPower(s, P), s.matchResult], [6, GOAL, null], 'threshold achieved away from Base');
    const status = document.createElement('div');
    renderStatus(status, s);
    equal([...status.querySelectorAll('progress')].map(el => [el.value, el.max]), [[GOAL, GOAL], [200, GOAL]], 'both objectives visible');
    equal(status.querySelector('.goal-ready')?.textContent, 'Return to Base', 'return objective');
  });
  check('Entering Base with exactly 5,000 Total Power wins, counting shares and territory', () => {
    const s = fresh(), p = s.participants[P];
    claim(s, 1, P); p.shares.Fire = 10; p.crystals = 4750; p.position = 23;
    move(s);
    equal([p.position, s.matchResult.winner, s.matchResult.reason, s.matchResult.finalRound], [0, P, 'base-victory', 1], 'immediate win');
    equal(s.matchResult.participants[P], { totalPower: 5000, wallet: 4750, ownedValue: 100, shareValue: 150, territoryCount: 1, lapsCompleted: 0 }, 'immutable result breakdown');
    assert(s.matchResult.matchId === s.matchId && Object.isFrozen(s.matchResult) && Object.isFrozen(s.matchResult.participants) &&
      Object.values(s.matchResult.participants).every(Object.isFrozen), 'result contains match ID and freezes every nested record');
  });
  check('A qualified 200 C lap converts 4,800 into a Base win', () => {
    const s = fresh(), p = s.participants[P];
    Object.assign(p, { crystals: 4800, position: 23, checkpoints: { A: true, B: true } });
    move(s);
    equal([p.lapsCompleted, p.checkpoints, s.matchResult.participants[P].wallet], [1, { A: false, B: false }, 5000], 'lap settles before the result');
  });
  check('Incomplete checkpoints do not block victory or pay lap income', () => {
    const s = fresh(), p = s.participants[P];
    p.position = 23; p.crystals = GOAL; p.checkpoints.A = true;
    move(s);
    equal([s.matchResult.winner, p.crystals, p.lapsCompleted, p.checkpoints], [P, GOAL, 0, { A: true, B: false }], 'no unqualified lap effects');
  });
  check('An upgrade at Base, initial placement, and starting another turn there do not win', () => {
    const s = fresh(), p = s.participants[P];
    claim(s, 1, P); p.shares.Fire = 5; p.crystals = 4824; p.position = 23;
    move(s);
    equal([p.position, totalPower(s, P), s.matchResult], [0, 4999, null], 'Base arrival below target');
    assert(executeTerritoryCommand(s, P, { kind: 'improve', spaceId: 1, target: 2 }, cards).ok, 'global command at Base');
    equal([totalPower(s, P), s.matchResult], [5004, null], 'upgrade and repricing do not check for victory');
    assert(endTurn(s, P).ok, 'end normally'); move(s); // Rival owes a toll at 1.
    assert(payLandingToll(s, R, s.lastLanding).ok && endTurn(s, R).ok, 'resume Player turn');
    equal([s.activeParticipant, p.position, s.matchResult], [P, 0, null], 'starting at Base is not arriving');
    const initial = createInitialState(); initial.participants[P].crystals = GOAL;
    chooseTurnOrder(initial, () => 0);
    equal(initial.matchResult, null, 'initial placement is not arriving');
  });
  check('Bankruptcy recovers to Base with 200 C without a lap or a defeat', () => {
    const s = fresh(), p = s.participants[P];
    claim(s, 1, R); p.crystals = 0; p.checkpoints = { A: true, B: true };
    move(s);
    assert(payLandingToll(s, P, s.lastLanding).bankruptcy, 'real bankruptcy processed');
    equal([p.position, p.crystals, p.lapsCompleted, s.activeParticipant, s.matchResult], [0, 200, 0, R, null], 'rescue is not a victory event or defeat');
  });
  check('Inactive participant cannot win from toll income, share repricing, or relocation', () => {
    const s = fresh(); claim(s, 1, R); s.participants[R].crystals = 4880;
    move(s); assert(payLandingToll(s, P, s.lastLanding).ok, 'real toll payment');
    equal([totalPower(s, R), s.matchResult], [5000, null], 'inactive creditor at target and at Base');
    const t = fresh(), r = t.participants[R];
    claim(t, 5, P); r.shares.Fire = 5; r.crystals = 4924;
    move(t, 5);
    assert(executeTerritoryCommand(t, P, { kind: 'improve', spaceId: 5, target: 2 }, cards).ok, 'reprice Fire while Player acts');
    equal([totalPower(t, R), t.matchResult], [5004, null], 'inactive portfolio exceeds target');
    r.position = 23;
    t.movement = { participant: R, path: [0], index: 0 };
    stepMovement(t);
    equal([r.position, t.matchResult], [0, null], 'even a scripted inactive Base crossing cannot win');
  });
  check('A Rival Base win cancels unused movement and the optional landing action', () => {
    const h = harness(cards, () => .99);
    h.s.participants[R].position = 23; h.s.participants[R].crystals = GOAL;
    claim(h.s, 5, P); // A normal six-step route would land here and owe a toll.
    h.drain();
    equal([h.s.lastRoll.value, h.s.participants[R].position, h.s.movement, h.s.lastLanding, h.s.tollObligation,
      h.s.matchResult.winner, h.s.activeParticipant], [6, 0, null, null, null, R, null], 'stop at Base even for automatic Rival');
  });
  check('Round limit uses settled values after liquidation and normal End cleanup', () => {
    const s = fresh(); s.round = LAST;
    claim(s, 1, P); s.participants[P].crystals = 0;
    s.participants[R].crystals = 0; s.participants[R].shares.Fire = 20;
    move(s); assert(endTurn(s, P).ok && !s.matchResult && s.round === LAST, 'first turn of final round does not end match');
    move(s);
    assert(payLandingToll(s, R, s.lastLanding).blocked && !endTurn(s, R).ok && !s.matchResult, 'mandatory debt blocks close');
    assert(liquidateShares(s, R, previewDebtShareSale(s, R, 'Fire', 2)).ok, 'settle with real share sale');
    s.participants[P].statuses = [makeMovementStatus('sprint', 'card_384', P, R, LAST - 2, PHASES.END)];
    assert(endTurn(s, R).ok, 'finish second turn');
    equal([s.matchResult.winner, s.matchResult.reason, s.matchResult.finalRound, s.round, (s.participants[P].statuses[0] ?? null)],
      [R, 'round-limit', LAST, LAST, null], 'no round 101; End expiry runs first');
    equal([s.matchResult.participants[P].totalPower, s.matchResult.participants[R].totalPower, s.matchResult.participants[R].wallet],
      [120, 280, 10], 'both settled powers below goal; shares decide winner');
  });
  check('Equal settled Total Power at the cap produces a draw', () => {
    const s = fresh(); s.round = LAST;
    s.participants[R].shares.Fire = 1; s.participants[R].crystals -= 15;
    move(s); endTurn(s, P); move(s); endTurn(s, R);
    equal([s.matchResult.winner, s.matchResult.reason, s.matchResult.participants[R].totalPower], [null, 'round-limit', 200], 'exact equality across different portfolios');
  });
  check('Concession pauses Rival, cancel changes nothing, and confirmation records one human loss', () => {
    const h = harness(cards, () => .99);
    const snapshot = JSON.stringify(h.s), token = h.game.requestConcession();
    assert(token && !h.game.requestConcession(), 'one confirmation at a time');
    h.drain();
    equal(JSON.stringify(h.s), snapshot, 'timer did not advance while waiting');
    assert(h.game.cancelConcession(token) && !h.game.confirmConcession(token), 'canceled token cannot commit');
    equal(JSON.stringify(h.s), snapshot, 'cancel does not change state');
    const next = h.game.requestConcession();
    assert(h.game.confirmConcession(next) && !h.game.confirmConcession(next), 'confirm once');
    h.drain();
    equal([h.s.matchResult.winner, h.s.matchResult.reason, h.s.lastRoll], [R, 'concession', null], 'Rival wins without any delayed roll');
    const live = harness(cards, () => .99);
    const cancel = live.game.requestConcession(); live.drain();
    assert(live.game.cancelConcession(cancel), 'resume another live session'); live.drain();
    equal([live.s.activeParticipant, live.s.participants[R].position, live.s.matchResult], [P, 6, null], 'canceled concession restores deferred Rival work');
  });
  check('Stale actions and callbacks cannot play after result commitment', () => {
    const h = harness(cards);
    h.s.participants[P].crystals = GOAL; h.s.participants[P].position = 23;
    assert(h.game.passSpell() && h.game.roll(), 'queue movement');
    const stale = h.queue[0]; h.drain(); const snapshot = JSON.stringify(h.s);
    stale(); h.game.inspect(0); processArrival(h.s, P, 6); chooseTurnOrder(h.s);
    h.game.whenResumed(() => { throw new Error('presentation must not continue'); });
    assert(!h.game.roll() && !h.game.end() && !h.game.passSpell() && !h.game.requestConcession() && !concedeMatch(h.s).ok &&
      !stepMovement(h.s).ok && !commitRoll(h.s, R).ok && !executeTerritoryCommand(h.s, P, { kind: 'improve', spaceId: 1, target: 2 }, cards).ok,
      'rules and session reject obsolete actions');
    equal(JSON.stringify(h.s), snapshot, 'the result and settled match remain unchanged');
  });
  check('Both initiative orders end only after the second turn in round 100', () => {
    for (const first of [P, R]) {
      const s = fresh(first), second = s.turnOrder[1]; s.round = LAST - 1;
      s.participants[second].crystals = 205;
      for (const actor of [first, second, first, second]) {
        equal(s.activeParticipant, actor, `turn order with ${first} first`);
        assert(!s.matchResult, 'no early ending');
        move(s); assert(endTurn(s, actor).ok, 'complete turn');
      }
      equal([s.matchResult.winner, s.round, s.log.filter(e => e.kind === 'turn' && e.round === LAST).length], [second, LAST, 2], 'second player finished round 100');
      assert(!s.log.some(e => e.round > LAST), 'no round 101 effects');
    }
  });
  check('Restart after a result creates a fresh match and invalidates old tokens and work', () => {
    const h = harness(cards, () => .99), before = h.s;
    const token = h.game.requestConcession(); h.game.confirmConcession(token);
    const old = h.queue.shift(); h.game.start(); old();
    assert(h.s !== before && h.s.matchId !== before.matchId && !h.s.matchResult && !h.s.lastRoll && !h.game.confirmConcession(token), 'clean match with new ID');
    equal([h.s.round, before.matchResult.reason, h.queue.length], [1, 'concession', 1], 'only new Rival callback remains');
  });
  check('A qualified Base win in round 100 includes dividends and healing', () => {
    const s = fresh(), p = s.participants[P]; s.round = LAST;
    claim(s, 1, P, 'card_161', 10);
    Object.assign(p, { position: 23, crystals: 4520, checkpoints: { A: true, B: true } }); p.shares.Fire = 10;
    move(s, 3);
    equal([s.matchResult.reason, s.matchResult.winner, s.matchResult.finalRound, s.matchResult.participants[P].totalPower,
      p.crystals, s.territories[1].creature.health], ['base-victory', P, LAST, 5005, 4755, 20], '220 ordinary lap plus 15 dividend before immediate win');
  });
  check('An explicit zero-step resolution at Base can win; no new zero die face', () => {
    const s = fresh(); s.participants[P].crystals = GOAL;
    passSpell(s, P);
    s.movement = { participant: P, path: [], index: 0 };
    assert(stepMovement(s).matchResult?.winner === P && !stepMovement(s).ok, 'consume the explicit resolution once');
  });
  check('Round-100 combat bankruptcy settles before final comparison', () => {
    const s = fresh(R); s.round = LAST;
    move(s); endTurn(s, R);
    claim(s, 3, R); s.participants[P].crystals = 35;
    const invader = copy('card_94'); s.participants[P].hand.push(invader);
    move(s, 3);
    assert(commitInvasion(s, P, s.lastLanding, invader.instanceId, cards).ok, 'start last combat');
    assert(commitEquipment(s, P, s.equipmentDecision, null, cards).ok, 'invader passes');
    const equipped = commitEquipment(s, R, s.equipmentDecision, null, cards);
    const settled = completeInvasion(s, equipped.encounter);
    assert(settled.bankruptcy && s.battleHistory.length === 1 && !s.matchResult && !endTurn(s, P).ok, 'recover but preserve combat acknowledgment');
    assert(acknowledgeCombat(s, s.combatResult), 'close settled fight');
    equal([s.matchResult.reason, s.matchResult.finalRound, s.matchResult.winner, s.matchResult.participants[P].wallet],
      ['round-limit', LAST, R, 200], 'bankruptcy is recovery; the round cap decides');
  });
  check('Result renderer distinguishes victory, defeat and draw', () => {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="match-result-title"></h2><p id="match-result-reason"></p><table><tbody></tbody></table>';
    const s = fresh(); concedeMatch(s);
    for (const [winner, reason, title, detail] of [[P, 'base-victory', 'Victory', 'Player reached Base with at least 5,000 Total Power.'],
      [R, 'base-victory', 'Defeat', 'Rival reached Base with at least 5,000 Total Power.'],
      [R, 'concession', 'Defeat', 'Player conceded the match.'], [null, 'round-limit', 'Draw', 'Both sides finished the round limit with equal Total Power.']]) {
      renderMatchResult(dialog, { ...s.matchResult, winner, reason });
      const rewardDetail = reason === 'concession' ? ' Rewards require normal match completion.' : '';
      equal([dialog.querySelector('h2').textContent, dialog.querySelector('p').textContent, dialog.querySelectorAll('tbody tr').length],
        [title, `${detail} Final round: 1.${rewardDetail}`, 6], 'result label and complete breakdown');
    }
  });
  check('Play and rematch each deal two complete fixed decks and one first-turn draw', () => {
    let live, flips = 0, shuffles = 0;
    const ids = { player: 'starter_fire_earth', rival: 'rival_fixed' };
    const game = createSession({ cardsById: cards, decksById, render: state => { live = state; },
      rng: () => flips++ ? .5 : .49, shuffleRng: () => (shuffles++ % 17) / 17, schedule: () => {} });
    const counts = copies => Object.fromEntries([...new Set(copies.map(c => c.cardId))].sort()
      .map(id => [id, copies.filter(c => c.cardId === id).length]));
    const oldIds = new Set();
    for (const first of [P, R]) {
      game.start();
      equal([live.activeParticipant, live.round, live.log.filter(e => e.kind === 'draw').length], [first, 1, 1], 'one flip and one opening turn draw');
      equal([Object.keys(live.territories).length, live.matchResult, live.tollObligation, live.equipmentDecision, live.combatResult,
        live.exchangeVisit, live.pendingDiscard, live.battleHistory.length, live.creatureDeaths.length], [20, null, null, null, null, null, null, 0, 0], 'clean board and no pending decisions');
      assert(Object.values(live.territories).every(t => t.level === 1 && !t.owner && !t.creature), 'all territories are vacant level 1');
      for (const actor of [P, R]) {
        const p = live.participants[actor];
        equal([p.position, p.crystals, p.lapsCompleted, p.checkpoints, (p.statuses[0] ?? null), p.hand.length, p.drawPile.length, p.spent.length],
          [0, 200, 0, { A: false, B: false }, null, actor === first ? 5 : 4, actor === first ? 45 : 46, 0], 'clean participant and exact draw');
        assert(Object.values(p.shares).every(n => n === 0), 'zero shares');
        const copies = [...p.hand, ...p.drawPile];
        const recipe = decksById[ids[actor]].recipe;
        equal(counts(copies), Object.fromEntries(Object.entries(recipe).sort(([a], [b]) => a.localeCompare(b))), 'exact fixed recipe');
        assert(copies.every(c => !oldIds.has(c.instanceId)), 'no old card copies');
        for (const c of copies) oldIds.add(c.instanceId);
      }
      if (first === P) {
        const p = live.participants[P];
        claim(live, 1, P, 'card_161', 10);
        Object.assign(p, { position: 23, crystals: 600, lapsCompleted: 3, checkpoints: { A: true, B: true },
          statuses: [makeMovementStatus('sprint', 'card_384', P, R, 1, PHASES.END)] });
        p.shares.Fire = 10;
        assert(game.confirmConcession(game.requestConcession()), 'preserve settled stats before rematch');
        equal([live.matchResult.participants[P].territoryCount, live.matchResult.participants[P].lapsCompleted], [1, 3], 'result captures territory and lap counts');
      }
    }
    equal([flips, shuffles, oldIds.size], [2, 4 * 49, 200], 'two initiative samples and four independent 50-copy shuffles, no extra copies');
  });
  check('Leaving for title discards paused and queued work even after a new Play Match', () => {
    const h = harness(cards, () => .99);
    const old = h.s;
    const staleRival = h.queue.shift();
    const token = h.game.requestConcession();
    const stalePresentation = h.game.guardWork(() => { throw new Error('old presentation ran'); });
    h.game.guardWork(() => { throw new Error('old deferred work ran'); })();
    h.game.stop();
    const snapshot = JSON.stringify(old);
    staleRival();
    assert(!h.game.roll() && !h.game.confirmConcession(token), 'no playable session at title');
    equal(JSON.stringify(old), snapshot, 'old match did not advance');
    h.game.start();
    const freshSnapshot = JSON.stringify(h.s);
    staleRival(); stalePresentation();
    assert(!h.game.cancelConcession(token), 'old token cannot resume the new match');
    equal([JSON.stringify(h.s), h.queue.length], [freshSnapshot, 1], 'only the new Rival callback remains');
  });
  check('Match menu pauses queued Rival work and presentation until explicitly resumed', () => {
    const h = harness(cards, () => .99);
    const before = JSON.stringify(h.s);
    let presentations = 0;
    const playback = h.game.guardWork(() => presentations++);
    assert(h.game.pauseForMenu() && !h.game.pauseForMenu(), 'only one menu pause');
    const think = h.queue.shift();
    think(); think(); playback(); playback();
    const token = h.game.requestConcession();
    assert(token && h.game.cancelConcession(token), 'cancel nested concession');
    equal([JSON.stringify(h.s), presentations, h.queue.length], [before, 0, 0], 'menu keeps state and queued effects suspended');
    assert(h.game.resumeFromMenu() && !h.game.resumeFromMenu(), 'resume only once');
    equal(h.queue.length, 2, 'one resumed callback per pending job');
    h.drain();
    equal([h.s.activeParticipant, h.s.lastRoll.value, presentations], [P, 6, 1], 'Rival completes one turn and presentation resumes once');
  });
  check('Confirming concession from the menu invalidates suspended work', () => {
    const h = harness(cards, () => .99);
    assert(h.game.pauseForMenu(), 'open during queued Rival turn');
    h.queue.shift()();
    const playback = h.game.guardWork(() => { throw new Error('abandoned playback ran'); });
    playback();
    const token = h.game.requestConcession();
    assert(token && h.game.confirmConcession(token), 'confirm from nested dialog');
    assert(!h.game.confirmConcession(token) && !h.game.resumeFromMenu(), 'match ended once and menu pause is invalidated');
    equal([h.queue.length, h.s.lastRoll, h.s.matchResult.reason, h.s.matchResult.winner], [0, null, 'concession', R], 'no suspended roll or presentation survives');
  });
  check('Shared hand shows faces, switches owners, and exposes a selectable seventh slot', () => {
    const hand = document.createElement('section');
    hand.innerHTML = '<h3 id="hands-title"></h3><span class="hand-count"></span>';
    const inspector = document.createElement('div');
    const view = createHandsView(hand, inspector);
    const player = { id: P, name: 'Player', remaining: 30,
      hand: ['card_16', 'card_18', 'card_19', 'card_288', 'card_349', 'card_384', 'card_347'].map(copy) };
    const rival = { id: R, name: 'Rival', remaining: 25, hand: [copy('card_96')] };
    const hands = [player, rival];
    let selected = null;
    const inspect = id => { selected = id; view.inspect(hands, cards, id); };
    const show = side => view.show(side, cards, selected, inspect, new Set());
    show(player);
    const cardsShown = hand.querySelectorAll('.hand-card');
    equal(cardsShown.length, 7, 'all overflow cards appear');
    cardsShown[6].click();
    equal(selected, player.hand[6].instanceId, 'seventh exact instance is selectable');
    assert(inspector.textContent.includes(cards.card_347.printedText), 'full printed Shatter text available');
    player.hand.pop();
    show(player);
    assert(!hand.querySelector('.overflow-hand') && hand.querySelectorAll('.hand-card').length === 6, 'normal card row restored');
    show(rival);
    equal([hand.querySelector('h3').textContent, hand.querySelectorAll('.hand-card').length, hand.querySelectorAll('.hand-empty').length], ['Rival Hand', 1, 5], 'only Rival faces and placeholders');
    hand.querySelector('.hand-card').click();
    assert(inspector.textContent.includes('Fire Ogre') && inspector.textContent.includes('Rival'), 'Rival ownership and card details visible');
  });
  check('Menu status reads committed turn information and the existing profile constants', () => {
    const fields = document.createElement('div');
    const s = fresh();
    renderStaticStatus(fields);
    equal([...fields.querySelectorAll('.row b')].map(el => el.textContent),
      [String(LAST), `${PHASE_40_VICTORY_TARGET.toLocaleString('en-US')} C`, 'foundation_v0_1'], 'configuration values');
    s.participants[P].statuses = [makeMovementStatus('roll-six', 'card_392', P, P, s.round, PHASES.SPELL)];
    renderMenuTurn(fields, s);
    assert(fields.textContent.includes('Active statuses1') && fields.textContent.includes('Last committed die—'), 'active modifier without a fabricated roll');
    roll(s);
    renderMenuTurn(fields, s);
    assert(fields.textContent.includes('Last committed die6 · Player') && fields.textContent.includes('Die sourceRoll 6') &&
      fields.textContent.includes('Turn orderPlayer → Rival'), 'committed roll and established order');
  });
  finish('Manual Play and full-match checks are separate.');
}

loadFixedDecks().then(run).catch(fail);
