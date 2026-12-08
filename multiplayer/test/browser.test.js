import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { victoryTarget } from '../../config.js';
import { STARTER_DECK_ID } from '../../profile.js';
import { checkSpell } from '../../rules.js';
import { catalog } from '../catalog.js';
import { commitMovementDice, expectEconomyCredit, expectReward, expectTitleEconomy, profileEconomy,
  openResultPacks, roomNow, useBrowserHarness, useSavedDecks, waitForRoom } from './browser-harness.js';

const harness = useBrowserHarness();
const localActor = { 1: 'player', 2: 'rival' };
const otherActor = actor => actor === 'player' ? 'rival' : 'player';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const lobby = '#multiplayer-lobby[open]';
const tokenSelection = '#setup-token-dialog[open][data-stage="selection"]';
const setupFinal = '#setup-token-dialog[open][data-stage="final"]';
const gameScreen = '#game-screen:not([hidden])';

async function openLobby(client) {
  await client.page.goto(harness.frontendOrigin);
  assert.equal(await client.page.title(), 'Power Crystals');
  assert(await button(client.page, 'Play Match').isVisible());
  await button(client.page, 'Multiplayer').click();
  await client.page.locator(lobby).waitFor();
}

async function createRoom(client) {
  await client.page.locator('#multiplayer-create').click();
  const room = await waitForRoom(client, room => room.seats[0].connected, 'the creator to connect');
  await client.page.waitForFunction(code => document.querySelector('#multiplayer-invite-code').value === code, room.roomCode);
  const code = await client.page.locator('#multiplayer-invite-code').inputValue();
  assert.equal(code, room.roomCode);
  assert.match(code, /^[A-F0-9]{24}$/);
  return code;
}

async function joinRoom(client, code) {
  await client.page.locator('#multiplayer-join-code').fill(code);
  await client.page.locator('#multiplayer-join').click();
}

function board(page) {
  return page.locator('#board .space').evaluateAll(cells => Object.fromEntries(cells.map(cell =>
    [cell.dataset.spaceId, cell.querySelector('.slabel').textContent.split(' · ')[0]])));
}

async function fitsViewport(page, selector) {
  const fits = await page.locator(selector).evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return bounds.left >= -1 && bounds.top >= -1 && bounds.right <= innerWidth + 1 && bounds.bottom <= innerHeight + 1;
  });
  assert(fits, selector + ' should fit the viewport');
}

function setup(client) { return roomNow(client)?.match?.state?.setup; }

async function placeToken(client, token) {
  const { page } = client;
  await page.locator(tokenSelection).waitFor();
  await fitsViewport(page, tokenSelection);
  await page.locator(tokenSelection + ' input[name="setup-token"][value="' + token + '"]').check();
  assert.equal(await page.locator('#setup-token-preview').getAttribute('data-token'), token);
  await page.locator('#setup-confirm-token').click();
}

function finalized(match) {
  return match?.state.setup.status === 'finalized' && match.state.round === 1;
}

async function walletAmounts(page) {
  const rows = await page.locator('#status .wallet-row b').allTextContents();
  return rows.map(value => Number(value.replace(/[^\d]/g, ''))).sort((a, b) => a - b);
}

const victoryTargets = ['3000', '5000', '7000'];
const victoryOptionLabels = ['3,000 C', '5,000 C', '7,000 C'];

async function expectVictoryOptionLabels(picker) {
  assert.deepEqual(await picker.locator('option').allTextContents(), victoryOptionLabels);
  assert.deepEqual(await picker.locator('option').evaluateAll(options => options.map(option => option.value)), victoryTargets);
}

async function expectVictoryInformation(page, target) {
  const formatted = `${Number(target).toLocaleString('en-US')} C`;
  await page.locator('#match-menu-btn').click();
  const menu = page.locator('#match-menu[open]');
  await menu.locator('#menu-status .row').filter({ hasText: 'Victory target' }).filter({ hasText: formatted }).waitFor();
  await button(menu, 'How to Play').click();
  const rules = page.locator('#rules-dialog[open]');
  assert.equal(await rules.locator('#rules-victory-target').textContent(), `${formatted} of Total Power`);
  await button(rules, 'Close').click();
  if (await menu.count()) await page.locator('#match-menu-close').click();
}

