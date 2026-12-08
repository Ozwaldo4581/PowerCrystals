const duration = 10_000;
const storageKey = 'power-crystals.turn-countdown';

// A room decision can survive a page reload. Store its paused remainder beside
// its ID so a subsequent decision or a different seat cannot inherit it.
function savedCountdown(key, command) {
  try {
    const saved = JSON.parse(globalThis.sessionStorage.getItem(storageKey));
    if (saved?.key === key && saved.command === command && Number.isFinite(saved.remaining) &&
        saved.remaining >= 0 && saved.remaining <= duration) return saved;
  } catch {
    // Countdown still works in memory when session storage is unavailable.
  }
}

function storeCountdown(record) {
  if (!record.persistent) return;
  const { key, command, remaining, finished, expired } = record;
  try {
    globalThis.sessionStorage.setItem(storageKey, JSON.stringify({ key, command, remaining, finished, expired }));
  } catch {
    // Countdown still works in memory when session storage is unavailable.
  }
}

function forgetCountdown(key) {
  try {
    const saved = JSON.parse(globalThis.sessionStorage.getItem(storageKey));
    if (saved?.key === key) globalThis.sessionStorage.removeItem(storageKey);
  } catch {
    // No readable countdown remains.
  }
}

export function createTurnCountdown({ render, commit }) {
  let current;
  let timer;

  function stopTimer() {
    if (timer) clearTimeout(timer.handle);
    timer = null;
  }

  function reset() {
    stopTimer();
    current = null;
    render(null);
  }

  function choose(key, command, automatic = false) {
    const record = current?.key === key && current?.command === command ? current : null;
    if (automatic && (!record || record.deadline === null || record.finished)) return false;
    const firstAttempt = record && !record.finished;
    if (firstAttempt) {
      stopTimer();
      record.finished = true;
      storeCountdown(record);
      render(null);
    }
    const accepted = commit(key, command, automatic);
    if (!accepted && firstAttempt && record === current) {
      record.finished = false;
      record.expired ||= automatic;
      storeCountdown(record);
      if (!record.expired) tick(record);
    }
    return accepted;
  }

  function tick(record) {
    if (record !== current || record.finished || record.deadline === null) return;
    record.remaining = Math.max(0, record.deadline - performance.now());
    storeCountdown(record);
    if (!record.remaining) {
      choose(record.key, record.command, true);
      return;
    }
    const seconds = Math.ceil(record.remaining / 1000);
    render(record.command, seconds);
    const scheduled = { handle: setTimeout(() => {
      if (timer !== scheduled) return;
      timer = null;
      tick(record);
    }, record.remaining - (seconds - 1) * 1000) };
    timer = scheduled;
  }

  function pause(key = current?.key) {
    if (key !== current?.key) { reset(); return; }
    if (current && current.deadline !== null) {
      current.remaining = Math.max(0, current.deadline - performance.now());
      current.deadline = null;
      storeCountdown(current);
    }
    stopTimer();
    render(null);
  }

  function update(key, command, persistent = false) {
    if (!command) {
      if (persistent) forgetCountdown(key);
      reset();
      return;
    }
    if (!current || current.key !== key || current.command !== command) {
      reset();
      const saved = persistent && savedCountdown(key, command);
      current = { key, command, persistent, remaining: saved?.remaining ?? duration,
        finished: Boolean(saved?.finished), expired: Boolean(saved?.expired), deadline: null };
    }
    if (current.deadline !== null || current.finished || current.expired) return;
    current.deadline = performance.now() + current.remaining;
    tick(current);
  }

  return { choose, pause, reset, update };
}
