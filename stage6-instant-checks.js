import { createCheckReport } from './check-report.js';
import { loadFixedDecks } from './fixed-decks.js';
import { expandRecipe } from './opening-deal.js';
import { createInitialState } from './state.js';
import { deriveEconomy } from './economy.js';
import { createSession } from './session.js';
import { createSpellView } from './spell-view.js';
import { chooseRivalSpell } from './rival-fixture-tools.js';
import { PHASES, chooseTurnOrder, discardCard, passSpell, checkSpell, previewSpell, commitSpell, commitRoll,
  stepMovement, summonCreature, checkCommandSite } from './rules.js';

const { check, equal, assert, finish, fail } = createCheckReport({ lettered: true });
const SHATTER = 'card_347', HEAL = 'card_349', BOLT = 'card_409', LAP = 'card_410';
const MERC = 'card_16', RAT = 'card_18', GUARD = 'card_50', SMOKE = 'card_79', WISP = 'card_108';
const VEST = 'card_286', SCROLL = 'card_274';
const give = (state, actor, id) => {
  const [copy] = expandRecipe({ [id]: 1 });
  state.participants[actor].hand.push(copy);
  return copy;
};
function fresh(actor = 'player') {
  const state = createInitialState();
  chooseTurnOrder(state, () => actor === 'player' ? 0 : .8);
  return state;
}

