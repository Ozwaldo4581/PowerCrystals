import { CONFIG, MAP, SPACE_TYPES } from './config.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createInitialState, totalPower } from './state.js';
import { checkSummon, summonCreature, commitRoll, stepMovement, chooseTurnOrder, endTurn, ownedTerritoryCount, payLandingToll, PHASES,
  chooseRivalSummon, createSession, deferRivalForceBolts } from './pre-spell-fixtures.js';
import { renderBoard, renderInspector } from './ui.js';

import { createCheckReport } from './check-report.js';

const { assert, equal, check, finish, fail } = createCheckReport();
function fresh(actor = 'player') {
  const state = createInitialState({ legacySingleSpellPhase: true });
  chooseTurnOrder(state, () => actor === 'player' ? 0 : 0.5);
  return state;
}
function move(state, steps) {
  const actor = state.activeParticipant;
  equal(commitRoll(state, actor, () => (steps - 0.5) / 6).value, steps, 'committed die');
  while (state.movement) {
    const step = stepMovement(state);
    if (step.decision) assert(payLandingToll(state, actor, step.decision).ok, 'choose to pay the toll');
  }
  equal(state.phase, PHASES.LANDING, 'landing reached');
}
function presetHand(participant, definitions) {
  const stock = [...participant.hand, ...participant.drawPile];
  participant.hand = definitions.map(cardId => {
    const index = stock.findIndex(card => card.cardId === cardId);
    assert(index >= 0, `Fixture needs ${cardId} in the recipe`);
    return stock.splice(index, 1)[0];
  });
  participant.drawPile = stock;
  return participant.hand;
}
function harness(reference, samples, shuffleRng = () => 0.9999) {
  const queue = [];
  let state;
  const game = createSession({ ...reference,
    shuffleRng,
    rng() { assert(samples.length, 'Unexpected roll or coin flip'); return samples.shift(); },
    schedule(fn) { queue.push(fn); },
    render(next) { state = next; },
  });
  return { game, get state() { return state; }, drain() {
    for (let budget = 50; queue.length; queue.shift()()) assert(--budget > 0, 'Callbacks did not settle');
  } };
}

