import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

// Run against npm run preview. PLAYWRIGHT_MODULE may point to an existing installation.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const base = process.argv[2] || 'http://localhost:4173/';
const screenshots = process.argv[3];
const invalid = 'Invalid Code. Check the code and try again.';
const duplicate = 'Already Redeemed. This profile has already used that code.';
const unavailable = 'Saved profile is unavailable. Progress cannot be saved.';
const failed = 'Code could not be saved. Please try again.';
const success = count => `Code Redeemed! You received ${count} Standard Packs.`;

const packsCount = (page, count) => page.locator('#title-screen [data-unopened-packs]')
  .and(page.getByText(String(count), { exact: true })).waitFor();
const redeemDialog = page => page.getByRole('dialog', { name: 'Redeem Code', exact: true });
const codeInput = page => redeemDialog(page).getByRole('textbox', { name: 'Promotional code' });
const redeemButton = page => redeemDialog(page).getByRole('button', { name: 'Redeem', exact: true });
const cancelButton = page => redeemDialog(page).getByRole('button', { name: 'Cancel', exact: true });
const statusText = (page, feedback) => redeemDialog(page).getByText(feedback, { exact: true }).waitFor();

async function openRedeem(page) {
  await page.getByRole('button', { name: 'Redeem Code', exact: true }).click();
  await redeemDialog(page).waitFor();
  assert.equal(await codeInput(page).evaluate(input => input === document.activeElement), true);
}

async function submitCode(page, code) {
  await codeInput(page).fill(code);
  await codeInput(page).press('Enter');
}

async function capture(page, name) {
  if (!screenshots) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `${name}.png`), animations: 'disabled' });
}

function profileRecord(page, replacement) {
  return page.evaluate(replacement => new Promise((resolve, reject) => {
    const open = indexedDB.open('power-crystals');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('profiles', replacement ? 'readwrite' : 'readonly');
      const profiles = transaction.objectStore('profiles');
      const key = 'power-crystals.profile';
      const request = replacement ? profiles.put(replacement, key) : profiles.get(key);
      transaction.oncomplete = () => { database.close(); resolve(request.result); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
  }), replacement);
}

function holdProfileTransaction(page) {
  // Queue both tabs behind a real write transaction before letting either commit.
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('power-crystals');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('profiles', 'readwrite');
      const profiles = transaction.objectStore('profiles');
      let held = true;
      window.releaseTestProfileTransaction = () => { held = false; };
      const keepAlive = () => {
        resolve();
        if (held) profiles.get('power-crystals.profile').onsuccess = keepAlive;
      };
      transaction.oncomplete = () => database.close();
      transaction.onabort = () => { database.close(); reject(transaction.error); };
      profiles.get('power-crystals.profile').onsuccess = keepAlive;
    };
  }));
}

async function checkRedemption() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  try {
    const first = await context.newPage();
    await first.goto(base);
    await packsCount(first, 2);
    await openRedeem(first);
    await capture(first, 'redeem-code-modal');

    const second = await context.newPage();
    await second.goto(base);
    await packsCount(second, 2);
    await openRedeem(second);
    await codeInput(second).fill('PENTA');
    await holdProfileTransaction(first);
    try {
      await Promise.all([submitCode(first, '  pEnTa  '), redeemButton(second).click()]);
      assert.equal(await redeemButton(first).isDisabled(), true);
      assert.equal(await redeemButton(second).isDisabled(), true);
      await codeInput(first).evaluate(input => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
    } finally {
      await first.evaluate(() => window.releaseTestProfileTransaction());
    }

    const result = /^(Code Redeemed! You received 5 Standard Packs\.|Already Redeemed\. This profile has already used that code\.)$/;
    await Promise.all([statusText(first, result), statusText(second, result)]);
    const feedback = await Promise.all([first, second].map(page => redeemDialog(page).getByRole('status').textContent()));
    assert.deepEqual(feedback.toSorted(), [success(5), duplicate].toSorted());
    const winner = feedback[0] === success(5) ? first : second;
    const other = winner === first ? second : first;
    await packsCount(winner, 7);
    await capture(winner, 'redeem-code-success');
    await submitCode(winner, 'PENTA');
    await statusText(winner, duplicate);
    await packsCount(winner, 7);
    await capture(winner, 'redeem-code-already-redeemed');
    const awarded = (await profileRecord(winner)).packs.filter(pack => pack.source === 'promotion');
    assert.equal(awarded.length, 5);
    assert(awarded.every(pack => pack.opening === null));
    console.log('PASS simultaneous tabs and rapid submissions commit one five-pack award');

    await other.close();
    await winner.reload();
    await packsCount(winner, 7);
    await openRedeem(winner);
    await submitCode(winner, 'PENTA');
    await statusText(winner, duplicate);
    await winner.close();

    const reopened = await context.newPage();
    await reopened.goto(base);
    await packsCount(reopened, 7);
    await openRedeem(reopened);
    await submitCode(reopened, 'PENTA');
    await statusText(reopened, duplicate);
    await submitCode(reopened, 'missing');
    await statusText(reopened, invalid);
    await packsCount(reopened, 7);
    await submitCode(reopened, ' ozWaldo ');
    await statusText(reopened, success(10));
    await packsCount(reopened, 17);
    await cancelButton(reopened).click();
    await redeemDialog(reopened).waitFor({ state: 'hidden' });

    await reopened.getByRole('button', { name: 'Open Packs', exact: true }).click();
    const packs = reopened.getByRole('dialog', { name: 'Open Packs', exact: true });
    await packs.locator('#unopened-pack').selectOption(awarded[0].id);
    await packs.getByRole('button', { name: 'Open Standard Pack', exact: true }).click();
    await packs.getByRole('button', { name: 'Reveal All', exact: true }).click();
    await packs.getByText(/^9 cards collected/).waitFor();
    await packs.getByRole('button', { name: 'Back to Menu', exact: true }).click();
    await packsCount(reopened, 16);
    await openRedeem(reopened);
    await submitCode(reopened, 'PENTA');
    await statusText(reopened, duplicate);
    await submitCode(reopened, 'OZWALDO');
    await statusText(reopened, duplicate);
    const original = await profileRecord(reopened);
    assert.deepEqual(original.redeemedCodes, ['PENTA', 'OZWALDO']);
    console.log('PASS reloads, reopened tabs, invalid codes, ten-pack award and opening an awarded pack');

    await cancelButton(reopened).click();
    await reopened.getByRole('button', { name: 'Settings', exact: true }).click();
    await reopened.getByRole('button', { name: 'Delete Profile', exact: true }).click();
    const deletion = reopened.getByRole('dialog', { name: 'Delete Profile?', exact: true });
    await deletion.getByRole('button', { name: 'Continue', exact: true }).click();
    await deletion.getByRole('button', { name: 'Permanently Delete Profile', exact: true }).click();
    await packsCount(reopened, 2);
    const replacement = await profileRecord(reopened);
    assert.notEqual(replacement.profileId, original.profileId);
    assert.deepEqual(replacement.redeemedCodes, []);
    await openRedeem(reopened);
    await submitCode(reopened, 'PENTA');
    await statusText(reopened, success(5));
    await submitCode(reopened, 'OZWALDO');
    await statusText(reopened, success(10));
    await packsCount(reopened, 17);
    console.log('PASS deleting the whole profile allows both codes on the replacement profile');
  } finally {
    await context.close();
  }
}

