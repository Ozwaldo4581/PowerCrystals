import { SPACE_TYPES, VICTORY_TARGETS } from './config.js';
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
  if (token.jumpElement) return `On your first movement, teleport to the next ${token.jumpElement} territory in your facing direction.`;
  if (token.element) return `Convert one random territory of a different eligible element to ${token.element}.`;
  if (token.id === 'skip') return 'Gain 50 starting crystals and keep the current board.';
  if (token.id === 'd4') return 'Add one D4 to your recurring dice, alongside the three D6s.';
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
    <p id="setup-placing" role="status"></p>
    <p id="setup-token-error" role="alert" hidden></p>
    <label class="setup-victory-target" hidden>
      Victory target (Total Power)
      <select id="setup-victory-target">
        ${VICTORY_TARGETS.map(target => `<option value="${target}">${target.toLocaleString('en-US')} C</option>`).join('')}
      </select>
    </label>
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
      <button type="button" class="deck-control" id="setup-reconnect" hidden>Reconnect</button>
      <button type="button" class="btn small" id="setup-confirm-token">Confirm Token</button>
    </div>`);
  const coinFace = coin.querySelector('#setup-coin-face');
  const coinArrow = coinFace.querySelector('span');
  const coinResult = coin.querySelector('#setup-coin-result');
  const coinSides = coin.querySelectorAll('.setup-coin-sides strong');
  const title = tokens.querySelector('h2');
  const placing = tokens.querySelector('#setup-placing');
  const tokenError = tokens.querySelector('#setup-token-error');
  const targetSelect = tokens.querySelector('#setup-victory-target');
  const targetLabel = targetSelect.closest('label');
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
  const reconnect = tokens.querySelector('#setup-reconnect');
  const confirm = tokens.querySelector('#setup-confirm-token');
  let onlineActor, onConcede;
  let timer, animation, convertedCell, resolveStage;
  let generation = 0;

  function participantName(actor) {
    return onlineActor ? (actor === onlineActor ? 'You' : 'Opponent') : PARTICIPANT_NAMES[actor];
  }

  function sideFor(actor) {
    return actor === (onlineActor ?? 'player') ? 'local' : 'opponent';
  }

  function seatOrder() {
    return onlineActor === 'rival' ? ['rival', 'player'] : ['player', 'rival'];
  }

  function setPerspective(actor, concede, reconnectRoom) {
    onlineActor = actor;
    onConcede = concede;
    reconnect.onclick = reconnectRoom ?? null;
    seatOrder().forEach((id, index) => {
      const label = coinSides[index];
      label.dataset.participant = id;
      label.dataset.setupSide = sideFor(id);
      label.textContent = participantName(id);
    });
    for (const dialog of [coin, tokens]) {
      const button = dialog.querySelector('.setup-cancel');
      button.textContent = onlineActor ? 'Concede Match' : 'Cancel Setup';
      button.hidden = Boolean(onlineActor && !onConcede);
    }
  }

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
    if (onlineActor) {
      onConcede?.();
      return;
    }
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
      delete coin.dataset.firstSide;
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
        coin.dataset.firstSide = sideFor(firstParticipant);
        const direction = coin.dataset.firstSide === 'local' ? 'left' : 'right';
        showArrow(direction, [{ transform: 'scale(.9)' }, { transform: 'scale(1.19)', offset: .42 }, { transform: 'none' }], 380);
        coinResult.textContent = firstParticipant === onlineActor ? 'You Go First' : `${participantName(firstParticipant)} Goes First`;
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
    const element = token?.element ?? token?.jumpElement;
    preview.style.setProperty('--element-color', element ? SPACE_TYPES[element.toLowerCase()].color : '');
    previewFace.textContent = ({ skip: '+50 C', reroll: '↻', d4: 'D4' })[token?.id] ?? (token?.jumpElement ? '↗' : token?.element ? '+1' : '◇');
    previewName.textContent = token?.label ?? '';
    previewDescription.textContent = token ? describeToken(token) : 'Select a token to preview.';
  }

  function setTokenStage(name, heading, actor, elementCounts) {
    tokens.dataset.stage = name;
    if (actor) {
      tokens.dataset.actor = actor;
      tokens.dataset.setupSide = sideFor(actor);
    } else {
      delete tokens.dataset.actor;
      delete tokens.dataset.setupSide;
    }
    delete tokens.dataset.placement;
    title.textContent = heading;
    elementValues(counts, elementCounts);
    placing.hidden = name !== 'selection' && name !== 'waiting';
    tokenError.hidden = true;
    targetLabel.hidden = true;
    reconnect.hidden = true;
    options.hidden = name !== 'selection';
    confirm.hidden = name !== 'selection';
    confirm.disabled = true;
    protection.hidden = true;
    preview.hidden = name === 'final' || name === 'waiting';
    outcome.hidden = name !== 'outcome';
    summary.hidden = name !== 'final';
  }

  function outcomeText({ actor, conversion, bonus, tokenId }) {
    if (conversion) return `Space ${conversion.spaceId} changed from ${conversion.from} to ${conversion.to}.`;
    if (tokenId === 'reroll') return 'Territories reshuffled. Element counts stayed the same.';
    if (tokenId === 'd4') return 'Added a D4 to the recurring dice bag.';
    if (tokenId.startsWith('jump-')) return 'Ready for the chooser’s first movement.';
    if (actor === onlineActor) return `You gained ${bonus} starting crystals.`;
    return `+${bonus} starting crystals for ${participantName(actor)}.`;
  }

  function showPreviousChoice(choice) {
    if (!choice) return;
    outcome.hidden = false;
    const who = participantName(choice.actor);
    outcome.textContent = choice.tokenId === 'skip' ? `${who} chose Skip (+${choice.bonus} starting crystals).` :
      `${who} placed ${choice.token.label}. ${outcomeText(choice)}`;
  }

  function chooseToken({ options: available, placement, protectedElement, counts: elementCounts, lastChoice,
    firstParticipant, error, victoryTarget, onVictoryTarget }) {
    return stage((_wait, done) => {
      setTokenStage('selection', 'Place Your Token', onlineActor ?? 'player', elementCounts);
      tokens.dataset.placement = String(placement);
      placing.textContent = `${onlineActor ? 'You place' : 'Player places'} ${placement === 1 ? 'first' : 'second'}`;
      if (firstParticipant) placing.textContent += firstParticipant === onlineActor ? '. You take the first turn.' : '. Opponent takes the first turn.';
      tokenError.hidden = !error;
      tokenError.textContent = error ?? '';
      if (onVictoryTarget) {
        targetSelect.value = String(victoryTarget);
        targetLabel.hidden = false;
      }
      showPreviousChoice(lastChoice);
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
        const element = token.element ?? token.jumpElement;
        if (element) label.style.setProperty('--element-color', SPACE_TYPES[element.toLowerCase()].color);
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
        onVictoryTarget?.(Number(targetSelect.value));
        playCue('ui_confirm');
        done(selected.id);
      };
      tokens.showModal();
    });
  }

  function showTokenOutcome({ actor, token, conversion, bonus, counts: elementCounts, fastRival = false, reducedMotion = reduceMotion() }) {
    return stage((wait, done) => {
      setTokenStage('outcome', `${participantName(actor)} Placed a Token`, actor, elementCounts);
      showPreview(token);
      previewDescription.textContent = '';
      const remote = sideFor(actor) === 'opponent';
      const fast = remote && (fastRival || reducedMotion);
      const hold = fast ? 640 : 1050;
      if (conversion) {
        convertedCell = boardElement.querySelector(`[data-space-id="${conversion.spaceId}"]`);
        convertedCell?.classList.add('setup-converted');
        if (!reducedMotion) animation = pulseTerritory(convertedCell, remote ? 'rival' : 'player', fast);
        playCue('territory_upgrade');
      } else if (token.id === 'reroll') {
        if (!reducedMotion) boardElement.dataset.setupOutcome = 'reroll';
        playCue('territory_upgrade');
      }
      outcome.textContent = outcomeText({ actor, conversion, bonus, tokenId: token.id });
      tokens.showModal();
      wait(() => done(true), hold);
    });
  }

  function showWaiting({ actor, counts: elementCounts, message, lastChoice, canReconnect = false }) {
    return stage(() => {
      setTokenStage('waiting', 'Match Setup', actor, elementCounts);
      placing.textContent = message;
      reconnect.hidden = !(canReconnect && reconnect.onclick);
      showPreviousChoice(lastChoice);
      tokens.showModal();
    });
  }

  function showFinal({ counts: elementCounts, wallets: startingWallets, sharePrices, lastChoice }) {
    return stage((wait, done) => {
      setTokenStage('final', 'Match Ready', null, elementCounts);
      showPreviousChoice(lastChoice);
      wallets.replaceChildren(...seatOrder().map(actor => {
        const wallet = node('span', undefined, 'setup-wallet');
        wallet.dataset.participant = actor;
        wallet.dataset.setupSide = sideFor(actor);
        wallet.append(node('strong', participantName(actor)), node('span', `${startingWallets[actor]} C`));
        return wallet;
      }));
      elementValues(prices, sharePrices, ' C');
      tokens.showModal();
      wait(() => done(true, { keepOpen: true }), 1450);
    });
  }

  setPerspective();
  return { showCoinFlip, chooseToken, showTokenOutcome, showWaiting, showFinal, setPerspective, cancel };
}
