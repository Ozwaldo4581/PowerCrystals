import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CARD_USE, quoteCardCost } from '../card-costs.js';
import { cardPriceExplanation, cardPriceLabel } from '../card-price-view.js';
import { checkEquipment } from '../equipment.js';
import { expandRecipe } from '../opening-deal.js';
import { forkPublic, rivalPublicState } from '../rival-public.js';
import { checkActivatedAbility, checkSummon, commitSpell, executeTerritoryCommand, PHASES, previewSpell,
  previewTerritoryCommand, summonCreature } from '../rules.js';
import { applyStatus, expirePhaseStatuses, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const expansions = readdirSync(new URL('../assets/', import.meta.url)).filter(name => /^power-crystals-expansion-[a-z]+\.json$/.test(name));
const cards = Object.fromEntries([read('../Power_Crystals_Fixed_Decks.json'), ...expansions.map(name => read(`../assets/${name}`))]
  .flatMap(source => source.cards.map(card => [card.id, card])));
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];

function fixture(actor) {
  const enemy = actor === 'player' ? 'rival' : 'player';
  const state = createInitialState();
  Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.SPELL, round: 5 });
  const caster = state.participants[actor];
  const other = state.participants[enemy];
  caster.crystals = other.crystals = 1000;
  return { state, enemy, caster, other };
}

function deploy(state, owner, spaceId, cardId, health = cards[cardId].health) {
  const { attack, maxHealth } = cards[cardId];
  const creature = { instance: copy(cardId), attack, maxHealth, health };
  Object.assign(state.territories[spaceId], { owner, creature });
}

function status(state, id, cardId, target, actor = target) {
  const record = makeStatus(id, cardId, target, actor, state);
  assert.equal(applyStatus(state, record), true);
  return record;
}

