// Test-only reporting shared by the existing fixture pages. No gameplay logic lives here.
export const reportType = 'power-crystals-fixture-results';
const shorten = value => value.length <= 240 ? value : `${value.slice(0, 239)}…`;

export function createCheckReport({ lettered = false, normalize = value => value } = {}) {
  const list = document.querySelector('#results');
  const summary = document.querySelector('#summary');
  const cases = [];
  let observations = null;

  function record(label, expected, actual, passed) {
    observations?.push({ label, expected: shorten(expected), actual: shorten(actual), passed });
  }

  function assert(value, label) {
    const passed = Boolean(value);
    record(label, 'true', String(passed), passed);
    if (!passed) throw new Error(`${label}: expected true, got false`);
  }

  function equal(actual, expected, label) {
    const found = JSON.stringify(normalize(actual));
    const wanted = JSON.stringify(normalize(expected));
    const passed = found === wanted;
    record(label, wanted ?? 'undefined', found ?? 'undefined', passed);
    if (!passed) throw new Error(`${label}: expected ${wanted}, got ${found}`);
  }

  function check(label, run) {
    const position = cases.length;
    const id = lettered ? String.fromCharCode(65 + position) : String(position + 1);
    observations = [];
    let failure = null;
    try { run(); }
    catch (error) { failure = error instanceof Error ? error.message : String(error); }
    const row = { id, label, observations, failure };
    observations = null;
    cases.push(row);
    const line = document.createElement('li');
    line.className = failure === null ? 'pass' : 'fail';
    line.textContent = failure === null ? `Pass — ${label}` : `Fail — ${label}: ${failure}`;
    list.append(line);
  }

  function publish(error) {
    if (window.parent !== window) window.parent.postMessage({ type: reportType, cases, error }, '*');
  }

  function finish(note) {
    const failed = cases.filter(row => row.failure !== null).length;
    summary.textContent = `${cases.length - failed} passed, ${failed} failed. ${note}`;
    publish(null);
  }

  function fail(error) {
    const message = error instanceof Error ? error.message : String(error);
    summary.className = 'fail';
    summary.textContent = `Checks could not complete: ${message}`;
    publish(message);
  }

  return { assert, equal, check, finish, fail };
}
