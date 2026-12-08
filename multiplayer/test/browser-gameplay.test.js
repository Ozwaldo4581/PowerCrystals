import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PRIVATE_PILE_LIMIT } from '../../direct-hand-effects.js';
import { commitMovementDice, expectEconomyCredit, expectReward, expectTitleEconomy, failNextRewardWrite, profileEconomy,
  roomNow, useBrowserHarness, useSavedDecks, waitForCondition, waitForRoom } from './browser-harness.js';

const fixtureToken = randomUUID();
const harness = useBrowserHarness({ workerEntry: './test/browser-fixture-worker.js',
  workerVars: { BROWSER_FIXTURE_TOKEN: fixtureToken }, reuseOrigin: false });
const connected = room => room.seats.every(seat => seat.connected);
const spellDialog = '#spell-dialog[open]';
const combatDialog = '#combat-dialog[open]';
const setupDialog = '#setup-token-dialog[open]';

async function openLobby(client) {
  await client.page.goto(harness.frontendOrigin);
  await client.page.getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await client.page.locator('#multiplayer-lobby[open]').waitFor();
}

async function startMatch(t, { beforePlayer, beforeRival, setupTokens = ['skip', 'skip'] } = {}) {
  const player = await harness.page(t, { width: 1366, height: 768 });
  const rival = await harness.page(t, { width: 393, height: 852 }, { mobile: true });
  await Promise.all([beforePlayer?.(player), beforeRival?.(rival)]);
  const secondDeck = await useSavedDecks(rival.page, 'Independent saved deck');
  const clients = { player, rival };
  for (const client of Object.values(clients)) {
    client.commands = [];
    client.page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
      const message = JSON.parse(payload.toString());
      if (message.type === 'action') client.commands.push(message);
    }));
  }
  await Promise.all([openLobby(player), openLobby(rival)]);
  await player.page.locator('#multiplayer-create').click();
  const { roomCode } = await waitForRoom(player, room => room.seats[0].connected, 'room creation');
  await rival.page.locator('#multiplayer-join-code').fill(roomCode);
  await rival.page.locator('#multiplayer-join').click();
  await waitForRoom(rival, connected, 'both connected');
  await rival.page.locator('#multiplayer-saved-deck').selectOption(secondDeck);
  await waitForRoom(rival, room => room.seats[1].hasDeck, 'the second deck');
  await player.page.locator('#multiplayer-ready').click();
  await waitForRoom(rival, room => room.seats[0].ready, 'the first ready seat');
  await rival.page.locator('#multiplayer-ready').click();
  for (let index = 0; index < 2; index++) {
    const room = await waitForRoom(player, candidate => candidate.match?.decision.kind === 'setup-token' &&
      candidate.match.state.setup.choices.length === index, `setup placement ${index + 1}`);
    const { page } = clients[room.match.decision.actor];
    await page.locator(`${setupDialog}[data-stage="selection"] input[value="${setupTokens[index]}"]`).check();
    await page.locator('#setup-confirm-token').click();
  }
  await Promise.all(Object.values(clients).map(async client => {
    await waitForRoom(client, room => room.match?.state.setup.status === 'finalized', 'completed setup');
    await client.page.locator(setupDialog).waitFor({ state: 'hidden' });
    await client.page.locator('#dice-roll-dialog[open][data-mode="bag"]').waitFor({ state: 'hidden' });
  }));
  return { ...clients, roomCode };
}

async function prepare(workflow, match) {
  const response = await fetch(`${harness.workerOrigin}/__browser_fixture/${match.roomCode}/${workflow}`, {
    method: 'POST', headers: { 'x-browser-fixture': fixtureToken },
  });
  assert.equal(response.status, 200, await response.clone().text());
  const { revision } = await response.json();
  const rooms = await Promise.all([match.player, match.rival].map(client =>
    waitForRoom(client, room => room.revision === revision, 'the focused local match position')));
  return rooms[0];
}

async function selectMatching(locator, label) {
  const option = locator.locator('option:not([disabled])').filter({ hasText: label });
  await option.first().waitFor({ state: 'attached' });
  assert.equal(await option.count(), 1, `Exactly one option should match ${label}`);
  await locator.selectOption(await option.getAttribute('value'));
}

async function cast(page, spell, target) {
  await page.locator('#spells-btn').click();
  await selectMatching(page.locator(`${spellDialog} #spell-card`), spell);
  const targets = page.locator(`${spellDialog} #spell-target`);
  if (await targets.locator('option:not([value=""])').count() > 1) await selectMatching(targets, target);
  await page.locator(`${spellDialog} #spell-confirm`).click();
}

async function resumeAfterReload(client, before) {
  const snapshotCount = client.snapshots.length;
  await client.page.reload();
  await client.page.getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await client.page.locator('#multiplayer-reconnect').click();
  const room = await waitForRoom(client, room => client.snapshots.length > snapshotCount && connected(room), 'both authenticated seats after reload');
  assert.equal(room.revision, before.revision);
  assert.equal(room.match.state.matchId, before.match.state.matchId);
  assert.equal(room.match.decision.id, before.match.decision.id);
  return room;
}

