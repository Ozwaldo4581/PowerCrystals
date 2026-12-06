import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CARD_USE, quoteCardCost } from '../card-costs.js';
import { destroyBoardCreature } from '../destruction.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { loadouts } from '../rival-candidates.js';
import { rivalPublicState } from '../rival-public.js';
import { checkActivatedAbility, checkInvasion, checkSpell, checkSummon, commitEquipment, commitInvasion, commitSpell,
  executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand, processArrival, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus, removeParticipantStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const cards = Object.fromEntries([read('../Power_Crystals_Fixed_Decks.json'),
  ...[...'abcdef'].map(wave => read(`../assets/power-crystals-expansion-${wave}.json`))]
  .flatMap(source => source.cards.map(card => [card.id, card])));
const other = actor => actor === 'player' ? 'rival' : 'player';
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const noRng = () => { throw new Error('No randomness is needed for these actions.'); };

function fixture(actor) {
  const state = createInitialState();
  state.activeParticipant = actor;
  state.turnOrder = [actor, other(actor)];
  state.phase = PHASES.SPELL;
  for (const participant of Object.values(state.participants)) participant.crystals = 1000;
  return state;
}

function deploy(state, actor, spaceId, cardId) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth };
  Object.assign(state.territories[spaceId], { owner: actor, creature });
  return creature;
}

function readyLanding(state, actor, spaceId) {
  const owner = state.territories[spaceId].owner;
  state.activeParticipant = actor;
  state.phase = owner && owner !== actor ? PHASES.LANDING_DECISION : PHASES.LANDING;
  state.lastLanding = { id: 1, visitor: actor, spaceId };
  state.participants[actor].position = spaceId;
  state.commandSpaces = owner === actor ? [spaceId] : [];
  return state.lastLanding;
}

function cast(state, actor, cardId, target) {
  const caster = state.participants[actor];
  const instance = copy(cardId);
  caster.hand.push(instance);
  const check = checkSpell(state, actor, instance.instanceId, cards);
  assert.equal(check.ok, true, check.reason);
  const quote = previewSpell(state, actor, instance.instanceId, target, cards);
  assert.equal(quote.ok, true, quote.reason);
  const before = caster.crystals;
  assert.equal(commitSpell(state, actor, instance.instanceId, target, cards, quote).ok, true);
  assert.equal(caster.crystals, before - quote.cost);
  assert.equal(caster.spent.filter(card => card === instance).length, 1);
  return { check, quote };
}

