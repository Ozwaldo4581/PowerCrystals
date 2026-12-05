import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, prepareCombat } from '../combat.js';
import { deriveEconomy, landingToll } from '../economy.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, checkInvasion, checkSummon, commitEquipment, commitInvasion, completeInvasion, executeTerritoryCommand,
  getLandingDecision, payLandingToll, previewTerritoryCommand, summonCreature } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const files = ['Power_Crystals_Fixed_Decks.json', ...readdirSync(new URL('../assets/', import.meta.url))
  .filter(file => file.startsWith('power-crystals-expansion-')).map(file => `assets/${file}`)];
const cards = Object.fromEntries(files.flatMap(file => read(file).cards).map(card => [card.id, card]));
const copy = id => expandRecipe({ [id]: 1 })[0];
const opponent = actor => actor === 'player' ? 'rival' : 'player';
const spaceId = 2;
const rng = () => assert.fail('This fixture should not use live RNG');
const bones = ['card_22', 'card_30'];

function place(state, owner, id, cardId, level = 1) {
  const instance = copy(cardId);
  const { attack, health, maxHealth } = cards[cardId];
  const tile = state.territories[id];
  Object.assign(tile, { owner, level, creature: { instance, attack, health, maxHealth } });
  return tile;
}

function fixture(actor, defenderId) {
  const state = createInitialState();
  const participant = state.participants[actor];
  const adversary = state.participants[opponent(actor)];
  participant.crystals = adversary.crystals = 2000;
  participant.position = spaceId;
  Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING, hasRolled: true });
  if (defenderId) {
    place(state, adversary.id, spaceId, defenderId, 3);
    Object.assign(state, { phase: PHASES.LANDING_DECISION, lastLanding: { id: 1, visitor: actor, spaceId } });
  }
  return { state, participant, adversary, tile: state.territories[spaceId] };
}

