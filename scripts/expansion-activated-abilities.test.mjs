import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activatedAbility } from '../activated-abilities.js';
import { ABILITY, hasAbility } from '../combat-abilities.js';
import { deployedCombatModifier } from '../combat-stat-abilities.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState, forkPublic } from '../rival-public.js';
import { activatedAbilityOptions, canUseSpellPhase, checkActivatedAbility, checkCommandSite, commitRoll, commitSpell, executeTerritoryCommand,
  liquidateShares, PHASES, previewDebtShareSale, previewSpell, previewTerritoryCommand, stepMovement } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { SHARE_ELEMENTS } from '../shares.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = ['a', 'b', 'c', 'd', 'e', 'h'].flatMap(wave =>
  validateExpansionCards(read('../assets/power-crystals-expansion-' + wave + '.json')));
const { cardsById: cards } = createPlayableCatalog(fixed, { ordinary });
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];
const sourceId = 2;
const targetId = 8;
const nextTarget = 9;
const command = target => ({ kind: 'activate', spaceId: sourceId, target });

function fixture(actor, id) {
  const enemy = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { phase: PHASES.LANDING, activeParticipant: actor, turnOrder: [actor, enemy],
    commandSpaces: [sourceId], hasRolled: true });
  state.participants[actor].position = sourceId;
  state.participants[enemy].position = 13;
  state.participants[actor].crystals = 500;
  state.participants[enemy].crystals = 500;
  if (id) occupy(state, sourceId, actor, id);
  return { state, actor, enemy, player: state.participants[actor], rival: state.participants[enemy] };
}

function occupy(state, id, owner, cardId, stats = {}, land = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[id], { creature, owner, ...land });
  return creature;
}

function status(state, id, target, actor) {
  const newStatus = makeStatus(id, 'fixture', target, actor, state);
  assert(applyStatus(state, newStatus));
  return newStatus;
}

function activate({ state, actor, player }, target, id, check = true) {
  const before = JSON.stringify(state);
  const request = command(target);
  const quote = previewTerritoryCommand(state, actor, request, cards);
  assert(quote.ok, quote.reason);
  assert.equal(quote.cost, activatedAbility(id).cost);
  assert(quote.summary);
  assert(activatedAbilityOptions(state, actor, sourceId, cards).some(option => option.ok && option.id === target));
  assert.equal(JSON.stringify(state), before, 'Options and preview are pure');
  const position = player.position;
  const result = executeTerritoryCommand(state, actor, request, cards, { expected: quote });
  assert(result.ok, result.reason);
  assert.equal(result.sourceCardId, id);
  assert.equal(player.position, position, 'An ability does not move the acting token');
  assert(state.boardActionUsed);
  assert.equal(canUseSpellPhase(state, actor), false, 'An ability does not grant a cast');
  const committed = JSON.stringify(state);
  assert.equal(executeTerritoryCommand(state, actor, request, cards).ok, false);
  assert.equal(JSON.stringify(state), committed);
  if (check) assert.equal(player.crystals, quote.after.participants[actor].wallet);
  return { result, quote };
}

const combatFlags = {
  card_2: [ABILITY.FIRST_STRIKE, ABILITY.PHYSICAL_IMMUNITY],
  card_66: [ABILITY.DEFENSIVE],
  card_98: [ABILITY.CREATURE_ASSIST],
  card_134: [ABILITY.SCROLL_CRITICAL],
  card_143: [ABILITY.DEFENSIVE],
  card_163: [ABILITY.FIRST_STRIKE, ABILITY.PHYSICAL_IMMUNITY],
  card_164: [ABILITY.REGENERATES],
  card_202: [ABILITY.DEFENSIVE],
  card_211: [ABILITY.FIRST_STRIKE, ABILITY.PHYSICAL_IMMUNITY],
  card_236: [ABILITY.SCROLL_CRITICAL],
  card_243: [ABILITY.FIRST_STRIKE],
  card_248: [ABILITY.SCROLL_CRITICAL],
};

