import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards } from '../playable-catalog.js';
import { createInitialState } from '../state.js';
import { expandRecipe } from '../opening-deal.js';
import { createSession } from '../session.js';
import { deriveShareMarket } from '../shares.js';
import { pickRival } from '../rival-evaluator.js';
import { rivalPublicState } from '../rival-public.js';
import {
  PHASES, checkSpell, chooseTurnOrder, commitExchange, commitRoll, commitSpell, endTurn, finishBoardActions,
  passSpell, previewSpell, stepMovement,
} from '../rules.js';

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const fixed = validateFixedDecks(await readJson('../Power_Crystals_Fixed_Decks.json'));
const ordinary = validateExpansionCards(await readJson('../assets/power-crystals-expansion-a.json'));
const { cardsById } = createPlayableCatalog(fixed, { ordinary });
const actors = ['player', 'rival'];
const other = actor => actor === 'player' ? 'rival' : 'player';
const failRng = () => { throw new Error('A fixed roll sampled the RNG'); };

function fresh(actor) {
  const s = createInitialState();
  chooseTurnOrder(s, () => actor === 'player' ? 0 : .9);
  return s;
}

function give(s, actor, id) {
  const [card] = expandRecipe({ [id]: 1 });
  s.participants[actor].hand.push(card);
  return card;
}

function deploy(s, owner, spaceId, id, level = 1, health = cardsById[id].health) {
  const [instance] = expandRecipe({ [id]: 1 });
  const { attack, maxHealth } = cardsById[id];
  return Object.assign(s.territories[spaceId], { owner, creature: { instance, attack, health, maxHealth }, level });
}

function cast(s, actor, card, target, expected) {
  return commitSpell(s, actor, card.instanceId, target, cardsById, expected);
}

function targets(s, actor, card) {
  return checkSpell(s, actor, card.instanceId, cardsById).targets.map(target => target.id);
}

function finishTurn(s, rng = () => 0) {
  const { activeParticipant: actor } = s;
  if (s.phase === PHASES.SPELL) assert(passSpell(s, actor).ok);
  const roll = commitRoll(s, actor, rng);
  assert(roll.ok);
  while (s.movement) {
    const step = stepMovement(s);
    assert(step.ok);
    if (step.exchangeVisit) assert(commitExchange(s, actor, step.exchangeVisit, null).ok);
  }
  assert(finishBoardActions(s, actor).ok);
  assert(passSpell(s, actor).ok);
  assert(endTurn(s, actor).ok);
  return roll;
}

