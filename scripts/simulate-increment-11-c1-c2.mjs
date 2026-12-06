import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { affinitiesOf } from '../affinities.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { FIRST_SIMULATION_SEED, simulateMatch } from '../match-simulation.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { rivalPublicState } from '../rival-public.js';

const COPYCAT = 'card_13';
const GHOUL = 'card_176';
const SHAPE_BELT = 'card_293';
const BEAST_FORM = 'card_413';
const REED_STALKER = 'card_293_1';
const THUNDER_LIZARD = 'card_56';
const BLOOD_NOBLE = 'card_187';
const SEA_MONK = 'card_139';
const GREY_CLOAK = 'card_296';
const sides = ['player', 'rival'];
const roles = ['invader', 'defender'];
const opponent = role => role === 'invader' ? 'defender' : 'invader';

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const assets = new URL('../assets/', import.meta.url);
const fixed = validateFixedDecks(read(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file))
  .flatMap(file => validateExpansionCards(read(new URL(file, assets))));
const rivalOnly = validateRivalOnlyCards(read(new URL('power-crystals-rival-only.json', assets)));
const generated = validateGeneratedCards(read(new URL('power-crystals-generated.json', assets)));
const catalog = createPlayableCatalog(fixed, { ordinary, rivalOnly, generated });
const { cardsById } = catalog;
assert(catalog.generatedCardIds.includes(REED_STALKER));
assert(!catalog.deckCardsById[REED_STALKER] && !catalog.rewardCardIds.includes(REED_STALKER));

// Both participants can draw the same candidates. The three recipes vary status application,
// equipment conflicts, and the effects on the creatures that Copycat can acquire.
const common = {
  [COPYCAT]: 4, [GHOUL]: 4, card_54: 4, [SEA_MONK]: 3, card_161: 4,
  [SHAPE_BELT]: 4, card_296: 2, [BEAST_FORM]: 4, card_397: 3, card_414: 3, card_394: 2,
};
const recipes = [
  { ...common, card_19: 4, card_204: 3, card_318: 2, card_371: 2, card_410: 2 },
  { ...common, card_111: 2, card_247: 3, card_261: 2, card_418: 2, card_410: 4 },
  { ...common, card_193: 3, card_58: 3, card_288: 2, card_329: 2, card_410: 3 },
];
for (const recipe of recipes) {
  assert.equal(Object.values(recipe).reduce((sum, count) => sum + count, 0), 50);
  for (const [id, count] of Object.entries(recipe)) assert(catalog.deckCardsById[id] && count > 0 && count <= 4, id);
}
const pairings = recipes.flatMap(player => recipes.map(rival => [player, rival]));

const metric = {
  [COPYCAT]: 'Copycat transformations',
  [GHOUL]: 'Ghoul transformations',
  [BEAST_FORM]: 'Beast Form transformations',
  [SHAPE_BELT]: 'Shape Belt transformations',
};
const layer = { intrinsic: 0, 'player status': 1, equipment: 2 };
const targetFor = { [GHOUL]: BLOOD_NOBLE, [BEAST_FORM]: THUNDER_LIZARD, [SHAPE_BELT]: REED_STALKER };
const counts = Object.fromEntries(sides.map(side => [side, {}]));
const used = Object.fromEntries(sides.map(side => [side, new Set()]));
const drawn = Object.fromEntries(sides.map(side => [side, new Set()]));
let battles = 0;

function count(side, key) {
  counts[side][key] = (counts[side][key] ?? 0) + 1;
}

