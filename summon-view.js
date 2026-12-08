import { cardNode as node } from './card-detail.js';
import { renderCardFace } from './card-face.js';

function bounds(element) {
  const rect = element?.getBoundingClientRect();
  return rect?.width && rect.height ? rect : null;
}

function pose(card, target, limit = 1) {
  if (!card) return 'scale(.12)';
  const scale = target ? Math.min(limit, target.width / card.width, target.height / card.height) : .12;
  const x = target ? target.left + target.width / 2 - card.left - card.width / 2 : 0;
  const y = target ? target.top + target.height / 2 - card.top - card.height / 2 : 0;
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

export function pulseTerritory(recipient, actor, fast = false) {
  const glow = actor === 'rival' ? '#e86a6a' : '#5fd3f3';
  return recipient?.animate?.([
    { filter: 'none' },
    { filter: `brightness(1.6) drop-shadow(0 0 8px ${glow})`, offset: .35 },
    { filter: 'none' },
  ], { duration: fast ? 160 : 320, easing: 'ease-out' });
}

export function createSummonView({ handCard, participantPanel, territoryCell, participantToken, boardCenter,
  fastRival, reducedMotion, schedule = setTimeout, cancel = clearTimeout, sfx = () => {} }) {
  const dialog = node('dialog', undefined, 'summon-dialog');
  const shade = node('div', undefined, 'summon-shade');
  shade.setAttribute('aria-hidden', 'true');
  dialog.append(shade);
  document.body.append(dialog);
  dialog.addEventListener('cancel', event => event.preventDefault());

  let card, source, timer, flight, dimming;
  let generation = 0;
  function stopFlight() {
    if (flight) { flight.onfinish = null; flight.cancel(); }
    dimming?.cancel();
    flight = dimming = undefined;
  }
  function reset() {
    generation++;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    stopFlight();
    if (dialog.open) dialog.close();
    source?.classList.remove('summon-source');
    card?.remove();
    source = card = undefined;
  }

  function play({ actor, name, instanceId, spaceId, definition, target, colorActor = actor, phase40 = false, exchange = false }, onDone, onImpact) {
    reset();
    const current = generation;
    const cast = definition.kind === 'spell';
    const fast = actor === 'rival' && fastRival();
    const territory = exchange ? territoryCell(spaceId) : null;
    source = exchange ? territory?.querySelector('.cell-creature') : handCard(actor, instanceId);
    const origin = bounds(territory ?? source) ?? bounds(participantPanel(actor));
    dialog.dataset.participant = actor;
    dialog.style.setProperty('--summon-accent', colorActor === 'rival' ? '#e86a6a' : '#5fd3f3');
    dialog.dataset.action = exchange ? 'creature-exchange' : cast ? 'spell' : 'summon';
    const caption = `${name} ${exchange ? 'exchanges' : cast ? 'casts' : 'summons'}`;
    dialog.setAttribute('aria-label', `${caption} ${definition.name}`);
    card = renderCardFace(node('article', undefined, 'viewer-face summon-card'), definition, { large: true, phase40 });
    card.prepend(node('span', caption, 'summon-caption'));
    card.tabIndex = -1;
    card.setAttribute('autofocus', '');
    dialog.append(card);
    dialog.showModal();
    source?.classList.add('summon-source');
    const still = reducedMotion() || typeof card.animate !== 'function';
    const duration = fast ? 190 : 420;

    function destination() {
      if (exchange) return participantPanel(actor);
      if (!cast) return territoryCell(spaceId);
      if (target?.kind === 'territory') return territoryCell(target.id);
      if (target?.kind === 'token') return participantToken?.(target.id) ?? participantPanel(target.id);
      if (target?.kind === 'participant') return participantPanel(target.id);
    }
    function complete() {
      if (current !== generation) return;
      if (!cast) sfx('creature_summon'); // card has reached (or, reduced motion, revealed on) its territory
      reset();
      onDone();
    }
    function finishFlight(playback, onFinish) {
      playback.onfinish = () => {
        if (current !== generation || flight !== playback) return;
        stopFlight();
        onFinish();
      };
    }
    function fly(from, to, dim, onFinish, fade = false) {
      const options = { duration, easing: 'cubic-bezier(.33, 0, .24, 1)', fill: 'both' };
      flight = card.animate([{ transform: from }, { transform: to, ...(fade ? { opacity: 0 } : {}) }], options);
      dimming = shade.animate([{ opacity: dim[0] }, { opacity: dim[1] }], options);
      sfx('card_whoosh');
      finishFlight(flight, onFinish);
    }
    function impact(visible = false) {
      dialog.dataset.stage = 'impact';
      sfx('spell_cast'); // before onImpact's render so its status cue is absorbed
      onImpact();
      if (current !== generation) return;
      // Re-query after rendering: a territory or token may have been replaced.
      const recipient = visible ? destination() : null;
      flight = pulseTerritory(recipient, colorActor, fast);
      if (flight) finishFlight(flight, complete);
      else complete();
    }
    function hold() {
      dialog.dataset.stage = 'reveal';
      timer = schedule(() => {
        if (current !== generation) return;
        timer = undefined;
        if (still) { if (cast) impact(); else complete(); return; }
        dialog.dataset.stage = 'landing';
        const targetBounds = bounds(destination());
        const fade = cast && !targetBounds;
        const end = targetBounds ?? (fade ? bounds(boardCenter?.()) : null);
        fly('none', pose(bounds(card), end, fade ? .12 : .35), [1, 0],
          cast ? () => impact(Boolean(targetBounds)) : complete, fade);
      }, still ? 1050 : fast ? 650 : 1550);
    }
    if (still) { hold(); return; }
    dialog.dataset.stage = 'departure';
    fly(pose(bounds(card), origin, source && !exchange ? .9 : .25), 'none', [0, 1], hold);
  }

  return { play, playSpell: play, playExchange: (event, onDone) => play({ ...event, exchange: true }, onDone), reset };
}
