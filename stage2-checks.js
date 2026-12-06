import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState, totalPower } from './state.js';
import { dealOpeningHands } from './opening-deal.js';
import { canDiscard, canEndTurn, canRoll, chooseTurnOrder, PHASES } from './rules.js';
import { createSession } from './pre-spell-fixtures.js';
import { createHandsView } from './hands-view.js';
import { renderLog } from './ui.js';

import { createCheckReport } from './check-report.js';

const fileInput = document.querySelector('#approved');
const comparison = document.querySelector('#comparison');
const sides = ['player', 'rival'];
const handShell = () => {
  const hand = document.createElement('div');
  hand.innerHTML = '<header><h3 id="hands-title"></h3><span class="hand-count"></span></header>';
  return hand;
};
const opposite = id => id === 'player' ? 'rival' : 'player';
const { assert, equal, check, finish, fail } = createCheckReport({ normalize: ordered });

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
  }
  return value;
}

const ids = cards => cards.map(c => c.instanceId);
const stamps = state => new Set(sides.flatMap(id => {
  const { hand, drawPile, spent } = state.participants[id];
  return ids([...hand, ...drawPile, ...spent]);
}));
const sizes = ({ hand, drawPile, spent }) => [hand.length, drawPile.length, spent.length];
const tally = cards => cards.reduce((counts, { cardId }) => {
  counts[cardId] = (counts[cardId] ?? 0) + 1;
  return counts;
}, {});
const boardState = state => sides.map(id => {
  const p = state.participants[id];
  return [p.position, p.crystals, totalPower(state, id), p.lapsCompleted, p.checkpoints.A, p.checkpoints.B];
});
const entries = (state, kind) => state.log.filter(e => e.kind === kind);
const recipeFor = ({ decksById }, id) => decksById[id === 'player' ? 'starter_fire_earth' : 'rival_fixed'].recipe;

function harness(reference, coin = [0], playerDie = 0, rivalDie = 0) {
  let state;
  let now = 0;
  let samples = 0;
  const queue = [];
  const random = [];
  const game = createSession({
    decksById: reference.decksById,
    shuffleRng: () => 0.9999, // Fisher–Yates swaps each card with itself in this fixture only.
    rng() {
      if (!random.length) throw new Error('Unexpected coin or die sample');
      samples++;
      return random.shift();
    },
    schedule(fn, delay) { queue.push({ fn, at: now + delay }); },
    render(next) { state = next; },
  });
  let starts = 0;
  function tick() {
    queue.sort((a, b) => a.at - b.at);
    const next = queue.shift();
    if (!next) throw new Error('No scheduled callback');
    now = next.at;
    next.fn();
    if (state.exchangeVisit?.actor === 'player') equal(game.tradeAtExchange(state.exchangeVisit, null), true, 'pass to keep the deck fixture trade-free');
  }
  return {
    game,
    get state() { return state; },
    get queued() { return queue.length; },
    get samples() { return samples; },
    tick,
    start() {
      random.push(coin[starts++]);
      game.start();
    },
    roll() {
      random.push(playerDie);
      equal(game.roll(), true, 'Player rolled');
      this.drain();
    },
    allowRival() { random.push(rivalDie); },
    drain() {
      for (let budget = 64; queue.length; tick()) {
        if (--budget === 0) throw new Error('Callbacks did not settle');
      }
    },
    playerTurn() {
      this.roll();
      equal(game.end(), true, 'Player ended turn');
      const handoff = JSON.stringify(state);
      equal(game.end(), false, 'duplicate End Turn rejected');
      equal(JSON.stringify(state), handoff, 'duplicate End Turn does not draw or hand off twice');
      this.allowRival();
      this.drain();
    },
  };
}

function discard(h, card, drawId = h.state.pendingDiscard.drawId) {
  const before = boardState(h.state);
  h.game.inspectCard(card.instanceId);
  equal(h.game.confirmDiscard(card.instanceId, drawId), true, 'confirm exact copy');
  equal(boardState(h.state), before, 'no board, wallet or power change');
  equal(h.state.phase, PHASES.SPELL, 'same turn enters Spell');
}