function auditBattle({ encounter, fight, record }, deaths) {
  battles++;
  const { events } = record;
  const reveal = events.find(event => event.type === 'equipment_reveal');
  const prepare = events.find(event => event.type === 'prepare');
  const survival = events.find(event => event.type === 'survival');
  const settlement = events.find(event => event.type === 'settlement');
  const prepareIndex = events.indexOf(prepare);
  const transformations = events.filter(event => event.type === 'temporary_transformation');
  const payouts = new Set();
  assert.equal(events.filter(event => event.type === 'prepare').length, 1);
  assert(events.filter(event => event.type === 'landing_toll').length <= 1);
  const layers = transformations.map(event => layer[event.layer]);
  assert.deepEqual(layers, [...layers].sort((left, right) => left - right));
  for (const [index, payout] of events.entries()) {
    if (payout.type !== 'timed_bounty') continue;
    const checkpoint = events[index - 1];
    assert(checkpoint.type === 'death_checkpoint' && checkpoint.role === payout.target);
    assert.equal(checkpoint.source.actor, encounter[payout.role].controller);
    assert.equal(payout.instanceId, encounter[payout.target].instanceId);
    assert.equal(payout.amount, 200);
    assert(!payouts.has(payout.instanceId) && !encounter.effectFree);
    payouts.add(payout.instanceId);
    if (transformations.some(event => event.role === payout.target)) {
      count(encounter[payout.role].controller, 'Timed Bounty for temporary form death');
    }
  }
  for (const item of reveal.equipmentCommitments ?? []) {
    if (item.cardId !== SHAPE_BELT) continue;
    used[item.controller].add(SHAPE_BELT);
    const outcomes = [...settlement.equipmentConsumptions ?? [], ...settlement.equipmentReturns ?? []]
      .filter(outcome => outcome.instanceId === item.instanceId);
    assert.equal(outcomes.length, 1, 'A committed Shape Belt must have exactly one final disposition.');
    if (!transformations.some(event => event.sourceInstanceId === item.instanceId)) {
      assert(encounter.effectFree || !roles.some(role => record.fighters[role].equipment?.instanceId === item.instanceId));
      count(item.controller, 'Shape Belt commitments without transformation');
    }
  }
  for (const role of roles) {
    const { controller, instanceId, terrainBonusHealth, cardId } = encounter.enteringFighters[role];
    const fighter = record.fighters[role];
    if (cardId === COPYCAT || cardId === GHOUL) used[controller].add(cardId);
    const formEvents = transformations.filter(event => event.role === role);
    if (fighter.equipment?.cardId === GREY_CLOAK && !encounter.effectFree) {
      assert.deepEqual(fighter.affinities, ['Neutral']);
      assert.equal(prepare.health[role].terrainBonusHealth, terrainBonusHealth);
      count(controller, 'Grey Cloak affinity overrides');
    }
    for (const event of events) {
      if (event.role !== role || event.type !== 'hit_effect' || event.sourceCardId !== GHOUL ||
        event.effect !== 'status' || event.statusId !== 'paralysis') continue;
      const strike = events.find(frame => frame.type === 'strike' && frame.role === role && frame.attempt === event.attempt);
      assert(strike && strike.damageType === 'physical' && strike.dealt > 0);
      assert.equal(fighter.cardId, GHOUL);
      count(controller, 'Ghoul Paralysis hits');
    }
    if (!formEvents.length) continue;
    let current = cardId;
    let lastStage = -1;
    for (const event of formEvents) {
      const { sourceCardId, from, to, permanentCardId } = event;
      const stage = layer[event.layer];
      assert(events.indexOf(event) < prepareIndex && stage > lastStage, 'Transformation repeated or out of preparation order.');
      assert.equal(permanentCardId, cardId);
      assert.equal(from.cardId, current);
      if (sourceCardId === COPYCAT) {
        assert.equal(cardId, COPYCAT);
        assert.equal(event.sourceInstanceId, instanceId);
        assert.equal(to.cardId, encounter.enteringFighters[opponent(role)].cardId);
        if (to.cardId === COPYCAT) count(controller, 'Copycat mirrored Copycat');
      } else {
        assert.equal(to.cardId, targetFor[sourceCardId]);
        if (sourceCardId === GHOUL) {
          assert(cardId === GHOUL && encounter.territoryStatus);
          assert.equal(event.sourceInstanceId, instanceId);
        }
        if (sourceCardId === BEAST_FORM) {
          assert(encounter.setupSnapshot.participants[controller].statuses.some(({ id }) => id === 'beast-form'));
          assert.equal(event.statusId, 'beast-form');
        }
        if (sourceCardId === SHAPE_BELT) {
          assert.equal(fighter.equipment?.cardId, SHAPE_BELT);
          assert.equal(event.sourceInstanceId, fighter.equipment.instanceId);
          assert(reveal.equipmentCommitments?.some(item => item.instanceId === event.sourceInstanceId));
        }
      }
      const printed = cardsById[to.cardId];
      assert.equal(to.attack, printed.attack);
      assert.equal(to.health, printed.health);
      assert.equal(to.maxHealth, printed.maxHealth);
      assert.deepEqual(to.affinities, affinitiesOf(printed));
      current = to.cardId;
      lastStage = stage;
      count(controller, metric[sourceCardId]);
    }
    assert.equal(fighter.cardId, current);
    assert.equal(prepare.health[role].terrainBonusHealth, terrainBonusHealth);
    assert.equal(prepare.health[role].exposedBaseHealth + prepare.health[role].suppressedBaseHealth,
      fighter.permanentCurrentHealth);
    if (formEvents.length > 1) count(controller, `${formEvents.length} temporary layers`);
    if (current === SEA_MONK) {
      assert.equal(encounter.effectFree?.cardId, SEA_MONK);
      assert(events.some(event => event.type === 'combat_suppression' && event.cardId === SEA_MONK));
      count(controller, 'Sea Monk temporary forms');
    }
    if (current === REED_STALKER && !encounter.effectFree && fighter.combatStatus?.id !== 'paralysis') {
      const opponentRole = opponent(role);
      const handCount = encounter.setupSnapshot.participants[record.fighters[opponentRole].controller].handCount;
      const opponentPaidForEquipment = reveal.equipmentCommitments?.some(item => item.role === opponentRole);
      const bonus = fighter.attackContributions.find(entry => entry.layer === 'creature' && entry.source === 'Reed Stalker');
      assert.equal(bonus?.value, 10 * (handCount - Number(Boolean(opponentPaidForEquipment))));
      assert.equal(fighter.intrinsicFirstStrike, true);
      count(controller, 'Reed Stalker hand bonus and First strike');
    }
    const [reversion, duplicate] = events.filter(event => event.type === 'temporary_reversion' && event.role === role);
    assert(reversion && !duplicate && events.indexOf(reversion) > events.indexOf(survival) && events.indexOf(reversion) < events.indexOf(settlement));
    assert.equal(reversion.from.cardId, current);
    assert.equal(reversion.to.cardId, cardId);
    assert.equal(reversion.alive, fight[role].alive);
    assert.equal(reversion.persistentHealth, settlement.health[role].exposedBaseHealth);
    const death = deaths.get(instanceId);
    if (!fight[role].alive) {
      assert.equal(death?.cardId, cardId);
      if (current !== cardId) {
        const { defeated } = events.find(event => event.type === 'death_checkpoint' && event.role === role);
        assert.equal(defeated.cardId, current);
        assert.equal(defeated.permanentCardId, cardId);
        assert.deepEqual(defeated.affinities, fighter.affinities);
      }
      assert.notEqual(settlement.occupant?.instanceId, instanceId);
      assert.equal(settlement.health[role].exposedBaseHealth, 0);
      count(controller, 'Temporary form deaths');
    } else {
      assert.equal(death, undefined);
      const { exposedBaseHealth: base, suppressedBaseHealth: suppressed } = survival.health[role];
      const permanentHealth = Math.min(fight[role].permanentMaxHealth, base + suppressed);
      assert.equal(settlement.health[role].exposedBaseHealth, permanentHealth);
      if (settlement.occupant?.instanceId === instanceId) {
        assert.equal(settlement.occupant.cardId, cardId);
        assert.equal(settlement.occupant.health, permanentHealth);
        count(controller, 'Temporary forms reverted on board');
      } else if (role === 'invader' && settlement.returnedCopy) {
        assert.equal(settlement.returnedCopy.cardId, cardId);
        assert.notEqual(settlement.returnedCopy.instanceId, instanceId);
        count(controller, 'Temporary forms reverted on fresh return');
      }
    }
  }
}

