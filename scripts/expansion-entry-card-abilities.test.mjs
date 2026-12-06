import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, prepareCombat } from '../combat.js';
import { deriveEconomy } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { activatedAbilityOptions, checkActivatedAbility, executeTerritoryCommand, PHASES, previewTerritoryCommand } from '../rules.js';
import { applyStatus, clearStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap(wave =>
  validateExpansionCards(read(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const copy = id => expandRecipe({ [id]: 1 })[0];
const source = 2;
const friendly = 3;
const hostile = 8;

function deploy(state, spaceId, owner, cardId, terrain = 'Fire') {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: copy(cardId), attack, health, maxHealth };
  return Object.assign(state.territories[spaceId], { owner, creature, level: 2, element: terrain });
}

function scenario(actor, cardId) {
  const enemy = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.LANDING,
    commandSpaces: [source], hasRolled: true });
  const participant = state.participants[actor];
  participant.crystals = 500;
  const origin = deploy(state, source, actor, cardId);
  const own = deploy(state, friendly, actor, 'card_16');
  const opponent = deploy(state, hostile, enemy, 'card_16');
  return { state, actor, enemy, participant, origin, own, opponent };
}

function activate({ state, actor, participant }, target, cost) {
  const command = { kind: 'activate', spaceId: source, target };
  const before = JSON.stringify(state);
  const quote = previewTerritoryCommand(state, actor, command, cardsById);
  assert(quote.ok, quote.reason);
  assert.equal(quote.cost, cost);
  assert.equal(JSON.stringify(state), before);
  const outcome = executeTerritoryCommand(state, actor, command, cardsById, { expected: quote });
  assert(outcome.ok, outcome.reason);
  assert.equal(participant.crystals, quote.after.participants[actor].wallet);
  const after = JSON.stringify(state);
  assert.equal(executeTerritoryCommand(state, actor, command, cardsById, { expected: quote }).ok, false);
  assert.equal(JSON.stringify(state), after);
  return quote;
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Brass Owl can give either participant a choice on the next roll`, () => {
    for (const target of ['player', 'rival']) {
      const fixture = scenario(actor, 'card_10');
      const { state } = fixture;
      activate(fixture, target, 30);
      const status = (state.participants[target].statuses[0] ?? null);
      assert.deepEqual([status.id, status.sourceCardId, status.appliedBy, status.expiry.kind],
        ['direction-choice', 'card_10', actor, 'next-roll']);
    }
  });

  test(`${actor} Spark Fairy caps permanent Attack and Snake Witch floors it at zero`, () => {
    const fairy = scenario(actor, 'card_77');
    fairy.own.creature.attack = 90;
    activate(fairy, friendly, 60);
    assert.equal(fairy.own.creature.attack, 100);
    const witch = scenario(actor, 'card_127');
    witch.opponent.creature.attack = 15;
    activate(witch, hostile, 40);
    assert.equal(witch.opponent.creature.attack, 0);
  });

  test(`${actor} Land Broker releases only owned land and recovers the current valuation`, () => {
    const fixture = scenario(actor, 'card_101');
    const { state, participant, own } = fixture;
    const proceeds = deriveEconomy(state).territories[friendly].value;
    const released = own.creature.instance;
    assert.deepEqual(activatedAbilityOptions(state, actor, source, cardsById).map(({ id }) => id), [source, friendly]);
    applyStatus(state, makeStatus('half-toll', 'card_373', friendly, actor, state));
    const wallet = participant.crystals;
    activate(fixture, friendly, 0);
    assert.equal(participant.crystals, wallet + proceeds);
    assert.equal(participant.spent.at(-1), released);
    assert.deepEqual([own.owner, own.creature, own.level, own.element, own.status], [null, null, 1, 'Fire', undefined]);
    assert.equal(state.destructionHistory.length, 0);

    const self = scenario(actor, 'card_101');
    activate(self, source, 0);
    assert.equal(self.origin.owner, null);
    assert.deepEqual(self.state.commandSpaces, []);
  });

  test(`${actor} Wayfarer and Sleepy Sloth apply the documented recipient and duration`, () => {
    const wayfarer = scenario(actor, 'card_165');
    assert.deepEqual(activatedAbilityOptions(wayfarer.state, actor, source, cardsById).map(({ id }) => id), [actor]);
    activate(wayfarer, actor, 50);
    const remote = (wayfarer.participant.statuses[0] ?? null);
    assert.equal(remote.sourceCardId, 'card_165');
    assert.deepEqual(remote.expiry, { kind: 'next-complete-turn', round: wayfarer.state.round + 1, participant: actor });

    const sloth = scenario(actor, 'card_167');
    activate(sloth, sloth.enemy, 40);
    const roll = sloth.state.participants[sloth.enemy].statuses[0];
    assert.deepEqual([roll.id, roll.sourceCardId, roll.expiry.kind], ['roll-one', 'card_167', 'next-roll']);
  });

  test(`${actor} Healer Fungus adds only the capped Max Health gain and respects Life Ward`, () => {
    const fixture = scenario(actor, 'card_169');
    Object.assign(fixture.own.creature, { health: 55, maxHealth: 95 });
    activate(fixture, friendly, 40);
    assert.deepEqual([fixture.own.creature.health, fixture.own.creature.maxHealth], [60, 100]);

    const warded = scenario(actor, 'card_169');
    const before = { ...warded.opponent.creature };
    applyStatus(warded.state, makeStatus('life-ward', 'card_421', hostile, warded.enemy, warded.state));
    assert.match(activate(warded, hostile, 40).summary, /Life Ward/);
    assert.deepEqual(warded.opponent.creature, before);
  });

  test(`${actor} Shellback replaces its own status and Earth Shaper changes an owned terrain`, () => {
    const shellback = scenario(actor, 'card_177');
    const { state } = shellback;
    applyStatus(state, makeStatus('heavy-toll', 'card_383', source, shellback.enemy, state));
    assert.deepEqual(activatedAbilityOptions(state, actor, source, cardsById).map(({ id }) => id), [source]);
    activate(shellback, source, 40);
    assert.equal(shellback.origin.status.id, 'safe-haven');
    assert.equal(shellback.origin.status.sourceCardId, 'card_177');
    assert.equal(deriveEconomy(state).territories[source].toll, 0);

    const shaper = scenario(actor, 'card_179');
    const occupied = shaper.own.creature;
    assert.equal(checkActivatedAbility(shaper.state, actor, source, cardsById).targets.some(({ id }) => id === hostile), false);
    activate(shaper, friendly, 80);
    assert.deepEqual([shaper.own.element, shaper.own.level, shaper.own.creature], ['Earth', 2, occupied]);
  });

  test(`${actor} Dreamkeeper checks the combat territory snapshot, and Toll Badger multiplies its land's toll`, () => {
    const dream = scenario(actor, 'card_130');
    const { state, origin, enemy } = dream;
    const landing = { id: 3, visitor: enemy, spaceId: source };
    const invader = copy('card_16');
    const snapshot = () => describeLandingCombat(state, landing, invader, cardsById.card_16, cardsById);
    const emptyStatus = snapshot();
    applyStatus(state, makeStatus('land-ward', 'card_130', source, actor, state));
    assert.equal(prepareCombat(emptyStatus).defender.temporaryBonusHealth, 20);
    assert.equal(prepareCombat(snapshot()).defender.temporaryBonusHealth, 0);
    clearStatus(state, 'territory', source, 'in the test');
    assert.equal(prepareCombat(snapshot()).defender.temporaryBonusHealth, 20);
    assert.equal(origin.creature.health, cardsById.card_130.health);

    const badger = scenario(actor, 'card_192');
    const baseline = scenario(actor, 'card_16');
    const before = deriveEconomy(baseline.state).territories[source];
    const actual = deriveEconomy(badger.state).territories[source];
    assert.equal(actual.toll, Math.floor(before.value * before.tollPercent * 1.5 / 100));
    applyStatus(badger.state, makeStatus('heavy-toll', 'card_383', source, actor, badger.state));
    assert.equal(deriveEconomy(badger.state).territories[source].toll,
      Math.floor(before.value * before.tollPercent * 1.5 * 1.5 / 100));
  });
}