test('single-player token setup commits each selectable Total Power target', { timeout: 75_000 }, async t => {
  for (const [index, target] of victoryTargets.entries()) {
    const portrait = index === victoryTargets.length - 1;
    const { page } = await harness.page(t, portrait ? { width: 393, height: 852 } : { width: 1366, height: 768 }, { mobile: portrait });
    await page.goto(harness.frontendOrigin);
    await button(page, 'Play Match').click();
    const picker = page.locator(tokenSelection + ' #setup-victory-target');
    await picker.waitFor();
    await fitsViewport(page, tokenSelection);
    await expectVictoryOptionLabels(picker);
    assert.equal(await picker.inputValue(), '3000');
    if (target !== '3000') await picker.selectOption(target);
    await placeToken({ page }, 'skip');
    await page.locator('#setup-token-dialog[open], #setup-coin-dialog[open], #dice-roll-dialog[open]').waitFor({ state: 'hidden' });
    await expectVictoryInformation(page, target);
  }
});

test('the private room host selects each shared target before the match locks it', { timeout: 75_000 }, async t => {
  const picker = client => client.page.locator(lobby + ' #multiplayer-victory-target');
  const connected = room => room.seats.every(seat => seat.connected);

  for (const target of victoryTargets) {
    const expected = Number(target);
    const host = await harness.page(t, { width: 1366, height: 768 });
    const guest = await harness.page(t, { width: 393, height: 852 }, { mobile: true });
    const clients = [host, guest];
    await Promise.all(clients.map(openLobby));
    const roomCode = await createRoom(host);
    await joinRoom(guest, roomCode);
    await Promise.all(clients.map(client => waitForRoom(client, room => room.roomCode === roomCode && connected(room), 'both setup seats')));
    await Promise.all(clients.map(client => fitsViewport(client.page, lobby)));
    assert(await picker(host).isEnabled());
    assert(await picker(guest).isDisabled());
    await Promise.all(clients.map(async client => {
      await expectVictoryOptionLabels(picker(client));
      assert.equal(await picker(client).inputValue(), '3000');
    }));

    if (target !== '3000') {
      await guest.page.locator('#multiplayer-ready').click();
      await waitForRoom(host, room => room.roomCode === roomCode && room.seats[1].ready, 'the guest ready for the original target');
      await picker(host).selectOption(target);
    }
    await Promise.all(clients.map(async client => {
      await waitForRoom(client, room => room.roomCode === roomCode && room.victoryTarget === expected &&
        room.seats.every(seat => !seat.ready), 'the shared lobby victory target and fresh readiness');
      await client.page.waitForFunction(target => document.querySelector('#multiplayer-victory-target').value === target, target);
    }));

    await host.page.locator('#multiplayer-ready').click();
    await waitForRoom(guest, room => room.roomCode === roomCode && room.seats[0].ready, 'the host ready to play');
    await guest.page.locator('#multiplayer-ready').click();
    const rooms = await Promise.all(clients.map(client => waitForRoom(client, room => room.roomCode === roomCode &&
      room.lifecycle === 'active', 'the match to lock the selected target')));
    assert.equal(rooms[0].match.state.matchId, rooms[1].match.state.matchId);
    for (const room of rooms) {
      assert.equal(room.victoryTarget, expected);
      assert.equal(room.match.state.victoryTarget, expected);
    }

    const placer = rooms[0].match.state.setup.actor === 'player' ? host : guest;
    await placeToken(placer, 'skip');
    await placeToken(placer === host ? guest : host, 'skip');
    await Promise.all(clients.map(async client => {
      await client.page.locator(setupFinal).waitFor();
      await client.page.locator(setupFinal).waitFor({ state: 'hidden' });
      await client.page.locator('#dice-roll-dialog[open]').waitFor({ state: 'hidden' });
      await expectVictoryInformation(client.page, target);
    }));
  }
});