for (const actor of ['player', 'rival']) {
  test(actor + ': Oracle draws for 40 C only when its controller has space', () => {
    const f = fixture(actor, 'card_119');
    const drawn = copy('card_18');
    f.player.drawPile.push(drawn);
    f.player.hand.push(...Array.from({ length: 6 }, () => copy('card_16')));
    assert.match(checkActivatedAbility(f.state, actor, sourceId, cards).reason, /requires space/);
    assert(!executeTerritoryCommand(f.state, actor, command('self'), cards).ok);
    assert.equal(f.player.crystals, 500);
    assert.deepEqual(f.player.drawPile, [drawn]);

    f.player.hand.pop();
    const { result, quote } = activate(f, 'self', 'card_119');
    assert.equal(quote.effectResult.drawn, 1);
    assert.equal(result.effectResult.drawn, 1);
    assert.equal(f.player.hand.length, 6);
    assert.equal(f.player.hand.at(-1), drawn);
    assert.equal(f.player.crystals, 460);
  });

  test(actor + ': Rootfolk counts living deployed Earth affinities across both controllers', () => {
    const f = fixture(actor, 'card_182');
    occupy(f.state, targetId, f.enemy, 'card_245');
    occupy(f.state, nextTarget, f.enemy, 'card_182', { health: 0 });
    occupy(f.state, 10, actor, 'card_94');
    f.player.hand.push(copy('card_182'));
    const { quote } = activate(f, actor, 'card_182');
    assert.equal(quote.cost, 0);
    assert.match(quote.summary, /40 C from 2 deployed Earth creatures/);
    assert.equal(f.player.crystals, 540);
    assert.equal(f.rival.crystals, 500);
  });

  for (const [id, victimId, amount, wrongId] of [
    ['card_2', 'card_16', 30, 'card_94'],
    ['card_85', 'card_16', 20],
    ['card_163', 'card_94', 30, 'card_108'],
    ['card_202', 'card_16', 10],
    ['card_211', 'card_108', 30, 'card_94'],
  ]) {
    test(actor + ': ' + cards[id].name + ' selects legal affinity and deals persistent damage', () => {
      const f = fixture(actor, id);
      const creature = occupy(f.state, targetId, f.enemy, victimId, { health: 45, maxHealth: 50 });
      if (wrongId) {
        occupy(f.state, nextTarget, f.enemy, wrongId);
        assert.equal(previewTerritoryCommand(f.state, actor, command(nextTarget), cards).ok, false);
      }
      activate(f, targetId, id);
      assert.equal(creature.health, 45 - amount);
      for (const ability of combatFlags[id] ?? []) assert(hasAbility(id, ability));
    });
  }

  for (const [id, applied] of [['card_66', 'half-toll'], ['card_74', 'land-ward'], ['card_75', 'life-ward']]) {
    test(actor + ': ' + cards[id].name + ' applies its printed territory status', () => {
      const f = fixture(actor, id);
      occupy(f.state, targetId, f.enemy, 'card_16');
      activate(f, targetId, id);
      assert.equal(f.state.territories[targetId].status.id, applied);
      assert.equal(f.state.territories[targetId].status.appliedBy, actor);
      assert.equal(f.state.territories[targetId].status.sourceCardId, id);
      for (const ability of combatFlags[id] ?? []) assert(hasAbility(id, ability));
    });
  }

  for (const [id, applied] of [['card_143', 'roll-zero'], ['card_207', 'roll-six'], ['card_248', 'spell-guard']]) {
    test(actor + ': ' + cards[id].name + ' applies its printed participant status', () => {
      const f = fixture(actor, id);
      assert.deepEqual(activatedAbilityOptions(f.state, actor, sourceId, cards).map(option => option.id), ['player', 'rival']);
      activate(f, f.enemy, id);
      assert.equal(f.rival.statuses[0].id, applied);
      assert.equal(f.rival.statuses[0].sourceCardId, id);
      assert.deepEqual(f.player.statuses, []);
      for (const ability of combatFlags[id] ?? []) assert(hasAbility(id, ability));
    });
  }

  test(actor + ': Market Doll reduces every live share price by 20 percent', () => {
    const f = fixture(actor, 'card_12');
    const before = deriveEconomy(f.state).market;
    activate(f, 'area', 'card_12');
    const after = deriveEconomy(f.state).market;
    for (const element of SHARE_ELEMENTS) assert.equal(after[element].price, Math.floor(before[element].price * 0.8));
  });

  test(actor + ': Land Wraith transfers only opposing level 1 land and then dies', () => {
    const f = fixture(actor, 'card_44');
    const creature = occupy(f.state, targetId, f.enemy, 'card_16');
    const preserved = status(f.state, 'safe-haven', targetId, f.enemy);
    occupy(f.state, nextTarget, f.enemy, 'card_18', {}, { level: 2 });
    assert.deepEqual(activatedAbilityOptions(f.state, actor, sourceId, cards).map(option => option.id), [targetId]);
    activate(f, targetId, 'card_44');
    assert.equal(f.state.territories[targetId].owner, actor);
    assert.equal(f.state.territories[targetId].creature, creature);
    assert.equal(f.state.territories[targetId].status, preserved);
    assert.equal(f.state.territories[sourceId].creature, null);
    assert.equal(f.state.destructionCount, 1);
    assert.deepEqual(f.state.destructionHistory[0].source, { kind: 'activated-ability', actor, cardId: 'card_44' });
  });

  test(actor + ': Ash Imp chooses one tied largest share holding and then dies', () => {
    const f = fixture(actor, 'card_82');
    Object.assign(f.rival.shares, { Fire: 8, Water: 8, Earth: 5 });
    assert.deepEqual(activatedAbilityOptions(f.state, actor, sourceId, cards).map(option => option.id),
      [f.enemy + '/Fire', f.enemy + '/Water']);
    activate(f, f.enemy + '/Water', 'card_82');
    assert.equal(f.rival.shares.Water, 5);
    assert.equal(f.rival.shares.Fire, 8);
    assert.equal(f.rival.crystals, 500);
    assert.equal(f.state.territories[sourceId].owner, null);
    assert.equal(f.state.destructionCount, 1);
  });

  test(actor + ': Pyre King reads and clears only the destruction count', () => {
    const f = fixture(actor, 'card_84');
    f.state.destructionCount = 3;
    const history = f.state.destructionHistory;
    activate(f, actor, 'card_84');
    assert.equal(f.player.crystals, 620);
    assert.equal(f.state.destructionCount, 0);
    assert.equal(f.state.destructionHistory, history);
    assert.deepEqual(deployedCombatModifier('card_84').affinities, ['Fire', 'Earth']);
  });

  test(actor + ': Queen Bee creates a fresh ordinary Killer Bee', () => {
    const f = fixture(actor, 'card_86');
    const original = copy('card_87');
    f.player.hand.push(original);
    const { result, quote } = activate(f, 'self', 'card_86');
    assert.match(quote.summary, /Killer Bee/);
    assert.equal(result.effectResult.created, 1);
    assert.equal(f.player.hand[1].cardId, original.cardId);
    assert.notEqual(f.player.hand[1].instanceId, original.instanceId);
  });

  test(actor + ': Cinder Drake uses one area snapshot and does not bypass direct Health wards', () => {
    const f = fixture(actor, 'card_92');
    const water = occupy(f.state, targetId, f.enemy, 'card_108', { health: 10 });
    status(f.state, 'land-ward', targetId, f.enemy);
    const earth = occupy(f.state, nextTarget, actor, 'card_150');
    const air = occupy(f.state, 10, f.enemy, 'card_238');
    status(f.state, 'life-ward', 10, f.enemy);
    const fire = occupy(f.state, 11, f.enemy, 'card_94');
    activate(f, 'area', 'card_92');
    assert.equal(f.state.territories[targetId].creature, null);
    assert.equal(water.health, 0);
    assert.equal(earth.health, 10);
    assert.equal(air.health, 40);
    assert.equal(fire.health, 30);
    assert.equal(f.state.destructionCount, 1);
  });

  test(actor + ': Storyteller clears both participant statuses through Spell Guard', () => {
    const f = fixture(actor, 'card_98');
    status(f.state, 'roll-six', actor, actor);
    status(f.state, 'spell-guard', f.enemy, f.enemy);
    activate(f, 'all', 'card_98');
    assert.deepEqual(f.player.statuses, []);
    assert.deepEqual(f.rival.statuses, []);
    assert(hasAbility('card_98', ABILITY.CREATURE_ASSIST));
  });

  test(actor + ': River Beast transforms only the caster’s own occupied terrain', () => {
    const f = fixture(actor, 'card_104');
    const owned = occupy(f.state, targetId, actor, 'card_16', {}, { element: 'Fire', level: 3 });
    occupy(f.state, nextTarget, f.enemy, 'card_18');
    assert.equal(previewTerritoryCommand(f.state, actor, command(nextTarget), cards).ok, false);
    activate(f, targetId, 'card_104');
    assert.equal(f.state.territories[targetId].element, 'Water');
    assert.equal(f.state.territories[targetId].level, 3);
    assert.equal(f.state.territories[targetId].creature, owned);
  });

  test(actor + ': Page Moth chooses and destroys just one opposing hand instance', () => {
    const f = fixture(actor, 'card_113');
    const same = copy('card_18');
    const selected = copy('card_18');
    f.player.hand.push(copy('card_16'));
    f.rival.hand.push(same, selected);
    assert.equal(activatedAbilityOptions(f.state, actor, sourceId, cards).length, 2);
    activate(f, selected.instanceId, 'card_113');
    assert.deepEqual(f.rival.hand, [same]);
    assert.deepEqual(f.rival.spent, [selected]);
    assert.equal(f.state.destructionCount, 0, 'Hand-card destruction is not creature death');
  });

  test(actor + ': Shaman clears all territory statuses, including Land Ward', () => {
    const f = fixture(actor, 'card_134');
    occupy(f.state, targetId, f.enemy, 'card_150');
    status(f.state, 'land-ward', targetId, f.enemy);
    status(f.state, 'half-toll', sourceId, actor);
    status(f.state, 'far-command', actor, actor);
    activate(f, 'area', 'card_134');
    assert.equal(f.state.territories[targetId].status, undefined);
    assert.equal(f.state.territories[sourceId].status, undefined);
    assert.equal(f.player.statuses[0].id, 'far-command');
    assert(hasAbility('card_134', ABILITY.SCROLL_CRITICAL));
  });

  test(actor + ': Herbalist heals only up to 30 and follows shared Health protection', () => {
    const f = fixture(actor, 'card_164');
    const creature = occupy(f.state, targetId, f.enemy, 'card_158', { health: 10, maxHealth: 60 });
    const protectedCreature = occupy(f.state, nextTarget, f.enemy, 'card_18', { health: 5 });
    status(f.state, 'sanctum', nextTarget, f.enemy);
    assert.match(previewTerritoryCommand(f.state, actor, command(nextTarget), cards).summary, /Sanctum/);
    activate(f, targetId, 'card_164');
    assert.equal(creature.health, 40);
    assert.equal(protectedCreature.health, 5);
    assert(hasAbility('card_164', ABILITY.REGENERATES));
  });

  test(actor + ': Cutthroat explicitly destroys injured prey and returns without scoring its own death', () => {
    const f = fixture(actor, 'card_194');
    const source = f.state.territories[sourceId].creature.instance;
    occupy(f.state, targetId, f.enemy, 'card_158', { health: 31 });
    assert.deepEqual(activatedAbilityOptions(f.state, actor, sourceId, cards), []);
    f.state.territories[targetId].creature.health = 30;
    status(f.state, 'life-ward', targetId, f.enemy);
    status(f.state, 'half-toll', sourceId, actor);
    activate(f, targetId, 'card_194');
    assert.equal(f.state.destructionCount, 1);
    assert.equal(f.state.territories[targetId].owner, null);
    assert.equal(f.state.territories[sourceId].owner, null);
    assert.equal(f.state.territories[sourceId].status, undefined);
    assert.deepEqual(f.player.hand.map(copy => copy.cardId), [source.cardId]);
    assert.notEqual(f.player.hand[0].instanceId, source.instanceId);
  });

  test(actor + ': Cloud Tinker replaces the specified copy without exposing draw order in preview', () => {
    const f = fixture(actor, 'card_198');
    const selected = copy('card_18');
    const replacement = copy('card_19');
    f.player.hand.push(copy('card_16'));
    f.rival.hand.push(...Array.from({ length: 5 }, () => copy('card_16')), selected);
    f.rival.drawPile.push(replacement);
    const view = rivalPublicState(f.state);
    assert.equal(Object.hasOwn(view.participants[f.enemy], 'drawPile'), false);
    const publicQuote = previewTerritoryCommand(view, actor, command(selected.instanceId), cards);
    assert.equal(publicQuote.effectResult.drawn, 1);
    assert.equal(JSON.stringify(publicQuote).includes(replacement.instanceId), false);
    assert(activatedAbilityOptions(f.state, actor, sourceId, cards).some(target => target.controller === actor));
    const { result } = activate(f, selected.instanceId, 'card_198');
    assert.equal(result.effectResult.drawn, 1);
    assert.equal(f.rival.hand.length, 6);
    assert.equal(f.rival.hand.at(-1), replacement);
    assert.deepEqual(f.rival.spent, [selected]);
    assert.equal(f.state.pendingDiscard, null);
  });

  test(actor + ': Storm Lord quotes share-unit debt, then resumes the used board action after liquidation', () => {
    const f = fixture(actor, 'card_212');
    Object.assign(f.rival.shares, { Fire: 4, Air: 3 });
    f.rival.crystals = 10;
    const { quote, result } = activate(f, f.enemy, 'card_212');
    assert.deepEqual(quote.unpaid, [{ debtor: f.enemy, amount: 25 }]);
    assert(result.blocked);
    assert.equal(f.state.phase, PHASES.PENDING_DEBT);
    assert.equal(f.state.tollObligation.resumePhase, PHASES.LANDING);
    const sale = previewDebtShareSale(f.state, f.enemy, 'Fire', 2);
    assert(sale.ok && !sale.remaining);
    assert(liquidateShares(f.state, f.enemy, sale).ok);
    assert.equal(f.state.phase, PHASES.LANDING);
    assert.equal(f.state.activeParticipant, actor);
    assert.equal(f.state.tollObligation, null);
    assert(f.state.boardActionUsed);
    assert.deepEqual(deployedCombatModifier('card_212').affinities, ['Water', 'Air']);
  });

  test(actor + ': Hexer counts public spell/item cards and caps theft at spendable crystals', () => {
    const f = fixture(actor, 'card_236');
    f.rival.hand.push(copy('card_16'), copy('card_261'), copy('card_439'));
    f.rival.crystals = 27;
    activate(f, f.enemy, 'card_236');
    assert.equal(f.player.crystals, 497);
    assert.equal(f.rival.crystals, 0);
    assert.equal(f.state.tollObligation, null);
    assert(hasAbility('card_236', ABILITY.SCROLL_CRITICAL));
  });

  test(actor + ': Forge Giant pays its printed 200 C and obeys level locks', () => {
    const f = fixture(actor, 'card_243');
    occupy(f.state, targetId, f.enemy, 'card_16');
    status(f.state, 'land-freeze', f.enemy, actor);
    assert.match(previewTerritoryCommand(f.state, actor, command(targetId), cards).summary, /Land Freeze/);
    f.rival.statuses = [];
    activate(f, targetId, 'card_243');
    assert.equal(f.player.crystals, 300);
    assert.equal(f.state.territories[targetId].level, 3);
    assert(hasAbility('card_243', ABILITY.FIRST_STRIKE));
  });

  for (const spellId of ['card_439', 'card_461']) {
    test(actor + ': ' + cards[spellId].name + ' reaches a distant activation and grants one board action', () => {
      const f = fixture(actor, 'card_202');
      const spell = copy(spellId);
      f.player.hand.push(spell);
      f.player.position = 12;
      f.state.phase = PHASES.SPELL;
      f.state.hasRolled = false;
      f.state.commandSpaces = [];
      assert.equal(checkCommandSite(f.state, actor, sourceId).ok, false);
      const quote = previewSpell(f.state, actor, spell.instanceId, actor, cards);
      assert(quote.ok, quote.reason);
      assert(commitSpell(f.state, actor, spell.instanceId, actor, cards, quote, { rng: () => 0 }).ok);
      assert.equal(checkActivatedAbility(f.state, actor, sourceId, cards).ok, false);
      assert(commitRoll(f.state, actor, () => 0).ok);
      while (f.state.movement) assert(stepMovement(f.state).ok);
      occupy(f.state, targetId, f.enemy, 'card_16');
      assert(!f.state.commandSpaces.includes(sourceId));
      assert(checkActivatedAbility(f.state, actor, sourceId, cards).ok);
      const projected = forkPublic(rivalPublicState(f.state));
      assert(previewTerritoryCommand(projected, actor, command(targetId), cards).ok);
      activate(f, targetId, 'card_202');
      assert.equal(f.state.territories[targetId].creature.health, 30);
      assert.equal(previewTerritoryCommand(f.state, actor, { kind: 'improve', spaceId: sourceId, target: 2 }, cards).ok, false);
    });
  }
}

