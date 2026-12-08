import { movementRule } from './movement-status.js';
import { statusDefinition } from './shared-status.js';

// Presentation cadence only. Cycling the public faces never samples the game RNG.
export const FLIP_DELAYS = Object.freeze([55, 58, 62, 68, 75, 84, 94, 107, 120, 135, 150, 170, 190]);
const EXTRA_RESULT_HOLD_MS = 1000;
const restingFace = { transform: 'none', opacity: 1 };
const turningFace = rotation => ({ transform: `translateY(-16%) rotateX(42deg) rotateZ(${rotation}deg)`, opacity: .52 });
const flipFrames = [turningFace(-10), restingFace];
const resultPulse = [{ transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: .36 }, { transform: 'scale(1)' }];

function describeDie(element, die, index, order) {
  element.dataset.dieId = die.id;
  element.toggleAttribute('data-temporary', die.temporary);
  const selection = order === undefined ? '' : order === 1 ? ', selected first' : ', selected second';
  element.setAttribute('aria-label', `Die ${index + 1}, showing ${die.value}${die.temporary ? ', temporary' : ''}${selection}`);
  if (die.temporary) element.title = 'Temporary die';
  if (order !== undefined) element.dataset.order = order;
}

export function createDieSquare(die, index) {
  const square = document.createElement('span');
  square.className = 'die-square';
  square.setAttribute('role', 'img');
  describeDie(square, die, index);
  square.textContent = die.value;
  return square;
}

export function createDiceFace(die, index, { order } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dice-face';
  describeDie(button, die, index, order);
  const number = document.createElement('span');
  number.setAttribute('aria-hidden', 'true');
  number.textContent = die.value;
  button.append(number);
  return button;
}