test('independent desktop and portrait profiles launch the same private match through both setup placements',
  { timeout: 75_000 }, async t => {
    const first = await harness.page(t, { width: 1366, height: 768 });
    const second = await harness.page(t, { width: 393, height: 852 }, { mobile: true });
    const third = await harness.page(t, { width: 1100, height: 800 });
    const [firstAlt, secondAlt] = await Promise.all([
      useSavedDecks(first.page, 'Desktop alternate'), useSavedDecks(second.page, 'Portrait alternate'),
    ]);
    await Promise.all([openLobby(first), openLobby(second), openLobby(third)]);
    await Promise.all([fitsViewport(first.page, lobby), fitsViewport(second.page, lobby)]);
    const code = await createRoom(first);
    await joinRoom(second, code);
    const connected = room => room.seats.every(seat => seat.connected);
    await Promise.all([
      waitForRoom(first, connected, 'both seats on the creator lobby'),
      waitForRoom(second, connected, 'both seats on the joined lobby'),
    ]);
    assert.equal(roomNow(second).roomCode, code);
    assert.match(await first.page.locator('#multiplayer-you').textContent(), /Player 1/);
    assert.match(await second.page.locator('#multiplayer-you').textContent(), /Player 2/);
    for (const client of [first, second]) {
      assert.match(await client.page.locator('#multiplayer-opponent').textContent(), /Connected/);
      assert.match(await client.page.locator('#multiplayer-deck-legality').textContent(), /Legal.*50 cards/);
    }

    const fullResponse = third.page.waitForResponse(response => response.url().endsWith('/api/rooms/' + code + '/join'));
    await joinRoom(third, code);
    const blocked = await fullResponse;
    assert.equal(blocked.status(), 409);
    assert.equal((await blocked.json()).code, 'room_full');
    assert.equal(third.snapshots.length, 0);
    assert(connected(roomNow(first)));
    const otherCode = await createRoom(third);
    assert.notEqual(otherCode, code);
    assert(connected(roomNow(first)));

    const alternateRecipe = catalog.decksById.rival_fixed.recipe;
    const starterRecipe = catalog.decksById.starter_fire_earth.recipe;
    const sameRecipe = (left, right) => left && Object.keys(left).length === Object.keys(right).length &&
      Object.entries(left).every(([cardId, count]) => right[cardId] === count);
    const deckPicker = client => client.page.locator('#multiplayer-saved-deck');
    const readyButton = client => client.page.locator('#multiplayer-ready');
    await deckPicker(first).selectOption(firstAlt);
    await waitForRoom(first, room => sameRecipe(room.selectedRecipe, alternateRecipe), 'first seat alternate recipe');
    await readyButton(first).click();
    await waitForRoom(second, room => room.seats[0].ready, 'first seat Ready visible to its opponent');
    await deckPicker(first).selectOption(STARTER_DECK_ID);
    await waitForRoom(first, room => !room.seats[0].ready && sameRecipe(room.selectedRecipe, starterRecipe),
      'deck change to be committed and Ready to clear');
    await deckPicker(second).selectOption(secondAlt);
    await waitForRoom(second, room => sameRecipe(room.selectedRecipe, alternateRecipe), 'second seat independent saved recipe');

    assert.notDeepEqual(roomNow(first).selectedRecipe, roomNow(second).selectedRecipe);
    await readyButton(first).click();
    await waitForRoom(second, room => room.seats[0].ready, 'first seat to reconfirm Ready');
    await readyButton(second).click();

    await Promise.all([first, second].map(client => waitForRoom(client, room => room.lifecycle === 'active' &&
      room.match?.state.setup.status === 'placing-tokens', 'the shared pre-match setup')));
    assert.equal(setup(first).id, setup(second).id);
    assert.deepEqual(setup(first).initialElements, setup(second).initialElements);
    assert.deepEqual(setup(first).placementOrder, [...setup(first).turnOrder].reverse());
    const firstTurn = setup(first).firstParticipant;
    const turnsFirst = firstTurn === localActor[1] ? first : second;
    const placesFirst = turnsFirst === first ? second : first;
    assert.equal(setup(first).actor, otherActor(firstTurn));

    const resolvedCoin = '#setup-coin-dialog[open][data-stage="result"]';
    await Promise.all([first, second].map(client => client.page.locator(resolvedCoin).waitFor()));
    const coinLabels = await Promise.all([turnsFirst, placesFirst].map(client =>
      client.page.locator('#setup-coin-result').textContent()));
    assert.match(coinLabels[0], /You Go First/i);
    assert.match(coinLabels[1], /Opponent Goes First/i);
    await turnsFirst.page.locator('#setup-token-dialog[open][data-stage="waiting"]').waitFor();
    assert.equal(await turnsFirst.page.locator(tokenSelection).count(), 0);
    const openingBoard = await board(placesFirst.page);
    assert.deepEqual([openingBoard[0], openingBoard[6], openingBoard[12], openingBoard[18]], ['BASE', 'CP A', 'EXCHANGE', 'CP B']);
    for (const element of ['FIRE', 'WATER', 'AIR', 'EARTH']) {
      assert.equal(Object.values(openingBoard).filter(text => text === element).length, 5);
    }
    await placeToken(placesFirst, 'd4');
    await waitForRoom(turnsFirst, room => room.match.state.setup.choices.length === 1, 'the first committed token');
    assert.equal(setup(turnsFirst).choices[0].actor, otherActor(firstTurn));
    assert.equal(setup(turnsFirst).choices[0].tokenId, 'd4');
    await placesFirst.page.locator('#setup-token-dialog[open][data-stage="waiting"]').waitFor();
    await placeToken(turnsFirst, 'air');

    for (const client of [first, second]) {
      await waitForRoom(client, room => finalized(room.match), 'the finalized shared setup');
    }
    const finalRooms = [first, second].map(roomNow);
    assert.equal(finalRooms[0].match.state.matchId, finalRooms[1].match.state.matchId);
    assert.equal(finalRooms[0].revision, finalRooms[1].revision);
    assert.deepEqual(setup(first).finalElements, setup(second).finalElements);
    assert.equal(Object.entries(setup(first).finalElements).filter(([id, element]) =>
      element !== setup(first).initialElements[id]).length, 1);
    const expectedWallets = { player: 200, rival: 200 };
    assert.deepEqual(setup(first).startingWallets, expectedWallets);
    assert.deepEqual(setup(second).startingWallets, expectedWallets);
    for (const [index, room] of finalRooms.entries()) {
      const { state } = room.match;
      const actor = localActor[index + 1];
      const rival = otherActor(actor);
      assert.equal(state.activeParticipant, firstTurn);
      assert.equal(state.participants[actor].hand.length, actor === firstTurn ? 5 : 4);
      assert.equal(state.participants[rival].handCount, rival === firstTurn ? 5 : 4);
      assert.deepEqual(state.participants[rival].hand, []);
      for (const side of Object.values(localActor)) {
        assert.deepEqual(state.participants[side].diceBag, finalRooms[0].match.state.participants[side].diceBag);
        assert.deepEqual(state.participants[side].diceBag.dice.map(die => die.sides), side === firstTurn ? [6, 6, 6] : [6, 6, 6, 4]);
      }
    }
    await Promise.all([first, second].map(async client => {
      await client.page.locator(setupFinal).waitFor();
      await fitsViewport(client.page, setupFinal);
      const summaryWallets = (await client.page.locator(setupFinal + ' .setup-wallet span').allTextContents()).sort();
      assert.deepEqual(summaryWallets, ['200 C', '200 C']);
      await client.page.locator('#setup-token-dialog[open]').waitFor({ state: 'hidden' });
      await client.page.locator(gameScreen).waitFor();
      assert.deepEqual(await walletAmounts(client.page), [200, 200]);
    }));
    assert.deepEqual(await board(first.page), await board(second.page));
    await turnsFirst.page.locator('#pass-spells-btn:not([hidden]):not(:disabled)').waitFor();
    const opponentPass = placesFirst.page.locator('#pass-spells-btn');
    assert.equal(await opponentPass.isVisible() && await opponentPass.isEnabled(), false);
  });