function run(reference) {
  const { cardsById, decksById, catalogCounts } = reference;
  check('1. Shipped catalog and per-ID recipe validation', () => {
    // The production loader has already compared every recipe entry against APPROVED_COPIES.
    equal(catalogCounts, { creature: 18, item: 6, spell: 8 }, 'all 32 definitions');
    equal(decksById.starter_fire_earth.counts, { ids: 26, total: 50, creature: 28, item: 9, spell: 13 }, 'Player counts');
    equal(decksById.rival_fixed.counts, { ids: 18, total: 50, creature: 36, item: 6, spell: 8 }, 'Rival counts');
    const player = recipeFor(reference, 'player');
    const rival = recipeFor(reference, 'rival');
    equal(Object.keys(player).filter(id => Object.hasOwn(rival, id)).sort(),
      ['16', '18', '19', '94', '96', '161', '183', '286', '289', '384', '409', '410'].map(n => `card_${n}`).sort(), '12 shared IDs');
    equal([player.card_286, rival.card_286], [2, 2], 'Leather Vest copies');
    equal([player.card_308, rival.card_308], [undefined, 2], 'Rock copies');
    equal(Object.values(cardsById).filter(card => card.costCrystals === 0).map(card => card.id).sort(),
      ['card_18', 'card_19', 'card_286', 'card_289', 'card_410'].sort(), 'zero-cost definitions');
    equal(cardsById.card_189.attack, 0, 'Stone Wall Attack');
    const itemStats = ({ itemType, costCrystals, printedText }) => [itemType, costCrystals, printedText];
    equal(itemStats(cardsById.card_308), ['Tool', 40, 'First strike / Attack+10 / Health+10'], 'Rock');
    equal(itemStats(cardsById.card_286), ['Armor', 0, 'Health+20'], 'Leather Vest');
    equal([cardsById.card_72.forbiddenTerrains, cardsById.card_72.forbiddenEquipment], [['Water'], ['Armor', 'Scroll']], 'Living Flame restrictions');
  });

  check('1. GDD v1.2 / Foundation GDD v0.01 display names and rarity', () => {
    const names = {
      16: 'Mercenary', 18: 'Rat', 19: 'Briar Goblin', 50: 'Skeleton Guard',
      72: 'Living Flame', 79: 'Smoke Elemental', 91: 'Minotaur Guard', 94: 'Fire Wisp',
      96: 'Fire Ogre', 108: 'Water Wisp', 112: 'Water Ogre', 158: 'Dwarf Guard',
      161: 'Earth Ogre', 183: 'Squirrel', 189: 'Stone Wall', 193: 'Treefolk',
      195: 'Raven', 238: 'Air Ogre', 261: 'Chainmail', 274: 'Fire Scroll',
      286: 'Leather Vest', 288: 'Sword', 289: 'Iron Mace', 308: 'Rock',
      347: 'Shatter', 349: 'Heal', 384: 'Sprint', 389: 'Roll 1',
      392: 'Roll 6', 409: 'Force Bolt', 410: 'Lap Bonus', 453: 'Drag',
    };
    equal(Object.fromEntries(Object.values(cardsById).map(card => [card.id, card.name])),
      Object.fromEntries(Object.entries(names).map(([id, name]) => [`card_${id}`, name])), 'display names by ID');
    equal([...new Set(Object.values(cardsById).map(card => card.rarity))], ['Common'], 'rarity');
  });

  for (const first of sides) check(`2. Opening boundary and ${first}-first draw`, () => {
    const coin = first === 'player' ? 0 : 0.5;
    const setup = createInitialState();
    dealOpeningHands(setup, decksById, () => 0.9999);
    equal(setup.activeParticipant, null, 'before either turn');
    equal(stamps(setup).size, 100, 'distinct opening instances');
    for (const id of sides) {
      const p = setup.participants[id];
      equal(sizes(p), [4, 46, 0], `${id} opening`);
      equal(tally([...p.hand, ...p.drawPile]), recipeFor(reference, id), `${id} opening copies`);
    }
    const openingIds = [...stamps(setup)].sort();
    chooseTurnOrder(setup, () => coin, { decksById });
    const h = harness(reference, [coin]);
    h.start();
    equal(h.samples, 1, 'only the coin flip has run');
    equal(h.queued, first === 'rival' ? 1 : 0, 'Rival has not acted yet');
    for (const state of [setup, h.state]) {
      equal(state.activeParticipant, first, 'active participant');
      equal(sizes(state.participants[first]), [5, 45, 0], 'first draw');
      equal(sizes(state.participants[opposite(first)]), [4, 46, 0], 'other participant still at opening');
      equal(entries(state, 'draw').length, 1, 'one logged draw');
    }
    equal([...stamps(setup)].sort(), openingIds, 'draw preserves opening instance IDs');
  });

  check('3. Player overflow blocks actions and removes exactly one duplicate instance', () => {
    const h = harness(reference);
    h.start(); h.playerTurn();
    equal(sizes(h.state.participants.player), [6, 44, 0], 'six cards before next draw');
    h.playerTurn();
    const s = h.state;
    const p = s.participants.player;
    const [copy, twin] = p.hand;
    const drawId = s.pendingDiscard?.drawId;
    equal([s.phase, s.round, ...sizes(p)], [PHASES.DRAW, 3, 7, 43, 0], 'overflow boundary');
    equal([canRoll(s, 'player'), canEndTurn(s, 'player'), h.game.roll(), h.game.end()], [false, false, false, false], 'blocked actions');
    equal(copy.cardId, twin.cardId, 'duplicate definition');
    const expectedHand = p.hand.slice(1);
    const draws = entries(s, 'draw').length;
    discard(h, copy);
    equal(h.game.confirmDiscard(copy.instanceId, drawId), false, 'double confirmation');
    h.game.inspectCard(twin.instanceId);
    equal(h.game.confirmDiscard(twin.instanceId, drawId), false, 'reopened inspector');
    equal([p.hand, p.spent, sizes(p), s.activeParticipant, s.round, entries(s, 'draw').length, entries(s, 'discard').length],
      [expectedHand, [copy], [6, 43, 1], 'player', 3, draws, 1], 'exact copy and no second draw or discard');
  });

  check('3. Rival overflow auto-discards one exact copy and completes one turn', () => {
    const h = harness(reference);
    h.start(); h.playerTurn(); h.playerTurn();
    discard(h, h.state.participants.player.hand[0]);
    h.roll(); equal(h.game.end(), true, 'handoff to Rival');
    const s = h.state;
    const r = s.participants.rival;
    equal([s.phase, s.pendingDiscard?.actor, ...sizes(r)], [PHASES.DRAW, 'rival', 7, 43, 0], 'Rival overflow before callback');
    // With this shuffle, slot 6 repeats slot 5 and slot 7 is a new definition.
    equal(r.hand.map(card => card.cardId), ['card_453', 'card_453', 'card_410', 'card_410', 'card_409', 'card_409', 'card_384'], 'fixture duplicate order');
    const publicCopies = [...r.hand];
    const before = boardState(s);
    const draws = entries(s, 'draw').length;
    const ends = entries(s, 'end').length;
    h.allowRival(); h.tick();
    assert(publicCopies.includes(r.spent[0]) && !r.hand.includes(r.spent[0]), 'one public copy moves from hand to spent');
    equal([sizes(r), entries(s, 'draw').length, boardState(s)], [[6, 43, 1], draws, before], 'only Rival discard and roll commit before movement');
    h.drain();
    equal([s.activeParticipant, s.round, r.position, entries(s, 'end').length, entries(s, 'draw').length],
      ['player', 4, 3, ends + 1, draws + 1], 'one Rival turn and one new Player draw');
  });

  check('4. Last copy leaves 6/0; next normal turn refreshes all 50 copies to 7/49', () => {
    const h = harness(reference);
    h.start();
    const s = h.state;
    const p = s.participants.player;
    // Keep the opening and first draw intact. Record cards removed by the fixture in spent,
    // so freshness is checked even against physical copies no longer available to draw.
    p.spent.push(...p.drawPile.splice(0, p.drawPile.length - 1));
    const oldIds = stamps(s);
    const last = p.drawPile.at(-1);
    h.playerTurn();
    equal(sizes(p), [6, 0, 44], 'last copy drawn without a refill');
    equal(p.hand.at(-1), last, 'exact last copy');
    const six = ids(p.hand);
    h.playerTurn();
    equal([s.round, s.phase, ...sizes(p)], [3, PHASES.DRAW, 7, 49, 44], 'refill at next Player draw');
    equal(ids(p.hand.slice(0, 6)), six, 'original six instances still held');
    const fresh = [...p.drawPile, p.hand.at(-1)];
    equal(tally(fresh), recipeFor(reference, 'player'), 'full recipe including definitions already held');
    equal([new Set(ids(fresh)).size, ids(fresh).some(id => oldIds.has(id))], [50, false], '50 fresh, unique instances');
    discard(h, p.hand.at(-1));
    equal([sizes(p), ids(p.hand)], [[6, 49, 45], six], 'discard to 6/49');
  });

  check('Presentation: hand labels and card inspector preserve zero cost and zero Attack', () => {
    const hand = handShell();
    const inspector = document.createElement('div');
    const cost = document.createElement('span');
    const view = createHandsView(hand, inspector, cost);
    const copies = ['card_18', 'card_189'].map((cardId, index) => ({ cardId, instanceId: `display-check-${index}` }));
    const data = [{ id: 'player', name: 'Player', hand: copies, remaining: 46 }, { id: 'rival', name: 'Rival', hand: [], remaining: 46 }];
    const show = selected => {
      view.show(data[0], cardsById, selected, () => {}, new Set());
      view.inspect(data, cardsById, selected);
    };
    const field = label => [...inspector.querySelectorAll('dt')].find(dt => dt.textContent === label)?.nextElementSibling?.textContent;
    show(copies[0].instanceId);
    equal([...hand.querySelectorAll('.hand-card strong')].map(el => el.textContent), ['Rat', 'Stone Wall'], 'migrated hand names');
    equal(hand.querySelector('.hand-card .hand-cost').textContent, '0 C', 'zero cost in hand');
    equal([inspector.querySelector('h3').textContent, cost.textContent, cost.hidden, field('Cost')], ['Rat', 'Cost 0 crystals', false, undefined], 'zero cost appears only in the header');
    show(copies[1].instanceId);
    equal([inspector.querySelector('h3').textContent, field('Attack'), cost.textContent], ['Stone Wall', '0', 'Cost 30 crystals'], 'zero Attack and updated cost in card inspector');
    view.inspect(data, cardsById, null);
    equal(cost.hidden, true, 'no card cost when nothing is selected');
  });

  check('5. Inspect both hands; no pile sequence or Rival discard', () => {
    const h = harness(reference);
    h.start(); h.playerTurn(); h.playerTurn();
    const s = h.state;
    const hands = handShell();
    const inspector = document.createElement('div');
    const log = document.createElement('div');
    const view = createHandsView(hands, inspector);
    const refresh = side => {
      const data = Object.values(s.participants).map(({ id, name, hand, drawPile }) => ({ id, name, hand, remaining: drawPile.length }));
      view.show(data.find(p => p.id === side), cardsById, s.selectedInstanceId, h.game.inspectCard, new Set());
      view.inspect(data, cardsById, s.selectedInstanceId);
    };
    const before = JSON.stringify({ participants: s.participants, log: s.log, movement: s.movement, phase: s.phase });
    for (const id of sides) {
      const p = s.participants[id];
      refresh(id);
      const buttons = hands.querySelectorAll('.hand-card');
      equal(buttons.length, p.hand.length, 'only hand has selectable cards');
      equal(hands.querySelector('header span').textContent, `${p.hand.length} in hand · ${p.drawPile.length} in draw pile`, 'pile count only');
      buttons[0].click(); refresh(id);
      equal(s.selectedInstanceId, p.hand[0].instanceId, 'selected exact copy');
      equal([inspector.querySelector('h3').textContent, inspector.querySelector('.inspector-card-context').textContent],
        [cardsById[p.hand[0].cardId].name, `${p.name} · Hand slot 1`], 'actual inspector displays definition and owner');
    }
    equal(canDiscard(s, 'player', s.selectedInstanceId, s.pendingDiscard.drawId), false, 'Rival selection cannot enable confirm');
    equal(h.game.confirmDiscard(s.selectedInstanceId, s.pendingDiscard.drawId), false, 'Rival discard rejected by session');
    equal(JSON.stringify({ participants: s.participants, log: s.log, movement: s.movement, phase: s.phase }), before, 'inspection/rejection changes no game state');
    renderLog(log, s);
    equal([...log.querySelectorAll('.log-draw')].every(el => /^(Player|Rival) drew a card \(\d+ in hand\)\.$/.test(el.textContent)), true, 'no card names or pile order in draw log');
  });

  check('5. Restart during pending discard clears selection and rejects stale commands', () => {
    const h = harness(reference, [0, 0]);
    h.start(); h.playerTurn(); h.playerTurn();
    const oldIds = stamps(h.state);
    const oldChoice = h.state.participants.player.hand[0].instanceId;
    const oldDraw = h.state.pendingDiscard.drawId;
    h.game.inspectCard(oldChoice);
    h.start();
    const s = h.state;
    const fresh = JSON.stringify(s);
    h.game.inspectCard(oldChoice);
    equal(h.game.confirmDiscard(oldChoice, oldDraw), false, 'stale confirmation');
    equal(JSON.stringify(s), fresh, 'stale commands did not mutate new deal');
    equal([s.selectedInstanceId, s.pendingDiscard, ...sizes(s.participants.player), ...sizes(s.participants.rival)],
      [null, null, 5, 45, 0, 4, 46, 0], 'fresh legitimate first draw');
    equal([stamps(s).size, [...stamps(s)].some(id => oldIds.has(id))], [100, false], 'fresh deal IDs');
  });

  check('5. Restart with a Rival callback queued allows only the new Rival to act', () => {
    const h = harness(reference, [0.5, 0.5]);
    h.start(); h.start();
    const s = h.state;
    equal(h.queued, 2, 'one scheduled Rival callback per generation');
    equal(sizes(s.participants.rival), [5, 45, 0], 'new Rival first draw');
    const before = JSON.stringify(s);
    h.tick(); // Same due time; stable order runs the old callback first.
    equal([JSON.stringify(s), h.samples], [before, 2], 'old Rival cannot move, draw or sample');
    h.allowRival(); h.drain();
    equal([s.activeParticipant, s.round, s.participants.rival.position, h.samples, entries(s, 'end').length, entries(s, 'draw').length],
      ['player', 1, 1, 3, 1, 2], 'new Rival ends once and hands off to Player');
    equal(sizes(s.participants.player), [5, 45, 0], 'Player first draw after handoff');
  });

  check('6. Two full circuits using ordinary turns, draws, and discards: 500 then 820', () => {
    const h = harness(reference, [0], 0.99);
    h.start();
    const s = h.state;
    equal(boardState(s)[0], [0, 200, 200, 0, false, false], 'starting wallet and board');
    const wallet = [250, 250, 300, 500, 550, 550, 600, 820];
    for (let i = 0; i < wallet.length; i++) {
      equal([s.activeParticipant, s.round], ['player', i + 1], 'Player round start');
      if (s.pendingDiscard) discard(h, s.participants.player.hand[0]);
      h.roll();
      equal(s.lastRoll.value, 6, 'die result');
      equal(boardState(s)[0], [(i + 1) * 6 % 24, wallet[i], wallet[i], Math.floor((i + 1) / 4), i % 4 !== 3, i % 4 === 2], 'position, wallet, power, laps and checkpoints');
      equal(h.game.end(), true, 'Player end');
      equal([s.activeParticipant, s.round], ['rival', i + 1], 'no round advance until Rival ends');
      h.allowRival(); h.drain();
      equal([s.activeParticipant, s.round, s.participants.rival.position], ['player', i + 2, i + 1], 'Rival moves then hands back once');
    }
    equal(Object.values(s.territories).every(t => t.owner === null && t.creature === null), true, 'no card effects or territory claims');
  });
}

