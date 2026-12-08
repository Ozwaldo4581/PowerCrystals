import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { chooseTurnOrder, commitRoll, stepMovement, commitInvasion, executeTerritoryCommand, commitEquipment,
  completeInvasion, acknowledgeCombat, previewLiquidation, PHASES, createSession } from './pre-spell-fixtures.js';
import { createCombatView } from './combat-view.js';
import { createLiquidationView } from './liquidation-view.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const MERC = 'card_16', RAT = 'card_18', GOBLIN = 'card_19', OGRE = 'card_161';
const SWORD = 'card_288', ARMOR = 'card_261', VEST = 'card_286';
const copy = id => expandRecipe({ [id]: 1 })[0];
const pools = ({ exposedBaseHealth, temporaryBonusHealth, terrainBonusHealth }) => [exposedBaseHealth, temporaryBonusHealth, terrainBonusHealth];
const event = (result, type) => result.record.events.find(entry => entry.type === type);
const cash = s => [s.participants.player.crystals, s.participants.rival.crystals];
const snapshot = s => JSON.stringify(s);

function run({ cardsById }) {
  function claim(s, space, id, owner = 'rival', level = 1, overrides = {}) {
    const { attack, health, maxHealth } = cardsById[id];
    const creature = { instance: copy(id), attack, health, maxHealth, ...overrides };
    return Object.assign(s.territories[space], { owner, level, creature });
  }

  function route(s, steps) {
    chooseTurnOrder(s, () => 0);
    assert(commitRoll(s, 'player', () => (steps - .5) / 6).ok, 'commit real board roll');
    while (s.movement) assert(stepMovement(s).ok, 'advance board route');
  }

  function landing({ invader = MERC, defender = GOBLIN, space = 1, level = 1, overrides, allies = [] } = {}) {
    const s = createInitialState();
    const tile = claim(s, space, defender, 'rival', level, overrides);
    for (const id of allies) claim(s, id, RAT, 'player');
    const p = s.participants.player;
    const card = copy(invader); p.hand.push(card);
    route(s, space);
    assert(commitInvasion(s, 'player', s.lastLanding, card.instanceId, cardsById).ok, 'commit landing invasion');
    return { s, tile, p, card };
  }

  function moving({ attack = 40, defender = GOBLIN, destination = 2, level = 4, health, full = false } = {}) {
    const s = createInitialState();
    const origin = claim(s, destination - 1, MERC, 'player', 3, { attack });
    const tile = claim(s, destination, defender, 'rival', level, health === undefined ? {} : { health });
    const p = s.participants.player;
    if (full) p.hand.push(...Array.from({ length: 6 }, () => copy(RAT)));
    const card = origin.creature.instance;
    route(s, destination - 1);
    const committed = executeTerritoryCommand(s, 'player', { kind: 'move', spaceId: destination - 1, target: destination }, cardsById);
    assert(committed.ok && committed.battle, 'commit movement invasion');
    return { s, tile, origin, committed, p, card };
  }

  function equip(s, id) {
    const choice = s.equipmentDecision;
    const out = commitEquipment(s, choice.actor, choice, id, cardsById);
    assert(out.ok, 'commit legal equipment choice');
    return out.encounter;
  }

  function resolve(s, invader = null, defender = null) {
    equip(s, invader?.instanceId ?? null);
    const encounter = equip(s, defender?.instanceId ?? null);
    assert(completeInvasion(s, encounter).ok, 'resolve using the shared gameplay engine');
    const result = s.combatResult;
    assert(s.battleHistory.at(-1) === result.record && Object.isFrozen(result.record.events), 'committed immutable event record');
    return result;
  }

  function withSession(options, test) {
    const turns = [], frames = [];
    const dialog = document.createElement('dialog');
    dialog.id = 'combat-dialog';
    dialog.innerHTML = '<h2 id="combat-title" tabindex="-1"></h2><div class="combat-body"></div><footer class="combat-controls"></footer>';
    const wrapper = document.createElement('div');
    const debt = document.createElement('section');
    debt.innerHTML = '<select id="release-space"></select><div id="release-preview"></div><button id="release-confirm">Release</button>';
    wrapper.append(debt, dialog); document.body.append(wrapper);
    let state, view, liquidation;
    let first = true;
    const fastRival = () => Boolean(options.fastRival);
    const game = createSession({ cardsById, fastRival, rng: () => first ? (first = false, options.rival ? .8 : 0) : ((options.space ?? 1) - .5) / 6,
      schedule(fn) { turns.push(fn); }, render(s) { state = s; liquidation.render(s); view.render(s); } });
    view = createCombatView(dialog, game, cardsById, { reducedMotion: false, fastRival,
      schedule(fn) { frames.push(game.guardWork(fn)); return fn; }, cancel() { /* deliver even canceled callbacks to test guards */ } });
    liquidation = createLiquidationView(debt, game, cardsById, document.createElement('button'));
    game.start();
    function next(queue) { assert(queue.length, 'scheduled callback exists'); queue.shift()(); }
    function find(label) { return [...dialog.querySelectorAll('button')].find(b => b.textContent === label); }
    function click(label) { const button = find(label); assert(button, `visible control: ${label}`); button.click(); }
    function launch(invader = MERC, defender = GOBLIN, level = 1, funds = 200) {
      const space = options.space ?? 1;
      const tile = claim(state, space, defender, 'rival', level);
      const card = copy(invader);
      state.participants.player.hand.push(card); state.participants.player.crystals = funds;
      assert(game.roll(), 'player rolls');
      for (let i = 0; i < space; i++) next(turns);
      assert(game.confirmInvasion(game.previewInvasion(card.instanceId)), 'session commits invasion');
      return tile;
    }
    function settle(label = 'Pass · 0 C') { click(label); next(turns); next(turns); }
    try {
      return test({ game, get s() { return state; }, dialog, debt, turns, frames, find, click, launch, settle,
        turn: () => next(turns), frame: () => next(frames), drain: () => { while (frames.length) next(frames); } });
    } finally { if (dialog.open) dialog.close(); wrapper.remove(); }
  }

  check('Ordinary capture: Mercenary defeats Briar Goblin before retaliation', () => {
    const { s, tile, card } = landing();
    const defender = tile.creature.instance;
    const result = resolve(s);
    equal(result.record.events.map(e => e.type),
      ['equipment_reveal', 'prepare', 'strike', 'death_checkpoint', 'survival', 'settlement'], 'ordered committed events');
    const checkpoint = event(result, 'death_checkpoint');
    equal([checkpoint.role, checkpoint.source], ['defender',
      { kind: 'combat-strike', actor: 'player', cardId: MERC, instanceId: card.instanceId, equipmentCardId: null,
        attackType: 'physical', attempt: 1 }], 'the committed strike is credited at the death checkpoint');
    equal(s.destructionHistory.map(({ instance, source }) => [instance, source]),
      [[defender, checkpoint.source]], 'the checkpoint records the defeated copy and source once');
    equal([result.outcome, result.fight.strikes.map(strike => [strike.role, strike.attack, strike.dealt]), tile.owner,
      tile.creature.health, tile.creature.maxHealth, result.toll], ['captured', [['invader', 40, 30]], 'player', 40, 40, null], 'capture with no retaliation or toll');
  });

  check('Both survive: Earth Ogre keeps its land and Mercenary returns fresh', () => {
    const { s, tile, p, card } = landing({ space: 3, defender: OGRE, level: 2 }); const result = resolve(s);
    equal([result.outcome, result.fight.invader.exposedBaseHealth, tile.creature.health, tile.creature.maxHealth,
      tile.owner, tile.level, event(result, 'landing_toll').amount], ['retreat', 10, 20, 40, 'rival', 2, 60], 'both persistent HP values, level, and unchained toll');
    assert(p.hand[0].cardId === MERC && p.hand[0].instanceId !== card.instanceId && Object.keys(p.hand[0]).length === 2, 'fresh hand card uses printed stats');
  });

  check('Defender victory: Rat strikes first but is defeated on the reply', () => {
    const { s, tile } = landing({ invader: RAT, defender: OGRE, space: 3 }); const result = resolve(s);
    equal(result.fight.strikes.map(strike => [strike.role, strike.damage]), [
      ['invader', { terrainBonusHealth: 10, temporaryBonusHealth: 0, exposedBaseHealth: 10 }],
      ['defender', { terrainBonusHealth: 0, temporaryBonusHealth: 0, exposedBaseHealth: 10 }]], 'first strike and retaliation');
    equal([result.outcome, tile.owner, tile.creature.health, tile.creature.maxHealth, result.toll], ['defended', 'rival', 30, 40, 20], 'hold and unchained toll');
  });

  check('Sword capture: Attack 70, deployment and equipment charged once', () => {
    const { s, tile, p } = landing({ defender: OGRE, space: 3, level: 2 });
    const sword = copy(SWORD); p.hand.push(sword);
    equal(cash(s), [160, 200], 'Mercenary costs 40 C');
    const result = resolve(s, sword);
    equal([event(result, 'prepare').fighters.invader.combatAttack, result.fight.strikes.length, tile.owner, tile.element,
      tile.level, tile.creature.health, result.toll, cash(s)], [70, 1, 'player', 'Earth', 2, 40, null, [150, 200]], 'capture and 10 C Sword cost');
    assert(p.spent[0] === sword && p.spent.length === 1, 'the exact Sword is spent');
  });

  check('Armor absorbs damage without healing an injured Mercenary', () => {
    const { s, tile } = landing({ defender: MERC, overrides: { health: 20 } });
    const armor = copy(ARMOR); s.participants.rival.hand.push(armor);
    const result = resolve(s, null, armor);
    equal(pools(event(result, 'prepare').health.defender), [20, 30, 0], 'injured persistent pool plus armor');
    equal(pools(event(result, 'strike').health.defender), [10, 0, 0], '40 damage consumes 30 armor and 10 persistent Health');
    equal([tile.creature.health, tile.creature.maxHealth, event(result, 'settlement').occupant.health], [10, 40, 10], 'exact persistent writeback');
    assert(!completeInvasion(s, result.encounter).ok && tile.creature.health === 10, 'no second persistent writeback');
  });

  check('Terrain drains first: B30/T30/L20 takes 45 damage', () => {
    const { s, tile } = moving({ attack: 45, destination: 3, defender: OGRE, level: 2, health: 30 });
    const armor = copy(ARMOR); s.participants.rival.hand.push(armor);
    const result = resolve(s, null, armor);
    equal(pools(event(result, 'prepare').health.defender), [30, 30, 20], 'starting pools');
    equal(pools(event(result, 'strike').health.defender), [30, 5, 0], 'terrain 20 then armor 25');
    equal(pools(event(result, 'settlement').health.defender), [30, 0, 0], 'unused armor vanishes without healing');
    equal(tile.creature.health, 30, 'board persistent Health unchanged');
  });

  check('Adjacency adds 20 combat Attack but no permanent Attack', () => {
    const { s, tile } = landing({ space: 2, allies: [1, 3] }); const result = resolve(s);
    equal([result.record.fighters.invader.adjacencyAttack, result.record.fighters.invader.combatAttack, tile.creature.attack], [20, 60, 40], 'two friendly neighbors');
  });

  check('Movement capture vacates level 3 before preparation and keeps destination level 4', () => {
    const { s, tile, origin, card, committed } = moving();
    equal([origin.owner, origin.creature, origin.level, committed.battle.invader.adjacencyAttack], [null, null, 1, 0], 'vacancy precedes preparation');
    const result = resolve(s);
    equal([tile.owner, tile.level, result.record.deploymentCost, result.toll, cash(s), s.boardActionUsed], ['player', 4, 0, null, [200, 200], true], 'free level-4 capture with no toll');
    assert(tile.creature.instance === card, 'same moving creature');
  });

  check('Failed movement invasion returns a fresh creature and does not charge toll', () => {
    const { s, tile, origin, p, card } = moving({ attack: 20 }); const defender = tile.creature;
    const result = resolve(s);
    equal([result.outcome, result.returned, origin.level, origin.creature, tile.owner, defender.health, result.toll],
      ['retreat', 'hand', 1, null, 'rival', 10, null], 'defender holds; origin stays vacant');
    assert(tile.creature === defender && p.hand[0].cardId === MERC && p.hand[0].instanceId !== card.instanceId, 'defender stays and mover is fresh');
  });

  check('Full hand leaves all six slots intact and discards the fresh return', () => {
    const { s, p, card } = moving({ attack: 20, full: true }); const original = p.hand.slice();
    const result = resolve(s);
    assert(p.hand.length === 6 && p.hand.every((c, i) => c === original[i]), 'no displaced hand card');
    equal([result.returned, p.spent.length, p.spent[0].cardId, s.creatureDeaths.length], ['spent', 1, MERC, 0], 'fresh return is spent, not destroyed');
    assert(p.spent[0].instanceId !== card.instanceId, 'spent copy is new');
  });

  check('Rival capture reveals both costs once and waits for manual Continue', () => withSession({ rival: true }, h => {
    claim(h.s, 1, GOBLIN, 'player', 2);
    const armor = copy(ARMOR), sword = copy(SWORD);
    h.s.participants.player.hand.push(armor); h.s.participants.rival.hand.push(copy(MERC), sword);
    h.turn(); h.turn(); h.turn();
    equal([h.s.equipmentDecision.role, h.s.equipmentDecision.actor, cash(h.s), h.s.battleHistory.length],
      ['defender', 'player', [200, 160], 0], 'only public deployment cost before defender commits');
    assert(h.s.participants.rival.hand.includes(sword) && !h.dialog.querySelector('.combat-body').textContent.includes('Sword'), 'actual invader choice not exposed');
    h.click('Equip Chainmail');
    equal(cash(h.s), [190, 150], 'both costs applied at reveal');
    assert(h.dialog.querySelector('.combat-body').textContent.includes('Sword') && h.dialog.querySelector('.combat-body').textContent.includes('Chainmail'), 'both items are shown together');
    h.turn();
    const result = h.s.combatResult, before = snapshot(h.s);
    h.drain();
    equal([result.outcome, cash(h.s), h.s.participants.player.spent, h.s.participants.rival.spent],
      ['captured', [190, 150], [armor], [sword]], 'committed capture and exact single item spend');
    assert(h.dialog.open && h.find('Continue')?.classList.contains('combat-primary') && !h.turns.length, 'completed result stays open with no Rival work queued');
    equal(h.dialog.querySelector('.invader .persistent strong').textContent, '40 / 40', 'surviving invader Health remains visible');
    assert(h.dialog.querySelector('.combat-transcript').textContent.includes('Territory Settlement'), 'result retains battle breakdown');
    equal(snapshot(h.s), before, 'elapsed presentation timers do not acknowledge the result');
    h.click('Continue');
    assert(!h.dialog.open && !h.game.continueCombat(result), 'one dismissal closes the result');
    equal([cash(h.s), h.s.battleHistory.length, h.s.territories[1].owner, h.s.territories[1].creature.health, h.turns.length],
      [[190, 150], 1, 'rival', 40, 1], 'capture unchanged; one Rival callback queued');
    h.turn();
    equal(h.s.activeParticipant, 'player', 'Rival hands off after acknowledgment');
  }));

  check('Fast Rival waits for Continue before liquidating a landing toll', () => withSession({ rival: true, fastRival: true }, h => {
    const defender = claim(h.s, 1, RAT, 'player');
    const asset = claim(h.s, 3, RAT, 'rival');
    h.s.participants.rival.crystals = 0;
    h.s.participants.rival.hand.push(copy(RAT));
    const vest = copy(VEST);
    h.s.participants.player.hand.push(vest);
    h.turn(); h.turn(); h.turn();
    h.click('Equip Leather Vest'); h.turn();
    const result = h.s.combatResult, obligation = h.s.tollObligation, before = snapshot(h.s);
    equal([result.outcome, obligation.remaining, h.s.phase], ['defended', 20, PHASES.PENDING_DEBT], 'defender holds and freezes toll debt');
    assert(h.dialog.open && h.find('Continue') && !h.find('Skip to result') && !h.turns.length,
      'Fast Rival shows the result directly without scheduling dismissal or liquidation');
    assert(h.dialog.textContent.includes('Liquidation required') && !previewLiquidation(h.s, 'rival', 3).ok, 'debt is shown but locked');
    h.drain();
    equal(snapshot(h.s), before, 'no payment, asset sale, or turn handoff while reviewing');
    h.click('Continue');
    assert(!h.dialog.open && h.s.tollObligation === obligation && asset.owner === 'rival' && h.turns.length === 1, 'acknowledgment queues the existing liquidation');
    h.turn();
    equal([asset.owner, h.s.tollObligation.remaining, cash(h.s), h.s.activeParticipant, h.s.battleHistory.length,
      defender.creature.health, h.s.participants.player.spent], [null, 0, [220, 80], 'rival', 1, 10, [vest]],
      'one asset sale and toll payment before the normal handoff, with no repeated combat effects');
    h.turn();
    equal(h.s.activeParticipant, 'player', 'turn hands off only once debt is settled');
  }));

  check('Unaffordable toll freezes debt and Continue opens liquidation before bankruptcy', () => withSession({ space: 3 }, h => {
    claim(h.s, 5, RAT, 'player'); h.launch(RAT, OGRE, 5, 5); h.settle();
    const obligation = h.s.tollObligation;
    equal([obligation.amount, obligation.paid, obligation.remaining, h.s.boardActionUsed], [1280, 5, 1275, true], 'cash first, frozen shortfall and spent board action');
    assert(h.debt.hidden && !previewLiquidation(h.s, 'player', 5).ok, 'battle must be acknowledged first');
    h.click('Skip to result');
    assert(h.dialog.textContent.includes('Liquidation required'), 'result calls out liquidation');
    h.click('Continue');
    assert(!h.debt.hidden && !h.dialog.open && h.s.tollObligation === obligation && h.s.phase === PHASES.PENDING_DEBT && h.s.boardActionUsed, 'Continue opens existing debt interface without a requote');
    const field = h.debt.querySelector('select'); field.value = '5'; field.dispatchEvent(new Event('change'));
    h.debt.querySelector('#release-confirm').click();
    equal([h.s.tollObligation, h.s.participants.player.position, cash(h.s), h.s.activeParticipant], [null, 0, [200, 305], 'rival'], 'last asset releases then normal bankruptcy handoff');
  }));

  check('Duplicate confirmations, settlements and Continue do not replay effects', () => withSession({}, h => {
    const sword = copy(SWORD); h.s.participants.player.hand.push(sword);
    const tile = h.launch();
    const decision = h.s.equipmentDecision;
    h.click('Equip Sword');
    assert(!h.game.chooseEquipment(decision, sword.instanceId), 'stale equipment rejected');
    h.turn(); const encounter = h.s.combatEncounter; h.turn();
    const result = h.s.combatResult, before = snapshot(h.s);
    assert(!completeInvasion(h.s, encounter).ok, 'second settlement rejected');
    h.click('Skip to result'); h.click('Replay presentation'); h.drain();
    equal(snapshot(h.s), before, 'skip and replay do not commit gameplay');
    const next = h.find('Continue'); next.click(); next.click();
    assert(!h.game.continueCombat(result) && !acknowledgeCombat(h.s, result), 'second Continue rejected');
    equal([h.s.battleHistory.length, h.s.creatureDeaths.length, tile.owner, cash(h.s), h.s.boardActionUsed], [1, 1, 'player', [150, 200], true], 'one record, capture, cost and death');
  }));

  check('Restart invalidates equipment, presentation and post-combat debt', () => {
    for (const phase of ['equipment', 'animation', 'debt']) withSession({ space: 3 }, h => {
      claim(h.s, 5, RAT, 'player'); h.launch(RAT, OGRE, 5, 0);
      const decision = h.s.equipmentDecision;
      if (phase === 'equipment') h.click('Pass · 0 C'); // leave Rival's callback queued
      else h.settle();
      const result = h.s.combatResult, skip = h.find('Skip to result');
      if (phase === 'debt') { h.click('Skip to result'); h.click('Continue'); }
      const quote = phase === 'debt' ? h.game.previewRelease(5) : null;
      if (phase === 'debt') assert(quote?.ok && !h.debt.hidden, 'release preview exists before restart');
      h.game.start(); const before = snapshot(h.s);
      while (h.turns.length) h.turn();
      h.drain(); skip?.click();
      assert(!h.game.chooseEquipment(decision, null) && !h.game.continueCombat(result) && !h.game.confirmRelease(quote), `stale ${phase} controls rejected`);
      equal(snapshot(h.s), before, `old ${phase} callbacks cannot mutate the new match`);
      assert(!h.dialog.open && h.debt.hidden && !h.s.battleHistory.length, 'no stale overlay or record');
    });
  });

  check('Skip and full playback leave identical gameplay state', () => {
    function play(skip) {
      return withSession({ space: 3 }, h => {
        h.s.participants.player.hand.push(copy(ARMOR)); h.s.participants.rival.hand.push(copy(VEST));
        h.launch(MERC, OGRE, 2);
        h.settle('Equip Chainmail');
        const before = snapshot(h.s);
        if (skip) h.click('Skip to result');
        else {
          const { events } = h.s.combatResult.record;
          const strikeIndex = events.findIndex(event => event.type === 'strike');
          assert(strikeIndex >= 0, 'the battle recorded a strike');
          const step = `${strikeIndex + 1}/${events.length} `;
          while (!h.dialog.querySelector('.combat-step')?.textContent.startsWith(step)) h.frame();
          const actual = [...h.dialog.querySelectorAll('.defender progress')].map(bar => bar.value);
          equal(actual, pools(events[strikeIndex].health.defender), 'displayed bars match strike snapshot');
          h.drain();
        }
        assert(h.find('Continue') && h.dialog.querySelector('#combat-title').textContent === 'Defender Holds', 'same visible outcome');
        equal(snapshot(h.s), before, 'presentation makes no state changes');
        h.click('Continue'); h.drain();
        // Canonicalize generated IDs across runs while preserving repeated references to each ID.
        const ids = new Map();
        return JSON.stringify(h.s, (key, value) => {
          if (value === null || !(['instanceId', 'landingId', 'matchId'].includes(key) || key.endsWith('InstanceId') ||
            (key === 'id' && (typeof value === 'number' || value?.startsWith?.('toll-'))))) return value;
          if (!ids.has(value)) ids.set(value, ids.size + 1);
          return ids.get(value);
        });
      });
    }
    equal(play(true), play(false), 'same wallets, land, Health, hands, spent, debt, turn and action state');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Manual Play is separate and deferred.');
}).catch(fail);
