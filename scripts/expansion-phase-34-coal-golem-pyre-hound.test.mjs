import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combatEffectText, describeLandingCombat, prepareCombat, resolveCombat, sampleCombatSetup, settleCombat } from '../combat.js';
import { destroyBoardCreature } from '../destruction.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { equipmentPlan } from '../rival-evaluator.js';
import { publicBattle, rivalPublicState } from '../rival-public.js';
import { checkSummon, chooseTurnOrder, commitRoll, commitSpell, executeTerritoryCommand, HAND_LIMIT, passSpell,
  PHASES, previewSpell, previewTerritoryCommand, stepMovement, summonCreature } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefghijklmnopqrstu'].flatMap(wave =>
  validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });

const other = actor => actor === 'player' ? 'rival' : 'player';
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const noRng = () => { throw new Error('No match random sample is expected.'); };

function fixture(actor) {
  const state = createInitialState();
  chooseTurnOrder(state, () => actor === 'player' ? 0 : .9);
  for (const participant of Object.values(state.participants)) participant.crystals = 1000;
  return state;
}

function deploy(state, controller, spaceId, cardId, changes = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...changes };
  Object.assign(state.territories[spaceId], { owner: controller, creature });
  return creature;
}

function give(state, controller, cardId) {
  const instance = copy(cardId);
  state.participants[controller].hand.push(instance);
  return instance;
}

function cast(state, actor, cardId, target) {
  state.phase = PHASES.SPELL;
  const spell = give(state, actor, cardId);
  const discards = Array.from({ length: cards[cardId].spellRequirements?.discardCount ?? 0 }, () =>
    give(state, actor, 'card_16').instanceId);
  const quote = previewSpell(state, actor, spell.instanceId, target, cards, discards);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, actor, spell.instanceId, target, cards, quote, { rng: noRng });
  assert(result.ok, result.reason);
  return result;
}

function encounter(state, invader, cardId, spaceId) {
  return describeLandingCombat(state, { visitor: invader, spaceId }, copy(cardId), cards[cardId], cards, 0);
}

function equipment(state, actor, wearerId, itemId) {
  const instance = give(state, actor, itemId);
  const checked = checkEquipment(state.participants[actor], wearerId, instance.instanceId, cards);
  assert(checked.ok, checked.reason);
  return checked.equipment;
}

