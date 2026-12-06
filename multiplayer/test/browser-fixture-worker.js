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
  insertCard(state, 'player', 'card_62', 'raider');
  insertCard(state, 'player', 'card_424', 'fate-cut');
  insertCard(state, 'rival', 'card_18', 'outside-inspection', 'drawPile');
  for (let index = 0; index < PRIVATE_PILE_LIMIT; index++) {
    insertCard(state, 'rival', 'card_16', `inspected-${index}`, 'drawPile');
  }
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

const fixtures = Object.freeze({
  'spell-quick-pile': openingSpellAndQuickAction,
  'oracle-combat': landingCombat,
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
