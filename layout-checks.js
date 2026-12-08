import { createCheckReport } from './check-report.js';
import { createHandsView } from './hands-view.js';
import { cardRulesText } from './phase-40-card-text.js';
import { loadFixedDecks } from './fixed-decks.js';
import { makeStatus } from './shared-status.js';
import { createInitialState } from './state.js';
import { renderParticipantPanels } from './ui.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, label, timeout = 4000) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    if (predicate()) return;
    await delay(40);
  }
  throw new Error(label);
}

function bounds(el) {
  const { x, y, width, height } = el.getBoundingClientRect();
  return [x, y, width, height].map(value => Math.round(value * 4) / 4);
}

async function verify(width, height, { cardsById, decksById }, { hudOnly = false } = {}) {
  const size = `${width}×${height}`;
  const frame = document.createElement('iframe');
  frame.width = String(width);
  frame.height = String(height);
  frame.title = `${size} match fixture`;
  frame.tabIndex = -1;
  frame.src = './index.html';
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${size} match load timed out`)), 12000);
    frame.addEventListener('load', () => { clearTimeout(timeout); resolve(); }, { once: true });
  });
  document.body.append(frame);
  try {
    await ready;
    const win = frame.contentWindow;
    const doc = frame.contentDocument;
    const $ = selector => doc.querySelector(selector);
    const $$ = selector => [...doc.querySelectorAll(selector)];
    const space = id => $(`.space[data-space-id="${id}"]`);
    const position = () => $('.token[title="Player"]').closest('.space').dataset.spaceId;
    const hand = $('#public-hands');
    const modal = $('#participant-dialog');
    let dice;
    const selected = () => $('.hand-card[aria-pressed="true"]');
    const details = id => $(`.participant-panel[data-participant="${id}"] .participant-details`);
    const anchorSelectors = ['#board', '.center', '.participant-panel', '.inspector-panel', '#inspector-scroll', '#public-hands', '.space'];
    const layout = () => anchorSelectors.flatMap(selector => $$(selector).map(bounds));
    const sameLayout = (baseline, label) => assert(JSON.stringify(layout()) === JSON.stringify(baseline), label);
    const centerLayout = () => ['.board-brand', '.turn-panel', '#turn-info'].map(selector => bounds($(selector)));
    function checkBoardCenter() {
      const rect = selector => $(selector).getBoundingClientRect();
      const center = rect('.center'), icon = rect('.board-brand svg'), title = rect('.ctitle'), panel = rect('.turn-panel');
      const midX = box => (box.left + box.right) / 2;
      for (const box of [icon, title, panel]) assert(Math.abs(midX(box) - midX(center)) < 1, 'each part of the stack is centered');
      assert(icon.bottom < title.top && title.bottom < panel.top, 'crystal above title above controls');
      assert(Math.abs(panel.width / center.width - .77) < .02, 'controls match the approved width');
      assert(center.top < icon.top && panel.bottom < center.bottom, 'stack fits in the board interior');
      assert(Math.abs((icon.top - center.top) - (center.bottom - panel.bottom)) < 1, 'stack has equal top and bottom space');
      for (const selector of ['.board-actions', '.turn-panel', '#turn-info']) {
        const region = $(selector);
        assert(win.getComputedStyle(region).overflowY === 'visible', `${selector} is not a scrolling region`);
        assert(region.scrollHeight <= region.clientHeight + 1, `${selector} fits its contents`);
      }
      for (const el of $$('.turn-panel h3, #turn-info > *, .turn-panel button:not([hidden])')) {
        const box = el.getBoundingClientRect();
        assert(box.height > 0 && box.top >= panel.top && box.bottom <= panel.bottom, `${el.textContent.trim()} fits in the panel`);
      }
    }
    function checkDiceLayout() {
      const { x, y, width: w, height: h } = dice.getBoundingClientRect();
      assert(Math.abs(x + w / 2 - width / 2) < 1 && Math.abs(y + h / 2 - height / 2) < 1, 'dice modal is centered in the viewport');
      assert(x >= 0 && y >= 0 && x + w <= width && y + h <= height, 'dice modal fits the viewport');
      const faces = [...dice.querySelectorAll('.dice-face')];
      assert(faces.length > 0, 'dice faces are visible');
      for (const face of faces) {
        const rect = face.getBoundingClientRect();
        equal([rect.width, rect.height], [86, 86], 'each die keeps its original size');
        assert(rect.left >= x && rect.right <= x + w && rect.top >= y && rect.bottom <= y + h, 'each die fits in the dialog');
      }
      const rows = new Set(faces.map(face => face.getBoundingClientRect().top)).size;
      assert(h <= (rows === 1 ? 310 : 485), 'the dialog grows with its dice instead of taking the full viewport height');
      if (width === 320 && faces.length === 3) {
        assert(rows > 1, 'dice wrap on a narrow screen');
      }
    }
    // Keep a Fire landing at space 1 and a Player-first turn. Rival's conversion, if any,
    // samples the last eligible territory. Seed one Roll 1 for each spell opportunity.
    const recipe = decksById.starter_fire_earth.recipe;
    const pile = Object.entries(recipe).flatMap(([id, count]) => Array(count).fill(id));
    const wordScale = 2 ** 32;
    const words = Array.from({ length: 19 }, (_, index) => 19 - index);
    words.push(0, 14);
    const getRandomValues = win.crypto.getRandomValues.bind(win.crypto);
    win.crypto.getRandomValues = values => {
      if (!(values instanceof win.Uint32Array) || values.length !== 1) return getRandomValues(values);
      values[0] = words.shift() ?? 0;
      return values;
    };
    win.Math.random = () => 0;
    await doc.fonts.load('700 24px Oxanium').catch(() => {});
    $('#play-btn').click();
    await until(() => $('#setup-token-dialog')?.dataset.stage === 'selection' || !$('#start-message').hidden,
      `${size} setup did not reach Player placement`, 12000);
    if (!$('#start-message').hidden) throw new Error($('#start-message').textContent);
    words.splice(0, words.length, Math.floor(wordScale * (pile.indexOf('card_389') + .5) / pile.length),
      Math.floor(wordScale * (pile.lastIndexOf('card_389') + .5) / (pile.length - 1)));
    $('#setup-token-dialog input[value="skip"]').click();
    $('#setup-confirm-token').click();
    await until(() => {
      dice = $('#dice-roll-dialog');
      return dice?.open && dice.dataset.mode === 'bag';
    }, `${size} setup dice modal did not open`, 12000);
    check(`${size}: setup dice stay centered at full size and panel dice stay static`, () => {
      checkDiceLayout();
      assert(!$('#status').getAnimations({ subtree: true }).length, 'the participant panels do not animate dice');
      equal($$('#status button[data-die-id]').length, 0, 'panel dice are read-only');
    });
    await until(() => !dice.open && !$('#spells-btn').hidden, `${size} first Player turn did not start`, 12000);
    await doc.fonts.ready;
    const baseline = layout();
    check(`${size}: fixed participant panels fit large wallet and power values`, () => {
      const status = $('#status');
      const panels = [...status.querySelectorAll('.participant-panel')];
      const before = panels.map(bounds);
      equal(before[0].slice(2), before[1].slice(2), 'both participant panels have equal dimensions');
      const previousHeight = width < height ? Math.max(58, Math.min(width * .1, 96))
        : height <= 560 ? 52 : Math.max(58, Math.min(height * .084, 92));
      assert(before[0][3] >= previousHeight * 1.75 && before[0][3] <= previousHeight * 2, 'participant panels are approximately 80% taller');
      panels[1].querySelector('.participant-select').click();
      try {
        sameLayout(baseline, 'selecting Rival does not resize the shell');
        equal(panels[1].querySelector('.participant-select').getAttribute('aria-pressed'), 'true', 'Rival selection remains indicated');
      } finally { panels[0].querySelector('.participant-select').click(); }

      const fixture = status.cloneNode(true);
      const state = createInitialState();
      state.participants.player.crystals = 1_234_567_890;
      state.participants.rival.crystals = 2_345_678_901;
      state.participants.rival.statuses = [makeStatus('spell-guard', null, 'rival', 'rival', state)];
      status.replaceWith(fixture);
      try {
        renderParticipantPanels(fixture, state);
        const updated = [...fixture.querySelectorAll('.participant-panel')];
        equal(updated.map(bounds), before, 'large numbers and status leave panel dimensions fixed');
        equal($$('.participant-stats .row b').map(el => el.textContent),
          ['1,234,567,890 C', '1,234,567,890', '2,345,678,901 C', '2,345,678,901'], 'complete values and currency displayed');
        const rivalDetails = details('rival');
        const statusCount = rivalDetails.querySelector('.participant-status-count');
        assert(rivalDetails.classList.contains('has-status') && !statusCount.hidden && statusCount.textContent === '1' &&
          rivalDetails.getAttribute('aria-label').includes('1 active status'),
          'status count is visible and announced');
        for (const el of $$('.participant-panel, .participant-stats')) {
          const style = win.getComputedStyle(el);
          assert(style.overflowY === 'visible' && el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1, 'summary fits with no internal scrolling');
        }
        for (const el of $$('.participant-stats .row > *')) {
          const panel = el.closest('.participant-panel').getBoundingClientRect();
          const range = doc.createRange();
          range.selectNodeContents(el);
          for (const text of range.getClientRects()) {
            assert(text.left >= panel.left && text.right <= panel.right && text.top >= panel.top && text.bottom <= panel.bottom, 'each label and value stays inside its panel');
          }
        }
        const stage = $('#stage');
        assert(stage.scrollWidth <= width + 1, 'match has no horizontal page overflow');
        const board = $('#board').getBoundingClientRect(), player = updated[0].getBoundingClientRect();
        const inspector = $('.inspector-panel').getBoundingClientRect(), handRect = hand.getBoundingClientRect();
        if (width < height) {
          assert(player.bottom <= board.top && board.bottom <= inspector.top && inspector.bottom <= handRect.top, 'portrait panels follow the board without overlapping');
        } else {
          assert(board.right <= player.left && player.bottom <= inspector.top && inspector.bottom <= handRect.top, 'landscape keeps a separate board and sidebar');
        }
        const scrollTop = stage.scrollTop;
        try {
          stage.scrollTop = stage.scrollHeight - stage.clientHeight;
          const visibleHand = hand.getBoundingClientRect();
          assert(visibleHand.top >= 0 && visibleHand.bottom <= height + 1, 'the full hand is reachable');
        } finally { stage.scrollTop = scrollTop; }
      } finally { fixture.replaceWith(status); }
    });
    check(`${size}: available and disabled turn controls fit`, () => {
      const panel = $('.turn-panel').getBoundingClientRect();
      const controls = $$('#turn-controls button:not([hidden])');
      assert(controls.some(button => !button.disabled), 'a legal command is accessible');
      for (const button of controls) {
        const box = button.getBoundingClientRect();
        assert(box.width > 0 && box.height > 0 && box.left >= panel.left - 1 && box.right <= panel.right + 1 &&
          box.top >= panel.top - 1 && box.bottom <= panel.bottom + 1, `${button.textContent.trim()} fits`);
      }
      assert(!$('#turn-controls').textContent.match(/Spent|No legal command/i), 'controls have short labels');
    });
    if (hudOnly) {
      check(`${size}: settled dice remain selectable without moving the match layout`, () => {
        $('#pass-spells-btn').click();
        $('#roll-btn').click();
        assert(dice.open && dice.dataset.mode === 'selection' && dice.dataset.stage === 'result', 'the dice open settled for selection');
        checkDiceLayout();
        const first = dice.querySelector('button[data-die-id]');
        first.click();
        equal(dice.querySelector('button[aria-pressed="true"]')?.dataset.dieId, first.dataset.dieId, 'the full-size die selects directly');
        sameLayout(baseline, 'selecting dice does not move the shell');
        dice.querySelector('[data-cancel-dice]').click();
      });
      return;
    }
    check(`${size}: centered crystal, title and Turn Controls fit without scrolling`, () => {
      equal($$('#turn-info .row > span').map(el => el.textContent), ['Active', 'Round', 'Phase', 'Last die', 'Turn order'], 'all five labels rendered');
      assert($('#turn-info .needs')?.textContent, 'turn prompt is present');
      checkBoardCenter();
    });
    check(`${size}: longer prompts grow the panel without moving the board or sidebar`, () => {
      const prompt = $('#turn-info .needs');
      const original = prompt.textContent;
      const panel = $('.turn-panel');
      const initialHeight = panel.offsetHeight;
      try {
        prompt.textContent = 'Choose a card in your hand, review the selected card in the Inspector, then confirm discard (7/6).';
        assert(panel.offsetHeight > initialHeight, 'panel grows to fit a wrapped prompt');
        checkBoardCenter();
        sameLayout(baseline, 'shell stays fixed as the prompt wraps');
      } finally { prompt.textContent = original; }
    });
    check(`${size}: landscape tracks fit and participant summaries match`, () => {
      const player = $('.participant-panel[data-participant="player"]');
      const rival = $('.participant-panel[data-participant="rival"]');
      equal(bounds(player).slice(2), bounds(rival).slice(2), 'same participant dimensions');
      equal($$('.participant-stats .row span').map(el => el.textContent), ['Wallet', 'Total Power', 'Wallet', 'Total Power'], 'only summary values');
      assert($('#board').getBoundingClientRect().right <= player.getBoundingClientRect().left, 'board and sidebar do not overlap');
      assert(hand.getBoundingClientRect().bottom <= height, 'hand inside viewport');
      for (const cell of $$('.space')) {
        assert(Math.abs(cell.offsetWidth - space(0).offsetWidth) <= 1 && Math.abs(cell.offsetHeight - space(0).offsetHeight) <= 1, 'uniform board tracks');
      }
    });
    check(`${size}: territory and card selections never resize the main panels`, () => {
      const controls = centerLayout();
      space(1).click();
      assert($('#inspector').textContent.includes('Value & toll'), 'territory facts visible');
      sameLayout(baseline, 'ordinary space geometry');
      space(12).click();
      assert($('#inspector').textContent.includes('Share prices'), 'Exchange facts visible');
      sameLayout(baseline, 'longer territory geometry');
      const card = $('.hand-card');
      card.click();
      assert(selected() === card && !$('#inspector-cost').hidden, 'selected copy and cost visible');
      sameLayout(baseline, 'card facts geometry');
      card.click();
      assert($('.card-viewer').open, 'repeat click still opens card viewer');
      $('.viewer-close').click();
      assert(selected() === card, 'viewer close retains card highlight');
      sameLayout(baseline, 'viewer dismissal geometry');
      equal(centerLayout(), controls, 'inspection did not move the center stack');
    });
    check(`${size}: Details opens without selecting that hand or clearing the Inspector`, () => {
      const rivalPanel = $('.participant-panel[data-participant="rival"]');
      rivalPanel.click();
      assert(hand.dataset.owner === 'rival' && !hand.querySelector('.hand-card'), 'Rival shows only the public hand count');
      $('.participant-panel[data-participant="player"]').click();
      hand.querySelector('.hand-card[aria-pressed="false"]').click();
      const card = selected(), inspector = $('#inspector').textContent;
      assert(card && hand.dataset.owner === 'player', 'own hand and selection active');
      details('rival').click();
      try {
        assert(modal.open, 'participant modal open');
        equal($('#participant-title').textContent, 'Rival Details', 'details display Rival');
        const info = $('#participant-info');
        for (const label of ['Owned land value', 'Share value', 'Shares:', 'Territories owned', 'Laps completed', 'Checkpoint A', 'Checkpoint B', 'Position', 'Active statuses']) {
          assert(info.textContent.includes(label), `${label} preserved`);
        }
        assert(info.querySelector('.goal-progress') && info.querySelector('.chain-counts'), 'goal progress and chain counts preserved');
        sameLayout(baseline, 'modal does not shift match');
      } finally { $('#participant-close').click(); }
      assert(!modal.open && hand.dataset.owner === 'player' && selected() === card, 'close retains hand and highlighted copy');
      equal($('#inspector').textContent, inspector, 'close retains Inspector');
    });

    const cast = $('.summon-dialog');
    check(`${size}: Play starts a spell reveal only after confirming the target`, () => {
      $('#spells-btn').click();
      const picker = $('#spell-dialog');
      const spell = $('#spell-card');
      spell.selectedIndex = [...spell.options].findIndex(option => option.textContent.includes('Roll 1'));
      spell.dispatchEvent(new win.Event('change'));
      const target = $('#spell-target');
      const confirm = $('#spell-confirm');
      assert(picker.open && !cast.open && confirm.disabled, 'a target must be selected first');
      target.selectedIndex = 2; // Rival gets the effect; the Player's roll remains ordinary.
      target.dispatchEvent(new win.Event('change'));
      assert(!confirm.disabled, 'Rival is a legal target');
      confirm.click();
      assert(cast.open && cast.dataset.action === 'spell' && !picker.open, 'live session opens only the cast modal');
      equal(cast.querySelector('.hand-summary').textContent, cardRulesText(cardsById.card_389), 'complete spell effect shown');
      sameLayout(baseline, 'cast does not move the match layout');
    });
    if (cast.open) await until(() => !cast.open, `${size} spell presentation did not dismiss`);

    check(`${size}: the spell and Roll keep the match shell fixed and the turn contents visible`, () => {
      const pass = $('#pass-spells-btn');
      if (!pass.hidden) pass.click();
      sameLayout(baseline, 'before rolling');
      checkBoardCenter();
      assert(!$('#roll-btn').disabled, 'Player may roll');
      $('#roll-btn').click();
      const diceIds = () => [...dice.querySelectorAll('button[data-die-id]')].map(button => button.dataset.dieId);
      assert(dice.open && dice.dataset.mode === 'selection' && dice.dataset.stage === 'result' && position() === '0', 'settled bag opens before the first hop');
      checkDiceLayout();
      const bag = diceIds();
      assert(new Set(bag).size === 3, 'all three recurring dice are individually available');
      dice.querySelector('button[data-die-id]').click();
      dice.querySelector('[data-cancel-dice]').click();
      $('#roll-btn').click();
      equal(diceIds(), bag, 'cancel preserves committed bag identities');
      dice.querySelector('button[data-die-id]').click();
      dice.querySelector('#commit-dice-btn').click();
      assert(dice.open && dice.dataset.mode === 'movement' && dice.dataset.stage === 'result' && position() === '0', 'confirmed result reveals without another tumble');
      checkDiceLayout();
      sameLayout(baseline, 'during dice playback');
      checkBoardCenter();
    });
    // The dice modal owns focus until it closes; open Details in the gap before the first hop.
    await until(() => !dice.open, `${size} dice modal did not dismiss`);
    details('rival').click();
    const phase = $('#turn-info').textContent;
    await delay(450);
    check(`${size}: Details pauses scheduled progression and Escape releases it`, () => {
      assert(modal.open && $('#participant-title').textContent === 'Rival Details', 'Rival details are current');
      equal([position(), $('#turn-info').textContent], ['0', phase], 'movement and current decision stay frozen');
      modal.dispatchEvent(new win.Event('cancel', { cancelable: true }));
      assert(!modal.open, 'Escape dismisses Details');
    });
    if (modal.open) $('#participant-close').click();
    const available = id => $(`#${id}:not([hidden]):not(:disabled)`);
    await until(() => position() === '1' && available('turn-summon'), `${size} movement or arrival presentation did not finish after Details`);
    check(`${size}: resumed landing retains a stable, scrollable Inspector`, () => {
      assert($('#turn-info').textContent.includes('Post-movement') && available('turn-summon') && available('spells-btn'),
        'resumed into the combined phase with both actions available');
      $('.hand-card.summonable').click();
      assert(!$('#summon-panel').hidden, 'selected creature offers Summon in the Inspector');
      sameLayout(baseline, 'landing geometry');
      const decision = $('#summon-note').textContent;
      details('player').click();
      assert($('#participant-info').textContent.includes('Space 1'), 'Details reflect the current position');
      $('#participant-close').click();
      assert(!$('#summon-panel').hidden && $('#summon-note').textContent === decision, 'pending action survives Details');
      const region = $('#inspector-scroll');
      const longContent = doc.createElement('div');
      longContent.style.minHeight = '1200px';
      $('#inspector').append(longContent);
      try {
        sameLayout(baseline, 'oversized content does not move panels');
        region.scrollTop = region.scrollHeight;
        assert(region.scrollTop > 0 && win.getComputedStyle(region).overflowY === 'auto', 'overflow is vertically reachable');
        space(1).click();
        equal(region.scrollTop, 0, 'new territory selection starts at the top');
      } finally { longContent.remove(); }
    });
    check(`${size}: seventh slot and direct discard selection do not resize the hand`, () => {
      const fixture = hand.cloneNode(true);
      fixture.querySelector('.hand-cards').remove();
      hand.replaceWith(fixture);
      try {
        const view = createHandsView(fixture, $('#inspector'));
        const cards = ['card_18', 'card_16', 'card_347', 'card_261', 'card_193', 'card_308', 'card_392']
          .map((cardId, index) => ({ cardId, instanceId: `fixture-${index}` }));
        let selectedId = null;
        const show = size => view.show({ id: 'player', name: 'Player', hand: cards.slice(0, size), remaining: 40 }, cardsById, selectedId, instanceId => {
          selectedId = instanceId;
          show(size);
        }, new Set());
        const faces = () => [...fixture.querySelectorAll('.hand-card')].map(bounds);
        show(6);
        const six = faces();
        show(7);
        equal(faces().slice(0, 6), six, 'first six faces unchanged in size and position');
        assert(faces().length === 7, 'all seven copies shown');
        sameLayout(baseline, 'hand and Inspector unchanged by overflow');
        const grid = fixture.querySelector('.hand-cards');
        assert(grid.scrollWidth <= grid.clientWidth + 1 && grid.scrollHeight <= grid.clientHeight + 1, 'all seven direct card controls fit');
        equal(grid.querySelectorAll('button').length, 7, 'one direct control per card');
        const seventh = grid.querySelector('.hand-slot:nth-child(7) .hand-card');
        seventh.click();
        equal(selectedId, cards[6].instanceId, 'seventh card click selects the exact copy');
        assert(seventh.getAttribute('aria-pressed') === 'true' && faces().length === 7, 'selected seventh card remains highlighted in the hand');
        sameLayout(baseline, 'highlighting the seventh card preserves geometry');
      } finally { fixture.replaceWith(hand); }
    });

    // Use the shipped Play wiring, not a test session with an injected presenter.
    const summon = $('.summon-dialog');
    const summonCost = $('#summon-cost-dialog');
    let creatureName;
    check(`${size}: the Play Summon button opens the summon presentation before ownership changes`, () => {
      const card = $('#public-hands .hand-card.summonable');
      assert(card, 'seeded hand has a legal creature');
      creatureName = card.querySelector('.hand-name').textContent;
      card.click();
      const button = $('#summon-btn');
      assert(!button.hidden && !button.disabled, 'Summon is available');
      button.click();
      assert(summonCost.open && !summon.open && !space(1).classList.contains('owned'), 'first click opens payment confirmation without committing');
      $('#summon-cost-confirm').click();
      assert(summon?.open, 'live session opens the summon modal');
      assert(!space(1).classList.contains('owned'), 'ownership stays hidden during playback');
      equal(summon.querySelector('.hand-name').textContent, creatureName, 'modal shows the summoned creature');
    });
    if (summon?.open) {
      await until(() => summon.dataset.stage === 'reveal' || !summon.open, `${size} summon did not reach the reveal`);
      check(`${size}: the live summon card is visible and centered during review`, () => {
        assert(summon.open, 'reveal stays open for review');
        const { left, top, width: w, height: h } = summon.querySelector('.summon-card').getBoundingClientRect();
        assert(w > 0 && h > 0 && Math.abs(left + w / 2 - width / 2) < 1 && Math.abs(top + h / 2 - height / 2) < 1, 'portrait card is centered on screen');
      });
      await until(() => !summon.open, `${size} summon did not dismiss`);
      check(`${size}: the live summon dismisses and reveals the claimed territory`, () => {
        assert(space(1).classList.contains('owned') && available('spells-btn'), 'owned territory is visible and spell casting resumes');
        equal(space(1).querySelector('.cell-creature').textContent, creatureName, 'deployed creature matches the reveal');
      });
      check(`${size}: the shell stays fixed when a remaining option is passed`, () => {
        assert(!available('end-btn'), 'End Turn waits while a spell is available');
        assert($('#turn-info').textContent.includes('Post-movement'), 'the combined phase is named');
        assert(!available('roll-btn') && $('#turn-summon:not([hidden]):disabled'), 'normal roll and summon stay used');
        assert(available('spells-btn'), 'spell casting stays available after summoning');
        sameLayout(baseline, 'post-movement geometry');
        checkBoardCenter();
        const pass = available('pass-spells-btn');
        assert(pass, 'remaining actions can be passed');
        pass.click();
        assert(available('end-btn') && !available('pass-spells-btn') && $('#spells-btn:not([hidden]):disabled'),
          'End Turn replaces Pass and the remaining cast is disabled');
        sameLayout(baseline, 'End Turn geometry');
        checkBoardCenter();
      });
    }
  } finally { frame.remove(); }
}

try {
  const reference = await loadFixedDecks();
  for (const [width, height] of [[1280, 720], [1920, 1080]]) {
    try { await verify(width, height, reference); }
    catch (error) { check(`${width}×${height}: fixture completion`, () => { throw error; }); }
  }
  for (const [width, height] of [[393, 852], [852, 393], [320, 568]]) {
    try { await verify(width, height, reference, { hudOnly: true }); }
    catch (error) { check(`${width}×${height}: fixture completion`, () => { throw error; }); }
  }
  finish('Live acceptance is listed separately below.');
} catch (error) { fail(error); }