test('An activation rejects stale target identity, unavailable crystals, Paralysis, and illegal protection targets', () => {
  const f = fixture('player', 'card_85');
  occupy(f.state, targetId, f.enemy, 'card_16');
  let quote = previewTerritoryCommand(f.state, f.actor, command(targetId), cards);
  occupy(f.state, targetId, f.enemy, 'card_16');
  assert.match(executeTerritoryCommand(f.state, f.actor, command(targetId), cards, { expected: quote }).reason, /changed/);
  assert.equal(f.player.crystals, 500);
  f.player.crystals = 59;
  assert.match(checkActivatedAbility(f.state, f.actor, sourceId, cards).reason, /Requires 60/);
  f.player.crystals = 60;
  f.state.territories[sourceId].status = { id: 'paralysis' };
  assert.match(checkActivatedAbility(f.state, f.actor, sourceId, cards).reason, /Paralysis/);
  delete f.state.territories[sourceId].status;
  status(f.state, 'land-ward', targetId, f.enemy);
  assert.match(previewTerritoryCommand(f.state, f.actor, command(targetId), cards).reason, /Land Ward/);
  occupy(f.state, nextTarget, f.enemy, 'card_248');
  assert.match(previewTerritoryCommand(f.state, f.actor, command(nextTarget), cards).reason, /Rune Mage/);
  assert.equal(f.state.boardActionUsed, false);
});

