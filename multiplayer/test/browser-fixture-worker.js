import { PRIVATE_PILE_LIMIT } from '../../direct-hand-effects.js';
import { CONFIG } from '../../config.js';
import { PHASES } from '../../rules.js';
import { applyStatus, makeStatus } from '../../shared-status.js';
import { catalog } from '../catalog.js';
import { encodeMatchState } from '../engine-state.js';
import { restoreMatch } from '../match.js';
import production, { Room as ProductionRoom } from '../worker.js';
import { insertCard, occupy } from './engine-fixtures.js';

function openingSpellAndQuickAction(state) {
  state.phase = PHASES.SPELL;
  state.territories[1].element = 'Fire';
  insertCard(state, 'player', 'card_389', 'roll-one');
  insertCard(state, 'player', 'card_10', 'brass-owl');
  insertCard(state, 'player', 'card_424', 'fate-cut');
  insertCard(state, 'rival', 'card_18', 'outside-inspection', 'drawPile');
  for (let index = 0; index < PRIVATE_PILE_LIMIT; index++) {
    insertCard(state, 'rival', 'card_16', `inspected-${index}`, 'drawPile');
  }
}

function spentTerritoryBeforeQuickSummon(state) {
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [2] });
  state.participants.player.position = 1;
  occupy(state, 2, 'player', 'card_16');
  insertCard(state, 'player', 'card_10', 'brass-owl');
}

function ordinarySummoningSickness(state) {
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true });
  state.participants.player.position = 1;
  applyStatus(state, makeStatus('quick-command', 'card_165', 'player', 'player', state));
  insertCard(state, 'player', 'card_202', 'bolt-tower');
}

function substituteFromPrivateHand(state) {
  state.phase = PHASES.SPELL;
  occupy(state, 3, 'rival', 'card_238');
  insertCard(state, 'player', 'card_438', 'substitute');
  insertCard(state, 'rival', 'card_18', 'private-substitute-rat');
  insertCard(state, 'rival', 'card_16', 'private-substitute-mercenary');
  insertCard(state, 'rival', 'card_261', 'private-substitute-chainmail');
  insertCard(state, 'rival', 'card_409', 'private-substitute-force-bolt');
}

function battleWithPrepaidGear(state) {
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [3] });
  state.participants.player.position = 3;
  state.territories[4].element = 'Air';
  occupy(state, 3, 'player', 'card_16');
  occupy(state, 4, 'rival', 'card_238', { health: 10 });
  insertCard(state, 'player', 'card_258', 'returning-disc');
  insertCard(state, 'player', 'card_274', 'fire-scroll');
  insertCard(state, 'player', 'card_288', 'fresh-sword');
}

function creatureExchange(state) {
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [3] });
  state.participants.player.position = 3;
  occupy(state, 3, 'player', 'card_16');
  insertCard(state, 'player', 'card_50', 'incoming-skeleton-guard');
  insertCard(state, 'player', 'card_409', 'private-force-bolt');
}

function landingCombat(state) {
  const spaceId = 9;
  Object.assign(state, { phase: PHASES.LANDING_DECISION, hasRolled: true,
    lastLanding: Object.freeze({ id: 'browser-oracle-landing', visitor: 'player', spaceId }) });
  state.participants.player.position = spaceId;
  Object.assign(state.participants.rival.shares, { Fire: 10, Water: 10 });
  occupy(state, 3, 'player', 'card_16');
  state.territories[3].element = 'Earth';
  occupy(state, spaceId, 'rival', 'card_119', { attack: 0, health: 5 });
  insertCard(state, 'player', 'card_175', 'rakshasa');
  insertCard(state, 'player', 'card_281', 'tithe-pike');
  insertCard(state, 'rival', 'card_18', 'oracle-draw', 'drawPile');
  for (let index = 0; index < 6; index++) insertCard(state, 'rival', 'card_16', `held-${index}`);
  applyStatus(state, makeStatus('bounty', 'card_394', 'player', 'player', state));
}

function roundLimit(state, crystals) {
  Object.assign(state, { phase: PHASES.END, hasRolled: true, round: CONFIG.roundLimit,
    turnOrder: ['rival', 'player'], turnIndex: 1 });
  for (const [actor, wallet] of Object.entries(crystals)) state.participants[actor].crystals = wallet;
}

