import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { checkInvasion, checkSummon, commitInvasion, executeTerritoryCommand, PHASES,
  previewTerritoryCommand, summonCreature } from '../rules.js';
import { createSession } from '../session.js';
import { createInitialState } from '../state.js';

const fixedDecks = validateFixedDecks(JSON.parse(readFileSync(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url))));
const creatureId = 'card_94';
const creature = { ...fixedDecks.cardsById[creatureId], summonRequirements: { ownedTerrains: ['Fire', 'Fire', 'Earth'], discardCount: 2 } };
const [fireLily] = JSON.parse(readFileSync(new URL('../assets/power-crystals-rival-only.json', import.meta.url))).cards;
const defensiveCards = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-i.json', import.meta.url))).cards;
const ferryman = defensiveCards.find(card => card.id === 'card_115');
const iceBeast = defensiveCards.find(card => card.id === 'card_242');
const equipmentConflictCards = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-k.json', import.meta.url))).cards;
const giftImp = equipmentConflictCards.find(card => card.id === 'card_209');
const scholar = equipmentConflictCards.find(card => card.id === 'card_178');
const cards = { ...fixedDecks.cardsById, [creatureId]: creature, [fireLily.id]: fireLily,
  [ferryman.id]: ferryman, [iceBeast.id]: iceBeast, [giftImp.id]: giftImp, [scholar.id]: scholar };
const target = 2;
const ids = copies => copies.map(copy => copy.instanceId);

function place(state, spaceId, actor, cardId = 'card_19') {
  const [instance] = expandRecipe({ [cardId]: 1 });
  const { attack, health, maxHealth } = cards[cardId];
  Object.assign(state.territories[spaceId], { owner: actor, creature: { instance, attack, health, maxHealth } });
  return instance;
}

function fixture(actor, action, incomingId = creatureId) {
  const state = createInitialState();
  const opponent = actor === 'player' ? 'rival' : 'player';
  state.activeParticipant = actor;
  state.turnOrder = [actor, opponent];
  state.phase = action === 'invade' ? PHASES.LANDING_DECISION : PHASES.LANDING;
  state.hasRolled = true;
  const participant = state.participants[actor];
  participant.position = target;
  const [incoming, first, chosen, last] = expandRecipe({ [incomingId]: 1, card_286: 3 });
  participant.hand = [incoming, first, chosen, last];
  const enemyCard = expandRecipe({ card_286: 1 })[0];
  state.participants[opponent].hand = [enemyCard];
  place(state, 1, actor);
  place(state, 5, actor);
  place(state, 3, actor);
  let outgoing;
  if (action === 'invade') {
    place(state, target, opponent);
    state.lastLanding = { id: 1, visitor: actor, spaceId: target };
  } else if (action === 'exchange') {
    outgoing = place(state, target, actor);
    state.territories[target].level = 3;
    state.commandSpaces = [target];
  }
  const command = discardInstanceIds => ({ kind: 'exchange', spaceId: target, target: incoming.instanceId, discardInstanceIds });
  const quote = discardInstanceIds => {
    if (action === 'invade') return checkInvasion(state, actor, incoming.instanceId, cards, discardInstanceIds);
    if (action === 'exchange') return previewTerritoryCommand(state, actor, command(discardInstanceIds), cards);
    return checkSummon(state, actor, incoming.instanceId, cards, discardInstanceIds);
  };
  const commit = discardInstanceIds => {
    if (action === 'invade') return commitInvasion(state, actor, state.lastLanding, incoming.instanceId, cards, discardInstanceIds);
    if (action === 'exchange') return executeTerritoryCommand(state, actor, command(discardInstanceIds), cards);
    return summonCreature(state, actor, incoming.instanceId, cards, discardInstanceIds);
  };
  return { state, participant, opponent, incoming, first, chosen, last, enemyCard, outgoing, command, quote, commit };
}

