import { loadPlayableCatalog } from './playable-catalog.js';
import { simulateMatch, POLICY_LABEL, FIRST_SIMULATION_SEED } from './match-simulation.js';
import { PHASE_40_RULES_VERSION } from './config.js';

const form = document.querySelector('#simulation-form');
const seedField = document.querySelector('#simulation-seed');
const countField = document.querySelector('#simulation-count');
const start = form.querySelector('button');
const status = document.querySelector('#simulation-status');
const summary = document.querySelector('#simulation-summary');
const list = document.querySelector('#simulation-results');
seedField.value = String(FIRST_SIMULATION_SEED);
start.disabled = false;
const pause = () => new Promise(resolve => setTimeout(resolve, 0));
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const names = { player: 'Player', rival: 'Rival' };
const metricNames = { summons: 'summons', improvements: 'improvements', landingInvasions: 'landing invasions',
  movementInvasions: 'movement invasions', captures: 'captures', equipment: 'equipment uses', spells: 'spells cast',
  liquidations: 'liquidations', bankruptcies: 'bankruptcies', trades: 'Exchange trades' };
const describe = stats => Object.entries(metricNames).map(([key, label]) => `${stats[key]} ${label}`).join(' · ');
const spellFlow = ({ first, second }) =>
  `First spells ${first.casts} cast, ${first.passes} passed · Second spells ${second.casts} cast, ${second.passes} passed`;
const describeStatuses = ({ maxConcurrent, applications, replacements, expirations, consumptions,
  unrestrictedCleanses, selectiveCleanses, dieResultConflicts, directionConflicts, battlesWithMultipleStatusEffects }) =>
  `${maxConcurrent} max simultaneous statuses · ${applications} applications including ${replacements} replacements · ` +
  `${expirations} timed expirations · ${consumptions} consumptions · ${unrestrictedCleanses} unrestricted and ${selectiveCleanses} selective cleanses · ` +
  `${dieResultConflicts + directionConflicts} movement conflicts · ${battlesWithMultipleStatusEffects} battles with multiple status effects`;

function addMatch(match) {
  const failure = match.failure !== null;
  const description = failure ? 'Failure' : `${names[match.winner] ?? 'Draw'}${match.winner ? ' wins' : ''} · ${match.reason} · ` +
    `final round ${match.finalRound} (${match.completedRounds} complete) · Total Power ${match.power.join(' / ')}`;
  const details = document.createElement('details');
  details.open = failure;
  const heading = el('summary', `Seed ${match.seed} — ${description}`);
  heading.className = failure ? 'fail' : 'pass';
  details.append(heading, el('p', `${match.operations} processing operations.`));
  if (match.pacing) {
    const { turns, laps, tollC, dividendsC, extraDieSelections, summonActions, spellActions, territoryActions, equipmentActions } = match.pacing;
    details.append(el('p', `${turns} turns · ${laps} qualifying laps · ${tollC} C paid in tolls · ${dividendsC} C in dividends · ${extraDieSelections} two-die moves`),
      el('p', `Actions spent · ${summonActions} Summon · ${spellActions} Spell · ${territoryActions} Territory · ${equipmentActions} Equipment`));
  }
  if (failure) {
    const diagnostic = el('pre', match.failure);
    diagnostic.className = 'failure fail';
    details.append(diagnostic);
    for (const line of match.trace) details.append(el('p', line));
  }
  for (const side of Object.keys(names)) {
    details.append(el('p', `${names[side]}: ${describe(match.stats[side])}`));
    if (match.spells) details.append(el('p', spellFlow(match.spells[side])));
    if (match.postMovement) {
      const { boardBeforeSpell, spellBeforeBoard, passes, naturalEnds } = match.postMovement[side];
      details.append(el('p', `Board action first ${boardBeforeSpell} · Spell first ${spellBeforeBoard} · ` +
        `${passes} passed remaining actions · ${naturalEnds} ended directly`));
    }
  }
  details.append(el('p', describeStatuses(match.participantStatuses)));
  const row = document.createElement('li');
  row.append(details);
  list.append(row);
}

function renderSummary(results, count) {
  const complete = results.filter(m => m.failure === null);
  const ended = complete.length;
  summary.replaceChildren(el('p', `${ended}/${count} completed · ${results.length - ended} failed · ${count - results.length} not run`));
  if (!ended) return;
  const record = winner => {
    const wins = complete.filter(m => m.winner === winner).length;
    return `${wins} (${(100 * wins / ended).toFixed(1)}%)`;
  };
  const avg = field => (complete.reduce((total, m) => total + m[field], 0) / ended).toFixed(1);
  const base = complete.filter(m => m.reason === 'base-victory').length;
  summary.append(el('p', `${POLICY_LABEL}: Player ${record('player')} · Rival ${record('rival')} · Draw ${record(null)}. ` +
    `Average final round ${avg('finalRound')} (${avg('completedRounds')} fully completed). Endings: ${base} at Base, ${ended - base} at the round cap.`));
  for (const side of Object.keys(names)) {
    const aggregate = Object.fromEntries(Object.keys(metricNames).map(key => [key, complete.reduce((n, m) => n + m.stats[side][key], 0)]));
    summary.append(el('p', `${names[side]} across completed matches: ${describe(aggregate)}`));
  }
  const statusMetrics = Object.fromEntries(Object.keys(complete[0].participantStatuses).map(key => [key,
    complete.reduce((total, match) => key === 'maxConcurrent' ? Math.max(total, match.participantStatuses[key]) :
      total + match.participantStatuses[key], 0)]));
  summary.append(el('p', describeStatuses(statusMetrics)));
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (start.disabled || !form.reportValidity()) return;
  const count = Number(countField.value), seed = Number(seedField.value);
  start.disabled = countField.disabled = seedField.disabled = true;
  status.textContent = 'Loading fixed decks…';
  list.replaceChildren();
  summary.replaceChildren();
  const results = [];
  try {
    const reference = await loadPlayableCatalog();
    for (let i = 0; i < count; i++) {
      const matchSeed = (seed + i) >>> 0;
      status.textContent = `Match ${i + 1}/${count} · seed ${matchSeed}`;
      await pause();
      const runner = simulateMatch(matchSeed, reference, undefined,
        { initialization: 'randomized', rulesVersion: PHASE_40_RULES_VERSION });
      let step = runner.next();
      while (!step.done) {
        status.textContent = `Match ${i + 1}/${count} · seed ${matchSeed} · round ${step.value.round} · ${step.value.operations} operations`;
        await pause();
        step = runner.next();
      }
      results.push(step.value);
      addMatch(step.value);
      renderSummary(results, count);
    }
    status.textContent = 'Simulation batch finished. Rates describe these policies and seeds, not human-versus-Rival balance.';
  } catch (error) {
    status.textContent = `Could not finish the batch: ${error.message}`;
    renderSummary(results, count);
  } finally { start.disabled = countField.disabled = seedField.disabled = false; }
});
