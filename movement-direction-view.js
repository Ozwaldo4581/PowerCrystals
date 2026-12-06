import { MAP, SPACE_TYPES } from './config.js';
import { planMovementRoute } from './rules.js';
import { createMatchConnectionNotice, matchViewActor, matchViewInputBlocked } from './match-view-state.js';

export function createMovementDirectionView(dialog, session, showTargets = () => {}) {
  const result = dialog.querySelector('#movement-direction-result');
  const options = dialog.querySelector('#movement-direction-options');
  const showConnection = createMatchConnectionNotice(dialog, { reconnect: () => session.reconnect?.(), concede: true });
  let shown;

  // The die is already committed. Choose a route before movement can continue.
  dialog.addEventListener('cancel', event => event.preventDefault());

  function render(state) {
    const choice = state.movement;
    const actor = matchViewActor(state);
    if (state.matchResult || choice?.kind !== 'choosing-direction' || choice.participant !== actor) {
      if (dialog.open) dialog.close();
      shown = null;
      return;
    }
    const routes = choice.directions.map(direction => ({
      direction, ...planMovementRoute(state, actor, choice.value, { direction }),
    }));
    const cells = path => path.map(id => ({ kind: 'territory', id }));
    const endpoints = cells(routes.map(route => route.destination));
    showTargets(endpoints);
    showConnection(state);
    const decision = state.pvpDecisionId ?? choice;
    const blocked = matchViewInputBlocked(state);
    if (shown === decision && dialog.open) {
      for (const button of options.querySelectorAll('button')) button.disabled = blocked;
      return;
    }
    shown = decision;
    result.textContent = `You rolled ${choice.value}. Choose the route for this move.`;
    options.replaceChildren(...routes.map(({ direction, path, destination, stopSpaceId }) => {
      const endpoint = state.territories[destination]?.element ?? SPACE_TYPES[MAP.spaces[destination].type].label;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'deck-control';
      button.disabled = blocked;
      const label = direction[0].toUpperCase() + direction.slice(1);
      button.textContent = `${label} · ${endpoint} · Space ${destination}${stopSpaceId != null ? ' · Forced stop' : ''}`;
      const preview = () => showTargets(endpoints, cells(path.length ? path : [destination]));
      button.onfocus = button.onpointerenter = preview;
      button.onclick = () => session.chooseDirection(direction);
      return button;
    }));
    if (!dialog.open) dialog.showModal();
  }

  return { render };
}
