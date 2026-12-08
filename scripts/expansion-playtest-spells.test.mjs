import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASE_40_RULES_VERSION, PLAYTEST_RULES_VERSION } from '../config.js';
import { initializeDiceBags } from '../dice-bag.js';
import { catalog } from '../multiplayer/catalog.js';
import { decodeMatchState, encodeMatchState } from '../multiplayer/engine-state.js';
import { projectMatch } from '../multiplayer/projection.js';
import { applyMatchAction } from '../multiplayer/runtime.js';
import { createMatchCard } from '../opening-deal.js';
import { cardRulesText } from '../phase-40-card-text.js';
import { matchCardDefinition } from '../playtest-cards.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import { PHASES, canEndTurn, checkSpell, chooseTurnOrder, commitRoll, commitSpell, endTurn, passPostMovement,
  previewSpell, stepMovement } from '../rules.js';
import { createSession } from '../session.js';
import { applyStatus, makeStatus } from '../shared-status.js';
import { createInitialState } from '../state.js';

const { cardsById } = catalog;
const noRandom = () => assert.fail('Spell commitment must not consume match RNG.');
const actor = 'player';
const opponent = 'rival';
const CANTRIP = 'card_370';
const RESONANCE = 'card_410';
const FORCE_BOLT = 'card_409';

function fixture({ rulesVersion = PLAYTEST_RULES_VERSION, first = actor } = {}) {
  const state = createInitialState({ rulesVersion, postMovementActions: true, identityKey: [0, 1, 2, 3] });
  initializeDiceBags(state, [], () => 0);
  chooseTurnOrder(state, () => first === opponent ? 0.75 : 0.25);
  return state;
}

function give(state, owner, cardId) {
  const instance = createMatchCard(cardId, state);
  state.participants[owner].hand.push(instance);
  return instance.instanceId;
}

function deploy(state, owner, spaceId, cardId) {
  const { attack, health, maxHealth } = cardsById[cardId];
  const creature = { instance: createMatchCard(cardId, state), attack, health, maxHealth };
  Object.assign(state.territories[spaceId], { owner, creature });
  return creature;
}

function cast(state, owner, instanceId, target) {
  const quote = previewSpell(state, owner, instanceId, target, cardsById);
  assert(quote.ok, quote.reason);
  const result = commitSpell(state, owner, instanceId, target, cardsById, quote, { rng: noRandom });
  assert(result.ok, result.reason);
  return result;
}

function walk(state, owner) {
  const [die] = state.participants[owner].diceBag.dice;
  assert(commitRoll(state, owner, () => 0, [die.id]).ok);
  while (state.movement) assert(stepMovement(state).ok);
  assert.equal(state.phase, PHASES.POST_MOVE);
}

function finishTurn(state, owner) {
  if (!canEndTurn(state, owner, cardsById)) assert(passPostMovement(state, owner, cardsById).ok);
  assert(endTurn(state, owner, { cardsById }).ok);
}

for (const [laps, gross] of [[0, 50], [1, 100], [2, 150]]) {
  test(`Resonance previews and pays ${gross} C to the caster after ${laps} qualifying laps`, () => {
    const state = fixture();
    const player = state.participants[actor];
    player.lapsCompleted = laps;
    player.crystals = 0;
    state.participants[opponent].lapsCompleted = 8;
    const otherWallet = state.participants[opponent].crystals;
    const copy = give(state, actor, RESONANCE);
    const rivalCopy = give(state, opponent, CANTRIP);
    const quote = previewSpell(state, actor, copy, actor, cardsById);
    assert.deepEqual([quote.definition.id, quote.definition.name, quote.target.gain], [RESONANCE, 'Resonance', gross]);
    assert.match(quote.summary, new RegExp(`Gain ${gross} C`));
    assert.equal(player.crystals, 0);
    const result = commitSpell(state, actor, copy, actor, cardsById, quote, { rng: noRandom });
    assert(result.ok, result.reason);
    assert.equal(result.effectResult.gain, quote.target.gain);
    assert.deepEqual([player.crystals, player.lapsCompleted, state.participants[opponent].crystals], [gross, laps, otherWallet]);
    for (const viewer of [actor, opponent]) {
      const view = projectMatch(state, viewer).state;
      const entry = view.log.find(log => log.sourceCardId === RESONANCE);
      assert.equal(entry.spellGain, gross);
      assert.match(entry.text, new RegExp(`cast Resonance.+Gained ${gross} C`));
      assert.equal(view.participants[opponent].hand.some(card => card.instanceId === rivalCopy), viewer === opponent);
    }
  });
}

test('Rival can choose first-lap Resonance and an older checkpoint preserves Lap Bonus and Force Bolt', () => {
  const current = fixture({ first: opponent });
  const spell = give(current, opponent, RESONANCE);
  const choice = pickRival(rivalPublicState(current), 'spell', cardsById);
  assert.equal(choice?.instanceId, spell);
  assert.equal(choice.quote.target.gain, 50);
  const options = { cardsById };
  const old = fixture({ rulesVersion: PHASE_40_RULES_VERSION });
  const legacySpell = give(old, actor, RESONANCE);
  const bolt = give(old, actor, FORCE_BOLT);
  deploy(old, opponent, 5, 'card_19');
  const restored = decodeMatchState(encodeMatchState(old, options), options);
  const boltPreview = previewSpell(restored, actor, bolt, 5, cardsById);
  assert.deepEqual([boltPreview.price.printedCost, boltPreview.cost], [50, 50]);
  const preview = previewSpell(restored, actor, legacySpell, actor, cardsById);
  assert.deepEqual([preview.definition.name, preview.target.gain], ['Lap Bonus', 0]);
  assert.equal(restored.rulesVersion, PHASE_40_RULES_VERSION);
});

