import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CONFIG, PLAYTEST_RULES_VERSION } from '../config.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { canPassPostMovement, commitExchange, commitRoll, discardCard, endTurn, passPostMovement, passSpell, stepMovement } from '../rules.js';
import { createSession } from '../session.js';
import { createMatchAudit } from '../simulation-audit.js';
import { applyStatus, makeStatus } from '../shared-status.js';

export function createRandomizedSummary() {
  const summary = { completed: 0, failures: [], winners: { player: 0, rival: 0, draw: 0 }, endings: {},
    first: { player: 0, rival: 0 }, tokens: { player: {}, rival: {} }, placements: { first: {}, second: {} },
    doubleSkips: 0, coverage: {}, spells: {}, uniqueInitialLayouts: 0, uniqueFinalLayouts: 0 };
  const initial = new Set(), final = new Set();
  const pacingBySeed = [];
  const digest = createHash('sha256');
  const add = (totals, label, amount = 1) => { totals[label] = (totals[label] ?? 0) + amount; };
  return { summary, pacingBySeed, record(match) {
    if (match.failure) {
      const { seed, failure, trace } = match;
      summary.failures.push({ seed, failure, trace });
      return;
    }
    const { pacing, ...digestMatch } = match;
    digest.update(`${JSON.stringify(digestMatch)}\n`);
    summary.matchDigest = digest.copy().digest('hex');
    const { setup, winner, reason, stats } = match;
    if (pacing) {
      const { seed, finalRound, completedRounds } = match;
      const sum = key => Object.values(stats).reduce((total, side) => total + side[key], 0);
      pacingBySeed.push({ seed, finalRound, completedRounds, reason, winner, ...pacing,
        improvements: sum('improvements'), liquidations: sum('liquidations'), bankruptcies: sum('bankruptcies') });
    }
    summary.completed++;
    add(summary.winners, winner ?? 'draw');
    add(summary.endings, reason);
    add(summary.first, setup.first);
    for (const [index, { actor, tokenId }] of setup.choices.entries()) {
      add(summary.tokens[actor], tokenId);
      add(summary.placements[index === 0 ? 'first' : 'second'], tokenId);
    }
    if (setup.choices.every(({ tokenId }) => tokenId === 'skip')) summary.doubleSkips++;
    for (const [key, value] of Object.entries(setup.coverage)) add(summary.coverage, key, value);
    for (const { liquidations, bankruptcies, trades } of Object.values(stats)) {
      add(summary.coverage, 'liquidations', liquidations);
      add(summary.coverage, 'bankruptcies', bankruptcies);
      add(summary.coverage, 'shareTrades', trades);
    }
    for (const [actor, spell] of Object.entries(match.spells ?? {})) {
      const totals = summary.spells[actor] ??= { first: {}, second: {} };
      for (const phase of ['first', 'second']) for (const [key, value] of Object.entries(spell[phase])) {
        add(totals[phase], key, value);
      }
      add(totals, 'bankruptcyShortenedTurns', spell.bankruptcyShortenedTurns);
    }
    if (match.postMovement) {
      summary.postMovement ??= { player: {}, rival: {} };
      for (const [actor, metrics] of Object.entries(match.postMovement)) {
        for (const [key, value] of Object.entries(metrics)) add(summary.postMovement[actor], key, value);
      }
    }
    if (match.participantStatuses) {
      const { maxConcurrent, ...events } = match.participantStatuses;
      const totals = summary.participantStatuses ??= { maxConcurrent: 0 };
      totals.maxConcurrent = Math.max(totals.maxConcurrent, maxConcurrent);
      for (const [key, value] of Object.entries(events)) add(totals, key, value);
    }
    initial.add(JSON.stringify(setup.initialLayout));
    final.add(JSON.stringify(setup.finalLayout));
    summary.uniqueInitialLayouts = initial.size;
    summary.uniqueFinalLayouts = final.size;
  } };
}

