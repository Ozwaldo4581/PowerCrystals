import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runExpansionSimulations } from './simulate-expansion.mjs';

const roles = ['invader', 'defender'];
const sides = ['player', 'rival'];
const creatureProtection = ['card_1', 'card_178'];
const itemProtection = ['card_285', 'card_317', 'card_323'];
const categories = {
  card_282: ['Weapon', 'Scroll', 'Tool'],
  card_283: ['Armor', 'Tool', 'Supporting creature'],
};
const operations = { card_53: 'steal', card_204: 'destroy', card_209: 'gift', card_282: 'destroy', card_283: 'destroy', card_318: 'steal' };
const assetDirectory = new URL('../assets/', import.meta.url);
const readJson = url => JSON.parse(readFileSync(url, 'utf8'));
const additions = readJson(new URL('power-crystals-expansion-k.json', assetDirectory)).cards;
const definitions = new Map([
  ...readJson(new URL('../Power_Crystals_Fixed_Decks.json', import.meta.url)).cards,
  ...readdirSync(assetDirectory).filter(name => /^power-crystals-expansion-[a-k]\.json$/.test(name))
    .flatMap(name => readJson(new URL(name, assetDirectory)).cards),
].map(card => [card.id, card]));
const counts = Object.fromEntries(sides.map(side => [side, {}]));
const addCount = (side, name, amount = 1) => { counts[side][name] = (counts[side][name] ?? 0) + amount; };
const cardCategory = cardId => definitions.get(cardId).itemType ?? 'Supporting creature';
const identity = item => item ? { cardId: item.cardId, instanceId: item.instanceId } : null;
const slotIdentity = item => item ? { ...identity(item), category: cardCategory(item.cardId) } : null;
const roleSlots = slots => Object.fromEntries(roles.map(role => [role, slotIdentity(slots[role])]));

function observeReveal() {
  let pending, lastLog = 0;
  const revealed = new WeakSet();
  return state => {
    const { equipmentDecision, combatEncounter, participants, log } = state;
    const snapshot = () => Object.fromEntries(sides.map(side => [side, {
      crystals: participants[side].crystals,
      hand: participants[side].hand.map(copy => copy.instanceId),
    }]));
    if (equipmentDecision) {
      const spent = sides.map(side => participants[side].spent.map(copy => copy.instanceId));
      if (pending?.battle === equipmentDecision.battle) {
        assert.deepEqual(snapshot(), pending.participants, 'A concealed choice changed an observable wallet or hand.');
        assert.deepEqual(spent, pending.spent, 'A concealed choice moved cards into a spent zone.');
        assert.equal(log.length, pending.logLength, 'An event disclosed a concealed choice.');
      } else pending = { battle: equipmentDecision.battle, participants: snapshot(), spent, logLength: log.length };
    }
    if (combatEncounter && !revealed.has(combatEncounter)) {
      assert(pending, 'A reveal occurred without an observed equipment decision.');
      revealed.add(combatEncounter);
      const current = snapshot();
      for (const role of roles) {
        const { controller } = combatEncounter[role];
        const { crystals, hand } = pending.participants[controller];
        const item = combatEncounter.originalEquipment[role];
        const id = item?.instance.instanceId;
        if (item) assert(hand.includes(id), 'An original payment must consume an available hand copy.');
        assert.deepEqual(current[controller], { crystals: crystals - (item?.cost ?? 0), hand: hand.filter(copy => copy !== id) },
          'Joint reveal must pay exactly once per original selection and leave all other cards in hand.');
        if (item) {
          addCount(controller, 'original payments');
          addCount(controller, 'original crystals paid', item.cost);
        }
      }
      pending = null;
    }
    for (; lastLog < log.length; lastLog++) {
      const priest = /^(Player|Rival) activated Priest\b/.exec(log[lastLog].text);
      if (priest) addCount(priest[1].toLowerCase(), 'Priest activations');
    }
  };
}