function observeMatch() {
  const deaths = new Map();
  let battleIndex = 0;
  let deathIndex = 0;
  let lastEquipmentDecision;
  let logIndex = 0;
  return state => {
    for (const side of sides) {
      const participant = state.participants[side];
      for (const copy of participant.hand) if (metric[copy.cardId]) drawn[side].add(copy.cardId);
      for (const zone of ['hand', 'drawPile', 'spent']) assert(!participant[zone].some(copy => copy.cardId === REED_STALKER));
    }
    assert(!Object.values(state.territories).some(tile => tile.creature?.instance.cardId === REED_STALKER));
    for (; logIndex < state.log.length; logIndex++) {
      const { kind, text } = state.log[logIndex];
      const cast = kind === 'spell' && /^(Player|Rival) cast Beast Form\b/.exec(text);
      if (!cast) continue;
      const side = cast[1].toLowerCase();
      used[side].add(BEAST_FORM);
      count(side, 'Beast Form casts');
    }
    const decision = state.equipmentDecision;
    if (decision && decision !== lastEquipmentDecision) {
      const projection = rivalPublicState(state);
      const { battle } = projection.equipmentDecision;
      assert(!Object.hasOwn(battle, 'originalEquipment'));
      assert(!Object.hasOwn(battle, 'setupRolls'));
      for (const role of roles) {
        assert(!Object.hasOwn(battle[role], 'equipment'));
        assert.equal(battle[role].cardId, decision.battle[role].instance.cardId);
      }
      for (const side of sides) {
        assert(!Object.hasOwn(projection.participants[side], 'drawPile'));
        assert.equal(projection.participants[side].drawCount, state.participants[side].drawPile.length);
      }
      lastEquipmentDecision = decision;
    }
    for (; deathIndex < state.destructionHistory.length; deathIndex++) {
      const death = state.destructionHistory[deathIndex];
      assert(!deaths.has(death.instance.instanceId));
      deaths.set(death.instance.instanceId, death);
    }
    if (state.battleHistory.length > battleIndex) {
      assert.equal(state.battleHistory.length, ++battleIndex);
      auditBattle(state.combatResult, deaths);
    }
  };
}