function run(reference) {
  const { cardsById } = reference;
  const summon = (state, instance, actor = state.activeParticipant, definitions = cardsById) =>
    summonCreature(state, actor, instance.instanceId, definitions);
  function rejected(state, instance, reason, actor, definitions) {
    const snapshot = JSON.stringify(state);
    const result = summon(state, instance, actor, definitions);
    assert(!result.ok && result.reason.includes(reason), `Expected rejection: ${reason}; got ${result.reason}`);
    equal(JSON.stringify(state), snapshot, 'rejected summon is atomic');
  }

  check('Only ordinary terrain starts with a vacant level-1, 100-crystal territory', () => {
    const state = createInitialState();
    equal(Object.keys(state.territories).length, 20, 'ordinary spaces');
    for (const space of MAP.spaces) {
      const type = SPACE_TYPES[space.type];
      const t = state.territories[space.id];
      if (type.special) equal(t, undefined, 'special space is absent from territory state');
      else equal([t.owner, t.element, t.level, t.baseValue, t.creature], [null, type.label, 1, 100, null], `space ${space.id}`);
    }
  });

  check('Player lands, pays once, places the exact copy, and can end; Rival cannot replace it', () => {
    const h = harness(reference, [0, 0, 0, 0]);
    h.game.start();
    const s = h.state;
    const p = s.participants.player;
    const r = s.participants.rival;
    const [first, twin] = presetHand(p, ['card_16', 'card_16']);
    presetHand(r, ['card_19']);
    h.game.inspectCard(twin.instanceId);
    assert(!h.game.summon(twin.instanceId, 0), 'No summon before moving');
    assert(h.game.roll(), 'roll accepted');
    assert(!h.game.summon(twin.instanceId, 1), 'No summon during the hop');
    h.drain();
    assert(!h.game.summon(twin.instanceId, 2), 'Only the actual landing destination');
    assert(h.game.summon(twin.instanceId, 1), 'Summon across affinities succeeds');
    assert(s.territories[1].creature.instance === twin && p.hand[0] === first, 'Retain physical identity and unselected twin');
    equal([p.hand.length, p.crystals, p.spent.length, ownedTerritoryCount(s, 'player'), totalPower(s, 'player'), p.position], [1, 160, 0, 1, 260, 1], 'wallet, power, count, token');
    equal([s.territories[1].creature.attack, s.territories[1].creature.health, s.territories[1].creature.maxHealth], [40, 40, 40], 'runtime stats');
    assert(Object.isFrozen(cardsById.card_16), 'definition is still immutable');
    rejected(s, first, 'already been used');
    const board = document.createElement('div');
    const inspector = document.createElement('div');
    renderBoard(board, s, h.game.inspect, cardsById);
    const cell = board.querySelector('[data-space-id="1"]');
    const name = cardsById[twin.cardId].name;
    assert(cell.classList.contains('owned') && cell.textContent.includes(name) && cell.textContent.includes('ATK 40 · HP 40') && cell.textContent.includes('Lv 1'), 'occupied tile HUD');
    cell.click(); renderInspector(inspector, s, cardsById);
    assert(inspector.textContent.includes(name) && inspector.textContent.includes('40 / 40'), 'creature inspector');
    assert(h.game.end(), 'End Turn allowed after summon'); h.drain();
    equal([r.position, r.crystals, p.crystals, s.activeParticipant, s.round, s.boardActionUsed],
      [1, 180, 180, 'player', 2, false], 'Rival paid 20 and the Player turn reset');
    assert(s.territories[1].creature.instance === twin, 'No replacement');
    equal(s.log.filter(e => e.kind === 'summon').map(e => e.text),
      [`Player summoned ${name} on space 1 (Fire) for 40 crystals.`], 'one summon logged with the definition name');
    h.game.start();
    assert(Object.values(h.state.territories).every(t => !t.owner && !t.creature), 'Restart clears ownership');
  });

  check('Wrong turn, wrong hand, item, insufficient funds and forbidden terrains reject without mutation', () => {
    const s = fresh();
    const [hearthfire, bulwark, item, free] = expandRecipe({ card_72: 1, card_189: 1, card_286: 1, card_19: 1 });
    const [rivalCopy] = expandRecipe({ card_16: 1 });
    s.participants.player.hand.push(hearthfire, bulwark, item, free);
    s.participants.rival.hand.push(rivalCopy);
    rejected(s, hearthfire, 'after landing');
    move(s, 2);
    rejected(s, hearthfire, 'Water');
    rejected(s, rivalCopy, 'own hand');
    rejected(s, rivalCopy, 'your turn', 'rival');
    rejected(s, item, 'Only creatures');
    s.participants.player.crystals = 29;
    rejected(s, bulwark, 'Requires 30 crystals');
    s.participants.player.crystals = 0;
    assert(summon(s, free).ok && s.participants.player.crystals === 0, 'zero-cost summon at an empty wallet');

    const air = fresh();
    air.participants.player.hand.push(bulwark);
    move(air, 4);
    rejected(air, bulwark, 'Air');
    const fire = fresh();
    fire.participants.player.hand.push(bulwark);
    move(fire, 1);
    assert(summon(fire, bulwark).ok && fire.territories[1].creature.attack === 0, 'zero Attack modeled on a legal off-element summon');
    for (const id of [0, 6, 12, 18]) {
      const special = fresh();
      special.participants.player.hand.push(free);
      special.participants.player.position = (id + 23) % 24;
      move(special, 1);
      rejected(special, free, 'Special spaces');
    }
  });

  const placements = [
    ['card_18', 'Rat', 'Neutral', 0, 20, 10, 10, 2],
    ['card_16', 'Mercenary', 'Neutral', 40, 40, 40, 40, 1],
    ['card_72', 'Living Flame', 'Fire', 40, 30, 50, 50, 3, 2, 'Water'],
    ['card_189', 'Stone Wall', 'Earth', 30, 0, 60, 60, 1, 4, 'Air'],
    ['card_96', 'Fire Ogre', 'Fire', 50, 30, 40, 40, 2],
  ];
  for (const [id, name, element, cost, attack, health, maxHealth, legal, forbidden, forbiddenLabel] of placements) {
    check(`${name}: printed values, exact price and terrain legality for both actors`, () => {
      const card = cardsById[id];
      equal([card.name, card.kind, card.element, card.costCrystals, card.attack, card.health, card.maxHealth],
        [name, 'creature', element, cost, attack, health, maxHealth], 'printed definition');
      if (forbidden) assert(card.printedText.includes('Defensive'), 'printed Defensive ability');
      for (const actor of ['player', 'rival']) {
        const s = fresh(actor);
        const p = s.participants[actor];
        const [copy, twin] = expandRecipe({ [id]: 2 });
        p.hand.push(copy, twin);
        p.crystals = cost;
        if (forbidden) {
          const denied = fresh(actor);
          denied.participants[actor].hand.push(copy);
          move(denied, forbidden);
          rejected(denied, copy, forbiddenLabel);
          if (actor === 'rival') equal(chooseRivalSummon(denied, cardsById), undefined, 'Rival filters forbidden terrain');
        }
        move(s, legal);
        const quoted = checkSummon(s, actor, copy.instanceId, cardsById);
        assert(quoted.ok && quoted.discards.length === 0, 'legal off-affinity quote with no discard');
        if (actor === 'rival') assert(chooseRivalSummon(s, cardsById) === copy, 'Rival accepts the same legal terrain and cost');
        assert(summon(s, copy).ok, 'exact funds suffice, with no separate purchase fee');
        const tile = s.territories[legal];
        equal([p.crystals, tile.owner, tile.creature.attack, tile.creature.health, tile.creature.maxHealth, s.boardActionUsed],
          [0, actor, attack, health, maxHealth, true], 'complete summon result');
        assert(p.hand.length === 1 && p.hand[0] === twin && tile.creature.instance === copy, 'only the selected copy moves');
        rejected(s, twin, 'already been used');
        if (id === 'card_189' && actor === 'player') {
          const board = document.createElement('div');
          const inspector = document.createElement('div');
          renderBoard(board, s, () => {}, cardsById);
          renderInspector(inspector, s, cardsById);
          equal(board.querySelector(`[data-space-id="${legal}"] .cell-stats`).textContent, 'ATK 0 · HP 60', 'zero Attack on board');
          const row = [...inspector.querySelectorAll('.row')].find(line => line.firstElementChild.textContent === 'Attack');
          equal(row?.lastElementChild.textContent, '0', 'zero Attack in territory inspector');
        }
      }
    });
  }

  check('Inspecting and canceling a legal summon are pure; rapid confirmation only commits once', () => {
    const h = harness(reference, [0, 0, 0]);
    h.game.start();
    const s = h.state;
    const [copy] = presetHand(s.participants.player, ['card_18']);
    assert(h.game.roll(), 'roll accepted'); h.drain();
    const gameplay = ({ selectedSpaceId, selectedInstanceId, ...rest }) => JSON.stringify(rest);
    const before = gameplay(s);
    h.game.inspectCard(copy.instanceId);
    assert(checkSummon(s, 'player', copy.instanceId, cardsById).ok, 'legal selection');
    h.game.inspect(1); // Deselect by inspecting the landing territory instead.
    assert(!h.game.summon(copy.instanceId, 1), 'stale confirmation cannot act after deselection');
    equal(gameplay(s), before, 'inspection, quote and cancellation leave gameplay unchanged');
    h.game.inspectCard(copy.instanceId);
    assert(h.game.summon(copy.instanceId, 1), 'first confirmation');
    const committed = JSON.stringify(s);
    assert(!h.game.summon(copy.instanceId, 1), 'repeat confirmation rejected');
    equal(JSON.stringify(s), committed, 'no second summon or payment');
    h.game.start();
    const restarted = JSON.stringify(h.state);
    h.game.inspectCard(copy.instanceId);
    assert(!h.game.summon(copy.instanceId, 1), 'old session confirmation rejected');
    equal(JSON.stringify(h.state), restarted, 'restart state untouched by old instance');
  });

  check('Renewal shuffles the full recipe without replacing hand or deployed copies', () => {
    let shuffleSamples = 0;
    const h = harness(reference, [0, 0, 0, 0, 0], () => { shuffleSamples++; return 0; });
    h.game.start();
    const s = h.state;
    const p = s.participants.player;
    const rat = [...p.hand, ...p.drawPile].find(card => card.cardId === 'card_18');
    if (!p.hand.includes(rat)) {
      const slot = p.drawPile.indexOf(rat);
      [p.hand[0], p.drawPile[slot]] = [p.drawPile[slot], p.hand[0]];
    }
    assert(h.game.roll(), 'first roll'); h.drain();
    h.game.inspectCard(rat.instanceId);
    assert(h.game.summon(rat.instanceId, 1), 'legal Rat summon');
    const occupant = s.territories[1].creature;
    deferRivalForceBolts(s);
    s.participants.rival.position = 19;
    p.spent.push(...p.drawPile.splice(0, p.drawPile.length - 1));
    const last = p.drawPile[0];
    const hand = [...p.hand];
    assert(h.game.end(), 'first handoff'); h.drain();
    equal([p.hand.length, p.drawPile.length, shuffleSamples], [5, 0, 98], 'last draw does not renew');
    assert(p.hand.at(-1) === last, 'exact last instance drawn');
    hand.push(last);
    assert(h.game.roll(), 'second roll'); h.drain();
    const oldCopies = Object.values(s.participants).flatMap(side => [...side.hand, ...side.drawPile, ...side.spent]);
    oldCopies.push(...Object.values(s.territories).flatMap(tile => tile.creature ? [tile.creature.instance] : []));
    const oldIds = new Set(oldCopies.map(card => card.instanceId));
    equal(oldIds.size, 100, 'all original copies remain accounted for');
    assert(h.game.end(), 'second handoff'); h.drain();
    equal([p.hand.length, p.drawPile.length, shuffleSamples], [6, 49, 147], 'one full 50-card shuffle at next draw');
    assert(hand.every((card, slot) => p.hand[slot] === card), 'held objects retained');
    assert(s.territories[1].creature === occupant && occupant.instance === rat, 'deployed object and copy retained');
    const renewed = [...p.drawPile, p.hand.at(-1)];
    const recipe = reference.decksById.starter_fire_earth.recipe;
    for (const [id, count] of Object.entries(recipe)) equal(renewed.filter(card => card.cardId === id).length, count, id);
    equal(new Set(renewed.map(card => card.instanceId)).size, 50, 'unique renewed IDs');
    assert(renewed.every(card => !oldIds.has(card.instanceId)), 'no prior ID reused');
  });

  check('Two claims yield exactly 240 at first qualified Base arrival with capped lap healing', () => {
    const s = fresh();
    const p = s.participants.player;
    s.participants.rival.position = 19;
    const [rat, mercenary] = expandRecipe({ card_18: 1, card_16: 1 });
    p.hand.push(rat, mercenary);
    const nextPlayerLanding = steps => {
      assert(endTurn(s, 'player').ok, 'Player ended');
      move(s, 1);
      assert(endTurn(s, 'rival').ok, 'Rival ended');
      move(s, steps);
    };
    move(s, 1);
    assert(summon(s, rat).ok, 'first claim');
    nextPlayerLanding(1);
    assert(summon(s, mercenary).ok, 'second claim');
    const deployed = s.territories[1].creature;
    deployed.health = 3;
    for (const steps of [4, 6, 6]) nextPlayerLanding(steps);
    equal([p.position, p.crystals, p.checkpoints.A, p.checkpoints.B, ownedTerritoryCount(s, 'player')],
      [18, 260, true, true, 2], 'two checkpoints paid 100 separately from Base');
    const beforeBase = p.crystals;
    nextPlayerLanding(6);
    equal([p.position, p.lapsCompleted, p.crystals - beforeBase, p.checkpoints.A, p.checkpoints.B, deployed.health],
      [0, 1, 240, false, false, 5], 'Base payment without dividends and 2 Health restored to Rat');
  });

  check('Structured summon requirements validate both ownership and discard costs before committing', () => {
    const s = fresh();
    const p = s.participants.player;
    s.participants.rival.position = 19;
    const [first, next, payment] = expandRecipe({ card_19: 1, card_72: 1, card_286: 1 });
    p.hand.push(first, next);
    const fixtureDefinitions = { ...cardsById, card_72: { ...cardsById.card_72,
      summonRequirements: { ownedTerrains: ['Fire'], discardCount: 1 },
    } };
    move(s, 1);
    rejected(s, next, 'Requires owned terrain', 'player', fixtureDefinitions);
    assert(summon(s, first).ok, 'Claim the prerequisite territory');
    endTurn(s, 'player'); move(s, 1); endTurn(s, 'rival'); move(s, 2);
    rejected(s, next, 'discarding 1 other', 'player', fixtureDefinitions);
    p.hand.push(payment);
    const pending = checkSummon(s, 'player', next.instanceId, fixtureDefinitions);
    assert(pending.ok && pending.awaitingDiscards && pending.discardOptions[0] === payment, 'quote offers the separate discard copy');
    rejected(s, next, 'Choose the required cards', 'player', fixtureDefinitions);
    const chosen = [payment.instanceId];
    const quote = checkSummon(s, 'player', next.instanceId, fixtureDefinitions, chosen);
    assert(quote.ok && !quote.awaitingDiscards && quote.discards[0] === payment, 'quote names the chosen discard copy');
    assert(summonCreature(s, 'player', next.instanceId, fixtureDefinitions, chosen).ok, 'requirements paid');
    assert(p.spent[0] === payment && p.hand.length === 0, 'discard goes to spent once');
    equal([p.crystals, ownedTerritoryCount(s, 'player')], [160, 2], 'wallet and territories');
  });

  check('Rival values affinity for defense and preserves cash when expansion is affordable', () => {
    const h = harness(reference, [0, 0, 0]);
    h.game.start();
    const s = h.state;
    const [betterHealth, match] = presetHand(s.participants.rival, ['card_16', 'card_94']);
    assert(h.game.roll(), 'Player roll'); h.drain();
    assert(h.game.end(), 'Player passes without summoning');
    h.drain();
    assert(s.territories[1].creature.instance === match, 'matching creature won over greater Health');
    assert(s.participants.rival.hand.includes(betterHealth), 'other creature retained');
    equal([s.territories[1].owner, s.participants.rival.crystals, s.activeParticipant, s.round], ['rival', 170, 'player', 2], 'Rival summoned and ended once');
    const fallback = fresh('rival');
    const r = fallback.participants.rival;
    const [rich, expensive, cheap, twin, weak] = expandRecipe({ card_158: 1, card_112: 1, card_16: 2, card_19: 1 });
    r.hand.push(rich, expensive, cheap, twin, weak);
    r.crystals = 50;
    move(fallback, 4);
    assert(chooseRivalSummon(fallback, cardsById) === weak, 'the free deployment can be worth preserving a low wallet');
    r.hand = [rich];
    equal(chooseRivalSummon(fallback, cardsById), undefined, 'no legal creature means pass');
  });

  check('Claimed land survives token movement and adds 20 crystals to a complete lap', () => {
    const s = fresh();
    const p = s.participants.player;
    s.participants.rival.position = 19;
    const [creature] = expandRecipe({ card_16: 1 });
    p.hand.push(creature);
    move(s, 1); assert(summon(s, creature).ok, 'claim fire');
    for (const steps of [6, 6, 6, 5]) {
      endTurn(s, 'player'); move(s, 1); endTurn(s, 'rival'); move(s, steps);
    }
    equal([p.position, p.lapsCompleted, p.crystals, totalPower(s, 'player'), p.checkpoints],
      [0, 1, CONFIG.startingCrystals - 40 + 100 + 220, 580, { A: false, B: false }], 'wallet, power and lap reset');
    assert(s.territories[1].creature.instance === creature, 'creature stayed at its territory');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Live layout and control checks are manual.');
}).catch(fail);
