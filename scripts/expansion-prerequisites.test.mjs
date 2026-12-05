import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CARD_USE, quoteCardCost } from '../card-costs.js';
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
const temporaryForms = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-m.json', import.meta.url))).cards;
const copycat = temporaryForms.find(card => card.id === 'card_13');
const ghoul = temporaryForms.find(card => card.id === 'card_176');
const entryCards = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-f.json', import.meta.url))).cards;
const titheStone = entryCards.find(card => card.id === 'card_26');
const permanentForms = JSON.parse(readFileSync(new URL('../assets/power-crystals-generated.json', import.meta.url))).cards;
const evolutionCards = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-n.json', import.meta.url))).cards;
const petrificationCards = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-o.json', import.meta.url))).cards;
const gorgon = petrificationCards.find(card => card.id === 'card_132');
const basilisk = petrificationCards.find(card => card.id === 'card_155');
const cards = { ...fixedDecks.cardsById, [creatureId]: creature, [fireLily.id]: fireLily,
  [ferryman.id]: ferryman, [iceBeast.id]: iceBeast, [giftImp.id]: giftImp, [scholar.id]: scholar,
  [copycat.id]: copycat, [ghoul.id]: ghoul, [titheStone.id]: titheStone, [gorgon.id]: gorgon, [basilisk.id]: basilisk,
  ...Object.fromEntries([...permanentForms, ...evolutionCards].map(card => [card.id, card])) };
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

