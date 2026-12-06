import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeLandingCombat, prepareCombat, resolveCombat } from '../combat.js';
import { equipmentBonuses } from '../equipment.js';
import { validateFixedDecks } from '../fixed-decks.js';
import { expandRecipe } from '../opening-deal.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards } from '../playable-catalog.js';
import { checkSpell, commitEquipment, commitInvasion, commitSpell, completeInvasion, PHASES, previewSpell } from '../rules.js';
import { applyStatus, expirePhaseStatuses, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(read('Power_Crystals_Fixed_Decks.json'));
const ordinary = [...'abcdefghijklm'].flatMap(wave => validateExpansionCards(read(`assets/power-crystals-expansion-${wave}.json`)));
const generated = validateGeneratedCards(read('assets/power-crystals-generated.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary, generated });
const fresh = id => expandRecipe({ [id]: 1 })[0];
const spaceId = 2;

function occupy(state, owner, cardId, stats = {}) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: fresh(cardId), attack, health, maxHealth, ...stats };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

for (const actor of ['player', 'rival']) {
  const enemy = actor === 'player' ? 'rival' : 'player';

  for (const target of [actor, enemy]) {
    test(`${actor} can give ${target} Beast Form for three rounds through a normal spell cast`, () => {
      const state = createInitialState();
      Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.SPELL, round: 7 });
      const caster = state.participants[actor];
      const recipient = state.participants[target];
      const creature = occupy(state, target, 'card_19', { health: 15, maxHealth: 45 });
      const previous = makeStatus('war-chant', 'card_336', target, actor, state);
      assert(applyStatus(state, previous));
      const spell = fresh('card_413');
      caster.hand = [spell];
      caster.crystals = 49;
      assert.match(checkSpell(state, actor, spell.instanceId, cardsById).reason, /50 C/);
      assert.deepEqual(recipient.statuses, [previous]);

      caster.crystals = 50;
      const before = JSON.stringify(state);
      assert.deepEqual(checkSpell(state, actor, spell.instanceId, cardsById).targets.map(option => option.id), ['player', 'rival']);
      const quote = previewSpell(state, actor, spell.instanceId, target, cardsById);
      assert.equal(quote.ok, true, quote.reason);
      assert.match(quote.summary, /Thunder Lizard/);
      assert.doesNotMatch(quote.summary, /Replaces/);
      assert.equal(JSON.stringify(state), before);
      const result = commitSpell(state, actor, spell.instanceId, target, cardsById, quote);
      assert.equal(result.ok, true, result.reason);
      const [chant, beast] = recipient.statuses;
      assert.equal(chant, previous);
      assert.deepEqual(beast, { id: 'beast-form', identity: 'beast-form', sourceCardId: 'card_413', target, appliedBy: actor,
        round: 7, phase: PHASES.SPELL, expiry: { kind: 'phase', round: 10, phase: PHASES.SPELL, participant: actor } });
      assert.equal(caster.crystals, 0);
      assert.deepEqual(caster.spent, [spell]);
      assert.equal(state.territories[spaceId].creature, creature);
      assert.deepEqual([creature.instance.cardId, creature.health, creature.maxHealth], ['card_19', 15, 45]);
      assert.equal(commitSpell(state, actor, spell.instanceId, target, cardsById, quote).ok, false);

      state.round = 9;
      expirePhaseStatuses(state, PHASES.SPELL);
      assert.deepEqual(recipient.statuses, [previous, beast]);
      state.round = 10;
      state.activeParticipant = enemy;
      expirePhaseStatuses(state, PHASES.SPELL);
      assert.deepEqual(recipient.statuses, [previous, beast]);
      state.activeParticipant = actor;
      expirePhaseStatuses(state, PHASES.DRAW);
      assert.deepEqual(recipient.statuses, [previous, beast]);
      expirePhaseStatuses(state, PHASES.SPELL);
      assert.deepEqual(recipient.statuses, [previous]);
    });
  }

  test(`${actor} Ghoul reserves Paralysis only for an eligible physical hit in Ghoul form`, () => {
    const state = createInitialState();
    Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.LANDING_DECISION });
    const landing = { id: 1, visitor: actor, spaceId };
    const ghoul = fresh('card_176');
    occupy(state, enemy, 'card_16', { health: 70, maxHealth: 70 });
    const battle = () => describeLandingCombat(state, landing, ghoul, cardsById.card_176, cardsById);
    const fight = loadout => resolveCombat(prepareCombat(battle(), loadout));
    const paralysis = result => result.events.filter(event => event.type === 'hit_effect' && event.statusId === 'paralysis');
    const natural = fight();
    assert.equal(natural.strikes[0].dealt, 20);
    assert.deepEqual(paralysis(natural).map(event => [event.role, event.target, event.sourceCardId]),
      [['invader', 'defender', 'card_176']]);
    assert(natural.events.some(event => event.type === 'attack_suppressed' && event.role === 'defender'));

    const scroll = fight({ invader: { instance: fresh('card_297'), ...equipmentBonuses('card_297') } });
    assert.equal(scroll.strikes[0].dealt, 50);
    assert.deepEqual(paralysis(scroll), []);

    const blocked = fight({ defender: { instance: fresh('card_272'), ...equipmentBonuses('card_272') } });
    assert.equal(blocked.strikes[0].immunity, true);
    assert.equal(blocked.strikes[0].dealt, 0);
    assert.deepEqual(paralysis(blocked), []);

    occupy(state, enemy, 'card_139');
    const suppressed = fight();
    assert(suppressed.events.some(event => event.type === 'combat_suppression' && event.cardId === 'card_139'));
    assert.deepEqual(paralysis(suppressed), []);
  });

  test(`${actor} Shape Belt creates Reed Stalker through a revealed equipment commitment`, () => {
    const state = createInitialState();
    Object.assign(state, { activeParticipant: actor, turnOrder: [actor, enemy], phase: PHASES.LANDING_DECISION, hasRolled: true });
    const landing = state.lastLanding = { id: 1, visitor: actor, spaceId };
    const invader = fresh('card_19');
    const belt = fresh('card_293');
    const armor = fresh('card_286');
    const participant = state.participants[actor];
    participant.position = spaceId;
    participant.hand = [invader, belt];
    state.participants[enemy].hand = [armor, fresh('card_17'), fresh('card_18')];
    occupy(state, enemy, 'card_16');

    assert.equal(commitInvasion(state, actor, landing, invader.instanceId, cardsById).ok, true);
    const sealed = commitEquipment(state, actor, state.equipmentDecision, belt.instanceId, cardsById);
    assert.equal(sealed.ok, true, sealed.reason);
    assert.deepEqual(participant.hand, [belt]);
    const reveal = commitEquipment(state, enemy, state.equipmentDecision, armor.instanceId, cardsById,
      () => assert.fail('Shape Belt must not sample RNG'));
    assert.equal(reveal.ok, true, reveal.reason);
    const { encounter } = reveal;
    assert.deepEqual(participant.hand, []);
    assert.equal(participant.crystals, 200 - cardsById.card_19.costCrystals - 70);
    assert.deepEqual([encounter.invader.cardId, encounter.invader.combatAttack, encounter.invader.initiativeSource],
      ['card_293_1', 60, 'intrinsic']);

    assert.equal(completeInvasion(state, encounter, { cardsById }).ok, true);
    assert.equal(state.combatResult.outcome, 'captured');
    assert.equal(state.combatResult.fight.strikes[0].role, 'invader');
    assert.equal(state.territories[spaceId].creature.instance, invader);
    assert.equal(state.territories[spaceId].creature.health, cardsById.card_19.health);
    assert.deepEqual(participant.spent, [belt]);
    const transitions = state.combatResult.record.events.filter(event => [
      'temporary_transformation', 'temporary_reversion',
    ].includes(event.type));
    assert.deepEqual(transitions.map(event => [event.from.cardId, event.to.cardId]), [
      ['card_19', 'card_293_1'], ['card_293_1', 'card_19'],
    ]);
  });
}
