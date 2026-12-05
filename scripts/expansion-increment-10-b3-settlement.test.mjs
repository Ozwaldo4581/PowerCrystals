import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { landingToll } from '../economy.js';
import { expandRecipe } from '../opening-deal.js';
import { HAND_LIMIT, PHASES, acknowledgeCombat, commitEquipment, commitInvasion, commitSpell, completeInvasion,
  discardCard, liquidateTerritory, previewLiquidation, previewSpell } from '../rules.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const cardsById = Object.fromEntries([read('Power_Crystals_Fixed_Decks.json'),
  ...[...'abcdefghij'].map(wave => read(`assets/power-crystals-expansion-${wave}.json`))]
  .flatMap(({ cards }) => cards.map(card => [card.id, card])));
const copy = id => expandRecipe({ [id]: 1 })[0];
const rng = () => assert.fail('These battles have no random outcomes');
const options = { cardsById, rng };
const spaceId = 2;

function place(state, id, owner, cardId, stats) {
  const { attack, health, maxHealth } = cardsById[cardId];
  return Object.assign(state.territories[id], {
    owner, creature: { instance: copy(cardId), attack, health, maxHealth, ...stats },
  });
}

function setup(actor, defenderId, stats) {
  const other = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, other], phase: PHASES.SPELL });
  const invader = state.participants[actor];
  const defender = state.participants[other];
  invader.position = spaceId;
  invader.crystals = defender.crystals = 500;
  const tile = place(state, spaceId, other, defenderId, stats);
  return { state, invader, defender, tile };
}

function cast(state, actor, cardId, target) {
  const spell = copy(cardId);
  const participant = state.participants[actor];
  participant.hand.push(spell);
  const quote = previewSpell(state, actor, spell.instanceId, target, cardsById);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, actor, spell.instanceId, target, cardsById, quote, options);
  assert(result.ok, result.reason);
  assert(participant.spent.includes(spell));
}

function invade(state, invader, defender, { invaderId = 'card_16', weapon, armor, discard } = {}) {
  const landing = Object.freeze({ id: 1, visitor: invader.id, spaceId });
  Object.assign(state, { phase: PHASES.LANDING_DECISION, lastLanding: landing, hasRolled: true });
  const advancing = copy(invaderId);
  invader.hand.push(advancing);
  const discards = discard ? [discard.instanceId] : undefined;
  const invasion = commitInvasion(state, invader.id, landing, advancing.instanceId, cardsById, discards);
  assert(invasion.ok, invasion.reason);
  const equipment = [];
  for (const [participant, id] of [[invader, weapon], [defender, armor]]) {
    const item = id && copy(id);
    if (item) participant.hand.push(item);
    const choice = commitEquipment(state, participant.id, state.equipmentDecision, item?.instanceId ?? null, cardsById, rng);
    assert(choice.ok, choice.reason);
    equipment.push(item);
  }
  return { encounter: state.combatEncounter, advancing, equipment };
}

