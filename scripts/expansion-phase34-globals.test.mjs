import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, equipmentReturnDestination, prepareCombat, resolveCombat } from '../combat.js';
import { ABILITY, hasAbility } from '../combat-abilities.js';
import { survivingHealth } from '../combat-preparation.js';
import { activeGlobalEffects } from '../deployed-effects.js';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { createMatchCard } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { PHASES, checkActivatedAbility, checkInvasion, checkSpell, checkSummon, commitSpell, executeTerritoryCommand,
  getPrivatePileDecision, previewSpell, previewTerritoryCommand } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name))
  .flatMap(name => validateExpansionCards(read(`assets/${name}`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary, generated });
const opposing = { player: 'rival', rival: 'player' };
const noRandom = () => assert.fail('This fixture should not consume match randomness.');
const stone = { hush: 'card_5', sanctuary: 'card_21', solitude: 'card_38', renewal: 'card_43' };
const goblin = 'card_19';
const swamp = 'card_143';
const fateCut = 'card_424';
const poison = 'poison';
const spaceId = 9;

function game(actor, phase = PHASES.SPELL) {
  const state = createInitialState();
  const enemy = opposing[actor];
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase, hasRolled: phase !== PHASES.SPELL,
    commandSpaces: [1, 2, 3, 4] });
  for (const participant of Object.values(state.participants)) participant.crystals = 2000;
  return state;
}

function occupy(state, id, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { attack, health, maxHealth, ...stats, instance: createMatchCard(cardId) };
  const tile = state.territories[id];
  Object.assign(tile, { owner, element: 'Earth', creature });
  return tile;
}