test('creature exchange presents the outgoing public card once for each seat', { timeout: 75_000 }, async t => {
  async function countExchangeOpenings({ page }) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      window.exchangeOpenings = 0;
      document.addEventListener('DOMContentLoaded', () => {
        new MutationObserver(records => {
          for (const { target } of records) {
            if (target.matches('.summon-dialog[data-action="creature-exchange"][open]')) window.exchangeOpenings++;
          }
        }).observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
      });
    });
  }

  const match = await startMatch(t, { beforePlayer: countExchangeOpenings, beforeRival: countExchangeOpenings });
  const { player, rival } = match;
  const initial = await prepare('creature-exchange', match);
  const oldCard = initial.match.state.territories[3].creature.instance;
  const { hand } = initial.match.state.participants.player;
  const [newCard, privateCard] = hand;
  const command = '#territory-dialog[open]';
  const playback = '.summon-dialog[data-action="creature-exchange"][open]';
  const cell = 'button[data-space-id="3"] .cell-creature';
  const beforeCommands = player.commands.length;
  const beforeWallet = initial.match.state.participants.player.crystals;
  async function preview() {
    await player.page.locator('#turn-commands').click();
    await player.page.locator(command + ' #command-kind').selectOption('exchange');
    await selectMatching(player.page.locator(command + ' #command-target'), /Skeleton Guard/);
  }

  await preview();
  await player.page.locator(command + ' #command-cancel').click();
  assert.equal(player.commands.length, beforeCommands);
  assert.equal(roomNow(player).revision, initial.revision);
  assert.equal(await player.page.locator(cell).textContent(), 'Mercenary');
  assert.equal(await player.page.locator(playback).count(), 0);
  assert(await rival.page.locator('#turn-commands').isDisabled());

  await preview();
  await player.page.locator(command + ' #command-confirm').evaluate(button => { button.click(); button.click(); });
  const exchanged = await waitForRoom(player, room => room.match.state.presentation?.type === 'creature-exchange', 'committed creature exchange');
  const publicExchange = await waitForRoom(rival, room => room.revision === exchanged.revision, 'the opponent’s exchange');
  assert.equal(player.commands.length, beforeCommands + 1);
  assert.deepEqual(publicExchange.match.state.presentation, exchanged.match.state.presentation);
  assert.deepEqual(exchanged.match.state.presentation.card, oldCard);
  for (const snapshot of [exchanged, publicExchange]) {
    assert.deepEqual(snapshot.match.state.territories[3].creature.instance, newCard);
    assert.equal(snapshot.match.state.participants.player.crystals, beforeWallet - 30);
  }
  assert(exchanged.match.state.participants.player.hand.some(card => card.instanceId === oldCard.instanceId));
  assert.deepEqual(publicExchange.match.state.participants.player.hand, []);
  assert(!JSON.stringify(publicExchange).includes(privateCard.instanceId));
  await Promise.all([player, rival].map(async client => {
    await client.page.locator(playback + ' .hand-name').filter({ hasText: 'Mercenary' }).waitFor();
    assert.equal(await client.page.locator(cell).textContent(), 'Mercenary');
    await client.page.locator(playback).waitFor({ state: 'hidden' });
    assert.equal(await client.page.locator(cell).textContent(), 'Skeleton Guard');
    assert.equal(await client.page.evaluate(() => window.exchangeOpenings), 1);
  }));

  const recovered = await resumeAfterReload(rival, publicExchange);
  assert.deepEqual(recovered.match.state.presentation, exchanged.match.state.presentation);
  await rival.page.locator(cell).filter({ hasText: /^Skeleton Guard$/ }).waitFor();
  assert.equal(await rival.page.locator(playback).count(), 0);
  assert.equal(await rival.page.evaluate(() => window.exchangeOpenings), 0);
  assert.deepEqual(player.messages, []);
  assert.deepEqual(rival.messages, []);
});

test('the sole human Pass or End Turn uses one deadline across re-render, disconnect and reload', { timeout: 75_000 }, async t => {
  const match = await startMatch(t, { beforePlayer: ({ page }) => page.addInitScript(() => {
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (message) {
      if (window.holdCountdownEnd && JSON.parse(message).action?.type === 'end-turn') {
        window.holdCountdownEnd = false;
        window.releaseCountdownEnd = () => send.call(this, message);
        return;
      }
      return send.call(this, message);
    };
  }) });
  const { player, rival } = match;
  const { page } = player;
  const clock = page.clock;
  await clock.install({ time: new Date('2027-07-01T00:00:00Z') });
  await clock.pauseAt(new Date('2027-07-01T00:00:05Z'));
  const pass = page.locator('#pass-spells-btn');
  const passTimer = pass.locator('.turn-countdown');
  const endTimer = page.locator('#end-btn .turn-countdown');

  const attachment = await prepare('countdown-attachment', match);
  assert.equal(attachment.match.decision.kind, 'post-movement');
  assert(await page.locator('#turn-equip').isEnabled());
  assert(await pass.isEnabled());
  assert(!await passTimer.isVisible());
  assert(!await endTimer.isVisible());
  await clock.runFor(12_000);
  assert.equal(roomNow(player).revision, attachment.revision, 'a hand attachment is a legal alternative');

  const first = await prepare('countdown-pass', match);
  const opponentCommandsBefore = rival.commands.length;
  await passTimer.filter({ hasText: /^10s$/ }).waitFor();
  assert(!await rival.page.locator('#pass-spells-btn .turn-countdown').isVisible());
  await clock.runFor(7100);
  await page.locator('button[data-space-id="3"]').click();
  assert.equal(await passTimer.textContent(), '3s');
  await rival.context.setOffline(true);
  try {
    await waitForRoom(player, room => room.revision === first.revision && !room.seats[1].connected, 'countdown pause');
    await passTimer.waitFor({ state: 'hidden' });
    await clock.runFor(20_000);
    assert.equal(roomNow(player).revision, first.revision);
  } finally {
    await rival.context.setOffline(false);
  }
  await waitForRoom(player, room => room.revision === first.revision && connected(room), 'countdown resume');
  await passTimer.filter({ hasText: /^3s$/ }).waitFor();
  await resumeAfterReload(player, first);
  await passTimer.filter({ hasText: /^3s$/ }).waitFor();

  await clock.runFor(2850);
  assert.equal(await passTimer.textContent(), '1s');
  const commandsBefore = player.commands.length;
  await pass.evaluate(button => { button.click(); button.click(); });
  const movedOn = await waitForRoom(player, room => room.match?.decision?.kind === 'roll', 'manual Pass before expiry');
  assert.equal(movedOn.revision, first.revision + 1);
  assert.deepEqual(player.commands.slice(commandsBefore).map(message => message.action.type), ['pass-spell']);
  assert.equal(rival.commands.length, opponentCommandsBefore, 'only the acting seat submits a turn command');

  const end = await prepare('countdown-end', match);
  await endTimer.filter({ hasText: /^10s$/ }).waitFor();
  await clock.runFor(75);
  assert.equal(roomNow(player).revision, end.revision, 'the previous Pass expiry is stale');
  await clock.runFor(9925);
  const advanced = await waitForRoom(player, room => room.match?.state.activeParticipant === 'rival', 'automatic End Turn');
  const observer = await waitForRoom(rival, room => room.revision === advanced.revision, 'both seats agree on the countdown outcome');
  assert.equal(advanced.revision, end.revision + 1);
  assert.equal(observer.match.decision.id, advanced.match.decision.id);
  assert.deepEqual(player.commands.slice(commandsBefore).map(message => message.action.type), ['pass-spell', 'end-turn']);

  const retry = await prepare('countdown-end', match);
  await endTimer.filter({ hasText: /^10s$/ }).waitFor();
  await page.evaluate(() => { window.holdCountdownEnd = true; });
  await clock.runFor(10_000);
  assert.equal(await page.evaluate(() => typeof window.releaseCountdownEnd), 'function');
  await rival.context.setOffline(true);
  try {
    await waitForRoom(player, room => !room.seats[1].connected, 'peer disconnect before the in-flight expiry reaches the room');
    await page.evaluate(() => window.releaseCountdownEnd());
    await waitForCondition(() => player.messages.includes('paused'), 'the room to reject the in-flight expiry');
    assert.equal(roomNow(player).revision, retry.revision);
  } finally {
    await rival.context.setOffline(false);
  }
  await waitForRoom(player, room => connected(room) && room.revision === retry.revision, 'the same End Turn decision after rejection');
  const beforeRetry = player.commands.length;
  await clock.runFor(15_000);
  assert.equal(player.commands.length, beforeRetry, 'reconnect cannot replay a rejected expiry');
  await page.locator('#end-btn').click();
  const retried = await waitForRoom(rival, room => room.revision === retry.revision + 1, 'the same End Turn decided by manual retry');
  assert.equal(retried.match.state.activeParticipant, 'rival');
  assert.deepEqual(player.commands.slice(beforeRetry).map(message => message.action.type), ['end-turn']);
});