for (const actor of ['player', 'rival']) {
  const enemy = other(actor);

  test(`${actor}: Tithe Stone applies on deployment to both sides and deduplicates current sources`, () => {
    const state = fixture(actor);
    const tithe = copy('card_26');
    const participant = state.participants[actor];
    participant.hand = [tithe];
    readyLanding(state, actor, 1);
    const quote = checkSummon(state, actor, tithe.instanceId, cards);
    assert.equal(quote.cost, 60);
    assert.equal(summonCreature(state, actor, tithe.instanceId, cards, undefined, quote).ok, true);
    assert.equal(participant.crystals, 940);
    const price = (who, def) => quoteCardCost(state, who, def, cards, CARD_USE.DEPLOYMENT);
    for (const who of [actor, enemy]) {
      assert.equal(price(who, cards.card_16).cost, 40);
      assert.equal(price(who, cards.card_26).cost, 90);
      assert.equal(price(who, cards.card_344).cost, 100);
      assert.equal(price(who, { ...cards.card_16, rarity: 'Special', titheCostCrystals: 999 }).cost, 80);
    }
    deploy(state, enemy, 5, 'card_26');
    assert.deepEqual(price(enemy, cards.card_98).multipliers, [{ label: 'Tithe Stone', factor: 1.5, sourceSpaceIds: [1, 5] }]);
    assert.equal(price(enemy, cards.card_98).cost, 82);
    destroyBoardCreature(state, 1, { actor: enemy, cardId: 'card_409' });
    assert.equal(price(actor, cards.card_98).cost, 82);
    deploy(state, enemy, 5, 'card_16');
    assert.equal(price(enemy, cards.card_98).cost, 55);
  });

  test(`${actor}: Double Cost applies to the opponent, combines before rounding and expires on Base arrival`, () => {
    const state = fixture(actor);
    deploy(state, actor, 5, 'card_26');
    const { check, quote } = cast(state, actor, 'card_476', enemy);
    assert.deepEqual(check.targets.map(({ id }) => id), [enemy]);
    assert.equal(quote.cost, 105);
    assert.deepEqual(state.participants[actor].statuses, []);
    const status = (state.participants[enemy].statuses[0] ?? null);
    assert.equal(status.id, 'double-cost');
    assert.equal(status.appliedBy, actor);
    assert.equal(status.expiry.kind, 'until-base');
    const price = (who, def, adjustment) => quoteCardCost(state, who, def, cards, CARD_USE.EQUIPMENT, adjustment);
    assert.equal(price(actor, cards.card_98).cost, 82);
    assert.equal(price(enemy, cards.card_98).cost, 165);
    assert.equal(price(enemy, cards.card_98, -200).cost, 0);
    assert.equal(price(enemy, cards.card_250).cost, 150);
    assert.equal(price(enemy, cards.card_344).cost, 100);
    processArrival(state, enemy, 6);
    assert.equal((state.participants[enemy].statuses[0] ?? null), status);
    processArrival(state, enemy, 0);
    assert.deepEqual(state.participants[enemy].statuses, []);
    assert.equal(price(enemy, cards.card_98).cost, 82);
  });

  test(`${actor}: Free Summons compares printed costs of either side and expires on forced Base arrival`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 5, 'card_26');
    const { check, quote } = cast(state, actor, 'card_344', actor);
    assert.deepEqual(check.targets.map(({ id }) => id), [actor]);
    assert.equal(quote.cost, 100);
    assert.equal(state.participants[actor].statuses[0].id, 'free-summons');
    const creature = cards.card_162;
    const price = usage => quoteCardCost(state, actor, creature, cards, usage);
    assert.equal(price(CARD_USE.DEPLOYMENT).cost, 90, 'Equal printed costs do not qualify');
    const equalWithLowerEffectiveCost = { ...creature, rarity: 'Common', titheCostCrystals: 0 };
    assert.equal(quoteCardCost(state, actor, equalWithLowerEffectiveCost, cards, CARD_USE.DEPLOYMENT).cost, 60,
      'Changing the payable or reference cost does not make equal printed costs qualify');
    deploy(state, actor, 3, 'card_16');
    assert.equal(price(CARD_USE.DEPLOYMENT).cost, 90, 'A cheaper deployed creature does not qualify');
    deploy(state, enemy, 2, 'card_205');
    assert.deepEqual(price(CARD_USE.DEPLOYMENT).freeSummons, [2]);
    assert.equal(price(CARD_USE.DEPLOYMENT).cost, 0);
    assert.equal(price(CARD_USE.EQUIPMENT).cost, 90, 'Creature assist continues paying modified costs');
    processArrival(state, actor, 0, { forcedRelocation: true });
    assert.deepEqual(state.participants[actor].statuses, []);
    assert.equal(price(CARD_USE.DEPLOYMENT).cost, 90);
  });

  test(`${actor}: Free Summons commits at an empty wallet after validating all remaining requirements`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 5, 'card_26');
    cast(state, actor, 'card_344', actor);
    const { hand } = state.participants[actor];
    const creature = copy('card_194');
    hand.push(creature);
    deploy(state, actor, 4, 'card_98');
    readyLanding(state, actor, 4);
    assert.equal(checkActivatedAbility(state, actor, 4, cards).cost, 30, 'Activated prices use their own rule');

    readyLanding(state, actor, 1);
    state.participants[actor].crystals = 0;
    assert.match(checkSummon(state, actor, creature.instanceId, cards).reason, /discarding/);
    const discard = copy('card_286');
    hand.push(discard);
    const ids = [discard.instanceId];
    const restricted = { ...cards, card_194: { ...cards.card_194, forbiddenTerrains: ['Fire'] } };
    assert.match(checkSummon(state, actor, creature.instanceId, restricted, ids).reason, /cannot occupy/);
    const quote = checkSummon(state, actor, creature.instanceId, cards, ids);
    assert.equal(quote.ok, true, quote.reason);
    assert.equal(quote.cost, 0);
    assert.equal(summonCreature(state, actor, creature.instanceId, cards, ids, quote).ok, true);
    assert.equal(state.participants[actor].crystals, 0);
    assert.equal(state.territories[1].creature.instance, creature);
    assert.deepEqual(state.participants[actor].hand, []);
    assert.deepEqual(state.participants[actor].spent.filter(item => item === discard), [discard]);
  });

  for (const action of ['summon', 'exchange', 'invade']) {
    test(`${actor}: ${action} revalidates a stale price and pays the approved cost and discard once`, () => {
      const state = fixture(actor);
      cast(state, actor, 'card_344', actor);
      const participant = state.participants[actor];
      const site = 1;
      const incoming = copy('card_194');
      const discard = copy('card_286');
      participant.hand = [incoming, discard];
      const discardIds = [discard.instanceId];
      deploy(state, enemy, 5, 'card_26');
      const outgoing = action === 'exchange' ? deploy(state, actor, site, 'card_16').instance : null;
      if (action === 'invade') deploy(state, enemy, site, 'card_16');
      const landing = readyLanding(state, actor, site);
      participant.crystals = 0;
      const command = { kind: 'exchange', spaceId: site, target: incoming.instanceId, discardInstanceIds: discardIds };
      const quote = ids => action === 'exchange' ? previewTerritoryCommand(state, actor, { ...command, discardInstanceIds: ids }, cards) :
        (action === 'invade' ? checkInvasion : checkSummon)(state, actor, incoming.instanceId, cards, ids);
      const commit = expected => action === 'exchange' ? executeTerritoryCommand(state, actor, command, cards, { expected }) :
        action === 'invade' ? commitInvasion(state, actor, landing, incoming.instanceId, cards, discardIds, expected) :
          summonCreature(state, actor, incoming.instanceId, cards, discardIds, expected);
      assert.match(quote(discardIds).reason, /owned terrain/);
      deploy(state, actor, 4, 'card_16');
      assert.equal(quote().awaitingDiscards, true);
      const free = quote(discardIds);
      assert.equal(free.cost, 0);
      assert.equal(free.price.printedCost, 20);
      applyStatus(state, makeStatus('double-cost', 'card_476', actor, enemy, state));
      assert.equal(quote(discardIds).cost, 0, 'Free Summons still waives the increased crystal cost');
      removeParticipantStatus(state, actor, 'free-summons');
      participant.crystals = 60;
      assert.match(commit(free).reason, /changed/);
      assert.deepEqual(participant.hand, [incoming, discard]);
      assert.equal(participant.crystals, 60);
      const paid = quote(discardIds);
      assert.equal(paid.cost, 60);
      assert.equal(commit(paid).ok, true);
      assert.equal(participant.crystals, 0);
      assert.deepEqual(participant.hand, outgoing ? [outgoing] : []);
      assert.deepEqual(participant.spent.filter(card => card === discard), [discard]);
      if (action === 'invade') assert.equal(state.equipmentDecision.battle.cost, 60);
      assert.equal(commit(paid).ok, false);
      assert.equal(participant.crystals, 0);
    });
  }

  test(`${actor}: a staged Creature assist and equipment keep both public wallets and hands sealed`, () => {
    const state = fixture(actor);
    deploy(state, enemy, 1, 'card_16');
    const landing = readyLanding(state, actor, 1);
    const fighter = copy('card_98');
    const assist = copy('card_194');
    const tool = copy('card_250');
    const attacker = state.participants[actor];
    const defender = state.participants[enemy];
    attacker.hand = [fighter, assist];
    defender.hand = [tool];
    applyStatus(state, makeStatus('double-cost', 'card_476', actor, enemy, state));
    assert.equal(commitInvasion(state, actor, landing, fighter.instanceId, cards).ok, true);
    const first = state.equipmentDecision;
    const stale = checkEquipment(attacker, fighter.cardId, assist.instanceId, cards, state);
    assert.equal(stale.equipment.cost, 40);
    deploy(state, enemy, 5, 'card_26');
    assert.match(commitEquipment(state, actor, first, assist.instanceId, cards, noRng, stale).reason, /changed/);
    const assistQuote = checkEquipment(attacker, fighter.cardId, assist.instanceId, cards, state);
    assert.equal(assistQuote.equipment.cost, 60);
    const { crystals: attackWallet } = attacker;
    const { crystals: defendWallet } = defender;
    assert.equal(commitEquipment(state, actor, first, assist.instanceId, cards, noRng, assistQuote).ok, true);
    const publicState = rivalPublicState(state);
    assert.equal(publicState.participants[actor].crystals, attackWallet);
    assert.equal(publicState.participants[enemy].crystals, defendWallet);
    assert.deepEqual(publicState.participants[actor].hand, [assist]);
    assert.deepEqual(publicState.participants[enemy].hand, [tool]);
    assert.equal(publicState.equipmentDecision.battle.invader.equipment, undefined);
    const choices = loadouts(publicState.participants[enemy], publicState.equipmentDecision.battle.defender, cards, false, publicState);
    assert.equal(choices[1].cost, 75);
    const second = state.equipmentDecision;
    const itemQuote = checkEquipment(defender, 'card_16', tool.instanceId, cards, state);
    const revealed = commitEquipment(state, enemy, second, tool.instanceId, cards, noRng, itemQuote);
    assert.equal(revealed.ok, true, revealed.reason);
    assert.equal(attacker.crystals, attackWallet - 60);
    assert.equal(defender.crystals, defendWallet - 75);
    assert.deepEqual(attacker.hand, []);
    assert.deepEqual(defender.hand, []);
    assert.equal(commitEquipment(state, enemy, second, tool.instanceId, cards, noRng).ok, false);
  });
}