function give(state, actor, cardId) {
  const instance = createMatchCard(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function status(state, id, target, actor) {
  assert(applyStatus(state, makeStatus(id, 'card_422', target, actor, state)));
}

function castQuote(state, actor, cardId) {
  return checkSpell(state, actor, give(state, actor, cardId).instanceId, cardsById);
}

function battle(state, actor, invaderId, { invaderStats, invaderStatus, items = {}, checkChance = noRandom } = {}) {
  const instance = createMatchCard(invaderId);
  const definition = { ...cardsById[invaderId], ...invaderStats };
  const landing = { id: 1, visitor: actor, spaceId };
  const described = describeLandingCombat(state, landing, instance, definition, cardsById, 0);
  const encounter = invaderStatus ? { ...described, cardDefinitions: cardsById, invader: { ...described.invader,
    combatStatus: makeStatus(invaderStatus, 'card_422', spaceId, opposing[actor], state) } } : described;
  const loadout = Object.fromEntries(Object.entries(items).map(([role, cardId]) => {
    const controller = encounter[role].controller;
    const card = give(state, controller, cardId);
    const quote = checkEquipment(state.participants[controller], encounter[role].cardId, card.instanceId, cardsById);
    assert(quote.ok, quote.reason);
    return [role, quote.equipment];
  }));
  return resolveCombat(prepareCombat(encounter, loadout), { checkChance, rng: noRandom });
}

const events = (fight, type) => fight.events.filter(event => event.type === type);

for (const actor of Object.keys(opposing)) {
  const enemy = opposing[actor];

  test(`${actor} Sanctuary Stone rejects Fate Cut before payment, target discovery or private inspection`, () => {
    const state = game(actor);
    const copy = give(state, actor, fateCut);
    state.participants[enemy].drawPile.push(createMatchCard('card_16'));
    const oldQuote = previewSpell(state, actor, copy.instanceId, enemy, cardsById);
    assert(oldQuote.ok, oldQuote.reason);
    occupy(state, 1, actor, stone.sanctuary);
    occupy(state, 2, enemy, stone.sanctuary);
    const before = structuredClone(state);
    assert.match(checkSpell(state, actor, copy.instanceId, cardsById).reason, /Sanctuary Stone/);
    assert.match(commitSpell(state, actor, copy.instanceId, enemy, cardsById, oldQuote, { rng: noRandom }).reason, /Sanctuary Stone/);
    assert.equal(getPrivatePileDecision(state, actor), null);
    assert.equal(getPrivatePileDecision(state, enemy), null);
    assert.deepEqual(state, before);
    const publicState = forkPublic(rivalPublicState(state));
    assert.match(checkSpell(publicState, actor, copy.instanceId, cardsById).reason, /Sanctuary Stone/);
    state.territories[1].creature.health = 0;
    assert.match(checkSpell(state, actor, copy.instanceId, cardsById).reason, /Sanctuary Stone/);
    state.territories[2].creature.health = 0;
    assert(checkSpell(state, actor, copy.instanceId, cardsById).ok);
  });

  test(`${actor} Sanctuary distinguishes player and nested targets from creature, land, area, caster and status effects`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.sanctuary);
    occupy(state, 2, enemy, goblin);
    give(state, enemy, 'card_254');
    state.participants[enemy].shares.Fire = 1;
    for (const id of ['card_339', 'card_347', 'card_356', 'card_376', 'card_381', 'card_417', 'card_458', 'card_480']) {
      assert.match(castQuote(state, actor, id).reason, /Sanctuary Stone/, cardsById[id].name);
    }
    for (const id of ['card_330', 'card_336', 'card_344', 'card_374', 'card_409', 'card_459']) {
      const quote = castQuote(state, actor, id);
      assert(quote.ok, `${cardsById[id].name}: ${quote.reason}`);
    }
  });

  test(`${actor} Sanctuary exempts cleansing and keeps Spell Guard's after-payment cancellation`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.sanctuary);
    status(state, 'spell-guard', enemy, enemy);
    const chant = give(state, actor, 'card_336');
    const quote = previewSpell(state, actor, chant.instanceId, enemy, cardsById);
    assert.equal(quote.negated, true);
    assert(commitSpell(state, actor, chant.instanceId, enemy, cardsById, quote, { rng: noRandom }).ok);
    assert.equal(state.participants[actor].crystals, 2000 - quote.cost);
    assert.deepEqual(state.participants[enemy].statuses, []);

    Object.assign(state, { phase: PHASES.SPELL, hasRolled: false });
    status(state, 'spell-guard', enemy, enemy);
    const purge = give(state, actor, 'card_355');
    const cleanse = previewSpell(state, actor, purge.instanceId, enemy, cardsById);
    assert(cleanse.ok && !cleanse.negated, cleanse.reason);
    assert(commitSpell(state, actor, purge.instanceId, enemy, cardsById, cleanse, { rng: noRandom }).ok);
    assert.deepEqual(state.participants[enemy].statuses, []);
  });

  test(`${actor} Sanctuary blocks instant targeted activations and leaves status and dispel activations selectable`, () => {
    const state = game(actor, PHASES.LANDING);
    occupy(state, 1, actor, 'card_113');
    occupy(state, 2, actor, 'card_236');
    occupy(state, 3, actor, swamp);
    occupy(state, 4, actor, 'card_98');
    occupy(state, 5, enemy, stone.sanctuary);
    give(state, enemy, 'card_254');
    status(state, 'spell-guard', enemy, enemy);
    for (const id of [1, 2]) assert.match(checkActivatedAbility(state, actor, id, cardsById).reason, /Sanctuary Stone/);
    for (const id of [3, 4]) {
      const quote = checkActivatedAbility(state, actor, id, cardsById);
      assert(quote.ok, quote.reason);
    }
  });

  test(`${actor} Solitude Stone blocks summon and invasion from hand while existing duplicates remain`, () => {
    const state = game(actor, PHASES.LANDING);
    const own = occupy(state, 1, actor, goblin);
    const other = occupy(state, 2, enemy, goblin);
    occupy(state, 3, actor, stone.solitude);
    occupy(state, 4, enemy, stone.solitude);
    const copy = give(state, actor, goblin);
    state.participants[actor].position = 5;
    assert.match(checkSummon(state, actor, copy.instanceId, cardsById).reason, /Solitude Stone/);
    const landing = { id: 1, visitor: actor, spaceId: 2 };
    Object.assign(state, { phase: PHASES.LANDING_DECISION, lastLanding: landing });
    assert.match(checkInvasion(state, actor, copy.instanceId, cardsById).reason, /Solitude Stone/);
    assert.equal(own.creature.instance.cardId, goblin);
    assert.equal(other.creature.instance.cardId, goblin);
  });

  test(`${actor} Solitude excludes the outgoing instance and uses stable permanent card IDs`, () => {
    const state = game(actor, PHASES.LANDING);
    const outgoing = occupy(state, 1, actor, goblin);
    occupy(state, 2, enemy, stone.solitude);
    const copy = give(state, actor, goblin);
    const command = { kind: 'exchange', spaceId: 1, target: copy.instanceId };
    const different = occupy(state, 3, enemy, 'card_16');
    different.creature.combatDefinition = cardsById[goblin];
    const quote = previewTerritoryCommand(state, actor, command, cardsById);
    assert(quote.ok, quote.reason);
    occupy(state, 4, enemy, goblin).creature.combatDefinition = cardsById['card_16'];
    const blocked = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng: noRandom });
    assert.match(blocked.reason, /Solitude Stone/);
    assert.notEqual(outgoing.creature.instance, copy);
    occupy(state, 4, enemy, 'card_18');
    const result = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote, rng: noRandom });
    assert(result.ok, result.reason);
    assert.equal(outgoing.creature.instance, copy);
  });

  test(`${actor} Solitude filters Ambush without affecting forced movement, Pollen Swarm or named creation`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.solitude);
    occupy(state, 3, actor, goblin);
    occupy(state, 8, enemy, 'card_16');
    const duplicate = give(state, actor, goblin);
    const legal = give(state, actor, 'card_18');
    const cast = castQuote(state, actor, 'card_402');
    assert(cast.ok, cast.reason);
    const target = cast.targets.find(target => target.id === 8);
    assert(target.options.some(option => option.id === legal.instanceId));
    assert(!target.options.some(option => option.id === duplicate.instanceId));
    const nudge = castQuote(state, actor, 'card_462');
    assert(nudge.targets.some(target => target.id === 3));
    occupy(state, 2, actor, 'card_221');
    state.territories[3].owner = null;
    state.territories[3].creature = null;
    Object.assign(state, { phase: PHASES.LANDING, hasRolled: true });
    const movement = executeTerritoryCommand(state, actor, { kind: 'move', spaceId: 2, target: 3 }, cardsById, { rng: noRandom });
    assert(movement.ok, movement.reason);
    assert.equal(state.territories[2].creature.instance.cardId, 'card_221');
    assert.equal(state.territories[3].creature.instance.cardId, 'card_221');
    state.boardActionUsed = false;
    occupy(state, 4, actor, 'card_71');
    occupy(state, 5, enemy, 'card_61');
    const creation = executeTerritoryCommand(state, actor, { kind: 'activate', spaceId: 4, target: 7 }, cardsById, { rng: noRandom });
    assert(creation.ok, creation.reason);
    assert.equal(state.territories[7].creature.instance.cardId, 'card_61');
  });

  test(`${actor} Solitude does not filter equipment assists, Wall Shape or defeat replacements`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.solitude);
    occupy(state, 2, enemy, 'card_57');
    occupy(state, 3, enemy, 'card_56');
    occupy(state, 4, actor, goblin);
    const shape = give(state, actor, 'card_475');
    const quote = previewSpell(state, actor, shape.instanceId, 4, cardsById);
    assert(quote.ok, quote.reason);
    assert(commitSpell(state, actor, shape.instanceId, 4, cardsById, quote, { rng: noRandom }).ok);
    assert.equal(state.territories[4].creature.instance.cardId, 'card_57');

    occupy(state, spaceId, enemy, 'card_22');
    const fight = battle(state, actor, 'card_4', { invaderStats: { attack: 100 }, items: { invader: goblin } });
    assert.equal(fight.invader.equipment.assist, true);
    assert.equal(fight.defender.instance.cardId, 'card_56');
    assert.equal(fight.replacements[0].replacement.cardId, 'card_56');
  });

  test(`${actor} Hush prevents innate and equipped defeat replacements plus non-replacement defeat effects`, () => {
    for (const defenderId of ['card_22', 'card_119']) {
      const state = game(actor);
      occupy(state, spaceId, enemy, defenderId);
      occupy(state, 2, actor, stone.hush);
      occupy(state, 3, enemy, stone.hush);
      const fight = battle(state, actor, goblin, { invaderStats: { attack: 100 }, items: { defender: 'card_295' } });
      assert.equal(fight.defeats.length, 1);
      assert.deepEqual(fight.replacements, undefined);
      assert.equal(events(fight, 'defeat_effect').length, 0);
      assert(events(fight, 'global_effect_suppression').some(event => event.sourceCardId === 'card_295'));
      if (defenderId === 'card_119') {
        assert(events(fight, 'global_effect_suppression').some(event => event.sourceCardId === defenderId));
      }
    }
  });

  test(`${actor} Hush leaves Hit and On victory eligible while suppressing surviving After combat effects`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.hush);
    occupy(state, spaceId, enemy, 'card_120', { attack: 0, health: 90, maxHealth: 90 });
    const surviving = battle(state, actor, 'card_4', { invaderStats: { attack: 20 }, items: { invader: 'card_258' } });
    assert.equal(events(surviving, 'hit_effect').length, 1);
    assert.equal(events(surviving, 'after_combat').length, 0);
    assert.equal(equipmentReturnDestination(surviving.invader), null);
    assert(events(surviving, 'global_effect_suppression').some(event => event.sourceCardId === 'card_120'));

    occupy(state, spaceId, enemy, 'card_201', { attack: 60, health: 90, maxHealth: 90 });
    const chained = battle(state, actor, 'card_95', { items: { invader: 'card_295' } });
    assert.equal(events(chained, 'victory_effect')[0].sourceCardId, 'card_201');
    assert.equal(events(chained, 'death_checkpoint').length, 2);
    assert.equal(events(chained, 'defeat_effect').length, 0);
    assert(!chained.replacements);
  });

  test(`${actor} a Hush Stone destroyed in a simultaneous batch no longer suppresses defeat eligibility`, () => {
    const state = game(actor);
    occupy(state, spaceId, enemy, stone.hush, { health: 4 });
    status(state, poison, spaceId, actor);
    const fight = battle(state, actor, 'card_95', { invaderStats: { attack: 0, health: 4 }, invaderStatus: poison });
    assert.deepEqual(events(fight, 'death_checkpoint').map(event => event.role), ['invader', 'defender']);
    assert.deepEqual(fight.replacements.map(event => [event.type, event.role]), [['defeat_hand_return', 'invader']]);
    assert.equal(events(fight, 'global_effect_suppression').length, 0);
  });

  test(`${actor} only a remaining active Hush source suppresses later surviving effects`, () => {
    const state = game(actor);
    occupy(state, spaceId, enemy, stone.hush);
    const sourceDestroyed = battle(state, actor, 'card_120');
    assert.equal(sourceDestroyed.defender.alive, false);
    assert.equal(events(sourceDestroyed, 'after_combat').length, 1);
    occupy(state, 1, actor, stone.hush);
    const secondSource = battle(state, actor, 'card_120');
    assert.equal(secondSource.defender.alive, false);
    assert.equal(events(secondSource, 'after_combat').length, 0);
    assert.equal(events(secondSource, 'global_effect_suppression')[0].source.spaceId, 1);
  });

  test(`${actor} a temporary defender form leaves the permanent deployed Hush source in the census`, () => {
    const state = game(actor);
    const tile = occupy(state, spaceId, enemy, stone.hush, { health: 80, maxHealth: 80 });
    status(state, 'beast-form', enemy, enemy);
    const fight = battle(state, actor, 'card_120', { invaderStats: { attack: 0, health: 100, maxHealth: 100 } });
    assert.equal(fight.defender.cardId, 'card_56');
    assert.equal(fight.defender.instance.cardId, stone.hush);
    assert.equal(fight.defender.alive, true);
    assert.equal(events(fight, 'after_combat').length, 0);
    assert.equal(events(fight, 'global_effect_suppression')[0].source.instanceId, tile.creature.instance.instanceId);
  });

  test(`${actor} Renewal checks living sources after Poison and remains a single grant across duplicate sources`, () => {
    const state = game(actor);
    occupy(state, 1, actor, stone.renewal);
    occupy(state, 2, enemy, stone.renewal);
    occupy(state, spaceId, enemy, goblin, { attack: 0, health: 18 });
    status(state, poison, spaceId, actor);
    const fight = battle(state, actor, goblin, { invaderStats: { attack: 0, health: 25 } });
    assert.deepEqual(events(fight, 'regeneration').map(event => [event.role, event.from, event.to, event.source.cardId]),
      [['invader', 25, 30, stone.renewal], ['defender', 9, 30, stone.renewal]]);
    assert(fight.events.indexOf(events(fight, 'poison')[0]) < fight.events.indexOf(events(fight, 'regeneration')[0]));
    assert.equal(survivingHealth(fight.defender), 30);
  });

  test(`${actor} Renewal cannot revive a poisoned creature and does not act after its final source is destroyed`, () => {
    const state = game(actor);
    occupy(state, spaceId, enemy, stone.renewal, { health: 4 });
    status(state, poison, spaceId, actor);
    const noSource = battle(state, actor, goblin, { invaderStats: { attack: 0, health: 10 } });
    assert.equal(noSource.defender.alive, false);
    assert.equal(events(noSource, 'regeneration').length, 0);
    assert.equal(survivingHealth(noSource.invader), 10);

    occupy(state, 1, actor, stone.renewal);
    const anotherSource = battle(state, actor, goblin, { invaderStats: { attack: 0, health: 10 } });
    assert.equal(anotherSource.defender.alive, false);
    assert.deepEqual(events(anotherSource, 'regeneration').map(event => event.role), ['invader']);
    assert.equal(survivingHealth(anotherSource.invader), 30);
  });

  test(`${actor} Renewal qualifies at full Health for Blight Knife and respects effect-free combat`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.renewal);
    occupy(state, spaceId, enemy, goblin, { attack: 0 });
    const ordinary = battle(state, actor, goblin, { invaderStats: { attack: 0 }, items: { invader: 'card_264' } });
    assert(events(ordinary, 'regeneration').some(event => event.role === 'defender' && event.from === event.to));
    assert.equal(events(ordinary, 'anti_regeneration').length, 1);
    assert.equal(ordinary.defender.alive, false);

    occupy(state, 2, enemy, stone.hush);
    const hushed = battle(state, actor, goblin, { invaderStats: { attack: 0 }, items: { invader: 'card_264' } });
    assert.equal(events(hushed, 'regeneration').length, 2);
    assert.equal(events(hushed, 'anti_regeneration').length, 0);
    assert.equal(hushed.defender.alive, true);
    assert(events(hushed, 'global_effect_suppression').some(event => event.sourceCardId === 'card_264'));

    occupy(state, spaceId, enemy, 'card_139', { attack: 0 });
    const disabled = battle(state, actor, goblin, { invaderStats: { attack: 0, health: 10 } });
    assert.equal(events(disabled, 'regeneration').length, 0);
    assert.equal(survivingHealth(disabled.invader), 10);
  });

  test(`${actor} Renewal applies after an eligible replacement and reaches a paralyzed survivor`, () => {
    const state = game(actor);
    occupy(state, 1, enemy, stone.renewal);
    occupy(state, spaceId, enemy, 'card_22');
    const replaced = battle(state, actor, goblin, { invaderStats: { attack: 100 } });
    assert.equal(replaced.defender.revived, true);
    assert(events(replaced, 'regeneration').some(event => event.role === 'defender'));

    occupy(state, spaceId, enemy, goblin, { attack: 0, health: 15 });
    status(state, 'paralysis', spaceId, actor);
    const paralyzed = battle(state, actor, goblin, { invaderStats: { attack: 0 } });
    assert.equal(survivingHealth(paralyzed.defender), 30);
    assert(events(paralyzed, 'regeneration').some(event => event.role === 'defender'));
  });
}

test('The four active Stone globals have separate board descriptions and Defensive restrictions', () => {
  const state = game('player');
  Object.values(stone).forEach((cardId, index) => occupy(state, index + 1, 'rival', cardId));
  const effects = activeGlobalEffects(state, cardsById);
  assert.deepEqual(effects.map(effect => effect.id), Object.keys(stone));
  assert(effects.every(effect => effect.sources.length === 1));
  assert(Object.values(stone).every(cardId => hasAbility(cardId, ABILITY.DEFENSIVE)));
});
