import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { button, copy, select, smokeFixture, stats } from './production-smoke-fixture.js';
import { PHASES } from './rules.js';
import { makeStatus } from './shared-status.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const ids = { pollen: 'card_221', cart: 'card_341', scatter: 'card_257', ambush: 'card_402', nudge: 'card_462',
  mercenary: 'card_16', rat: 'card_18', mirror: 'card_32', ferryman: 'card_115', oracle: 'card_119', seraph: 'card_197' };
const positions = ({ player, rival }) => [player.position, rival.position];
const events = (record, type) => record.events.filter(event => event.type === type);
const give = (participant, cardId) => {
  const instance = copy(cardId);
  participant.hand.push(instance);
  return instance;
};

function choose(picker, matches) {
  const option = [...picker.options].find(candidate => matches(candidate));
  assert(option && !option.disabled, `The legal choice appears in ${picker.id}`);
  select(picker, option.value);
}

function cast(h, spellName, targetText, optionText, totalCost) {
  h.refresh();
  h.get('spells-btn').click();
  choose(h.get('spell-card'), option => option.textContent.includes(spellName));
  choose(h.get('spell-target'), option => option.textContent.includes(targetText));
  const confirm = h.get('spell-confirm');
  assert(confirm.disabled, 'The spell requires its second selection');
  choose(h.get('spell-affinity'), option => option.textContent.includes(optionText));
  h.fit(h.spell);
  equal([confirm.disabled, confirm.textContent], [false, `Confirm cast · ${totalCost} C`], 'The quote includes the committed prices');
  confirm.click();
  confirm.click();
}

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });

  check('Pollen Swarm keeps the original at its level while a fresh copy moves to a vacant space', () => fixture(h => {
    const origin = h.place(1, 'player', ids.pollen, { attack: 17, health: 9, maxHealth: 13, level: 3, status: 'paralysis' });
    const original = origin.creature.instance;
    h.move();
    h.openCommand(1);
    select(h.get('command-kind'), 'move');
    choose(h.get('command-target'), option => option.textContent.includes(' · 2 · '));
    assert(h.get('command-preview').textContent.includes('original Pollen Swarm stays'), 'The preview retains the original');
    h.fit(h.command);
    const wallet = h.player.crystals;
    h.get('command-confirm').click();
    const destination = h.state.territories[2];
    equal([origin.creature.instance, origin.level, origin.status.id, h.player.position, h.player.crystals],
      [original, 3, 'paralysis', 1, wallet], 'Original identity, level, status, token and wallet are preserved');
    equal([destination.owner, destination.status ?? null, stats(destination.creature)],
      ['player', null, [17, 9, 13]], 'Vacant destination has the trained moving copy with clear status');
    assert(destination.creature.instance.instanceId !== original.instanceId, 'Moving identity is new');
  }));

  check('Pollen Swarm invasion plays the moving identity while its original stays deployed', () => fixture(h => {
    const origin = h.place(1, 'player', ids.pollen, { attack: 50, health: 9, maxHealth: 13, level: 3 });
    const original = origin.creature.instance;
    const target = h.place(2, 'rival', ids.mercenary, { attack: 0, health: 7, level: 2 });
    h.move();
    h.openCommand(1);
    select(h.get('command-kind'), 'move');
    choose(h.get('command-target'), option => option.textContent.includes(' · 2 · '));
    assert(h.get('command-preview').textContent.includes('Only its new copy enters combat'), 'The combat quote identifies the moving copy');
    h.get('command-confirm').click();
    h.fit(h.combat);
    const identity = h.combat.querySelector('[data-original-instance]');
    equal(identity?.dataset.originalInstance, original.instanceId, 'Equipment identifies the retained original');
    assert(identity.dataset.movingInstance !== original.instanceId, 'Equipment identifies a separate invader');
    h.click(h.combat, 'Pass · 0 C');
    h.drainWork();
    const record = h.state.combatResult.record;
    h.showResult();
    equal([origin.creature.instance, origin.level, target.owner, target.level, target.creature.instance.instanceId],
      [original, 3, 'player', 2, identity.dataset.movingInstance], 'Capture settles the copy, preserves both levels and keeps the original');
    equal(events(record, 'landing_toll'), [], 'The remote invasion does not create toll');
    h.acknowledge();
  }));

  check('Cart Ride moves a separate Pollen Swarm copy two spaces and returns the committed spell', () => fixture(h => {
    const origin = h.place(1, 'player', ids.pollen, { attack: 8, health: 5, maxHealth: 11, level: 3 });
    const original = origin.creature.instance;
    const spell = give(h.player, ids.cart);
    const pile = [copy(ids.rat), copy(ids.mercenary)];
    h.player.drawPile = [...pile];
    const before = { tokens: positions(h), wallet: h.player.crystals };
    cast(h, 'Cart Ride', 'Space 1', 'Space 3', 50);
    const moved = h.state.territories[3].creature;
    equal([h.player.crystals, h.state.phase, positions(h), origin.creature.instance, origin.level, stats(moved)],
      [before.wallet - 50, PHASES.MOVE, before.tokens, original, 3, [8, 5, 11]], 'Moving the copy pays only Cart Ride and keeps tokens in place');
    assert(moved.instance.instanceId !== original.instanceId, 'Cart Ride applies multiplication');
    equal(h.player.drawPile.filter(instance => instance !== spell), pile, 'Other cards keep their relative order');
    equal([h.player.drawPile.filter(instance => instance === spell).length, h.player.spent.includes(spell)],
      [1, false], 'Only the committed copy returns');
    const returned = h.state.log.find(entry => entry.action === 'spell-returned');
    equal([returned.sourceInstanceId, returned.zone, returned.drawCount], [spell.instanceId, 'draw-pile', 3], 'Public event shows the disposition and count');
    assert(!('insertionPosition' in returned) && !h.get('roll-btn').disabled, 'Pile insertion stays private and Roll is available');
  }));

  for (const outcome of ['relocated', 'reflected', 'temporary form', 'missed']) {
    check(`Scatter Scroll ${outcome} plays the committed connection and final board outcome`, () => fixture(h => {
      const reflected = outcome === 'reflected';
      const temporary = outcome === 'temporary form';
      const missed = outcome === 'missed';
      const attacker = give(h.player, ids.mercenary);
      const scatter = give(h.player, ids.scatter);
      const target = h.place(1, 'rival', reflected ? ids.mirror : ids.mercenary,
        { element: 'Fire', attack: 0, health: 12, maxHealth: 23, level: 2 });
      if (temporary) h.rival.statuses = [makeStatus('beast-form', 'card_413', 'rival', 'rival', h.state)];
      const defender = target.creature.instance;
      const record = h.invade(attacker, scatter);
      let displacement;
      const transcript = h.showResult(() => {
        if (!h.combat.querySelector('.combat-step')?.textContent.includes('Scroll Relocation')) return;
        const fighter = h.combat.querySelector(reflected ? '.combat-fighter.invader' : '.combat-fighter.defender');
        displacement = [fighter.classList.contains('combat-defeated'), Number(fighter.dataset.relocatedTo)];
      });
      const strike = events(record, 'strike')[0];
      equal([strike.dealt, strike.scrollPayload.outcome, strike.scrollPayload.reflected],
        [0, missed ? 'missed' : 'relocated', reflected], 'The scroll records a status-only connection and its response');
      assert(transcript.includes('Scatter Scroll') && (missed ? transcript.includes('check failed') : transcript.includes('Scroll Relocation')),
        'The transcript explains the chance result');
      if (!missed) {
        const [relocation] = events(record, 'combat_relocation');
        equal(displacement, [false, relocation.destinationId], 'The relocation frame displays the actual space without displaying a defeat');
        const destination = h.state.territories[relocation.destinationId];
        equal([destination.owner, destination.creature.instance, target.owner, target.level],
          reflected ? ['player', attacker, 'rival', 2] : ['rival', defender, 'player', 2], 'Settlement assigns both the destination and reserved land');
        equal(events(record, 'strike').length, 1, 'The relocated creature makes no further strikes');
        equal(events(record, 'landing_toll').length, Number(reflected), 'A landing toll follows the original territory outcome');
        if (temporary) {
          const [reversion] = events(record, 'temporary_reversion');
          assert(record.events.indexOf(reversion) < record.events.indexOf(relocation) && transcript.includes('Temporary Form Ends'), 'The temporary form ends before the move is shown');
          equal(stats(destination.creature), [0, 12, 23], 'The displaced permanent form keeps its persistent stats');
        }
      } else {
        equal([events(record, 'combat_relocation').length, target.creature.instance], [0, defender], 'A missed connection leaves the target in place');
      }
      equal([h.state.destructionCount, h.player.spent.includes(scatter)], [0, true], 'No death occurs and the used scroll is spent');
      h.acknowledge();
    }, { rng: (() => {
      let rolls = 0;
      return () => ++rolls > 2 && outcome === 'missed' ? .5 : 0;
    })() }));
  }

  check('Ambush selects an exact hand creature, captures remotely, and resumes the normal roll after Continue', () => fixture(h => {
    h.player.crystals = 500;
    const spell = give(h.player, ids.ambush);
    const attacker = give(h.player, ids.mercenary);
    const spare = give(h.player, ids.mercenary);
    give(h.player, ids.seraph);
    h.place(9, 'player', ids.mercenary);
    const target = h.place(3, 'rival', ids.mercenary, { health: 10, level: 3 });
    const before = positions(h);
    h.refresh();
    h.get('spells-btn').click();
    choose(h.get('spell-card'), option => option.textContent.includes('Ambush'));
    choose(h.get('spell-target'), option => option.textContent.includes('Space 3'));
    assert(!h.get('spell-affinity').textContent.includes('Seraph'), 'Ambush excludes creatures with a printed requirement even when that terrain is owned');
    choose(h.get('spell-affinity'), option => option.value === attacker.instanceId);
    h.fit(h.spell);
    const confirm = h.get('spell-confirm');
    equal(confirm.textContent, 'Confirm cast · 220 C', 'Ambush quotes spell and deployment costs');
    confirm.click();
    confirm.click();
    h.fit(h.combat);
    assert(h.combat.querySelector('.combat-context').textContent.includes('Ambush'), 'Equipment identifies the spell source');
    h.click(h.combat, 'Pass · 0 C');
    h.drainWork();
    const record = h.state.combatResult.record;
    h.showResult();
    equal([target.owner, target.level, target.creature.instance, h.player.crystals, positions(h), h.player.hand[0], h.player.spent[0]],
      ['player', 3, attacker, 280, before, spare, spell], 'The exact attacker deploys at combined cost without moving either token');
    equal([events(record, 'landing_toll').length, h.state.boardActionUsed, h.state.hasRolled], [0, false, false], 'The remote battle preserves the later board action and roll');
    assert(h.get('roll-btn').disabled && button(h.combat, 'Continue'), 'Manual Continue is required before Roll');
    h.acknowledge();
    assert(!h.get('roll-btn').disabled, 'The original Player may now roll');
    h.get('roll-btn').click();
    h.drainWork();
    equal([h.state.lastRoll.participant, h.player.position, h.state.activeParticipant], ['player', 1, 'player'], 'The subsequent normal roll and later turn are preserved');
  }));

  check('Player Nudge moves an opposing creature while Rival keeps its identity and combat decisions', () => fixture(h => {
    give(h.player, ids.nudge);
    const original = h.place(2, 'rival', ids.mercenary, { attack: 20, health: 25, level: 2 }).creature.instance;
    const target = h.place(3, 'player', ids.mercenary, { attack: 0, health: 7, level: 2 });
    const before = positions(h);
    cast(h, 'Nudge', 'Space 2', 'Space 3', 100);
    h.drainWork();
    assert(h.combat.querySelector('#combat-title').textContent === 'Defend your territory', 'The Player equips their defender');
    h.fit(h.combat);
    h.click(h.combat, 'Pass · 0 C');
    h.drainWork();
    const record = h.state.combatResult.record;
    h.showResult();
    equal([record.fighters.invader.controller, record.fighters.defender.controller, target.owner, target.creature.instance, positions(h)],
      ['rival', 'player', 'rival', original, before], 'Combat and occupation belong to the real mover while both tokens stay still');
    equal([record.spellCombat.caster, h.state.activeParticipant, h.state.territories[2].level, events(record, 'landing_toll').length],
      ['player', 'player', 1, 0], 'The Player remains the caster and turn owner without a landing toll');
    h.acknowledge();
    equal(h.state.phase, PHASES.MOVE, 'The original caster resumes movement');
  }));

  check('Rival Nudge pauses for the Player invader’s private off-turn equipment decision', () => fixture(h => {
    const spell = give(h.rival, ids.nudge);
    h.rival.crystals = 500;
    h.place(1, 'player', ids.mercenary);
    const mover = h.place(2, 'player', ids.mercenary, { attack: 0, health: 1, maxHealth: 40, level: 5 }).creature.instance;
    h.place(3, 'rival', 'card_59', { attack: 80, health: 200, maxHealth: 200, level: 3 }); // Warlord cannot enter Water at the opposing origin.
    h.place(4, 'rival', 'card_17'); // Defensive Gem Golem closes the other endpoint.
    const before = positions(h);
    h.drainWork();
    const decision = h.state.equipmentDecision;
    equal([h.state.activeParticipant, decision?.actor, decision?.role, decision?.battle.invader.instanceId],
      ['rival', 'player', 'invader', mover.instanceId], 'Rival autonomously chooses the opposing mover and pauses for the actual controller');
    h.fit(h.combat);
    assert(h.combat.querySelector('#combat-title').textContent === 'Equip your invader', 'The off-turn equipment dialog belongs to the human invader');
    assert([...h.combat.querySelectorAll('.combat-loadout')].every(node => node.textContent === 'Equipment: Not revealed'), 'Both equipment selections stay concealed');
    h.click(h.combat, 'Pass · 0 C');
    h.drainWork();
    const record = h.state.combatResult.record;
    h.showResult();
    equal([record.spellCombat.caster, positions(h), h.state.destructionHistory.map(death => death.instance.instanceId),
      h.rival.spent.filter(instance => instance === spell).length], ['rival', before, [mover.instanceId], 1],
    'Rival pays once while the Player mover keeps their controller and exact death identity');
    h.acknowledge();
    equal(h.state.lastRoll.participant, 'rival', 'Rival resumes its own normal roll after manual Continue');
  }, { rng: (() => {
    let first = true;
    return () => { const value = first ? .75 : 0; first = false; return value; };
  })() }));

  check('Cart Ride waits for separate Continue and mandatory combat payment before returning the spell', () => fixture(h => {
    h.player.crystals = 50;
    const spell = give(h.player, ids.cart);
    h.place(1, 'player', ids.ferryman, { attack: 10, health: 10 });
    h.place(3, 'rival', ids.mercenary, { attack: 20, health: 80, maxHealth: 80 });
    h.place(9, 'player', ids.mercenary);
    cast(h, 'Cart Ride', 'Space 1', 'Space 3', 50);
    h.fit(h.combat);
    h.click(h.combat, 'Pass · 0 C');
    h.drainWork();
    const record = h.state.combatResult.record;
    h.showResult();
    const [debt] = events(record, 'combat_obligation');
    equal([debt.obligation.amount, debt.obligation.debtor, h.state.tollObligation.remaining, h.player.drawPile.length],
      [40, 'player', 40, 0], 'The mandatory payment is frozen and the spell waits');
    assert(h.get('liquidation-panel').hidden && h.combat.textContent.includes('returns to its caster’s draw pile'), 'The result explains the pending card disposition');
    h.acknowledge();
    assert(!h.get('liquidation-panel').hidden && h.get('roll-btn').disabled, 'Continue opens the compulsory payment before the roll');
    select(h.get('release-space'), '9');
    const release = h.get('release-confirm');
    assert(!release.disabled, 'The marked land can cover the required fee');
    release.click();
    equal([h.player.drawPile, h.player.spent.includes(spell), h.state.phase, h.state.battleHistory.length],
      [[spell], false, PHASES.MOVE, 1], 'The existing payment flow returns the exact spell once and resumes its original turn');
    assert(!h.get('roll-btn').disabled, 'The normal roll is available after payment');
  }));
}

try {
  const [{ cardsById }, markup] = await Promise.all([
    loadPlayableCatalog(),
    fetch('./index.html').then(response => response.text()).then(html => new DOMParser().parseFromString(html, 'text/html')),
  ]);
  verify(cardsById, markup);
  finish('D3 production controls exercise structural movement, Scroll Relocation and spell-phase combat.');
} catch (error) { fail(error); }
