import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyBoardSpell, boardSpellTargets, BOARD_SPELLS } from '../direct-board-effects.js';
import { expandRecipe } from '../opening-deal.js';
import { forkPublic } from '../rival-public.js';
import { commitSpell, executeTerritoryCommand, PHASES, previewSpell, previewTerritoryCommand } from '../rules.js';
import { createInitialState } from '../state.js';
import { createTerritoryUpgradeView } from '../territory-upgrade-view.js';

const read = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const cards = Object.fromEntries([read('Power_Crystals_Fixed_Decks.json'), ...['c', 'e'].map(wave =>
  read(`assets/power-crystals-expansion-${wave}.json`))].flatMap(data => data.cards.map(card => [card.id, card])));
const copy = id => expandRecipe({ [id]: 1 })[0];
const own = (state, spaceId, actor, cardId) => Object.assign(state.territories[spaceId], { owner: actor,
  creature: { instance: copy(cardId), attack: cards[cardId].attack, health: cards[cardId].health, maxHealth: cards[cardId].maxHealth } });

for (const actor of ['player', 'rival']) {
  test(`Phase 37 records ${actor}'s paid multi-level improvement once and ignores quotes and projections`, () => {
    const state = createInitialState();
    const spaceId = actor === 'player' ? 9 : 22;
    const element = actor === 'player' ? 'Fire' : 'Earth';
    const command = { kind: 'improve', spaceId, target: 3 };
    Object.assign(state, { activeParticipant: actor, phase: PHASES.LANDING, hasRolled: true, commandSpaces: [spaceId] });
    Object.assign(state.participants[actor], { crystals: 500, position: spaceId });
    const tile = own(state, spaceId, actor, 'card_16');
    tile.element = element;
    const quote = previewTerritoryCommand(state, actor, command, cards);
    assert.equal(quote.cost, 300);
    const projection = forkPublic(state);
    assert(executeTerritoryCommand(projection, actor, command, cards, { project: true }).ok);
    assert.deepEqual(projection.territoryUpgrades, []);
    assert.deepEqual(state.territoryUpgrades, []);
    assert.equal(tile.level, 1);

    assert(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok);
    assert.equal(tile.level, 3);
    assert.equal(state.participants[actor].crystals, 200);
    assert.equal(executeTerritoryCommand(state, actor, command, cards, { expected: quote }).ok, false);
    assert.deepEqual(state.territoryUpgrades, [{ id: 1, actor, spaceId, element, previousLevel: 1, level: 3, cost: 300 }]);
    assert(Object.isFrozen(state.territoryUpgrades[0]));
  });
}

test('Phase 37 records the caster, live terrain and exact committed effects for spell and inherited activation upgrades', () => {
  const state = createInitialState();
  const actor = 'player';
  Object.assign(state, { activeParticipant: actor, phase: PHASES.SPELL });
  const spell = copy('card_361');
  Object.assign(state.participants.player, { position: 2, crystals: 1000, hand: [spell] });
  state.territories[7].element = 'Air';
  const quote = previewSpell(state, actor, spell.instanceId, 7, cards);
  assert(quote.ok, quote.reason);
  assert.deepEqual(state.territoryUpgrades, []);
  assert(commitSpell(state, actor, spell.instanceId, 7, cards, quote).ok);
  assert.equal(commitSpell(state, actor, spell.instanceId, 7, cards, quote).ok, false);
  assert.equal(state.territories[7].level, 2);

  Object.assign(state, { phase: PHASES.LANDING, hasRolled: true, commandSpaces: [2] });
  own(state, 2, actor, 'card_243');
  own(state, 8, 'rival', 'card_16').element = 'Water';
  const command = { kind: 'activate', spaceId: 2, target: 8 };
  const activation = previewTerritoryCommand(state, actor, command, cards);
  assert(activation.ok, activation.reason);
  assert.equal(state.territoryUpgrades.length, 1);
  assert(executeTerritoryCommand(state, actor, command, cards, { expected: activation }).ok);
  assert.equal(state.territories[8].level, 3);
  assert.deepEqual(state.territoryUpgrades, [
    { id: 1, actor, spaceId: 7, element: 'Air', previousLevel: 1, level: 2 },
    { id: 2, actor, spaceId: 8, element: 'Water', previousLevel: 1, level: 3 },
  ]);
});