for (const action of ['summon', 'invade', 'exchange']) {
  test(`Rival ${action} requires distinct Fire and Earth land for an explicitly dealt Fire Lily`, () => {
    const { state, participant, opponent, incoming, quote, commit } = fixture('rival', action, fireLily.id);
    const before = participant.crystals;
    const fire = [state.territories[1], state.territories[5]];
    const earth = state.territories[3];
    for (const territory of fire) territory.owner = opponent;
    assert.match(quote().reason, /owned terrain/);
    assert.equal(commit().ok, false);
    for (const territory of fire) territory.owner = 'rival';
    earth.owner = opponent;
    assert.match(quote().reason, /owned terrain/);
    assert.equal(commit().ok, false);
    earth.owner = 'rival';
    const legal = quote();
    assert.equal(legal.ok, true, legal.reason);
    assert.equal(legal.cost, fireLily.costCrystals);
    assert.equal(legal.awaitingDiscards, false);
    assert.equal(commit().ok, true);
    assert.equal(participant.crystals, before - fireLily.costCrystals);
    assert(!participant.hand.includes(incoming));
  });
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Gift Imp requires owned Air for hand deployment and uses its printed assist stats without it`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, participant, opponent, incoming, quote, commit } = fixture(actor, action, giftImp.id);
      place(state, 4, opponent);
      const before = JSON.stringify(state);
      assert.match(quote().reason, /Requires owned terrain: Air/);
      assert.equal(commit().ok, false);
      assert.equal(JSON.stringify(state), before);

      const assist = checkEquipment(participant, scholar.id, incoming.instanceId, cards, state);
      assert(assist.ok, assist.reason);
      assert.deepEqual([assist.equipment.category, assist.equipment.cost, assist.equipment.attack, assist.equipment.health],
        ['Supporting creature', 40, 20, 20]);
      assert.equal(assist.equipment.beforeCombatEquipment, undefined);

      state.territories[4].owner = actor;
      const crystals = participant.crystals;
      assert.equal(quote().cost, 40);
      assert.equal(commit().ok, true);
      assert.equal(participant.crystals, crystals - 40);
      assert(!participant.hand.includes(incoming));
    }
  });

  test(`${actor} Ferryman requires owned Water for each hand deployment`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, participant, opponent, incoming, quote, commit } = fixture(actor, action, ferryman.id);
      state.territories[target].element = 'Earth';
      place(state, 7, opponent);
      const before = JSON.stringify(state);
      assert.match(quote().reason, /Requires owned terrain: Water/);
      assert.equal(commit().ok, false);
      assert.equal(JSON.stringify(state), before);

      state.territories[7].owner = actor;
      const crystals = participant.crystals;
      assert.equal(quote().cost, ferryman.costCrystals);
      assert.equal(commit().ok, true);
      assert.equal(participant.crystals, crystals - ferryman.costCrystals);
      assert(!participant.hand.includes(incoming));
    }
  });

  test(`${actor} Ice Beast requires distinct owned Water and Air for each hand deployment`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, participant, opponent, incoming, quote, commit } = fixture(actor, action, iceBeast.id);
      state.territories[target].element = 'Earth';
      place(state, 4, actor);
      place(state, 7, opponent);
      place(state, 11, opponent);
      assert.match(quote().reason, /Requires owned terrain: Water, Air/);
      assert.equal(commit().ok, false);

      state.territories[4].owner = opponent;
      state.territories[7].owner = actor;
      state.territories[11].owner = actor;
      const before = JSON.stringify(state);
      assert.match(quote().reason, /Requires owned terrain: Water, Air/);
      assert.equal(commit().ok, false);
      assert.equal(JSON.stringify(state), before);

      state.territories[4].owner = actor;
      const crystals = participant.crystals;
      assert.equal(quote().cost, iceBeast.costCrystals);
      assert.equal(commit().ok, true);
      assert.equal(participant.crystals, crystals - iceBeast.costCrystals);
      assert(!participant.hand.includes(incoming));
    }
  });

  test(`${actor} can use Ferryman and Ice Beast as Creature assists without owned terrain`, () => {
    const state = createInitialState();
    const participant = state.participants[actor];
    for (const card of [ferryman, iceBeast]) {
      participant.hand = expandRecipe({ [card.id]: 1 });
      const quote = checkEquipment(participant, 'card_183', participant.hand[0].instanceId, cards, state);
      assert.equal(quote.ok, true, quote.reason);
      assert.equal(quote.equipment.assist, true);
      assert.equal(quote.equipment.cost, card.costCrystals);
      assert.equal(quote.equipment.attack, card.attack);
      assert.equal(quote.equipment.health, card.maxHealth);
    }
  });

  for (const action of ['summon', 'invade', 'exchange']) {
    test(`${actor} ${action} checks distinct owned terrain and pays exactly the chosen copies once`, () => {
      const { state, participant, opponent, incoming, first, chosen, last, enemyCard, outgoing, quote, commit } = fixture(actor, action);
      const assertRejected = (selection, reason) => {
        const before = JSON.stringify(state);
        const result = commit(selection);
        assert.equal(result.ok, false);
        assert.match(result.reason, reason);
        assert.equal(JSON.stringify(state), before);
      };

      const fireLand = state.territories[5];
      fireLand.owner = opponent;
      assert.match(quote().reason, /owned terrain/);
      assertRejected(ids([chosen, last]), /owned terrain/);
      fireLand.owner = actor;

      const pending = quote();
      assert.equal(pending.ok, true);
      assert.equal(pending.awaitingDiscards, true);
      assert.equal(pending.discardCount, 2);
      assert.deepEqual(pending.discardOptions, [first, chosen, last]);
      assert.deepEqual(pending.discards, []);
      assertRejected(undefined, /required cards/);
      assertRejected(ids([chosen]), /exactly 2/);
      assertRejected(ids([chosen, chosen]), /distinct/);
      assertRejected(ids([chosen, incoming]), /still in your hand/);
      assertRejected(ids([chosen, enemyCard]), /still in your hand/);

      const selection = ids([last, chosen]);
      const payment = quote(selection);
      assert.equal(payment.ok, true);
      assert.equal(payment.awaitingDiscards, false);
      assert.deepEqual(payment.discards, [last, chosen]);
      participant.hand.pop();
      assertRejected(selection, /still in your hand/);
      participant.hand.push(last);
      assert.equal(commit(selection).ok, true);
      assert.equal(participant.crystals, 200 - creature.costCrystals);
      assert.deepEqual(participant.spent, [last, chosen]);
      assert.deepEqual(participant.hand, outgoing ? [first, outgoing] : [first]);
      assert.equal(state.boardActionUsed, true);
      if (action === 'invade') assert.equal(state.equipmentDecision.battle.invader.instance, incoming);
      else assert.equal(state.territories[target].creature.instance, incoming);
      if (action === 'exchange') assert.equal(state.territories[target].level, 3);
      assertRejected(selection, /already been used|no longer current|not available|No enemy landing/);
    });
  }
}

test('a creature used as an assist ignores its ownership and discard requirements', () => {
  const state = createInitialState();
  const participant = state.participants.player;
  participant.hand = expandRecipe({ [creatureId]: 1 });
  const quote = checkEquipment(participant, 'card_183', participant.hand[0].instanceId, cards);
  assert.equal(quote.ok, true);
  assert.equal(quote.equipment.assist, true);
  assert.equal(quote.equipment.cost, creature.costCrystals);
});

test('session summon, invasion and exchange enforce explicit, current discard choices', () => {
  let state;
  const game = createSession({ cardsById: cards, rng: () => 0, render(next) { state = next; } });
  for (const action of ['summon', 'invade', 'exchange']) {
    game.start();
    const data = fixture('player', action);
    Object.assign(state, data.state);
    const { participant, incoming, first, chosen, last, command } = data;
    const selection = ids([chosen, last]);
    if (action === 'exchange') game.inspect(target);
    if (action === 'summon') game.inspectCard(incoming.instanceId);
    const preview = action === 'invade' ? ids => game.previewInvasion(incoming.instanceId, ids) : ids => game.previewCommand(command(ids));
    const confirm = action === 'invade' ? game.confirmInvasion : game.confirmCommand;
    if (action === 'summon') {
      assert.equal(game.summon(incoming.instanceId, target), false);
      assert.equal(game.summon(incoming.instanceId, target, selection), true);
    } else {
      const pending = preview();
      assert.equal(pending.awaitingDiscards, true);
      assert.equal(confirm(pending), false);
      const stale = preview(selection);
      participant.hand.pop();
      const before = JSON.stringify(state);
      assert.equal(confirm(stale), false);
      assert.equal(JSON.stringify(state), before);
      participant.hand.push(last);
      const complete = preview(selection);
      selection[0] = first.instanceId;
      assert.equal(confirm(complete), true);
    }
    assert.deepEqual(participant.spent, [chosen, last]);
  }
  game.stop();
});

test('Rival plans legal exact payments from its own public hand for each deployment path', () => {
  for (const action of ['summon', 'invade', 'exchange']) {
    const data = fixture('rival', action);
    const { state, opponent, incoming, first, chosen } = data;
    const kind = action === 'invade' ? 'landing' : 'board';
    const filter = choice => action === 'exchange' ? choice.command?.kind === 'exchange' && choice.command.target === incoming.instanceId :
      choice.type === action && choice.instanceId === incoming.instanceId;
    state.territories[5].owner = opponent;
    assert.equal(pickRival(rivalPublicState(state), kind, cards, filter), undefined);
    state.territories[5].owner = 'rival';
    const choice = pickRival(rivalPublicState(state), kind, cards, filter);
    const payment = choice.discardInstanceIds ?? choice.command?.discardInstanceIds;
    assert.deepEqual(payment, ids([first, chosen]));
    assert.equal(data.quote(payment).ok, true);
  }
});

test('live Rival turns send exact payments to summon and landing invasion commitments', () => {
  for (const action of ['summon', 'invade']) {
    let state;
    const queue = [];
    const samples = [0.75, 0];
    const game = createSession({ cardsById: cards, rng: () => samples.shift(), schedule: callback => queue.push(callback),
      render(next) { state = next; } });
    game.start();
    const { state: board, incoming, first, chosen } = fixture('rival', action);
    state.territories = board.territories;
    state.participants.rival.hand = board.participants.rival.hand;
    state.participants.rival.position = target - 1;
    if (action === 'invade') state.territories[target].level = 5;
    try {
      for (let queued = 0; queue.length && !state.participants.rival.spent.length; queued++) {
        assert.ok(queued < 50, 'session completes its action');
        queue.shift()();
      }
      assert.deepEqual(state.participants.rival.spent, [first, chosen]);
      if (action === 'invade') assert.equal(state.equipmentDecision.battle.invader.instance, incoming);
      else assert.equal(state.territories[target].creature.instance, incoming);
    } finally {
      game.stop();
    }
  }
});
