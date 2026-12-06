import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CARD_USE, quoteCardCost } from '../card-costs.js';
import { describeLandingCombat, prepareCombat, resolveCombat } from '../combat.js';
import { landingToll } from '../economy.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { movementDirectionStatus, movementRollRule } from '../movement-status.js';
import { createMatchCard } from '../opening-deal.js';
import { planMovementRoute } from '../participant-movement.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { pickRival, RIVAL_WEIGHTS } from '../rival-evaluator.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import {
  PHASES, checkSpell, checkSummon, chooseMovementDirection, chooseTurnOrder, commandSpacesFor, commitRoll, commitSpell,
  executeTerritoryCommand, lapPayment, passSpell, payLandingToll, previewSpell, previewTerritoryCommand,
  processArrival, stepMovement, summonCreature,
} from '../rules.js';
import {
  applyStatus, expirePhaseStatuses, finishStatusTurn, getParticipantStatus, getParticipantStatuses, hasParticipantStatus,
  makeStatus, removeParticipantStatus, statusDefinition,
} from '../shared-status.js';
import { createInitialState } from '../state.js';
import { invasionBlockReason } from '../status-rule-gates.js';
import { applyStatusSpell, statusSpellTargets } from '../status-spell-effects.js';

const assets = new URL('../assets/', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, assets), 'utf8'));
const fixed = validateFixedDecks(read('../Power_Crystals_Fixed_Decks.json'));
const ordinary = readdirSync(assets).filter(file => /^power-crystals-expansion-[a-z]+\.json$/.test(file)).sort()
  .flatMap(file => validateExpansionCards(read(file)));
const { cardsById: cards } = createPlayableCatalog(fixed, {
  ordinary, generated: validateGeneratedCards(read('power-crystals-generated.json')),
  rivalOnly: validateRivalOnlyCards(read('power-crystals-rival-only.json')),
});
const noRandom = () => assert.fail('This action must not sample match RNG.');

function fixture(first = 'player') {
  const state = createInitialState({ postMovementActions: true });
  chooseTurnOrder(state, () => first === 'player' ? 0 : .99);
  for (const participant of Object.values(state.participants)) participant.crystals = 1000;
  return state;
}

function give(state, cardId, actor = state.activeParticipant) {
  const instance = createMatchCard(cardId);
  state.participants[actor].hand.push(instance);
  return instance;
}

function place(state, id, owner, cardId = 'card_16', stats = {}) {
  const { attack, health, maxHealth } = cards[cardId];
  const creature = { attack, health, maxHealth, instance: createMatchCard(cardId), ...stats };
  return Object.assign(state.territories[id], { owner, creature });
}

function status(state, id, source, target = state.activeParticipant, actor = state.activeParticipant) {
  const applied = makeStatus(id, source, target, actor, state);
  assert.equal(applyStatus(state, applied), true);
  return applied;
}

function active(state, actor = state.activeParticipant) {
  return getParticipantStatuses(state.participants[actor]);
}

function cast(state, instance, target, { rng = noRandom, expected } = {}) {
  const actor = state.activeParticipant;
  const quote = expected ?? previewSpell(state, actor, instance.instanceId, target, cards);
  assert.equal(quote.ok, true, quote.reason);
  const result = commitSpell(state, actor, instance.instanceId, target, cards, quote, { rng });
  assert.equal(result.ok, true, result.reason);
  return result;
}

function moveOntoVacantLand(state) {
  assert.equal(passSpell(state, state.activeParticipant).ok, true);
  assert.equal(commitRoll(state, state.activeParticipant, () => 0).ok, true);
  assert.equal(stepMovement(state).ok, true);
  assert.equal(state.phase, PHASES.POST_MOVE);
}