const currentGame = client => roomNow(client)?.match;
const resultModal = '#match-result-dialog[open]';

async function waitControl(page, selectors) {
  const matching = await page.waitForFunction(selectors => selectors.find(selector => {
    const control = document.querySelector(selector);
    return control && !control.disabled && control.getClientRects().length > 0;
  }), selectors);
  return matching.jsonValue();
}

async function takeControl(page, selectors) {
  const selector = await waitControl(page, selectors);
  await page.locator(selector).click();
  return selector;
}

async function castEconomicSpell(page, spell) {
  await page.locator('#spells-btn').click();
  await page.locator('#spell-card').selectOption(spell.instanceId);
  if (spell.discard) {
    await page.locator('#spell-dialog .deployment-discards input[value="' + spell.discard.instanceId + '"]').check();
  }
  const targets = page.locator('#spell-target');
  if (await targets.isVisible() && !await targets.inputValue()) {
    const value = await targets.locator('option:not([value=""])').first().getAttribute('value');
    await targets.selectOption(value);
  }
  const confirm = page.locator('#spell-confirm');
  assert(await confirm.isEnabled(), await page.locator('#spell-note').textContent());
  await confirm.click();
}

function economicSpell(state, actor) {
  const { hand, lapsCompleted } = state.participants[actor];
  const preferred = lapsCompleted >= 2 ? ['card_410', 'card_434'] : ['card_434', 'card_410'];
  for (const cardId of preferred) {
    const copy = hand.find(card => card.cardId === cardId);
    if (!copy) continue;
    const quote = checkSpell(state, actor, copy.instanceId, catalog.cardsById);
    if (!quote.ok) continue;
    const options = quote.discardOptions ?? [];
    const discard = options.find(card => card.cardId === 'card_434') ?? options.find(card => card.cardId === 'card_410') ?? options[0];
    if (!quote.awaitingDiscards || discard) return { ...copy, discard };
  }
}

