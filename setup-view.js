import { SPACE_TYPES } from './config.js';
import { cardNode as node } from './card-detail.js';
import { FLIP_DELAYS } from './dice-roll-view.js';
import { SHARE_ELEMENTS } from './shares.js';
import { pulseTerritory } from './summon-view.js';

const PARTICIPANT_NAMES = { player: 'Player', rival: 'Rival' };
const reduceMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function setupDialog(id, className, markup) {
  const dialog = document.createElement('dialog');
  dialog.id = id;
  dialog.className = `match-dialog setup-dialog ${className}`;
  dialog.dataset.sfx = 'none';
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  dialog.innerHTML = markup;
  document.body.append(dialog);
  return dialog;
}

function elementValues(container, values, suffix = '') {
  container.replaceChildren(...SHARE_ELEMENTS.map(element => {
    const item = node('span', undefined, 'setup-element-value');
    item.style.setProperty('--element-color', SPACE_TYPES[element.toLowerCase()].color);
    item.append(node('span', element), node('b', `${values[element]}${suffix}`));
    return item;
  }));
}

function describeToken(token) {
  if (token.element) return `Convert one random territory of a different eligible element to ${token.element}.`;
  if (token.id === 'skip') return 'Gain 50 starting crystals and keep the current board.';
  return 'Shuffle the elements among ordinary territories and keep the current count of each element.';
}