test('Distinct positive, negative and neutral statuses stay active on independent participants', () => {
  const state = fixture();
  const war = status(state, 'war-chant', 'card_336');
  const guard = status(state, 'guard-chant', 'card_469');
  const ban = status(state, 'summon-ban', 'card_449', 'player', 'rival');
  const double = status(state, 'double-cost', 'card_476', 'player', 'rival');
  const fixed = status(state, 'roll-zero', 'card_388');
  const rivalWar = status(state, 'war-chant', 'card_336', 'rival');
  assert.deepEqual(active(state), [war, guard, ban, double, fixed]);
  assert.deepEqual(active(state, 'rival'), [rivalWar]);
  assert.deepEqual(active(state).map(item => statusDefinition(item.id).polarity),
    ['positive', 'positive', 'negative', 'negative', 'neutral']);
  assert.equal(hasParticipantStatus(state.participants.player, 'war-chant'), true);
  assert.equal(getParticipantStatus(state.participants.rival, 'war-chant'), rivalWar);
});

test('Remote command sources share one identity and replace with either a shorter or a longer duration', () => {
  const state = fixture();
  const war = status(state, 'war-chant', 'card_336');
  const original = status(state, 'far-command', 'card_439');
  const shorter = status(state, 'quick-command', 'card_461');
  assert.deepEqual(active(state), [war, shorter]);
  assert.equal(shorter.identity, original.identity);
  assert.equal(shorter.expiry.kind, 'next-complete-turn');
  assert(shorter.expiry.round < original.expiry.round);
  assert.equal(getParticipantStatus(state.participants.player, 'remote-command'), shorter);
  assert.equal(removeParticipantStatus(state, 'player', 'remote-command', original), null);
  assert.deepEqual(active(state), [war, shorter]);

  const longer = status(state, 'far-command', 'card_439');
  assert.equal(longer.expiry.kind, 'phase');
  assert(longer.expiry.round > shorter.expiry.round);
  assert.deepEqual(active(state), [war, longer]);
  assert.equal(getParticipantStatus(state.participants.player, 'quick-command'), longer);
  state.round = shorter.expiry.round;
  finishStatusTurn(state);
  assert.deepEqual(active(state), [war, longer], 'obsolete next-complete-turn record cannot remove the replacement');
  state.round = longer.expiry.round;
  expirePhaseStatuses(state, PHASES.SPELL);
  assert.deepEqual(active(state), [war]);
});

test('Invalid and negated applications preserve the original matching status and unrelated statuses', () => {
  const state = fixture();
  const war = status(state, 'war-chant', 'card_336', 'rival');
  const other = status(state, 'lap-boost', 'card_472', 'rival');
  const spellGuard = status(state, 'spell-guard', 'card_329', 'rival');
  const spell = give(state, 'card_336');
  assert.equal(previewSpell(state, 'player', spell.instanceId, 1, cards).ok, false);
  assert.deepEqual(active(state, 'rival'), [war, other, spellGuard]);

  const quote = previewSpell(state, 'player', spell.instanceId, 'rival', cards);
  assert.equal(quote.automaticProtection.status, spellGuard);
  const replacement = status(state, 'spell-guard', 'card_248', 'rival');
  const stale = commitSpell(state, 'player', spell.instanceId, 'rival', cards, quote, { rng: noRandom });
  assert.equal(stale.ok, false);
  assert.deepEqual(active(state, 'rival'), [war, other, replacement]);
  const result = cast(state, spell, 'rival');
  assert.equal(result.effectResult.negated, true);
  assert.deepEqual(active(state, 'rival'), [war, other]);
  assert.equal(state.log.filter(event => event.kind === 'status-consumed' && event.text.includes('Spell Guard')).length, 1);
});

