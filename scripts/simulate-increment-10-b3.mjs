import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runExpansionSimulations } from './simulate-expansion.mjs';

const { cards } = JSON.parse(readFileSync(new URL('../assets/power-crystals-expansion-j.json', import.meta.url), 'utf8'));
const effects = new Map(cards.map(({ id }) => [id, { player: {}, rival: {} }]));
const consequences = { player: {}, rival: {} };
const suppressedCombatEvents = new Set([
  'hit_effect', 'defeat_effect', 'victory_effect', 'after_combat', 'regeneration',
  'poison', 'hunger_curse', 'death_sentence', 'equipment_self_destruction', 'timed_bounty',
]);

function increment(counts, label, amount) {
  counts[label] = (counts[label] ?? 0) + amount;
}

function recordEffect(cardId, side, effect, amount = 1) {
  const counts = effects.get(cardId)?.[side];
  if (counts) increment(counts, effect, amount);
}

function observeEntryEffects(record) {
  const observed = new WeakSet();
  return state => {
    for (const { owner, creature, status } of Object.values(state.territories)) {
      if (!status || observed.has(status)) continue;
      observed.add(status);
      const { sourceCardId, id, appliedBy } = status;
      if (sourceCardId === 'card_54' && id === 'terrain-bond' && creature?.instance.cardId === sourceCardId) {
        record(sourceCardId, 'entryStatus', owner);
        recordEffect(sourceCardId, appliedBy, 'Terrain Bond entry');
      } else if (sourceCardId === 'card_124' || sourceCardId === 'card_418' || sourceCardId === 'card_371') {
        const expected = sourceCardId === 'card_371' ? 'bare-knuckles' : 'paralysis';
        assert.equal(id, expected, `${sourceCardId} must commit its printed status.`);
        assert.equal(status.expiry.kind, 'persistent');
        recordEffect(sourceCardId, appliedBy, 'committed ' + id);
      }
    }
  };
}

