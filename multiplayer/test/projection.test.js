import assert from 'node:assert/strict';
import test from 'node:test';
import { combatEffectText } from '../../combat.js';
import { checkSpell, PHASES } from '../../rules.js';
import { createInitialState } from '../../state.js';
import { projectMatch } from '../projection.js';
import { applyMatchAction } from '../runtime.js';
import { cardsById, constantRandomness, decksById, insertCard, occupy } from './engine-fixtures.js';

function fixture(phase = PHASES.SPELL) {
  const state = createInitialState({ matchId: 'projection-fixture', postMovementActions: true, identityKey: [1, 2, 3, 4] });
  Object.assign(state, { phase, activeParticipant: 'player', turnOrder: ['player', 'rival'] });
  state.participants.player.crystals = state.participants.rival.crystals = 500;
  return state;
}

function apply(state, actor, action) {
  const result = applyMatchAction(state, actor, action, { cardsById, decksById, ...constantRandomness()() });
  assert(result.ok, result.reason);
}

test('the network state contains both public hands and no unrevealed zones or private engine data', () => {
  const state = fixture();
  const publicCard = insertCard(state, 'rival', 'card_18', 'public');
  const future = insertCard(state, 'player', 'card_19', 'future', 'drawPile');
  const spent = insertCard(state, 'rival', 'card_20', 'spent-only', 'spent');
  state.log.push({ round: 1, kind: 'spell', text: 'Spell resolved.', hiddenReceipt: 'secret-receipt' });
  state.tollObligation = { id: 'quoted-toll', source: { name: 'Toll', randomSeed: 'secret-source-seed' },
    continuation: { kind: 'end-turn', resume: 'secret-resume' } };
  const view = projectMatch(state, 'player');
  const wire = JSON.stringify(view);
  assert(wire.includes(publicCard));
  for (const secret of [future, spent, 'secret-receipt', 'secret-source-seed', 'secret-resume', 'matchSequences', 'identityKey', 'drawPile', 'continuation']) {
    assert(!wire.includes(secret), `Projection exposes ${secret}`);
  }
  assert.equal(view.state.participants.player.drawCount, 1);
  view.state.participants.rival.hand[0].cardId = 'card_1';
  assert.equal(state.participants.rival.hand[0].cardId, 'card_18');
});

test('Seek Card exposes only the authorized legal card kinds', () => {
  const state = fixture();
  const seek = insertCard(state, 'player', 'card_427', 'seek');
  const future = insertCard(state, 'player', 'card_19', 'future', 'drawPile');
  const { state: owner } = projectMatch(state, 'player');
  const { state: opposing } = projectMatch(state, 'rival');
  assert.deepEqual(owner.participants.player.seekKinds, ['creature']);
  assert.equal(opposing.participants.player.seekKinds, undefined);
  assert.deepEqual(checkSpell(owner, 'player', seek, cardsById).targets.map(target => target.id), ['creature']);
  assert(!JSON.stringify(owner).includes(future));
});

test('only the caster sees Fate Cut choices and a privately destroyed card stays private', () => {
  const state = fixture();
  const fateCut = insertCard(state, 'player', 'card_424', 'fate-cut');
  const earlier = insertCard(state, 'rival', 'card_18', 'earlier', 'drawPile');
  const top = insertCard(state, 'rival', 'card_19', 'top', 'drawPile');
  apply(state, 'player', { type: 'spell', instanceId: fateCut, targetId: 'rival' });
  const owner = projectMatch(state, 'player');
  const opposing = projectMatch(state, 'rival');
  assert.equal(owner.decision.kind, 'private-pile');
  assert.deepEqual(owner.decision.privatePile.cards.map(card => card.instanceId), [top, earlier]);
  assert.equal(opposing.decision.privatePile, undefined);
  assert(!JSON.stringify(opposing).includes(top));
  assert(!JSON.stringify(opposing).includes(earlier));
  apply(state, 'player', { type: 'private-pile', instanceId: top });
  assert(!JSON.stringify(projectMatch(state, 'rival')).includes(top));
  assert(!JSON.stringify(projectMatch(state, 'player')).includes(top));
});

test('changing the sealed commitment does not change the opponent snapshot before joint reveal', () => {
  function landing(equip) {
    const state = fixture(PHASES.LANDING_DECISION);
    state.hasRolled = true;
    state.lastLanding = { id: 1, visitor: 'player', spaceId: 2 };
    state.participants.player.position = 2;
    occupy(state, 2, 'rival', 'card_18', { attack: 0, health: 5 });
    const invader = insertCard(state, 'player', 'card_16', 'invader');
    const equipment = insertCard(state, 'player', 'card_288', 'sword');
    apply(state, 'player', { type: 'invade', instanceId: invader });
    apply(state, 'player', { type: 'equip', instanceId: equip ? equipment : null });
    return { state, equipment };
  }
  const { state, equipment } = landing(true);
  const before = projectMatch(state, 'rival');
  assert.deepEqual(before, projectMatch(landing(false).state, 'rival'));
  assert.equal(before.state.equipmentDecision.battle.setupSnapshot, undefined);
  assert.equal(before.state.equipmentDecision.battle.cardDefinitions, undefined);
  apply(state, 'rival', { type: 'equip', instanceId: null });
  const revealed = projectMatch(state, 'rival');
  assert.equal(revealed.state.combatId, before.state.combatId);
  assert.equal(revealed.state.combatResult.record.events[0].equipmentCommitments[0].instanceId, equipment);
  assert.equal(revealed.state.combatResult.fight, undefined);
});

test('the public combat transcript keeps redraw counts and hides the transient card arrays', () => {
  const state = fixture();
  const fighters = { invader: { cardName: 'Attacker' }, defender: { cardName: 'Defender' } };
  const redraw = { type: 'hit_effect', effect: 'redraw-hand', role: 'invader', target: 'defender', sourceCardId: 'card_256',
    discarded: [{ instanceId: 'previous-secret' }], drawn: [{ instanceId: 'new-secret' }] };
  const obligation = { type: 'combat_obligation', obligation: { amount: 100, continuation: { phase: 'internal-resume' } } };
  state.combatResult = { summary: 'Resolved.', record: { fighters, events: [redraw, obligation] } };
  const { state: projected } = projectMatch(state, 'player');
  const wire = JSON.stringify(projected);
  for (const secret of ['previous-secret', 'new-secret', 'internal-resume']) assert(!wire.includes(secret));
  const { events } = projected.combatResult.record;
  assert.equal(events[0].discardedCount, 1);
  assert.equal(events[0].drawnCount, 1);
  assert.equal(combatEffectText(events[0], fighters, false, id => cardsById[id]?.name),
    'Chaos Blade made the opponent discard their entire 1-card hand and draw 1 card.');
  assert.equal(events[1].obligation.amount, 100);
});
