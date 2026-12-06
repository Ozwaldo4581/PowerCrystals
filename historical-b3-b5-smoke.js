import { createCheckReport } from './check-report.js';
import { createCombatView } from './combat-view.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { button, copy, select, smokeFixture } from './production-smoke-fixture.js';
import { pickRivalCombatChoice } from './rival-evaluator.js';
import { rivalPublicState } from './rival-public.js';
import { acknowledgeCombat, chooseTurnOrder, commitCombatChoice, commitEquipment, commitInvasion, commitRoll, completeInvasion,
  passSpell, stepMovement } from './rules.js';
import { applyStatus, makeStatus } from './shared-status.js';
import { deriveShareMarket } from './shares.js';
import { createInitialState } from './state.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function run(cardsById, markup) {
  // Use exact original loadouts where a historical interaction requires a particular commitment.
  function battle({ invaderId, defenderId, defenderStats, defenderStatus, terrain, invaderItem, defenderItem,
    invaderShares, defenderShares, invaderActor = 'player' }, test) {
    const state = createInitialState();
    const tile = state.territories[1];
    const defender = cardsById[defenderId];
    const defenderActor = invaderActor === 'player' ? 'rival' : 'player';
    const { player } = state.participants;
    const invading = state.participants[invaderActor];
    const defending = state.participants[defenderActor];
    Object.assign(invading.shares, invaderShares);
    Object.assign(defending.shares, defenderShares);
    Object.assign(tile, { owner: defenderActor, element: terrain ?? tile.element, creature: {
      instance: copy(defenderId), attack: defender.attack, health: defender.health, maxHealth: defender.maxHealth, ...defenderStats,
    } });
    if (['card_209', 'card_218', 'card_226'].includes(invaderId)) Object.assign(state.territories[4], { owner: invaderActor, element: 'Air', creature: {
      instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40,
    } });
    if (invaderId === 'card_175') Object.assign(state.territories[3], { owner: invaderActor, creature: {
      instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40,
    } });
    if (invaderId === 'card_248') for (const id of [5, 7]) Object.assign(state.territories[id], { owner: invaderActor, creature: {
      instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40,
    } });
    const invader = copy(invaderId);
    const discards = Array.from({ length: cardsById[invaderId].summonRequirements?.discardCount ?? 0 }, () => copy('card_19'));
    const equipment = { invader: invaderItem && copy(invaderItem), defender: defenderItem && copy(defenderItem) };
    invading.hand.push(invader, ...discards);
    if (equipment.invader) invading.hand.push(equipment.invader);
    if (equipment.defender) defending.hand.push(equipment.defender);
    chooseTurnOrder(state, () => invaderActor === 'player' ? 0 : 0.75);
    if (defenderStatus) tile.status = makeStatus(...defenderStatus, 1, invaderActor, state);
    assert(passSpell(state, invaderActor).ok && commitRoll(state, invaderActor, () => 0).ok && stepMovement(state).ok, 'land on the defender');

    const dialog = document.importNode(markup.getElementById('combat-dialog'), true);
    const frames = [];
    const rng = () => 0;
    const choose = (actor, decisionId, optionId) => {
      assert(commitCombatChoice(state, actor, decisionId, optionId).ok, 'commit the combat choice');
      view.render(state);
      return true;
    };
    const view = createCombatView(dialog, {
      chooseCombatOption: (decisionId, optionId) => choose('player', decisionId, optionId),
      continueCombat(result) {
        assert(acknowledgeCombat(state, result), 'acknowledge the committed result');
        view.render(state);
      },
    }, cardsById, { reducedMotion: false,
      schedule(fn) { frames.push(fn); return fn; },
      cancel(fn) { const index = frames.indexOf(fn); if (index >= 0) frames.splice(index, 1); },
    });
    document.body.append(dialog);
    const text = (selector = '.combat-body') => dialog.querySelector(selector)?.textContent;
    function prepare() {
      const entry = commitInvasion(state, invaderActor, state.lastLanding, invader.instanceId, cardsById, discards.map(card => card.instanceId));
      assert(entry.ok, entry.reason ?? 'commit the invasion');
      for (const role of ['invader', 'defender']) {
        const decision = state.equipmentDecision;
        assert(commitEquipment(state, decision.actor, decision, equipment[role]?.instanceId ?? null, cardsById, rng).ok,
          `commit ${role} equipment`);
      }
      view.render(state);
      return state.combatEncounter;
    }
    function resolve(encounter) {
      assert(completeInvasion(state, encounter, { cardsById, rng }).ok, 'record the resolved fight');
      view.render(state);
      return (state.combatResult ?? state.combatChoice).record;
    }
    function drainFrames() {
      while (frames.length) frames.shift()();
    }
    try { test({ dialog, state, player, equipment, text, button: label => button(dialog, label), choose, prepare, resolve, drainFrames }); }
    finally { dialog.remove(); }
  }

  const fixture = smokeFixture(cardsById, markup, { assert, equal });
  const strikes = record => record.events.filter(event => event.type === 'strike');
  const conflicts = record => record.events.filter(event => event.type === 'equipment_conflict');
  const finishBattle = h => {
    const control = h.button('Continue');
    const bounds = control?.getBoundingClientRect();
    assert(bounds && bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight,
      'the result is available for manual acknowledgment in the viewport');
    control.click();
    assert(!h.state.combatResult, 'Continue acknowledges the result once');
  };
  const play = (label, config, verify) => check(label, () => battle(config, h => {
    const record = h.resolve(h.prepare());
    h.drainFrames();
    verify(h, record);
    finishBattle(h);
  }));
  function cast(h, cardName, targetPrefix) {
    h.refresh();
    h.get('spells-btn').click();
    h.fit(h.spell);
    const picker = h.get('spell-card');
    const card = [...picker.options].find(option => option.textContent.includes(cardName));
    select(picker, card.value);
    const target = h.get('spell-target');
    const option = [...target.options].find(option => option.textContent.startsWith(targetPrefix));
    assert(option, 'the expected target is selectable');
    select(target, option.value);
    const confirm = h.get('spell-confirm');
    assert(!confirm.disabled, 'the spell can be confirmed');
    confirm.click();
  }
  play('B3 Winged Duelist prevents the defender’s reply', { invaderId: 'card_218', defenderId: 'card_16',
    defenderItem: 'card_286', defenderStats: { health: 70, maxHealth: 70 } }, (h, record) => {
    equal(strikes(record).map(({ role }) => role), ['invader'], 'Paralysis stops the counterattack');
    assert(h.text('.combat-transcript').includes('Paralysis'), 'the prevention appears in playback');
    assert(h.state.participants.rival.spent.includes(h.equipment.defender), 'the committed armor is spent');
  });
  check('B3 Stun Curse and Bare Knuckles both open another cast', () => fixture(h => {
    const tile = h.place(3, 'rival', 'card_16');
    h.player.hand.push(copy('card_418'), copy('card_371'));
    cast(h, 'Stun Curse', 'Space 3');
    equal([tile.status.id, h.state.phase], ['paralysis', 'Spell'], 'Stun Curse applies Paralysis and allows another cast');
    cast(h, 'Bare Knuckles', 'Space 3');
    equal([tile.status.id, h.state.phase, h.player.crystals, h.player.spent.length],
      ['bare-knuckles', 'Spell', 100, 2], 'Bare Knuckles replaces Paralysis, preserves Extra cast and pays both costs');
  }));
  play('B3 equipment is spent with its benefits suppressed', { invaderId: 'card_16', defenderId: 'card_16',
    defenderStatus: ['bare-knuckles', 'card_371'], invaderItem: 'card_288',
    defenderStats: { health: 75, maxHealth: 75 } }, (h, record) => {
    assert(record.events.some(event => event.type === 'combat_suppression'), 'suppression is committed');
    assert(h.text('.combat-transcript').includes('Effect-free Combat'), 'suppression is visible');
    equal([record.fighters.invader.equipmentAttack, h.player.spent.length], [0, 1], 'paid equipment remains spent');
  });
  play('B3 Riddle Sphinx exposes Confusion and recoil', { invaderId: 'card_226', defenderId: 'card_16',
    defenderStats: { attack: 20, health: 65, maxHealth: 65 } }, (h, record) => {
    const transcript = h.text('.combat-transcript');
    assert(transcript.includes('Confusion') && /recoil/i.test(transcript), 'both effects appear in order');
    assert(strikes(record).some(event => event.recoil?.dealt > 0 || event.recoil > 0) ||
      record.events.some(event => /recoil/.test(event.type)), 'recoil follows the damaging reply');
  });
  check('B3 Alchemist charges 50 C and Paralysis gates the activation', () => fixture(h => {
    const source = h.place(1, 'player', 'card_124', { element: 'Water' });
    const target = h.place(3, 'rival', 'card_16');
    h.move();
    source.status = makeStatus('paralysis', 'card_418', 1, 'rival', h.state);
    h.openCommand(1);
    const kind = h.get('command-kind');
    select(kind, 'activate');
    assert(h.get('command-confirm').disabled && h.get('command-preview').textContent.includes('Paralysis'), 'Paralysis blocks the command');
    delete source.status;
    h.command.close();
    h.openCommand(1);
    select(kind, 'activate');
    const picker = h.get('command-target');
    select(picker, [...picker.options].find(option => /Space 3/.test(option.textContent)).value);
    const confirm = h.get('command-confirm');
    assert(!confirm.disabled && confirm.textContent.includes('50 C'), 'the activated fee is visible');
    confirm.click();
    equal([h.player.crystals, target.status.id, h.state.boardActionUsed], [150, 'paralysis', true], 'the command pays and applies once');
  }));
  for (const paralyzed of [false, true]) {
    play(`B3 ${paralyzed ? 'paralyzed' : 'active'} Sea Monk respects the suppression gate`, {
      invaderId: 'card_18', defenderId: 'card_139', terrain: 'Water', defenderStatus: paralyzed ? ['paralysis', 'card_418'] : undefined,
      invaderItem: 'card_288', defenderStats: { health: 75, maxHealth: 75 },
    }, (h, record) => {
      equal(record.events.some(event => event.type === 'combat_suppression'), !paralyzed, 'only eligible Monk suppresses');
      equal(record.fighters.invader.equipmentAttack, paralyzed ? 30 : 0, 'the attack bonus follows suppression');
      assert(h.text('.combat-transcript').includes(paralyzed ? 'Paralysis' : 'Effect-free Combat'), 'the branch is visible');
    });
  }
  check('B3 Web Spider applies Terrain Bond on ordinary invasion capture', () => fixture(h => {
    const spider = copy('card_54');
    h.player.hand.push(spider);
    const tile = h.place(1, 'rival', 'card_19', { health: 1 });
    h.invade(spider);
    h.showResult();
    equal([tile.owner, tile.creature.instance, tile.status.id], ['player', spider, 'terrain-bond'], 'capture adds the printed entry status');
    h.acknowledge();
  }));
  play('B3 Flying Claw transfers as an equipment creature and applies Paralysis', {
    invaderId: 'card_16', invaderItem: 'card_31', defenderId: 'card_16', defenderStats: { health: 90, maxHealth: 90 },
  }, (h, record) => {
    assert(h.text('.combat-transcript').includes('Flying Claw') && h.text('.combat-transcript').includes('Paralysis'), 'the equipment source and effect display');
    equal(strikes(record).map(({ role }) => role), ['invader'], 'the equipment creature suppresses the counterattack');
  });
  check('B3 Stone Giant shows resistance while a legal Stun Curse target remains', () => fixture(h => {
    h.place(3, 'rival', 'card_11');
    const legal = h.place(4, 'rival', 'card_16');
    h.player.hand.push(copy('card_418'));
    h.refresh();
    h.get('spells-btn').click();
    h.fit(h.spell);
    assert(h.get('spell-note').textContent.includes('Stone Giant cannot be selected'), 'the status targeting exception is explained');
    assert(![...h.get('spell-target').options].some(option => option.textContent.includes('Stone Giant')), 'Stone Giant is unavailable');
    h.get('spell-confirm').click();
    equal([h.state.territories[3].status, legal.status.id], [undefined, 'paralysis'], 'only the legal creature gets Paralysis');
  }));
  play('B4 dual Thief’s Gloves transfer once and retain both original payments', {
    invaderId: 'card_16', defenderId: 'card_16', invaderItem: 'card_318', defenderItem: 'card_318',
  }, (h, record) => {
    equal(conflicts(record).map(event => [event.operation, event.outcome]), [['steal', 'transferred']], 'the displaced original cannot act');
    assert(h.text('.combat-result').includes('Invader 80 C · Defender 80 C'), 'both original payments remain visible');
  });
  play('B4 Scrap Imp removes the original equipment source', {
    invaderId: 'card_204', defenderId: 'card_16', defenderItem: 'card_282',
  }, (h, record) => {
    equal(conflicts(record).map(event => [event.operation, event.outcome]), [['destroy', 'destroyed']], 'the original item cannot act later');
    assert(/Scrap Imp destroyed .*Imp Claw/.test(h.text('.combat-transcript')), 'destruction names the source and equipment');
  });
  play('B4 Iron Dagger keeps its Attack by protecting itself from Scrap Imp', {
    invaderId: 'card_204', defenderId: 'card_16', defenderItem: 'card_285',
  }, (h, record) => {
    equal(record.fighters.defender.equipmentAttack, 30, 'the protected Dagger retains its printed Attack bonus');
    assert(h.text('.combat-transcript').includes("Iron Dagger protected Mercenary's equipment"), 'the prevention is visible');
  });
  play('B4 Pickpocket receives transferred initiative after the original payer commits', {
    invaderId: 'card_53', defenderId: 'card_16', defenderItem: 'card_271', defenderStats: { health: 70, maxHealth: 70 },
  }, (h, record) => {
    equal(strikes(record)[0].role, 'invader', 'the current wearer has First strike');
    assert(/Rapier for .* C/.test(h.text('.combat-transcript')) && h.text('.combat-transcript').includes('Equipment Theft'), 'the original payment and transfer display');
    const commitment = record.events[0].equipmentCommitments[0];
    equal([commitment.controller, commitment.instanceId, commitment.cost],
      ['rival', h.equipment.defender.instanceId, cardsById.card_271.costCrystals], 'the original controller pays once');
  });
  play('B4 Gift Imp transfers Echo Scroll and its current wearer receives the return', {
    invaderId: 'card_209', defenderId: 'card_16', invaderItem: 'card_310', defenderItem: 'card_318',
    defenderStats: { attack: 0, health: 100, maxHealth: 100 },
  }, (h, record) => {
    equal(conflicts(record).map(event => event.operation), ['gift'], 'the displaced glove loses its chance');
    assert(h.text('.combat-transcript').includes('Rival returned Echo Scroll to their hand.'), 'the recipient gets the return');
  });
  play('B4 Gift Imp cannot displace a protected destination', {
    invaderId: 'card_209', defenderId: 'card_16', invaderItem: 'card_288', defenderItem: 'card_285',
  }, (h, record) => {
    equal(conflicts(record).map(event => [event.operation, event.outcome, event.reason]),
      [['gift', 'blocked', 'protected']], 'the destination prevention is committed');
    equal([record.fighters.invader.equipmentAttack, record.fighters.defender.equipmentAttack], [30, 30], 'both original items remain active');
    assert(/protected/i.test(h.text('.combat-transcript')), 'the protected slot is identified');
  });
  play('B4 Thief’s Glove stays put on failed theft', {
    invaderId: 'card_16', defenderId: 'card_16', invaderItem: 'card_318',
  }, (h, record) => {
    assert(!conflicts(record).some(event => event.outcome === 'transferred'), 'an empty target prevents theft');
    equal(record.fighters.invader.equipment.cardId, 'card_318', 'the original glove retains its slot');
    assert(h.text('.combat-transcript').includes("Thief's Glove"), 'reveal shows the committed glove');
  });
  play('B4 Gift Imp forces Halo Scroll on a Neutral current wearer', {
    invaderId: 'card_209', defenderId: 'card_16', invaderItem: 'card_317',
    defenderStats: { health: 70, maxHealth: 70 },
  }, (h, record) => {
    const strike = strikes(record).find(event => event.role === 'defender');
    equal([strike.scrollAttack, strike.outgoing], [30, 30], 'Neutral wearer has numerical scroll without critical');
    assert(h.text('.combat-transcript').includes('Halo Scroll'), 'the current scroll appears');
  });
  check('B4 Priest cleanses with Spell Guard present', () => fixture(h => {
    h.place(1, 'player', 'card_1');
    const tile = h.place(3, 'rival', 'card_16', { status: 'land-ward' });
    const guard = makeStatus('spell-guard', 'card_329', 'rival', 'rival', h.state);
    assert(applyStatus(h.state, guard), 'the player protection is active');
    h.move();
    h.openCommand(1);
    select(h.get('command-kind'), 'activate');
    const confirm = h.get('command-confirm');
    assert(!confirm.disabled && h.get('command-preview').textContent.includes('Remove Land Ward'), 'the cleansing quote explains the lawful exception');
    confirm.click();
    equal([h.player.crystals, tile.status, h.rival.statuses[0].id], [150, undefined, 'spell-guard'], 'cleansing pays once without consuming Spell Guard');
  }));
  play('B4 Blood Slime grows before Imp Fang destroys the assist', {
    invaderId: 'card_111', defenderId: 'card_16', invaderItem: 'card_18', defenderItem: 'card_283',
  }, (h, record) => {
    const grow = record.events.findIndex(event => event.type === 'before_combat_growth');
    const destroy = record.events.findIndex(event => event.type === 'equipment_conflict' && event.outcome === 'destroyed');
    assert(grow >= 0 && destroy > grow, 'the creature growth precedes the original equipment effect');
    assert(h.text('.combat-transcript').includes('Blood Slime') && h.text('.combat-transcript').includes('Imp Fang'), 'both sources appear');
  });
  for (const invaderActor of ['player', 'rival']) {
    for (const choiceRole of ['invader', 'defender']) {
      const rakshasaInvades = choiceRole === 'invader';
      const controller = rakshasaInvades ? invaderActor : invaderActor === 'player' ? 'rival' : 'player';
      const opponent = controller === 'player' ? 'rival' : 'player';
      check(`B5 ${controller} makes both ordered choices on the ${invaderActor} turn`, () => {
        battle({ invaderActor, terrain: rakshasaInvades ? 'Air' : 'Earth',
          invaderId: rakshasaInvades ? 'card_175' : 'card_248', defenderId: rakshasaInvades ? 'card_239' : 'card_175',
          invaderItem: rakshasaInvades ? 'card_281' : undefined, defenderItem: rakshasaInvades ? undefined : 'card_281',
          invaderShares: rakshasaInvades ? undefined : { Water: 10, Air: 10 },
          defenderShares: rakshasaInvades ? { Fire: 10, Water: 10, Earth: 10, Air: 10 } : undefined,
        }, h => {
          const prices = deriveShareMarket(h.state);
          h.resolve(h.prepare());
          for (const effect of ['Rakshasa', 'Tithe Pike']) {
            h.drainFrames();
            const { record, ...decision } = h.state.combatChoice;
            equal(decision.controller, controller, 'only the named effect controller receives the decision');
            assert(h.text().includes(effect), 'the active source is visible');
            let option;
            const controls = h.dialog.querySelector('.combat-controls');
            if (controller === 'player') {
              const control = controls.querySelector('button');
              const bounds = control.getBoundingClientRect();
              assert(bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight, 'the legal option is reachable');
              option = decision.options[0].id;
              control.click();
            } else {
              equal(controls.children.length, 0, 'Rival’s legal selections are private controls');
              option = pickRivalCombatChoice(rivalPublicState(h.state), decision, cardsById);
              h.choose(controller, decision.id, option);
            }
            if (effect === 'Rakshasa') equal(h.state.participants[opponent].shares[option], 7, 'one chosen share type loses exactly three units');
            else equal(deriveShareMarket(h.state)[option].price, Math.floor(prices[option].price / 2), 'one chosen affinity price is halved');
          }
          h.drainFrames();
          assert(!h.state.combatChoice && h.state.battleHistory.length === 1, 'both decisions resume one settled fight');
          finishBattle(h);
        });
      });
    }
  }
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => response.text())]).then(([{ cardsById }, html]) => {
  run(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('Historical B3–B5 production scenarios complete.');
}).catch(fail);
