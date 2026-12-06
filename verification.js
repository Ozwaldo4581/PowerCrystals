import { reportType } from './check-report.js';

const suites = [
  ['movement', 'Stage 1 · Board, movement and income', 'stage1-checks.html'],
  ['decks', 'Stage 2 · Fixed decks, draw, discard and renewal', 'stage2-checks.html'],
  ['summon', 'Stage 3.1 · Summoning and ownership', 'stage3-checks.html'],
  ['economy', 'Stage 3.2 · Chain valuation and tolls', 'stage3-economy-checks.html'],
  ['commands', 'Stage 3.3 · Territory commands and Health persistence', 'stage3-command-checks.html'],
  ['debt', 'Stage 3.4 · Liquidation, bankruptcy and lap healing', 'stage3-debt-checks.html'],
  ['combat', 'Stage 4.1 · Landing invasions and physical combat', 'stage4-combat-checks.html'],
  ['equipment', 'Stage 4.2 · Concealed equipment and human defense', 'stage4-equipment-checks.html'],
  ['movement-combat', 'Stage 4.3 · Creature movement invasions', 'stage4-movement-checks.html'],
  ['battle-presentation', 'Stage 4.4 · Combat scenarios and presentation', 'stage4-presentation-checks.html'],
  ['offensive-abilities', 'Stage 5.1 · Initiative and offensive combat modifiers', 'stage5-offense-checks.html'],
  ['defensive-abilities', 'Stage 5.2 · Defensive responses, regeneration and scroll attacks', 'stage5-defense-checks.html'],
  ['creature-assist', 'Stage 5.3 · Creature assist', 'stage5-assist-checks.html'],
  ['foundation-complete', 'Stage 5.4 · Living Flame and foundation abilities', 'stage5-complete-checks.html'],
  ['instant-spells', 'Stage 6.1 · Spell phase and instant spells', 'stage6-instant-checks.html'],
  ['movement-status', 'Stage 6.2 · Movement spells and the status clock', 'stage6-status-checks.html'],
  ['dice-roll', 'Foundation · Dice roll presentation', 'dice-roll-checks.html'],
  ['token-movement', 'Foundation · Token movement presentation', 'token-movement-checks.html'],
  ['summon-presentation', 'Foundation · Creature summon presentation', 'summon-presentation-checks.html'],
  ['spell-presentation', 'Foundation · Spell cast presentation', 'spell-presentation-checks.html'],
  ['foundation-integration', 'Stage 6 · Foundation card integration', 'foundation-integration-checks.html'],
  ['elemental-exchange', 'Foundation · Elemental shares and Exchange', 'exchange-checks.html'],
  ['rival', 'Foundation · Rival legal-action evaluator', 'rival-checks.html'],
  ['match-endings', 'Foundation · Victory, draw, concession and rematch', 'victory-checks.html'],
  ['player-profile', 'Foundation · Persistent player profile', 'profile-checks.html'],
  ['card-collection', 'Foundation · Card Collection display', 'collection-checks.html'],
  ['deck-editor', 'Foundation · Deck editor', 'deck-editor-checks.html'],
  ['deck-select', 'Foundation · Main menu deck selection', 'deck-select-checks.html'],
  ['match-deck', 'Foundation · Selected deck in matches', 'match-deck-checks.html'],
  ['victory-rewards', 'Match rewards and standard packs', 'reward-checks.html'],
  ['audio', 'Foundation · Audio management and settings', 'audio-checks.html'],
  ['stability', 'Foundation · Exact economy constants and state invariants', 'stability-checks.html'],
];
const button = document.querySelector('#run');
const total = document.querySelector('#totals');
const fixtures = document.querySelector('#fixtures');
const pending = new Map();
let passed = 0, failed = 0, incomplete = 0, completed = 0;

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const panels = suites.map(([key, title, page]) => {
  const section = make('section');
  const link = make('a', 'Open original suite and live checklist');
  link.href = `./${page}`;
  link.target = '_blank';
  link.rel = 'noopener';
  const status = make('p', 'Not run');
  const results = make('div');
  section.append(make('h2', title), link, status, results);
  document.querySelector('#suites').append(section);
  return { key, page, status, results };
});

function renderCase(key, test) {
  const item = make('li');
  const details = make('details');
  const ok = test.failure === null;
  const status = make('strong', ok ? 'Pass' : 'Fail', ok ? 'pass' : 'fail');
  const heading = make('summary', `${key}/${test.id} · ${test.label} — `);
  heading.append(status);
  details.append(heading);
  const matched = test.observations.filter(assertion => assertion.passed).length;
  details.append(make('p', `Expected: ${test.label}. All fixture assertions match.`));
  details.append(make('p', `Actual: ${matched} of ${test.observations.length} recorded assertions matched${ok ? '.' : '; fixture stopped at a failure.'}`));
  if (!ok) details.append(make('p', `Failure details: ${test.failure}`, 'fail failure'));
  const list = make('ul', undefined, 'assertions');
  for (const { label, expected, actual, passed: matches } of test.observations) {
    const row = make('li');
    row.append(make('strong', label), ' — expected ', make('code', expected), '; actual ', make('code', actual),
      ` (${matches ? 'match' : 'mismatch'})`);
    list.append(row);
  }
  details.append(list);
  details.open = !ok;
  item.append(details);
  return item;
}

function finishSuite(frameWindow, cases, error) {
  const task = pending.get(frameWindow);
  if (!task) return;
  pending.delete(frameWindow);
  clearTimeout(task.timer);
  task.frame.remove();
  const { panel } = task;
  const failures = cases.filter(test => test.failure !== null).length;
  const passes = cases.length - failures;
  passed += passes;
  failed += failures;
  completed++;
  if (error !== null) incomplete++;
  panel.status.textContent = `${passes} passed · ${failures} failed${error === null ? '' : ' · Suite incomplete'}`;
  panel.status.className = failures || error !== null ? 'fail' : 'pass';
  if (error !== null) panel.results.append(make('p', error, 'fail failure'));
  if (cases.length) {
    const list = make('ul', undefined, 'case-list');
    list.append(...cases.map(test => renderCase(panel.key, test)));
    panel.results.append(list);
  }
  total.textContent = `${passed} passed · ${failed} failed · ${completed}/${suites.length} suites reported` +
    (incomplete ? ` (${incomplete} incomplete; unexecuted cases are not counted)` : '') +
    '. Manual checks are not included.';
  if (completed === suites.length) button.disabled = false;
}

window.addEventListener('message', event => {
  if (!pending.has(event.source) || event.data?.type !== reportType) return;
  const { cases, error } = event.data;
  finishSuite(event.source, cases, error ?? (cases.length ? null : 'No fixture results were reported.'));
});

button.addEventListener('click', () => {
  button.disabled = true;
  passed = failed = incomplete = completed = 0;
  total.textContent = `Running ${suites.length} suites…`;
  for (const panel of panels) {
    panel.status.textContent = 'Running…';
    panel.status.className = '';
    panel.results.replaceChildren();
    const frame = document.createElement('iframe');
    frame.title = `${panel.key} verification fixtures`;
    frame.src = `./${panel.page}`;
    fixtures.append(frame);
    const child = frame.contentWindow;
    const timer = setTimeout(() => finishSuite(child, [], 'No report received within 30 seconds. Open the original suite and check its page status or browser console.'), 30_000);
    pending.set(child, { frame, timer, panel });
  }
});
button.disabled = false;
total.textContent = 'Not run — select Run All Tests to begin.';