test('both seats see dice identities and faces through cancel, reconnect, ordered selection and refill', { timeout: 75_000 }, async t => {
  const match = await startMatch(t);
  const { player, rival } = match;
  const before = await prepare('dice-bag-choice', match);
  assert.equal(before.match.decision.actor, 'rival');
  assert.equal(before.match.decision.kind, 'roll');
  const bag = before.match.state.participants.rival.diceBag.dice;
  const faces = client => client.page.locator('#status [data-participant="rival"] .public-die');
  const selection = '#dice-roll-dialog[open][data-mode="selection"][data-stage="result"]';
  const picker = rival.page.locator(selection);
  const observedFaces = client => faces(client).evaluateAll(squares => squares.map(square =>
    [square.dataset.dieId, Number(square.textContent), square.hasAttribute('data-temporary')]));
  const expectedFaces = bag.map(die => [die.id, die.value, die.temporary]);
  assert.deepEqual(await observedFaces(player), expectedFaces);
  assert.deepEqual(await observedFaces(rival), expectedFaces);
  for (const client of [player, rival]) assert.equal(await client.page.locator('#status button.public-die').count(), 0);
  assert.equal(await player.page.locator('#roll-btn').isEnabled(), false);

  const priorCommandCount = rival.commands.length;
  await rival.page.locator('#roll-btn').press('Enter');
  await picker.waitFor();
  await picker.locator('button.dice-face').nth(1).press('Enter');
  assert.equal(await picker.locator('[aria-pressed="true"]').getAttribute('data-die-id'), bag[1].id);
  await picker.locator('[data-cancel-dice]').click();
  assert.deepEqual(await observedFaces(rival), expectedFaces);
  assert.equal(roomNow(rival).revision, before.revision);
  assert.equal(rival.commands.length, priorCommandCount);
  await rival.page.locator('#roll-btn').click();
  await picker.waitFor();
  await picker.locator('button.dice-face').nth(0).click();

  await resumeAfterReload(rival, before);
  assert.deepEqual(await observedFaces(rival), expectedFaces);
  assert.deepEqual(await observedFaces(player), expectedFaces);
  assert.equal(await picker.count(), 0);
  await rival.page.locator('#roll-btn').click();
  await picker.locator('button.dice-face').nth(2).click();
  await picker.locator(`[data-die-id="${bag[0].id}"]`).press('Space');
  assert.deepEqual(await picker.locator('[aria-pressed="true"]').evaluateAll(squares => squares.map(square =>
    [square.dataset.dieId, Number(square.dataset.order)])), [[bag[0].id, 2], [bag[2].id, 1]]);
  await picker.locator('#commit-dice-btn').click();
  const after = await Promise.all([player, rival].map(client => waitForRoom(client, room =>
    room.match.state.lastRoll?.selectedDice?.length === 2, 'the two-die commitment')));
  for (const { match: { state } } of after) {
    assert.deepEqual(state.lastRoll.selectedDice, [bag[2], bag[0]]);
    assert.deepEqual(state.participants.rival.diceBag.dice, [bag[1]]);
    assert.equal(state.participants.rival.position, 11);
  }

  await Promise.all([player, rival].map(client => client.page.emulateMedia({ reducedMotion: 'no-preference' })));
  await prepare('dice-bag-refill', match);
  const tray = rival.page.locator('#status [data-participant="rival"] .participant-dice');
  await tray.getByText('Dice bag empty').waitFor();
  await rival.page.locator('#pass-spells-btn').click();
  const bagRoll = client => client.page.locator('#dice-roll-dialog[open][data-mode="bag"][data-participant="rival"]');
  await Promise.all([player, rival].map(async client => {
    const rolling = bagRoll(client).and(client.page.locator('[data-stage="rolling"]'));
    await rolling.waitFor();
    const dimensions = await rolling.locator('.dice-face').evaluateAll(dice => dice.map(die => [die.offsetWidth, die.offsetHeight]));
    assert.deepEqual(dimensions, [[86, 86], [86, 86], [86, 86]]);
    assert.deepEqual(await observedFaces(client), [], 'committed faces stay hidden from the panel until the dice settle');
    assert.equal(await faces(client).evaluateAll(dice => dice.flatMap(die => die.getAnimations({ subtree: true })).length), 0);
  }));
  const refilled = await waitForRoom(rival, room => room.match.decision?.kind === 'roll', 'the committed refill');
  await Promise.all([player, rival].map(client => bagRoll(client).and(client.page.locator('[data-stage="result"]')).waitFor()));
  const refillFaces = refilled.match.state.participants.rival.diceBag.dice.map(die => [die.id, die.value, die.temporary]);
  assert.deepEqual(await observedFaces(rival), refillFaces);
  assert.deepEqual(await observedFaces(player), refillFaces);
  await rival.page.locator('#roll-btn').click();
  assert.equal(await picker.locator('button.dice-face').count(), refillFaces.length);
  assert.equal(await player.page.locator(selection).count(), 0);
  assert.equal(await picker.evaluate(dialog => dialog.getAnimations({ subtree: true }).length), 0);
  await picker.locator('[data-cancel-dice]').click();
});