for (const actor of ['player', 'rival']) {
  test(`${actor} Bare Knuckles preserves capture and equipment spending while suppressing Oracle and Timed Bounty`, () => {
    const { state, invader, defender, tile } = setup(actor, 'card_119', { health: 5 });
    const defeated = tile.creature.instance;
    // The defender has a full hand after paying for Returning Disc. An Oracle
    // draw would require an off-turn discard before the combat could settle.
    defender.hand = expandRecipe({ card_16: HAND_LIMIT - 1 });
    const drawn = copy('card_18');
    defender.drawPile = [drawn];
    cast(state, actor, 'card_371', spaceId);
    cast(state, actor, 'card_394', actor);
    const balances = [invader.crystals, defender.crystals];
    const { encounter, advancing, equipment: [claw, disc] } = invade(state, invader, defender,
      { weapon: 'card_31', armor: 'card_258' });
    const afterCommit = [invader.crystals, defender.crystals];
    assert.deepEqual(afterCommit, [balances[0] - cardsById[advancing.cardId].costCrystals - cardsById[claw.cardId].costCrystals,
      balances[1] - cardsById[disc.cardId].costCrystals]);
    defender.hand.push(copy('card_16'));
    const complete = completeInvasion(state, encounter, options);
    assert(complete.ok && !complete.awaitingDiscard && !complete.blocked);
    assert.equal(state.pendingDiscard, null);
    assert.equal(defender.drawPile[0], drawn);
    assert.deepEqual([tile.owner, tile.creature.instance, state.combatResult.outcome, state.combatResult.toll],
      [actor, advancing, 'captured', null]);
    assert.equal(tile.status ?? null, null);
    assert.deepEqual(state.destructionHistory.map(death => [death.instance, death.source.actor]), [[defeated, actor]]);
    assert.deepEqual([invader.crystals, defender.crystals], afterCommit);
    assert.deepEqual(state.combatResult.equipmentReturns, []);
    assert.equal(invader.spent.filter(item => item === claw).length, 1);
    assert.equal(defender.spent.filter(item => item === disc).length, 1);
    assert.equal(state.battleHistory.length, 1);
    assert.equal(completeInvasion(state, encounter, options).ok, false);
    assert(acknowledgeCombat(state, state.combatResult));
    assert.equal(state.destructionCount, 1);
  });

  test(`${actor} Bare Knuckles suppresses paid immunity and leaves the final landing toll mandatory`, () => {
    const { state, invader, defender, tile } = setup(actor, 'card_115', { attack: 0 });
    tile.level = 3;
    cast(state, actor, 'card_371', spaceId);
    place(state, 5, actor, 'card_16').level = 3;
    invader.crystals = cardsById.card_16.costCrystals + cardsById.card_31.costCrystals;
    const { encounter, equipment: [claw] } = invade(state, invader, defender, { weapon: 'card_31' });
    const toll = landingToll(state, actor, spaceId);
    const initialDefender = defender.crystals;
    assert.equal(invader.crystals, 0);
    assert(completeInvasion(state, encounter, options).blocked);
    const result = state.combatResult;
    assert.deepEqual([result.outcome, result.toll, tile.owner, state.destructionCount], ['retreat', toll, defender.id, 0]);
    assert.equal(result.fight.strikes[0].dealt, 40);
    assert.equal(result.fight.obligations, undefined);
    assert.equal(defender.crystals, initialDefender);
    assert.equal(state.tollObligation.amount, toll);
    assert(!previewLiquidation(state, actor, 5).ok);
    assert(acknowledgeCombat(state, result));
    const release = previewLiquidation(state, actor, 5);
    assert(release.ok, release.reason);
    assert(liquidateTerritory(state, actor, release, options).ok);
    assert.equal(state.tollObligation.status, 'paid');
    assert.equal(defender.crystals, initialDefender + toll);
    assert.equal(invader.spent.filter(item => item === claw).length, 1);
    assert.equal(tile.status.id, 'bare-knuckles');
    assert.equal(state.battleHistory.length, 1);
  });

  test(`${actor} Riddle Sphinx preserves off-turn overflow and a single Bounty settlement after its Confusion Hit`, () => {
    const { state, invader, defender, tile } = setup(actor, 'card_119', { health: 5 });
    const defeated = tile.creature.instance;
    defender.hand = expandRecipe({ card_16: HAND_LIMIT });
    const drawn = copy('card_18');
    defender.drawPile = [drawn];
    const discard = copy('card_16');
    invader.hand.push(discard);
    place(state, 4, actor, 'card_16');
    cast(state, actor, 'card_394', actor);
    const { encounter, advancing } = invade(state, invader, defender, { invaderId: 'card_226', discard });
    const afterCommit = invader.crystals;
    assert(invader.spent.includes(discard));
    assert(completeInvasion(state, encounter, options).awaitingDiscard);
    assert.deepEqual([state.pendingDiscard.actor, state.pendingDiscard.drawId], [defender.id, drawn.instanceId]);
    assert.deepEqual([state.battleHistory.length, state.destructionCount, invader.crystals, tile.owner], [0, 0, afterCommit, defender.id]);
    assert(discardCard(state, defender.id, drawn.instanceId, drawn.instanceId).ok);
    assert(completeInvasion(state, encounter, options).ok);
    const { record } = state.combatResult;
    const event = type => record.events.findIndex(frame => frame.type === type);
    assert.equal(record.events[event('hit_effect')].statusId, 'confusion');
    assert(event('hit_effect') < event('death_checkpoint') && event('death_checkpoint') < event('defeat_effect'));
    assert.deepEqual(state.destructionHistory.map(death => [death.instance, death.source.actor]), [[defeated, actor]]);
    assert.deepEqual([tile.owner, tile.creature.instance, invader.crystals], [actor, advancing, afterCommit + 200]);
    assert.equal(record.events.filter(frame => frame.type === 'timed_bounty').length, 1);
    assert.equal(defender.spent.filter(item => item === drawn).length, 1);
    assert.equal(completeInvasion(state, encounter, options).ok, false);
    assert(acknowledgeCombat(state, state.combatResult));
    assert.deepEqual([state.battleHistory.length, state.destructionCount, invader.crystals], [1, 1, afterCommit + 200]);
  });
}