for (const actor of ['player', 'rival']) {
  const opponent = other(actor);

  test(`${actor} Coal Golem needs ordinary owned Fire, cannot deploy on Water and pays the live card price`, () => {
    const state = fixture(actor);
    const golem = give(state, actor, 'card_70');
    const hound = give(state, actor, 'card_83');
    assert(passSpell(state, actor).ok);
    state.participants[actor].position = 1;
    assert(commitRoll(state, actor, () => 0).ok);
    assert(stepMovement(state).done);
    deploy(state, opponent, 5, 'card_16');
    deploy(state, actor, 8, 'card_16');
    state.territories[8].element = 'Multi';
    assert.match(checkSummon(state, actor, golem.instanceId, cards).reason, /cannot occupy Water/);
    assert.equal(checkSummon(state, actor, hound.instanceId, cards).cost, 80);
    state.territories[2].element = 'Earth';
    assert.match(checkSummon(state, actor, golem.instanceId, cards).reason, /Requires owned terrain: Fire/);
    deploy(state, actor, 10, 'card_16');
    assert.equal(checkSummon(state, actor, golem.instanceId, cards).cost, 60);
    deploy(state, opponent, 9, 'card_26');
    assert.equal(checkSummon(state, actor, hound.instanceId, cards).cost, 80);
    const quote = checkSummon(state, actor, golem.instanceId, cards);
    assert.deepEqual([quote.cost, quote.discardCount], [120, 0]);
    const wallet = state.participants[actor].crystals;
    const summoned = summonCreature(state, actor, golem.instanceId, cards);
    assert(summoned.ok, summoned.reason);
    assert.equal(state.participants[actor].crystals, wallet - 120);
    assert.deepEqual(state.territories[2].creature, { instance: golem, attack: 30, health: 30, maxHealth: 30 });
  });

  test(`${actor} Coal Golem uses the fixed owner snapshot in both roles and respects combat suppression`, () => {
    const state = fixture(actor);
    const defendingGolem = deploy(state, opponent, 5, 'card_70', { health: 13 });
    deploy(state, opponent, 10, 'card_16');
    deploy(state, actor, 15, 'card_16');
    deploy(state, actor, 8, 'card_16');
    state.territories[8].element = 'Multi';
    // A special space cannot supply Fire ownership even with creature-shaped fixture data.
    state.territories[12] = { ...state.territories[15] };
    const battle = encounter(state, actor, 'card_70', 5);
    state.territories[10].element = 'Earth';
    const { invader, defender } = prepareCombat(battle);
    assert.deepEqual([invader.combatAttack, invader.temporaryBonusHealth, invader.permanentAttack], [40, 10, 30]);
    assert.deepEqual([defender.combatAttack, defender.temporaryBonusHealth, defender.exposedBaseHealth], [50, 20, 13]);
    assert.deepEqual([defendingGolem.attack, defendingGolem.health, defendingGolem.maxHealth], [30, 13, 30]);
    const withoutBonuses = prepareCombat(encounter(state, actor, 'card_139', 5)).defender;
    assert.deepEqual([withoutBonuses.combatAttack, withoutBonuses.temporaryBonusHealth], [30, 0]);
    assert(applyStatus(state, makeStatus('paralysis', 'card_418', 5, actor, state)));
    const paralyzed = prepareCombat(encounter(state, actor, 'card_16', 5)).defender;
    assert.deepEqual([paralyzed.combatAttack, paralyzed.temporaryBonusHealth], [30, 0]);
  });

  test(`${actor} Coal Golem spell death records and pays its controller once from the current pre-destruction Fire census`, () => {
    const state = fixture(actor);
    const destroyed = deploy(state, opponent, 5, 'card_70', { health: 20 });
    deploy(state, opponent, 10, 'card_16');
    deploy(state, opponent, 13, 'card_16');
    state.territories[13].element = 'Multi';
    deploy(state, actor, 15, 'card_16');
    const wallet = state.participants[opponent].crystals;
    const casterWallet = state.participants[actor].crystals;
    cast(state, actor, 'card_409', 5);
    const [record] = state.destructionHistory;
    assert.equal(record.instance, destroyed.instance);
    assert.deepEqual(record.source, { kind: 'spell', actor, cardId: 'card_409' });
    assert.deepEqual(record.coalGolemAward, { controller: opponent, fireCount: 2, amount: 100 });
    assert.equal(state.participants[opponent].crystals, wallet + 100);
    assert.equal(state.participants[actor].crystals, casterWallet - cards.card_409.costCrystals);
    assert.equal(destroyBoardCreature(state, 5, { actor, cardId: 'card_409' }), null);
    assert.equal(state.log.filter(entry => entry.kind === 'income' && entry.text.includes('from Coal Golem')).length, 1);
    assert.equal(state.destructionCount, 1);

    state.territories[10].element = 'Earth';
    deploy(state, opponent, 13, 'card_70', { health: 19 });
    cast(state, actor, 'card_409', 13);
    assert.deepEqual(state.destructionHistory.at(-1).coalGolemAward, { controller: opponent, fireCount: 0, amount: 0 });
    assert.equal(state.participants[opponent].crystals, wallet + 100);
    assert.equal(state.log.filter(entry => entry.kind === 'income' && entry.text.includes('from Coal Golem')).length, 1);
  });

  test(`${actor} Coal Golem activated damage honors Health protection and forecasts the beneficiary without mutation`, () => {
    const state = fixture(actor);
    deploy(state, actor, 5, 'card_85');
    deploy(state, opponent, 10, 'card_70', { health: 15 });
    deploy(state, opponent, 15, 'card_16');
    Object.assign(state, { phase: PHASES.LANDING, hasRolled: true, commandSpaces: [5] });
    const command = { kind: 'activate', spaceId: 5, target: 10 };
    assert(applyStatus(state, makeStatus('life-ward', 'card_421', 10, opponent, state)));
    const protectedQuote = previewTerritoryCommand(state, actor, command, cards);
    assert.match(protectedQuote.summary, /Life Ward/);
    assert.equal(protectedQuote.after.participants[opponent].wallet, 1000);
    assert.equal(state.destructionHistory.length, 0);
    delete state.territories[10].status;
    const before = JSON.stringify(state);
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert(quote.ok, quote.reason);
    assert.equal(quote.after.participants[opponent].wallet, 1100);
    assert.equal(JSON.stringify(state), before);
    const result = executeTerritoryCommand(state, actor, command, cards, { expected: quote, rng: noRng });
    assert(result.ok, result.reason);
    assert.equal(state.participants[actor].crystals, 940);
    assert.equal(state.participants[opponent].crystals, quote.after.participants[opponent].wallet);
    const [record] = state.destructionHistory;
    assert.deepEqual(record.source, { kind: 'activated-ability', actor, cardId: 'card_85' });
    assert.deepEqual(record.coalGolemAward, { controller: opponent, fireCount: 2, amount: 100 });
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok, false);
  });

  test(`${actor} Coal Golem area spell payouts follow each confirmed destruction in board order`, () => {
    const state = fixture(actor);
    deploy(state, actor, 1, 'card_16', { health: 10 });
    deploy(state, actor, 5, 'card_70', { health: 10 });
    deploy(state, actor, 10, 'card_70', { health: 10 });
    deploy(state, opponent, 13, 'card_70', { health: 10 });
    deploy(state, opponent, 15, 'card_70', { health: 20 });
    assert(applyStatus(state, makeStatus('life-ward', 'card_421', 15, opponent, state)));
    cast(state, actor, 'card_465', 'area');
    assert.deepEqual(state.destructionHistory.map(record => [record.spaceId, record.coalGolemAward?.amount]),
      [[1, undefined], [5, 100], [10, 50], [13, 50]]);
    assert.equal(state.participants[actor].crystals, 1150 - cards.card_465.costCrystals);
    assert.equal(state.participants[opponent].crystals, 1050);
    assert.equal(state.territories[15].creature.health, 20);
  });

  test(`${actor} Coal Golem combat defeat gives no payout`, () => {
    const state = fixture(actor);
    deploy(state, opponent, 3, 'card_70', { health: 1 });
    deploy(state, opponent, 10, 'card_16');
    const prepared = prepareCombat(encounter(state, actor, 'card_16', 3));
    const fight = resolveCombat(prepared, { rng: noRng });
    settleCombat(state, prepared, fight, HAND_LIMIT, noRng);
    assert.equal(state.participants[opponent].crystals, 1000);
    const [record] = state.destructionHistory;
    assert.equal(record.cardId, 'card_70');
    assert.equal(record.source.kind, 'combat-strike');
    assert.equal(record.coalGolemAward, undefined);
  });

  test(`${actor} Pyre Hound halves only against current Water affinity in either combat role`, () => {
    for (const [victimId, amount] of [['card_110', 25], ['card_246', 25], ['card_245', 50], ['card_16', 50]]) {
      for (const role of ['invader', 'defender']) {
        const state = fixture(actor);
        const target = other(actor);
        const invader = role === 'invader' ? actor : target;
        const defender = other(invader);
        deploy(state, defender, 3, role === 'invader' ? victimId : 'card_83');
        for (const id of [4, 7, 8, 9, 10, 11]) deploy(state, target, id, 'card_16');
        const battle = encounter(state, invader, role === 'invader' ? 'card_83' : victimId, 3);
        // Isolate outgoing damage from normal adjacent ownership and ensure a reply.
        const prepared = prepareCombat({ ...battle, [role]: { ...battle[role], adjacencyAttack: 0 } },
          { [role]: { firstStrike: true } });
        const strike = resolveCombat(prepared, { rng: noRng }).strikes.find(strike => strike.role === role);
        assert(strike, `${victimId} / ${role}`);
        assert.equal(strike.outgoing, amount);
        assert.equal(strike.physicalHalving, amount === 25 ? true : undefined);
      }
    }
  });

  test(`${actor} Pyre Hound and Gentle Chant combine before rounding; scroll damage and scroll status ignore Pyre Hound`, () => {
    const state = fixture(actor);
    deploy(state, opponent, 3, 'card_110');
    assert(applyStatus(state, makeStatus('gentle-chant', 'card_452', actor, opponent, state)));
    const battle = encounter(state, actor, 'card_83', 3);
    const oddAttack = { ...battle, invader: { ...battle.invader, permanentAttack: 53 } };
    const critical = equipment(state, actor, 'card_83', 'card_292');
    const { strikes: [physical] } = resolveCombat(prepareCombat(oddAttack, { invader: critical }), { rng: noRng });
    assert.deepEqual([physical.attack, physical.criticalHit, physical.gentleChant, physical.physicalHalving, physical.outgoing],
      [73, true, true, true, 27]);
    assert.match(combatEffectText({ type: 'strike', ...physical }, battle), /× 0\.5 Gentle Chant × 0\.5 Pyre Hound, rounded down to 27/);
    for (const [itemId, outgoing] of [['card_274', 22], ['card_307', 0]]) {
      const loadout = { invader: equipment(state, actor, 'card_83', itemId) };
      const { strikes: [scroll] } = resolveCombat(prepareCombat(battle, loadout), { rng: noRng });
      assert.deepEqual([scroll.damageType, scroll.outgoing, scroll.physicalHalving], ['scroll', outgoing, undefined]);
      if (itemId === 'card_307') assert.deepEqual([scroll.scrollPayload.status, scroll.scrollPayload.applied], ['sleep', true]);
    }
  });

  test(`${actor} Pyre Hound checks before defenses and becomes an ordinary striker in effect-free combat`, () => {
    const state = fixture(actor);
    deploy(state, opponent, 3, 'card_112');
    const wetBattle = encounter(state, actor, 'card_83', 3);
    const heavyShield = equipment(state, opponent, 'card_112', 'card_321');
    const { strikes: [shielded] } = resolveCombat(prepareCombat(wetBattle, { defender: heavyShield }), { rng: noRng });
    assert.deepEqual([shielded.outgoing, shielded.reduction, shielded.receivedDamage], [25, true, 12]);
    const cloak = equipment(state, opponent, 'card_112', 'card_296');
    const { strikes: [neutral] } = resolveCombat(prepareCombat(wetBattle, { defender: cloak }), { rng: noRng });
    assert.deepEqual([neutral.outgoing, neutral.physicalHalving], [50, undefined]);
    deploy(state, opponent, 3, 'card_139');
    const effectFree = encounter(state, actor, 'card_83', 3);
    const { strikes: [physical] } = resolveCombat(prepareCombat(effectFree), { rng: noRng });
    assert.deepEqual([physical.outgoing, physical.physicalHalving], [50, undefined]);
  });
}

test('Pyre Hound follows public Rival predictions without live state or match RNG changes', () => {
  const state = fixture('rival');
  deploy(state, 'player', 3, 'card_110');
  give(state, 'rival', 'card_274');
  const battle = encounter(state, 'rival', 'card_83', 3);
  const snapshot = rivalPublicState(state);
  const liveBefore = JSON.stringify(state);
  const publicBefore = JSON.stringify(snapshot);
  const plan = equipmentPlan(snapshot, publicBattle(battle), 'invader', cards);
  assert(Number.isFinite(plan.score));
  assert.equal(JSON.stringify(state), liveBefore);
  assert.equal(JSON.stringify(snapshot), publicBefore);
  const loadout = { invader: plan.equipment };
  assert.deepEqual(sampleCombatSetup(battle, loadout, noRng), {});
  const live = resolveCombat(prepareCombat(battle, loadout), { rng: noRng });
  const projected = resolveCombat(prepareCombat(publicBattle(battle), loadout), { rng: noRng });
  assert.deepEqual(projected.attackTotals, live.attackTotals);
  assert.deepEqual(projected.strikes, live.strikes);
});
