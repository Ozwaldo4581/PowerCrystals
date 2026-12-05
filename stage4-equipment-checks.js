import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { PHASES, chooseTurnOrder, commitRoll, stepMovement, commitInvasion, commitEquipment,
  completeInvasion, canRoll, canEndTurn, checkCommandSite, createSession } from './pre-spell-fixtures.js';
import { chooseRivalEquipment } from './rival-fixture-tools.js';
import { createCombatView } from './combat-view.js';
import { createHandsView } from './hands-view.js';
import { renderStatus } from './ui.js';
import { createCheckReport } from './check-report.js';

const { check, assert, equal, finish, fail } = createCheckReport({ lettered: true });
const copy = id => expandRecipe({ [id]: 1 })[0];
const give = (s, actor, cardId) => {
  const item = copy(cardId);
  s.participants[actor].hand.push(item);
  return item;
};
const wallets = s => [s.participants.player.crystals, s.participants.rival.crystals];

function run({ cardsById }) {
  function claim(s, space, id, owner, level = 1, health) {
    const def = cardsById[id];
    const creature = { instance: copy(id), attack: def.attack, health: health ?? def.health, maxHealth: def.maxHealth };
    return Object.assign(s.territories[space], { owner, level, creature });
  }

  function battle({ invader = 'card_16', defender = 'card_161', space = 1, level = 1, health, attack, cash = 200 } = {}) {
    const defs = attack === undefined ? cardsById : { ...cardsById, [invader]: { ...cardsById[invader], attack } };
    const s = createInitialState();
    const tile = claim(s, space, defender, 'rival', level, health);
    const creature = give(s, 'player', invader);
    s.participants.player.crystals = cash;
    chooseTurnOrder(s, () => 0);
    assert(commitRoll(s, 'player', () => (space - .5) / 6).ok, 'roll committed');
    while (s.movement) assert(stepMovement(s).ok, 'movement advanced');
    const invasion = commitInvasion(s, 'player', s.lastLanding, creature.instanceId, defs);
    assert(invasion.ok, 'invasion committed');
    return { s, tile, defs, battle: invasion.battle };
  }

  const submit = (f, actor, item, decision = f.s.equipmentDecision) =>
    commitEquipment(f.s, actor, decision, item?.instanceId ?? null, f.defs);
  function reveal(f, invader = null, defender = null) {
    assert(submit(f, 'player', invader).ok, 'invader commits');
    const result = submit(f, 'rival', defender);
    assert(result.ok && result.encounter, 'defender commits and both reveal');
    return result.encounter;
  }
  function settle(f, encounter) {
    assert(completeInvasion(f.s, encounter).ok, 'battle settles');
    return f.s.combatResult;
  }

  function startSession(samples, dialog) {
    const queue = [];
    let state, view;
    const game = createSession({ cardsById, rng: () => samples.shift() ?? 0,
      schedule: fn => queue.push(fn), render(s) { state = s; view?.render(s); } });
    if (dialog) view = createCombatView(dialog, game, cardsById);
    game.start();
    return { game, get state() { return state; }, queue, next() { assert(queue.length, 'scheduled action exists'); queue.shift()(); } };
  }

  function rivalAttack(dialog, seed = () => {}) {
    const h = startSession([.8, 0], dialog);
    claim(h.state, 1, 'card_18', 'player');
    give(h.state, 'rival', 'card_18');
    seed(h.state);
    h.next(); h.next();
    return h;
  }

  function handSnapshot(s, view, hands, status) {
    const markup = Object.values(s.participants).map(p => {
      view.show({ ...p, remaining: p.drawPile.length }, cardsById, s.selectedInstanceId, () => {}, new Set());
      return hands.innerHTML;
    });
    renderStatus(status, s);
    return [...markup, status.innerHTML];
  }

  check('Both sides can pass in order; no equipment is applied or spent', () => {
    const f = battle(); const { s } = f;
    equal(s.phase, PHASES.EQUIPMENT, 'equipment phase starts after invasion');
    assert(!submit(f, 'rival', null).ok && !completeInvasion(s, f.battle).ok, 'no out-of-order selection or early combat');
    const before = wallets(s);
    const e = reveal(f);
    equal([e.invader.equipment, e.defender.equipment, wallets(s)], [null, null, before], 'both passes are free');
    settle(f, e);
    equal([s.participants.player.spent, s.participants.rival.spent], [[], []], 'nothing spent when both pass');
  });

  for (const [id, name, category, cost, atk, hp] of [
    ['card_288', 'Sword', 'Weapon', 10, 30, 0], ['card_289', 'Iron Mace', 'Weapon', 0, 20, 0],
    ['card_261', 'Chainmail', 'Armor', 10, 0, 30], ['card_286', 'Leather Vest', 'Armor', 0, 0, 20],
  ]) check(`${name} has the printed category, cost and temporary bonus`, () => {
    const f = battle();
    const item = give(f.s, 'player', id);
    const before = f.s.participants.player.crystals;
    const fighter = reveal(f, item).invader;
    assert(fighter.equipment?.instance === item, 'exact item instance occupies the slot');
    equal([cardsById[id].name, cardsById[id].itemType, before - f.s.participants.player.crystals,
      fighter.equipmentAttack, fighter.combatAttack, fighter.temporaryBonusHealth],
    [name, category, cost, atk, 40 + atk, hp], 'printed values applied once');
  });

  check('Treefolk cannot choose Sword or Iron Mace', () => {
    const f = battle({ invader: 'card_193' });
    for (const id of ['card_288', 'card_289']) {
      const result = submit(f, 'player', give(f.s, 'player', id));
      assert(!result.ok && result.reason.includes('Forbidden equipment category: Weapon'), 'Weapon blocked');
    }
  });

  check('Living Flame, Smoke Elemental and Stone Wall cannot choose either Armor', () => {
    for (const defender of ['card_72', 'card_79', 'card_189']) {
      const f = battle({ defender });
      assert(submit(f, 'player', null).ok, 'invader passes');
      for (const id of ['card_261', 'card_286']) {
        const result = submit(f, 'rival', give(f.s, 'rival', id));
        assert(!result.ok && result.reason.includes('Forbidden equipment category: Armor'), 'Armor blocked');
      }
    }
  });

  check('Mercenary cannot equip creatures or spells', () => {
    const f = battle();
    for (const id of ['card_18', 'card_347']) {
      const result = submit(f, 'player', give(f.s, 'player', id));
      assert(!result.ok && result.reason.includes('Wrong card type'), `${cardsById[id].name}: wrong card type`);
    }
  });

  check('A committed slot cannot be used again, changed or passed afterward', () => {
    const f = battle(); const first = f.s.equipmentDecision;
    const mace = give(f.s, 'player', 'card_289'), sword = give(f.s, 'player', 'card_288');
    assert(submit(f, 'player', mace, first).ok, 'first item accepted');
    assert(!submit(f, 'player', sword, first).ok && !submit(f, 'player', null).ok, 'cannot overwrite commitment');
    assert(submit(f, 'rival', null).encounter?.invader.equipment.instance === mace, 'original selection revealed');
  });

  check('Only affordable cards in the choosing participant’s hand can be committed', () => {
    const f = battle({ cash: 49 });
    const sword = give(f.s, 'player', 'card_288');
    const enemyItem = give(f.s, 'rival', 'card_289');
    const before = JSON.stringify(f.s);
    assert(submit(f, 'player', sword).reason.includes('Insufficient crystals'), '9 crystals cannot pay 10');
    assert(submit(f, 'player', enemyItem).reason.includes('your own hand'), 'opponent’s item unavailable');
    equal(JSON.stringify(f.s), before, 'failed choices are atomic');
  });

  check('Public hand cards, counts, highlights and wallet displays stay unchanged before reveal', () => {
    const f = battle(); const sword = give(f.s, 'player', 'card_288');
    const armor = give(f.s, 'rival', 'card_261');
    const hands = document.createElement('div'), status = document.createElement('div');
    hands.innerHTML = '<header><h3 id="hands-title"></h3><span class="hand-count"></span></header>';
    const view = createHandsView(hands, document.createElement('div'));
    const snapshot = () => handSnapshot(f.s, view, hands, status);
    const before = snapshot();
    assert(!f.s.participants.player.hand.some(c => c.cardId === 'card_16') && wallets(f.s)[0] === 160, 'summon changes already public');
    assert(submit(f, 'player', sword).ok, 'first choice sealed');
    equal(snapshot(), before, 'both public displays identical after first commitment');
    equal([f.s.combatEncounter, f.s.equipmentDecision.battle.invader.equipment, f.s.equipmentDecision.battle.invader.combatAttack],
      [null, undefined, undefined], 'public matchup has no loadout or adjusted stats');
    assert(submit(f, 'rival', armor).ok, 'second choice reveals both');
    equal([wallets(f.s), f.s.participants.player.hand.length, f.s.participants.rival.hand.length], [[150, 190], 0, 0], 'both costs and removals now public');
    assert(JSON.stringify(snapshot()) !== JSON.stringify(before), 'public displays reflect reveal');
  });

  check('Rival pauses for a human defender who can inspect and choose armor', () => {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = '<h2 id="combat-title" tabindex="-1"></h2><div class="combat-body"></div><footer class="combat-controls"></footer>';
    document.body.append(dialog);
    try {
      let armor, rock;
      const h = rivalAttack(dialog, s => {
        armor = give(s, 'player', 'card_261');
        rock = give(s, 'rival', 'card_308');
        give(s, 'rival', 'card_289'); // Free Mace can kill the Rat even with its public Chainmail.
      });
      assert(h.state.equipmentDecision.actor === 'rival', 'Rival chooses first');
      h.next();
      const { state: s } = h;
      equal([s.activeParticipant, s.equipmentDecision.role, s.equipmentDecision.actor, h.queue.length], ['rival', 'defender', 'player', 0], 'no automatic progression during human decision');
      assert(!canRoll(s, 'player') && !canEndTurn(s, 'rival') && !checkCommandSite(s, 'player', 1).ok, 'unrelated actions locked');
      assert(dialog.open && dialog.querySelector('h2').textContent === 'Defend your territory', 'human defensive panel shown');
      const details = dialog.querySelector('.equipment-option details'); details.open = true;
      assert(details.textContent.includes('Health+30'), 'printed rules inspectable');
      assert(!dialog.querySelector('.combat-body').textContent.includes('Rock'), 'Rival choice not exposed by defense panel');
      const equip = Array.from(dialog.querySelectorAll('button')).find(b => b.textContent === 'Equip Chainmail');
      assert(equip && !equip.disabled, 'human has a legal Equip button');
      equip.click();
      assert(s.combatEncounter?.defender.equipment.instance === armor, 'selected item is equipped');
      assert(s.participants.rival.hand.includes(rock), 'Rival passes when Rock would not improve the outcome');
      h.next();
      assert(s.combatResult && h.queue.length === 0, 'result waits for Continue');
      assert(h.game.continueCombat(s.combatResult), 'acknowledge result'); h.next();
      equal(s.activeParticipant, 'player', 'Rival ends after result');
    } finally { dialog.remove(); }
  });

  check('Rival uses unchanged public information and skips paid equipment equivalent to Pass', () => {
    for (const firstChoice of [null, 'card_288']) {
      const f = battle(); const s = f.s;
      const sword = give(s, 'player', 'card_288'), armor = give(s, 'rival', 'card_261');
      const publicParticipants = () => Object.fromEntries(Object.entries(s.participants)
        .map(([id, p]) => [id, { hand: [...p.hand], crystals: p.crystals }]));
      const before = publicParticipants();
      assert(submit(f, 'player', firstChoice ? sword : null).ok, 'fixture’s private choice sealed');
      equal(publicParticipants(), before, 'AI inputs unchanged');
      equal(chooseRivalEquipment(s, f.battle, 'defender', cardsById), armor.instanceId, 'Rival sees the same useful option regardless of human commitment');
    }
    const f = battle({ defender: 'card_19' });
    give(f.s, 'player', 'card_288');
    equal(chooseRivalEquipment(f.s, f.battle, 'invader', cardsById), null, 'Pass preferred when paid Attack changes no outcome');
  });

  check('Each equipped instance goes to spent once for capture, defense and retreat', () => {
    for (const [invader, defender, itemA, itemB, outcome] of [
      ['card_16', 'card_18', 'card_288', 'card_261', 'captured'],
      ['card_18', 'card_16', 'card_289', 'card_261', 'defended'],
      ['card_16', 'card_161', 'card_286', 'card_286', 'retreat'],
    ]) {
      const f = battle({ invader, defender });
      const a = give(f.s, 'player', itemA), b = give(f.s, 'rival', itemB);
      const e = reveal(f, a, b);
      for (const actor of Object.values(f.s.participants)) equal(actor.spent.length, 0, 'not spent before resolution');
      equal(settle(f, e).outcome, outcome, 'expected settlement');
      for (const [actor, item] of [['player', a], ['rival', b]]) {
        const p = f.s.participants[actor];
        assert(p.spent.length === 1 && p.spent[0] === item && !p.hand.includes(item) && !p.drawPile.includes(item), 'exact copy spent once');
      }
    }
  });

  check('Unused Chainmail does not heal an injured 20/40 creature', () => {
    const f = battle({ health: 20, attack: 0 }); const item = give(f.s, 'rival', 'card_261');
    const result = settle(f, reveal(f, null, item));
    equal([result.fight.defender.temporaryBonusHealth, f.tile.creature.health, f.tile.creature.maxHealth], [30, 20, 40], 'unused buffer leaves injuries intact');
  });

  check('40 damage to B20 and T30 leaves 10 persistent Health', () => {
    const f = battle({ health: 20 });
    const result = settle(f, reveal(f, null, give(f.s, 'rival', 'card_261')));
    equal(result.fight.strikes[0].damage, { terrainBonusHealth: 0, temporaryBonusHealth: 30, exposedBaseHealth: 10 }, 'equipment absorbs before base');
    equal([f.tile.creature.health, f.tile.creature.maxHealth], [10, 40], 'survives at 10/40');
  });

  check('45 damage to B30, T30 and L20 leaves B30, T5 and L0', () => {
    const f = battle({ space: 3, defender: 'card_158', health: 30, level: 2, attack: 45 });
    const e = reveal(f, null, give(f.s, 'rival', 'card_261'));
    equal([e.defender.exposedBaseHealth, e.defender.temporaryBonusHealth, e.defender.terrainBonusHealth], [30, 30, 20], 'starts with 80 combat Health');
    const { defender } = settle(f, e).fight;
    equal([defender.exposedBaseHealth, defender.temporaryBonusHealth, defender.terrainBonusHealth, f.tile.creature.health], [30, 5, 0, 30], 'terrain first, armor second, no base damage');
  });

  check('Equipment does not promote Attack or Max Health to permanent stats', () => {
    const f = battle({ defender: 'card_18' });
    const e = reveal(f, give(f.s, 'player', 'card_288'), give(f.s, 'rival', 'card_261'));
    equal([e.invader.combatAttack, e.invader.permanentAttack, e.defender.temporaryBonusHealth, e.defender.permanentMaxHealth], [70, 40, 30, 10], 'separate runtime stats');
    equal(settle(f, e).outcome, 'captured', 'armed invader captures');
    equal([f.tile.creature.attack, f.tile.creature.maxHealth], [40, 40], 'territory retains printed permanent stats');
  });

  check('Repeated confirmations do not duplicate reveal, charges, removal or settlement', () => {
    const f = battle({ defender: 'card_18' });
    const sword = give(f.s, 'player', 'card_288'), twin = give(f.s, 'player', 'card_288');
    assert(submit(f, 'player', sword).ok, 'lock first physical copy');
    const decision = f.s.equipmentDecision;
    const { encounter } = submit(f, 'rival', null, decision);
    assert(encounter && !submit(f, 'rival', null, decision).ok, 'no second reveal');
    settle(f, encounter);
    assert(!completeInvasion(f.s, encounter).ok, 'cannot resolve twice');
    equal([wallets(f.s), f.s.participants.player.hand, f.s.participants.player.spent, f.s.creatureDeaths.length], [[150, 200], [twin], [sword], 1], 'payment and settlement once');
  });

  check('Restart rejects both stale equipment prompts and queued Rival choices', () => {
    for (const step of ['rival invader', 'human defender', 'human invader', 'rival defender']) {
      const humanInvades = step === 'human invader' || step === 'rival defender';
      const h = humanInvades ? startSession([0, 0]) : rivalAttack();
      if (humanInvades) {
        claim(h.state, 1, 'card_18', 'rival'); const invader = give(h.state, 'player', 'card_18');
        assert(h.game.roll(), 'human rolls'); h.next();
        assert(h.game.confirmInvasion(h.game.previewInvasion(invader.instanceId)), 'human invades');
        if (step === 'rival defender') assert(h.game.chooseEquipment(h.state.equipmentDecision, null), 'human seals pass');
      } else if (step === 'human defender') h.next();
      const stale = h.state.equipmentDecision;
      assert(stale, 'selection pending before restart');
      h.game.start();
      const before = JSON.stringify(h.state);
      assert(!h.game.chooseEquipment(stale, null), 'old decision cannot commit');
      while (h.queue.length) h.next();
      equal(JSON.stringify(h.state), before, 'queued work cannot affect the restarted match');
    }
  });

  check('A defending hold charges one toll and Rival settles mandatory debt before resuming', () => {
    let vest;
    const h = rivalAttack(undefined, s => {
      s.participants.rival.crystals = 0;
      claim(s, 3, 'card_18', 'rival');
      vest = give(s, 'player', 'card_286');
    });
    const s = h.state;
    h.next();
    assert(h.game.chooseEquipment(s.equipmentDecision, vest.instanceId), 'human chooses defensive buffer'); h.next();
    const result = s.combatResult;
    equal([result.outcome, result.toll, s.phase, s.tollObligation.remaining, s.activeParticipant, s.boardActionUsed],
      ['defended', 20, PHASES.PENDING_DEBT, 20, 'rival', true], 'hold creates normal toll debt');
    assert(h.game.continueCombat(result) && !h.game.continueCombat(result), 'one Continue');
    h.next();
    equal([s.territories[3].owner, s.tollObligation.remaining, s.activeParticipant, s.boardActionUsed, s.log.filter(row => row.kind === 'toll').length],
      [null, 0, 'rival', true, 1], 'Rival settles once without regaining action');
    h.next();
    equal(s.activeParticipant, 'player', 'normal turn handoff only after settlement');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Live Play checks are separate.');
}).catch(fail);
