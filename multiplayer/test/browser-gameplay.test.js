import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PRIVATE_PILE_LIMIT } from '../../direct-hand-effects.js';
import { roomNow, useBrowserHarness, useSavedDecks, waitForRoom } from './browser-harness.js';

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

async function startMatch(t) {
  const player = await harness.page(t, { width: 1366, height: 768 });
  const rival = await harness.page(t, { width: 393, height: 852 }, { mobile: true });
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
    await page.locator(`${setupDialog}[data-stage="selection"] input[value="skip"]`).check();
    await page.locator('#setup-confirm-token').click();
  }
  await Promise.all(Object.values(clients).map(async client => {
    await waitForRoom(client, room => room.match?.state.setup.status === 'finalized', 'completed setup');
    await client.page.locator(setupDialog).waitFor({ state: 'hidden' });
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

test('production spell windows, Quick upgrade and private Fate Cut survive a browser refresh', { timeout: 75_000 }, async t => {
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
  await rival.page.locator('#public-hands').getByRole('button', { name: /hand slot 2: Raider/ }).waitFor();

  await cast(player.page, /\bRoll 1\b/, /You|Player 1/);
  const beforeRoll = await waitForRoom(player, room => room.match?.decision?.kind === 'roll', 'the first spell commit');
  assert(beforeRoll.match.state.participants.player.statuses.some(status => status.id === 'roll-one'));
  await player.page.locator('#status [data-perspective="local"] .participant-details').click();
  await player.page.locator('#participant-dialog[open] #participant-info').filter({ hasText: /Roll 1/ }).waitFor();
  await player.page.locator('#participant-close').click();
  await player.page.locator('#roll-btn').click();
  const afterRoll = await waitForRoom(player, room => room.match?.decision?.kind === 'post-movement', 'the post-movement actions');
  assert.equal(afterRoll.match.state.lastRoll.value, 1);
  assert.equal(afterRoll.match.state.participants.player.position, 1);

  await player.page.locator('#turn-summon').click();
  await player.page.locator('#summon-cost-confirm').click();
  const summoned = await waitForRoom(player, room => room.match?.decision?.kind === 'quick-action', 'Raider’s Quick action');
  assert.equal(summoned.match.state.territories[1].creature.instance.cardId, 'card_62');
  await player.page.locator('#quick-command-btn').click();
  await player.page.locator('#command-kind').selectOption('improve');
  const level = player.page.locator('#command-target');
  if ((await level.inputValue()) === '') await selectMatching(level, /Level 2/);
  await player.page.locator('#command-confirm').click();
  const upgraded = await waitForRoom(rival, room => room.match?.state.territories[1].level === 2, 'the opponent’s shared upgrade');
  assert.equal(upgraded.match.state.territoryUpgrades.at(-1).spaceId, 1);
  assert.equal(upgraded.match.state.territoryUpgrades.at(-1).level, 2);
  await rival.page.locator('#territory-upgrade-notice').filter({ hasText: /Territory upgraded.*Level 1 → 2/ }).waitFor();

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
  assert.equal(resolved.match.state.territories[1].level, 2);
  assert(!JSON.stringify(resolved).includes('outside-inspection'));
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
  assert(defense.match.state.participants.player.hand.some(copy => copy.cardId === 'card_281'));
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
  assert.equal(end.match.state.participants.rival.hand.length, 6);
});