test('Spell Guard blocks a targeted hand activation and is consumed exactly once', () => {
  const f = fixture('rival', 'card_113');
  const wanted = copy('card_18');
  f.rival.hand.push(wanted);
  status(f.state, 'spell-guard', f.enemy, f.enemy);
  const { result } = activate(f, wanted.instanceId, 'card_113');
  assert(result.effectResult.negated);
  assert.equal(f.player.crystals, 460);
  assert.deepEqual(f.rival.statuses, []);
  assert.deepEqual(f.rival.hand, [wanted]);
});

test('Death Bounty and Toll Imp recognize activated destruction source and award once', () => {
  const f = fixture('player', 'card_85');
  occupy(f.state, targetId, f.enemy, 'card_65', { health: 15 });
  status(f.state, 'death-bounty', targetId, f.actor);
  activate(f, targetId, 'card_85');
  assert.equal(f.player.crystals, 590);
  assert.equal(f.rival.hand[0].cardId, 'card_65');
  assert.equal(f.state.destructionHistory.length, 1);
  assert.equal(f.state.destructionHistory[0].source.cardId, 'card_85');
  assert.equal(f.state.destructionHistory[0].previousStats.maxHealth, 30);
});

test('Queen Bee and Cutthroat send automatic incoming copies to spent when the hand is full', () => {
  const queen = fixture('player', 'card_86');
  const cutthroat = fixture('player', 'card_194');
  for (const f of [queen, cutthroat]) f.player.hand.push(...Array.from({ length: 6 }, () => copy('card_18')));
  occupy(cutthroat.state, targetId, cutthroat.enemy, 'card_16', { health: 20 });
  activate(queen, 'self', 'card_86');
  activate(cutthroat, targetId, 'card_194');
  assert.deepEqual(queen.player.spent.map(card => card.cardId), ['card_87']);
  assert.deepEqual(cutthroat.player.spent.map(card => card.cardId), ['card_194']);
  assert.equal(queen.state.pendingDiscard, null);
  assert.equal(cutthroat.state.pendingDiscard, null);
});