async function improveTerritory(page, spaceId) {
  await page.locator('#turn-commands').click();
  if (await page.locator('#turn-action-picker').isVisible()) {
    await page.locator('#turn-action-site').selectOption(String(spaceId));
    await page.locator('#turn-action-proceed').click();
  }
  await page.locator('#command-kind').selectOption('improve');
  await page.locator('#command-target').selectOption({ label: 'Level 2' });
  await page.locator('#command-confirm').click();
}

async function runBrowserTurn(client, actor, match, observed) {
  const { page } = client;
  const { decision, state } = match;
  const participant = state.participants[actor];
  const hand = participant.hand;
  const spell = economicSpell(state, actor);
  const territory = state.territories[participant.position];
  const creature = hand.find(copy => catalog.cardsById[copy.cardId].kind === 'creature');
  switch (decision.kind) {
    case 'first-spell':
      if (spell) {
        await castEconomicSpell(page, spell);
        return 'first spell';
      }
      await page.locator('#pass-spells-btn').click();
      return 'first pass';
    case 'roll':
      await commitMovementDice(page);
      return 'roll';
    case 'exchange':
      await page.locator('#exchange-pass').click();
      return 'Exchange';
    case 'post-movement': {
      if (spell && !state.postMovementSpellUsed && !state.postMovementPassed) {
        await castEconomicSpell(page, spell);
        return 'late spell';
      }
      if (!state.postMovementPassed && territory) {
        if (!state.turnAllowances?.summon && territory.owner === null && creature && participant.crystals >= catalog.cardsById[creature.cardId].costCrystals) {
          await page.locator('#turn-summon').click();
          if (await page.locator('#summon-card').isVisible()) await page.locator('#summon-card').selectOption(creature.instanceId);
          await page.locator('#summon-cost-confirm').click();
          return 'summon';
        }
        if (!state.turnAllowances?.territory && !observed.has('upgrade') && territory.owner === actor && territory.level === 1 &&
            state.commandSpaces.includes(participant.position) && participant.crystals >= 250) {
          await improveTerritory(page, participant.position);
          return 'upgrade';
        }
      }
      const selector = await takeControl(page, ['#end-btn', '#pass-spells-btn']);
      return selector === '#end-btn' ? 'end turn' : 'late pass';
    }
    case 'landing': {
      const dialog = page.locator('#combat-dialog[open]');
      await dialog.waitFor();
      const invader = dialog.getByLabel('Invading creature', { exact: true });
      const available = invader.locator('option:not(:disabled):not([value=""])');
      if (observed.has('invasion') || !await available.count()) {
        await dialog.getByRole('button', { name: /^(Pay Toll|Continue · No toll)/ }).click();
        return 'toll';
      }
      await invader.selectOption(await available.first().getAttribute('value'));
      await dialog.getByRole('button', { name: 'Invade', exact: true }).click();
      await dialog.getByRole('button', { name: /^Confirm invasion/ }).click();
      return 'invasion';
    }
    case 'equipment': {
      const sword = page.locator('#combat-dialog').getByRole('button', { name: 'Equip Sword', exact: true });
      if (hand.some(copy => copy.cardId === 'card_288') && await sword.count()) {
        await sword.first().click();
        return 'equipment';
      }
      await button(page.locator('#combat-dialog'), 'Pass · 0 C').click();
      return 'equipment pass';
    }
    case 'combat-continue':
      await button(page.locator('#combat-dialog'), 'Continue').click();
      return 'combat Continue';
    case 'discard': {
      const highestCopies = hand.filter(copy => copy.cardId === 'card_434');
      const discarded = highestCopies.length > 1 ? highestCopies[0] : hand.at(-1);
      await page.locator('#turn-discard').click();
      await page.locator('#public-hands[data-owner="' + actor + '"] .hand-card').nth(hand.indexOf(discarded)).click();
      await page.locator('#confirm-discard').click();
      return 'discard';
    }
    case 'liquidation': {
      const select = page.locator('#release-space');
      const value = await select.locator('option:not(:disabled)').first().getAttribute('value');
      await select.selectOption(value);
      await page.locator('#release-confirm').click();
      return 'liquidation';
    }
    case 'end-turn':
      await page.locator('#end-btn').click();
      return 'end turn';
    default: assert.fail('Unexpected decision ' + decision.kind + ' in browser round ' + state.round);
  }
}