const seed = Number(process.argv[2] ?? FIRST_SIMULATION_SEED);
const matches = Number(process.argv[3] ?? 240);
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert(Number.isSafeInteger(matches) && matches > 0);
const winners = { player: 0, rival: 0, draw: 0 };
const endings = {};
for (let i = 0; i < matches; i++) {
  const [player, rival] = pairings[i % pairings.length];
  const decksById = {
    starter_fire_earth: { ...catalog.decksById.starter_fire_earth, recipe: player },
    rival_fixed: { ...catalog.decksById.rival_fixed, recipe: rival },
  };
  const matchSeed = (seed + i) >>> 0;
  const runner = simulateMatch(matchSeed, { cardsById, decksById }, observeMatch());
  let step = runner.next();
  while (!step.done) step = runner.next();
  const { failure, trace, winner, reason } = step.value;
  assert(!failure, `Seed ${matchSeed}: ${failure}\n${trace?.join('\n') ?? ''}`);
  winners[winner ?? 'draw']++;
  endings[reason] = (endings[reason] ?? 0) + 1;
}
const summarize = records => Object.fromEntries(sides.map(side => [side, [...records[side]].sort()]));
console.log(JSON.stringify({ seed, matches, battles, winners, endings, drawn: summarize(drawn), used: summarize(used), committed: counts }, null, 2));