function summarizePacing(matches) {
  if (!matches.length) return {};
  const keys = Object.keys(matches[0]).filter(key => key !== 'seed' && Number.isFinite(matches[0][key]));
  const median = values => (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
  return Object.fromEntries(keys.map(key => {
    const sorted = matches.map(match => match[key]).sort((left, right) => left - right);
    const lowerHalf = sorted.length === 1 ? sorted : sorted.slice(0, Math.floor(sorted.length / 2));
    const upperHalf = sorted.length === 1 ? sorted : sorted.slice(Math.ceil(sorted.length / 2));
    return [key, { minimum: sorted[0], p25: median(lowerHalf), median: median(sorted),
      p75: median(upperHalf), maximum: sorted.at(-1),
      total: sorted.reduce((sum, value) => sum + value, 0) }];
  }));
}

export function loadSimulationCatalog() {
  const assets = new URL('../assets/', import.meta.url);
  const read = path => JSON.parse(readFileSync(new URL(path, assets), 'utf8'));
  const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
  const ordinary = readdirSync(assets).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name)).sort()
    .flatMap(name => validateExpansionCards(read(name)));
  return createPlayableCatalog(fixed, { ordinary, generated: validateGeneratedCards(read('power-crystals-generated.json')),
    rivalOnly: validateRivalOnlyCards(read('power-crystals-rival-only.json')) });
}

function auditRoundLimit({ cardsById, decksById }, rulesVersion) {
  let state;
  // This focused scenario controls both participants using normal pass and one-space movement rules.
  const shuffleRng = () => 0.25;
  const rng = () => 0;
  const game = createSession({ cardsById, decksById, shuffleRng, rng, setupRng: () => 0.25, rulesVersion,
    schedule() {}, observeAuthority(current) { state = current; }, render(current) { if (!rulesVersion) state = current; } });
  const { setup: initial } = game.startSetup({ postMovementActions: true, rulesVersion });
  let { setup } = game.flipSetupCoin(initial.id);
  for (const side of setup.placementOrder) ({ setup } = game.commitSetupToken(setup.id, side, 'skip'));
  assert(game.finalizeSetup(setup.id).ok);
  assert.deepEqual(Object.values(state.participants).map(({ crystals }) => crystals), [250, 250]);
  const audit = createMatchAudit(cardsById, { twoSpellPhases: true, postMovementActions: true });
  audit.observe(state);
  for (let turn = 0; turn < CONFIG.roundLimit * 2; turn++) {
    assert.equal(state.matchResult, null);
    const actor = state.activeParticipant;
    const drawId = state.pendingDiscard?.drawId;
    if (drawId) assert(discardCard(state, actor, drawId, drawId).ok);
    if (rulesVersion) assert(applyStatus(state, makeStatus('roll-one', 'card_389', actor, actor, state)));
    assert(passSpell(state, actor, { rng }).ok);
    const dieIds = rulesVersion ? [state.participants[actor].diceBag.dice[0].id] : undefined;
    assert.equal(commitRoll(state, actor, rng, dieIds).value, 1);
    while (state.movement) {
      if (state.exchangeVisit) assert(commitExchange(state, actor, state.exchangeVisit, null).ok);
      else assert(stepMovement(state).ok);
    }
    if (canPassPostMovement(state, actor, cardsById)) assert(passPostMovement(state, actor, cardsById).ok);
    assert(endTurn(state, actor, { cardsById, decksById, shuffleRng }).ok);
    audit.observe(state);
  }
  const { reason, winner, finalRound } = state.matchResult;
  assert.deepEqual([reason, winner, finalRound, audit.completedRounds], ['round-limit', null, CONFIG.roundLimit, CONFIG.roundLimit]);
  game.stop();
  return { reason, winner, finalRound, completedRounds: audit.completedRounds, doubleSkip: true, spells: audit.spells,
    postMovement: audit.postMovement };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
  const matches = Number(process.argv[3] ?? 100);
  assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
  assert(Number.isSafeInteger(matches) && matches > 0);
  const options = process.argv.slice(4);
  const rulesVersion = options.includes('--legacy') ? undefined : PLAYTEST_RULES_VERSION;
  const pacingFile = options.find(option => option.startsWith('--pacing-out='))?.slice('--pacing-out='.length);
  const catalog = loadSimulationCatalog();
  const { record, summary, pacingBySeed } = createRandomizedSummary();
  for (let offset = 0; offset < matches; offset++) {
    const run = simulateMatch((seed + offset) >>> 0, catalog, undefined,
      { initialization: 'randomized', rulesVersion, includeDiceSetupToken: false });
    let step = run.next();
    while (!step.done) step = run.next();
    record(step.value);
  }
  if (pacingFile) writeFileSync(pacingFile, JSON.stringify(pacingBySeed, null, 2) + '\n');
  console.log(JSON.stringify({ seed, matches, rulesVersion: rulesVersion ?? 'legacy', ...summary,
    pacing: summarizePacing(pacingBySeed), roundLimitCheck: auditRoundLimit(catalog, rulesVersion) }, null, 2));
  if (summary.failures.length) process.exitCode = 1;
}