test('Selective removal quotes show exactly the eligible records and preserve neutral statuses', () => {
  const state = fixture();
  const war = status(state, 'war-chant', 'card_336');
  const guard = status(state, 'guard-chant', 'card_469');
  const fixed = status(state, 'roll-zero', 'card_388');
  const ban = status(state, 'summon-ban', 'card_449', 'player', 'rival');
  const cost = status(state, 'double-cost', 'card_476', 'player', 'rival');
  status(state, 'spell-guard', 'card_329', 'rival');
  const instance = createMatchCard('card_355');
  function quote(participantRemoval) {
    const spell = { scope: 'player', operation: 'clear', cleansing: true, participantRemoval };
    const targets = statusSpellTargets(state, 'player', spell, cards, { instance });
    return { spell, targets, player: targets.find(target => target.id === 'player') };
  }
  function remove(selection) {
    assert.equal(applyStatusSpell(state, 'player', selection.spell, selection.player, { instance, rng: noRandom }).ok, true);
  }

  const positive = quote({ kind: 'positive' });
  assert.deepEqual(positive.player.removedStatuses.map(entry => entry.status), [war, guard]);
  assert.match(positive.player.summary, /War Chant.*Guard Chant/);
  remove(positive);
  assert.deepEqual(active(state), [fixed, ban, cost]);

  const negative = quote({ kind: 'negative' });
  assert.deepEqual(negative.targets.map(target => target.id), ['player']);
  assert.deepEqual(negative.player.removedStatuses.map(entry => entry.status), [ban, cost]);
  assert.match(negative.player.summary, /Summon Ban.*Double Cost/);
  remove(negative);
  assert.deepEqual(active(state), [fixed]);
  assert.deepEqual(quote({ kind: 'negative' }).targets, []);
  assert.deepEqual(quote({ kind: 'positive' }).targets.map(target => target.id), ['rival']);

  const specific = quote({ kind: 'specific', identity: 'roll-zero' });
  assert.deepEqual(specific.player.removedStatuses.map(entry => entry.status), [fixed]);
  remove(specific);
  assert.deepEqual(active(state), []);
  assert.equal(active(state, 'rival').length, 1);
});

test('Lift Curse rejects same-source replacements and expanded removal sets before payment', () => {
  for (const change of ['replacement', 'addition']) {
    const state = fixture();
    const { player, rival } = state.participants;
    const war = status(state, 'war-chant', 'card_336', 'rival');
    const guard = status(state, 'spell-guard', 'card_329', 'rival');
    const cleansing = give(state, 'card_355');
    const original = previewSpell(state, 'player', cleansing.instanceId, 'rival', cards);
    assert.deepEqual(original.target.removedStatuses.map(({ status }) => status), [war, guard]);
    assert.match(original.summary, /War Chant.*Spell Guard/);
    assert.equal(original.automaticProtection, undefined);
    if (change === 'replacement') status(state, 'war-chant', 'card_336', 'rival');
    else status(state, 'summon-ban', 'card_449', 'rival');

    const snapshot = structuredClone(rival.statuses);
    const rejected = commitSpell(state, 'player', cleansing.instanceId, 'rival', cards, original, { rng: noRandom });
    assert.equal(rejected.ok, false);
    assert.deepEqual(rival.statuses, snapshot);
    assert.deepEqual(player.hand, [cleansing]);
    assert.equal(player.crystals, 1000);

    cast(state, cleansing, 'rival', { rng: () => 0 });
    assert.deepEqual(active(state, 'rival'), []);
    assert.deepEqual(player.drawPile, [cleansing]);
    assert(!player.spent.includes(cleansing));
    assert(!checkSpell(state, 'player', cleansing.instanceId, cards).ok);
  }
});