function invade(state, actor, cardId) {
  const entrant = copy(cardId);
  state.participants[actor].hand.push(entrant);
  const commit = commitInvasion(state, actor, state.lastLanding, entrant.instanceId, cards);
  assert(commit.ok, commit.reason);
  for (const owner of [actor, opponent(actor)]) {
    const result = commitEquipment(state, owner, state.equipmentDecision, null, cards, rng);
    assert(result.ok, result.reason);
  }
  const result = completeInvasion(state, state.combatEncounter, { cardsById: cards, rng });
  assert(result.ok, result.reason);
  return state.combatResult;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Ancient Bones commits its extra hand discard once on summon and hand exchange`, () => {
    for (const exchange of [false, true]) {
      const { state, participant, adversary, tile } = fixture(actor);
      const incoming = copy('card_22'), payment = copy('card_286'), preserved = copy('card_19'), enemyCard = copy('card_286');
      participant.hand = [incoming, payment, preserved];
      adversary.hand = [enemyCard];
      const outgoing = exchange ? place(state, actor, spaceId, 'card_16', 3).creature.instance : null;
      if (exchange) state.commandSpaces = [spaceId];
      const command = discards => ({ kind: 'exchange', spaceId, target: incoming.instanceId, discardInstanceIds: discards });
      const quote = discards => exchange ? previewTerritoryCommand(state, actor, command(discards), cards) :
        checkSummon(state, actor, incoming.instanceId, cards, discards);
      const commit = discards => exchange ? executeTerritoryCommand(state, actor, command(discards), cards) :
        summonCreature(state, actor, incoming.instanceId, cards, discards);
      const pending = quote();
      assert.deepEqual([pending.ok, pending.cost, pending.discardCount, pending.awaitingDiscards], [true, 60, 1, true]);
      const before = structuredClone(state);
      for (const discards of [undefined, [incoming.instanceId], [enemyCard.instanceId], [payment.instanceId, preserved.instanceId]]) {
        assert.equal(commit(discards).ok, false);
        assert.deepEqual(state, before);
      }
      assert.equal(quote([payment.instanceId]).ok, true);
      assert.equal(commit([payment.instanceId]).ok, true);
      assert.deepEqual([participant.crystals, participant.spent, tile.creature.instance, tile.level],
        [1940, [payment], incoming, exchange ? 3 : 1]);
      assert(participant.hand.includes(preserved));
      assert(!participant.hand.includes(incoming) && !participant.hand.includes(payment));
      if (exchange) assert(participant.hand.includes(outgoing));
      assert.equal(commit([payment.instanceId]).ok, false);
      assert.deepEqual(participant.spent, [payment]);
    }
  });

  test(`${actor} both Bones reject ordinary hand invasion and normal creature movement`, () => {
    for (const cardId of bones) {
      const { state, participant } = fixture(actor, 'card_16');
      const creature = copy(cardId), payment = copy('card_286');
      participant.hand = [creature, payment];
      const before = structuredClone(state);
      assert.match(checkInvasion(state, actor, creature.instanceId, cards, [payment.instanceId]).reason, /Defensive and cannot invade/);
      assert.equal(commitInvasion(state, actor, state.lastLanding, creature.instanceId, cards, [payment.instanceId]).ok, false);
      assert.deepEqual(state, before);
      state.phase = PHASES.LANDING;
      place(state, actor, 3, cardId);
      state.commandSpaces = [3];
      const move = { kind: 'move', spaceId: 3, target: 4 };
      assert.match(previewTerritoryCommand(state, actor, move, cards).reason, /Defensive and cannot use normal movement/);
      assert.equal(executeTerritoryCommand(state, actor, move, cards).ok, false);
    }
  });

  test(`${actor} printed equipment bans permit armor, Bone Brooch, forced transfers, and Creature assist where applicable`, () => {
    const { state, participant, adversary } = fixture(actor, 'card_22');
    const weapon = copy('card_288'), scroll = copy('card_274'), armor = copy('card_286'), brooch = copy('card_295');
    participant.hand = [weapon, scroll, armor, brooch];
    const equip = (creature, item) => checkEquipment(participant, creature, item.instanceId, cards, state);
    for (const cardId of [...bones, 'card_95']) {
      assert.match(equip(cardId, scroll).reason, /Forbidden equipment category: Scroll/);
      assert.equal(equip(cardId, armor).ok, true);
      const equipped = equip(cardId, brooch).equipment;
      assert.deepEqual([equipped.instance, equipped.category, equipped.cost], [brooch, 'Tool', 60]);
      const support = copy(cardId);
      participant.hand.push(support);
      const assisted = equip('card_183', support);
      assert.deepEqual([assisted.ok, assisted.equipment.assist, assisted.equipment.cost, assisted.equipment.health],
        [true, true, cards[cardId].costCrystals, cards[cardId].maxHealth]);
      assert.match(equip('card_16', support).reason, /does not have Creature assist/);
    }
    for (const id of bones) assert.match(equip(id, weapon).reason, /Forbidden equipment category: Weapon/);
    assert.equal(equip('card_95', weapon).ok, true);
    place(state, adversary.id, 3, 'card_26');
    assert.deepEqual([equip('card_22', brooch).equipment.cost, equip('card_183', participant.hand[4]).equipment.cost], [90, 120]);

    const gift = copy('card_209');
    const battle = describeLandingCombat(state, state.lastLanding, gift, cards[gift.cardId], cards);
    const prepared = prepareCombat(battle, { invader: equip(gift.cardId, scroll).equipment });
    assert.equal(prepared.defender.equipment.instance, scroll);
    assert.equal(prepared.equipmentEvents[0].outcome, 'transferred');
    assert.equal(prepared.invader.equipment, null);
  });

  test(`${actor} Bones have zero official toll without creating a compulsory payment`, () => {
    for (const cardId of bones) {
      const direct = fixture(actor, cardId);
      const { state, participant, adversary } = direct;
      assert(applyStatus(state, makeStatus('heavy-toll', 'card_383', spaceId, adversary.id, state)));
      const land = deriveEconomy(state).territories[spaceId];
      assert(land.value > 0);
      assert.equal(land.toll, 0);
      assert.equal(deriveEconomy(rivalPublicState(state)).territories[spaceId].toll, 0);
      assert.equal(landingToll(state, actor, spaceId), 0);
      const decision = getLandingDecision(state, actor);
      assert.equal(decision.toll, 0);
      assert.equal(payLandingToll(state, actor, decision.landing).toll, 0);
      assert.deepEqual([state.pendingObligations, state.tollObligation, participant.crystals, adversary.crystals],
        [[], null, 2000, 2000]);
      assert.equal(state.log.some(event => event.kind === 'toll'), false);

      const failed = fixture(actor, cardId);
      const result = invade(failed.state, actor, 'card_19');
      assert.equal(result.outcome, 'retreat');
      assert.equal(failed.tile.creature.instance.cardId, cardId);
      assert.equal(result.record.events.some(event => event.type === 'landing_toll'), false);
      assert.deepEqual([failed.state.pendingObligations, failed.state.tollObligation], [[], null]);
    }
  });

  test(`${actor} a surviving Bones defender restores its zero toll after a temporary combat identity`, () => {
    for (const cardId of bones) {
      const { state, adversary, tile } = fixture(actor, cardId);
      assert(applyStatus(state, makeStatus('beast-form', 'card_413', adversary.id, adversary.id, state)));
      const { fight, outcome, record } = invade(state, actor, 'card_19');
      assert.equal(fight.defender.identity.combatDefinition.id, 'card_56');
      assert.equal(fight.defender.identity.permanentDefinition.id, cardId);
      assert.equal(outcome, 'defended');
      assert.equal(tile.creature.instance.cardId, cardId);
      assert.equal(landingToll(state, actor, spaceId), 0);
      assert.equal(record.events.some(event => event.type === 'landing_toll'), false);
    }
  });
}