test('A territory exchange rejects a stale outgoing creature or incoming hand instance', () => {
  const f = fixture('player', 'card_85');
  const incoming = copy('card_16');
  f.player.hand.push(incoming);
  const exchange = { kind: 'exchange', spaceId: sourceId, target: incoming.instanceId };
  const quote = previewTerritoryCommand(f.state, f.actor, exchange, cards);
  assert(quote.ok, quote.reason);
  occupy(f.state, sourceId, f.actor, 'card_85');
  assert.match(executeTerritoryCommand(f.state, f.actor, exchange, cards, { expected: quote }).reason, /changed/);
  assert.deepEqual(f.player.hand, [incoming]);
  assert.equal(f.player.crystals, 500);
});

test('Mage Bane includes targeted, movement and area activated creatures', () => {
  const f = fixture('player', 'card_72');
  const targeted = occupy(f.state, 4, f.actor, 'card_202');
  const movement = occupy(f.state, 5, f.enemy, 'card_223');
  const area = occupy(f.state, 7, f.enemy, 'card_92');
  const ordinary = occupy(f.state, 8, f.enemy, 'card_16');
  f.state.phase = PHASES.SPELL;
  f.state.hasRolled = false;
  const spell = copy('card_445');
  f.player.hand.push(spell);
  const quote = previewSpell(f.state, f.actor, spell.instanceId, 'area', cards);
  assert(quote.ok, quote.reason);
  assert(commitSpell(f.state, f.actor, spell.instanceId, 'area', cards, quote).ok);
  assert.equal(targeted.health, cards.card_202.health - 20);
  assert.equal(movement.health, cards.card_223.health - 20);
  assert.equal(area.health, cards.card_92.health - 20);
  assert.equal(ordinary.health, cards.card_16.health);
});

test('Rival activation forecasting uses the legal distant targets and ignores hidden pile order', () => {
  const f = fixture('rival', 'card_202');
  f.state.commandSpaces = [];
  f.rival.drawPile.push(copy('card_16'), copy('card_18'));
  status(f.state, 'far-command', f.actor, f.actor);
  occupy(f.state, targetId, f.enemy, 'card_16', { health: 10 });
  occupy(f.state, nextTarget, f.enemy, 'card_16', { health: 10 });
  status(f.state, 'land-ward', nextTarget, f.enemy);
  const activation = candidate => candidate.command?.kind === 'activate';
  const first = pickRival(rivalPublicState(f.state), 'board', cards, activation);
  f.rival.drawPile.reverse();
  const second = pickRival(rivalPublicState(f.state), 'board', cards, activation);
  assert.deepEqual(first.command, command(targetId));
  assert.deepEqual(second, first);
  assert.equal(f.state.territories[targetId].creature.health, 10);
  activate(f, first.command.target, 'card_202');
  assert.equal(f.state.territories[targetId].creature, null);
});