test('Storyteller revalidates both removal sets, pays once, and preserves territory and area statuses', () => {
  const state = fixture();
  const tile = place(state, 1, 'player', 'card_98');
  moveOntoVacantLand(state);
  const territory = status(state, 'land-ward', 'card_405', 1);
  const area = status(state, 'land-lock', 'card_351', 'land-lock');
  status(state, 'spell-guard', 'card_329', 'player');
  status(state, 'war-chant', 'card_336', 'player');
  status(state, 'double-cost', 'card_476', 'rival');
  status(state, 'summon-ban', 'card_449', 'rival');
  const command = { kind: 'activate', spaceId: 1, target: 'all' };
  const original = previewTerritoryCommand(state, 'player', command, cards);
  assert.equal(original.ok, true, original.reason);
  assert.match(original.summary, /Spell Guard.*War Chant.*Double Cost.*Summon Ban/);
  status(state, 'double-cost', 'card_476', 'rival');
  assert.equal(executeTerritoryCommand(state, 'player', command, cards, { expected: original }).ok, false);
  assert.equal(state.participants.player.crystals, 1000);
  const current = previewTerritoryCommand(state, 'player', command, cards);
  assert.equal(executeTerritoryCommand(state, 'player', command, cards, { expected: current }).ok, true);
  assert.deepEqual([active(state, 'player'), active(state, 'rival')], [[], []]);
  assert.equal(state.participants.player.crystals, 970);
  assert.equal(tile.status, territory);
  assert.equal(state.areaStatuses['land-lock'], area);
});

test('Fixed and next-complete-turn clocks expire only due records after replacements', () => {
  const state = fixture();
  const oldWar = status(state, 'war-chant', 'card_336');
  const guard = status(state, 'guard-chant', 'card_469');
  const rivalGuard = status(state, 'spell-guard', 'card_329', 'rival');
  const persistent = status(state, 'spell-guard', 'card_329');
  const command = status(state, 'quick-command', 'card_461');
  state.round = command.expiry.round - 1;
  finishStatusTurn(state);
  assert(active(state).includes(command));
  state.round = command.expiry.round;
  finishStatusTurn(state);
  assert(!active(state).includes(command));
  const newWar = status(state, 'war-chant', 'card_336');
  state.round = oldWar.expiry.round;
  const guardAppliedToRival = Object.freeze({ ...guard, target: 'rival' });
  assert(applyStatus(state, guardAppliedToRival));
  expirePhaseStatuses(state, PHASES.SPELL);
  assert.deepEqual(active(state), [persistent, newWar]);
  assert.deepEqual(active(state, 'rival'), [rivalGuard]);
  assert.equal(state.log.filter(event => event.text.includes('Guard Chant expired')).length, 2);
  assert.equal(state.log.filter(event => event.text.includes('War Chant expired')).length, 0);
  state.round = newWar.expiry.round;
  expirePhaseStatuses(state, PHASES.SPELL);
  assert.deepEqual(active(state), [persistent]);
});

test('Turn income, qualifying Base payout, and Base expiration each resolve once', () => {
  const state = createInitialState({ postMovementActions: true });
  Object.assign(state, { activeParticipant: 'player', turnOrder: ['player', 'rival'], phase: PHASES.SPELL });
  const { player, rival } = state.participants;
  give(state, 'card_16');
  give(state, 'card_18');
  const stipend = status(state, 'hand-stipend', 'card_365');
  const boost = status(state, 'lap-boost', 'card_472');
  const double = status(state, 'double-cost', 'card_476');
  const war = status(state, 'war-chant', 'card_336');
  const share = status(state, 'bonus-share', 'card_471', 'rival');
  state.activeParticipant = null;
  chooseTurnOrder(state, () => 0);
  assert.equal(player.crystals, 220);
  assert.deepEqual(active(state), [stipend, boost, double, war]);
  player.checkpoints = { A: true, B: true };
  processArrival(state, 'player', 0);
  assert.equal(player.crystals, 220 + Math.floor(lapPayment(1, 0) * 1.5));
  assert.equal(rival.crystals, 200 + lapPayment(1, 0));
  assert.deepEqual(active(state), [war]);
  assert.deepEqual(active(state, 'rival'), [share]);
  const lap = state.log.findIndex(event => event.text.includes('completed lap'));
  const copy = state.log.findIndex(event => event.text.includes('from Bonus Share'));
  const expirations = state.log.filter(event => event.kind === 'status-consumed');
  assert.deepEqual(expirations.length, 3);
  assert(lap >= 0 && copy > lap && state.log.indexOf(expirations[0]) > copy);
});

