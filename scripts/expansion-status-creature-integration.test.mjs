import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkEquipment } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { dealOpeningHands } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { checkInvasion, checkSummon, chooseTurnOrder, commitEquipment, commitInvasion, commitRoll,
  completeInvasion, endTurn, finishBoardActions, getLandingDecision, passSpell, stepMovement, summonCreature } from '../rules.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createMatchAudit } from '../simulation-audit.js';
import { createInitialState } from '../state.js';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(readJson('../Power_Crystals_Fixed_Decks.json'));
const expansions = ['a', 'b', 'c', 'd'].map(wave => validateExpansionCards(readJson(`../assets/power-crystals-expansion-${wave}.json`)));
const { cardsById } = createPlayableCatalog(fixed, { ordinary: expansions.flat() });
const newCreatures = expansions.at(-1).filter(card => card.kind === 'creature');
const deckId = { player: 'starter_fire_earth', rival: 'rival_fixed' };
const prerequisiteSpace = { Fire: 5, Earth: 3, Air: 4 };
const defenderSpace = 8;
const mercenary = 'card_16';
const rat = 'card_18';
const sunfireScroll = 'card_297';

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function deckWithExtraCopies(deck, cardId) {
  const recipe = { ...deck.recipe, [cardId]: 4 };
  delete recipe.card_409;
  delete recipe.card_410;
  assert.equal(Object.values(recipe).reduce((total, count) => total + count, 0), 50);
  return { ...deck, recipe: Object.freeze(recipe) };
}

function prepareMatch(card, actor, attacker, enemyCardId, scroll, assist) {
  const decksById = {
    ...fixed.decksById,
    [deckId[actor]]: deckWithExtraCopies(fixed.decksById[deckId[actor]], card.id),
    ...(scroll && { [deckId[attacker]]: deckWithExtraCopies(fixed.decksById[deckId[attacker]], sunfireScroll) }),
  };
  // Search a reproducible sequence of shuffles for a hand that supports the fixture.
  // Each participant still draws actual deck instances in the production draw phase.
  const firstSeed = 0x32d24000 + Number(card.id.slice(5)) * 100 + Number(actor === 'rival');
  for (let seed = firstSeed; seed < firstSeed + 500; seed++) {
    const state = createInitialState();
    const rng = seededRandom(seed);
    dealOpeningHands(state, decksById, rng);
    const opening = id => {
      const { hand, drawPile } = state.participants[id];
      return [...hand, drawPile.at(-1)].map(copy => copy.cardId);
    };
    const own = opening(actor);
    const other = opening(attacker);
    if (!own.includes(card.id) || !own.includes(mercenary) || !other.includes(enemyCardId) ||
        (assist && own.filter(id => cardsById[id].kind === 'creature').length < 3) ||
        (scroll && !other.includes(sunfireScroll))) continue;
    const drawOptions = { decksById, shuffleRng: rng, rng };
    chooseTurnOrder(state, () => actor === 'player' ? 0.1 : 0.9, drawOptions);
    return { state, drawOptions };
  }
  assert.fail(`No seeded opening for ${actor} using ${card.name}`);
}

function land(state, actor, spaceId) {
  const distance = spaceId - state.participants[actor].position;
  assert(passSpell(state, actor).ok);
  const roll = commitRoll(state, actor, () => (distance - 0.5) / 6);
  assert.equal(roll.path.at(-1), spaceId);
  while (state.movement) assert(stepMovement(state).ok);
  assert.equal(state.participants[actor].position, spaceId);
}