test('Phase 37 applies a multi-site level effect in space order and records no projected or stale increases', () => {
  const state = createInitialState();
  const actor = 'rival';
  for (const [spaceId, tile] of Object.entries(state.territories)) tile.level = ['2', '14'].includes(spaceId) ? 1 : 2;
  const effect = { ...BOARD_SPELLS.card_361, scope: 'area' };
  const ops = { cardsById: cards };
  const [target] = boardSpellTargets(state, actor, effect, cards, ops);
  const projection = forkPublic(state);
  assert(applyBoardSpell(projection, actor, effect, target, { ...ops, project: true }).ok);
  assert.deepEqual(projection.territoryUpgrades, []);
  assert.deepEqual(state.territoryUpgrades, []);
  assert(applyBoardSpell(state, actor, effect, target, ops).ok);
  assert.deepEqual(state.territoryUpgrades.map(({ id, spaceId, previousLevel, level }) => [id, spaceId, previousLevel, level]),
    [[1, 2, 1, 2], [2, 14, 1, 2]]);
  assert.deepEqual(applyBoardSpell(state, actor, effect, target, ops).changes, []);
  assert.equal(state.territoryUpgrades.length, 2);
});

test('Phase 37 presents each queued upgrade once across redraws, combat acknowledgment and Rematch', () => {
  const shown = [];
  const notices = { dataset: {}, ownerDocument: { createElement: () => ({}) },
    replaceChildren(...children) {
      if (children.length) shown.push(children.map(child => child.textContent));
    } };
  const spaces = new Map([[9, { dataset: {} }], [22, { dataset: {} }]]);
  let sequence = 0;
  const timers = new Map();
  const view = createTerritoryUpgradeView(notices, { territoryCell: id => spaces.get(id), fastRival: () => true, reducedMotion: () => true,
    schedule(fn, delay) { timers.set(++sequence, { fn, delay }); return sequence; }, cancel: id => timers.delete(id) });
  function run(timerId) {
    const { fn } = timers.get(timerId);
    timers.delete(timerId);
    fn();
  }
  const state = createInitialState();
  const earlier = { id: 1, actor: 'player', spaceId: 9, element: 'Fire', previousLevel: 1, level: 3 };
  state.territoryUpgrades = [earlier];
  view.observe(state);
  assert.deepEqual(shown, []);
  state.territoryUpgrades = [earlier,
    { id: 2, actor: 'rival', spaceId: 22, element: 'Earth', previousLevel: 2, level: 3 },
    { id: 3, actor: 'player', spaceId: 9, element: 'Fire', previousLevel: 3, level: 4 }];
  view.observe(state);
  assert.deepEqual(shown, [['Rival — Territory upgraded', 'Earth Territory 22 · Level 2 → 3']]);
  assert.equal(timers.get(3).delay, 1500);
  assert.equal(spaces.get(9).dataset.upgradedBy, 'player');
  assert.equal(spaces.get(22).dataset.upgradedBy, 'rival');
  spaces.set(22, { dataset: {} });
  view.observe(state);
  assert.equal(spaces.get(22).dataset.upgradedBy, 'rival');
  assert.equal(shown.length, 1);
  run(1);
  run(3);
  assert.deepEqual(shown.at(-1), ['Player — Territory upgraded', 'Fire Territory 9 · Level 3 → 4']);

  state.combatResult = {};
  state.territoryUpgrades.push({ id: 4, actor: 'rival', spaceId: 9, element: 'Fire', previousLevel: 4, level: 5 });
  view.observe(state);
  run(2);
  run(4);
  assert.equal(shown.length, 2);
  state.combatResult = null;
  view.observe(state);
  view.observe(state);
  assert.deepEqual(shown.at(-1), ['Rival — Territory upgraded', 'Fire Territory 9 · Level 4 → 5']);
  assert.equal(shown.length, 3);

  view.observe(createInitialState());
  assert.deepEqual([...timers], []);
  assert.equal(notices.dataset.actor, undefined);
  assert.equal(spaces.get(9).dataset.upgradedBy, undefined);
  assert.equal(shown.length, 3);
});
