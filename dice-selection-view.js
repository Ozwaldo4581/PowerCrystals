import { canSelectExtraDie, dieDescription } from './dice-bag.js';
import { previewDiceMovement } from './rules.js';

export function createDiceSelectionView(onCommit) {
  const dialog = document.createElement('dialog');
  dialog.id = 'die-selection-dialog';
  dialog.className = 'match-dialog dice-selection';
  dialog.setAttribute('aria-labelledby', 'die-selection-title');
  dialog.innerHTML = `
    <h2 id="die-selection-title">Choose Movement Dice</h2>
    <p class="dice-selection-instructions"></p>
    <div class="dice-selection-options" role="group" aria-label="Available dice"></div>
    <p class="dice-selection-preview" role="status" aria-atomic="true"></p>
    <div class="dice-selection-actions">
      <button type="button" class="deck-control" data-cancel-dice>Cancel</button>
      <button type="button" class="btn small" id="commit-dice-btn" disabled>Commit Dice</button>
    </div>`;
  document.body.append(dialog);

  const instructions = dialog.querySelector('.dice-selection-instructions');
  const options = dialog.querySelector('.dice-selection-options');
  const preview = dialog.querySelector('.dice-selection-preview');
  const commit = dialog.querySelector('#commit-dice-btn');
  let current;
  let selected = [];

  function close() {
    current = undefined;
    selected = [];
    if (dialog.open) dialog.close();
  }

  function update(focused) {
    const { state, actor } = current;
    const extra = canSelectExtraDie(state, actor);
    instructions.textContent = extra ? 'Choose one or two dice. The first one you choose is committed first.' : 'Choose one available die.';
    options.replaceChildren(...state.participants[actor].diceBag.dice.map(die => {
      const button = document.createElement('button');
      const order = selected.indexOf(die.id);
      button.type = 'button';
      button.className = 'deck-control';
      button.dataset.dieId = die.id;
      button.setAttribute('aria-pressed', String(order >= 0));
      button.disabled = extra && order < 0 && selected.length >= 2;
      button.textContent = `${die.value} · ${dieDescription(die)}${order >= 0 && extra ? (order === 0 ? ' · first' : ' · second') : ''}`;
      button.onclick = () => {
        if (order >= 0) selected = selected.filter(id => id !== die.id);
        else if (!extra) selected = [die.id];
        else if (selected.length < 2) selected = [...selected, die.id];
        update(die.id);
      };
      return button;
    }));
    const quote = previewDiceMovement(state, actor, selected);
    commit.disabled = !quote.ok;
    const range = quote.possibleDistances?.join(', ');
    const destinations = quote.routes && [...new Set(quote.routes.map(route => route.destination))];
    const override = quote.firstDieFaces ? `First die becomes ${quote.firstDieFaces.join(', ')}. ` : '';
    preview.textContent = quote.ok ?
      `${quote.sourceName} · ${override}${range} ${quote.possibleDistances.length === 1 && quote.possibleDistances[0] === 1 ? 'step' : 'steps'}. ` +
      (destinations.length === 1 ? `Landing at space ${destinations[0]}.` : `Possible landing spaces ${destinations.join(', ')}.`) : '';
    if (focused) options.querySelector(`[data-die-id="${focused}"]`)?.focus();
  }

  dialog.querySelector('[data-cancel-dice]').onclick = close;
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => { if (!dialog.open) close(); });
  commit.onclick = () => {
    if (commit.disabled) return;
    const ids = [...selected];
    close();
    onCommit(ids);
  };

  return {
    open(state, actor) {
      current = { state, actor };
      selected = [];
      update();
      dialog.showModal();
      options.firstElementChild?.focus();
    },
    render(state, actor, available) {
      if (!current) return;
      if (!available || current.state.matchId !== state.matchId || current.actor !== actor) {
        close();
        return;
      }
      const dice = state.participants[actor].diceBag.dice;
      selected = selected.filter(id => dice.some(die => die.id === id));
      current = { state, actor };
      update();
    },
    close,
  };
}
