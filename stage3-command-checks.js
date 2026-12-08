import { loadFixedDecks } from './fixed-decks.js';
import { createInitialState } from './state.js';
import { expandRecipe } from './opening-deal.js';
import { deriveEconomy } from './economy.js';
import { chooseTurnOrder, commitRoll, stepMovement, endTurn, checkCommandSite, previewTerritoryCommand,
  executeTerritoryCommand, summonCreature, payLandingToll, PHASES, createSession, chooseRivalImprovement,
  deferRivalForceBolts } from './pre-spell-fixtures.js';
import { renderBoard, renderInspector } from './ui.js';

import { createCheckReport } from './check-report.js';

const { assert, equal, check, finish, fail } = createCheckReport({ lettered: true });
const copy = (id = 'card_16') => expandRecipe({ [id]: 1 })[0];
const cmd = (kind, target, spaceId = 1) => ({ kind, spaceId, target });
const wallet = (s, actor = 'player') => s.participants[actor].crystals;
const land = (s, id) => { const { value, toll } = deriveEconomy(s).territories[id]; return [value, toll]; };
function roll(s, steps) {
  assert(commitRoll(s, s.activeParticipant, () => (steps - 0.5) / 6).ok, 'roll accepted');
  while (s.movement) {
    const step = stepMovement(s);
    assert(step.ok, 'hop advances');
    if (step.decision) assert(payLandingToll(s, step.decision.visitor, step.decision).ok, 'choose to pay the toll');
  }
}
function harness(reference, samples) {
  const queue = [];
  let state;
  const game = createSession({ ...reference, shuffleRng: () => 0.9999,
    rng() { assert(samples.length, 'unexpected coin or roll'); return samples.shift(); },
    schedule(fn) { queue.push(fn); }, render(s) { state = s; },
  });
  return { game, queue, get state() { return state; }, drain() {
    for (let budget = 80; queue.length; queue.shift()()) assert(--budget > 0, 'callbacks settled');
  } };
}