function compareApproved(reference, approved) {
  equal(approved.rulesProfile, 'foundation_v0_1', 'approved rules profile');
  equal(approved.cards.length, 32, 'approved definition count');
  equal(approved.decks.length, 2, 'approved recipe count');
  const definitions = new Map(approved.cards.map(card => [card.id, card]));
  const decks = new Map(approved.decks.map(deck => [deck.id, deck.recipe]));
  equal([...definitions.keys()].sort(), Object.keys(reference.cardsById).sort(), 'approved definition IDs');
  equal([...decks.keys()].sort(), Object.keys(reference.decksById).sort(), 'approved deck IDs');
  const discrepancies = [];
  function compare(actual, expected, location) {
    try { equal(actual, expected, location); }
    catch (error) { discrepancies.push(error.message); }
  }
  // Prompt 5 predates the migration; current display names are checked separately above.
  const withoutName = ({ name, ...fields }) => fields;
  for (const [id, card] of definitions) compare(withoutName(reference.cardsById[id]), withoutName(card), id);
  for (const [id, recipe] of decks) {
    const actual = reference.decksById[id].recipe;
    for (const cardId of new Set([...Object.keys(actual), ...Object.keys(recipe)])) {
      compare(actual[cardId], recipe[cardId], `${id} / ${cardId}`);
    }
  }
  if (discrepancies.length) throw new Error(discrepancies.join('\n'));
}

loadFixedDecks().then(reference => {
  run(reference);
  fileInput.disabled = false;
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    comparison.className = 'skip';
    comparison.textContent = 'Not run — original approved Prompt 5 JSON not selected.';
    if (!file) return;
    try {
      const text = await file.text();
      if (fileInput.files[0] !== file) return;
      compareApproved(reference, JSON.parse(text));
      comparison.className = 'pass';
      comparison.textContent = 'Pass — all non-name fields of the 32 definitions and every quantity in both recipes match the selected JSON.';
    } catch (error) {
      if (fileInput.files[0] !== file) return;
      comparison.className = 'fail';
      comparison.textContent = `Fail — ${error.message}`;
    }
  });
  finish('Independent Prompt 5 comparison and live layout are separate.');
}).catch(fail);