test('production spell windows, same-turn Quick Action activation and private Fate Cut survive a browser refresh', { timeout: 75_000 }, async t => {
  const match = await startMatch(t);
  const { player, rival } = match;
  const first = await prepare('spell-quick-pile', match);
  assert.equal(first.match.decision.kind, 'first-spell');
  for (const client of [player, rival]) {
    const localPanel = client.page.locator('#status [data-perspective="local"]');
    assert(await localPanel.locator('.wallet-row').isVisible());
    assert(await localPanel.locator('.power-row').isVisible());
  }
  await rival.page.locator('#status [data-perspective="opponent"] .participant-select').click();
  await rival.page.locator('#public-hands[data-owner="player"] .hand-count').filter({ hasText: /3 in hand/ }).waitFor();
  assert.equal(await rival.page.locator('#public-hands .hand-card').count(), 0);

  await cast(player.page, /\bRoll 1\b/, /You|Player 1/);
  const beforeRoll = await waitForRoom(player, room => room.match?.decision?.kind === 'roll', 'the first spell commit');
  assert(beforeRoll.match.state.participants.player.statuses.some(status => status.id === 'roll-one'));
  await player.page.locator('#status [data-perspective="local"] .participant-details').click();
  await player.page.locator('#participant-dialog[open] #participant-info').filter({ hasText: /Roll 1/ }).waitFor();
  await player.page.locator('#participant-close').click();
  const die = beforeRoll.match.state.participants.player.diceBag.dice[0];
  await commitMovementDice(player.page, [die.id]);
  const afterRoll = await waitForRoom(player, room => room.match?.decision?.kind === 'post-movement', 'the post-movement actions');
  assert.equal(afterRoll.match.state.lastRoll.value, 1);
  assert.deepEqual(afterRoll.match.state.lastRoll.selectedDice, [die]);
  assert.equal(afterRoll.match.state.participants.player.position, 1);

  await player.page.locator('#turn-summon').click();
  await player.page.locator('#summon-cost-confirm').click();
  const summoned = await waitForRoom(player, room => room.match?.state.territories[1].creature?.instance.cardId === 'card_10', 'Brass Owl summon');
  assert.equal(summoned.match.decision.kind, 'post-movement');
  assert.equal(summoned.match.state.territories[1].creature.readiness, undefined);
  assert.equal(summoned.match.state.quickAction, undefined);
  assert.equal(summoned.match.state.turnAllowances.territory, false);
  for (const button of ['#quick-command-btn', '#decline-quick-btn']) assert(await player.page.locator(button).isHidden());
  await player.page.locator('#turn-commands').click();
  assert.match(await player.page.locator('#territory-title').textContent(), /Space 1/);
  await player.page.locator('#command-kind').selectOption('activate');
  await selectMatching(player.page.locator('#command-target'), /You|Player 1/);
  assert.match(await player.page.locator('#command-preview .printed-text').textContent(), /^Quick Action \/ Activated ability \(30 C\):/);
  await player.page.locator('#command-confirm').click();
  const activated = await waitForRoom(rival, room => room.match?.state.participants.player.statuses.some(status => status.id === 'direction-choice'),
    'the shared direction-choice status');
  assert.equal(activated.match.state.turnAllowances.territory, true);
  assert.equal(activated.match.state.participants.player.crystals, summoned.match.state.participants.player.crystals - 30);

  await cast(player.page, /Fate Cut/, /Opponent|Player 2/);
  const choice = await waitForRoom(player, room => room.match?.decision?.kind === 'private-pile', 'the late spell’s private choice');
  const privateCopies = choice.match.decision.privatePile.cards.map(card => card.instanceId);
  assert.equal(privateCopies.length, PRIVATE_PILE_LIMIT);
  const opponent = await waitForRoom(rival, room => room.revision === choice.revision, 'the opponent’s matching revision');
  assert.equal(opponent.match.decision.privatePile, undefined);
  assert(privateCopies.every(id => !JSON.stringify(opponent).includes(id)));
  assert.equal(await rival.page.locator('#spell-pile-options button').count(), 0);
  const recovered = await resumeAfterReload(player, choice);
  assert.deepEqual(recovered.match.decision.privatePile.cards, choice.match.decision.privatePile.cards);
  const options = player.page.locator(`${spellDialog} #spell-pile-options button`);
  await options.first().waitFor();
  assert.equal(await options.count(), PRIVATE_PILE_LIMIT);
  await options.first().click();
  await player.page.locator('#spell-pile-confirm').click();
  const resolved = await waitForRoom(player, room => room.revision > recovered.revision && room.match?.decision?.kind !== 'private-pile',
    'the restored choice to commit');
  assert.equal(resolved.match.state.participants.rival.drawCount, PRIVATE_PILE_LIMIT);
  assert.equal(resolved.match.state.territories[1].creature.instance.cardId, 'card_10');
  assert(!JSON.stringify(resolved).includes('outside-inspection'));
});

test('normal summon controls preserve spent Territory and ordinary summoning sickness', { timeout: 75_000 }, async t => {
  await t.test('Quick Action leaves spent Territory spent', async t => {
    const match = await startMatch(t);
    const { page } = match.player;
    await prepare('spent-territory-before-quick-summon', match);
    await page.locator('#turn-commands').click();
    await page.locator('#command-confirm').click();
    await waitForRoom(match.player, room => room.match?.state.territories[2].level === 2, 'the spent Territory allowance');
    await page.locator('#turn-summon').click();
    await page.locator('#summon-cost-confirm').click();
    const summoned = await waitForRoom(match.player, room => room.match?.state.territories[1].creature?.instance.cardId === 'card_10', 'Brass Owl summon');
    assert.equal(summoned.match.state.territories[1].creature.readiness, undefined);
    assert.equal(summoned.match.state.turnAllowances.territory, true);
    assert(await page.locator('#turn-commands').isDisabled());
    assert(await page.locator('#decline-quick-btn').isHidden());
  });
  await t.test('ordinary creature stays sick despite Remote command', async t => {
    const match = await startMatch(t);
    const { page } = match.player;
    await prepare('ordinary-summoning-sickness', match);
    await page.locator('#turn-summon').click();
    await page.locator('#summon-cost-confirm').click();
    const summoned = await waitForRoom(match.player, room => room.match?.state.territories[1].creature?.instance.cardId === 'card_202', 'Bolt Tower summon');
    assert.equal(summoned.match.state.territories[1].creature.readiness.controller, 'player');
    assert.equal(summoned.match.state.turnAllowances.territory, false);
    await page.locator('#turn-commands').click();
    assert(await page.locator('#command-kind option[value="activate"]').isDisabled());
    assert(await page.locator('#command-kind option[value="move"]').isDisabled());
    await page.locator('#command-cancel').click();
    assert(await page.locator('#decline-quick-btn').isHidden());
  });
});

