import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, createWriteStream, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createGunzip, createGzip } from 'node:zlib';
import { createObligationAudit, obligationRecipes } from './simulation-obligations.mjs';

function normalizedTerminalState(state) {
  const terminal = { ...state };
  if (state.legacySingleSpellPhase) {
    assert.equal(terminal.spellLanding, null, 'Legacy replays must never settle a late spell landing.');
    assert(!terminal.boardActionsFinished, 'Legacy replays must never enter a second spell phase.');
    // Phase 36 had no mode switch, late-turn continuation fields, or upgrade journal.
    delete terminal.legacySingleSpellPhase;
    delete terminal.spellLanding;
    delete terminal.boardActionsFinished;
    delete terminal.territoryUpgrades;
  }
  const serialized = JSON.stringify(terminal).replaceAll(state.matchId, 'match-identity');
  const namespace = /\b([a-f0-9]{32})-\d+\b/.exec(serialized)?.[1];
  if (!namespace) return JSON.parse(serialized);
  const instances = new RegExp(`\\b${namespace}-(\\d+)\\b`, 'g');
  let first = Infinity;
  for (const match of serialized.matchAll(instances)) first = Math.min(first, Number(match[1]));
  return JSON.parse(serialized.replace(instances, (_, copy) => `copy-${Number(copy) - first + 1}`));
}

function removeAdditivePlayback(terminal) {
  for (const battle of terminal.battleHistory) {
    const reveal = battle.events.find(event => event.type === 'equipment_reveal');
    const prepare = battle.events.find(event => event.type === 'prepare');
    // B3 revealed the prepared Health pools. B4's animation starts from the pre-growth frame.
    // The actual prepared pools, fighter snapshots and growth in permanent stats still compare.
    const growth = battle.events.some(event => event.type === 'before_combat_growth');
    const conflict = battle.events.some(event => event.type === 'equipment_conflict');
    if (growth && !conflict) {
      reveal.health = prepare.health;
      reveal.fighters = prepare.fighters;
      battle.events = battle.events.filter(event => event.type !== 'before_combat_growth');
    }
    delete reveal.equipmentCommitments;
    delete battle.events.find(event => event.type === 'settlement').equipmentConsumptions;
  }
  return terminal;
}

function removeParticipantStatusPresentation(match) {
  delete match.result.participantStatuses;
  const { terminal } = match;
  if (terminal.lastRoll) {
    delete terminal.lastRoll.dieSource;
    delete terminal.lastRoll.directionStatusId;
  }
  for (const participant of Object.values(terminal.participants)) {
    if (!Object.hasOwn(participant, 'statuses')) continue;
    const latest = participant.statuses.at(-1);
    if (latest) {
      const { identity, ...legacy } = latest;
      participant.status = legacy;
    } else participant.status = null;
    delete participant.statuses;
  }

  function normalizeFighters(node) {
    if (!node || typeof node !== 'object') return;
    if (node.playerStatuses) {
      const latest = node.playerStatuses.at(-1);
      if (latest) node.playerStatusId = latest.id;
      delete node.playerStatuses;
    }
    for (const value of Object.values(node)) normalizeFighters(value);
  }
  normalizeFighters(terminal.battleHistory);

  if (terminal.lastLanding) {
    // Landing numbers advance across matches in a capture. Compare this match's numbering even when a prior match diverged.
    const landingCount = terminal.log.filter(entry => entry.kind === 'land').length;
    const offset = terminal.lastLanding.id - landingCount;
    terminal.lastLanding.id = landingCount;
    function rebaseLandings(node) {
      if (!node || typeof node !== 'object') return;
      for (const [key, value] of Object.entries(node)) {
        if (key === 'landingId' && Number.isInteger(value)) node[key] = value - offset;
        else if (typeof value === 'string' && /^toll-\d+$/.test(value)) node[key] = `toll-${Number(value.slice(5)) - offset}`;
        else rebaseLandings(value);
      }
    }
    rebaseLandings(terminal);
  }

  const movement = new Set(['sprint', 'drag', 'roll-zero', 'roll-one', 'roll-two', 'roll-three', 'roll-five',
    'roll-six', 'roll-eight', 'reverse-step', 'direction-choice']);
  const active = { player: new Set(), rival: new Set() };
  let firstOverlap;
  terminal.log = terminal.log.flatMap(entry => {
    const { statusEvent, movementModifiers, ...legacy } = entry;
    if (movementModifiers?.direction.length && !movementModifiers.die.length) {
      legacy.text = legacy.text.replace(/ · [^)]+\)\.$/, ').');
    }
    if (statusEvent?.scope !== 'player') return [legacy];
    const { action, target, statusIds, sourceCardIds } = statusEvent;
    const statuses = active[target];
    for (const id of statusIds) {
      if (action === 'apply' || action === 'replace') statuses.add(id);
      else statuses.delete(id);
    }
    if (!firstOverlap && statuses.size > 1) firstOverlap = { round: entry.round, target, statusIds: [...statuses] };
    // The old roller logged movement separately and omitted these lifecycle messages.
    if ((action === 'apply' || action === 'consume') && statusIds.every(id => movement.has(id)) &&
        !sourceCardIds?.includes('card_382')) return [];
    if (action === 'replace') legacy.text = legacy.text.replace(/'s (.+) was replaced\.$/, "'s $1 was replaced by $1.");
    return [legacy];
  });
  return firstOverlap;
}