async function agreeToRematch(clients, previous) {
  for (const client of clients) {
    await client.page.locator(resultModal + ' #result-restart').click();
    await client.page.locator(lobby).waitFor();
  }
  await clients[0].page.locator('#multiplayer-ready').click();
  await waitForRoom(clients[1], room => room.lifecycle === 'complete' && room.seats[0].ready, 'first rematch vote');
  await clients[1].page.locator('#multiplayer-ready').click();
  const rooms = await Promise.all(clients.map(client => waitForRoom(client, room => room.lifecycle === 'active' &&
    room.match.state.matchId !== previous, 'new shared rematch')));
  assert.equal(rooms[0].match.state.matchId, rooms[1].match.state.matchId);
  assert.equal(rooms[0].match.state.setup.choices.length, 0);
  assert.equal(rooms[1].match.state.setup.choices.length, 0);
  return rooms[0].match.state.matchId;
}

async function exerciseReconnect(clients, expected) {
  const [first, second] = clients;
  await second.context.setOffline(true);
  try {
    const paused = await waitForRoom(first, room => !room.seats[1].connected, 'the opponent to disconnect');
    assert.equal(paused.revision, expected.revision);
    await first.page.locator('#multiplayer-match-status').filter({ hasText: /waiting for opponent/i }).waitFor();
  } finally {
    await second.context.setOffline(false);
  }
  await Promise.all(clients.map(client => waitForRoom(client, room => room.seats.every(seat => seat.connected) &&
    room.match.state.matchId === expected.match.state.matchId, 'the original browser seats to reconnect')));
  for (const client of clients) {
    assert.equal(roomNow(client).revision, expected.revision);
    assert.equal(currentGame(client).decision.id, expected.match.decision.id);
  }
  const seen = second.snapshots.length;
  await second.page.reload();
  await button(second.page, 'Multiplayer').click();
  await second.page.locator('#multiplayer-reconnect').click();
  await waitForRoom(second, room => second.snapshots.length > seen && room.seats.every(seat => seat.connected) &&
    room.match.state.matchId === expected.match.state.matchId, 'the same seat after reload');
  assert.equal(roomNow(second).revision, expected.revision);
  await second.page.locator(gameScreen).waitFor();
}