for (const actor of actors) {
  const opponent = other(actor);

  test(`${actor} Null Ray explicitly destroys a Neutral creature and preserves land terrain`, () => {
    const s = fresh(actor);
    const spell = give(s, actor, 'card_333');
    const own = deploy(s, actor, 1, 'card_16');
    const enemy = deploy(s, opponent, 2, 'card_18', 4);
    enemy.creature.health = enemy.creature.maxHealth = 100;
    const instance = enemy.creature.instance;
    enemy.status = 'fixture';
    s.commandSpaces = [1, 2];
    deploy(s, opponent, 3, 'card_94');
    assert.deepEqual(targets(s, actor, spell), [1, 2]);
    assert(!cast(s, actor, spell, 3).ok);
    assert(cast(s, actor, spell, 2).ok);
    assert.equal(s.participants[actor].crystals, 130);
    assert.deepEqual(s.participants[actor].spent, [spell]);
    assert.deepEqual(s.creatureDeaths, [{ controller: opponent, instance, kind: 'spell', spellId: spell.cardId, spaceId: 2 }]);
    assert.deepEqual([enemy.creature, enemy.owner, enemy.level, enemy.element, enemy.status], [null, null, 1, 'Water', undefined]);
    assert.deepEqual(s.commandSpaces, [1]);
    assert(own.creature && !s.boardActionUsed && s.phase === PHASES.MOVE);
  });

  test(`${actor} Crystal Drain rounds theft down and never creates debt`, () => {
    const s = fresh(actor);
    const spell = give(s, actor, 'card_356');
    const victim = s.participants[opponent];
    victim.crystals = 101;
    assert.deepEqual(targets(s, actor, spell), [opponent]);
    const quote = previewSpell(s, actor, spell.instanceId, opponent, cardsById);
    assert.match(quote.summary, /Steal 30 C/);
    assert.deepEqual(quote.destination, { kind: 'participant', id: opponent });
    victim.crystals = 104;
    assert(!cast(s, actor, spell, opponent, quote).ok);
    assert.equal(s.participants[actor].crystals, 200);
    assert(cast(s, actor, spell, opponent).ok);
    assert.deepEqual([s.participants[actor].crystals, victim.crystals, s.tollObligation], [151, 73, null]);
  });

  test(`${actor} Mirror Wealth sets the caster's post-payment wallet without taking the target's crystals`, () => {
    const s = fresh(actor);
    const spell = give(s, actor, 'card_359');
    s.participants[opponent].crystals = 37;
    assert.deepEqual(targets(s, actor, spell), [opponent]);
    assert(cast(s, actor, spell, opponent).ok);
    assert.deepEqual([s.participants[actor].crystals, s.participants[opponent].crystals], [18, 37]);
  });

  test(`${actor} Land Bounty uses the highest owned level and no substitute when there is no land`, () => {
    for (const own of [false, true]) {
      const s = fresh(actor);
      const spell = give(s, actor, 'card_366');
      deploy(s, opponent, 1, 'card_16', 5);
      if (own) {
        deploy(s, actor, 2, 'card_16', 2);
        deploy(s, actor, 3, 'card_18', 3);
        deploy(s, actor, 4, 'card_18', 3);
      }
      assert.deepEqual(targets(s, actor, spell), [actor]);
      assert(cast(s, actor, spell, actor).ok);
      assert.equal(s.participants[actor].crystals, own ? 420 : 120);
    }
  });

  for (const [id, name, friendly, enemy, illegal] of [
    ['card_378', 'Ice Shard', 'card_96', 'card_161', 'card_112'],
    ['card_474', 'Scald', 'card_112', 'card_238', 'card_96'],
  ]) {
    test(`${actor} ${name} deals persistent 30 damage only to matching creature affinities`, () => {
      const s = fresh(actor);
      const spell = give(s, actor, id);
      const onDifferentTerrain = deploy(s, actor, 4, friendly, 2, 40);
      deploy(s, opponent, 5, enemy);
      deploy(s, opponent, 3, illegal);
      assert.deepEqual(targets(s, actor, spell), [4, 5]);
      assert(!cast(s, actor, spell, 3).ok);
      assert(cast(s, actor, spell, 4).ok);
      assert.equal(onDifferentTerrain.creature.health, 10);
      assert.equal(s.participants[actor].crystals, 120);
      assert.equal(s.creatureDeaths.length, 0);
    });
  }

  test(`${actor} Share Bounty values either holder's shares at current market prices with no sale`, () => {
    const s = fresh(actor);
    const spell = give(s, actor, 'card_381');
    deploy(s, opponent, 1, 'card_16', 2);
    assert.equal(deriveShareMarket(s).Fire.price, 16);
    s.participants[opponent].shares.Fire = 4;
    s.participants[opponent].shares.Water = 1;
    assert.deepEqual(targets(s, actor, spell), actors);
    assert(cast(s, actor, spell, opponent).ok);
    assert.equal(s.participants[actor].crystals, 181);
    assert.equal(s.participants[opponent].crystals, 200);
    assert.deepEqual(s.participants[opponent].shares, { Fire: 4, Water: 1, Earth: 0, Air: 0 });
  });

  test(`${actor} Land Levy uses target territory count and caps theft by the current wallet`, () => {
    const s = fresh(actor);
    const spell = give(s, actor, 'card_404');
    deploy(s, opponent, 1, 'card_16', 5);
    deploy(s, opponent, 2, 'card_18');
    deploy(s, actor, 3, 'card_16');
    s.participants[opponent].crystals = 17;
    assert.deepEqual(targets(s, actor, spell), [opponent]);
    assert(cast(s, actor, spell, opponent).ok);
    assert.deepEqual([s.participants[actor].crystals, s.participants[opponent].crystals, s.tollObligation], [197, 0, null]);
    assert.equal(s.territories[1].level, 5);
  });

  test(`${actor} Spark deals 10 to either side, records its own lethal effect, and chains Extra cast`, () => {
    const s = fresh(actor);
    const first = give(s, actor, 'card_481');
    const second = give(s, actor, 'card_481');
    const heal = give(s, actor, 'card_349');
    const ally = deploy(s, actor, 1, 'card_16');
    deploy(s, opponent, 2, 'card_18', 3, 10);
    assert.deepEqual(targets(s, actor, first), [1, 2]);
    assert(cast(s, actor, first, 1).extraCast);
    assert.equal(ally.creature.health, 30);
    assert(cast(s, actor, second, 2).extraCast);
    assert.equal(s.creatureDeaths[0].spellId, 'card_481');
    assert(s.log.some(e => e.kind === 'destroy' && e.text.includes('Spark')));
    assert.equal(s.phase, PHASES.SPELL);
    assert(cast(s, actor, heal, 1).ok);
    assert.equal(ally.creature.health, 40);
    assert.equal(s.phase, PHASES.MOVE);
    assert.deepEqual(s.participants[actor].spent, [first, second, heal]);
  });

  for (const [id, value] of [['card_390', 2], ['card_391', 3], ['card_393', 8]]) {
    test(`${actor} Roll ${value} forces exactly one target roll without sampling RNG`, () => {
      for (const target of actors) {
        const s = fresh(actor);
        const spell = give(s, actor, id);
        assert.deepEqual(targets(s, actor, spell), actors);
        assert(cast(s, actor, spell, target).ok);
        if (target !== actor) finishTurn(s);
        const roll = finishTurn(s, failRng);
        assert.equal(roll.value, value);
        assert.equal(roll.path.length, value);
        assert.deepEqual(s.participants[target].statuses, []);
        if (s.activeParticipant !== target) finishTurn(s);
        assert.equal(finishTurn(s, () => .99).value, 6);
      }
    });
  }

  test(`${actor} Roll 5 persists through two actual rolls and expires at the caster's Spell phase`, () => {
    for (const target of actors) {
      for (const casterFirst of [true, false]) {
        const s = fresh(casterFirst ? actor : opponent);
        if (!casterFirst) finishTurn(s);
        const spell = give(s, actor, 'card_372');
        const { status } = cast(s, actor, spell, target);
        assert.deepEqual(status.expiry, { kind: 'phase', round: 3, phase: PHASES.SPELL, participant: actor });
        let forced = 0;
        while (s.round < 3 || s.activeParticipant !== actor) {
          if (s.activeParticipant === target && (s.participants[target].statuses[0] ?? null)) {
            assert.equal(finishTurn(s, failRng).value, 5);
            forced++;
          } else finishTurn(s);
        }
        assert.equal(forced, 2);
        assert.deepEqual(s.participants[target].statuses, []);
        assert.equal(s.log.filter(e => e.kind === 'status' && e.text.includes('Roll 5 expired')).length, 1);
      }
    }
  });
}