for (const actor of ['player', 'rival']) {
  test(`${actor}: Free Casting makes spells, summons, items and Creature assists free for three rounds`, () => {
    const { state, enemy, caster, other } = fixture(actor);
    deploy(state, enemy, 3, 'card_26');
    deploy(state, enemy, 5, 'card_26');
    const casting = status(state, 'free-casting', 'card_482', actor);
    assert.deepEqual(casting.expiry, { kind: 'phase', round: 8, phase: PHASES.SPELL, participant: actor });
    const price = quoteCardCost(state, actor, cards.card_476, cards, CARD_USE.SPELL, 30);
    assert.equal(price.printedCost, 70);
    assert.equal(price.cost, 0);
    assert.deepEqual(price.multipliers, [{ label: 'Tithe Stone', factor: 1.5, sourceSpaceIds: [3, 5] }]);
    assert.match(cardPriceExplanation(price), /Tithe Stone .*Free Casting waives/);
    assert.equal(cardPriceLabel(price, 70), '0 C · printed 70 C');

    const curse = copy('card_417');
    caster.hand = [curse];
    caster.crystals = 0;
    status(state, 'spell-guard', 'card_329', enemy);
    const cast = commitSpell(state, actor, curse.instanceId, enemy, cards);
    assert.equal(cast.cost, 0);
    assert.equal(cast.effectResult.negated, true);
    assert.equal(other.crystals, 1000);
    assert.deepEqual(other.statuses, []);

    const creature = copy('card_194');
    const item = copy('card_250');
    caster.hand = [creature, item];
    caster.crystals = 0;
    assert.equal(checkEquipment(caster, 'card_16', item.instanceId, cards, state).equipment.cost, 0);
    assert.equal(checkEquipment(caster, 'card_98', creature.instanceId, cards, state).equipment.cost, 0);
    caster.position = 1;
    state.phase = PHASES.LANDING;
    assert.match(checkSummon(state, actor, creature.instanceId, cards).reason, /owned terrain/);
    deploy(state, actor, 4, 'card_16');
    assert.equal(checkSummon(state, actor, creature.instanceId, cards).awaitingDiscards, true);
    const ids = [item.instanceId];
    const quote = checkSummon(state, actor, creature.instanceId, cards, ids);
    assert.equal(summonCreature(state, actor, creature.instanceId, cards, ids, quote).ok, true);
    assert.deepEqual(caster.spent, [curse, item]);
    assert.equal(caster.crystals, 0);

    state.round = 8;
    state.activeParticipant = enemy;
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.equal((caster.statuses[0] ?? null), casting);
    state.activeParticipant = actor;
    expirePhaseStatuses(state, PHASES.DRAW);
    assert.equal((caster.statuses[0] ?? null), casting);
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.deepEqual(caster.statuses, []);
    assert.equal(quoteCardCost(state, actor, cards.card_476, cards, CARD_USE.SPELL, 30).cost, 135);
  });

  test(`${actor}: a stale waiver is re-quoted and a paid spell retains its cost after destroying Tithe Stone`, () => {
    const { state, enemy, caster } = fixture(actor);
    deploy(state, enemy, 1, 'card_26', 10);
    status(state, 'free-casting', 'card_482', actor);
    const storm = copy('card_465');
    const discard = copy('card_250');
    const ids = [discard.instanceId];
    caster.hand = [storm, discard];
    const stale = previewSpell(state, actor, storm.instanceId, 'area', cards, ids);
    assert.equal(stale.cost, 0);
    state.round += 3;
    expirePhaseStatuses(state, PHASES.SPELL);
    assert.match(commitSpell(state, actor, storm.instanceId, 'area', cards, stale).reason, /changed/);
    assert.deepEqual(caster.hand, [storm, discard]);
    assert.equal(caster.crystals, 1000);
    const approved = previewSpell(state, actor, storm.instanceId, 'area', cards, ids);
    assert.equal(approved.cost, 400);
    const result = commitSpell(state, actor, storm.instanceId, 'area', cards, approved);
    assert.equal(result.ok, true);
    assert.equal(result.price.cost, 400);
    assert.equal(state.territories[1].creature, null);
    assert.equal(caster.crystals, 600);
    assert.deepEqual(caster.spent, [storm, discard]);
    assert.equal(quoteCardCost(state, actor, cards.card_465, cards, CARD_USE.SPELL).cost, 200);
  });

  test(`${actor}: projected cancellation leaves live protection available and committed Guard waits for payment and discards`, () => {
    const { state, enemy, caster, other } = fixture(actor);
    const spell = copy('card_376');
    const discard = copy('card_250');
    const definitions = { ...cards, card_376: { ...cards.card_376, spellRequirements: { discardCount: 1 } } };
    const ids = [discard.instanceId];
    const target = `${enemy}/Fire`;
    caster.hand = [spell, discard];
    other.shares.Fire = 2;
    status(state, 'spell-guard', 'card_329', enemy);
    const stale = previewSpell(state, actor, spell.instanceId, target, definitions, ids);
    const guard = status(state, 'spell-guard', 'card_248', enemy, actor);
    const snapshot = structuredClone(state);
    assert.match(commitSpell(state, actor, spell.instanceId, target, definitions, stale).reason, /changed/);
    const projected = forkPublic(rivalPublicState(state));
    const projection = commitSpell(projected, actor, spell.instanceId, target, definitions, undefined, { project: true, discardInstanceIds: ids });
    assert.equal(projection.effectResult.negated, true);
    assert.deepEqual(projected.participants[enemy].statuses, []);
    assert.deepEqual(state, snapshot);

    const quote = previewSpell(state, actor, spell.instanceId, target, definitions, ids);
    assert.equal((other.statuses[0] ?? null), guard);
    const consumed = [];
    const log = state.log;
    log.push = function (...events) {
      if (events.some(event => event.kind === 'status-consumed')) consumed.push([caster.crystals, ...caster.spent]);
      return Array.prototype.push.apply(this, events);
    };
    const result = commitSpell(state, actor, spell.instanceId, target, definitions, quote);
    const protection = result.effectResult.automaticProtection;
    assert.equal(protection.timing, 'after-payment');
    assert.deepEqual(protection.source, { actor, cardId: 'card_248' });
    assert.deepEqual(protection.action, { channel: 'spell', actor, cardId: 'card_376', instanceId: spell.instanceId });
    assert.deepEqual(protection.target, { scope: 'player', id: enemy });
    assert.equal(other.shares.Fire, 2);
    assert.deepEqual(other.statuses, []);
    assert.equal(commitSpell(state, actor, spell.instanceId, target, definitions, quote).ok, false);
    assert.deepEqual(consumed, [[1000 - quote.cost, spell, discard]]);
  });

  test(`${actor}: Free Casting leaves activated costs intact and Guard cancels after payment`, () => {
    const { state, enemy, caster, other } = fixture(actor);
    deploy(state, actor, 1, 'card_143');
    const casting = status(state, 'free-casting', 'card_482', actor);
    state.phase = PHASES.LANDING;
    caster.position = 1;
    state.commandSpaces = [1];
    const guard = status(state, 'spell-guard', 'card_329', enemy);
    const command = { kind: 'activate', spaceId: 1, target: enemy };
    caster.crystals = 0;
    assert.match(checkActivatedAbility(state, actor, 1, cards).reason, /Requires 50 crystals/);
    caster.crystals = 50;
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert.equal(quote.cost, 50);
    assert.equal(quote.negated, true);
    assert.equal((other.statuses[0] ?? null), guard);
    const result = executeTerritoryCommand(state, actor, command, cards, { expected: quote });
    assert.equal(result.effectResult.negated, true);
    assert.equal(result.effectResult.automaticProtection.action.channel, 'activated');
    assert.equal(result.effectResult.automaticProtection.action.spaceId, 1);
    assert.equal(caster.crystals, 0);
    assert.equal((caster.statuses[0] ?? null), casting);
    assert.deepEqual(other.statuses, []);
  });

  test(`${actor}: own-target spells can trigger Guard, but cleansing and area effects bypass it`, () => {
    const { state, enemy, caster, other } = fixture(actor);
    const ownGuard = status(state, 'spell-guard', 'card_329', actor);
    const otherGuard = status(state, 'spell-guard', 'card_329', enemy);
    const area = copy('card_369');
    const cleanse = copy('card_355');
    const windfall = copy('card_379');
    caster.hand = [area, cleanse, windfall];
    assert.equal(commitSpell(state, actor, area.instanceId, 'area', cards).ok, true);
    assert.equal((caster.statuses[0] ?? null), ownGuard);
    assert.equal((other.statuses[0] ?? null), otherGuard);
    state.phase = PHASES.SPELL;
    const result = commitSpell(state, actor, cleanse.instanceId, enemy, cards, undefined, { rng: () => 0 });
    assert.equal(result.ok, true);
    assert.equal(result.effectResult.automaticProtection, undefined);
    assert.deepEqual(other.statuses, []);
    assert.equal((caster.statuses[0] ?? null), ownGuard);
    state.phase = PHASES.SPELL;
    const cast = commitSpell(state, actor, windfall.instanceId, actor, cards);
    assert.equal(cast.effectResult.negated, true);
    assert.deepEqual(caster.statuses, []);
    assert.equal(state.log.filter(({ kind }) => kind === 'status-consumed').length, 1);
  });
}