async function checkEmbeddedRedemption() {
  const preview = new URL(base);
  // Separate ports exercise a cross-origin sandbox without depending on third-party storage policy.
  const wrapperHost = preview.hostname === 'localhost' ? 'localhost' : '127.0.0.1';
  const source = preview.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  const wrapper = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><title>Power Crystals embed test</title>
      <iframe title="Power Crystals" style="width:100%;height:95vh;border:0"
        sandbox="allow-scripts allow-same-origin" src="${source}"></iframe>`);
  });
  wrapper.listen(0, '127.0.0.1');
  await once(wrapper, 'listening');
  try {
    const page = await browser.newPage();
    try {
      await page.goto(`http://${wrapperHost}:${wrapper.address().port}/`);
      const game = page.frameLocator('iframe');
      await packsCount(game, 2);
      await openRedeem(game);
      await submitCode(game, 'PENTA');
      await statusText(game, success(5));
      await codeInput(game).fill('OZWALDO');
      await redeemButton(game).click();
      await statusText(game, success(10));
      await packsCount(game, 17);

      await page.reload();
      await packsCount(game, 17);
      await openRedeem(game);
      await submitCode(game, 'PENTA');
      await statusText(game, duplicate);
      console.log('PASS Enter and click both redeem in a sandboxed iframe without form permission');
    } finally {
      await page.close();
    }
  } finally {
    await new Promise(resolve => wrapper.close(resolve));
  }
}

async function checkProfileUpgrade() {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(base);
    await packsCount(page, 2);
    const legacy = await profileRecord(page);
    delete legacy.redeemedCodes;
    legacy.version = 2;
    legacy.revision = 7;
    legacy.crystalShards = 413;
    legacy.decks[legacy.selectedDeckId].name = 'Saved Deck';
    legacy.collection[Object.keys(legacy.collection)[0]]++;
    legacy.audioSettings.muted = true;
    await profileRecord(page, legacy);

    await page.reload();
    await packsCount(page, 2);
    assert.deepEqual(await profileRecord(page), { ...legacy, version: 3, redeemedCodes: [] });
    await openRedeem(page);
    await submitCode(page, 'PENTA');
    await statusText(page, success(5));
    await packsCount(page, 7);
    console.log('PASS a version 2 IndexedDB profile migrates with its identity and progress intact');
  } finally {
    await context.close();
  }
}

async function checkFailedSave() {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(base);
    await packsCount(page, 2);
    const before = await profileRecord(page);
    await page.evaluate(() => {
      // Abort the real write after IndexedDB has accepted the changed profile record.
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        IDBObjectStore.prototype.put = put;
        const request = put.apply(this, args);
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
        return request;
      };
    });
    await openRedeem(page);
    await submitCode(page, 'PENTA');
    await statusText(page, failed);
    assert.deepEqual(await profileRecord(page), before);
    await submitCode(page, 'PENTA');
    await statusText(page, success(5));
    await packsCount(page, 7);
    console.log('PASS failed persistence rolls back both history and packs, then a retry succeeds');
  } finally {
    await context.close();
  }
}

async function checkUnavailableStorage() {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  try {
    await context.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
    const page = await context.newPage();
    await page.goto(base);
    await packsCount(page, '—');
    await openRedeem(page);
    await submitCode(page, 'PENTA');
    await statusText(page, unavailable);
    const fits = await redeemDialog(page).evaluate(dialog => {
      const { bottom, left, right, top } = dialog.getBoundingClientRect();
      return top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth;
    });
    assert(fits, 'the dialog fits a mobile viewport with feedback');
    console.log('PASS unavailable storage shows an error on a mobile viewport');
  } finally {
    await context.close();
  }
}

try {
  if (screenshots) await mkdir(screenshots, { recursive: true });
  await checkRedemption();
  await checkEmbeddedRedemption();
  await checkProfileUpgrade();
  await checkFailedSave();
  await checkUnavailableStorage();
} finally {
  await browser.close();
}