test('two human combat choices, off-turn discard and both Continue clicks survive network interruption', { timeout: 75_000 }, async t => {
  const match = await startMatch(t);
  const { player, rival } = match;
  const first = await prepare('oracle-combat', match);
  assert.equal(first.match.decision.kind, 'landing');
  await rival.page.locator('#match-menu-btn').click();
  await rival.page.locator('#match-menu[open]').waitFor();

  await selectMatching(player.page.locator(combatDialog).getByLabel('Invading creature'), /Rakshasa/);
  await player.page.locator(combatDialog).getByRole('button', { name: 'Invade', exact: true }).click();
  await player.page.locator(combatDialog).getByRole('button', { name: /^Confirm invasion/ }).click();
  await player.page.locator(combatDialog).getByRole('button', { name: 'Equip Tithe Pike', exact: true }).click();
  const defense = await waitForRoom(rival, room => room.match?.decision?.kind === 'equipment' && room.match.decision.actor === 'rival',
    'the mobile defender’s equipment choice');
  assert.deepEqual(defense.match.state.participants.player.hand, []);
  assert.equal(defense.match.state.participants.player.handCount, first.match.state.participants.player.hand.length - 1);
  assert(!JSON.stringify(defense).includes('tithe-pike'));
  assert(!JSON.stringify(defense).includes('equipmentCommitments'));
  assert.equal(await rival.page.locator(combatDialog).count(), 0, 'the new decision must wait for the read-only menu to close');
  await rival.page.locator('#match-menu-close').click();
  await rival.page.locator(combatDialog).getByRole('button', { name: 'Pass · 0 C', exact: true }).waitFor();

  await rival.context.setOffline(true);
  await waitForRoom(player, room => room.revision === defense.revision && !room.seats[1].connected, 'the defender’s lost network');
  await player.page.locator('#multiplayer-match-status').filter({ hasText: /Waiting for opponent/i }).waitFor();
  await rival.context.setOffline(false);
  await waitForRoom(player, room => room.revision === defense.revision && connected(room), 'the restored defense decision');
  await rival.page.locator(combatDialog).getByRole('button', { name: 'Pass · 0 C', exact: true }).click();

  const discard = await waitForRoom(rival, room => room.match?.decision?.kind === 'discard', 'Oracle’s off-turn overflow');
  assert.equal(discard.match.state.activeParticipant, 'player');
  assert.equal(discard.match.decision.actor, 'rival');
  assert.equal(discard.match.state.participants.rival.hand.length, 7);
  assert(!(await player.page.locator('#turn-discard').isVisible()));
  await rival.page.locator('#turn-discard').click();
  await rival.page.locator('#public-hands').getByRole('button', { name: /hand slot 7: Rat/ }).click();
  await rival.page.locator('#confirm-discard').click();

  let current = await waitForRoom(player, room => room.match?.decision?.kind === 'combat-choice', 'a shared intermediate combat choice');
  for (let step = 0; step < 4 && current.match.decision.kind === 'combat-choice'; step++) {
    const { actor } = current.match.decision;
    const client = match[actor];
    const controls = client.page.locator(`${combatDialog} .combat-controls`);
    const option = controls.getByRole('button', { name: /^(Fire|Water|Earth|Air)\b/ }).first();
    const skip = controls.getByRole('button', { name: 'Skip to choice', exact: true });
    if (await skip.isVisible()) await skip.click();
    const label = await option.textContent();
    await option.click();
    const revision = current.revision;
    current = await waitForRoom(player, room => room.revision > revision, `combat option ${label}`).catch(async error => {
      const details = { revision, commands: client.commands.slice(-3).map(({ action, expectedRevision }) => ({ action, expectedRevision })),
        errors: client.messages, text: await client.page.locator(`${combatDialog} .combat-body`).textContent() };
      throw new Error(JSON.stringify(details), { cause: error });
    });
  }
  assert.equal(current.match.decision.kind, 'combat-continue');
  for (const client of [rival, player]) {
    const controls = client.page.locator(`${combatDialog} .combat-controls`);
    const skip = controls.getByRole('button', { name: 'Skip to result', exact: true });
    if (await skip.isVisible()) await skip.click();
    const revision = roomNow(client).revision;
    await controls.getByRole('button', { name: 'Continue', exact: true }).click();
    await waitForRoom(client, room => room.revision > revision, 'the acknowledged combat result');
  }
  const end = await waitForRoom(player, room => room.match?.decision?.kind === 'post-movement', 'the restored normal turn');
  assert.equal(end.match.state.territories[9].owner, 'player');
  assert.equal(end.match.state.participants.rival.handCount, 6);
});

