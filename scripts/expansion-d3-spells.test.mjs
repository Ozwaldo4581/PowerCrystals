import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { INVASION } from '../combat.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { acknowledgeCombat, canRoll, checkSpell, commitCombatChoice, commitEquipment, commitSpell, completeInvasion,
  discardCard, HAND_LIMIT, PHASES, previewSpell } from '../rules.js';
import { applyStatus, clearStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const { cardsById: cards } = createPlayableCatalog(validateFixedDecks(read('Power_Crystals_Fixed_Decks.json')), {
  ordinary: readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
    .flatMap(name => validateExpansionCards(read(`assets/${name}`))),
  generated: validateGeneratedCards(read('assets/power-crystals-generated.json')),
});
const ids = { cart: 'card_341', ambush: 'card_402', nudge: 'card_462', pollen: 'card_221', goblin: 'card_19',
  mercenary: 'card_16', rat: 'card_18', gate: 'card_20', tithe: 'card_26', copycat: 'card_13', basilisk: 'card_155',
  emberCat: 'card_68', wicker: 'card_173', witch: 'card_127', raider: 'card_62', sword: 'card_271',
  brooch: 'card_295', skeleton: 'card_50', rakshasa: 'card_175', pike: 'card_281', vine: 'card_239',
  oracle: 'card_119', ferryman: 'card_115' };
const noRng = () => assert.fail('This action must not sample match RNG.');
const optionIds = target => target.options.map(option => option.id);
const positions = state => Object.values(state.participants).map(p => [p.position, p.lapsCompleted, p.checkpoints]);

function fixture(actor, cardId) {
  const state = createInitialState();
  const other = actor === 'player' ? 'rival' : 'player';
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.SPELL });
  const caster = state.participants[actor];
  const opponent = state.participants[other];
  caster.position = 12;
  caster.checkpoints = { A: true, B: true };
  opponent.position = 18;
  caster.crystals = 500;
  const source = createMatchCard(cardId);
  caster.hand = [source];
  const choices = () => checkSpell(state, actor, source.instanceId, cards);
  const preview = (targetId, choice) => previewSpell(state, actor, source.instanceId, targetId, cards, undefined, choice);
  const cast = (targetId, expected, rng = noRng) => commitSpell(state, actor, source.instanceId, targetId, cards, expected, { rng });
  return { state, actor, other, caster, opponent, source, choices, preview, cast };
}

function place(state, id, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: createMatchCard(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[id], { owner, creature });
  return creature;
}

function setStatus(state, id, target, appliedBy) {
  assert.ok(applyStatus(state, makeStatus(id, null, target, appliedBy, state)));
}

function choose({ preview }, targetId, optionId) {
  const pending = preview(targetId);
  assert.ok(pending.ok, pending.reason);
  assert.equal(pending.awaitingChoice, true);
  const selected = preview(targetId, { decisionId: pending.decision.id, optionId });
  assert.ok(selected.ok, selected.reason);
  assert.equal(selected.awaitingChoice, undefined);
  return selected;
}

function selectEquipment(state, rng = noRng, equipment = {}) {
  for (const role of ['invader', 'defender']) {
    const decision = state.equipmentDecision;
    assert.equal(decision.role, role);
    assert.equal(commitEquipment(state, decision.actor, decision, equipment[role]?.instanceId ?? null, cards, rng).ok, true);
  }
  return state.combatEncounter;
}

