import { createCheckReport } from './check-report.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { copy, select, smokeFixture } from './production-smoke-fixture.js';
import { checkSummon } from './rules.js';

const { check, assert, equal, finish, fail } = createCheckReport();

function verify(cardsById, markup) {
  const fixture = smokeFixture(cardsById, markup, { assert, equal });
  const cast = (h, id, target) => {
    const card = copy(id);
    h.player.hand.push(card);
    h.session.inspectCard(card.instanceId);
    h.get('spells-btn').click();
    h.fit(h.spell);
    if (target) {
      const picker = h.get('spell-target');
      const option = [...picker.options].find(entry => entry.value && target.test(entry.textContent));
      assert(option, `target ${target} is shown (${picker.textContent})`);
      select(picker, option.value);
    }
    const confirm = h.get('spell-confirm');
    assert(!confirm.disabled, `${cardsById[id].name}: ${h.get('spell-note').textContent}`);
    confirm.click();
    h.drainWork();
    assert(h.player.spent.includes(card), `${cardsById[id].name} is committed`);
  };
  const choose = (h, kind, target) => {
    select(h.get('command-kind'), kind);
    const picker = h.get('command-target');
    if (target) {
      const option = [...picker.options].find(entry => entry.value && target.test(entry.textContent));
      assert(option, `target ${target} is shown (${picker.textContent})`);
      select(picker, option.value);
    }
  };
  const command = (h, kind, target) => {
    choose(h, kind, target);
    const confirm = h.get('command-confirm');
    assert(!confirm.disabled, h.get('command-preview').textContent);
    confirm.click();
    h.drainWork();
  };
  const roll = h => {
    assert(!h.get('roll-btn').disabled, 'Roll is available');
    h.get('roll-btn').click();
    h.drainWork();
  };
  const summon = (h, id, discard) => {
    const card = copy(id);
    h.player.hand.push(card);
    h.session.inspectCard(card.instanceId);
    const discardIds = discard ? [discard.instanceId] : undefined;
    const quote = checkSummon(h.state, 'player', card.instanceId, cardsById, discardIds);
    assert(quote.ok, quote.reason);
    assert(h.session.summon(card.instanceId, h.player.position, discardIds, quote), 'the production summon action commits');
    return quote;
  };

  check('Roll 0 resolves the current occupied space once without moving', () => fixture(h => {
    h.player.position = 1;
    h.place(1, 'player', 'card_16');
    cast(h, 'card_388', /Player/i);
    roll(h);
    equal([h.player.position, h.state.lastRoll.value, (h.player.statuses[0] ?? null)], [1, 0, null], 'the same friendly land resolves');
    equal(h.state.log.filter(entry => entry.kind === 'land').length, 1, 'one landing event');
  }));
  check('Waypoint Jump credits the chosen nearest checkpoint and skips Roll', () => fixture(h => {
    h.player.position = 5;
    const balance = h.player.crystals;
    cast(h, 'card_463');
    equal([h.player.position, h.player.checkpoints.A, h.player.crystals], [6, true, balance + 50 - cardsById.card_463.costCrystals], 'checkpoint credits once');
    assert(h.get('roll-btn').disabled, 'no following die roll');
  }));
  check('Reverse Step moves counterclockwise for one roll', () => fixture(h => {
    cast(h, 'card_332', /Player/i);
    roll(h);
    equal([h.player.position, h.player.direction, (h.player.statuses[0] ?? null)], [23, 'clockwise', null], 'the reversing status expires');
  }));
  check('Bolt Tower previews its activation and deals ten Health', () => fixture(h => {
    h.place(1, 'player', 'card_202');
    const target = h.place(3, 'rival', 'card_16');
    h.move();
    h.openCommand(1);
    h.fit(h.command);
    const balance = h.player.crystals;
    command(h, 'activate', /Space 3/i);
    equal([target.creature.health, h.player.crystals, h.state.boardActionUsed], [30, balance - 30, true], 'the command pays and applies damage once');
  }));
  for (const [name, cardId, spell] of [['Lynx', 'card_150'], ['Long March', 'card_16', 'card_457']]) {
    check(`${name} enables a distant vacant movement destination`, () => fixture(h => {
      const origin = h.place(1, 'player', cardId);
      if (spell) {
        cast(h, spell, /Space 1/i);
        roll(h);
      } else h.move();
      h.openCommand(1);
      h.fit(h.command);
      const instance = origin.creature.instance;
      command(h, 'move', /(?:Space | · )13\b/i);
      equal([h.player.position, origin.creature, h.state.territories[13].creature.instance], [1, null, instance], 'the creature moves and the token remains');
      assert(!h.state.territories[13].status, 'the destination has no movement status');
    }));
  }
  check('Brass Owl can activate while Anchor Stone disables Move and Exchange', () => fixture(h => {
    h.place(1, 'player', 'card_10');
    h.place(5, 'rival', 'card_28');
    h.player.hand.push(copy('card_16'));
    h.move();
    h.openCommand(1);
    h.fit(h.command);
    for (const kind of ['move', 'exchange']) {
      choose(h, kind);
      assert(h.get('command-confirm').disabled && /Anchor Stone/i.test(h.get('command-preview').textContent), `${kind} is blocked by Anchor Stone`);
    }
    const balance = h.player.crystals;
    command(h, 'activate', /Player/i);
    equal([h.player.statuses[0].id, h.player.crystals], ['direction-choice', balance - 30], 'the permitted choice status and fee commit');
  }));
  check('Declining Raider Quick action consumes only its extra command', () => fixture(h => {
    h.move();
    summon(h, 'card_62');
    assert(h.state.quickAction, 'Raider grants Quick action');
    assert(h.session.declineQuickAction(), 'the production decline action commits');
    equal([h.state.quickAction, h.state.territories[1].creature.instance.cardId], [null, 'card_62'], 'Raider remains on the land');
    assert(!h.session.declineQuickAction(), 'the choice is gone');
  }));
  check('Free Summons waives Tithe on Snare Beetle and still grants entry Snare', () => fixture(h => {
    h.place(5, 'rival', 'card_26');
    h.place(7, 'rival', 'card_2');
    const discard = copy('card_18');
    h.player.hand.push(discard);
    cast(h, 'card_344');
    roll(h);
    const balance = h.player.crystals;
    const quote = summon(h, 'card_200', discard);
    equal([quote.cost, h.player.crystals, h.state.territories[1].status.id], [0, balance, 'snare'], 'the legal free deployment keeps its entry status');
    assert(h.player.spent.includes(discard), 'the waiver preserves the additional discard');
  }));
  check('Stride Stone bounds a normal die at four through six', () => fixture(h => {
    h.place(5, 'rival', 'card_25');
    h.move();
    equal([h.state.lastRoll.value, h.player.position], [4, 4], 'the minimum normal roll is four');
  }));
  check('Bounty Stone causes draw overflow and the selected discard resumes play', () => fixture(h => {
    h.place(5, 'rival', 'card_8');
    const filler = Array.from({ length: 5 }, () => copy('card_16'));
    const drawn = [copy('card_18'), copy('card_19')];
    h.player.hand.push(...filler);
    h.player.drawPile.push(...drawn);
    cast(h, 'card_479');
    equal(h.player.hand.length, 7, 'two cards drew and overflowed');
    assert(h.state.pendingDiscard, 'the draw pauses for Player discard');
    h.session.inspectCard(filler[0].instanceId);
    assert(h.session.confirmDiscard(filler[0].instanceId, h.state.pendingDiscard.drawId), 'the production discard action commits');
    equal([h.player.hand.length, h.state.pendingDiscard], [6, null], 'the selected discard resumes play');
  }));
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => response.text())]).then(([{ cardsById }, html]) => {
  verify(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('Early production scenarios complete.');
}).catch(fail);