test('Forced Base relocation consumes every until-Base status without awarding a completed lap', () => {
  const state = fixture();
  const { rival } = state.participants;
  const ongoing = status(state, 'guard-chant', 'card_469', 'rival');
  status(state, 'lap-boost', 'card_472', 'rival');
  status(state, 'toll-share', 'card_357', 'rival');
  rival.checkpoints = { A: true, B: true };
  processArrival(state, 'rival', 0, { forcedRelocation: true });
  assert.equal(rival.crystals, 1000);
  assert.deepEqual(rival.checkpoints, { A: true, B: true });
  assert.deepEqual(active(state, 'rival'), [ongoing]);
});

test('Bankruptcy clears the debtor’s full collection while keeping the creditor’s collection intact', () => {
  const state = fixture();
  const { player } = state.participants;
  status(state, 'war-chant', 'card_336');
  status(state, 'double-cost', 'card_476');
  status(state, 'lap-boost', 'card_472');
  const guard = status(state, 'spell-guard', 'card_329', 'rival');
  const remote = status(state, 'far-command', 'card_439', 'rival');
  place(state, 1, 'rival');
  assert(passSpell(state, 'player').ok);
  assert(commitRoll(state, 'player', () => 0).ok);
  assert(stepMovement(state).done);
  player.crystals = 0;
  const result = payLandingToll(state, 'player', state.lastLanding);
  assert(result.ok && result.bankruptcy);
  assert.equal(player.position, 0);
  assert.deepEqual(active(state, 'player'), []);
  assert.deepEqual(active(state, 'rival'), [guard, remote]);
});

test('The latest die and direction modifiers determine the committed route; all next-roll instances expire', () => {
  const state = fixture();
  const { player } = state.participants;
  player.position = 10;
  const persistentDie = status(state, 'sprint', 'card_384');
  status(state, 'roll-one', 'card_389');
  const fixed = status(state, 'roll-six', 'card_392');
  status(state, 'direction-choice', 'card_10');
  const reverse = status(state, 'reverse-step', 'card_332');
  const guard = status(state, 'spell-guard', 'card_329');

  assert(passSpell(state, 'player').ok);
  const snapshot = structuredClone(state);
  const forecast = rivalPublicState(state);
  assert.equal(movementRollRule(forecast, 'player').status.id, fixed.id);
  assert.equal(movementDirectionStatus(forecast, 'player').id, reverse.id);
  const route = planMovementRoute(forecast, 'player', 6);
  assert.deepEqual(route.path, [9, 8, 7, 6, 5, 4]);
  assert.deepEqual(state, snapshot);

  const roll = commitRoll(state, 'player', noRandom);
  assert.deepEqual([roll.value, roll.source, roll.directionStatusId, roll.path], [6, 'roll-six', 'reverse-step', route.path]);
  assert.deepEqual(active(state), [persistentDie, guard]);
  assert.equal(movementRollRule(state, 'player').status, persistentDie);
  assert.equal(player.direction, 'clockwise');
  assert.equal(state.log.filter(event => event.kind === 'status-consumed').length, 4);
});

test('A later direction-choice status supersedes Reverse Step and leaves a single committed die', () => {
  const state = fixture();
  status(state, 'reverse-step', 'card_332');
  status(state, 'direction-choice', 'card_10');
  status(state, 'roll-two', 'card_390');
  assert(passSpell(state, 'player').ok);
  const roll = commitRoll(state, 'player', noRandom);
  assert(roll.ok && roll.directionChoice);
  assert.deepEqual(roll.directions, ['clockwise', 'counterclockwise']);
  assert.deepEqual(active(state), []);
  assert(!commitRoll(state, 'player', noRandom).ok);
  const route = chooseMovementDirection(state, 'player', 'counterclockwise');
  assert.deepEqual([route.value, route.source, route.path], [2, 'roll-two', [23, 22]]);
});