function run(reference) {
  const { cardsById } = reference;
  function claim(s, id, { actor = 'player', card = 'card_16', level = 1 } = {}) {
    const { attack, health, maxHealth } = cardsById[card];
    const creature = { instance: copy(card), attack, health, maxHealth };
    Object.assign(s.territories[id], { owner: actor, level, creature });
    return creature;
  }
  function setup({ space = 1, options, crystals = 200, start = 0, steps = 1 } = {}) {
    const s = createInitialState({ legacySingleSpellPhase: true });
    claim(s, space, options);
    Object.assign(s.participants.player, { crystals, position: start });
    chooseTurnOrder(s, () => 0);
    roll(s, steps);
    return s;
  }
  const preview = (s, command) => previewTerritoryCommand(s, 'player', command, cardsById);
  const execute = (s, command) => executeTerritoryCommand(s, 'player', command, cardsById);

  check('Owned landing is eligible, highlighted and inspectable; zero-step also qualifies', () => {
    const s = setup();
    equal(s.commandSpaces, [1], 'recorded landing');
    assert(checkCommandSite(s, 'player', 1).ok, 'owned landing command available');
    const board = document.createElement('div');
    renderBoard(board, s, () => {}, cardsById);
    equal([...board.querySelectorAll('.command-ready')].map(el => el.dataset.spaceId), ['1'], 'only eligible tile highlighted');
    const inspector = document.createElement('div');
    s.selectedSpaceId = 1;
    renderInspector(inspector, s, cardsById, () => {});
    assert(inspector.querySelector('.territory-open'), 'eligible inspector offers commands');
    claim(s, 5); s.selectedSpaceId = 5;
    renderInspector(inspector, s, cardsById, () => {});
    assert(!inspector.querySelector('.territory-open') && inspector.querySelector('.command-hint')?.textContent.includes('Not eligible'), 'ineligible land is still inspectable');
    const skipped = createInitialState(); claim(skipped, 1); chooseTurnOrder(skipped, () => 0);
    skipped.participants.player.position = 1;
    skipped.movement = { participant: 'player', path: [], index: 0 };
    assert(stepMovement(skipped).done && checkCommandSite(skipped, 'player', 1).ok, 'zero-step on owned land');
  });
  check('Passing two owned lands records both and resets on handoff', () => {
    const s = createInitialState({ legacySingleSpellPhase: true }); claim(s, 1); claim(s, 2); claim(s, 5);
    chooseTurnOrder(s, () => 0); roll(s, 3);
    equal(s.commandSpaces, [1, 2], 'visited only');
    assert(endTurn(s, 'player').ok, 'pass'); equal(s.commandSpaces, [], 'reset');
  });
  check('Landing on Base, Checkpoint A or Checkpoint B grants all owned lands only', () => {
    for (const start of [23, 5, 17]) {
      const s = createInitialState(); claim(s, 1); claim(s, 10); claim(s, 21, { actor: 'rival' });
      s.participants.player.position = start;
      chooseTurnOrder(s, () => 0); roll(s, 1);
      equal(s.commandSpaces, [1, 10], `access from ${start + 1}`);
    }
  });
  check('Passing Base or either checkpoint does not grant global access', () => {
    for (const [start, expected] of [[23, [1]], [5, []], [17, []]]) {
      const s = createInitialState(); claim(s, 1); claim(s, 10);
      s.participants.player.position = start;
      chooseTurnOrder(s, () => 0); roll(s, 2);
      equal(s.commandSpaces, expected, `route from ${start}`);
    }
  });
  check('Exchange is not global access', () => {
    const s = setup({ space: 11, start: 10, steps: 2 }); claim(s, 1);
    equal(s.commandSpaces, [11], 'only visited land');
    assert(!checkCommandSite(s, 'player', 1).ok, 'remote tile unavailable');
  });
  check('Level 1→2 costs 100; unchained value 200 and toll 60', () => {
    const s = setup({ crystals: 100 });
    const creature = s.territories[1].creature;
    Object.assign(creature, { attack: 49, health: 17, maxHealth: 44 });
    const command = cmd('improve', 2);
    const q = preview(s, command); assert(q.ok, 'preview');
    equal([q.cost, q.before.territories[1].value, q.before.territories[1].toll, q.after.participants.player.wallet, q.after.participants.player.totalPower],
      [100, 100, 20, 0, 200], 'quote shows exact spending and power');
    assert(execute(s, command).ok, 'commit'); equal(land(s, 1), [200, 60], 'new land and toll');
    assert(s.territories[1].creature === creature, 'same occupant');
    equal([wallet(s), creature.attack, creature.health, creature.maxHealth], [0, 49, 17, 44], 'exact wallet and untouched stats');
  });
  check('Level 1→5 costs 1500; all ten cumulative prices match', () => {
    const table = [[100, 300, 700, 1500], [200, 600, 1400], [400, 1200], [800]];
    for (const [index, prices] of table.entries()) for (const [offset, price] of prices.entries()) {
      const level = index + 1;
      const s = setup({ options: { level }, crystals: price });
      const target = level + 1 + offset;
      const command = cmd('improve', target);
      equal(preview(s, command).cost, price, `${level} → ${target}`);
      assert(execute(s, command).ok, 'direct upgrade');
      equal([wallet(s), s.territories[1].level], [0, target], 'exact payment and chosen level');
    }
  });
  check('Level-2 land in a two-territory chain is worth 300 and charges 90', () => {
    const s = setup(); claim(s, 5);
    assert(execute(s, cmd('improve', 2)).ok, 'upgrade');
    equal([wallet(s), land(s, 1), land(s, 5)], [100, [300, 90], [150, 30]], 'chain affects value, not cost');
  });
  check('Level 5, same level, reductions and above-cap targets are rejected', () => {
    for (const [level, target] of [[5, 6], [2, 2], [2, 1], [1, 6]]) {
      const s = setup({ options: { level }, crystals: 5000 }); const before = JSON.stringify(s);
      assert(!execute(s, cmd('improve', target)).ok, 'reject invalid level');
      equal(JSON.stringify(s), before, 'rejection is pure');
    }
  });
  check('Unaffordable improvement never mutates state or creates debt', () => {
    const s = setup({ crystals: 99 }); const before = JSON.stringify(s);
    assert(!preview(s, cmd('improve', 2)).ok && !execute(s, cmd('improve', 2)).ok, 'insufficient crystals');
    equal(JSON.stringify(s), before, 'unchanged');
  });
  check('Fire→Earth costs 300 at level 1 and recalculates old and new chains', () => {
    const s = setup({ crystals: 300 }); claim(s, 5); claim(s, 3);
    const before = JSON.stringify(s);
    const q = preview(s, cmd('terrain', 'Earth')); assert(q.ok, 'quote');
    equal([q.cost, q.after.participants.player], [300, { wallet: 0, ownedValue: 400, shareValue: 0, totalPower: 400,
      chains: { Fire: 1, Water: 0, Earth: 2, Air: 0 } }], 'projected totals');
    equal(JSON.stringify(s), before, 'preview pure');
    assert(execute(s, cmd('terrain', 'Earth')).ok, 'conversion');
    equal([land(s, 5), land(s, 1), land(s, 3)], [[100, 20], [150, 30], [150, 30]], 'old and new chain tiles updated');
    for (let level = 1; level <= 5; level++) {
      const sample = setup({ crystals: 700, options: { level } });
      equal(preview(sample, cmd('terrain', 'Air')).cost, 200 + level * 100, 'exact terrain cost at each level');
      assert(!execute(sample, cmd('terrain', 'Fire')).ok && !execute(sample, cmd('terrain', 'Neutral')).ok, 'no same or unsupported terrain');
    }
  });
  check('Living Flame survives conversion to Water and Stone Wall to Air', () => {
    for (const [card, element] of [['card_72', 'Water'], ['card_189', 'Air']]) {
      const s = setup({ crystals: 400, options: { card, level: 2 } }), tile = s.territories[1];
      const creature = tile.creature; creature.health = 3; creature.attack += 6;
      const stats = JSON.stringify(creature);
      assert(execute(s, cmd('terrain', element)).ok, 'conversion may retain forbidden occupant');
      equal([tile.element, tile.level, tile.owner, JSON.stringify(creature)], [element, 2, 'player', stats], 'element changes alone');
      assert(tile.creature === creature, 'same occupant object');
      const board = document.createElement('div'); renderBoard(board, s, () => {}, cardsById);
      assert(board.querySelector('[data-space-id="1"]').getAttribute('aria-label').includes(element), 'board uses live terrain');
    }
  });
  check('Exchange heals the returned hand card, installs printed stats and keeps the level', () => {
    const s = setup({ options: { level: 3 } }); const p = s.participants.player, tile = s.territories[1];
    const outgoing = tile.creature.instance, incoming = copy('card_72');
    Object.assign(tile.creature, { attack: 70, health: 1, maxHealth: 88, status: 'fixture status' }); tile.status = 'fixture status';
    p.hand.push(incoming);
    assert(execute(s, cmd('exchange', incoming.instanceId)).ok, 'exchange');
    equal([tile.owner, tile.element, tile.level, tile.status, wallet(s)], ['player', 'Fire', 3, undefined, 160], 'land unchanged except status');
    equal(tile.creature, { instance: incoming, attack: 30, health: 50, maxHealth: 50 }, 'incoming printed stats');
    assert(tile.creature.instance === incoming && p.hand[0] === outgoing && !p.spent.length, 'same instances swapped, no destruction');
    equal(Object.keys(outgoing).sort(), ['cardId', 'instanceId'], 'hand card only carries identity');
    equal(cardsById[outgoing.cardId].health, 40, 'returned hand view resolves printed health');
    assert(endTurn(s, 'player').ok, 'finish exchange turn'); roll(s, 2);
    assert(endTurn(s, 'rival').ok, 'Rival passes'); roll(s, 1);
    assert(summonCreature(s, 'player', outgoing.instanceId, cardsById).ok, 'returned copy can be summoned later');
    equal(s.territories[2].creature, { instance: outgoing, attack: 40, health: 40, maxHealth: 40 }, 'redeployment uses printed stats, not old injuries');
  });
  check('Full six-card hand stays at six; exchange restrictions and zones enforced', () => {
    const s = setup({ space: 2, steps: 2 }), p = s.participants.player;
    const outgoing = s.territories[2].creature.instance, forbidden = copy('card_72'), incoming = copy('card_18');
    p.hand.push(forbidden, incoming, ...Array.from({ length: 4 }, () => copy()));
    const rival = copy(); s.participants.rival.hand.push(rival);
    assert(!execute(s, cmd('exchange', forbidden.instanceId, 2)).ok && !execute(s, cmd('exchange', rival.instanceId, 2)).ok, 'forbidden terrain and rival hand rejected');
    assert(execute(s, cmd('exchange', incoming.instanceId, 2)).ok, 'legal full-hand swap');
    equal([p.hand.length, p.spent.length, p.hand.at(-1) === outgoing, p.hand.includes(incoming), s.territories[2].creature.instance === incoming], [6, 0, true, false, true], 'zones and identity');
  });
  check('Adjacent move is free, vacates and resets origin, preserves injuries and destination level', () => {
    const s = setup({ options: { level: 4 }, crystals: 0 }); claim(s, 5); claim(s, 7);
    const origin = s.territories[1], dest = s.territories[2], instance = origin.creature.instance;
    Object.assign(origin.creature, { attack: 70, health: 6, maxHealth: 61, status: 'old' }); origin.status = 'old';
    dest.level = 2;
    assert(execute(s, cmd('move', 2)).ok, 'legal movement');
    equal([wallet(s), origin.level, origin.owner, origin.creature, origin.element, origin.status], [0, 1, null, null, 'Fire', undefined], 'origin cleared');
    equal([dest.level, dest.owner, dest.creature.attack, dest.creature.health, dest.creature.maxHealth, dest.creature.status], [2, 'player', 70, 6, 61, undefined], 'destination preserves state');
    assert(dest.creature.instance === instance, 'same instance');
    equal([land(s, 5), land(s, 7), land(s, 2), deriveEconomy(s).participants.player.totalPower], [[100, 20], [150, 30], [300, 90], 550], 'both chains and Power updated');
  });
  check('Creature movement does not move either token or generate landing effects', () => {
    const s = setup(); const arrival = s.lastLanding, before = s.log.length;
    assert(execute(s, cmd('move', 2)).ok, 'move');
    equal([s.participants.player.position, s.participants.rival.position], [1, 0], 'token positions');
    assert(s.lastLanding === arrival && s.tollObligation === null, 'no new landing or toll');
    equal(s.log.slice(before).map(entry => entry.kind), ['command'], 'only command log');
  });
  check('Both Defensive creatures reject normal movement', () => {
    for (const card of ['card_72', 'card_189']) {
      const s = setup({ options: { card } });
      assert(execute(s, cmd('move', 2)).reason?.includes('Defensive'), 'explicit reason');
      assert(!s.boardActionUsed, 'no action spent');
    }
  });
  check('Movement cannot cross special spaces or enter forbidden or friendly-occupied destinations', () => {
    const s = setup({ space: 5, steps: 5 });
    assert(!execute(s, cmd('move', 6, 5)).ok && !execute(s, cmd('move', 7, 5)).ok, 'checkpoint and space beyond blocked');
    assert(!execute(setup(), cmd('move', 0)).ok, 'Base blocks counterclockwise');
    const mobile = setup();
    // Both restricted foundation creatures are Defensive; use a fixture-only mobile restriction to test the independent destination gate.
    const restricted = { ...cardsById, card_16: { ...cardsById.card_16, forbiddenTerrains: ['Water'] } };
    assert(executeTerritoryCommand(mobile, 'player', cmd('move', 2), restricted).reason?.includes('Water'), 'printed restriction');
    claim(mobile, 2); assert(!execute(mobile, cmd('move', 2)).ok, 'friendly occupancy');
    claim(mobile, 2, { actor: 'rival' }); assert(preview(mobile, cmd('move', 2)).battle?.kind === 'movement_invasion', 'enemy occupancy offers an invasion');
    assert(execute(s, cmd('move', 4, 5)).ok, 'ordinary counterclockwise neighbor works');
  });
  check('Command, summon and duplicate confirmations share one normal action', () => {
    const s = setup({ steps: 2 }); const rat = copy('card_18'); s.participants.player.hand.push(rat);
    assert(execute(s, cmd('improve', 2)).ok, 'first action');
    assert(!execute(s, cmd('improve', 3)).ok && !summonCreature(s, 'player', rat.instanceId, cardsById).ok, 'no second action');
    const other = setup({ steps: 2 }); other.participants.player.hand.push(copy('card_18'));
    assert(summonCreature(other, 'player', other.participants.player.hand[0].instanceId, cardsById).ok && !execute(other, cmd('improve', 2)).ok, 'summons consume same action');
    equal([wallet(s), s.log.filter(entry => entry.kind === 'command').length], [100, 1], 'one deduction and log');
  });
  check('Affordable toll resolves before commands; unresolved debt blocks them', () => {
    for (const funds of [120, 19]) {
      const s = createInitialState(); claim(s, 1); claim(s, 2, { actor: 'rival' });
      s.participants.player.crystals = funds;
      chooseTurnOrder(s, () => 0); roll(s, 2);
      if (funds === 120) {
        equal([wallet(s), wallet(s, 'rival'), s.tollObligation.status, s.boardActionUsed], [100, 220, 'paid', false], 'toll only');
        assert(execute(s, cmd('improve', 2)).ok, 'command available');
        equal(wallet(s), 0, 'can spend exact balance');
      } else {
        equal([wallet(s), s.phase, s.tollObligation.status, s.tollObligation.remaining], [0, PHASES.PENDING_DEBT, 'pending', 1], 'cash paid first, remaining debt blocks commands');
        assert(!preview(s, cmd('improve', 2)).ok && !execute(s, cmd('move', 0)).ok, 'debt blocks commands');
      }
    }
  });
  check('Preview, cancel, superseded choices and restart protect state and action availability', () => {
    const h = harness({ cardsById }, [0, 0, 0.6, 0, 0]); h.game.start(); claim(h.state, 1);
    assert(h.game.roll(), 'roll'); h.drain(); h.game.inspect(1);
    const command = cmd('improve', 2);
    const before = JSON.stringify(h.state);
    const q = h.game.previewCommand(command); assert(q.ok, 'quote');
    h.game.cancelCommand(); assert(!h.game.confirmCommand(q), 'cancelled quote unusable');
    equal(JSON.stringify(h.state), before, 'wallet, board, hand and action untouched');
    const stale = h.game.previewCommand(command); assert(stale.ok, 'new quote');
    h.game.start(); assert(!h.game.confirmCommand(stale), 'restart invalidates quote');
    claim(h.state, 1, { actor: 'rival' }); h.game.inspect(1);
    assert(!h.game.previewCommand(command).ok, 'human blocked on Rival turn');
    h.game.start(); claim(h.state, 1);
    assert(h.game.roll(), 'fresh roll'); h.drain(); h.game.inspect(1);
    const old = h.game.previewCommand(command), latest = h.game.previewCommand(command);
    assert(old.ok && latest.ok && !h.game.confirmCommand(old) && h.game.confirmCommand(latest) && !h.game.confirmCommand(latest), 'only latest quote can commit once');
    equal([wallet(h.state), h.state.activeParticipant, h.state.territories[1].owner], [100, 'player', 'player'], 'fresh match and old Rival timer isolated');
  });
  check('Rival evaluates summon and improvement without bypassing command eligibility', () => {
    const h = harness({ cardsById }, [0.6, 0]); h.game.start(); const s = h.state;
    Object.assign(s.participants.rival, { position: 23, crystals: 300 });
    for (const [id, card] of [[1, 'card_16'], [5, 'card_96'], [10, 'card_96'], [7, 'card_112']]) claim(s, id, { actor: 'rival', card });
    claim(s, 15); h.drain();
    const upgraded = [1, 5, 10, 7].filter(id => s.territories[id].level > 1);
    equal(upgraded.length, 1, 'evaluates and commits only one improvement');
    equal(wallet(s, 'rival'), 300 - 100 * (2 ** (s.territories[upgraded[0]].level - 1) - 1), 'pays exact shared improvement cost');
    equal(s.territories[15].level, 1, 'Rival cannot upgrade enemy territory');
    const low = harness({ cardsById }, [0.6, 0]); low.game.start();
    claim(low.state, 1, { actor: 'rival' }); low.state.participants.rival.crystals = 99; low.drain();
    equal([wallet(low.state, 'rival'), low.state.territories[1].level], [99, 1], 'unaffordable improvement excluded');
    const choice = harness({ cardsById }, [0.6, 0.25]); choice.game.start();
    claim(choice.state, 1, { actor: 'rival' }); choice.state.participants.rival.crystals = 300;
    choice.state.participants.rival.hand.push(copy('card_18')); choice.drain();
    equal([choice.state.territories[2].owner, choice.state.territories[1].level, wallet(choice.state, 'rival')], ['rival', 1, 300], 'summon preferred');
    const control = createInitialState(); claim(control, 1, { actor: 'rival' }); claim(control, 2);
    control.participants.rival.crystals = 500; chooseTurnOrder(control, () => 0.6); control.participants.rival.position = 2; roll(control, 1);
    equal(chooseRivalImprovement(control, cardsById), undefined, 'remote territory ineligible');
    control.commandSpaces.push(2);
    equal(chooseRivalImprovement(control, cardsById), undefined, 'enemy ownership cannot be bypassed');
    control.commandSpaces.push(1); control.boardActionUsed = true;
    equal(chooseRivalImprovement(control, cardsById), undefined, 'action limit enforced');
  });
  check('Production loop still draws, discards, renews, summons, pays tolls and awards lap income', () => {
    const h = harness(reference, Array(9).fill(0)); h.game.start();
    const s = h.state, p = s.participants.player;
    deferRivalForceBolts(s);
    equal([p.hand.length, p.drawPile.length], [5, 45], 'opening plus first draw');
    const ratIndex = p.drawPile.findIndex(card => card.cardId === 'card_18');
    const rat = p.drawPile[ratIndex]; [p.hand[0], p.drawPile[ratIndex]] = [rat, p.hand[0]];
    const move = () => { assert(h.game.roll(), 'normal roll'); h.drain(); };
    const pass = () => { assert(h.game.end(), 'handoff'); h.drain(); };
    const discard = () => {
      const id = p.hand.at(-1).instanceId; h.game.inspectCard(id);
      assert(!h.game.roll() && h.game.confirmDiscard(id, s.pendingDiscard.drawId), 'forced overflow discard');
    };
    move(); h.game.inspectCard(rat.instanceId); assert(h.game.summon(rat.instanceId, 1), 'normal summon'); pass();
    equal([wallet(s, 'rival'), p.hand.length], [180, 5], 'Rival pays the landing toll; Player gets next draw');
    move(); pass(); equal(p.hand.length, 6, 'normal draw to cap');
    p.spent.push(...p.drawPile.splice(0, p.drawPile.length - 1));
    move(); pass(); equal([p.hand.length, p.drawPile.length], [7, 0], 'last draw does not renew'); discard();
    move(); pass(); equal([p.hand.length, p.drawPile.length], [7, 49], 'next draw renews to 50 before drawing'); discard();
    assert(s.territories[1].creature.instance === rat && p.hand.length === 6, 'deployed identity and cap preserved');
    const lap = createInitialState(); claim(lap, 1); claim(lap, 5); chooseTurnOrder(lap, () => 0);
    Object.assign(lap.participants.player, { position: 23, checkpoints: { A: true, B: true } }); roll(lap, 1);
    equal([wallet(lap), lap.participants.player.lapsCompleted], [440, 1], 'qualified Base pays 240 with two claims');
  });
}

loadFixedDecks().then(reference => {
  run(reference);
  finish('Live 1280×720 interaction is a separate manual check.');
}).catch(fail);