function countdownWithAttachment(state) {
  Object.assign(state, { phase: PHASES.POST_MOVE, hasRolled: true, commandSpaces: [] });
  state.participants.player.position = 12;
  occupy(state, 3, 'player', 'card_16');
  insertCard(state, 'player', 'card_258', 'countdown-disc');
}

function publicDiceChoice(state) {
  Object.assign(state, { phase: PHASES.MOVE, activeParticipant: 'rival', turnIndex: 1, extraDieFor: 'rival' });
  const { diceBag } = state.participants.rival;
  diceBag.dice = [
    { id: 'rival-die-11', value: 4, sides: 6, faceMin: 1, temporary: false },
    { id: 'rival-die-12', value: 4, sides: 6, faceMin: 1, temporary: false },
    { id: 'rival-die-13', value: 7, sides: 3, faceMin: 6, temporary: true },
  ];
  diceBag.nextId = 13;
}

function emptyMovementBag(state) {
  Object.assign(state, { phase: PHASES.SPELL, activeParticipant: 'rival', turnIndex: 1, extraDieFor: null });
  state.participants.rival.diceBag.dice = [];
}

const fixtures = Object.freeze({
  'spell-quick-pile': openingSpellAndQuickAction,
  'spent-territory-before-quick-summon': spentTerritoryBeforeQuickSummon,
  'ordinary-summoning-sickness': ordinarySummoningSickness,
  'substitute-private-hand': substituteFromPrivateHand,
  'prepaid-equipped-scroll': battleWithPrepaidGear,
  'creature-exchange': creatureExchange,
  'oracle-combat': landingCombat,
  'countdown-attachment': countdownWithAttachment,
  'countdown-pass': state => { state.phase = PHASES.SPELL; },
  'countdown-end': state => Object.assign(state, { phase: PHASES.END, hasRolled: true }),
  'dice-bag-choice': publicDiceChoice,
  'dice-bag-refill': emptyMovementBag,
  'round-limit-draw': state => roundLimit(state, { player: 4250, rival: 4250 }),
  'round-limit-win': state => roundLimit(state, { player: 525, rival: 390 }),
});

function fixturePath(request) {
  if (request.method !== 'POST') return null;
  const route = /^\/__browser_fixture\/([A-F0-9]{24})\/([a-z-]+)$/.exec(new URL(request.url).pathname);
  return route && Object.hasOwn(fixtures, route[2]) ? route : null;
}

// This entry is supplied exclusively to local Wrangler by the browser test.
// Room routes, WebSocket handlers, rule validation and persistence use the production classes.
export class Room extends ProductionRoom {
  async fetch(request) {
    const route = fixturePath(request);
    if (!route) return super.fetch(request);
    if (!this.env.BROWSER_FIXTURE_TOKEN || request.headers.get('x-browser-fixture') !== this.env.BROWSER_FIXTURE_TOKEN) {
      return new Response('Unknown route', { status: 404 });
    }
    const room = await this.ctx.storage.get('room');
    if (room?.lifecycle !== 'active') return new Response('An active match is required', { status: 409 });
    const state = restoreMatch(room.match);
    if (state.setup.status !== 'finalized') return new Response('Both setup tokens are required', { status: 409 });
    Object.assign(state, { activeParticipant: 'player', turnOrder: ['player', 'rival'], turnIndex: 0, hasRolled: false,
      onlineActionSequence: state.onlineActionSequence + 1 });
    for (const participant of Object.values(state.participants)) {
      Object.assign(participant, { crystals: 1000, lapsCompleted: 1, position: 0, hand: [], drawPile: [], spent: [] });
    }
    fixtures[route[2]](state);
    room.revision += 1;
    room.match.engine = encodeMatchState(state, catalog);
    await this.ctx.storage.put('room', room);
    this.broadcast(room, undefined, state);
    return Response.json({ revision: room.revision });
  }
}

export default {
  fetch(request, env, ctx) {
    const route = fixturePath(request);
    if (route) return env.ROOMS.getByName(route[1]).fetch(request);
    return production.fetch(request, env, ctx);
  },
};
