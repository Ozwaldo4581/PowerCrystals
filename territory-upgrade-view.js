import { pulseTerritory } from './summon-view.js';

export function createTerritoryUpgradeView(notice, { territoryCell, fastRival, reducedMotion,
  schedule = setTimeout, cancel = clearTimeout }) {
  const queue = [];
  const highlights = new Map();
  let matchId;
  let cursor = 0;
  let noticeTimer;
  let showingCombat = false;

  const fast = event => event.actor === 'rival' && fastRival();
  const duration = event => fast(event) ? 1500 : 2400;

  function clearHighlight(spaceId) {
    const current = highlights.get(spaceId);
    if (!current) return;
    cancel(current.timer);
    current.animation?.cancel();
    if (current.cell) delete current.cell.dataset.upgradedBy;
    highlights.delete(spaceId);
  }

  function mark(event, animated = true) {
    const { spaceId, actor } = event;
    clearHighlight(spaceId);
    const cell = territoryCell(spaceId);
    if (cell) cell.dataset.upgradedBy = actor;
    const animation = animated && !reducedMotion() ? pulseTerritory(cell, actor, fast(event)) : null;
    const timer = schedule(() => clearHighlight(spaceId), duration(event));
    highlights.set(spaceId, { actor, cell, animation, timer });
  }

  function showNext() {
    noticeTimer = undefined;
    if (showingCombat || !queue.length) {
      notice.replaceChildren();
      delete notice.dataset.actor;
      return;
    }
    const { event, name } = queue.shift();
    if (!highlights.has(event.spaceId)) mark(event, false);
    const title = notice.ownerDocument.createElement('strong');
    title.textContent = `${name} — Territory upgraded`;
    const details = notice.ownerDocument.createElement('span');
    details.textContent = `${event.element} Territory ${event.spaceId} · Level ${event.previousLevel} → ${event.level}`;
    notice.dataset.actor = event.actor;
    notice.replaceChildren(title, details);
    noticeTimer = schedule(showNext, duration(event));
  }

  function reset() {
    if (noticeTimer !== undefined) cancel(noticeTimer);
    noticeTimer = undefined;
    for (const spaceId of highlights.keys()) clearHighlight(spaceId);
    notice.replaceChildren();
    delete notice.dataset.actor;
    queue.length = 0;
    matchId = undefined;
    cursor = 0;
    showingCombat = false;
  }

  return {
    observe(state) {
      const history = state.territoryUpgrades ?? [];
      if (state.matchId !== matchId) {
        reset();
        matchId = state.matchId;
        cursor = history.length;
        return;
      }
      showingCombat = Boolean(state.combatResult);
      // The board recreates its cells on each render. Keep the outline without replaying the pulse.
      for (const [spaceId, highlight] of highlights) {
        const cell = territoryCell(spaceId);
        if (cell && cell !== highlight.cell) cell.dataset.upgradedBy = highlight.actor;
        highlight.cell = cell;
      }
      for (const event of history.slice(cursor)) {
        queue.push({ event, name: state.participants[event.actor].name });
        if (!showingCombat) mark(event);
        cursor = event.id;
      }
      // The combat result already describes its effects and requires Continue before the toast is readable.
      if (!showingCombat && noticeTimer === undefined && queue.length) showNext();
    },
    reset,
  };
}
