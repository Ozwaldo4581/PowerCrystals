const add = (changes, value, when) => Object.freeze({ changes: Object.freeze(changes), value, when });
const attack = (value, when) => add({ attack: 'add' }, value, when);
const health = (value, when) => add({ health: 'add' }, value, when);
const both = (value, when) => add({ attack: 'add', health: 'add' }, value, when);
const setAttack = (value, when) => add({ attack: 'set' }, value, when);
const setHealth = (value, when) => add({ health: 'set' }, value, when);
const setBoth = (value, when) => add({ attack: 'set', health: 'set' }, value, when);
const measure = (type, fields = {}) => Object.freeze({ type, ...fields });
const cardsInPlay = (...cardIds) => measure('inPlay', { cardIds: Object.freeze(cardIds) });
const countAffinity = (affinity, factor) => measure('creatureCount', { affinity, factor });
const countTerrains = (terrains, factor, ownership) =>
  measure('territoryCount', { terrains: terrains && Object.freeze(terrains), factor, ownership });
const poor = measure('fewerCrystals');
const round = measure('round');
const hand = measure('handCount', { factor: 10 });
const randomTens = Object.freeze([10, 20, 30, 40, 50, 60, 70]);
const randomStat = measure('random', { outcomes: randomTens, label: 'Uniform temporary stat roll from 10 to 70 in steps of 10' });
const randomHealth = measure('random', { outcomes: Object.freeze([true, false]), label: '50% chance of Health = 30' });
const destructionValue = measure('destructionCount', { factor: 5 });
const statusOnBattlefield = measure('statusOnBattlefield');

const creatureStats = {
  card_29: [setAttack(countTerrains(undefined, 10, 'opposing')), setHealth(countTerrains(undefined, 10))],
  card_39: [attack(30, poor), health(-30, poor)],
  card_42: [attack(30, cardsInPlay('card_96', 'card_238')), health(30, cardsInPlay('card_112', 'card_161'))],
  card_45: [setBoth(measure('cardCount', { cardId: 'card_19', factor: 20 }))],
  card_60: [both(measure('standing', { factor: 10 }))],
  card_64: [both(30, measure('opponentAssisted'))],
  card_67: [both(-30, measure('atLeastTerritories', { count: 5 }))],
  card_70: [both(countTerrains(['Fire'], 10))],
  card_87: [both(measure('cardCount', { cardId: 'card_87', factor: 10 }))],
  card_88: [both(20, statusOnBattlefield)],
  card_90: [setBoth(hand)],
  card_93: [both(20, measure('drawPileDeficit', { minimum: 3 }))],
  card_102: [both(20, poor)],
  card_106: [setHealth(destructionValue)],
  card_109: [both(round)],
  card_118: [setAttack(countTerrains(['Water'], 10))],
  card_128: [setAttack(hand)],
  card_130: [health(20, measure('noStatusOnBattlefield'))],
  card_131: [setBoth(measure('shares', { element: 'Water' }))],
  card_141: [both(30, measure('atLeastRound', { round: 21 }))],
  card_146: [setHealth(countTerrains(['Water'], 20))],
  card_147: [health(30)],
  card_152: [attack(countAffinity('Earth', 5))],
  card_159: [setAttack(50, measure('role', { role: 'defender' }))],
  card_160: [health(-20, statusOnBattlefield)],
  card_170: [health(countAffinity('Earth', 5))],
  card_174: [setHealth(30, randomHealth)],
  card_191: [both(-20, measure('atLeastRound', { round: 25 }))],
  card_203: [setBoth(countAffinity('Air', 10))],
  card_214: [setBoth(countAffinity('Neutral', 10))],
  card_216: [attack(measure('level', { factor: 20 }))],
  card_224: [attack(destructionValue)],
  card_225: [setBoth(randomStat)],
  card_233: [attack(30), health(-10)],
  card_240: [setAttack(countTerrains(['Fire', 'Earth'], 10))],
  card_241: [setHealth(countTerrains(['Water', 'Air'], 10))],
  card_245: [setBoth(countTerrains(['Fire', 'Earth'], 15))],
  card_246: [setBoth(countTerrains(['Water', 'Air'], 15))],
  card_293_1: [attack(measure('opponentHandCount', { factor: 10 }))],
};

const combatStatusStats = {
  'battle-fervor': [both(30)],
  fever: [both(-20)],
  'guard-chant': [health(20)],
  'heavy-toll': [health(-10)],
  'war-chant': [attack(20)],
  'wild-form': [setBoth(randomStat)],
};

const itemStats = {
  card_252: [attack(measure('maxHealth'))],
  card_265: [setAttack(0)],
  card_269: [attack(-30), health(60)],
  card_275: [health(hand)],
  card_276: [attack(hand)],
  card_278: [setAttack(0)],
  card_290: [attack(countAffinity('Fire', 10)), health(countAffinity('Earth', 10))],
  card_296: [health(20)],
  card_298: [setAttack(0), setHealth(80)],
  card_300: [both(40, measure('differentAffinities'))],
  card_305: [health(measure('inverseLevel', { offset: 7, factor: 10 }))],
  card_311: [both(randomStat)],
  card_313: [attack(countAffinity('Air', 10)), health(countAffinity('Water', 10))],
  card_314: [attack(60), health(-30)],
};

const auras = {
  card_7: { affinities: ['Neutral'], modifiers: [health(20)] },
  card_45: { cardIds: ['card_19'], modifiers: [both(20)] },
  card_59: { role: 'invader', modifiers: [attack(20)] },
  card_76_1: { minimumBaseAttack: 60, modifiers: [attack(10)] },
  card_84: { affinities: ['Fire', 'Earth'], modifiers: [attack(10)] },
  card_135: { role: 'defender', modifiers: [health(20)] },
  card_137: { affinities: ['Water', 'Air'], modifiers: [health(10)] },
  card_153: { affinities: ['Fire', 'Earth'], modifiers: [health(10)] },
  card_166: { affinities: ['Air'], modifiers: [attack(-10)] },
  card_212: { affinities: ['Water', 'Air'], modifiers: [attack(10)] },
  card_226: { affinities: ['Earth'], modifiers: [health(-10)] },
};

for (const modifiers of [...Object.values(creatureStats), ...Object.values(itemStats), ...Object.values(combatStatusStats)]) Object.freeze(modifiers);

export const creatureStatModifiers = cardId => creatureStats[cardId];
export const equipmentStatModifiers = cardId => itemStats[cardId];
export const combatStatusModifiers = statusId => combatStatusStats[statusId];
export const deployedCombatModifier = cardId => auras[cardId];
export const hasCombatPreparation = cardId => Object.hasOwn(creatureStats, cardId) || Object.hasOwn(auras, cardId);