function run({ cardsById, decksById }, playMarkup) {
  const player = s => s.participants.player;
  const rival = s => s.participants.rival;
  const quote = (s, card, target) => previewSpell(s, 'player', card.instanceId, target, cardsById);
  const cast = (s, card, target) => commitSpell(s, 'player', card.instanceId, target, cardsById);
  function deploy(s, spaceId, owner, id = MERC, hp, level = 1) {
    const { attack, health, maxHealth } = cardsById[id];
    const creature = { instance: give(s, owner, id), attack, health: hp ?? health, maxHealth };
    s.participants[owner].hand.pop();
    return Object.assign(s.territories[spaceId], { owner, creature, level, status: 'fixture' });
  }

  check('Draw and overflow finish before Spell; only then can Move follow', () => {
    const s = createInitialState();
    for (let i = 0; i < 6; i++) give(s, 'player', RAT);
    const [lap] = expandRecipe({ [LAP]: 1 });
    player(s).drawPile.push(lap);
    chooseTurnOrder(s, () => 0, { decksById });
    equal([s.phase, player(s).hand.at(-1), player(s).hand.length], [PHASES.DRAW, lap, 7], 'normal draw enters overflow');
    assert(!cast(s, lap, 'player').ok && !passSpell(s, 'player').ok && !commitRoll(s, 'player').ok, 'Draw blocks spell, pass and die');
    assert(discardCard(s, 'player', player(s).hand[0].instanceId, lap.instanceId).ok, 'mandatory discard');
    equal([s.phase, player(s).hand.length, s.log.filter(e => e.kind === 'draw').length], [PHASES.SPELL, 6, 1], 'same turn advances once');
    assert(!commitRoll(s, 'player').ok, 'Spell phase blocks die');
    assert(cast(s, lap, 'player').ok && commitRoll(s, 'player', () => 0).ok, 'spell then die');
    equal(s.log.map(e => e.kind), ['system', 'turn', 'draw', 'discard', 'spell', 'roll', 'route'], 'sequence');
  });

  check('Pass permanently ends the Spell phase for the current turn', () => {
    const s = fresh(); const card = give(s, 'player', LAP);
    assert(passSpell(s, 'player').ok, 'pass once');
    const snapshot = JSON.stringify(s);
    assert(!passSpell(s, 'player').ok && !cast(s, card, 'player').ok, 'no cast after pass');
    equal(JSON.stringify(s), snapshot, 'rejection does not mutate');
    assert(commitRoll(s, 'player', () => 0).ok && !cast(s, card, 'player').ok, 'movement cannot reopen Spell');
  });

  check('Shatter pays 30 and removes the exact opposing non-creature copy', () => {
    const s = fresh(); const card = give(s, 'player', SHATTER);
    const first = give(s, 'rival', VEST), second = give(s, 'rival', VEST), other = give(s, 'rival', LAP);
    s.selectedInstanceId = second.instanceId;
    const before = JSON.stringify(s);
    const shown = quote(s, card, second.instanceId);
    assert(shown.ok && shown.target.instance === second && shown.extraCast && shown.cost === 30, 'exact copy and cost previewed');
    equal(JSON.stringify(s), before, 'preview is pure');
    assert(cast(s, card, second.instanceId).ok, 'cast commits');
    equal([player(s).crystals, player(s).spent, rival(s).hand, rival(s).spent, s.creatureDeaths, s.selectedInstanceId],
      [170, [card], [first, other], [second], [], null], 'one payment and two spent cards, no creature death');
  });

  check('Shatter cannot target creatures; a targetless spell is unavailable', () => {
    const s = fresh(); const card = give(s, 'player', SHATTER), creature = give(s, 'rival', RAT);
    assert(!checkSpell(s, 'player', card.instanceId, cardsById).ok, 'only a creature in enemy hand');
    const item = give(s, 'rival', VEST);
    const before = JSON.stringify(s);
    assert(!cast(s, card, creature.instanceId).ok && !cast(s, card, null).ok, 'cannot bypass legal targets');
    equal(JSON.stringify(s), before, 'rejection changes nothing');
    equal(checkSpell(s, 'player', card.instanceId, cardsById).targets.map(t => t.id), [item.instanceId], 'only item listed');
  });

  check('Two Shatters grant successive Extra casts with no two-spell cap', () => {
    const s = fresh(); const a = give(s, 'player', SHATTER), b = give(s, 'player', SHATTER), lap = give(s, 'player', LAP);
    const item = give(s, 'rival', VEST), spell = give(s, 'rival', HEAL);
    assert(cast(s, a, item.instanceId).ok && s.phase === PHASES.SPELL, 'first Extra cast');
    assert(cast(s, b, spell.instanceId).ok && s.phase === PHASES.SPELL, 'second Extra cast');
    assert(cast(s, lap, 'player').ok, 'third spell legal');
    equal([player(s).crystals, player(s).spent, rival(s).spent, s.phase], [140, [a, b, lap], [item, spell], PHASES.MOVE], 'both costs and all exact copies');
  });

  check('An ordinary instant spell closes Spell', () => {
    const s = fresh();
    const lap = give(s, 'player', LAP), second = give(s, 'player', LAP);
    assert(cast(s, lap, 'player').ok && s.phase === PHASES.MOVE, 'no Extra cast');
    assert(!cast(s, second, 'player').ok && player(s).hand.includes(second), 'second spell cannot be consumed');
  });

  check('Heal fully restores persistent Health without changing other stats', () => {
    for (const owner of ['player', 'rival']) {
      const s = fresh(); const heal = give(s, 'player', HEAL);
      const tile = deploy(s, 2, owner, MERC, 7, 3);
      tile.creature.maxHealth = 55;
      const original = structuredClone(tile);
      assert(!quote(s, heal, 3).ok && cast(s, heal, 2).ok, 'vacant illegal, either owner legal');
      original.creature.health = 55;
      equal([tile, player(s).crystals, s.battleHistory.length, s.log.filter(e => e.kind === 'combat-effect').length], [original, 190, 0, 0], 'only Health restored; 10 C spent');
    }
    const s = fresh(); const heal = give(s, 'player', HEAL);
    deploy(s, 1, 'player');
    assert(cast(s, heal, 1).ok && s.territories[1].creature.health === 40, 'already full is legal');
  });

  check('Force Bolt changes 40/40 to 20/40 and cannot hit friendly creatures', () => {
    const s = fresh(); const bolt = give(s, 'player', BOLT);
    const tile = deploy(s, 1, 'rival'); deploy(s, 2, 'player');
    assert(!quote(s, bolt, 2).ok && cast(s, bolt, 1).ok, 'enemy-only cast');
    equal([tile.creature.health, tile.creature.maxHealth, tile.owner, player(s).crystals, s.creatureDeaths], [20, 40, 'rival', 150, []], '20 persistent damage');
  });

  check('Lethal Force Bolt records one destruction and resets the territory', () => {
    for (const hp of [20, 9]) {
      const s = fresh(); const bolt = give(s, 'player', BOLT);
      const tile = deploy(s, 1, 'rival', MERC, hp, 3);
      const { creature, element, baseValue } = tile;
      assert(cast(s, bolt, 1).ok && !cast(s, bolt, 1).ok, 'lethal cast applies once');
      equal([creature.health, tile, s.creatureDeaths, s.battleHistory, s.tollObligation],
        [0, { owner: null, element, level: 1, baseValue, creature: null },
          [{ controller: 'rival', instance: creature.instance, kind: 'spell', spellId: BOLT, spaceId: 1 }], [], null], 'normal vacancy, not combat');
    }
  });

  check('Force Bolt ignores Water Wisp and Smoke Elemental physical defenses', () => {
    for (const [id, space] of [[WISP, 2], [SMOKE, 1]]) {
      const s = fresh(); const bolt = give(s, 'player', BOLT);
      const tile = deploy(s, space, 'rival', id, 30, 4);
      assert(cast(s, bolt, space).ok, 'cast on high-level matching terrain');
      equal([tile.creature.health, tile.level], [10, 4], 'no terrain absorption or physical modifier');
    }
  });

  check('Force Bolt destroys an injured Skeleton Guard without regeneration', () => {
    const s = fresh(); const bolt = give(s, 'player', BOLT);
    deploy(s, 1, 'rival', GUARD, 19);
    assert(cast(s, bolt, 1).ok, 'cast');
    equal([s.territories[1].creature, s.creatureDeaths.length, s.log.filter(e => e.kind === 'combat-effect').length], [null, 1, 0], 'destroyed, no combat or regeneration');
  });

  check('Force Bolt immediately updates chains, land values and Total Power', () => {
    const s = fresh(); const bolt = give(s, 'player', BOLT);
    deploy(s, 1, 'rival', MERC, 20); deploy(s, 5, 'rival');
    const snapshot = () => {
      const economy = deriveEconomy(s);
      return [economy.participants.rival.chains.Fire, economy.territories[5].value, economy.participants.rival.totalPower];
    };
    equal(snapshot(), [2, 150, 500], 'two-land chain');
    assert(cast(s, bolt, 1).ok, 'destroy linked land');
    equal(snapshot(), [1, 100, 300], 'live derived economy updated');
  });

  check('Lap Bonus uses completed laps at resolution without other lap effects', () => {
    for (const [laps, gain] of [[0, 0], [1, 50], [3, 150]]) {
      const s = fresh(); const lap = give(s, 'player', LAP);
      const tile = deploy(s, 1, 'player', MERC, 10);
      const p = player(s);
      Object.assign(p, { position: 18, checkpoints: { A: true, B: true } });
      const preview = quote(s, lap, 'player');
      assert(preview.ok, 'self-target preview');
      p.lapsCompleted = laps;
      assert(cast(s, lap, 'player').ok, 'legal even when gain is zero');
      equal([p.crystals, rival(s).crystals, p.lapsCompleted, p.position, p.checkpoints, tile.creature.health],
        [200 + gain, 200, laps, 18, { A: true, B: true }, 10], 'only bank payout and no route effects');
    }
  });

  check('A zero-crystal wallet can cast Lap Bonus', () => {
    const s = fresh(); const lap = give(s, 'player', LAP);
    Object.assign(player(s), { crystals: 0, lapsCompleted: 1 });
    assert(cast(s, lap, 'player').ok, 'zero-cost cast');
    equal([player(s).crystals, player(s).spent], [50, [lap]], 'zero payment, 50 bank income');
  });

  check('Spells leave the normal board action available', () => {
    const s = fresh(); const lap = give(s, 'player', LAP), rat = give(s, 'player', RAT);
    assert(!checkCommandSite(s, 'player', 1).ok, 'commands are not spells');
    assert(cast(s, lap, 'player').ok && commitRoll(s, 'player', () => 0).ok && stepMovement(s).done, 'cast and land');
    assert(!s.boardActionUsed && summonCreature(s, 'player', rat.instanceId, cardsById).ok && s.boardActionUsed, 'summon spends the board action normally');
  });

  check('Cancel, rejection and stale or duplicate confirmations do not spend twice', () => {
    let s;
    const game = createSession({ cardsById, rng: () => 0, render: next => { s = next; } });
    game.start();
    const card = give(s, 'player', SHATTER), item = give(s, 'rival', VEST);
    const before = JSON.stringify(s);
    const canceled = game.previewSpell(card.instanceId, item.instanceId);
    game.cancelSpell();
    assert(canceled.ok && !game.confirmSpell(canceled), 'canceled quote rejected');
    equal(JSON.stringify(s), before, 'cancel leaves phase, hand and bank unchanged');
    const stale = game.previewSpell(card.instanceId, item.instanceId);
    player(s).crystals = 29;
    const poor = JSON.stringify(s);
    assert(!game.confirmSpell(stale), 'commit rechecks wallet');
    equal(JSON.stringify(s), poor, 'failed revalidation is pure');
    player(s).crystals = 30;
    const live = game.previewSpell(card.instanceId, item.instanceId);
    assert(game.confirmSpell(live) && s.phase === PHASES.SPELL, 'cast while retaining allowance');
    const settled = JSON.stringify(s);
    assert(!game.confirmSpell(live) && !cast(s, card, item.instanceId).ok, 'old quote and consumed copy rejected');
    equal(JSON.stringify(s), settled, 'no second cast or payment');
    const next = give(s, 'player', LAP);
    const previousGame = game.previewSpell(next.instanceId, 'player');
    game.start();
    assert(!game.confirmSpell(previousGame), 'restart invalidates quote');
  });

  check('Rival uses shared costs, phase guards and a public-information policy', () => {
    let s;
    const queue = [];
    const game = createSession({ cardsById, rng: () => .8, render: next => { s = next; }, schedule: fn => queue.push(fn) });
    game.start();
    const bolt = give(s, 'rival', BOLT);
    const tile = deploy(s, 1, 'player', MERC, 10, 2);
    rival(s).crystals = 49;
    assert(!chooseRivalSpell(s, cardsById), 'Rival cannot afford Bolt');
    const wrongTurn = commitSpell(s, 'player', bolt.instanceId, 1, cardsById);
    assert(!wrongTurn.ok && !game.passSpell(), 'human cannot act during Rival Spell');
    rival(s).crystals = 50;
    const laps = give(s, 'rival', LAP);
    rival(s).lapsCompleted = 1;
    equal(chooseRivalSpell(s, cardsById)?.instanceId, laps.instanceId, 'prefer positive Lap Bonus');
    rival(s).lapsCompleted = 0;
    equal(chooseRivalSpell(s, cardsById)?.instanceId, bolt.instanceId, 'prefer valuable lethal Bolt over zero-value Lap Bonus');
    queue.shift()();
    equal([rival(s).crystals, rival(s).spent, tile.owner, s.phase, s.hasRolled, s.boardActionUsed], [0, [bolt], null, PHASES.MOVE, true, false], 'Rival pays before moving, retaining board action');
    assert(!chooseRivalSpell(s, cardsById) && !commitSpell(s, 'rival', laps.instanceId, 'rival', cardsById).ok, 'no spells once movement begins');
    const pass = fresh('rival'); give(pass, 'rival', LAP); give(pass, 'player', SCROLL);
    assert(!chooseRivalSpell(pass, cardsById), 'Pass when there is no beneficial cast');
  });

  check('Shipped dialog previews the exact target and Cancel never commits', () => {
    const shell = document.createElement('section');
    for (const id of ['spells-btn', 'pass-spells-btn', 'roll-btn', 'end-btn', 'spell-dialog']) {
      shell.append(document.importNode(playMarkup.getElementById(id), true));
    }
    document.body.append(shell);
    try {
      const [opener, pass, roll, end, dialog] = shell.children;
      let s, view;
      const game = createSession({ cardsById, rng: () => 0, render: next => { s = next; view.render(next); } });
      view = createSpellView(dialog, opener, pass, roll, end, game, cardsById);
      game.start();
      give(s, 'player', SHATTER);
      const item = give(s, 'rival', VEST), second = give(s, 'rival', VEST);
      view.render(s);
      opener.click();
      const target = dialog.querySelector('#spell-target');
      const note = dialog.querySelector('#spell-note');
      const confirm = dialog.querySelector('#spell-confirm');
      assert(dialog.open && confirm.disabled, 'two targets require a choice');
      target.selectedIndex = 2;
      target.dispatchEvent(new Event('change'));
      assert(!confirm.disabled && confirm.textContent.includes('30 C') && note.textContent.includes('hand slot 2') && note.textContent.includes('Extra cast'), 'preview shows cost, exact target and effect');
      dialog.querySelector('#spell-cancel').click();
      equal([dialog.open, rival(s).hand, player(s).crystals, s.phase], [false, [item, second], 200, PHASES.SPELL], 'non-mutating cancellation');
      opener.click(); target.selectedIndex = 2; target.dispatchEvent(new Event('change'));
      confirm.click();
      equal([dialog.open, rival(s).hand, player(s).crystals, pass.hidden, roll.hidden], [false, [item], 170, false, true], 'correct copy spent and Extra cast keeps Spell open');
      pass.click();
      equal([pass.hidden, roll.hidden, s.phase], [true, false, PHASES.MOVE], 'pass reveals Roll');
    } finally { shell.remove(); }
  });
  finish('Ordinary Play at 1280×720 requires a separate manual check.');
}

Promise.all([
  loadFixedDecks(),
  fetch('./index.html').then(response => {
    if (!response.ok) throw new Error('Could not load the Play markup for the dialog fixture.');
    return response.text();
  }).then(html => new DOMParser().parseFromString(html, 'text/html')),
]).then(([reference, markup]) => run(reference, markup)).catch(fail);
