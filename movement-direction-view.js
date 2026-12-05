import { MAP, SPACE_TYPES } from './config.js';
import { planMovementRoute } from './rules.js';

export function createMovementDirectionView(dialog, session, showTargets = () => {}) {
  const result = dialog.querySelector('#movement-direction-result');
  const options = dialog.querySelector('#movement-direction-options');
  let shown;

  // The die is already committed. Choose a route before movement can continue.
  dialog.addEventListener('cancel', event => event.preventDefault());

  function render(state) {
    const choice = state.movement;
    if (state.matchResult || choice?.kind !== 'choosing-direction' || choice.participant !== 'player') {
      if (dialog.open) dialog.close();
      shown = null;
      return;
    }
    const routes = choice.directions.map(direction => ({
      direction, ...planMovementRoute(state, 'player', choice.value, { direction }),
    }));
    const cells = path => path.map(id => ({ kind: 'territory', id }));
    const endpoints = cells(routes.map(route => route.destination));
    showTargets(endpoints);
    if (shown === choice && dialog.open) return;
    shown = choice;
    result.textContent = `You rolled ${choice.value}. Choose the route for this move.`;
    options.replaceChildren(...routes.map(({ direction, path, destination, stopSpaceId }) => {
      const endpoint = state.territories[destination]?.element ?? SPACE_TYPES[MAP.spaces[destination].type].label;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'deck-control';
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