export function createDiceRollView(cardsById, {
  fastRival = () => false,
  reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  schedule = setTimeout,
  cancel = clearTimeout,
  sfx = () => {},
} = {}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'dice-roll-dialog';
  dialog.className = 'dice-roll';
  dialog.setAttribute('aria-labelledby', 'dice-roll-title');
  dialog.setAttribute('aria-describedby', 'dice-roll-effect dice-roll-direction');
  dialog.innerHTML = `
    <h2 id="dice-roll-title" autofocus tabindex="-1"></h2>
    <div class="dice-modifier">
      <p class="dice-card"></p>
      <p id="dice-roll-effect"></p>
      <p id="dice-roll-direction" hidden></p>
    </div>
    <p class="dice-selection-instructions" id="dice-selection-instructions" hidden></p>
    <div class="dice-faces" role="group" aria-label="Dice"></div>
    <p class="dice-caption" role="status" aria-atomic="true"><span></span><span class="dice-sr-only"></span></p>
    <div class="dice-selection-actions" hidden>
      <button type="button" class="deck-control" data-cancel-dice>Cancel</button>
      <button type="button" class="btn small" id="commit-dice-btn" disabled>Commit Dice</button>
    </div>`;
  document.body.append(dialog);
  dialog.addEventListener('cancel', event => event.preventDefault());

  const title = dialog.querySelector('h2');
  const modifier = dialog.querySelector('.dice-modifier');
  const cardName = dialog.querySelector('.dice-card');
  const effect = dialog.querySelector('#dice-roll-effect');
  const directionText = dialog.querySelector('#dice-roll-direction');
  const diceFaces = dialog.querySelector('.dice-faces');
  const instructions = dialog.querySelector('.dice-selection-instructions');
  const selectionActions = dialog.querySelector('.dice-selection-actions');
  const caption = dialog.querySelector('.dice-caption span');
  const spokenNumber = dialog.querySelector('.dice-sr-only');
  let timer;
  const animations = new Map();
  let generation = 0;

  function reset() {
    generation++;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    for (const animation of animations.values()) animation.cancel();
    animations.clear();
    if (dialog.open) dialog.close();
  }

  function prepare(mode, participant, colorActor, heading, count) {
    reset();
    dialog.dataset.mode = mode;
    dialog.dataset.participant = participant;
    dialog.style.setProperty('--roll-accent', colorActor === 'rival' ? '#f57878' : '#5fd3f3');
    dialog.style.setProperty('--dice-row-width', `${count * 86 + (count - 1) * 12 + 38}px`);
    dialog.classList.remove('dice-roll-combined');
    dialog.setAttribute('aria-describedby', mode === 'selection' ? instructions.id : 'dice-roll-effect dice-roll-direction');
    modifier.hidden = mode === 'selection';
    instructions.hidden = selectionActions.hidden = mode !== 'selection';
    cardName.textContent = effect.textContent = directionText.textContent = '';
    directionText.hidden = true;
    diceFaces.replaceChildren();
    title.textContent = heading;
    spokenNumber.textContent = '';
  }

  function animateRoll(participant, rolls, { animateFaces = true, onSettled, onDone } = {}) {
    const current = generation;
    const reduce = reducedMotion();
    const fast = participant === 'rival' && fastRival();
    const pace = fast ? .25 : 1;
    const hold = reduce ? 520 : fast ? 260 : 440;
    const faces = rolls.map(() => {
      const die = document.createElement('div');
      die.className = 'dice-face';
      const face = document.createElement('span');
      face.setAttribute('aria-hidden', 'true');
      die.append(face);
      diceFaces.append(die);
      return face;
    });
    dialog.showModal();

    function wait(fn, ms) {
      timer = schedule(() => {
        if (generation !== current) return;
        timer = undefined;
        fn();
      }, ms);
    }
    function showFace(face, number, frames, ms) {
      animations.get(face)?.cancel();
      face.textContent = String(number);
      if (!reduce && frames) animations.set(face, face.animate(frames, { duration: ms, easing: 'ease-out' }));
    }
    function reveal() {
      dialog.dataset.stage = 'result';
      const values = rolls.map(({ value }, index) => {
        showFace(faces[index], value, animateFaces ? resultPulse : null, hold);
        return value;
      });
      caption.textContent = values[0] === 0 ? 'Final result · Resolve current space' : values.length === 1 ? 'Final result' : 'Final results';
      sfx('dice_result');
      spokenNumber.textContent = `: ${values.join(', ')}`;
      onSettled?.();
      wait(() => { reset(); onDone?.(); }, hold + EXTRA_RESULT_HOLD_MS);
    }
    function flip(index) {
      if (index === FLIP_DELAYS.length) { reveal(); return; }
      const delay = FLIP_DELAYS[index] * pace;
      rolls.forEach(({ results }, die) => {
        const frames = die % 2 ? [turningFace(10), restingFace] : flipFrames;
        showFace(faces[die], results[(index + die) % results.length], frames, Math.min(delay, 125));
      });
      sfx('dice_tick');
      wait(() => flip(index + 1), delay);
    }
    if (!reduce && animateFaces && rolls.some(({ results }) => results.length > 1)) {
      dialog.dataset.stage = 'rolling';
      flip(0);
    } else reveal();
  }

  function play({ participant, name, source, dieSource = source, sourceCardId, directionStatusId, directionSourceCardId, value,
    selectedDice, possibleDistances, colorActor = participant }, onDone) {
    const rule = movementRule(dieSource);
    const results = possibleDistances ?? rule.results;
    const direction = statusDefinition(directionStatusId);
    const combined = Boolean(direction && (selectedDice || dieSource !== 'normal'));
    const card = cardsById[combined ? sourceCardId : directionSourceCardId ?? sourceCardId];
    const stride = dieSource === 'stride' || dieSource === 'bag-stride';
    prepare('movement', participant, colorActor, selectedDice ? `${name} committed dice` : `${name} rolling`, 1);
    dialog.classList.toggle('dice-roll-combined', combined);
    modifier.dataset.modified = String(Boolean(selectedDice) || stride || combined || Boolean(card ?? direction));
    cardName.textContent = stride || combined ? rule.name : card?.name ?? direction?.name ?? '';
    if (selectedDice) {
      cardName.textContent = rule.name;
      effect.textContent = `Faces ${selectedDice.map(die => die.value).join(' + ')} · Movement ${results.join(', ')}`;
    } else {
      effect.textContent = stride ? `Normal roll results · ${results.join(', ')}` :
        combined ? rule.effect : card?.printedText ?? direction?.effect ?? 'Normal roll';
    }
    directionText.hidden = !combined;
    directionText.textContent = combined ? `${direction.name} · ${direction.effect}` : '';
    caption.textContent = selectedDice ? 'Resolving movement…' : 'Rolling…';
    animateRoll(participant, [{ value, results }], { animateFaces: !selectedDice, onDone });
  }

  function playBag({ participant, name, colorActor = participant, dice }, onSettled, onDone) {
    const heading = name === 'You' ? 'You’re rolling' : `${name} rolling`;
    prepare('bag', participant, colorActor, heading, dice.length);
    modifier.dataset.modified = 'false';
    effect.textContent = 'Dice bag';
    caption.textContent = 'Rolling…';
    const rolls = dice.map(({ sides, faceMin, value }) => ({
      value, results: Array.from({ length: sides }, (_, index) => faceMin + index),
    }));
    animateRoll(participant, rolls, { onSettled, onDone });
  }

  function openSelection({ participant, colorActor = participant, count }) {
    prepare('selection', participant, colorActor, 'Choose Movement', count);
    dialog.dataset.stage = 'result';
    caption.textContent = '';
    dialog.showModal();
  }

  return { dialog, play, playBag, openSelection, reset };
}