test('Force Bolt charges exactly its revised 30 C and existing modifiers keep their scopes', () => {
  const state = fixture();
  const player = state.participants[actor];
  const target = deploy(state, opponent, 5, 'card_19');
  const bolt = give(state, actor, FORCE_BOLT);
  player.crystals = 29;
  const refused = previewSpell(state, actor, bolt, 5, cardsById);
  assert.equal(refused.ok, false);
  assert.equal(refused.price.printedCost, 30);
  assert.equal(refused.cost, 30);
  assert.equal(player.crystals, 29);
  assert.equal(player.hand[0].instanceId, bolt);
  player.crystals = 30;
  deploy(state, opponent, 2, 'card_26');
  assert(applyStatus(state, makeStatus('double-cost', 'card_385', opponent, actor, state)));
  const before = target.health;
  const result = cast(state, actor, bolt, 5);
  assert.deepEqual([result.definition.costCrystals, result.cost, result.price.multipliers.length, player.crystals], [30, 30, 0, 0]);
  assert.equal(target.health, before - 20);

  const free = fixture();
  free.participants[actor].crystals = 0;
  const freeBolt = give(free, actor, FORCE_BOLT);
  deploy(free, opponent, 5, 'card_19');
  assert(applyStatus(free, makeStatus('free-casting', 'card_459', actor, actor, free)));
  const discounted = cast(free, actor, freeBolt, 5);
  assert.deepEqual([discounted.price.printedCost, discounted.cost, free.participants[actor].crystals], [30, 0, 0]);
  assert.equal(discounted.price.freeCasting.id, 'free-casting');
});

test('Cantrip uses one successful commitment across windows, extra casts and checkpoint recovery', () => {
  let state = fixture();
  const first = give(state, actor, CANTRIP);
  const second = give(state, actor, CANTRIP);
  const extra = give(state, actor, 'card_481');
  const rivalsCantrip = give(state, opponent, CANTRIP);
  deploy(state, opponent, 5, 'card_19');
  assert.match(cardRulesText(matchCardDefinition(state, cardsById[CANTRIP])), /once per turn/);
  assert(previewSpell(state, actor, first, 'self', cardsById).ok);
  assert(!state.turnAllowances.cantrip, 'Discarding an uncommitted preview preserves availability');
  assert.equal(commitSpell(state, actor, first, 'invalid', cardsById).ok, false);
  assert(!state.turnAllowances.cantrip, 'A rejected target preserves availability');
  assert.equal(applyMatchAction(state, opponent, { type: 'spell', instanceId: first, targetId: 'self' }, { cardsById }).ok, false);
  assert(!state.turnAllowances.cantrip, 'The other seat cannot use this copy or allowance');
  const committed = applyMatchAction(state, actor, { type: 'spell', instanceId: first, targetId: 'self' }, { cardsById, rng: noRandom });
  assert(committed.ok, committed.reason);
  assert(state.turnAllowances.cantrip);
  const renewed = state.participants[actor].hand.find(card => card.cardId === CANTRIP && card.instanceId !== second);
  assert(renewed);

  state = decodeMatchState(encodeMatchState(state, { cardsById }), { cardsById });
  walk(state, actor);
  assert.match(checkSpell(state, actor, second, cardsById).reason, /already been cast this turn/);
  assert.match(checkSpell(state, actor, renewed.instanceId, cardsById).reason, /already been cast this turn/);
  assert(cast(state, actor, extra, 5).extraCast);
  assert.match(checkSpell(state, actor, second, cardsById).reason, /already been cast this turn/);
  finishTurn(state, actor);

  assert.equal(state.activeParticipant, opponent);
  assert(!state.turnAllowances.cantrip);
  cast(state, opponent, rivalsCantrip, 'self');
  walk(state, opponent);
  finishTurn(state, opponent);

  assert.equal(state.activeParticipant, actor);
  assert(!state.turnAllowances.cantrip);
  assert(checkSpell(state, actor, second, cardsById).ok);
});

test('Phase 40 still permits Cantrip during both ordinary spell windows', () => {
  const state = fixture({ rulesVersion: PHASE_40_RULES_VERSION });
  const first = give(state, actor, CANTRIP);
  const second = give(state, actor, CANTRIP);
  cast(state, actor, first, 'self');
  walk(state, actor);
  cast(state, actor, second, 'self');
  assert.equal(state.turnAllowances.cantrip, undefined);
});

test('Single-player Cantrip cancellation invalidates its confirmation and preserves the cast', () => {
  let state;
  const game = createSession({ cardsById, rulesVersion: PLAYTEST_RULES_VERSION, setupRng: () => 0.25,
    rng: noRandom, schedule() {}, render() {}, observeAuthority(current) { state = current; } });
  const { setup } = game.startSetup();
  const coin = game.flipSetupCoin(setup.id);
  assert(coin.ok);
  for (const seat of coin.setup.placementOrder) assert(game.commitSetupToken(setup.id, seat, 'skip').ok);
  assert(game.finalizeSetup(setup.id).ok);
  assert.equal(state.activeParticipant, actor);

  const id = give(state, actor, CANTRIP);
  const wallet = state.participants[actor].crystals;
  const cancelled = game.previewSpell(id, 'self');
  assert(cancelled.ok);
  game.cancelSpell();
  assert.equal(game.confirmSpell(cancelled), false);
  assert.equal(state.participants[actor].crystals, wallet);
  assert(!state.turnAllowances.cantrip);
  const current = game.previewSpell(id, 'self');
  assert(game.confirmSpell(current));
  assert(state.turnAllowances.cantrip);
  assert.equal(game.confirmSpell(current), false);
  assert.equal(state.participants[actor].crystals, wallet - current.cost);
  game.stop();
});