export function createSetupView({ boardElement, playCue = () => {}, onCancel = () => {}, schedule = setTimeout, clear = clearTimeout }) {
  const cancelButton = '<button type="button" class="deck-control setup-cancel" data-sfx="cancel">Cancel Setup</button>';
  const coin = setupDialog('setup-coin-dialog', 'setup-coin-dialog', `
    <h2 id="setup-coin-dialog-title" tabindex="-1" autofocus>Determine Turn Order</h2>
    <div class="setup-coin-sides">
      <strong data-participant="player">Player</strong>
      <div id="setup-coin-face" aria-hidden="true"><span></span></div>
      <strong data-participant="rival">Rival</strong>
    </div>
    <p id="setup-coin-result" role="status" aria-atomic="true"></p>
    <div class="setup-actions">${cancelButton}</div>`);
  const tokens = setupDialog('setup-token-dialog', 'setup-token-dialog', `
    <h2 id="setup-token-dialog-title" tabindex="-1" autofocus></h2>
    <p id="setup-placing"></p>
    <div class="setup-count-line">
      <span>Territories</span>
      <div id="setup-element-counts" class="setup-element-values"></div>
    </div>
    <p id="setup-protected-element" hidden></p>
    <div class="setup-token-layout">
      <fieldset id="setup-token-options"><legend class="setup-sr-only">Available tokens</legend></fieldset>
      <div id="setup-token-preview">
        <div class="setup-token-face" aria-hidden="true"></div>
        <div class="setup-token-details" role="status" aria-atomic="true">
          <strong class="setup-token-name"></strong>
          <p class="setup-token-description"></p>
        </div>
      </div>
    </div>
    <p id="setup-token-outcome" role="status" aria-atomic="true" hidden></p>
    <div id="setup-final-summary" hidden>
      <p id="setup-starting-wallets"></p>
      <div class="setup-count-line">
        <span>Share prices</span>
        <div id="setup-share-prices" class="setup-element-values"></div>
      </div>
    </div>
    <div class="setup-actions">
      ${cancelButton}
      <button type="button" class="btn small" id="setup-confirm-token">Confirm Token</button>
    </div>`);
  const coinFace = coin.querySelector('#setup-coin-face');
  const coinArrow = coinFace.querySelector('span');
  const coinResult = coin.querySelector('#setup-coin-result');
  const title = tokens.querySelector('h2');
  const placing = tokens.querySelector('#setup-placing');
  const options = tokens.querySelector('#setup-token-options');
  const counts = tokens.querySelector('#setup-element-counts');
  const protection = tokens.querySelector('#setup-protected-element');
  const preview = tokens.querySelector('#setup-token-preview');
  const previewFace = preview.querySelector('.setup-token-face');
  const previewName = preview.querySelector('.setup-token-name');
  const previewDescription = preview.querySelector('.setup-token-description');
  const outcome = tokens.querySelector('#setup-token-outcome');
  const summary = tokens.querySelector('#setup-final-summary');
  const wallets = summary.querySelector('#setup-starting-wallets');
  const prices = summary.querySelector('#setup-share-prices');
  const confirm = tokens.querySelector('#setup-confirm-token');
  let timer, animation, convertedCell, resolveStage;
  let generation = 0;

  function cancel() {
    generation++;
    if (timer !== undefined) clear(timer);
    timer = undefined;
    animation?.cancel();
    animation = undefined;
    convertedCell?.classList.remove('setup-converted');
    convertedCell = undefined;
    delete boardElement.dataset.setupOutcome;
    for (const dialog of [coin, tokens]) if (dialog.open) dialog.close();
    const finish = resolveStage;
    resolveStage = undefined;
    finish?.(null);
  }

  function requestCancel() {
    if (!coin.open && !tokens.open) return;
    cancel();
    onCancel();
  }

  for (const dialog of [coin, tokens]) {
    dialog.querySelector('.setup-cancel').addEventListener('click', requestCancel);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      requestCancel();
    });
  }

  function stage(present) {
    cancel();
    const current = generation;
    return new Promise(resolve => {
      resolveStage = resolve;
      function wait(callback, ms) {
        timer = schedule(() => {
          if (generation !== current) return;
          timer = undefined;
          callback();
        }, ms);
      }
      function done(value, { keepOpen = false } = {}) {
        if (generation !== current) return;
        resolveStage = undefined;
        if (!keepOpen) cancel();
        resolve(value);
      }
      present(wait, done);
    });
  }

  function showCoinFlip({ firstParticipant, reducedMotion = reduceMotion() }) {
    return stage((wait, done) => {
      delete coin.dataset.firstPlayer;
      coin.dataset.stage = 'rolling';
      coinResult.textContent = 'Flipping…';
      coin.showModal();

      function showArrow(direction, frames, duration) {
        coinFace.dataset.direction = direction;
        coinArrow.textContent = direction === 'left' ? '←' : '→';
        animation?.cancel();
        if (!reducedMotion) animation = coinArrow.animate(frames, { duration, easing: 'ease-out' });
      }
      function reveal() {
        coin.dataset.stage = 'result';
        coin.dataset.firstPlayer = firstParticipant;
        const direction = firstParticipant === 'player' ? 'left' : 'right';
        showArrow(direction, [{ transform: 'scale(.9)' }, { transform: 'scale(1.19)', offset: .42 }, { transform: 'none' }], 380);
        coinResult.textContent = `${PARTICIPANT_NAMES[firstParticipant]} Goes First`;
        playCue('ui_confirm');
        wait(() => done(true), 1100);
      }
      function flip(index) {
        if (index === FLIP_DELAYS.length) { reveal(); return; }
        const delay = FLIP_DELAYS[index];
        showArrow(index % 2 === 0 ? 'left' : 'right', [{ transform: 'scaleX(.68)', opacity: .55 }, { transform: 'none', opacity: 1 }], Math.min(delay, 125));
        playCue('ui_click');
        wait(() => flip(index + 1), delay);
      }
      if (reducedMotion) reveal();
      else flip(0);
    });
  }

  function showPreview(token) {
    preview.dataset.token = token?.id ?? '';
    preview.style.setProperty('--element-color', token?.element ? SPACE_TYPES[token.element.toLowerCase()].color : '');
    previewFace.textContent = token?.element ? '+1' : token?.id === 'skip' ? '+50 C' : token?.id === 'reroll' ? '↻' : '◇';
    previewName.textContent = token?.label ?? '';
    previewDescription.textContent = token ? describeToken(token) : 'Select a token to preview.';
  }

  function setTokenStage(name, heading, actor, elementCounts) {
    tokens.dataset.stage = name;
    if (actor) tokens.dataset.actor = actor;
    else delete tokens.dataset.actor;
    delete tokens.dataset.placement;
    title.textContent = heading;
    elementValues(counts, elementCounts);
    placing.hidden = name !== 'selection';
    options.hidden = name !== 'selection';
    confirm.hidden = name !== 'selection';
    confirm.disabled = true;
    protection.hidden = true;
    preview.hidden = name === 'final';
    outcome.hidden = name !== 'outcome';
    summary.hidden = name !== 'final';
  }

  function chooseToken({ options: available, placement, protectedElement, counts: elementCounts }) {
    return stage((_wait, done) => {
      setTokenStage('selection', 'Place Your Token', 'player', elementCounts);
      tokens.dataset.placement = String(placement);
      placing.textContent = `Player places ${placement === 1 ? 'first' : 'second'}`;
      if (protectedElement) {
        protection.hidden = false;
        protection.textContent = `All ${protectedElement} territories are protected from conversion.`;
      }
      const legend = options.querySelector('legend');
      options.replaceChildren(legend, ...available.map(token => {
        const label = node('label', undefined, 'setup-token-option');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'setup-token';
        input.value = token.id;
        input.dataset.sfx = 'click';
        if (token.element) label.style.setProperty('--element-color', SPACE_TYPES[token.element.toLowerCase()].color);
        label.append(input, node('span', token.label));
        return label;
      }));
      let selected;
      showPreview();
      options.onchange = event => {
        selected = available.find(token => token.id === event.target.value);
        confirm.disabled = !selected;
        showPreview(selected);
      };
      confirm.onclick = () => {
        if (!selected || confirm.disabled) return;
        confirm.disabled = true;
        playCue('ui_confirm');
        done(selected.id);
      };
      tokens.showModal();
    });
  }

  function showTokenOutcome({ actor, token, conversion, bonus, counts: elementCounts, fastRival = false, reducedMotion = reduceMotion() }) {
    return stage((wait, done) => {
      setTokenStage('outcome', `${PARTICIPANT_NAMES[actor]} Placed a Token`, actor, elementCounts);
      showPreview(token);
      previewDescription.textContent = '';
      const fast = actor === 'rival' && (fastRival || reducedMotion);
      const hold = fast ? 640 : 1050;
      if (conversion) {
        convertedCell = boardElement.querySelector(`[data-space-id="${conversion.spaceId}"]`);
        convertedCell?.classList.add('setup-converted');
        if (!reducedMotion) animation = pulseTerritory(convertedCell, actor, fast);
        outcome.textContent = `Space ${conversion.spaceId} changed from ${conversion.from} to ${conversion.to}.`;
        playCue('territory_upgrade');
      } else if (token.id === 'reroll') {
        if (!reducedMotion) boardElement.dataset.setupOutcome = 'reroll';
        outcome.textContent = 'Territories reshuffled. Element counts stayed the same.';
        playCue('territory_upgrade');
      } else {
        outcome.textContent = `+${bonus} starting crystals for ${PARTICIPANT_NAMES[actor]}.`;
      }
      tokens.showModal();
      wait(() => done(true), hold);
    });
  }

  function showFinal({ counts: elementCounts, wallets: startingWallets, sharePrices }) {
    return stage((wait, done) => {
      setTokenStage('final', 'Match Ready', null, elementCounts);
      wallets.replaceChildren(...Object.entries(PARTICIPANT_NAMES).map(([actor, name]) => {
        const wallet = node('span', undefined, 'setup-wallet');
        wallet.dataset.participant = actor;
        wallet.append(node('strong', name), node('span', `${startingWallets[actor]} C`));
        return wallet;
      }));
      elementValues(prices, sharePrices, ' C');
      tokens.showModal();
      wait(() => done(true, { keepOpen: true }), 1450);
    });
  }

  return { showCoinFlip, chooseToken, showTokenOutcome, showFinal, cancel };
}
