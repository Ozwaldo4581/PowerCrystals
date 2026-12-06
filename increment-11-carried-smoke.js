import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { button, copy, select, smokeFixture, stats } from './production-smoke-fixture.js';
import { makeStatus } from './shared-status.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });
  const settlement = record => record.events.find(event => event.type === 'settlement');
  const changes = (record, type) => record.events.filter(event => event.type === type);
  const give = (player, cardId) => {
    const instance = copy(cardId);
    player.hand.push(instance);
    return instance;
  };

  check('C1–C2 Copycat uses the selected discard and returns as a fresh permanent copy', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_13');
      const keep = give(h.player, 'card_19');
      const discard = give(h.player, 'card_18');
      h.place(1, 'rival', 'card_18', { attack: 0, health: 25, maxHealth: 50 });
      const record = h.invade(attacker, null, discard);
      const transcript = h.showResult();
      assert(transcript.includes('Copycat into Rat') && transcript.includes('Rat reverted to Copycat'), 'playback shows both identities');
      const returned = settlement(record).returnedCopy;
      assert(returned.cardId === 'card_13' && returned.instanceId !== attacker.instanceId && returned.fromInstanceId === attacker.instanceId,
        'the failed invader returns as a fresh Copycat');
      assert(h.player.hand.includes(keep) && h.player.spent.includes(discard), 'only the chosen discard is spent');
      h.acknowledge();
    });
  });

  check('C1–C2 two Copycats each copy the other entering definition once', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_13');
      const discard = give(h.player, 'card_19');
      h.place(1, 'rival', 'card_13', { attack: 18, health: 15, maxHealth: 75 });
      const record = h.invade(attacker, null, discard);
      h.showResult();
      equal(changes(record, 'temporary_transformation').map(event => [event.role, event.from.cardId, event.to.cardId]),
        [['invader', 'card_13', 'card_13'], ['defender', 'card_13', 'card_13']], 'there is one independently captured form per combatant');
      equal(changes(record, 'strike').map(event => event.dealt), [0, 0], 'both copies fight with the printed Attack');
      h.acknowledge();
    });
  });

  check('C1–C2 Ghoul applies Paralysis on a physical Hit while in Ghoul form', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_176');
      const tile = h.place(1, 'rival', 'card_16', { attack: 20, health: 60, maxHealth: 60 });
      const record = h.invade(attacker);
      const transcript = h.showResult();
      assert(transcript.includes('Paralysis') && tile.status?.id === 'paralysis', 'the settled defender and playback both identify Paralysis');
      equal(changes(record, 'temporary_transformation').length, 0, 'a clean combat starts in Ghoul form');
      equal(changes(record, 'strike').length, 1, 'the defense strike is suppressed');
      h.acknowledge();
    });
  });

  check('C1–C2 a status on the combat land gives Ghoul the Blood Noble form', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_176');
      const tile = h.place(1, 'rival', 'card_16', { attack: 0, health: 60, maxHealth: 60, status: 'life-ward' });
      const record = h.invade(attacker);
      const transcript = h.showResult();
      assert(transcript.includes('Ghoul into Blood Noble') && transcript.includes('Blood Noble reverted to Ghoul'), 'the form path is visible');
      equal([changes(record, 'strike')[0].dealt, tile.status?.id, settlement(record).returnedCopy.cardId],
        [40, 'life-ward', 'card_176'], 'only Blood Noble’s hit stats and ability apply while it fights');
      h.acknowledge();
    });
  });

  check('C1–C2 Beast Form and Shape Belt play as separate nested transformations', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_13');
      const discard = give(h.player, 'card_19');
      const belt = give(h.player, 'card_293');
      const beast = give(h.player, 'card_413');
      h.place(1, 'rival', 'card_16', { health: 120, maxHealth: 120 });
      h.refresh();
      h.get('spells-btn').click();
      const player = [...h.get('spell-target').options].find(option => option.textContent.includes('Player'));
      assert(player, 'Beast Form offers the caster as a target');
      select(h.get('spell-target'), player.value);
      h.get('spell-confirm').click();
      assert(h.player.statuses[0]?.id === 'beast-form' && h.player.spent.includes(beast), 'the production spell modal committed Beast Form');
      const record = h.invade(attacker, belt, discard);
      const transcript = h.showResult();
      equal(changes(record, 'temporary_transformation').map(event => event.to.cardId),
        ['card_16', 'card_56', 'card_293_1'], 'the creature, status and item layers resolve in order');
      assert(transcript.includes('Thunder Lizard into Reed Stalker'), 'the live playback shows the final temporary form');
      h.acknowledge();
    });
  });

  check('C1–C2 a destroyed Shape Belt is spent without transforming its wearer', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_16');
      const belt = give(h.player, 'card_293');
      h.place(1, 'rival', 'card_204', { attack: 0, health: 60, maxHealth: 60 });
      const record = h.invade(attacker, belt);
      const transcript = h.showResult();
      assert(transcript.includes('destroyed') && transcript.includes('Shape Belt') && !transcript.includes('into Reed Stalker'),
        'the conflict is visible without the canceled temporary form');
      equal(settlement(record).equipmentConsumptions.find(entry => entry.instanceId === belt.instanceId).reason,
        'destroyed', 'the committed equipment record identifies the destroyed copy');
      h.acknowledge();
    });
  });

  check('C1–C2 a copied Sea Monk introduces late combat suppression without replaying preparation', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_13');
      const discard = give(h.player, 'card_19');
      const belt = give(h.player, 'card_293');
      h.place(1, 'rival', 'card_139', { status: 'paralysis' });
      const record = h.invade(attacker, belt, discard);
      const transcript = h.showResult();
      const transformation = transcript.indexOf('Copycat into Sea Monk');
      assert(transformation >= 0 && transcript.indexOf('Effect-free Combat') > transformation && !transcript.includes('into Reed Stalker'),
        'Sea Monk is copied before the later equipment form is suppressed');
      equal(changes(record, 'prepare').length, 1, 'preparation is recorded once');
      h.acknowledge();
    });
  });

  function evolve(h, cardId, cost, result, targetCardId) {
    const source = h.place(1, 'player', cardId, { level: 3, attack: 85, health: 8, maxHealth: 90, status: 'life-ward' });
    const tile = targetCardId ? h.place(3, 'rival', targetCardId, { level: 2, element: 'Water', status: 'life-ward' }) : source;
    const original = tile.creature.instance.instanceId;
    const wallet = h.player.crystals;
    h.move();
    h.openCommand(1);
    h.fit(h.command);
    select(h.get('command-kind'), 'activate');
    const confirm = h.get('command-confirm');
    assert(!confirm.disabled && confirm.textContent.includes(`${cost} C`) && h.get('command-preview').textContent.includes(cardsById[result].name),
      'the valid activation previews its exact price and target definition');
    confirm.click();
    equal([h.player.crystals, h.command.open, h.state.boardActionUsed], [wallet - cost, false, true], 'one command and payment are committed');
    equal([tile.creature.instance.instanceId, tile.creature.instance.cardId, tile.owner, tile.level, tile.status],
      [original, result, targetCardId ? 'rival' : 'player', targetCardId ? 2 : 3, undefined], 'evolution preserves the chosen copy’s land and clears status');
    equal(stats(tile.creature), stats(cardsById[result]), 'the permanent reset uses the result’s printed stats');
  }

  check('C3 Reaper, Root Soldiers and Bog Sprite preview and commit their named forms', () => {
    for (const entry of [['card_73', 50, 'card_171'], ['card_152', 50, 'card_170'], ['card_227', 80, 'card_123']]) fixture(h => evolve(h, ...entry));
  });
  check('C3 both directions of the Sea Horn and Mist Drake evolution stay available', () => {
    for (const entry of [['card_107', 30, 'card_133'], ['card_133', 30, 'card_107']]) fixture(h => evolve(h, ...entry));
  });
  check('C3 Bone Guardian targets a Skeleton Guard without applying deployment requirements', () => {
    fixture(h => evolve(h, 'card_151', 60, 'card_151', 'card_50'));
  });
  check('C3 Dragonling, Quake Beast, Crush Beast, Sword Maiden and Wind Sprite commit their named forms', () => {
    for (const entry of [['card_76', 120, 'card_76_1'], ['card_180', 120, 'card_153'], ['card_181', 80, 'card_180'],
      ['card_229', 100, 'card_229_1'], ['card_230', 100, 'card_203']]) fixture(h => evolve(h, ...entry));
  });

  function fuse(h, host, support, result) {
    h.player.crystals = 1000;
    const attacker = give(h.player, host);
    const assist = give(h.player, support);
    h.place(1, 'rival', 'card_16', { attack: 0, health: 100, maxHealth: 100 });
    const record = h.invade(attacker, assist, host === 'card_23_1' ? give(h.player, 'card_19') : null);
    const transcript = h.showResult();
    assert(transcript.includes('Golem Fusion') && transcript.includes(cardsById[result].name), 'playback identifies the fused form');
    equal(changes(record, 'permanent_transformation').map(event => [event.toCardId, event.equipment.instanceId]),
      [[result, assist.instanceId]], 'the chosen assist is consumed in one fusion');
    equal(settlement(record).equipmentConsumptions.find(entry => entry.instanceId === assist.instanceId).reason,
      'fusion', 'settlement disposes once of the original support copy');
    return { record, attacker };
  }
  check('C3 Earth Golem uses Sky Golem as an assist to fuse', () => {
    fixture(h => { fuse(h, 'card_23', 'card_51', 'card_23_1'); h.acknowledge(); });
  });
  check('C3 Sky Golem uses Earth Golem as an assist to fuse', () => {
    fixture(h => { fuse(h, 'card_51', 'card_23', 'card_23_1'); h.acknowledge(); });
  });
  check('C3 Twin Golem uses Beast Golem as an assist to become Titan Golem', () => {
    fixture(h => { fuse(h, 'card_23_1', 'card_6', 'card_6_1'); h.acknowledge(); });
  });

  check('C3 surviving Flame Dragon reverts after combat and settles with printed Dragonling stats', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_18');
      const tile = h.place(1, 'rival', 'card_76_1', { attack: 65, health: 42, maxHealth: 80, status: 'life-ward' });
      const original = tile.creature.instance.instanceId;
      const record = h.invade(attacker);
      const transcript = h.showResult();
      assert(transcript.includes('Flame Dragon permanently changed') && transcript.includes('Life Ward was cleared'), 'playback shows the reversion and cleared status');
      equal([settlement(record).occupant.cardId, tile.creature.instance.instanceId, stats(tile.creature)],
        ['card_76', original, stats(cardsById.card_76)], 'the persistent occupant has the original identity and printed reset');
      h.acknowledge();
    });
  });

  check('C3 an assist destroyed before fusion is consumed as destroyed', () => {
    fixture(h => {
      const attacker = give(h.player, 'card_23');
      const assist = give(h.player, 'card_51');
      h.place(1, 'rival', 'card_204', { health: 75, maxHealth: 75 });
      const record = h.invade(attacker, assist);
      const transcript = h.showResult();
      assert(transcript.includes('destroyed') && transcript.includes('Sky Golem') && !transcript.includes('Golem Fusion'), 'playback shows the equipment conflict only');
      equal(settlement(record).equipmentConsumptions.find(entry => entry.instanceId === assist.instanceId).reason,
        'destroyed', 'the removed assist cannot contribute temporary stats or fuse');
      h.acknowledge();
    });
  });

  check('C3 a generated hand copy can invade after its ordinary deployment discard', () => {
    fixture(h => {
      h.player.crystals = 1000;
      const attacker = give(h.player, 'card_23_1');
      const discard = give(h.player, 'card_19');
      const tile = h.place(1, 'rival', 'card_16');
      const record = h.invade(attacker, null, discard);
      const transcript = h.showResult();
      assert(transcript.includes('Twin Golem') && h.player.spent.includes(discard), 'the selected generated copy and discard are committed');
      equal([tile.owner, settlement(record).occupant.instanceId], ['player', attacker.instanceId], 'the legal generated copy captures in ordinary play');
      h.acknowledge();
    });
  });

  check('C3 a fused survivor returns from a contested landing as a fresh generated hand copy', () => {
    fixture(h => {
      const { record, attacker } = fuse(h, 'card_23', 'card_51', 'card_23_1');
      const returned = settlement(record).returnedCopy;
      assert(returned.cardId === 'card_23_1' && returned.instanceId !== attacker.instanceId && returned.fromInstanceId === attacker.instanceId,
        'settlement returns the generated definition as a fresh match instance');
      assert(h.player.hand.some(card => card.instanceId === returned.instanceId), 'the hand receives that exact fresh copy');
      h.acknowledge();
    });
  });

  check('C3 a temporary form after fusion expires to the new permanent form', () => {
    fixture(h => {
      h.player.statuses = [makeStatus('beast-form', 'card_413', 'player', 'player', h.state)];
      const { record } = fuse(h, 'card_23', 'card_51', 'card_23_1');
      const transcript = h.combat.querySelector('.combat-transcript').textContent;
      assert(transcript.indexOf('Golem Fusion') < transcript.indexOf('Temporary Transformation') && transcript.includes('Thunder Lizard reverted to Twin Golem'),
        'one playback orders fusion, temporary transformation and reversion');
      equal(settlement(record).returnedCopy.cardId, 'card_23_1', 'temporary cleanup retains the committed permanent identity');
      h.acknowledge();
    });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not load the production dialogs (HTTP ${response.status}).`);
  return response.text();
})]).then(([{ cardsById }, html]) => {
  verify(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('Carried transformation smoke uses the production controls.');
}).catch(fail);
