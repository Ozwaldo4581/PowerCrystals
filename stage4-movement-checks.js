import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { deriveEconomy } from './economy.js';
import { INVASION, applyPhysicalDamage } from './combat.js';
import { chooseTurnOrder, commitRoll, stepMovement, PHASES, previewTerritoryCommand, executeTerritoryCommand,
  commitEquipment, completeInvasion, acknowledgeCombat, canEndTurn, payLandingToll, commitInvasion,
  previewLiquidation, liquidateTerritory, createSession } from './pre-spell-fixtures.js';
import { chooseRivalMovementInvasion } from './rival-fixture-tools.js';
import { createCombatView } from './combat-view.js';
import { createTerritoryView } from './territory-view.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const copy = card => expandRecipe({ [card]: 1 })[0];
const move = (spaceId = 1, target = 2) => ({ kind: 'move', spaceId, target });
const wallet = s => [s.participants.player.crystals, s.participants.rival.crystals];
const logs = (s, kind) => s.log.filter(row => row.kind === kind).length;

function run({ cardsById }) {
  function claim(s, id, owner, { card = 'card_18', level = 1, ...stats } = {}) {
    const { attack, health, maxHealth } = cardsById[card];
    const creature = { attack, health, maxHealth, ...stats, instance: copy(card) };
    return Object.assign(s.territories[id], { owner, level, creature });
  }
  function roll(s, steps) {
    assert(commitRoll(s, s.activeParticipant, () => (steps - .5) / 6).ok, 'roll');
    while (s.movement) assert(stepMovement(s).ok, 'advance route');
  }
  function seed(s, { actor = 'player', level = 3, defenderLevel = 2 } = {}) {
    const origin = claim(s, 1, actor, { card: 'card_16', level, attack: 70, health: 13, maxHealth: 49, status: 'old' });
    origin.status = 'old land status';
    // Use an ordinary-initiative defender so these fixtures isolate movement and settlement.
    const destination = claim(s, 2, actor === 'player' ? 'rival' : 'player', {
      card: 'card_19', level: defenderLevel, attack: 50, health: 10, maxHealth: 10,
    });
    return { s, origin, destination, creature: origin.creature, p: s.participants[actor] };
  }
  function landed(options = {}) {
    const f = seed(createInitialState({ legacySingleSpellPhase: true }), options);
    chooseTurnOrder(f.s, () => options.actor === 'rival' ? .8 : 0);
    roll(f.s, options.steps ?? 1);
    return f;
  }
  function preview(s, command = move(), definitions = cardsById) {
    return previewTerritoryCommand(s, s.activeParticipant, command, definitions);
  }
  function commit(s, command = move()) {
    const committed = executeTerritoryCommand(s, s.activeParticipant, command, cardsById);
    assert(committed.ok && committed.battle?.kind === INVASION.MOVEMENT, 'movement invasion committed');
    return committed.battle;
  }
  function reveal(s, invaderItem = null, defenderItem = null) {
    const decision = s.equipmentDecision;
    assert(commitEquipment(s, decision.actor, decision, invaderItem, cardsById).ok, 'invader equipment');
    const next = s.equipmentDecision;
    const { encounter } = commitEquipment(s, next.actor, next, defenderItem, cardsById);
    assert(encounter, 'both choices revealed');
    return encounter;
  }
  function settle(s, encounter = reveal(s)) {
    assert(completeInvasion(s, encounter).ok, 'resolve shared combat');
    assert(!completeInvasion(s, encounter).ok, 'cannot settle twice');
    return s.combatResult;
  }
  function retreat() {
    const f = landed();
    Object.assign(f.creature, { attack: 4, health: 13 });
    f.destination.creature.attack = 2;
    return f;
  }
  function harness(samples, render = () => {}) {
    const queue = [];
    let state;
    const game = createSession({ cardsById, rng: () => samples.shift() ?? 0,
      schedule: fn => queue.push(fn), render(s) { state = s; render(s); } });
    game.start();
    return { game, queue, get state() { return state; }, next() { assert(queue.length, 'callback queued'); queue.shift()(); } };
  }

  check('A legal movement invasion spends exactly one board action', () => {
    const { s } = landed();
    assert(preview(s).ok && !s.boardActionUsed, 'preview is not commitment');
    commit(s);
    assert(s.boardActionUsed && !canEndTurn(s, 'player') && !preview(s).ok, 'busy and action spent');
    assert(acknowledgeCombat(s, settle(s)) && canEndTurn(s, 'player') && s.boardActionUsed, 'Continue does not restore action');
  });
  check('No summon payment or hand copy is required', () => {
    const { s, p, creature } = landed();
    p.crystals = 0;
    p.hand.push(copy(creature.instance.cardId));
    const hand = [...p.hand];
    assert(cardsById[creature.instance.cardId].costCrystals > 0, 'positive printed cost');
    equal([preview(s).cost, commit(s).cost, p.crystals, p.hand], [0, 0, 0, hand], 'free without consuming a hand copy');
  });
  check('The board-route tokens and arrival state remain unchanged', () => {
    const { s } = landed();
    const before = JSON.stringify(s.participants), arrival = s.lastLanding;
    commit(s); settle(s);
    equal(JSON.stringify(s.participants), before, 'positions, hands, checkpoints, laps and wallets unchanged in a free capture');
    assert(s.lastLanding === arrival && !logs(s, 'income'), 'no new arrivals or income');
  });
  check('Origin is vacant and level 1 before equipment or combat', () => {
    const { s, origin, destination, creature } = landed();
    claim(s, 5, 'player');
    const q = preview(s);
    equal([q.before.territories[1].value, q.after.participants.player.chains.Fire, q.after.territories[5].value], [600, 1, 100], 'projected origin loss and repriced chain');
    assert(commit(s).invader.instance === creature.instance, 'same physical mover');
    equal([origin.owner, origin.creature, origin.level, origin.status, origin.element, destination.owner, s.phase],
      [null, null, 1, undefined, 'Fire', 'rival', PHASES.EQUIPMENT], 'origin cleared; destination still defended and reserved');
    equal(deriveEconomy(s), q.after, 'committed economy matches vacancy preview');
  });
  check('Adjacency excludes the vacated origin, but includes the other friendly neighbor', () => {
    for (const bonus of [0, 10]) {
      const { s } = landed();
      if (bonus) claim(s, 3, 'player');
      equal([preview(s).battle.invader.adjacencyAttack, commit(s).invader.adjacencyAttack, reveal(s).invader.combatAttack], [bonus, bonus, 70 + bonus], 'same post-vacancy adjacency in preview and combat');
    }
  });
  check('Injured mover enters with its actual permanent statistics; only defender gets terrain protection', () => {
    const { s, destination } = landed();
    claim(s, 2, 'rival', { level: 2, card: 'card_158', health: 9 });
    destination.element = cardsById.card_158.element;
    claim(s, 1, 'player', { card: 'card_158', attack: 70, health: 13, maxHealth: 49 });
    s.territories[1].element = destination.element;
    commit(s);
    const { invader, defender } = reveal(s);
    equal([invader.permanentAttack, invader.exposedBaseHealth, invader.permanentMaxHealth, invader.terrainBonusHealth,
      defender.exposedBaseHealth, defender.terrainBonusHealth], [70, 13, 49, 0, 9, 20], 'persistent HP plus defender-only terrain');
  });
  check('Defensive creatures cannot invade by normal movement', () => {
    for (const card of ['card_72', 'card_189']) {
      const { s } = landed(); claim(s, 1, 'player', { card });
      assert(preview(s).reason.includes('Defensive') && !s.boardActionUsed, 'Defensive gate');
    }
  });
  check('Special spaces, jumps and forbidden enemy terrain are illegal', () => {
    const { s } = landed({ steps: 5 });
    claim(s, 5, 'player'); claim(s, 7, 'rival'); s.commandSpaces.push(5);
    assert(!preview(s, move(5, 6)).ok && !preview(s, move(5, 7)).ok, 'no checkpoint entry or jump');
    const defs = { ...cardsById, card_16: { ...cardsById.card_16, forbiddenTerrains: ['Water'] } };
    assert(preview(s, move(), defs).reason.includes('Water'), 'terrain checked for enemy-occupied site');
  });
  check('Capture preserves destination terrain, level, identity and permanent stats', () => {
    const { s, destination, creature, origin } = landed();
    commit(s);
    equal(settle(s).outcome, 'captured', 'win');
    equal([destination.owner, destination.level, destination.element, destination.creature.attack,
      destination.creature.health, destination.creature.maxHealth, destination.creature.status, origin.level],
      ['player', 2, 'Water', 70, 13, 49, undefined, 1], 'correct stats and both levels');
    assert(destination.creature.instance === creature.instance && s.creatureDeaths.length === 1, 'mover kept; only defender destroyed');
  });
  check('A defeated mover never reoccupies its origin', () => {
    const { s, origin, destination, creature } = retreat();
    destination.creature.attack = 99;
    commit(s);
    equal([settle(s).outcome, origin.owner, origin.creature, origin.level, destination.owner, destination.creature.health], ['defended', null, null, 1, 'rival', 6], 'hold with injuries');
    assert(s.creatureDeaths[0].instance === creature.instance && s.creatureDeaths[0].originId === 1, 'exact mover death recorded');
  });
  check('A surviving retreat creates a fresh printed card, not a death', () => {
    const { s, p, creature, origin, destination } = retreat();
    commit(s);
    equal([settle(s).outcome, origin.creature, destination.creature.health, s.creatureDeaths.length], ['retreat', null, 6, 0], 'persistent defender injury and no destruction');
    const returned = p.hand[0];
    assert(returned.cardId === creature.instance.cardId && returned.instanceId !== creature.instance.instanceId, 'new copy from same definition');
    equal([Object.keys(returned).sort(), cardsById[returned.cardId].attack, cardsById[returned.cardId].health], [['cardId', 'instanceId'], 40, 40], 'no deployed modifiers in hand');
  });
  check('Retreat to a six-card hand sends the fresh card to spent', () => {
    const { s, p, creature } = retreat();
    p.hand.push(...Array.from({ length: 6 }, () => copy('card_18')));
    commit(s);
    equal([settle(s).returned, p.hand.length, p.spent.length, s.creatureDeaths.length], ['spent', 6, 1, 0], 'no overflow or death');
    assert(p.spent[0].cardId === creature.instance.cardId && p.spent[0] !== creature.instance, 'fresh spent copy');
  });
  check('Movement invasion never creates a landing toll on a defending hold', () => {
    const { s } = retreat(); const cash = wallet(s);
    commit(s);
    equal([settle(s).toll, s.tollObligation, wallet(s), logs(s, 'toll')], [null, null, cash, 0], 'no additional payment');
  });
  check('Moving into the token’s previously paid enemy landing does not charge twice', () => {
    const { s, creature, destination, p } = landed({ steps: 2 });
    assert(!preview(s).ok && payLandingToll(s, 'player', s.lastLanding).ok, 'mandatory landing decision resolved first');
    const paid = s.tollObligation, cash = wallet(s);
    creature.attack = 4; destination.creature.attack = 2;
    commit(s);
    equal([settle(s).outcome, s.combatResult.toll, p.position, wallet(s), logs(s, 'toll')], ['retreat', null, 2, cash, 1], 'same territory, no second toll');
    assert(s.tollObligation === paid && paid.status === 'paid', 'original frozen record preserved');
  });
  check('Canceling the preview leaves the board, wallet and action unchanged', () => {
    const h = harness([0, 0]); seed(h.state); h.state.participants.player.hand.push(copy('card_288'));
    assert(h.game.roll(), 'roll'); h.next(); h.game.inspect(1);
    const before = JSON.stringify(h.state);
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="territory-title"></h2><select id="command-kind"><option value="improve">Improve</option><option value="move">Move</option></select><label id="target-label"></label><select id="command-target"></select><div id="command-preview"></div><button id="command-confirm">Confirm</button><button id="command-cancel">Cancel</button>';
    document.body.append(dialog);
    try {
      const view = createTerritoryView(dialog, h.game, cardsById, document.createElement('div'));
      view.open(h.state, 1);
      const picker = dialog.querySelector('#command-kind'); picker.value = 'move'; picker.dispatchEvent(new Event('change'));
      const text = dialog.querySelector('#command-preview').textContent;
      for (const phrase of ['Level 3', 'Level 2', '400 C → 0 C', 'ATK 70', 'HP 13/49', 'Sword (10 C)', 'Chains after vacating', 'no printed summon cost', 'even if the invasion fails']) {
        assert(text.includes(phrase), `preview shows ${phrase}`);
      }
      dialog.querySelector('#command-cancel').click();
      assert(!dialog.open, 'preview closed');
      equal(JSON.stringify(h.state), before, 'preview and cancel are atomic');
      const quote = h.game.previewCommand(move()); h.game.cancelCommand();
      assert(!h.game.confirmCommand(quote), 'canceled quote cannot commit');
    } finally { dialog.remove(); }
  });
  check('Rival respects the same eligibility, action limit, restrictions and origin loss', () => {
    const { s, origin } = landed({ actor: 'rival', level: 1 });
    equal(chooseRivalMovementInvasion(s, cardsById), move(), 'profitable capture selected');
    origin.level = 4;
    equal(chooseRivalMovementInvasion(s, cardsById), undefined, 'no loss-making invasion');
    origin.level = 1;
    for (const [key, value] of [['commandSpaces', []], ['boardActionUsed', true], ['tollObligation', { status: 'pending' }]]) {
      const before = s[key]; s[key] = value;
      equal(chooseRivalMovementInvasion(s, cardsById), undefined, `${key} prevents movement`); s[key] = before;
    }
    origin.creature.attack = 25;
    s.participants.player.hand.push(copy('card_261'));
    const sword = copy('card_288'); s.participants.rival.hand.push(sword);
    s.participants.rival.crystals = 9;
    equal(chooseRivalMovementInvasion(s, cardsById), undefined, 'public armor risk and unaffordable Sword deter invasion');
    s.participants.rival.crystals = 10;
    equal(chooseRivalMovementInvasion(s, cardsById), move(), 'affordable Sword makes capture profitable');
    claim(s, 1, 'rival', { card: 'card_189' });
    equal(chooseRivalMovementInvasion(s, cardsById), undefined, 'Defensive Rival origin blocked');
  });
  check('A Rival movement invasion pauses for human equipment and waits for Continue', () => {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="combat-title" tabindex="-1"></h2><div class="combat-body"></div><footer class="combat-controls"></footer>';
    document.body.append(dialog);
    try {
      let view;
      const h = harness([.8, 0], s => view?.render(s)); view = createCombatView(dialog, h.game, cardsById);
      const { s } = seed(h.state, { actor: 'rival', level: 1 });
      const armor = copy('card_261'); s.participants.player.hand.push(armor);
      h.next(); h.next(); h.next(); h.next();
      equal([s.activeParticipant, s.equipmentDecision?.battle.kind, s.equipmentDecision?.actor, h.queue.length],
        ['rival', INVASION.MOVEMENT, 'player', 0], 'human choice pauses Rival');
      assert(dialog.open && dialog.querySelector('h2').textContent === 'Defend your territory', 'shared defense dialog');
      [...dialog.querySelectorAll('button')].find(b => b.textContent === 'Equip Chainmail').click();
      assert(s.combatEncounter.defender.equipment.instance === armor, 'human equips exact copy');
      h.next();
      assert(s.combatResult && s.activeParticipant === 'rival' && !h.queue.length, 'result waits');
      assert(h.game.continueCombat(s.combatResult) && s.activeParticipant === 'player', 'Rival finishes exactly after acknowledgement');
    } finally { dialog.remove(); }
  });
  check('Restart invalidates movement preview, equipment selections and queued combat work', () => {
    for (const phase of ['preview', 'invader', 'rival defender', 'reveal']) {
      const h = harness([0, 0, 0]); seed(h.state);
      assert(h.game.roll(), 'roll'); h.next(); h.game.inspect(1);
      const quote = h.game.previewCommand(move());
      if (phase !== 'preview') assert(h.game.confirmCommand(quote), 'invasion confirmed');
      if (['rival defender', 'reveal'].includes(phase)) assert(h.game.chooseEquipment(h.state.equipmentDecision, null), 'human locks Pass');
      if (phase === 'reveal') h.next();
      const pending = h.state.equipmentDecision;
      h.game.start();
      const before = JSON.stringify(h.state);
      assert(!h.game.confirmCommand(quote) && !h.game.chooseEquipment(pending, null), 'stale controls rejected');
      while (h.queue.length) h.next();
      equal(JSON.stringify(h.state), before, 'old callbacks cannot affect new match');
    }
  });
  check('Landing invasions still calculate the settled defending chain toll once', () => {
    const { s } = landed({ steps: 2 }); claim(s, 7, 'rival');
    const hand = s.participants.player.hand; hand.push(copy('card_18'));
    const result = commitInvasion(s, 'player', s.lastLanding, hand[0].instanceId, cardsById);
    assert(result.ok && result.battle.kind === INVASION.LANDING, 'explicit landing encounter');
    const armor = copy('card_261'); s.participants.rival.hand.push(armor);
    const e = reveal(s, null, armor.instanceId);
    const out = settle(s, e);
    equal([out.outcome, out.toll, s.tollObligation.status, logs(s, 'toll')], ['defended', 90, 'paid', 1], 'level-2 two-land Water chain');
  });
  check('Movement mutual defeat vacates both territories and records only actual deaths', () => {
    const { s, origin, destination } = landed();
    commit(s);
    const e = reveal(s);
    for (const fighter of [e.invader, e.defender]) applyPhysicalDamage(fighter, 999);
    equal([settle(s, e).outcome, s.creatureDeaths.length, s.combatResult.toll], ['vacant', 2, null], 'shared mutual defeat settlement');
    equal([origin.owner, origin.level, origin.element, destination.owner, destination.level, destination.element],
      [null, 1, 'Fire', null, 1, 'Water'], 'both origins retain terrain at level 1');
  });
  check('Movement uses the same traversal and special landing access rules', () => {
    for (const start of [23, 5, 17]) for (const steps of [1, 2]) {
      const s = createInitialState(); claim(s, 10, 'player'); claim(s, 11, 'rival');
      chooseTurnOrder(s, () => 0); s.participants.player.position = start; roll(s, steps);
      equal(preview(s, move(10, 11)).ok, steps === 1, 'special landing only, not pass-through');
    }
  });
  check('Failed landing invasion keeps the toll frozen through liquidation and bankruptcy', () => {
    const { s, p } = landed({ steps: 2, defenderLevel: 5 });
    claim(s, 5, 'player'); claim(s, 7, 'rival');
    p.crystals = 0;
    const rat = copy('card_18'); p.hand.push(rat);
    assert(commitInvasion(s, 'player', s.lastLanding, rat.instanceId, cardsById).ok, 'zero-cost landing invasion');
    s.participants.rival.hand.push(copy('card_261'));
    const armor = s.participants.rival.hand.at(-1);
    const result = settle(s, reveal(s, null, armor.instanceId));
    equal([result.toll, s.phase, s.boardActionUsed], [1920, PHASES.PENDING_DEBT, true], 'landing debt frozen after combat');
    assert(acknowledgeCombat(s, result), 'continue to debt');
    const quote = previewLiquidation(s, 'player', 1);
    assert(liquidateTerritory(s, 'player', quote).ok, 'first release');
    equal([s.tollObligation.amount, s.tollObligation.paid, s.boardActionUsed], [1920, 600, true], 'origin release changes own chain but not frozen toll or action');
    const last = previewLiquidation(s, 'player', 5);
    assert(liquidateTerritory(s, 'player', last).turnEnded && !liquidateTerritory(s, 'player', last).ok, 'bankruptcy ends turn once');
    equal([p.position, p.crystals, s.activeParticipant, s.tollObligation], [0, 200, 'rival', null], 'recovery at Base and normal handoff');
  });
  check('Movement equipment stays concealed, affordable and in one live zone', () => {
    const { s, p, creature } = landed();
    const rival = s.participants.rival;
    const sword = copy('card_288'), armor = copy('card_261');
    p.crystals = 9; p.hand.push(sword); rival.hand.push(armor);
    commit(s);
    const first = s.equipmentDecision;
    assert(!commitEquipment(s, 'player', first, sword.instanceId, cardsById).ok, 'cannot equip into debt');
    p.crystals = 10; // Fixture grants exact funds before either choice is sealed.
    assert(commitEquipment(s, 'player', first, sword.instanceId, cardsById).ok, 'Sword choice locked');
    equal([wallet(s), p.hand, rival.hand, s.combatEncounter], [[10, 200], [sword], [armor], null], 'no public loadout, wallet or hand changes before second choice');
    const { encounter } = commitEquipment(s, 'rival', s.equipmentDecision, armor.instanceId, cardsById);
    assert(encounter?.invader.equipment.instance === sword && encounter?.defender.equipment.instance === armor, 'exact items occupy combat slots');
    equal([wallet(s), p.hand, rival.hand, p.spent, rival.spent], [[0, 190], [], [], [], []], 'at reveal, items are no longer in hand and costs are charged once');
    const result = settle(s, encounter);
    assert(result.outcome === 'captured' && s.territories[2].creature.instance === creature.instance && !s.combatEncounter, 'mover transferred from combat to territory');
    equal([p.spent, rival.spent, s.creatureDeaths.length, s.tollObligation], [[sword], [armor], 1, null], 'items spent separately from deaths; no debt');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('The live 1280×720 checklist is separate.');
}).catch(fail);