test('Free Casting waives the doubled price without overriding Summon Ban', () => {
  const state = fixture();
  moveOntoVacantLand(state);
  const creature = give(state, 'card_16');
  const old = status(state, 'double-cost', 'card_476', 'player', 'rival');
  const current = status(state, 'double-cost', 'card_476', 'player', 'rival');
  assert.notEqual(old, current);
  const casting = status(state, 'free-casting', 'card_482');
  const ban = status(state, 'summon-ban', 'card_449', 'player', 'rival');
  const quote = quoteCardCost(state, 'player', cards[creature.cardId], cards, CARD_USE.DEPLOYMENT);
  assert.deepEqual(quote.multipliers.map(item => [item.label, item.factor]), [['Double Cost', 2]]);
  assert.equal(quote.cost, 0);
  assert.equal(quote.freeCasting, casting);
  assert.match(checkSummon(state, 'player', creature.instanceId, cards).reason, /Summon Ban/);
  assert.deepEqual(active(state), [current, casting, ban]);
});

test('Open Roads, Truce and Remote command keep their distinct gates', () => {
  const state = fixture();
  moveOntoVacantLand(state);
  place(state, 3, 'player');
  place(state, 4, 'rival');
  const truce = status(state, 'truce', 'card_400');
  const open = status(state, 'open-roads', 'card_482');
  const remote = status(state, 'far-command', 'card_439');
  assert.equal(landingToll(state, 'player', 4), 0);
  assert.match(invasionBlockReason(state, 'player', 4), /Truce/);
  assert(commandSpacesFor(state, 'player').includes(3));
  assert.equal(previewTerritoryCommand(state, 'player', { kind: 'improve', spaceId: 3, target: 2 }, cards).ok, true);
  assert.equal(removeParticipantStatus(state, 'player', 'truce', truce), truce);
  assert.equal(landingToll(state, 'player', 4), 0);
  assert.equal(invasionBlockReason(state, 'player', 4), null);
  assert.deepEqual(active(state), [open, remote]);
});

test('Concurrent chants apply once to separate combat stats and Bounty rewards a confirmed death', () => {
  const state = fixture();
  const landing = { id: 1, visitor: 'player', spaceId: 2 };
  place(state, 2, 'rival', 'card_16', { attack: 0, health: 35 });
  const invader = give(state, 'card_16');
  const battle = setup => describeLandingCombat(setup, landing, invader, cards.card_16, cards);
  const base = prepareCombat(battle(state));
  const old = status(state, 'war-chant', 'card_336');
  const guard = status(state, 'guard-chant', 'card_469');
  const bounty = status(state, 'bounty', 'card_394');
  const free = status(state, 'free-casting', 'card_482');
  const war = status(state, 'war-chant', 'card_336');
  assert.notEqual(war, old);
  assert.deepEqual(active(state), [guard, bounty, free, war]);

  const prepared = prepareCombat(battle(state));
  assert.equal(prepared.invader.combatAttack, base.invader.combatAttack + 20);
  assert.equal(prepared.invader.temporaryBonusHealth, base.invader.temporaryBonusHealth + 20);
  const fight = resolveCombat(prepared);
  assert.deepEqual(fight.cashGains.map(({ controller, amount }) => [controller, amount]), [['player', 200]]);

  const forecast = forkPublic(rivalPublicState(state));
  assert.deepEqual(prepareCombat(battle(forecast)).invader, prepared.invader);
  removeParticipantStatus(forecast, 'player', 'war-chant');
  assert.deepEqual(active(state), [guard, bounty, free, war]);
});

