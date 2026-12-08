import { movementRule } from './movement-status.js';
import { statusDefinition } from './shared-status.js';

// Presentation cadence only. Cycling the public faces never samples the game RNG.
export const FLIP_DELAYS = Object.freeze([55, 58, 62, 68, 75, 84, 94, 107, 120, 135, 150, 170, 190]);
const EXTRA_RESULT_HOLD_MS = 1000;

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
    <div class="dice-face"><span aria-hidden="true"></span></div>
    <p class="dice-caption" role="status" aria-atomic="true"><span></span><span class="dice-sr-only"></span></p>`;
  document.body.append(dialog);
  dialog.addEventListener('cancel', event => event.preventDefault());

  const title = dialog.querySelector('h2');
  const modifier = dialog.querySelector('.dice-modifier');
  const cardName = dialog.querySelector('.dice-card');
  const effect = dialog.querySelector('#dice-roll-effect');
  const directionText = dialog.querySelector('#dice-roll-direction');
  const face = dialog.querySelector('.dice-face span');
  const caption = dialog.querySelector('.dice-caption span');
  const spokenNumber = dialog.querySelector('.dice-sr-only');
  let timer, animation;
  let generation = 0;

  function reset() {
    generation++;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    animation?.cancel();
    animation = undefined;
    if (dialog.open) dialog.close();
  }

  function play({ participant, name, source, dieSource = source, sourceCardId, directionStatusId, directionSourceCardId, value,
    selectedDice, possibleDistances, colorActor = participant }, onDone) {
    reset();
    const current = generation;
    const rule = movementRule(dieSource);
    const results = possibleDistances ?? rule.results;
    const direction = statusDefinition(directionStatusId);
    const combined = Boolean(direction && (selectedDice || dieSource !== 'normal'));
    const card = cardsById[combined ? sourceCardId : directionSourceCardId ?? sourceCardId];
    const stride = dieSource === 'stride' || dieSource === 'bag-stride';
    const reduce = reducedMotion();
    const fast = participant === 'rival' && fastRival();
    const pace = fast ? .25 : 1;
    const isFixed = results.length === 1;
    const cycle = !reduce && !isFixed;
    const hold = reduce ? 520 : fast ? 260 : 440;

    dialog.dataset.participant = participant;
    dialog.style.setProperty('--roll-accent', colorActor === 'rival' ? '#f57878' : '#5fd3f3');
    dialog.classList.toggle('dice-roll-combined', combined);
    title.textContent = selectedDice ? `${name} committed dice` : `${name} rolling`;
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
    face.textContent = '';
    caption.textContent = selectedDice ? 'Resolving movement…' : 'Rolling…';
    spokenNumber.textContent = '';
    dialog.showModal();

    function wait(fn, ms) {
      timer = schedule(() => {
        if (generation !== current) return;
        timer = undefined;
        fn();
      }, ms);
    }
    function showFace(number, frames, ms) {
      animation?.cancel();
      face.textContent = String(number);
      if (!reduce) animation = face.animate(frames, { duration: ms, easing: 'ease-out' });
    }
    function reveal() {
      dialog.dataset.stage = 'result';
      showFace(value, [{ transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: .36 }, { transform: 'scale(1)' }], hold);
      caption.textContent = value === 0 ? 'Final result · Resolve current space' : 'Final result';
      sfx('dice_result'); // also the only cue for forced (single-result) rolls
      spokenNumber.textContent = `: ${value}`;
      wait(() => { reset(); onDone(); }, hold + EXTRA_RESULT_HOLD_MS);
    }
    function flip(index) {
      if (index === FLIP_DELAYS.length) { reveal(); return; }
      const delay = FLIP_DELAYS[index] * pace;
      showFace(results[index % results.length], [{ transform: 'translateY(-16%) scaleY(.7)', opacity: .52 }, { transform: 'none', opacity: 1 }], Math.min(delay, 125));
      sfx('dice_tick'); // registry cooldown thins ticks at fast-Rival pace
      wait(() => flip(index + 1), delay);
    }
    if (cycle) {
      dialog.dataset.stage = 'rolling';
      flip(0);
    } else reveal();
  }

  return { play, reset };
}