for (const actor of ['player', 'rival']) {
  const attacker = actor === 'player' ? 'rival' : 'player';
  for (const card of newCreatures) {
    test(`${actor} deploys and defends with ${card.name} from a seeded 50-card recipe`, () => {
      const scroll = ['card_6', 'card_220'].includes(card.id);
      const assist = ['card_162', 'card_173'].includes(card.id);
      const enemyCardId = card.id === 'card_65' ? rat : mercenary;
      const { state, drawOptions } = prepareMatch(card, actor, attacker, enemyCardId, scroll, assist);
      const audit = createMatchAudit(cardsById);
      audit.observe(state);
      const owner = state.participants[actor];
      const challenger = state.participants[attacker];
      const instance = owner.hand.find(copy => copy.cardId === card.id);
      const pioneer = owner.hand.find(copy => copy.cardId === mercenary);
      const required = card.summonRequirements?.ownedTerrains[0];
      land(state, actor, prerequisiteSpace[required] ?? 3);
      if (required) {
        assert.deepEqual(checkSummon(state, actor, instance.instanceId, cardsById),
          { ok: false, reason: `Requires owned terrain: ${required}.` });
      }
      assert(summonCreature(state, actor, pioneer.instanceId, cardsById).ok);
      audit.observe(state);
      assert(finishBoardActions(state, actor).ok);
      assert(passSpell(state, actor).ok);
      assert(endTurn(state, actor, drawOptions).ok);
      land(state, attacker, 6);
      assert(finishBoardActions(state, attacker).ok);
      assert(passSpell(state, attacker).ok);
      assert(endTurn(state, attacker, drawOptions).ok);

      land(state, actor, defenderSpace);
      const previewState = JSON.stringify(state);
      const quote = checkSummon(state, actor, instance.instanceId, cardsById);
      assert(quote.ok, quote.reason);
      assert.equal(JSON.stringify(state), previewState);
      const wallet = owner.crystals;
      assert(summonCreature(state, actor, instance.instanceId, cardsById).ok);
      assert(!summonCreature(state, actor, instance.instanceId, cardsById).ok);
      assert.equal(owner.crystals, wallet - card.costCrystals);
      const territory = state.territories[defenderSpace];
      assert.equal(territory.owner, actor);
      assert.equal(territory.creature.instance, instance);
      assert.deepEqual([territory.creature.attack, territory.creature.health, territory.creature.maxHealth],
        [card.attack, card.health, card.maxHealth]);

      // Seed the separate public conditions for the three conditional combat abilities.
      if (card.id === 'card_88' || card.id === 'card_160') {
        assert(applyStatus(state, makeStatus('land-ward', 'card_405', defenderSpace, actor, state)));
      }
      if (card.id === 'card_93') owner.spent.push(...owner.drawPile.splice(-3));
      audit.observe(state);
      assert(finishBoardActions(state, actor).ok);
      assert(passSpell(state, actor).ok);
      assert(endTurn(state, actor, drawOptions).ok);
      land(state, attacker, defenderSpace);
      const invasionCopy = challenger.hand.find(copy => copy.cardId === enemyCardId);
      const landing = getLandingDecision(state, attacker);
      assert(landing.ok, landing.reason);
      if (card.id === 'card_17') assert.equal(landing.toll, 0);
      if (card.id === 'card_65') assert.equal(landing.toll, 60);
      const invasion = checkInvasion(state, attacker, invasionCopy.instanceId, cardsById);
      assert(invasion.ok, invasion.reason);
      assert(commitInvasion(state, attacker, landing.landing, invasionCopy.instanceId, cardsById).ok);
      audit.observe(state);
      const weapon = scroll ? challenger.hand.find(copy => copy.cardId === sunfireScroll) : null;
      const support = assist ? owner.hand.find(copy => cardsById[copy.cardId].kind === 'creature' &&
        checkEquipment(owner, card.id, copy.instanceId, cardsById).ok) : null;
      if (assist) assert(support);
      assert(commitEquipment(state, attacker, state.equipmentDecision, weapon?.instanceId ?? null, cardsById, drawOptions.rng).ok);
      const battle = commitEquipment(state, actor, state.equipmentDecision, support?.instanceId ?? null, cardsById, drawOptions.rng);
      assert(battle.ok, battle.reason);
      const { encounter } = battle;
      assert.equal(encounter.defender.instance, instance);
      assert.equal(encounter.defender.controller, actor);
      if (card.id === 'card_88' || card.id === 'card_93') {
        assert.equal(encounter.defender.combatAttack, card.attack + 20);
        assert.equal(encounter.defender.temporaryBonusHealth, 20);
      }
      if (card.id === 'card_160') assert.equal(encounter.defender.suppressedBaseHealth, 20);
      if (assist) {
        assert.equal(encounter.defender.equipment.instance, support);
        assert(encounter.defender.equipment.assist);
      }
      audit.observe(state);
      assert(completeInvasion(state, encounter, drawOptions).ok);
      assert(!completeInvasion(state, encounter, drawOptions).ok);
      assert.equal(state.battleHistory.length, 1);
      const [record] = state.battleHistory;
      const enemyStrike = record.events.find(event => event.type === 'strike' && event.role === 'invader');
      assert(enemyStrike);
      if (scroll || card.id === 'card_68') {
        assert.equal(enemyStrike.damageType, scroll ? 'scroll' : 'physical');
        assert(enemyStrike.immunity);
        assert.equal(enemyStrike.dealt, 0);
      }
      if (card.id === 'card_220') assert.equal(record.events.find(event => event.type === 'prepare').attackOrder[0], 'defender');
      if (card.id === 'card_65') assert.equal(record.events.find(event => event.type === 'landing_toll').paid, 60);
      audit.observe(state);
      assert.equal(audit.stats[actor].summons, 2);
      assert.equal(audit.stats[attacker].landingInvasions, 1);
    });
  }
}
