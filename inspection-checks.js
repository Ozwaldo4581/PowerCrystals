import { PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION } from './config.js';
import { loadFixedDecks } from './fixed-decks.js';
import { currentCardDefinitions } from './playtest-cards.js';
import { createCardViewer } from './card-viewer.js';
import { cardRulesText } from './phase-40-card-text.js';
import { createCheckReport, reportType } from './check-report.js';

const summary = document.querySelector('#summary');
const results = document.querySelector('#results');
const fixture = new URL(location.href).searchParams.has('fixture');

if (fixture) {
  const { check, assert, equal, finish, fail } = createCheckReport();
  try {
    const { cardsById } = await loadFixedDecks();
    await Promise.all([document.fonts.load('700 24px Oxanium'), document.fonts.load('600 18px Rajdhani'), document.fonts.load('700 18px Rajdhani')]).catch(() => {});
    const cards = Object.values(currentCardDefinitions(cardsById));
    let pauses = 0, resumes = 0;
    const view = createCardViewer(cardsById, {
      openModal(dialog) { dialog.showModal(); pauses++; },
      closeModal(dialog) { if (dialog.open) { dialog.close(); resumes++; } },
    });
    const dialog = document.querySelector('.card-viewer');
    const slot = dialog.querySelector('.viewer-card-slot');
    const detail = dialog.querySelector('.viewer-detail');
    const title = dialog.querySelector('#card-viewer-title');
    const close = dialog.querySelector('.viewer-close');
    const position = dialog.querySelector('.viewer-position');
    const [prev, next] = dialog.querySelectorAll('.viewer-arrow');
    const copies = ids => ids.map((cardId, index) => ({ cardId, instanceId: `copy-${index}` }));
    function inBounds(inner, outer) {
      return inner.left >= outer.left - 1 && inner.top >= outer.top - 1 && inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1;
    }
    function noOverflow(el) {
      return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    }
    check('All 32 foundation definitions are loaded', () => equal(cards.length, 32, 'catalog size'));
    for (const card of cards) check(`${card.name}: complete detail and artwork well fit`, () => {
      try {
        view.open({ name: 'Player', hand: copies([card.id]), phase40: true, rulesVersion: PLAYTEST_RULES_VERSION });
        const face = slot.firstElementChild;
        const art = face.querySelector('.hand-art');
        const fields = [...detail.querySelectorAll('dt')];
        const field = label => fields.find(el => el.textContent === label)?.nextElementSibling?.textContent;
        const panel = dialog.getBoundingClientRect();
        const portrait = face.getBoundingClientRect();
        const facts = detail.getBoundingClientRect();
        assert(inBounds(panel, { left: 0, top: 0, right: innerWidth, bottom: innerHeight }), 'dialog fits viewport');
        assert(inBounds(facts, panel) && inBounds(portrait, panel) && portrait.right < facts.left, 'face and detail fit side by side');
        assert(Math.abs(portrait.width / portrait.height - 2 / 3) < .015, 'portrait ratio');
        assert([dialog, face, detail, ...detail.querySelectorAll('section, dl, p, dd')].every(noOverflow), 'no content overflow');
        assert(art.childElementCount === 0 && art.getBoundingClientRect().height >= 75, 'empty reserved artwork well');
        equal(detail.querySelector('h2').textContent, card.name, 'matches the card name');
        equal(field('Crystal cost'), `${card.costCrystals} crystals`, 'matches printed cost');
        if (card.kind === 'creature') equal([field('Printed Attack'), field('Printed Health'), field('Max Health')],
          [card.attack, card.health, card.maxHealth].map(String), 'matches printed stats, including zero');
        equal(detail.querySelector('.printed-text').textContent, cardRulesText(card) || 'No printed abilities.', 'entire current rules');
        assert(prev.disabled && next.disabled, 'single-card arrows disabled');
      } finally { close.click(); }
    });
    check('The spell viewer uses the rules version of the loaded match', () => {
      for (const [rulesVersion, label] of [[PHASE_40_RULES_VERSION, 'Lap Bonus'], [PLAYTEST_RULES_VERSION, 'Resonance']]) {
        view.open({ name: 'Player', hand: copies(['card_410']), phase40: true, rulesVersion });
        try { equal(detail.querySelector('h2').textContent, label, 'versioned spell name'); }
        finally { close.click(); }
      }
    });
    check('Seven physical copies, duplicate instances, boundary arrows and explicit exit', () => {
      const hand = copies(['card_18', 'card_18', 'card_16', 'card_347', 'card_289', 'card_261', 'card_308']);
      const before = JSON.stringify(hand), pauseStart = pauses, resumeStart = resumes;
      try {
        view.open({ name: 'Rival', hand }, hand[1].instanceId);
        equal([title.textContent, position.textContent], ['Rival Hand', 'Card 2 of 7'], 'opens the exact duplicate');
        dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
        assert(prev.disabled && position.textContent === 'Card 1 of 7', 'keyboard goes to first');
        prev.click();
        equal(position.textContent, 'Card 1 of 7', 'cannot wrap backward');
        for (let i = 1; i < hand.length; i++) next.click();
        assert(next.disabled && position.textContent === 'Card 7 of 7' && detail.querySelector('h2').textContent === 'Rock', 'seventh displayed');
        next.click();
        equal(position.textContent, 'Card 7 of 7', 'cannot wrap forward');
        dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        assert(!dialog.open, 'Escape cancellation closes');
        equal([pauses - pauseStart, resumes - resumeStart, JSON.stringify(hand)], [1, 1, before], 'one pause and resume; unchanged hand');
      } finally { close.click(); }
    });
    finish(`${innerWidth}×${innerHeight}.`);
  } catch (error) { fail(error); }
} else {
  const frames = [[1920, 1080], [1280, 720]].map(([width, height]) => {
    const frame = document.createElement('iframe');
    frame.className = 'fixture-viewport';
    frame.width = String(width);
    frame.height = String(height);
    frame.title = `${width}×${height} card viewer fixture`;
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.src = './inspection-checks.html?fixture';
    return frame;
  });
  const completed = new Set();
  window.addEventListener('message', event => {
    const frame = frames.find(el => el.contentWindow === event.source);
    if (!frame || event.data?.type !== reportType || completed.has(frame)) return;
    completed.add(frame);
    const listItem = document.createElement('li');
    const failures = event.data.cases.filter(row => row.failure);
    listItem.textContent = `${frame.width}×${frame.height}: ${event.data.error || `${event.data.cases.length - failures.length} passed, ${failures.length} failed`}`;
    if (failures.length) {
      const details = document.createElement('ul');
      for (const row of failures) {
        const line = document.createElement('li');
        line.textContent = `${row.label} — ${row.failure}`;
        details.append(line);
      }
      listItem.append(details);
    }
    results.append(listItem);
    if (completed.size === frames.length) summary.textContent = 'Desktop viewer fixtures complete. Live match checks are separate.';
  });
  document.body.append(...frames);
}