async function limitMessages(times) {
  const cutoff = Date.now() - 10_000;
  while (times.length && times[0] <= cutoff) times.shift();
  // Leave space for socket authentication and acknowledgements during this test.
  if (times.length >= 26) await delay(Math.max(0, times.shift() + 10_050 - Date.now()));
  times.push(Date.now());
}

test('two production browsers play a complete Base victory, reconnect, rematch, and confirm concession',
  { timeout: 540_000 }, async t => {
    const first = await harness.page(t, { width: 1366, height: 768 });
    const second = await harness.page(t, { width: 393, height: 852 }, { mobile: true });
    const clients = [first, second];
    await Promise.all(clients.map(client => client.page.clock.install()));
    const [ratDeck, swordDeck] = await Promise.all([
      useSavedDecks(first.page, 'Alms and Rats', { card_434: 29, card_410: 14, card_18: 7 }, { emptyPacks: true }),
      useSavedDecks(second.page, 'Alms and Mercenaries', { card_434: 26, card_410: 14, card_16: 8, card_288: 2 }, { emptyPacks: true }),
    ]);
    await Promise.all(clients.map(openLobby));
    const code = await createRoom(first);
    await joinRoom(second, code);
    await Promise.all(clients.map(client => waitForRoom(client, room => room.seats.every(seat => seat.connected), 'both match seats')));

    for (const [client, deckId] of [[first, ratDeck], [second, swordDeck]]) {
      await client.page.locator('#multiplayer-saved-deck').selectOption(deckId);
      await waitForRoom(client, room => room.selectedRecipe?.card_434 > 0, 'the legal match recipe');
      await client.page.locator('#multiplayer-ready').click();
    }
    await waitForRoom(first, room => room.lifecycle === 'active', 'the fresh multiplayer match');
    const firstTurn = setup(first).firstParticipant;
    const placesSecond = firstTurn === 'player' ? first : second;
    const placesFirst = placesSecond === first ? second : first;
    await placeToken(placesFirst, 'skip');
    await placeToken(placesSecond, 'skip');
    await Promise.all(clients.map(async client => {
      await waitForRoom(client, room => finalized(room.match), 'finalized production setup');
      await client.page.locator(setupFinal).waitFor();
      await client.page.locator(setupFinal).waitFor({ state: 'hidden' });
    }));

    const matchId = currentGame(first).state.matchId;
    const originalEconomies = await Promise.all(clients.map(client => profileEconomy(client.page)));
    assert.notEqual(originalEconomies[0].profileId, originalEconomies[1].profileId);
    const observed = new Set();
    const clientFor = { player: first, rival: second };
    const counts = { player: [], rival: [] };
    let reconnected = false;
    let actions = 0;
    while (!currentGame(first).state.matchResult) {
      const previous = roomNow(first);
      const decision = previous.match.decision;
      assert(decision, 'the room must reach a decision');
      assert(actions++ < 1200, 'the browser match must finish its action budget');
      if (!reconnected && previous.match.state.round >= 3 && decision.kind === 'first-spell') {
        await exerciseReconnect(clients, previous);
        reconnected = true;
      }
      const actor = decision.actor ?? decision.actors[0];
      const client = clientFor[actor];
      await limitMessages(counts[actor]);
      try {
        observed.add(await runBrowserTurn(client, actor, currentGame(client), observed));
      } catch (error) {
        t.diagnostic('Round ' + previous.match.state.round + ', ' + actor + ' ' + decision.kind + ' at action ' + actions);
        throw error;
      }
      await Promise.all(clients.map(client => waitForRoom(client, room => room.match.state.matchId === matchId &&
        room.revision === previous.revision + 1, 'commit from ' + decision.kind + ' in round ' + previous.match.state.round)));
      assert.deepEqual(client.messages, [], 'a browser command should be accepted');
      const presentation = currentGame(first).state.presentation;
      if (presentation && presentation.id !== previous.match.state.presentation?.id) {
        await Promise.all(clients.map(client => client.page.clock.runFor(1500)));
      }
    }

    const { state } = currentGame(first);
    const result = state.matchResult;
    assert.equal(result.reason, 'base-victory');
    assert.equal(state.participants[result.winner].position, 0);
    assert(result.participants[result.winner].totalPower >= victoryTarget(state));
    assert.deepEqual(currentGame(second).state.matchResult, result);
    t.diagnostic(actions + ' UI actions, normal Base victory in round ' + result.finalRound + '; ' + [...observed].join(', '));
    assert(reconnected);
    // The focused gameplay fixtures cover summoning. Its availability here depends on draws and landings.
    for (const action of ['first spell', 'late spell', 'roll', 'end turn']) assert(observed.has(action), action);
    const rewards = clients.map((_, index) => {
      const participantId = localActor[index + 1];
      const won = result.winner === participantId;
      const { totalPower: finalTotalPower } = result.participants[participantId];
      return { matchId, participantId, reason: result.reason, finalTotalPower, cr: Math.floor(finalTotalPower / 100),
        outcome: won ? 'victory' : 'defeat', packCount: Number(won) };
    });
    await Promise.all(clients.map((client, index) => expectReward(client.page, rewards[index])));
    const rewardedEconomies = await Promise.all(clients.map(client => profileEconomy(client.page)));
    for (const [index, reward] of rewards.entries()) {
      expectEconomyCredit(originalEconomies[index], rewardedEconomies[index], reward);
    }
    const winner = clientFor[result.winner];
    const loser = clientFor[otherActor(result.winner)];
    assert.equal(await winner.page.locator('#match-result-title').textContent(), 'Victory');
    assert.equal(await loser.page.locator('#match-result-title').textContent(), 'Defeat');
    for (const [index, client] of clients.entries()) {
      const packs = await openResultPacks(client.page, rewardedEconomies[index]);
      await packs.getByRole('button', { name: 'Back to Results' }).click();
      await openResultPacks(client.page, rewardedEconomies[index]);
      await packs.getByRole('button', { name: 'Back to Results' }).click();
      await client.page.locator('#result-title-btn').click();
      await expectTitleEconomy(client.page, rewardedEconomies[index]);
      if (client === loser) {
        await client.page.reload();
        await expectTitleEconomy(client.page, rewardedEconomies[index]);
      }
      await button(client.page, 'Multiplayer').click();
      await client.page.locator('#multiplayer-reconnect').click();
      await expectReward(client.page, { ...rewards[index], replay: true });
      assert.deepEqual(await profileEconomy(client.page), rewardedEconomies[index]);
    }
    const rematchId = await agreeToRematch(clients, matchId);
    const rematchFirstActor = setup(first).firstParticipant;
    const rematchLast = clientFor[rematchFirstActor];
    const rematchFirst = clientFor[otherActor(rematchFirstActor)];
    await placeToken(rematchFirst, 'skip');
    await placeToken(rematchLast, 'skip');
    await Promise.all(clients.map(async client => {
      await waitForRoom(client, room => room.match.state.matchId === rematchId && finalized(room.match), 'fresh rematch opening hands');
      await client.page.locator(setupFinal).waitFor();
      await client.page.locator(setupFinal).waitFor({ state: 'hidden' });
    }));
    await rematchFirst.page.locator('#match-menu-btn').click();
    await rematchFirst.page.locator('#concede-btn').click();
    await rematchFirst.page.locator('#concede-cancel').click();
    assert.equal(currentGame(rematchFirst).state.matchResult, null);
    await rematchFirst.page.locator('#concede-btn').click();
    await rematchFirst.page.locator('#concede-confirm').click();
    await Promise.all(clients.map(client => waitForRoom(client, room => room.lifecycle === 'complete' &&
      room.match.state.matchResult?.reason === 'concession', 'confirmed rematch concession')));
    assert.equal(currentGame(rematchFirst).state.matchResult.winner, rematchFirstActor);
    await Promise.all(clients.map(client => client.page.locator(resultModal).waitFor()));
    for (const client of clients) assert.equal(await client.page.locator('#reward-dialog[open]').count(), 0);
    assert.deepEqual(await Promise.all(clients.map(client => profileEconomy(client.page))), rewardedEconomies);
  });