async function capture(checkout, profile, seed, count, output, initialization = 'legacy', { twoSpellPhases, postMovementActions }) {
  assert(['fixed', 'obligations'].includes(profile), 'Choose fixed or obligations.');
  assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected a 32-bit unsigned starting seed.');
  assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive match count.');
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
  const workingTree = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: checkout, encoding: 'utf8' }).trim());
  const importCheckout = name => import(pathToFileURL(resolve(checkout, name)));
  const readJson = name => JSON.parse(readFileSync(resolve(checkout, name), 'utf8'));
  const [{ simulateMatch }, { validateFixedDecks }, { createPlayableCatalog, validateExpansionCards, validateRivalOnlyCards, validateGeneratedCards }] =
    await Promise.all(['match-simulation.js', 'fixed-decks.js', 'playable-catalog.js'].map(importCheckout));
  const fixed = validateFixedDecks(readJson('Power_Crystals_Fixed_Decks.json'));
  const assets = readdirSync(resolve(checkout, 'assets')).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name)).sort();
  const ordinary = assets.filter(name => profile === 'fixed' || /-[a-g]\.json$/.test(name))
    .flatMap(name => validateExpansionCards(readJson(`assets/${name}`)));
  const rivalOnly = profile === 'fixed' ? validateRivalOnlyCards(readJson('assets/power-crystals-rival-only.json')) : [];
  const generated = profile === 'fixed' && validateGeneratedCards ?
    validateGeneratedCards(readJson('assets/power-crystals-generated.json')) : [];
  const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
  const reference = profile === 'fixed' ? catalog : { ...catalog, decksById: obligationRecipes(catalog) };
  const gzip = createGzip();
  const file = createWriteStream(output);
  gzip.pipe(file);
  async function write(row) {
    if (!gzip.write(JSON.stringify(row) + '\n')) await once(gzip, 'drain');
  }
  const metadata = { revision, workingTree, profile, seed, count, ...(initialization === 'randomized' && { initialization }),
    ...(twoSpellPhases && { twoSpellPhases }), ...(postMovementActions && { postMovementActions }) };
  await write(metadata);
  const winners = { player: 0, rival: 0, draw: 0 };
  const reasons = {};
  const obligationTotals = { queuedObligations: 0, counts: { player: {}, rival: {} } };
  for (let i = 0; i < count; i++) {
    const matchSeed = (seed + i) >>> 0;
    const audit = profile === 'obligations' ? createObligationAudit() : null;
    let terminal;
    const runner = simulateMatch(matchSeed, reference, state => {
      audit?.observe(state);
      if (state.matchResult) terminal = state;
    }, { initialization, legacySingleSpellPhase: !twoSpellPhases, postMovementActions });
    let step = runner.next();
    while (!step.done) step = runner.next();
    const result = step.value;
    assert(!result.failure, `Seed ${matchSeed}: ${result.failure}\n${result.trace?.join('\n') ?? ''}`);
    assert(terminal, `Seed ${matchSeed}: no terminal state was rendered.`);
    winners[result.winner ?? 'draw']++;
    reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
    const obligations = audit?.result(result);
    if (obligations) {
      obligationTotals.queuedObligations += obligations.queuedObligations;
      for (const [side, metrics] of Object.entries(obligations.counts)) {
        for (const [key, value] of Object.entries(metrics)) {
          const totals = obligationTotals.counts[side];
          totals[key] = (totals[key] ?? 0) + value;
        }
      }
    }
    await write({ result, obligations, terminal: normalizedTerminalState(terminal) });
  }
  gzip.end();
  await once(file, 'finish');
  console.log(JSON.stringify({ ...metadata, winners, reasons,
    ...(profile === 'obligations' && { obligationTotals }) }));
}