test('a scoped Substitute choice exposes only eligible cards and survives reconnect', { timeout: 75_000 }, async t => {
  const match = await startMatch(t);
  const { player, rival } = match;
  const before = await prepare('substitute-private-hand', match);
  const privateIds = ['card_18', 'card_16', 'card_261', 'card_409'];
  const privateInstances = /private-substitute-(rat|mercenary|chainmail|force-bolt)/;
  const original = before.match.state.territories[3].creature.instance;
  assert.equal(before.match.state.participants.rival.handCount, 4);
  assert.deepEqual(before.match.state.participants.rival.hand, []);
  assert(!JSON.stringify(before.match).match(privateInstances));
  for (const id of privateIds) assert(!JSON.stringify(before.match).includes(`"${id}"`));
  await player.page.locator('#status [data-perspective="opponent"] .participant-select').click();
  const hand = player.page.locator('#public-hands[data-owner="rival"]');
  await hand.locator('.hand-count').filter({ hasText: /4 in hand/ }).waitFor();
  assert.equal(await hand.locator('.hand-card').count(), 0);

  await cast(player.page, /Substitute/, /Air Ogre/);
  const choice = await waitForRoom(player, room => room.match?.decision?.kind === 'private-pile', 'Substitute’s committed hand reveal');
  const reveal = choice.match.decision.privatePile;
  assert.equal(reveal.handOwnerId, 'rival');
  assert.deepEqual(reveal.cards.map(card => card.cardId).sort(), privateIds.slice(0, 2).sort());
  assert(reveal.cards.every(card => typeof card.optionId === 'string' && !card.instanceId));
  assert(!JSON.stringify(choice.match).match(privateInstances));
  const observer = await waitForRoom(rival, room => room.revision === choice.revision, 'the non-choosing owner’s matching revision');
  assert.equal(observer.match.decision.privatePile, undefined);
  assert.equal(await rival.page.locator(`${spellDialog} #spell-pile-options button`).count(), 0);

  const recovered = await resumeAfterReload(player, choice);
  assert.deepEqual(recovered.match.decision.privatePile.cards, reveal.cards);
  const options = player.page.locator(`${spellDialog} #spell-pile-options`);
  const rat = options.getByRole('button', { name: /\bRat\b/ });
  await rat.waitFor();
  assert.equal(await options.getByRole('button').count(), 2);
  await rat.click();
  await player.page.locator('#spell-pile-confirm').click();

  const resolved = await waitForRoom(rival, room => room.revision > recovered.revision &&
    room.match?.decision?.kind !== 'private-pile', 'Substitute to settle once');
  const replacement = resolved.match.state.territories[3].creature;
  assert.equal(replacement.instance.cardId, 'card_18');
  assert.equal(resolved.match.state.territories[3].owner, 'rival');
  assert.notEqual(replacement.instance.instanceId, original.instanceId);
  const after = resolved.match.state.participants.rival.hand;
  assert.deepEqual(after.map(card => card.cardId).sort(), [...privateIds.slice(1), original.cardId].sort());
  const caster = await waitForRoom(player, room => room.revision === resolved.revision, 'both viewers to receive the substitution');
  assert.equal(caster.match.state.participants.rival.handCount, 4);
  assert.deepEqual(caster.match.state.participants.rival.hand, []);
  assert.equal(caster.match.decision.privatePile, undefined);
  await player.page.locator(spellDialog).waitFor({ state: 'hidden' });
});

test('prepaid gear and a fresh Scroll appear and settle together across two browsers', { timeout: 75_000 }, async t => {
  const match = await startMatch(t);
  const { player, rival } = match;
  const before = await prepare('prepaid-equipped-scroll', match);
  const wallet = before.match.state.participants.player.crystals;
  const hand = player.page.locator('#public-hands');
  const inspectorEquip = player.page.locator('#inspector-equip');
  await hand.locator('.hand-card').filter({ hasText: 'Fire Scroll' }).click();
  assert.equal(await inspectorEquip.isVisible(), false);
  await hand.locator('.hand-card').filter({ hasText: 'Returning Disc' }).click();
  await inspectorEquip.click();
  const attachmentDialog = player.page.locator('#attachment-dialog[open]');
  const targets = attachmentDialog.locator('#attachment-target');
  await selectMatching(targets, /Returning Disc/);
  await attachmentDialog.locator('#attachment-cancel').click();
  assert.equal(roomNow(player).revision, before.revision);
  await inspectorEquip.click();
  await selectMatching(targets, /Returning Disc/);
  assert.equal(await targets.locator('option').filter({ hasText: /Fire Scroll/ }).count(), 0);
  await attachmentDialog.locator('#attachment-confirm').click();
  const publicGear = await waitForRoom(rival, room => room.match?.state.territories[3].creature?.attachment, 'the public prepayment');
  const attachment = publicGear.match.state.territories[3].creature.attachment;
  assert.equal(attachment.instance.cardId, 'card_258');
  assert.equal(publicGear.match.state.participants.player.crystals, wallet - attachment.pricePaid);
  await rival.page.locator('button[data-space-id="3"]').click();
  await rival.page.locator('#inspector').getByText(/Returning Disc.*40 C paid/).waitFor();
  await player.page.locator('#turn-equip').filter({ hasText: /^Equip$/ }).waitFor();
  assert.equal(await player.page.locator('#turn-equip').isDisabled(), true);

  await player.page.locator('#turn-commands').click();
  await player.page.locator('#territory-dialog[open] #command-kind').selectOption('move');
  await selectMatching(player.page.locator('#command-target'), /· 4 · Air · Invade/);
  await player.page.locator('#command-confirm').click();
  const attacker = player.page.locator(combatDialog);
  await attacker.locator('.combat-fighter.invader .combat-loadout').filter({ hasText: /Carried: Returning Disc/ }).waitFor();
  assert.equal(await attacker.getByRole('button', { name: 'Equip Sword', exact: true }).count(), 0);
  await attacker.getByRole('button', { name: 'Equip Fire Scroll', exact: true }).click();

  const defense = await waitForRoom(rival, room => room.match?.decision?.kind === 'equipment' && room.match.decision.actor === 'rival',
    'the sealed fresh Scroll while the defender chooses');
  assert.equal(defense.match.state.participants.player.crystals, wallet - attachment.pricePaid);
  assert.equal(defense.match.state.participants.player.handCount, 2);
  assert(!JSON.stringify(defense.match).includes('fixture-fire-scroll'));
  const recovered = await resumeAfterReload(rival, defense);
  assert.equal(recovered.match.state.participants.player.handCount, 2);
  const defender = rival.page.locator(combatDialog);
  const invaderLoadout = defender.locator('.combat-fighter.invader .combat-loadout');
  await invaderLoadout.filter({ hasText: /Carried: Returning Disc/ }).waitFor();
  assert.equal(await invaderLoadout.filter({ hasText: /Fire Scroll/ }).count(), 0);
  await defender.getByRole('button', { name: 'Pass · 0 C', exact: true }).click();

  const complete = await waitForRoom(player, room => room.match?.decision?.kind === 'combat-continue', 'both item copies to settle');
  const { combatResult, participants, territories } = complete.match.state;
  const { events } = combatResult.record;
  const reveal = events.find(event => event.type === 'equipment_reveal');
  const strike = events.find(event => event.type === 'strike');
  const settlement = events.find(event => event.type === 'settlement');
  const dispositions = settlement.equipmentDispositions;
  assert.equal(territories[4].owner, 'player');
  assert.equal(strike.damageType, 'mixed');
  assert.deepEqual(strike.components.map(({ type, outgoing }) => [type, outgoing]), [['physical', 60], ['scroll', 45]]);
  const rivalResult = await waitForRoom(rival, room => room.revision === complete.revision, 'the same public strike');
  assert.deepEqual(rivalResult.match.state.combatResult.record.events.find(event => event.type === 'strike'), strike);
  assert.equal(dispositions.length, 2);
  assert.equal(dispositions.find(item => item.cardId === 'card_274').to, 'spent');
  const returned = dispositions.find(item => item.cardId === 'card_258');
  assert.equal(returned.instanceId, attachment.instance.instanceId);
  assert.equal(returned.to, 'hand');
  assert.equal(returned.used, true);
  assert.equal(participants.player.hand.filter(item => item.instanceId === returned.instanceId).length, 1);
  assert.equal(participants.player.crystals, wallet - attachment.pricePaid - reveal.equipmentCommitments[0].cost);
  for (const client of [player, rival]) {
    const dialog = client.page.locator(combatDialog);
    const loadout = dialog.locator('.combat-fighter.invader .combat-loadout');
    await loadout.filter({ hasText: /Returning Disc.*prepaid/ }).waitFor();
    await loadout.filter({ hasText: /Fire Scroll/ }).waitFor();
  }
});

