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

async function startMatch(t, { beforePlayer, beforeRival } = {}) {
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
  await player.page.locator('#turn-equip').click();
  const attachmentDialog = player.page.locator('#attachment-dialog[open]');
  const targets = attachmentDialog.locator('#attachment-target');
  await selectMatching(targets, /Returning Disc/);
  await attachmentDialog.locator('#attachment-cancel').click();
  assert.equal(roomNow(player).revision, before.revision);
  await player.page.locator('#turn-equip').click();
  await selectMatching(targets, /Returning Disc/);
  assert.equal(await targets.locator('option').filter({ hasText: /Fire Scroll/ }).count(), 0);
  await attachmentDialog.locator('#attachment-confirm').click();
  const publicGear = await waitForRoom(rival, room => room.match?.state.territories[3].creature?.attachment, 'the public prepayment');
  const attachment = publicGear.match.state.territories[3].creature.attachment;
  assert.equal(attachment.instance.cardId, 'card_258');
  assert.equal(publicGear.match.state.participants.player.crystals, wallet - attachment.pricePaid);
  await rival.page.locator('button[data-space-id="3"]').click();
  await rival.page.locator('#inspector').getByText(/Returning Disc.*40 C paid/).waitFor();
  await player.page.locator('#turn-equip').filter({ hasText: /Spent/ }).waitFor();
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
  assert.equal(strike.attackType ?? strike.damageType, 'scroll');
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
