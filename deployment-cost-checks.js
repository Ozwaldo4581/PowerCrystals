import { createCheckReport } from './check-report.js';
import { createCombatView } from './combat-view.js';
import { createSummonCostView } from './deployment-cost-view.js';
import { expandRecipe } from './opening-deal.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { checkSummon } from './rules.js';
import { createSession } from './session.js';
import { createTerritoryView } from './territory-view.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function withDialog(markup, id, run) {
  const dialog = document.importNode(markup.getElementById(id), true);
  document.body.append(dialog);
  try { run(dialog); }
  finally { dialog.remove(); }
}

const select = (picker, value) => {
  picker.value = value;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
};

const button = (dialog, label) => [...dialog.querySelectorAll('button')].find(element => element.textContent.startsWith(label));
const discardInputs = dialog => [...dialog.querySelectorAll('.deployment-discards input')];

function run(cardsById, markup) {
  function match(owner, render) {
    const queue = [];
    let state;
    const session = createSession({ cardsById, rng: () => 0, schedule: work => queue.push(work), render: next => { state = next; render?.(next); } });
    session.start();
    const player = state.participants.player;
    const [incoming, first, second, item] = expandRecipe({ card_40: 1, card_18: 2, card_288: 1 });
    const resident = expandRecipe({ card_16: 1 })[0];
    player.hand.push(incoming, first, second, item);
    if (owner) Object.assign(state.territories[1], {
      owner, creature: { instance: resident, attack: 40, health: 40, maxHealth: 40 },
    });
    assert(session.passSpell() && session.roll(), 'move from Base to space 1');
    while (queue.length) queue.shift()();
    return { state, session, player, incoming, first, second, item, resident };
  }

  check('Summon quotes require a selected other copy and cancel cleanly', () => {
    withDialog(markup, 'summon-cost-dialog', dialog => {
      const { state, session, player, incoming, first, second, item } = match();
      const view = createSummonCostView(dialog);
      session.inspectCard(incoming.instanceId);
      const recheck = ids => checkSummon(state, 'player', incoming.instanceId, cardsById, ids);
      const open = () => view.open(recheck(), player.hand, cardsById, recheck,
        ids => session.summon(incoming.instanceId, 1, ids));
      const before = JSON.stringify(state);
      open();
      const [firstInput, secondInput, itemInput] = discardInputs(dialog);
      equal([firstInput.value, secondInput.value, itemInput.value], [first.instanceId, second.instanceId, item.instanceId], 'only other copies are offered');
      assert(firstInput.parentElement.textContent.includes('Rat · Hand slot 2') &&
        secondInput.parentElement.textContent.includes('Rat · Hand slot 3'), 'duplicate names have distinct hand-slot labels');
      assert(dialog.querySelector('#summon-cost').textContent.includes('80 C') && button(dialog, 'Summon').disabled, 'visible crystal cost and no confirmation before selection');
      secondInput.click();
      assert(!button(dialog, 'Summon').disabled && firstInput.disabled && !secondInput.disabled, 'one exact choice enables confirmation');
      secondInput.click();
      assert(button(dialog, 'Summon').disabled && !firstInput.disabled, 'unchecking clears the approval');
      firstInput.click();
      button(dialog, 'Cancel').click();
      assert(!dialog.open && JSON.stringify(state) === before, 'cancel leaves the match unchanged');
      open();
      discardInputs(dialog)[1].click();
      button(dialog, 'Summon').click();
      assert(!dialog.open && state.territories[1].creature.instance === incoming, 'confirmed creature occupies its destination');
      equal([player.crystals, player.hand, player.spent], [120, [first, item], [second]], 'only selected duplicate and crystals are paid');
    });
  });

  check('A summon rejects an exact discard that no longer exists', () => {
    withDialog(markup, 'summon-cost-dialog', dialog => {
      const { state, session, player, incoming } = match();
      const view = createSummonCostView(dialog);
      session.inspectCard(incoming.instanceId);
      const recheck = ids => checkSummon(state, 'player', incoming.instanceId, cardsById, ids);
      view.open(recheck(), player.hand, cardsById, recheck, ids => session.summon(incoming.instanceId, 1, ids));
      discardInputs(dialog)[0].click();
      player.hand.splice(1, 1);
      button(dialog, 'Summon').click();
      assert(dialog.open && button(dialog, 'Summon').disabled && dialog.querySelector('#summon-cost-feedback').textContent.includes('no longer available'), 'stale cost is explained');
      equal([player.crystals, player.spent, state.boardActionUsed, state.territories[1].creature], [200, [], false, null], 'stale confirmation makes no partial payment');
    });
  });

  check('Landing invasion previews the full cost and rejects a stale exact copy', () => {
    withDialog(markup, 'combat-dialog', dialog => {
      let view;
      const fixture = match('rival', state => view?.render(state));
      const { state, session, player, incoming, first, second, item } = fixture;
      view = createCombatView(dialog, session, cardsById, { reducedMotion: true });
      view.render(state);
      function openPreview() {
        select(dialog.querySelector('select'), incoming.instanceId);
        assert(dialog.querySelector('select').selectedOptions[0].textContent.includes('80 C + 1 discard'), 'the creature option shows the full quoted cost');
        button(dialog, 'Invade').click();
        assert(button(dialog, 'Confirm invasion').disabled && dialog.textContent.includes('Deployment cost 80 crystals'), 'preview waits for a discard');
      }
      const before = JSON.stringify(state);
      openPreview();
      discardInputs(dialog)[0].click();
      button(dialog, 'Cancel').click();
      assert(JSON.stringify(state) === before, 'cancel leaves the same enemy landing and unspent cards');
      openPreview();
      discardInputs(dialog)[1].click();
      player.hand.splice(2, 1);
      button(dialog, 'Confirm invasion').click();
      assert(dialog.textContent.includes('That invasion is no longer available') && state.equipmentDecision === null, 'rejected quote returns to the current landing');
      equal([player.crystals, player.spent, state.boardActionUsed], [200, [], false], 'no payment on failed confirmation');
      player.hand.splice(2, 0, second);
      openPreview();
      discardInputs(dialog)[0].click();
      button(dialog, 'Confirm invasion').click();
      assert(state.equipmentDecision.battle.invader.instance === incoming, 'valid quote begins equipment selection');
      equal([player.crystals, player.hand, player.spent], [120, [second, item], [first]], 'exact selected copy and crystals are paid before equipment');
    });
  });

  check('Creature exchange discards one exact copy and returns the outgoing creature', () => {
    withDialog(markup, 'territory-dialog', dialog => {
      let view;
      const { state, session, player, incoming, first, second, item, resident } = match('player', () => view?.reset());
      view = createTerritoryView(dialog, session, cardsById, document.createElement('div'));
      session.inspect(1);
      function openExchange() {
        view.open(state, 1);
        select(dialog.querySelector('#command-kind'), 'exchange');
        assert(dialog.querySelector('#command-confirm').disabled, 'selection is required before confirmation');
        assert(dialog.querySelector('#command-preview').textContent.includes('80 crystals'), 'the projected wallet shows the deployment cost');
      }
      const before = JSON.stringify(state);
      openExchange();
      discardInputs(dialog)[1].click();
      dialog.querySelector('#command-cancel').click();
      assert(!dialog.open && JSON.stringify(state) === before, 'canceled command preserves the board and hand');
      openExchange();
      discardInputs(dialog)[1].click();
      player.hand.splice(2, 1);
      dialog.querySelector('#command-confirm').click();
      assert(dialog.querySelector('#command-preview').textContent.includes('no longer available') &&
        dialog.querySelector('#command-confirm').disabled, 'stale exchange is explained without enabling another submission');
      equal([player.crystals, player.spent, state.boardActionUsed], [200, [], false], 'failed exchange makes no partial payment');
      player.hand.splice(2, 0, second);
      dialog.querySelector('#command-cancel').click();
      openExchange();
      discardInputs(dialog)[1].click();
      assert(!dialog.querySelector('#command-confirm').disabled, 'selecting an exact other card completes the quote');
      dialog.querySelector('#command-confirm').click();
      assert(!dialog.open && state.territories[1].creature.instance === incoming, 'exchange commits and closes');
      equal([player.crystals, player.hand, player.spent], [120, [first, item, resident], [second]], 'outgoing resident returns after only the quoted discard is spent');
    });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not open the game dialogs (HTTP ${response.status}).`);
  return response.text();
})])
  .then(([{ cardsById }, html]) => {
    run(cardsById, new DOMParser().parseFromString(html, 'text/html'));
    finish('Summon, invasion, and exchange use the production dialogs and session.');
  }).catch(fail);