async function roundLimitResult(workflow, match) {
  const finalTurn = await prepare(workflow, match);
  assert.equal(finalTurn.match.decision.kind, 'end-turn');
  await match.player.page.locator('#end-btn').click();
  const rooms = await Promise.all([match.player, match.rival].map(client =>
    waitForRoom(client, room => room.lifecycle === 'complete', 'the authoritative round-limit result')));
  const result = rooms[0].match.state.matchResult;
  assert.deepEqual(rooms[1].match.state.matchResult, result);
  assert.equal(result.reason, 'round-limit');
  return result;
}

const rewardDialog = '#reward-dialog[open]';

test('two production browsers credit a draw through a lost acknowledgement and a failed profile write',
  { timeout: 75_000 }, async t => {
    const acknowledgements = [];
    const match = await startMatch(t, {
      async beforePlayer({ page }) {
        page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
          const message = JSON.parse(payload.toString());
          if (message.type === 'reward-acknowledged') acknowledgements.push(message.receiptId);
        }));
        await page.addInitScript(() => {
          const send = WebSocket.prototype.send;
          WebSocket.prototype.send = function (message) {
            if (typeof message === 'string' && JSON.parse(message).type === 'reward-ack' && !window.droppedDrawAcknowledgement) {
              window.droppedDrawAcknowledgement = true;
              return;
            }
            return send.call(this, message);
          };
        });
      },
      beforeRival: ({ page }) => failNextRewardWrite(page),
    });
    const { player, rival } = match;
    const [beforePlayer, beforeRival] = await Promise.all([player, rival].map(client => profileEconomy(client.page)));
    const result = await roundLimitResult('round-limit-draw', match);
    assert.equal(result.winner, null);
    const draw = { matchId: result.matchId, reason: result.reason, outcome: 'draw', finalTotalPower: 4250, cr: 42, packCount: 0 };
    await expectReward(player.page, draw);
    await player.page.waitForFunction(() => window.droppedDrawAcknowledgement);
    const playerRewarded = await profileEconomy(player.page);
    expectEconomyCredit(beforePlayer, playerRewarded, { ...draw, participantId: 'player' });
    await rival.page.locator(rewardDialog + ' .reward-status').filter({ hasText: /Rewards could not be saved/ }).waitFor();
    assert.deepEqual(await profileEconomy(rival.page), beforeRival);

    await player.page.locator('#result-restart').click();
    await player.page.locator('#multiplayer-ready').click();
    const pending = await waitForRoom(rival, room => room.seats[0].ready, 'opponent rematch vote while the receipt is still pending');
    assert.equal(pending.rewardEntitlements.length, 1);
    assert.equal(pending.rewardEntitlements[0].seat, 2);
    assert.equal(pending.rewardEntitlements[0].acknowledged, false);
    await rival.page.locator(rewardDialog + ' .reward-retry').click();
    await expectReward(rival.page, draw);
    const rivalRewarded = await profileEconomy(rival.page);
    expectEconomyCredit(beforeRival, rivalRewarded, { ...draw, participantId: 'rival' });
    await waitForCondition(() => acknowledgements.length > 0, 'reward acknowledgement to retry on the original seat');
    assert.deepEqual(await profileEconomy(player.page), playerRewarded);

    await rival.page.locator('#result-restart').click();
    await rival.page.locator('#multiplayer-ready').click();
    await Promise.all([player, rival].map(client => waitForRoom(client, room => room.lifecycle === 'active' &&
      room.match.state.matchId !== draw.matchId, 'fresh rematch after both rewards are credited')));
    assert.deepEqual(await profileEconomy(rival.page), rivalRewarded);
  });

test('a production multiplayer match cannot credit a profile that replaced the profile bound to its winning seat',
  { timeout: 75_000 }, async t => {
    const match = await startMatch(t);
    const { player, rival } = match;
    const [before, beforeRival] = await Promise.all([player, rival].map(client => profileEconomy(client.page)));
    const secondTab = await player.context.newPage();
    await secondTab.goto(harness.frontendOrigin);
    await secondTab.waitForFunction(() => document.querySelector('#title-screen [data-crystal-shards]').textContent === '200');
    await secondTab.locator('[data-open-settings]').click();
    await secondTab.locator('#delete-profile-btn').click();
    await secondTab.locator('[data-delete-profile-next]').click();
    await secondTab.locator('[data-delete-profile-confirm]').click();
    await secondTab.locator('#delete-profile-dialog[open]').waitFor({ state: 'hidden' });
    const replacement = await profileEconomy(secondTab);
    assert.notEqual(replacement.profileId, before.profileId);
    await secondTab.close();

    const settled = await roundLimitResult('round-limit-win', match);
    assert.equal(settled.winner, 'player');
    await player.page.locator(rewardDialog + ' .reward-status').filter({ hasText: /profile.*replaced/i }).waitFor();
    assert.equal(await player.page.locator(rewardDialog + ' .reward-pack').isVisible(), false);
    assert.deepEqual(await profileEconomy(player.page), replacement);
    const defeat = { matchId: settled.matchId, reason: settled.reason, outcome: 'defeat', finalTotalPower: 390, cr: 3, packCount: 0 };
    await expectReward(rival.page, defeat);
    expectEconomyCredit(beforeRival, await profileEconomy(rival.page), { ...defeat, participantId: 'rival' });
  });