function finishCombat(state, rng = noRng, equipment = {}) {
  const encounter = selectEquipment(state, rng, equipment);
  const result = completeInvasion(state, encounter, { cardsById: cards, rng });
  assert.ok(result.ok, result.reason);
  assert.ok(state.combatResult);
  assert.equal(completeInvasion(state, encounter, { cardsById: cards, rng }).ok, false);
  assert.equal(canRoll(state, state.activeParticipant), false);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Cart Ride offers only controlled origins and exact endpoints across a special space`, () => {
    const game = fixture(actor, ids.cart);
    const { state, caster, other, choices, preview, cast } = game;
    const original = place(state, 1, actor, ids.pollen, { attack: 12, health: 4, maxHealth: 7 });
    place(state, 7, other, ids.goblin);
    state.territories[1].level = 3;
    setStatus(state, 'paralysis', 1, actor);
    const originalStatus = state.territories[1].status;
    const before = structuredClone(state);
    assert.deepEqual(choices().targets.map(target => target.id), [1]);
    assert.deepEqual(optionIds(choices().targets[0]), ['3', '23']);
    assert.equal(preview(1, { decisionId: preview(1).decision.id, optionId: '2' }).ok, false);
    assert.equal(cast(1).ok, false);
    assert.deepEqual(state, before);
    const quote = choose(game, 1, '23');
    assert.equal(quote.cost, 50);
    assert.deepEqual(quote.target.destinations.map(({ id }) => id), [1, 23]);
    const result = cast(1, quote);
    assert.ok(result.ok, result.reason);
    const { effectResult: { structuralMovement: movement } } = result;
    assert.equal(state.territories[1].creature, original);
    assert.equal(state.territories[1].status, originalStatus);
    assert.equal(state.territories[1].level, 3);
    assert.equal(state.territories[23].status, undefined);
    assert.equal(state.territories[23].owner, actor);
    assert.equal(state.territories[23].creature.instance, movement.movingInstance);
    assert.notEqual(movement.movingInstance.instanceId, original.instance.instanceId);
    assert.deepEqual(movement.stats, { attack: 12, health: 4, maxHealth: 7 });
    assert.equal(caster.crystals, 450);
    assert.equal(state.boardActionUsed, false);
    assert.deepEqual(positions(state), positions(before));
    assert.equal(state.lastLanding, null);
    assert.equal(state.quickAction, null);
    assert.equal(state.phase, PHASES.MOVE);
  });

  for (const length of [0, 3]) {
    test(`${actor} Cart Ride returns the committed instance to every gap in a ${length}-card pile`, () => {
      for (let gap = 0; gap <= length; gap++) {
        const game = fixture(actor, ids.cart);
        const { state, caster, source, cast, preview } = game;
        place(state, 1, actor, ids.goblin);
        const pile = Array.from({ length }, () => createMatchCard(ids.mercenary));
        caster.drawPile = pile.slice();
        const pending = preview(1);
        const quote = choose(game, 1, '3');
        for (const { instanceId } of pile) assert(!JSON.stringify(pending).includes(instanceId) && !JSON.stringify(quote).includes(instanceId));
        const projected = forkPublic(rivalPublicState(state));
        const projectedResult = commitSpell(projected, actor, source.instanceId, 1, cards, undefined,
          { project: true, choiceSelection: quote.spellChoice, rng: noRng });
        assert.ok(projectedResult.ok, projectedResult.reason);
        assert.equal(projected.participants[actor].drawCount, length + 1);
        assert.deepEqual(caster.drawPile, pile);
        let samples = 0;
        const castResult = cast(1, quote, () => { samples++; return (gap + 0.5) / (length + 1); });
        assert.ok(castResult.ok, castResult.reason);
        assert.equal(samples, Number(length > 0));
        assert.deepEqual(caster.drawPile, [...pile.slice(0, gap), source, ...pile.slice(gap)]);
        assert.equal(caster.drawPile[gap], source);
        assert.deepEqual(caster.hand, []);
        assert.deepEqual(caster.spent, []);
        assert.equal(cast(1, quote).ok, false);
        const [event] = state.log.filter(entry => entry.action === 'spell-returned');
        assert.equal(event.sourceInstanceId, source.instanceId);
        assert.equal(event.drawCount, length + 1);
        assert.equal(Object.hasOwn(event, 'index') || Object.hasOwn(event, 'position'), false);
      }
    });
  }

  test(`${actor} Cart Ride waits through remote combat and returns once after manual Continue`, () => {
    const game = fixture(actor, ids.cart);
    const { state, caster, other, cast, source } = game;
    const { instance } = place(state, 1, actor, ids.goblin);
    place(state, 3, other, ids.goblin, { attack: 0, health: 60, maxHealth: 60 });
    state.territories[3].level = 3;
    const tokens = structuredClone(positions(state));
    const originalPile = [createMatchCard(ids.rat)];
    caster.drawPile = originalPile.slice();
    let samples = 0;
    const result = cast(1, choose(game, 1, '3'), () => { samples++; return 0.99; });
    assert.ok(result.ok, result.reason);
    assert.equal(result.battle.invader.instance, instance);
    assert.equal(result.battle.kind, INVASION.MOVEMENT);
    assert.equal(caster.crystals, 450);
    assert.deepEqual(caster.spent, [source]);
    assert.deepEqual(caster.drawPile, originalPile);
    assert.equal(samples, 0);
    const completed = finishCombat(state);
    assert.equal(completed.outcome, 'retreat');
    assert.equal(completed.returned, 'hand');
    assert.equal(caster.hand[0].cardId, instance.cardId);
    assert.notEqual(caster.hand[0].instanceId, instance.instanceId);
    assert.equal(state.territories[3].level, 3);
    assert.equal(completed.toll, null);
    assert.equal(acknowledgeCombat(state, completed), true);
    assert.equal(acknowledgeCombat(state, completed), false);
    assert.equal(samples, 1);
    assert.deepEqual(caster.drawPile, [...originalPile, source]);
    assert.deepEqual(caster.spent, []);
    assert.deepEqual(positions(state), tokens);
    assert.equal(state.activeParticipant, actor);
    assert.equal(state.boardActionUsed, false);
    assert.equal(canRoll(state, actor), true);
  });

  test(`${actor} Ambush evaluates printed eligibility, combined cost, and applicable targeting and invasion protections`, () => {
    const game = fixture(actor, ids.ambush);
    const { state, caster, other, choices, preview, cast } = game;
    place(state, 2, other, ids.rat);
    place(state, 3, actor, ids.gate);
    place(state, 4, actor, ids.tithe);
    const [legal] = [ids.wicker, ids.copycat, ids.basilisk, ids.gate, ids.emberCat].map(id => {
      const instance = createMatchCard(id);
      caster.hand.push(instance);
      return instance;
    });
    caster.crystals = 439;
    assert.equal(choices().ok, false);
    caster.crystals = 440;
    assert.deepEqual(choices().targets.map(target => target.id), [2]);
    assert.deepEqual(optionIds(choices().targets[0]), [legal.instanceId]);
    const quote = choose(game, 2, legal.instanceId);
    assert.equal(quote.cost, 360);
    assert.equal(quote.target.deployment.cost, 80);
    for (const status of ['safe-haven', 'land-ward']) {
      setStatus(state, status, 2, other);
      assert.equal(preview(2).ok, false);
      assert.equal(cast(2, quote).ok, false);
      clearStatus(state, 'territory', 2);
    }
    for (const status of ['truce', 'summon-ban']) {
      setStatus(state, status, actor, other);
      assert.equal(preview(2).ok, false);
      assert.equal(cast(2, quote).ok, false);
      clearStatus(state, 'player', actor);
    }
    assert.equal(caster.crystals, 440);
    assert.equal(caster.spent.length, 0);
    assert.equal(caster.hand.includes(legal), true);
    assert.equal(preview(2, { decisionId: 'stale', optionId: legal.instanceId }).ok, false);
    const committed = cast(2, quote);
    assert.ok(committed.ok, committed.reason);
    assert.equal(committed.battle.kind, INVASION.SPELL);
    assert.equal(committed.battle.invader.instance, legal);
    assert.equal(caster.crystals, 0);
    assert.equal(caster.hand.includes(legal), false);
    assert.deepEqual(caster.spent.map(copy => copy.cardId), [ids.ambush]);
    assert.equal(cast(2, quote).ok, false);
  });

  for (const entrantId of [ids.witch, ids.raider]) {
    test(`${actor} Ambush captures with ${cards[entrantId].name} using actual hand card without normal placement hooks`, () => {
      const game = fixture(actor, ids.ambush);
      const { state, other, caster, source, cast } = game;
      const defender = place(state, 2, other, ids.rat, { attack: 0, health: 1, maxHealth: 10 });
      state.territories[2].level = 4;
      const entrant = createMatchCard(entrantId);
      caster.hand.push(entrant);
      setStatus(state, 'free-casting', actor, actor);
      caster.crystals = 0;
      const tokens = structuredClone(positions(state));
      const quote = choose(game, 2, entrant.instanceId);
      assert.equal(quote.cost, 0);
      assert.equal(quote.target.deployment.cost, 0);
      assert.ok(quote.price.freeCasting);
      assert.ok(quote.target.deployment.price.freeCasting);
      const committed = cast(2, quote);
      assert.ok(committed.ok, committed.reason);
      assert.equal(committed.battle.invader.instance, entrant);
      assert.equal(committed.battle.defender.instance, defender.instance);
      const result = finishCombat(state);
      assert.equal(result.outcome, 'captured');
      assert.equal(result.toll, null);
      assert.equal(state.territories[2].owner, actor);
      assert.equal(state.territories[2].level, 4);
      assert.equal(state.territories[2].creature.instance, entrant);
      assert.equal(state.territories[2].status, undefined);
      assert.equal(state.quickAction, null);
      assert.deepEqual(caster.spent, [source]);
      assert.deepEqual(positions(state), tokens);
      assert.equal(state.boardActionUsed, false);
      assert.equal(acknowledgeCombat(state, result), true);
      assert.equal(canRoll(state, actor), true);
    });
  }

  test(`${actor} Ambush respects Bone Brooch replacement and returns only the surviving invader as a fresh card`, () => {
    const game = fixture(actor, ids.ambush);
    const { state, other, caster, opponent, cast } = game;
    const defender = place(state, 2, other, ids.goblin, { attack: 0, health: 1 });
    state.territories[2].level = 3;
    const entrant = createMatchCard(ids.mercenary);
    const brooch = createMatchCard(ids.brooch);
    caster.hand.push(entrant);
    opponent.hand = [brooch];
    assert.equal(cast(2, choose(game, 2, entrant.instanceId)).ok, true);
    const result = finishCombat(state, noRng, { defender: brooch });
    assert.equal(result.outcome, 'retreat');
    assert.equal(result.returned, 'hand');
    assert.equal(result.toll, null);
    assert.equal(state.territories[2].level, 3);
    assert.equal(state.territories[2].owner, other);
    assert.equal(state.territories[2].creature.instance.cardId, ids.skeleton);
    assert.notEqual(state.territories[2].creature.instance, defender.instance);
    assert.deepEqual(opponent.spent, [brooch]);
    assert.equal(caster.crystals, 280);
    assert.equal(caster.hand[0].cardId, entrant.cardId);
    assert.notEqual(caster.hand[0].instanceId, entrant.instanceId);
    assert.equal(state.destructionCount, 1);
    assert.equal(acknowledgeCombat(state, result), true);
    assert.equal(canRoll(state, actor), true);
  });

  test(`${actor} Nudge targets either controller and resolves combat for the opposing mover`, () => {
    const game = fixture(actor, ids.nudge);
    const { state, other, caster, opponent, choices, cast } = game;
    const mover = place(state, 3, other, ids.mercenary);
    place(state, 2, other, ids.rat);
    place(state, 4, actor, ids.goblin, { attack: 0, health: 15, maxHealth: 30 });
    place(state, 7, actor, ids.rat);
    state.territories[4].level = 2;
    const tokens = structuredClone(positions(state));
    const targets = choices().targets;
    assert.deepEqual(optionIds(targets.find(target => target.id === 3)), ['4']);
    assert.deepEqual(optionIds(targets.find(target => target.id === 7)), ['8']);
    const weapon = createMatchCard(ids.sword);
    opponent.hand.push(weapon);
    const result = cast(3, choose(game, 3, '4'));
    assert.ok(result.ok, result.reason);
    assert.equal(result.battle.invader.controller, other);
    assert.equal(result.battle.defender.controller, actor);
    assert.equal(result.battle.invader.instance, mover.instance);
    assert.equal(result.battle.spellCombat.caster, actor);
    assert.equal(state.equipmentDecision.actor, other);
    assert.equal(commitEquipment(state, actor, state.equipmentDecision, null, cards, noRng).ok, false);
    const fight = finishCombat(state, noRng, { invader: weapon });
    assert.equal(fight.outcome, 'captured');
    assert.equal(fight.toll, null);
    assert.equal(caster.crystals, 400);
    assert.equal(opponent.crystals, 150);
    assert.equal(opponent.spent.includes(weapon), true);
    assert.equal(state.territories[4].owner, other);
    assert.equal(state.territories[4].creature.instance, mover.instance);
    assert.equal(state.territories[3].owner, null);
    assert.deepEqual(positions(state), tokens);
    assert.equal(state.boardActionUsed, false);
    assert.equal(acknowledgeCombat(state, fight), true);
    assert.equal(state.activeParticipant, actor);
    assert.equal(canRoll(state, actor), true);
    assert.equal(canRoll(state, other), false);
  });

  test(`${actor} Nudge checks the mover's invasion restrictions and rejects changed endpoint quotes`, () => {
    const game = fixture(actor, ids.nudge);
    const { state, other, caster, choices, cast } = game;
    place(state, 2, actor, ids.gate);
    const mover = place(state, 3, other, ids.pollen, { attack: 10, health: 3, maxHealth: 5 });
    place(state, 4, actor, ids.goblin);
    setStatus(state, 'truce', other, actor);
    assert.equal(choices().targets.some(target => target.id === 3), false);
    clearStatus(state, 'player', other);
    setStatus(state, 'truce', actor, other);
    assert.deepEqual(optionIds(choices().targets.find(target => target.id === 3)), ['4', '2']);
    const quote = choose(game, 3, '4');
    setStatus(state, 'safe-haven', 4, actor);
    assert.equal(cast(3, quote).ok, false);
    assert.equal(caster.crystals, 500);
    assert.equal(caster.spent.length, 0);
    assert.equal(state.territories[3].creature, mover);
    delete state.territories[4].status;
    Object.assign(state.territories[4], { owner: null, creature: null });
    assert.equal(cast(3, quote).ok, false);
    const committed = cast(3, choose(game, 3, '4'));
    assert.ok(committed.ok, committed.reason);
    assert.equal(committed.effectResult.battle, undefined);
    assert.equal(state.territories[3].creature, mover);
    assert.equal(state.territories[4].owner, other);
    assert.notEqual(state.territories[4].creature.instance, mover.instance);
    assert.deepEqual(committed.effectResult.structuralMovement.stats, { attack: 10, health: 3, maxHealth: 5 });
    assert.equal(caster.crystals, 400);
    assert.equal(state.phase, PHASES.MOVE);
  });

  test(`${actor} Cart Ride resumes two victory choices before Bone Brooch and manual Continue`, () => {
    const game = fixture(actor, ids.cart);
    const { state, other, caster, opponent, source, cast } = game;
    place(state, 3, actor, ids.rakshasa);
    const defender = place(state, 1, other, ids.vine, { attack: 0, health: 10 });
    state.territories[1].level = 2;
    const pike = createMatchCard(ids.pike);
    const brooch = createMatchCard(ids.brooch);
    caster.hand.push(pike);
    opponent.hand.push(brooch);
    Object.assign(opponent.shares, { Fire: 10, Water: 10 });
    const kept = createMatchCard(ids.gate);
    caster.drawPile = [kept];
    let samples = 0;
    assert.equal(cast(3, choose(game, 3, '1'), () => { samples++; return 0; }).ok, true);
    const encounter = selectEquipment(state, noRng, { invader: pike, defender: brooch });
    assert.equal(completeInvasion(state, encounter, { cardsById: cards, rng: noRng }).awaitingChoice, true);
    for (const expectedSource of [ids.rakshasa, ids.pike]) {
      const current = state.combatChoice;
      assert.equal(current.controller, actor);
      assert.equal(current.sourceCardId, expectedSource);
      assert.equal(current.defeated.instanceId, defender.instance.instanceId);
      assert.equal(state.destructionCount, 1);
      assert.equal(state.territories[1].level, 2);
      assert.deepEqual(caster.drawPile, [kept]);
      assert.equal(samples, 0);
      assert.equal(canRoll(state, actor), false);
      assert.equal(acknowledgeCombat(state, current), false);
      const [option] = current.options;
      assert.equal(commitCombatChoice(state, other, current.id, option.id).ok, false);
      assert.equal(commitCombatChoice(state, actor, current.id, option.id).ok, true);
      assert.equal(commitCombatChoice(state, actor, current.id, option.id).ok, false);
    }
    const result = state.combatResult;
    assert.equal(result.outcome, 'retreat');
    assert.equal(result.toll, null);
    assert.equal(state.territories[1].creature.instance.cardId, ids.skeleton);
    assert.equal(state.territories[1].level, 2);
    assert.equal(state.battleHistory.length, 1);
    assert.equal(caster.spent.filter(copy => copy === source).length, 1);
    assert.equal(acknowledgeCombat(state, result), true);
    assert.equal(acknowledgeCombat(state, result), false);
    assert.deepEqual(caster.drawPile, [source, kept]);
    assert.equal(samples, 1);
    assert.equal(canRoll(state, actor), true);
  });

  test(`${actor} Cart Ride waits for an off-turn choice to discard an Oracle overflow card`, () => {
    const game = fixture(actor, ids.cart);
    const { state, other, caster, opponent, source, cast } = game;
    place(state, 1, actor, ids.mercenary);
    const oracle = place(state, 3, other, ids.oracle, { attack: 0, health: 1 });
    const prior = Array.from({ length: HAND_LIMIT }, () => createMatchCard(ids.gate));
    const drawn = createMatchCard(ids.mercenary);
    opponent.hand = prior.slice();
    opponent.drawPile = [drawn];
    assert.equal(cast(1, choose(game, 1, '3')).ok, true);
    const encounter = selectEquipment(state);
    const options = { cardsById: cards, rng: noRng };
    assert.equal(completeInvasion(state, encounter, options).awaitingDiscard, true);
    assert.equal(state.phase, PHASES.DRAW);
    assert.equal(state.pendingDiscard.actor, other);
    assert.equal(state.territories[3].creature.instance, oracle.instance);
    assert.equal(state.battleHistory.length, 0);
    assert.deepEqual(caster.drawPile, []);
    assert.deepEqual(caster.spent, [source]);
    assert.deepEqual(opponent.hand, [...prior, drawn]);
    const { drawId } = state.pendingDiscard;
    assert.equal(discardCard(state, actor, drawn.instanceId, drawId).ok, false);
    assert.equal(discardCard(state, other, drawn.instanceId, 'stale').ok, false);
    assert.equal(discardCard(state, other, drawn.instanceId, drawId).ok, true);
    assert.equal(discardCard(state, other, drawn.instanceId, drawId).ok, false);
    assert.deepEqual(opponent.spent, [drawn]);
    assert.deepEqual(opponent.hand, prior);
    assert.equal(completeInvasion(state, encounter, options).ok, true);
    assert.equal(state.combatResult.outcome, 'captured');
    assert.equal(state.combatResult.toll, null);
    assert.equal(state.destructionCount, 1);
    assert.equal(acknowledgeCombat(state, state.combatResult), true);
    assert.deepEqual(caster.drawPile, [source]);
    assert.equal(canRoll(state, actor), true);
  });

  test(`${actor} Cart Ride bankruptcy returns the spell and advances the active turn only after Continue`, () => {
    const game = fixture(actor, ids.cart);
    const { state, other, caster, opponent, source, cast } = game;
    place(state, 1, actor, ids.ferryman, { attack: 10, health: 10 });
    place(state, 3, other, ids.mercenary, { attack: 20, health: 80, maxHealth: 80 });
    caster.crystals = 50;
    opponent.drawPile = [createMatchCard(ids.rat)];
    assert.equal(cast(1, choose(game, 1, '3')).ok, true);
    const result = finishCombat(state);
    assert.equal(result.toll, null);
    assert.ok(result.bankruptcy);
    assert.equal(state.activeParticipant, actor);
    assert.equal(state.turnIndex, 0);
    assert.equal(caster.position, 0);
    assert.deepEqual(caster.drawPile, []);
    assert.deepEqual(caster.spent, [source]);
    assert.equal(acknowledgeCombat(state, result), true);
    assert.equal(acknowledgeCombat(state, result), false);
    assert.deepEqual(caster.drawPile, [source]);
    assert.deepEqual(caster.spent, []);
    assert.equal(state.activeParticipant, other);
    assert.equal(state.turnIndex, 1);
    assert.equal(state.phase, PHASES.SPELL);
    assert.equal(state.lastLanding, null);
    assert.equal(state.battleHistory.length, 1);
  });
}
