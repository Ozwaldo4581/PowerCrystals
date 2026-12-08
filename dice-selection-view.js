import { canSelectExtraDie } from './dice-bag.js';
import { createDieSquare } from './dice-roll-view.js';
import { previewDiceMovement } from './rules.js';

const decisionKey = state => JSON.stringify([state.matchId, state.round, state.turnIndex, state.pvpDecisionId]);

export function createDiceSelectionView(onCommit) {
  const dialog = document.createElement('dialog');
  dialog.id = 'die-selection-dialog';
  dialog.className = 'match-dialog dice-selection';
  dialog.setAttribute('aria-labelledby', 'die-selection-title');
  dialog.innerHTML = `
    <h2 id="die-selection-title">Choose Movement</h2>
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
  let renderedDice;

  function close() {
    current = undefined;
    selected = [];
    renderedDice = undefined;
    if (dialog.open) dialog.close();
  }

  function update(focused) {
    const { state, actor } = current;
    const extra = canSelectExtraDie(state, actor);
    instructions.textContent = extra ? 'Choose one or two dice. The first one you choose is committed first.' : 'Choose one available die.';
    const dice = state.participants[actor].diceBag.dice;
    const diceKey = JSON.stringify([dice, selected, extra]);
    if (diceKey !== renderedDice) {
      const focusedDie = focused ?? document.activeElement?.dataset.dieId;
      options.replaceChildren(...dice.map((die, index) => {
        const order = selected.indexOf(die.id);
        const button = createDieSquare(die, index, { selectable: true, order: extra && order >= 0 ? order + 1 : undefined });
        button.setAttribute('aria-pressed', String(order >= 0));
        button.disabled = extra && order < 0 && selected.length >= 2;
        button.onclick = () => {
          if (order >= 0) selected = selected.filter(id => id !== die.id);
          else if (!extra) selected = [die.id];
          else if (selected.length < 2) selected = [...selected, die.id];
          update(die.id);
        };
        return button;
      }));
      renderedDice = diceKey;
      [...options.children].find(option => option.dataset.dieId === focusedDie)?.focus();
    }
    const quote = previewDiceMovement(state, actor, selected);
    commit.disabled = !quote.ok;
    const range = quote.possibleDistances?.join(', ');
    const destinations = quote.routes && [...new Set(quote.routes.map(route => route.destination))];
    const override = quote.firstDieFaces ? `First die becomes ${quote.firstDieFaces.join(', ')}. ` : '';
    preview.textContent = quote.ok ?
      `${quote.sourceName} · ${override}${range} ${quote.possibleDistances.length === 1 && quote.possibleDistances[0] === 1 ? 'step' : 'steps'}. ` +
      (destinations.length === 1 ? `Landing at space ${destinations[0]}.` : `Possible landing spaces ${destinations.join(', ')}.`) : '';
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
    open(state, actor, dieId) {
      if (dialog.open) return;
      current = { state, actor, key: decisionKey(state) };
      selected = state.participants[actor].diceBag.dice.some(die => die.id === dieId) ? [dieId] : [];
      update();
      dialog.showModal();
      (options.querySelector('[aria-pressed="true"]') ?? options.firstElementChild)?.focus();
    },
    render(state, actor, available) {
      if (!current) return;
      if (!available || current.key !== decisionKey(state) || current.actor !== actor) {
        close();
        return;
      }
      const dice = state.participants[actor].diceBag.dice;
      selected = selected.filter(id => dice.some(die => die.id === id));
      current.state = state;
      update();
    },
    close,
  };
}