test('Casting cleansing first restores Summon, and summoning first creates a territory cleansing target', () => {
  for (const actor of ['player', 'rival']) {
    const spellFirst = fixture(actor);
    status(spellFirst, 'summon-ban', 'card_449');
    moveOntoVacantLand(spellFirst);
    const summon = give(spellFirst, 'card_16');
    const cleanse = give(spellFirst, 'card_355');
    assert.match(checkSummon(spellFirst, actor, summon.instanceId, cards).reason, /Summon Ban/);
    cast(spellFirst, cleanse, actor, { rng: () => 0 });
    assert.equal(checkSummon(spellFirst, actor, summon.instanceId, cards).ok, true);
    assert.equal(summonCreature(spellFirst, actor, summon.instanceId, cards).ok, true);

    const summonFirst = fixture(actor);
    moveOntoVacantLand(summonFirst);
    const creature = give(summonFirst, 'card_127');
    const purge = give(summonFirst, 'card_342');
    const curseWard = status(summonFirst, 'curse-ward', 'card_385');
    const chant = status(summonFirst, 'guard-chant', 'card_469');
    assert.equal(checkSpell(summonFirst, actor, purge.instanceId, cards).ok, false);
    assert.equal(summonCreature(summonFirst, actor, creature.instanceId, cards).ok, true);
    assert.equal(summonFirst.territories[1].status.id, 'long-march');
    assert.equal(checkSpell(summonFirst, actor, purge.instanceId, cards).ok, true);
    cast(summonFirst, purge, 1);
    assert.equal(summonFirst.territories[1].status, undefined);
    assert.deepEqual(active(summonFirst), [curseWard, chant]);
    assert.equal(summonFirst.boardActionUsed, true);
    assert.equal(summonFirst.postMovementSpellUsed, true);
  }
});

test('Rival cleansing forecasts retain every public status and leave live state untouched', () => {
  const state = fixture('rival');
  const ban = status(state, 'summon-ban', 'card_449');
  const cost = status(state, 'double-cost', 'card_476');
  moveOntoVacantLand(state);
  const statusBefore = active(state).slice();
  const cleanse = give(state, 'card_355');
  give(state, 'card_16');
  give(state, 'card_18');
  const snapshot = structuredClone(state);
  const publicState = rivalPublicState(state);
  const { rival } = publicState.participants;
  assert.deepEqual(rival.statuses, statusBefore);
  assert.notEqual(rival.statuses, active(state));
  assert.notEqual(rival.statuses[0], ban);
  assert.notEqual(rival.statuses[1].expiry, cost.expiry);
  const fork = forkPublic(publicState);
  assert.notEqual(fork.participants.rival.statuses, rival.statuses);
  const selected = pickRival(publicState, 'spell', cards);
  assert.equal(selected?.instanceId, cleanse.instanceId);
  assert.equal(selected?.targetId, 'rival');
  assert.deepEqual(state, snapshot);
});

test('Rival values a vacant destination when Summon Ban expires at the projected post-movement boundary', () => {
  const actor = 'rival';
  function evaluateLanding(applicationRound) {
    const state = fixture(actor);
    Object.assign(state, { round: applicationRound, phase: PHASES.SECOND_SPELL });
    const ban = status(state, 'summon-ban', 'card_449', actor);
    Object.assign(state, { round: 3, phase: PHASES.SPELL });
    state.participants.rival.position = 1;
    for (const id of [2, 3, 4, 5, 7]) place(state, id, 'player');
    const summon = give(state, 'card_16');
    const fixedRoll = give(state, 'card_388');
    const before = structuredClone(state);

    const choice = pickRival(rivalPublicState(state), 'spell', cards,
      action => action.instanceId === fixedRoll.instanceId && action.targetId === actor);
    assert.equal(choice.type, 'spell');
    assert.deepEqual(state, before);
    assert.equal(getParticipantStatus(state.participants.rival, 'summon-ban'), ban);

    cast(state, fixedRoll, actor);
    assert.equal(commitRoll(state, actor, noRandom).value, 0);
    assert.equal(stepMovement(state).ok, true);
    assert.equal(state.phase, PHASES.POST_MOVE);
    return { score: choice.score, summonAllowed: checkSummon(state, actor, summon.instanceId, cards).ok };
  }

  const due = evaluateLanding(1);
  const later = evaluateLanding(2);
  assert.deepEqual([due.summonAllowed, later.summonAllowed], [true, false]);
  assert(Math.abs(due.score - later.score - RIVAL_WEIGHTS.vacancy) < 1e-8);
});