function difference(before, after, path = '') {
  if (isDeepStrictEqual(before, after)) return null;
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') return { path, before, after };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const changed = difference(before[key], after[key], `${path}/${key}`);
    if (changed) return changed;
  }
  return { path, before, after };
}

function readCapture(path) {
  return createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity })[Symbol.asyncIterator]();
}

async function compare(baselinePath, candidatePath, { exact = false, phase37b = false } = {}) {
  const baseline = readCapture(baselinePath);
  const candidate = readCapture(candidatePath);
  const { revision: baselineRevision, workingTree: baselineWorkingTree, ...expected } = JSON.parse((await baseline.next()).value);
  const { revision: candidateRevision, workingTree: candidateWorkingTree, ...actual } = JSON.parse((await candidate.next()).value);
  assert.deepEqual(actual, expected, 'Replay profile, seeds and batch sizes must match.');
  const mismatches = [];
  for (let i = 0; i < expected.count; i++) {
    const [before, after] = await Promise.all([baseline.next(), candidate.next()]);
    assert(!before.done && !after.done, `Missing replay at index ${i}.`);
    const expectedMatch = JSON.parse(before.value);
    const actualMatch = JSON.parse(after.value);
    if (!exact) {
      removeAdditivePlayback(expectedMatch.terminal);
      removeAdditivePlayback(actualMatch.terminal);
    }
    const firstOverlap = phase37b ? removeParticipantStatusPresentation(actualMatch) : undefined;
    if (phase37b) removeParticipantStatusPresentation(expectedMatch);
    const changed = difference(expectedMatch, actualMatch);
    if (changed) {
      const firstLogChange = phase37b ? difference(expectedMatch.terminal.log, actualMatch.terminal.log) : undefined;
      if (firstLogChange) {
        const index = Number(firstLogChange.path.split('/')[1]);
        firstLogChange.round = actualMatch.terminal.log[index]?.round ?? expectedMatch.terminal.log[index]?.round;
      }
      mismatches.push({ seed: (expected.seed + i) >>> 0, ...changed,
        ...(phase37b && { firstOverlap, firstLogChange }) });
    }
  }
  assert((await baseline.next()).done && (await candidate.next()).done, 'Unexpected extra replays.');
  console.log(JSON.stringify({ baselineRevision, baselineWorkingTree, candidateRevision, candidateWorkingTree, ...expected,
    matched: expected.count - mismatches.length,
    mismatched: mismatches.length, firstDifferences: mismatches.slice(0, 12) }, null, 2));
  if (mismatches.length) process.exitCode = 1;
}

const [command, ...args] = process.argv.slice(2);
const postMovementActions = command === 'capture' && args.at(-1) === '--flexible-post-movement';
const twoSpellPhases = postMovementActions || (command === 'capture' && args.at(-1) === '--two-spell-phases');
if (twoSpellPhases) args.pop();
if (command === 'capture' && (args.length === 5 || (args.length === 6 && args[5] === 'randomized')))
  await capture(args[0], args[1], Number(args[2]), Number(args[3]), args[4], args[5], { twoSpellPhases, postMovementActions });
else if (command === 'compare' && args.length === 2) await compare(...args);
else if (command === 'compare-exact' && args.length === 2) await compare(...args, { exact: true });
else if (command === 'compare-phase-37b' && args.length === 2) await compare(...args, { exact: true, phase37b: true });
else throw new Error('Usage: capture <checkout> <fixed|obligations> <seed> <count> <output.gz> [randomized] [--two-spell-phases|--flexible-post-movement] | compare|compare-exact|compare-phase-37b <baseline.gz> <candidate.gz>');
