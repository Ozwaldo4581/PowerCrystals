const activation = (cost, family, scope, parameters = {}) => Object.freeze({ cost, family, scope, ...parameters });
const board = (cost, scope, operation, parameters) => activation(cost, 'board', scope, { operation, ...parameters });
const damage = (cost, amount, affinities, scope = 'creature') =>
  board(cost, scope, 'damage', { amount, affinities: affinities && Object.freeze(affinities) });
const status = (cost, scope, applyStatusId, parameters) => activation(cost, 'status', scope, { operation: 'apply', applyStatusId, ...parameters });
const cleanse = (cost, scope, parameters) => activation(cost, 'status', scope, { operation: 'clear', cleansing: true, ...parameters });
const economy = (cost, scope, operation, parameters) => activation(cost, 'economy', scope, { operation, ...parameters });
const hand = (cost, scope, action, parameters) => activation(cost, 'hand', scope, { action, ...parameters });
const evolution = (cost, resultCardId) => board(cost, 'caster', 'transform', { resultCardId });

export const DRAGON_EGG_EVOLUTION_POOL = Object.freeze(['card_2', 'card_103', 'card_117', 'card_163', 'card_211']);

const abilities = Object.freeze({
  card_1: cleanse(50, 'creature'),
  card_2: damage(70, 30, ['Neutral']),
  card_10: status(30, 'player', 'direction-choice'),
  card_12: economy(70, 'area', 'share-prices', { numerator: 80, denominator: 100 }),
  card_14: board(100, 'caster', 'transform', { resultCardIds: DRAGON_EGG_EVOLUTION_POOL }),
  card_41: board(100, 'area', 'damage', { maxHealthPercent: 50, sourceFate: 'destroy' }),
  card_44: board(80, 'opposing-territory', 'take-ownership', { level: 1, sourceFate: 'destroy' }),
  card_48: board(50, 'caster', 'transform', { randomCreature: true }),
  card_66: status(50, 'territory', 'half-toll'),
  card_71: board(80, 'chosen-vacant', 'place', { cardId: 'card_61', sourceFate: 'destroy' }),
  card_72: activation(30, 'movement', 'adjacent'),
  card_73: evolution(50, 'card_171'),
  card_74: status(70, 'territory', 'land-ward'),
  card_75: status(30, 'territory', 'life-ward'),
  card_76: evolution(120, 'card_76_1'),
  card_77: board(60, 'creature', 'attack', { delta: 20, cap: 100 }),
  card_82: economy(50, 'player-share', 'reduce-leading-shares', { numerator: 40, denominator: 100, sourceFate: 'destroy' }),
  card_84: economy(30, 'caster', 'destruction-income', { amount: 50 }),
  card_85: damage(60, 20),
  card_86: hand(20, 'caster', 'draw', { count: 0, createdCardId: 'card_87' }),
  card_92: damage(100, 10, ['Neutral', 'Water', 'Earth', 'Air'], 'area'),
  card_98: cleanse(30, 'all-players', { participantRemoval: Object.freeze({ kind: 'all' }) }),
  card_101: board(0, 'owned-territory', 'release', { ownedByActor: true }),
  card_104: board(80, 'owned-territory', 'terrain', { terrain: 'Water', ownedByActor: true }),
  card_107: evolution(30, 'card_133'),
  card_113: hand(40, 'opposing-hand', 'destroy', { guardScope: 'opposing-player' }),
  card_119: hand(40, 'caster', 'draw', { count: 1, needsHandSpace: true }),
  card_124: status(50, 'creature', 'paralysis'),
  card_127: board(40, 'creature', 'attack', { delta: -20 }),
  card_133: evolution(30, 'card_107'),
  card_134: cleanse(50, 'area'),
  card_136: board(60, 'caster', 'transform', { highestPermanentMaxHealth: true }),
  card_143: status(50, 'player', 'roll-zero'),
  card_151: board(60, 'creature', 'transform', { targetCardId: 'card_50', resultCardId: 'card_151' }),
  card_152: evolution(50, 'card_170'),
  card_163: damage(80, 30, ['Fire', 'Air']),
  card_164: board(20, 'creature', 'heal', { amount: 30 }),
  card_165: status(50, 'caster', 'quick-command'),
  card_167: status(40, 'player', 'roll-one'),
  card_169: board(40, 'creature', 'train', { maxHealthDelta: 10, maxHealthCap: 100 }),
  card_172: hand(30, 'caster', 'recreate-last-destroyed'),
  card_177: status(40, 'territory', 'safe-haven', { selfOnly: true }),
  card_179: board(80, 'owned-territory', 'terrain', { terrain: 'Earth', ownedByActor: true }),
  card_180: evolution(120, 'card_153'),
  card_181: evolution(80, 'card_180'),
  card_182: economy(0, 'caster', 'creature-income', { affinity: 'Earth', amount: 20 }),
  card_188: status(100, 'area', 'poison'),
  card_194: board(80, 'creature', 'destroy', { minimumDamage: 20, sourceFate: 'return' }),
  card_198: hand(20, 'player-hand', 'destroy', { guardScope: 'player', replacementDraw: true }),
  card_202: damage(30, 10),
  card_207: status(30, 'player', 'roll-six'),
  card_211: damage(80, 30, ['Water', 'Earth']),
  card_212: economy(60, 'opposing-player', 'share-tax', { amount: 5 }),
  card_223: activation(60, 'movement', 'owned-creature'),
  card_227: evolution(80, 'card_123'),
  card_229: evolution(100, 'card_229_1'),
  card_230: evolution(100, 'card_203'),
  card_236: economy(30, 'opposing-player', 'crystal-theft', { amount: 20 }),
  card_241: board(50, 'area', 'train', { ownedByActor: true, maxHealthDelta: 5, maxHealthCap: 100 }),
  card_243: board(200, 'territory', 'level', { level: 1, delta: 2 }),
  card_248: status(60, 'player', 'spell-guard'),
});

export function activatedAbility(cardId) {
  return Object.hasOwn(abilities, cardId) ? abilities[cardId] : undefined;
}