function observeBattle({ events, fighters }, state) {
  const reveal = events[0];
  assert.equal(reveal.type, 'equipment_reveal');
  const prepareIndex = events.findIndex(event => event.type === 'prepare');
  assert(prepareIndex > 0, 'A battle is missing its preparation frame.');
  const { encounter } = state.combatResult;
  const original = Object.fromEntries(roles.map(role => [role, reveal.fighters[role].equipment]));
  const commitments = reveal.equipmentCommitments ?? [];
  const expected = roles.flatMap(role => original[role] ? [{ role, controller: fighters[role].controller,
    ...identity(original[role]), cost: original[role].cost }] : []);
  assert.deepEqual(commitments, expected);
  const committedIds = new Set(commitments.map(({ instanceId }) => instanceId));
  assert.equal(committedIds.size, commitments.length, 'One copy paid for both original slots.');
  const slots = { ...original };
  const removed = new Map();
  const returned = new Set();
  const transferred = new Set();
  const ready = new Set(roles);
  const sources = new Set();
  let priorStage = -1;

  function remove(role, reason) {
    const item = slots[role];
    if (item && reason) {
      assert(!removed.has(item.instanceId), 'The same equipment was consumed twice.');
      removed.set(item.instanceId, { role, controller: fighters[role].controller, ...identity(item), reason });
    }
    ready.delete(role);
    slots[role] = null;
    return item;
  }

  for (const event of events.slice(1, prepareIndex)) {
    const { type, role, target, sourceCardId, sourceInstanceId, sourceKind, operation, outcome, reason } = event;
    assert(!encounter.effectFree, 'Equipment abilities resolved during effect-free preparation.');
    const stage = roles.indexOf(role) + (sourceKind === 'equipment' ? 2 : 0);
    assert(stage >= priorStage && stage >= 0, 'Before combat sources resolved out of order.');
    priorStage = stage;
    const side = fighters[role].controller;
    assert(!sources.has(sourceInstanceId), 'A source repeated its Before combat effect.');
    sources.add(sourceInstanceId);
    if (type === 'before_combat_growth') {
      const item = slots[role], fighter = fighters[role];
      assert(sourceCardId === 'card_111' && sourceInstanceId === fighter.instanceId && item?.assist);
      assert.deepEqual(event.equipment, slotIdentity(item));
      assert.equal(event.amount, fighter.beforeCombatMaxHealthIncrease);
      assert.equal(event.amount, Math.min(definitions.get(item.cardId).maxHealth, 100 - (fighter.permanentMaxHealth - event.amount)));
      addCount(side, 'Blood Slime growth');
      continue;
    }

    assert.equal(type, 'equipment_conflict');
    assert.equal(operation, operations[sourceCardId]);
    assert.notEqual(role, target);
    const source = sourceKind === 'equipment' ? original[role] : fighters[role];
    assert.deepEqual({ cardId: sourceCardId, instanceId: sourceInstanceId }, identity(source));
    if (sourceKind === 'equipment') assert(ready.has(role) && slots[role]?.instanceId === sourceInstanceId,
      'A displaced or transferred copy was allowed to take a Before combat opportunity.');
    else assert.notEqual(fighters[role].combatStatus?.id, 'paralysis', 'A paralyzed creature supplied an equipment conflict.');

    const item = operation === 'gift' ? slots[role] : slots[target];
    assert.deepEqual(event.equipment ?? null, slotIdentity(item));
    let ineligible;
    if (sourceCardId === 'card_53' && slots[role]) ineligible = 'occupied';
    else if (!item) ineligible = operation === 'gift' ? 'source-empty' : 'target-empty';
    else if (categories[sourceCardId] && !categories[sourceCardId].includes(cardCategory(item.cardId))) ineligible = 'category';
    const foe = fighters[target];
    const wearerProtects = creatureProtection.includes(foe.cardId) && foe.combatStatus?.id !== 'paralysis';
    const protection = slots[target] && (wearerProtects ? { kind: 'creature', ...identity(foe) } :
      itemProtection.includes(slots[target].cardId) ? { kind: 'equipment', ...identity(slots[target]) } : null);
    if (ineligible) assert.deepEqual([outcome, reason], ['ineligible', ineligible]);
    else if (protection) {
      assert.deepEqual([outcome, reason, event.protection], ['blocked', 'protected', protection]);
      addCount(foe.controller, `${protection.cardId} protected slot`);
    } else if (operation === 'destroy') {
      assert.equal(outcome, 'destroyed');
      remove(target, 'destroyed');
    } else {
      assert.equal(outcome, 'transferred');
      const [from, to] = operation === 'gift' ? [role, target] : [target, role];
      assert.deepEqual(event.displaced ?? null, slotIdentity(remove(to, 'displaced')));
      slots[to] = remove(from);
      transferred.add(slots[to].instanceId);
      addCount(fighters[to].controller, 'transferred copies received');
      if (sourceCardId === 'card_318' && item.cardId === 'card_318' && original[target]?.instanceId === item.instanceId) {
        addCount(side, 'original Glove stole opposing original Glove');
      }
      const definition = definitions.get(fighters[to].cardId);
      if (definition.forbiddenEquipment.includes(cardCategory(item.cardId))) addCount(fighters[to].controller, 'forced forbidden category');
    }
    assert.deepEqual(event.equipmentSlots, roleSlots(slots), 'Resolved event slots disagree with the recorded operations.');
    addCount(side, `${sourceCardId} ${outcome}${reason ? ` (${reason})` : ''}`);
  }

  const prepare = events[prepareIndex];
  assert.deepEqual(prepare.fighters, fighters);
  const paid = [];
  const obligations = [];
  for (const role of roles) {
    const fighter = fighters[role];
    assert.deepEqual(identity(fighter.equipment), identity(slots[role]), 'Preparation used an obsolete equipment copy.');
    if (!fighter.equipment) continue;
    const { controller: side, equipmentAttack, equipmentHealth, equipment: item } = fighter;
    if (encounter.effectFree) assert.deepEqual([equipmentAttack, equipmentHealth], [0, 0]);
    if (item.cardId === 'card_285' && !encounter.effectFree) assert.equal(equipmentAttack, 30);
    if (item.cardId === 'card_323' && !encounter.effectFree) assert.equal(equipmentHealth, 30);
    if (fighter.cardId === 'card_178' && item.assist) addCount(side, 'Scholar ordinary assists');
    if (transferred.has(item.instanceId)) {
      if (equipmentAttack || equipmentHealth) addCount(side, 'transferred passive contribution');
      if (fighter.initiativeSource === 'equipment') addCount(side, 'transferred initiative');
      if (item.attacksTwice && fighter.attackCount === 2) addCount(side, 'transferred consecutive attacks');
    }
  }
  const settlement = events.find(event => event.type === 'settlement');
  for (const item of settlement.equipmentReturns ?? []) {
    assert(!returned.has(item.instanceId) && !removed.has(item.instanceId));
    assert.equal(slots[item.role]?.instanceId, item.instanceId);
    returned.add(item.instanceId);
    const zone = { hand: 'hand', deck: 'drawPile', spent: 'spent' }[item.to];
    assert(state.participants[item.controller][zone].some(copy => copy.instanceId === item.instanceId));
    if (transferred.has(item.instanceId)) addCount(item.controller, `transferred return to ${item.to}`);
  }
  for (const role of roles) if (slots[role] && !returned.has(slots[role].instanceId)) remove(role, 'spent');
  const consumptions = settlement.equipmentConsumptions ?? [];
  assert.equal(consumptions.length, removed.size);
  for (const item of consumptions) {
    const { controller, instanceId, reason } = item;
    assert.deepEqual(item, removed.get(instanceId));
    assert(state.participants[controller].spent.some(copy => copy.instanceId === instanceId));
    assert(!state.creatureDeaths.some(death => death.instance.instanceId === instanceId), 'Consuming equipment recorded a creature death.');
    removed.delete(instanceId);
    addCount(controller, `consumption ${reason}`);
  }
  assert.equal(removed.size, 0);
  assert.equal(new Set([...returned, ...consumptions.map(item => item.instanceId)]).size, committedIds.size);
  assert([...returned, ...consumptions.map(item => item.instanceId)].every(id => committedIds.has(id)));

  const bountyAwards = new Set();
  for (let index = prepareIndex + 1; index < events.length; index++) {
    const event = events[index];
    const { type, role, target, attempt } = event;
    if (type === 'strike') {
      const fighter = fighters[role], item = fighter.equipment;
      if (event.paidImmunity) paid.push([role, attempt, event.paidImmunity.amount, fighters[target].controller]);
      if (item?.cardId === 'card_317' && event.scrollSource === 'equipment') {
        const nonNeutral = fighter.affinities.some(affinity => affinity !== 'Neutral');
        assert.equal(event.scrollAttack, 30);
        assert.equal(Boolean(event.scrollCriticalWearerAffinity), nonNeutral);
        if (nonNeutral) assert(event.scrollCriticalHit);
        addCount(fighter.controller, `Halo Scroll ${nonNeutral ? 'elemental' : 'Neutral'} wearer`);
      }
      if (event.response?.source.kind === 'equipment') {
        const source = event.response.source;
        assert.equal(source.instanceId, fighters[target].equipment?.instanceId);
        if (transferred.has(source.instanceId)) addCount(source.controller, 'transferred defensive response');
      }
    } else if (type === 'combat_obligation' && event.obligation.kind === 'combat-immunity') {
      const { trigger, amount, debtor } = event.obligation;
      obligations.push([trigger.role, trigger.attempt, amount, debtor]);
    } else if (type === 'timed_bounty') {
      const death = events[index - 1];
      const beneficiary = fighters[role].controller;
      assert(death?.type === 'death_checkpoint' && death.role === target && role !== target && death.source.actor === beneficiary);
      assert.equal(event.instanceId, fighters[target].instanceId);
      assert(!bountyAwards.has(event.instanceId) && !committedIds.has(event.instanceId));
      assert.equal(event.amount, 200);
      bountyAwards.add(event.instanceId);
      if (transferred.size) addCount(beneficiary, 'Timed Bounty awards after transfer');
    }
  }
  assert.deepEqual(obligations, paid, 'A paid response did not settle exactly one frozen obligation.');
  if (transferred.size) for (const [, , , debtor] of paid) addCount(debtor, 'paid responses after transfer');
}

runExpansionSimulations({
  wave: 'k', earlierWaves: [...'abcdefghij'], recipeCount: 3, includeMirrorPairings: true,
  copiesByKind: { creature: 26, item: 14, spell: 10 }, additionCopies: 4, defaultCount: 240,
  showCombatUsage: true, showCardUsage: true, showCommandUsage: true,
  preferredFillerIds: [
    'card_111', 'card_238', 'card_206', 'card_31', 'card_33', 'card_115', 'card_54', 'card_232', 'card_112',
    'card_139', 'card_196', 'card_154', 'card_119', 'card_108', 'card_166', 'card_124', 'card_213', 'card_34',
    'card_258', 'card_265', 'card_271', 'card_307', 'card_310', 'card_320',
    'card_418', 'card_450', 'card_394', 'card_371', 'card_447', 'card_329', 'card_432', 'card_354', 'card_417', 'card_443',
  ],
  observeEntryEffects: observeReveal, observeBattle,
});
console.log(JSON.stringify({ additions: additions.map(card => card.id), committedEffects: counts }, null, 2));