function observeBattle({ events, fighters, attackTotals }) {
  const strikes = new Map();
  const omitted = new Set();
  const deaths = new Set();
  const damage = { invader: 0, defender: 0 };
  const paidResponses = [];
  const paidObligations = [];
  const statuses = Object.fromEntries(Object.entries(fighters).map(([role, fighter]) => [role, fighter.combatStatus]));
  let effectFree = false;

  for (const [index, event] of events.entries()) {
    const { type, role, target, attempt, damageType, recoil } = event;
    const actor = fighters[role]?.controller;
    const strikeKey = `${role}/${attempt}`;
    if (effectFree) assert(!suppressedCombatEvents.has(type), `${type} appeared after effect-free combat began.`);
    if (type === 'combat_suppression') {
      assert(!effectFree, 'Each battle may enter effect-free combat only once.');
      effectFree = true;
      const source = event.kind === 'status' ? event.appliedBy : actor;
      assert.equal(event.cardId, event.kind === 'status' ? 'card_371' : 'card_139');
      assert(source === 'player' || source === 'rival');
      recordEffect(event.cardId, source, 'effect-free combat as ' + role);
      if (!strikes.size) {
        for (const fighter of Object.values(fighters)) {
          assert.equal(fighter.combatAttack, fighter.permanentAttack + fighter.adjacencyAttack);
          assert.equal(fighter.exposedBaseHealth, fighter.permanentCurrentHealth);
          assert.equal(fighter.temporaryBonusHealth, 0);
        }
      }
    } else if (type === 'prepare') {
      for (const fighter of Object.values(fighters)) {
        for (const contribution of fighter.healthContributions ?? []) {
          if (contribution.source !== 'Riddle Sphinx') continue;
          assert.equal(contribution.value, -10);
          increment(consequences[fighter.controller], 'Earth Health reductions received', 1);
        }
      }
    } else if (type === 'strike') {
      assert(!omitted.has(role), 'A paralyzed fighter attacked after losing its remaining strikes.');
      strikes.set(strikeKey, event);
      const confusion = statuses[role]?.id === 'confusion' ? statuses[role] : null;
      const expectedRecoil = !effectFree && confusion ? Math.floor(event.dealt * 3 / 10) : 0;
      assert.equal(recoil?.amount ?? 0, expectedRecoil, 'Confusion must use only this strike’s actual damage.');
      if (effectFree) {
        assert(damageType === 'physical' && !event.criticalHit && !event.terrainBypass && !event.response &&
          !event.gentleChant && !recoil, 'Effect-free strike admitted a suppressed combat effect.');
      }
      if (event.paidImmunity) paidResponses.push([role, attempt, event.paidImmunity.amount, fighters[target].controller]);
      if (recoil) {
        assert(event.dealt > 0 && !event.scrollPayload && recoil.role === role && recoil.target === role);
        assert.equal(recoil.source.actor, actor);
        assert.equal(recoil.source.kind, 'combat-recoil');
        assert.equal(recoil.source.appliedBy, confusion.appliedBy);
        assert.equal(recoil.damage.terrainBonusHealth, 0);
        assert.equal(recoil.dealt, recoil.damage.temporaryBonusHealth + recoil.damage.exposedBaseHealth);
        damage[role] += recoil.dealt;
        increment(consequences[actor], damageType + ' recoil packets', 1);
        if (attempt > 1) increment(consequences[actor], 'recoil on consecutive strikes', 1);
        if (recoil.damage.temporaryBonusHealth > 0) increment(consequences[actor], 'recoil consuming temporary Health', 1);
      }
      if (event.scrollPayload?.applied) statuses[event.scrollPayload.target] = { id: event.scrollPayload.status };
    } else if (type === 'hit_effect' && event.effect === 'status') {
      const { statusId, sourceCardId } = event;
      statuses[target] = { id: statusId, sourceCardId, appliedBy: actor };
      if (statusId !== 'paralysis' && statusId !== 'confusion') continue;
      const strike = strikes.get(strikeKey);
      assert(strike?.dealt > 0 && strike.damageType === 'physical' && strike.target === target,
        'A combat status requires physical damage from its reserved strike.');
      const equipped = fighters[role].equipment?.cardId === sourceCardId;
      const fielded = fighters[role].cardId === sourceCardId;
      assert(equipped || fielded, 'Hit status must identify the fielded creature or Equipment creature that supplied it.');
      recordEffect(sourceCardId, actor, equipped && !fielded ? 'Paralysis Hit as equipment' : `${statusId} Hit as fighter`);
      if (['half-reflection', 'reduction'].includes(strike.response?.kind)) {
        increment(consequences[actor], 'Hit status after partial prevention', 1);
      }
    } else if (type === 'attack_suppressed' && event.reason === 'paralysis') {
      omitted.add(role);
      const count = event.attackCount - attempt + 1;
      assert(count > 0 && !strikes.has(strikeKey));
      const status = statuses[role];
      if (status?.id === 'paralysis') recordEffect(status.sourceCardId, status.appliedBy, 'strikes skipped', count);
      increment(consequences[actor], 'strikes lost to Paralysis', count);
      if (event.attackCount > 1) increment(consequences[actor], 'multi-strike opportunities affected', 1);
    } else if (type === 'death_checkpoint') {
      assert(!deaths.has(fighters[role].instanceId), 'A permanent creature copy was confirmed dead twice in combat.');
      deaths.add(fighters[role].instanceId);
      if (event.source.kind === 'combat-recoil') {
        assert.equal(event.source.actor, actor);
        assert(!events.slice(index + 1).some(next => next.type === 'strike' && next.role === role));
        increment(consequences[actor], 'confirmed recoil deaths', 1);
      }
      if (event.source.cardId === 'card_226' && event.source.kind === 'combat-preparation') {
        assert(event.source.actor === 'player' || event.source.actor === 'rival');
        recordEffect('card_226', event.source.actor, 'lethal Earth Health modifier');
      }
    } else if (type === 'timed_bounty') {
      const death = events[index - 1];
      assert(death?.type === 'death_checkpoint' && death.source.actor === actor && death.role === target &&
        death.source.kind !== 'combat-recoil' && role !== target && event.amount === 200 &&
        event.instanceId === fighters[target].instanceId, 'Bounty must pay once for a qualifying opposing death.');
      increment(consequences[actor], 'qualifying Bounty payouts', 1);
    } else if (type === 'combat_obligation' && event.obligation.kind === 'combat-immunity') {
      const { trigger, amount, debtor } = event.obligation;
      paidObligations.push([trigger.role, trigger.attempt, amount, debtor]);
    } else if (type === 'settlement' && effectFree) {
      assert(!event.equipmentReturns?.length, 'Effect-free combat returned equipment via a suppressed ability.');
      for (const fighter of Object.values(fighters)) {
        if (fighter.equipment?.cost > 0) increment(consequences[fighter.controller], 'paid equipment in effect-free combat', 1);
      }
    }
  }
  assert.deepEqual(paidObligations, paidResponses, 'Every paid immunity must enqueue exactly one frozen obligation.');
  for (const [role, total] of Object.entries(attackTotals)) {
    assert.equal(total.received.recoil, damage[role], 'Locked damage totals must record each recoil packet once.');
  }
}

runExpansionSimulations({
  wave: 'j',
  earlierWaves: [...'abcdefghi'],
  recipeCount: 3,
  copiesByKind: { creature: 24, item: 8, spell: 18 },
  additionCopies: 4,
  defaultCount: 240,
  showCombatUsage: true,
  showCardUsage: true,
  showCommandUsage: true,
  preferredFillerIds: [
    // Water, Air and Earth bodies feed deployment prerequisites and the Sphinx modifier.
    'card_112', 'card_238', 'card_154', 'card_232', 'card_108', 'card_206', 'card_166', 'card_187',
    'card_125', 'card_115', 'card_213', 'card_242', 'card_97', 'card_100', 'card_184', 'card_47',
    'card_239', 'card_119', 'card_19', 'card_137',
    // Exercise physical Hits, double attacks, scroll recoil and defenses against the same test recipes.
    'card_274', 'card_277', 'card_307', 'card_265', 'card_312', 'card_320', 'card_271', 'card_288',
    'card_394', 'card_450', 'card_432', 'card_447', 'card_329',
  ],
  observeEntryEffects,
  observeBattle,
});

function describe(counts) {
  return ['player', 'rival'].map(side => {
    const fields = Object.entries(counts[side]).map(([label, count]) => `${label} ${count}`);
    return `${side}: ${fields.join(', ') || 'none'}`;
  }).join(' · ');
}

for (const { id, name } of cards) console.log(`${name} (${id}) effects · ${describe(effects.get(id))}`);
console.log(`Combat consequences · ${describe(consequences)}`);