test('a spell quoted before Tithe Stone deployed rechecks its cost before payment', () => {
  const state = fixture('player');
  const caster = state.participants.player;
  const spell = copy('card_476');
  caster.hand = [spell];
  const quote = previewSpell(state, 'player', spell.instanceId, 'rival', cards);
  assert.equal(quote.cost, 70);
  deploy(state, 'rival', 1, 'card_26');
  assert.match(commitSpell(state, 'player', spell.instanceId, 'rival', cards, quote).reason, /changed/);
  assert.equal(caster.crystals, 1000);
  assert.deepEqual(caster.hand, [spell]);
  const updated = previewSpell(state, 'player', spell.instanceId, 'rival', cards);
  assert.equal(updated.cost, 105);
  assert.equal(commitSpell(state, 'player', spell.instanceId, 'rival', cards, updated).ok, true);
  assert.equal(caster.crystals, 895);
});

test('a stale sealed price reopens equipment without charging or revealing either choice', () => {
  const state = fixture('player');
  const attacker = state.participants.player;
  const defender = state.participants.rival;
  deploy(state, 'rival', 1, 'card_16');
  deploy(state, 'rival', 5, 'card_26');
  const landing = readyLanding(state, 'player', 1);
  const fighter = copy('card_16');
  const tool = copy('card_250');
  const armor = copy('card_261');
  attacker.hand = [fighter, tool];
  defender.hand = [armor];
  assert.equal(commitInvasion(state, 'player', landing, fighter.instanceId, cards).ok, true);
  const first = state.equipmentDecision;
  assert.equal(commitEquipment(state, 'player', first, tool.instanceId, cards, noRng).ok, true);
  destroyBoardCreature(state, 5, { actor: 'player', cardId: 'card_409' });
  const second = state.equipmentDecision;
  assert.match(commitEquipment(state, 'rival', second, armor.instanceId, cards, noRng).reason, /changed/);
  const refreshed = state.equipmentDecision;
  assert.equal(refreshed.role, 'invader');
  assert.notEqual(refreshed, first);
  assert.equal(state.combatEncounter, null);
  assert.deepEqual([attacker.crystals, defender.crystals], [960, 1000]);
  assert.deepEqual([attacker.hand, defender.hand], [[tool], [armor]]);
  assert.equal(commitEquipment(state, 'player', refreshed, tool.instanceId, cards, noRng).ok, true);
  assert.equal(commitEquipment(state, 'rival', state.equipmentDecision, armor.instanceId, cards, noRng).ok, true);
  assert.deepEqual([attacker.crystals, defender.crystals], [910, 990]);
  assert.deepEqual([attacker.hand, defender.hand], [[], []]);
});

test('the live Rival seals and pays its modified equipment quote from the public projection', () => {
  const queue = [];
  let state;
  const game = createSession({ cardsById: cards, rng: () => 0, schedule: fn => queue.push(fn),
    render(next) { state = next; } });
  game.start();
  const fighter = copy('card_16');
  const armor = copy('card_261');
  state.participants.player.hand = [fighter];
  state.participants.rival.hand = [armor];
  deploy(state, 'rival', 1, 'card_94');
  applyStatus(state, makeStatus('double-cost', 'card_476', 'rival', 'player', state));
  readyLanding(state, 'player', 1);
  assert.equal(game.confirmInvasion(game.previewInvasion(fighter.instanceId)), true);
  assert.equal(game.chooseEquipment(state.equipmentDecision, null), true);
  assert.equal(queue.length, 1);
  queue.shift()();
  assert.equal(state.phase, PHASES.COMBAT);
  assert.equal(state.combatEncounter.defender.equipment.instance, armor);
  assert.equal(state.combatEncounter.defender.equipment.cost, 20);
  assert.equal(state.participants.rival.crystals, 180);
  assert.deepEqual(state.participants.rival.hand, []);
  game.stop();
});