test('Rival scores and plays a profitable registered wallet spell from public state', () => {
  const s = fresh('rival');
  const spell = give(s, 'rival', 'card_356');
  s.participants.player.crystals = 501;
  const action = pickRival(rivalPublicState(s), 'spell', cardsById);
  assert.equal(action.instanceId, spell.instanceId);
  assert.equal(action.targetId, 'player');
  assert.equal(s.participants.player.crystals, 501);
  assert(cast(s, 'rival', spell, action.targetId).ok);
  assert.equal(s.participants.player.crystals, 351);
});

test('The live session carries new spell and die results through the presentation gates', () => {
  const work = [];
  let state, spellPlayback, rollPlayback, samples = 0;
  const session = createSession({ cardsById, render(value) { state = value; },
    schedule(fn) { work.push(fn); }, rng() { samples++; return 0; },
    summonView: { reset() {}, playSpell(payload, done, impact) { spellPlayback = { payload, done, impact }; } },
    rollView: { reset() {}, play(payload, done) { rollPlayback = { payload, done }; } },
  });
  session.start();
  const spell = give(state, 'player', 'card_393');
  const quote = session.previewSpell(spell.instanceId, 'player');
  assert(session.confirmSpell(quote));
  assert.equal(spellPlayback.payload.definition.name, 'Roll 8');
  assert.deepEqual(spellPlayback.payload.target, { kind: 'token', id: 'player' });
  assert(!session.roll());
  spellPlayback.impact();
  spellPlayback.done();
  assert(session.roll());
  assert.deepEqual(rollPlayback.payload, { participant: 'player', name: 'Player', source: 'roll-eight', value: 8, sourceCardId: 'card_393' });
  assert.equal(state.participants.player.position, 0);
  assert.equal(work.length, 0);
  rollPlayback.done();
  rollPlayback.done();
  while (work.length) work.shift()();
  assert.equal(samples, 1);
  assert.equal(state.participants.player.position, 8);
  assert.equal(state.log.filter(e => e.kind === 'roll').length, 1);
  session.stop();
});