for (const actor of ['player', 'rival']) {
  test(`${actor} Gorgon commits one additional discard on summon, landing invasion, and exchange`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, participant, incoming, chosen, enemyCard, quote, commit } = fixture(actor, action, gorgon.id);
      const before = structuredClone(state);
      assert.equal(quote().discardCount, 1);
      assert.equal(quote().cost, 50);
      for (const invalid of [undefined, ids([incoming]), ids([enemyCard])]) assert.equal(commit(invalid).ok, false);
      assert.deepEqual(state, before);
      assert.equal(commit(ids([chosen])).ok, true);
      assert.equal(participant.crystals, 150);
      assert.deepEqual(participant.spent, [chosen]);
      assert.equal(commit(ids([chosen])).ok, false);
      assert.deepEqual(participant.spent, [chosen]);
    }
  });

  test(`${actor} Basilisk requires owned Earth on summon, landing invasion, and exchange`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, opponent, participant, incoming, quote, commit } = fixture(actor, action, basilisk.id);
      place(state, 3, opponent);
      const before = structuredClone(state);
      assert.match(quote().reason, /Requires owned terrain: Earth/);
      assert.equal(commit().ok, false);
      assert.deepEqual(state, before);
      state.territories[3].owner = actor;
      assert.equal(quote().cost, 60);
      assert.equal(commit().ok, true);
      assert.equal(participant.crystals, 140);
      assert(!participant.hand.includes(incoming));
      assert.deepEqual(participant.spent, []);
    }
  });

  test(`${actor} Basilisk bars Scroll equipment and both C4 Hit creatures bypass deployment requirements as assists`, () => {
    const state = createInitialState();
    const participant = state.participants[actor];
    const [scroll, armor] = expandRecipe({ card_274: 1, card_286: 1 });
    participant.hand = [scroll, armor];
    assert.match(checkEquipment(participant, basilisk.id, scroll.instanceId, cards, state).reason, /Forbidden equipment category: Scroll/);
    assert.equal(checkEquipment(participant, basilisk.id, armor.instanceId, cards, state).ok, true);
    for (const card of [gorgon, basilisk]) {
      participant.hand = expandRecipe({ [card.id]: 1 });
      const quote = checkEquipment(participant, 'card_183', participant.hand[0].instanceId, cards, state);
      assert(quote.ok, quote.reason);
      assert.deepEqual([quote.equipment.assist, quote.equipment.cost, quote.equipment.attack, quote.equipment.health],
        [true, card.costCrystals, card.attack, card.maxHealth]);
    }
    place(state, 1, actor, titheStone.id);
    for (const [card, tithe] of [[gorgon, 75], [basilisk, 90]]) {
      assert.equal(quoteCardCost(state, actor, card, cards, CARD_USE.DEPLOYMENT).cost, tithe);
      assert.equal(quoteCardCost(state, actor, card, cards, CARD_USE.EQUIPMENT).cost, tithe);
    }
  });

  for (const action of ['summon', 'invade', 'exchange']) {
    test(`${actor} ${action} commits Reaper's printed discard and Bone Guardian, Quake Beast and Sword Maiden ownership`, () => {
      const reaper = fixture(actor, action, 'card_73');
      assert.equal(reaper.quote().discardCount, 1);
      assert.equal(reaper.commit().ok, false);
      assert.equal(reaper.commit(ids([reaper.chosen])).ok, true);
      assert.equal(reaper.participant.crystals, 160);
      assert.deepEqual(reaper.participant.spent, [reaper.chosen]);

      for (const [cardId, land, element] of [['card_151', 3, 'Earth'], ['card_180', 3, 'Earth'], ['card_229', 4, 'Air']]) {
        const { state, opponent, participant, quote, commit, incoming } = fixture(actor, action, cardId);
        if (cardId === 'card_151') {
          assert.match(quote().reason, /Water/);
          state.territories[target].element = 'Fire';
        }
        place(state, land, opponent);
        assert.match(quote().reason, new RegExp(`Requires owned terrain: ${element}`));
        assert.equal(commit().ok, false);
        assert.ok(participant.hand.includes(incoming));
        state.territories[land].owner = actor;
        assert.equal(commit().ok, true);
        assert.equal(participant.crystals, 200 - cards[cardId].costCrystals);
        if (cardId === 'card_229' && action !== 'invade') assert.equal(state.territories[target].status.id, 'life-ward');
      }
    });

    test(`${actor} ${action} uses the printed costs and deployment requirements of permanent generated copies`, () => {
      for (const cardId of ['card_23_1', 'card_6_1', 'card_76_1', 'card_229_1']) {
        const { state, opponent, participant, quote, commit, incoming, chosen } = fixture(actor, action, cardId);
        participant.crystals = 1000;
        if (cardId === 'card_76_1' || cardId === 'card_229_1') {
          const [first, second] = cardId === 'card_76_1' ? [1, 5] : [4, 9];
          place(state, first, actor);
          place(state, second, opponent);
          assert.match(quote().reason, /Requires owned terrain/);
          assert.equal(commit().ok, false);
          place(state, second, actor);
          assert.equal(quote().cost, 250);
          assert.equal(commit().ok, true);
        } else {
          assert.equal(quote().discardCount, 1);
          assert.equal(commit().ok, false);
          assert.equal(commit(ids([chosen])).ok, true);
          assert.deepEqual(participant.spent, [chosen]);
        }
        const deployed = action === 'invade' ? state.equipmentDecision.battle.invader : state.territories[target].creature;
        assert.equal(deployed.instance, incoming);
        assert.equal(participant.crystals, 1000 - cards[cardId].costCrystals);
      }
    });
  }

  test(`${actor} can exchange a generated occupant into hand and use it as support without its deployment requirements`, () => {
    for (const cardId of ['card_23_1', 'card_6_1', 'card_76_1', 'card_229_1']) {
      const { state, commit, participant } = fixture(actor, 'exchange', 'card_19');
      const original = place(state, target, actor, cardId);
      participant.crystals = 1000;
      assert.equal(commit().ok, true);
      assert.equal(participant.hand.at(-1), original);
      const support = checkEquipment(participant, 'card_23', original.instanceId, cards, state);
      assert.equal(support.ok, true, support.reason);
      assert.equal(support.equipment.assist, true);
      assert.equal(support.equipment.cost, cards[cardId].costCrystals);
    }
  });

  test(`${actor} pays each permanent generated form's printed Tithe Stone price for ordinary card use`, () => {
    const state = createInitialState();
    place(state, 1, actor, titheStone.id);
    for (const [cardId, expected] of [['card_23_1', 400], ['card_6_1', 500], ['card_76_1', 500], ['card_229_1', 500]]) {
      const card = cards[cardId];
      assert.equal(quoteCardCost(state, actor, card, cards, CARD_USE.DEPLOYMENT).cost, expected);
      assert.equal(quoteCardCost(state, actor, card, cards, CARD_USE.EQUIPMENT).cost, expected);
    }
  });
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
  test(`${actor} Copycat commits one other card when summoned, invading, or exchanging`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, participant, incoming, first, chosen, last, enemyCard, outgoing, quote, commit } = fixture(actor, action, copycat.id);
      const before = JSON.stringify(state);
      assert.equal(quote().discardCount, 1);
      assert.equal(quote().awaitingDiscards, true);
      assert.deepEqual(quote().discardOptions, [first, chosen, last]);
      assert.equal(commit().ok, false);
      assert.equal(commit(ids([incoming])).ok, false);
      assert.equal(commit(ids([enemyCard])).ok, false);
      assert.equal(commit(ids([chosen, last])).ok, false);
      assert.equal(JSON.stringify(state), before);

      const payment = quote(ids([chosen]));
      assert.deepEqual(payment.discards, [chosen]);
      assert.equal(commit(ids([chosen])).ok, true);
      assert.equal(participant.crystals, 190);
      assert.deepEqual(participant.spent, [chosen]);
      assert.deepEqual(participant.hand, outgoing ? [first, last, outgoing] : [first, last]);
      const permanent = action === 'invade' ? state.equipmentDecision.battle.invader : state.territories[target].creature;
      assert.equal(permanent.instance, incoming);
      assert.equal(commit(ids([chosen])).ok, false);
      assert.deepEqual(participant.spent, [chosen]);
    }
    const state = createInitialState();
    const participant = state.participants[actor];
    participant.hand = expandRecipe({ [copycat.id]: 1 });
    const assist = checkEquipment(participant, 'card_183', participant.hand[0].instanceId, cards, state);
    assert.equal(assist.ok, true, assist.reason);
    assert.deepEqual([assist.equipment.assist, assist.equipment.attack, assist.equipment.health], [true, 0, 30]);
  });

  test(`${actor} Ghoul cannot summon, invade, or exchange from hand onto Air`, () => {
    for (const action of ['summon', 'invade', 'exchange']) {
      const { state, participant, incoming, quote, commit } = fixture(actor, action, ghoul.id);
      state.territories[target].element = 'Air';
      const before = JSON.stringify(state);
      assert.match(quote().reason, /Air/);
      assert.equal(commit().ok, false);
      assert.equal(JSON.stringify(state), before);
      state.territories[target].element = 'Earth';
      assert.equal(quote().ok, true);
      assert.equal(commit().ok, true);
      assert.equal(participant.crystals, 130);
      assert(!participant.hand.includes(incoming));
    }
  });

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