test('a recovered reward stays visible after the closed room acknowledges it', { timeout: 75_000 }, async t => {
  const match = await startMatch(t, { beforePlayer: ({ page }) => failNextRewardWrite(page) });
  const { player, rival } = match;
  const before = await profileEconomy(player.page);
  const result = await roundLimitResult('round-limit-win', match);
  assert.equal(result.winner, 'player');
  const prize = { matchId: result.matchId, participantId: 'player', reason: result.reason, outcome: 'victory',
    finalTotalPower: 525, cr: 5, packCount: 1 };
  const failed = player.page.locator(rewardDialog + ' .reward-status').filter({ hasText: /Rewards could not be saved/ });
  await failed.waitFor();
  assert.deepEqual(await profileEconomy(player.page), before);
  const originalReceipt = roomNow(player).rewardEntitlements.find(reward => reward.matchId === result.matchId);
  assert.equal(originalReceipt.acknowledged, false);

  await player.page.reload();
  await waitForRoom(rival, room => !room.seats[0].connected, 'the winning seat to disconnect');
  await expectReward(rival.page, { outcome: 'defeat', finalTotalPower: 390, cr: 3, packCount: 0 });
  await rival.page.locator('#result-restart').click();
  await rival.page.locator('#multiplayer-leave').click();
  await rival.page.locator('#multiplayer-close-room').click();
  await rival.page.locator('#multiplayer-status').filter({ hasText: /left the room/i }).waitFor();

  await player.page.getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await player.page.locator('#multiplayer-reconnect').click();
  const archive = await waitForRoom(player, room => room.lifecycle === 'closed', 'the authenticated closed room archive');
  assert.deepEqual(archive.rewardEntitlements, [originalReceipt]);
  await failed.waitFor();
  await player.page.locator(rewardDialog + ' .reward-retry').click();
  await player.page.locator('#multiplayer-match-status').filter({ hasText: /match rewards were saved.*closed this room/i }).waitFor();
  await expectReward(player.page, prize);
  const credited = await profileEconomy(player.page);
  expectEconomyCredit(before, credited, prize);
  assert.equal(await player.page.locator('#result-restart').isDisabled(), true);
  await player.page.locator('#result-title-btn').click();
  await expectTitleEconomy(player.page, credited);
});

test('setup Fire Jump belongs to the chooser and survives a pending movement reload in two browsers', { timeout: 75_000 }, async t => {
  const match = await startMatch(t, { setupTokens: ['d4', 'jump-fire'] });
  const ready = roomNow(match.player);
  const actor = ready.match.state.activeParticipant;
  const other = actor === 'player' ? 'rival' : 'player';
  const owner = match[actor];
  const opponent = match[other];
  const move = owner.page.getByRole('button', { name: 'Fire Jump', exact: true });
  assert.equal(ready.match.state.participants[actor].setupJumpElement, 'Fire');
  assert.equal(ready.match.state.participants[other].setupJumpElement, undefined);
  const bags = Object.fromEntries(Object.entries(ready.match.state.participants).map(([id, participant]) => [id, participant.diceBag]));
  assert.deepEqual(bags[other].recipe, [6, 6, 6, 4]);
  await owner.page.getByRole('button', { name: /^Pass(?: \d+s)?$/ }).click();
  const pending = await waitForRoom(owner, room => room.match?.decision?.kind === 'roll', 'the first movement opportunity');
  const destination = Number(Object.entries(pending.match.state.territories).find(([, tile]) => tile.element === 'Fire')[0]);
  await move.waitFor();
  assert.equal(await move.getAttribute('title'), `Teleport to space ${destination}`);
  assert.equal(await opponent.page.locator('#roll-btn').isDisabled(), true);

  const recovered = await resumeAfterReload(owner, pending);
  await move.waitFor();
  assert.equal(recovered.match.state.participants[actor].setupJumpElement, 'Fire');
  assert.deepEqual(recovered.match.state.participants[other].diceBag, bags[other]);
  const privateHand = recovered.match.state.participants[actor].hand.map(card => card.instanceId);
  const ownerCommands = owner.commands.length;
  const opponentCommands = opponent.commands.length;
  await move.evaluate(button => { button.click(); button.click(); });
  const snapshots = await Promise.all([owner, opponent].map(client => waitForRoom(client,
    room => room.revision === pending.revision + 1, 'one committed Jump for both seats')));
  for (const { match: { state } } of snapshots) {
    assert.equal(state.participants[actor].position, destination);
    assert.equal(state.participants[actor].setupJumpElement, undefined);
    assert.equal(state.participants[actor].lapsCompleted, 0);
    assert.deepEqual(state.participants[actor].checkpoints, { A: false, B: false });
    assert.deepEqual(state.participants[actor].diceBag, bags[actor]);
    assert.deepEqual(state.participants[other].diceBag, bags[other]);
    assert.deepEqual(state.presentation.transport, { actor, from: 0, to: destination });
    assert.equal(state.presentation.roll, undefined);
    assert.deepEqual(state.presentation.hops, []);
    assert.equal(state.log.filter(entry => entry.kind === 'land').length, 1);
  }
  assert.deepEqual(owner.commands.slice(ownerCommands).map(message => message.action), [{ type: 'roll' }]);
  assert.equal(opponent.commands.length, opponentCommands);
  assert.deepEqual(snapshots[1].match.state.participants[actor].hand, []);
  assert(privateHand.every(instanceId => !JSON.stringify(snapshots[1].match).includes(instanceId)));
  assert.equal(await owner.page.locator('#dice-roll-dialog[open]').count(), 0);
  assert.deepEqual(owner.messages, []);
  assert.deepEqual(opponent.messages, []);
});
