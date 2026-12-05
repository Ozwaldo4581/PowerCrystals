import { createCombatView } from './combat-view.js';
import { createLiquidationView } from './liquidation-view.js';
import { expandRecipe } from './opening-deal.js';
import { canEndTurn, canRoll } from './rules.js';
import { createSession } from './session.js';
import { makeStatus } from './shared-status.js';
import { createSpellView } from './spell-view.js';
import { createTerritoryView } from './territory-view.js';
import { renderTurn } from './ui.js';

export const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
export const button = (dialog, label) => [...dialog.querySelectorAll('button')].find(node => node.textContent === label);
export const select = (picker, value) => {
  picker.value = value;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
};
export const stats = ({ attack, health, maxHealth }) => [attack, health, maxHealth];

export function smokeFixture(cardsById, markup, { assert, equal }) {
  return function fixture(run, { rng = () => 0, sfx, decksById, observeRender } = {}) {
    const root = document.createElement('section');
    for (const id of ['combat-dialog', 'territory-dialog', 'inspector-scroll', 'spell-dialog', 'spells-btn', 'pass-spells-btn',
      'roll-btn', 'end-btn', 'turn-info', 'liquidation-panel']) {
      root.append(document.importNode(markup.getElementById(id), true));
    }
    document.body.append(root);
    const get = id => root.querySelector(`#${id}`);
    const combat = get('combat-dialog');
    const command = get('territory-dialog');
    const spell = get('spell-dialog');
    const work = [];
    let state;
    const session = createSession({ cardsById, decksById, rng, schedule: callback => work.push(callback), render });
    function render(next) {
      state = next;
      territoryView.reset();
      combatView.render(state);
      renderTurn(get('turn-info'), state);
      liquidationView.render(state);
      get('roll-btn').disabled = !canRoll(state, 'player');
      get('end-btn').disabled = !canEndTurn(state, 'player');
      spellView.render(state);
      observeRender?.(state, spell);
    }
    const frames = [];
    const combatView = createCombatView(combat, session, cardsById, {
      reducedMotion: false, sfx,
      schedule(callback) { frames.push(callback); return callback; },
      cancel(callback) { const index = frames.indexOf(callback); if (index >= 0) frames.splice(index, 1); },
    });
    const territoryView = createTerritoryView(command, session, cardsById, get('inspector-scroll'));
    const spellView = createSpellView(spell, get('spells-btn'), get('pass-spells-btn'), get('roll-btn'), get('end-btn'), session, cardsById);
    const liquidationView = createLiquidationView(get('liquidation-panel'), session, cardsById, get('end-btn'));
    session.start();
    get('roll-btn').onclick = () => session.roll();
    const place = (id, actor, cardId, { element, level, status, ...values } = {}) => {
      const territory = state.territories[id];
      const instance = copy(cardId);
      const { attack, health, maxHealth } = cardsById[cardId];
      Object.assign(territory, { owner: actor, element: element ?? territory.element, level: level ?? territory.level,
        creature: { instance, attack, health, maxHealth, ...values } });
      if (status) territory.status = makeStatus(status, cardId, id, actor, state);
      return territory;
    };
    const drain = (queue, onFrame) => {
      while (queue.length) {
        queue.shift()();
        onFrame?.();
      }
    };
    const click = (dialog, label) => {
      const control = button(dialog, label);
      assert(control && !control.disabled, `${label} is available`);
      control.click();
    };
    const move = () => {
      get('pass-spells-btn').click();
      get('roll-btn').click();
      drain(work);
    };
    const openCommand = id => {
      session.inspect(id);
      territoryView.open(state, id);
      assert(command.open, 'the production territory command dialog opens');
    };
    const fit = dialog => {
      const box = dialog.getBoundingClientRect();
      assert(dialog.open && box.width > 0 && box.height > 0 && box.left >= -1 && box.top >= -1 &&
        box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1,
        `${dialog.id} is open and fits (${box.left}, ${box.top}, ${box.width}×${box.height} within ${innerWidth}×${innerHeight})`);
    };
    function beginInvasion(attacker, equipment, discard) {
      move();
      fit(combat);
      select(combat.querySelector('select'), attacker.instanceId);
      click(combat, 'Invade');
      const label = `Confirm invasion · ${cardsById[attacker.cardId].costCrystals} C`;
      if (discard) {
        assert(button(combat, label).disabled, 'the combat preview requires the exact deployment discard');
        combat.querySelector(`.deployment-discards input[value="${discard.instanceId}"]`).click();
      }
      click(combat, label);
      if (equipment) {
        const name = cardsById[equipment.cardId].name;
        click(combat, button(combat, `Assist with ${name}`) ? `Assist with ${name}` : `Equip ${name}`);
      } else click(combat, 'Pass · 0 C');
      drain(work);
    }
    function invade(attacker, equipment, discard) {
      beginInvasion(attacker, equipment, discard);
      assert(state.combatResult && combat.open, 'the settled battle waits for manual acknowledgment');
      return state.combatResult.record;
    }
    const showResult = onFrame => {
      const before = JSON.stringify(state);
      drain(frames, onFrame);
      fit(combat);
      equal(JSON.stringify(state), before, 'playing the committed sequence leaves the match unchanged');
      return combat.querySelector('.combat-transcript').textContent;
    };
    const acknowledge = () => {
      click(combat, 'Continue');
      assert(!combat.open && !state.combatResult, 'Continue closes the result and resumes the actual match');
    };
    try { run({ get, combat, command, spell, state, place, move, openCommand, fit, beginInvasion, invade, showResult, acknowledge, session,
      refresh: () => render(state), drainWork: () => drain(work), drainFrames: onFrame => drain(frames, onFrame), click,
      player: state.participants.player, rival: state.participants.rival }); }
    finally { session.stop(); root.remove(); }
  }
}
