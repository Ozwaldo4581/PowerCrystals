import assert from 'node:assert/strict';
import { once } from 'node:events';

// Run against npm run preview. PLAYWRIGHT_MODULE may point to an existing installation.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const base = process.argv[2] || 'http://localhost:4173/';
const subdirectory = process.argv[3];
const desktop = { width: 1280, height: 720 };
const largeDesktop = { width: 1920, height: 1080 };
const portrait = { width: 393, height: 852 };
const landscape = { width: 852, height: 393 };
const identityShuffle = Array.from({ length: 19 }, (_, index) => 19 - index);
const shiftedShuffle = Array(19).fill(0);
const balanced = { FIRE: 5, WATER: 5, EARTH: 5, AIR: 5 };
const openSelection = '#setup-token-dialog[open][data-stage="selection"]';
const openFinal = '#setup-token-dialog[open][data-stage="final"]';
const diceSelection = '#dice-roll-dialog[open][data-mode="selection"]';
const outcomeSelector = actor => `#setup-token-dialog[open][data-stage="outcome"][data-actor="${actor}"]`;
const tokenInput = id => `${openSelection} input[value="${id}"]`;
const playerWallet = '#status [data-participant="player"] .wallet-row b';
const rivalWallet = '#status [data-participant="rival"] .wallet-row b';

const text = async (page, selector) => (await page.locator(selector).textContent()).trim();
const waitText = (page, selector, value) => page.waitForFunction(({ selector, value }) =>
  document.querySelector(selector)?.textContent.includes(value), { selector, value });
const waitEnabled = (page, selector) => page.waitForFunction(selector => {
  const control = document.querySelector(selector);
  return control && !control.disabled && !control.hidden;
}, selector);
const untilWallet = (page, amount) => waitText(page, playerWallet, `${amount} C`);

async function installRandomFixture(page) {
  await page.addInitScript(() => {
    const nativeRandom = crypto.getRandomValues.bind(crypto);
    window.setupWords = [];
    window.setupWordCount = 0;
    window.setupArrowDirections = [];
    crypto.getRandomValues = values => {
      if (!(values instanceof Uint32Array) || values.length !== 1) return nativeRandom(values);
      window.setupWordCount++;
      if (window.setupWords.length === 0) return nativeRandom(values);
      values[0] = window.setupWords.shift();
      return values;
    };
    document.addEventListener('DOMContentLoaded', () => {
      const observer = new MutationObserver(records => {
        for (const { target } of records) {
          if (target.id === 'setup-coin-face') window.setupArrowDirections.push(target.dataset.direction);
        }
      });
      observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-direction'] });
    });
  });
}

function queueWords(page, words) {
  return page.evaluate(words => { window.setupWords = words; }, words);
}

async function installSpecializedRivalFixture(page) {
  // Substitute only the recipe argument to the setup ranker in the served Vite chunk.
  // The original policy, production gameplay recipe, renderer and token rules all run.
  const marker = /return ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+)\)\[0\]\?\.id\?\?null/;
  let patched = 0;
  await page.route('**/assets/*.js', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.includes('openingDeployable:')
      ? source.replace(marker, 'return $1($2,{card_96:50},$4)[0]?.id??null') : source;
    if (body !== source) patched++;
    await route.fulfill({ response, body });
  });
  return () => assert.equal(patched, 1, 'one setup-ranker module received the focused recipe');
}

async function readProfile(page, change) {
  return page.evaluate(change => new Promise((resolve, reject) => {
    const request = indexedDB.open('power-crystals');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const txn = database.transaction('profiles', change ? 'readwrite' : 'readonly');
      const store = txn.objectStore('profiles');
      const key = 'power-crystals.profile';
      const get = store.get(key);
      get.onsuccess = () => {
        if (!change) return;
        const profile = get.result;
        profile.revision++;
        const cards = profile.decks[profile.selectedDeckId].cards;
        cards[Object.keys(cards)[0]]--;
        store.put(profile, key);
      };
      txn.oncomplete = () => { database.close(); resolve(get.result); };
      txn.onabort = () => { database.close(); reject(txn.error); };
    };
  }), change);
}

function board(page) {
  return page.locator('#board .space').evaluateAll(cells => Object.fromEntries(cells.map(cell =>
    [cell.dataset.spaceId, cell.querySelector('.slabel').textContent])));
}

function elementCounts(layout) {
  return Object.fromEntries(Object.keys(balanced).map(element =>
    [element, Object.values(layout).filter(value => value === element).length]));
}

async function assertDialogFit(page, selector) {
  const dimensions = await page.locator(selector).evaluate(dialog => {
    const rect = dialog.getBoundingClientRect();
    return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: innerWidth, height: innerHeight,
      focused: dialog.contains(document.activeElement) };
  });
  assert(dimensions.top >= 0 && dimensions.left >= 0 && dimensions.bottom <= dimensions.height &&
    dimensions.right <= dimensions.width, `${selector} fits ${JSON.stringify(dimensions)}`);
  assert(dimensions.focused, 'focus stays in the native modal');
}

async function begin(page, { first = 'player', shuffle = identityShuffle, control = '#play-btn', remaining = [] } = {}) {
  const coin = first === 'player' ? 0 : 0x80000000;
  await queueWords(page, [...shuffle, coin, ...remaining]);
  await page.locator(control).evaluate(button => { button.click(); button.click(); });
  const resolved = `#setup-coin-dialog[open][data-stage="result"][data-first-player="${first}"]`;
  await page.locator(resolved).waitFor();
  await assertDialogFit(page, resolved);
  assert.equal(await page.locator('#setup-coin-face').getAttribute('data-direction'), first === 'player' ? 'left' : 'right');
  assert.equal(await text(page, '#setup-coin-result'), `${first === 'player' ? 'Player' : 'Rival'} Goes First`);
  assert.equal(await page.locator('#roll-btn').isEnabled(), false);
  assert.equal(await page.locator('#end-btn').isEnabled(), false);
  assert.equal(await page.locator('#public-hands .hand-card').count(), 0);
  const layout = await board(page);
  assert.equal(Object.keys(layout).length, 24);
  assert.deepEqual([layout[0], layout[6], layout[12], layout[18]], ['BASE', 'CP A', 'EXCHANGE', 'CP B']);
  assert.deepEqual(elementCounts(layout), balanced);
  return layout;
}

async function selectToken(page, token, { duplicate = false, hold = false } = {}) {
  await page.locator(tokenInput(token)).check();
  assert.equal(await page.locator('#setup-token-preview').getAttribute('data-token'), token);
  const confirm = page.locator('#setup-confirm-token');
  assert(await confirm.isEnabled());
  if (hold) return;
  if (duplicate) await confirm.evaluate(button => { button.click(); button.click(); });
  else await confirm.click();
}

function assertTitle(page) { return page.locator('#title-screen:not([hidden])').waitFor(); }

async function firstTurn(page, first = 'Player') {
  await waitText(page, '#turn-info .row', first);
  await page.locator('#setup-token-dialog[open]').waitFor({ state: 'hidden' });
  const rows = await page.locator('#turn-info .row').allTextContents();
  assert.equal(rows[0], `Active${first}`);
  assert.equal(rows[1], 'Round1');
  if (first === 'Player') {
    assert.equal(await page.locator('#public-hands .hand-card').count(), 5);
    await waitEnabled(page, '#pass-spells-btn');
  } else {
    assert.equal(await page.locator('#public-hands .hand-card').count(), 4);
  }
}

async function commitMovement(page) {
  await page.locator(`${diceSelection} button[data-die-id]`).first().click();
  await page.locator(`${diceSelection} #commit-dice-btn`).click();
}

async function finishWithSkip(page) {
  await page.locator(openSelection).waitFor();
  await selectToken(page, 'skip');
  await firstTurn(page);
}

async function concede(page) {
  await page.locator('#match-menu-btn').click();
  await page.locator('#concede-btn').click();
  await page.locator('#concede-confirm').click();
  await page.locator('#match-result-dialog[open]').waitFor();
}

async function resetProfileInOtherTab(page) {
  const other = await page.context().newPage();
  try {
    await other.goto(page.url());
    await waitText(other, '#title-screen [data-crystal-shards]', '200');
    const original = await readProfile(other);
    await other.locator('[data-open-settings]').click();
    await other.locator('#delete-profile-btn').click();
    await other.locator('[data-delete-profile-first] [data-delete-profile-cancel]').click();
    await other.locator('#delete-profile-btn').click();
    await other.locator('[data-delete-profile-next]').click();
    await other.locator('[data-delete-profile-final] [data-delete-profile-cancel]').click();
    assert.deepEqual(await readProfile(other), original);
    await other.locator('#delete-profile-btn').click();
    await other.locator('[data-delete-profile-next]').click();
    await other.locator('[data-delete-profile-confirm]').click();
    await other.locator('#delete-profile-dialog[open]').waitFor({ state: 'hidden' });
    return await readProfile(other);
  } finally { await other.close(); }
}

async function winAtBase(page) {
  await page.locator('#pass-spells-btn').click();
  const debug = await page.context().newCDPSession(page);
  function waitForPause(label) {
    let timeout;
    return Promise.race([
      once(debug, 'Debugger.paused'),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error(`${label} did not pause`)), 5000); }),
    ]).finally(() => clearTimeout(timeout));
  }
  async function objectBindings(scopes) {
    const groups = await Promise.all(scopes.map(scope =>
      debug.send('Runtime.getProperties', { objectId: scope.object.objectId, ownProperties: true })));
    return [...new Set(groups.flatMap(({ result }) => result.filter(({ name, value }) =>
      /^[\w$]+$/.test(name) && value?.className === 'Object').map(binding => binding.name)))];
  }
  try {
    await debug.send('Debugger.enable');
    const { result: rollButton } = await debug.send('Runtime.evaluate', { expression: 'document.getElementById("roll-btn")' });
    const { listeners } = await debug.send('DOMDebugger.getEventListeners', { objectId: rollButton.objectId });
    const listener = listeners.find(item => item.type === 'click');
    assert(listener, 'the production Roll button has a click handler');
    const { scriptId, lineNumber, columnNumber } = listener;
    await debug.send('Debugger.setBreakpoint', { location: { scriptId, lineNumber, columnNumber } });
    const rollPause = waitForPause('The movement button');
    const action = page.locator('#roll-btn').click();
    const [{ callFrames: [opener] }] = await rollPause;
    try {
      const moduleScope = opener.scopeChain.find(scope => scope.type === 'module');
      assert(moduleScope, 'the Roll handler retains its module scope');
      const names = await objectBindings([moduleScope]);
      const { result } = await debug.send('Debugger.evaluateOnCallFrame', { callFrameId: opener.callFrameId,
        expression: `[${names.join(',')}].find(value => typeof value?.startSetup === 'function' && typeof value?.roll === 'function')?.roll` });
      assert(result.objectId, 'the production session exposes its roll method');
      await debug.send('Debugger.setBreakpointOnFunctionCall', { objectId: result.objectId });
    } finally { await debug.send('Debugger.resume'); }
    await action;
    const commitPause = waitForPause('The dice commitment');
    const commit = commitMovement(page);
    const [{ callFrames: [roller] }] = await commitPause;
    try {
      // The movement preview sees a public projection. Seed the session when the real roll is committed.
      const names = await objectBindings(roller.scopeChain.filter(scope => ['block', 'closure'].includes(scope.type)));
      const { result, exceptionDetails } = await debug.send('Debugger.evaluateOnCallFrame', { callFrameId: roller.callFrameId,
        expression: `(() => {
          const live = [${names.join(',')}].find(value => value?.setup?.status === 'finalized' &&
            value.activeParticipant === 'player' && Array.isArray(value.participants.player.drawPile));
          if (!live) return false;
          live.participants.player.position = 23;
          live.participants.player.crystals = 6000;
          return true;
        })()` });
      assert(!exceptionDetails && result.value === true, 'the fixture reaches the authoritative live state');
    } finally { await debug.send('Debugger.resume'); }
    await commit;
    await page.locator('#reward-dialog[open]').waitFor();
  } finally {
    await debug.detach();
  }
}

async function checkEconomy(page) {
  const initial = await readProfile(page);
  await page.locator('#pack-store-btn').click();
  await page.locator('#purchase-pack-btn').click();
  await page.locator('#cancel-pack-purchase').click();
  assert.deepEqual(await readProfile(page), initial);
  await page.locator('#purchase-pack-btn').click();
  await page.locator('#confirm-pack-purchase').click();
  await waitText(page, '#pack-store-dialog [data-pack-count]', '3');
  assert.equal(await text(page, '#pack-store-dialog [data-crystal-shards]'), '0');
  assert.equal(await page.locator('#purchase-pack-btn').isEnabled(), false);
  await page.locator('#store-open-packs-btn').click();
  await page.locator('#open-pack-btn').click();
  await page.getByRole('button', { name: 'Reveal card 1', exact: true }).click();
  assert.equal(await page.locator('#pack-card-grid .pack-card-face').count(), 1);
  await page.reload();
  await page.locator('#open-packs-btn').click();
  await page.locator('#pack-results-btn').click();
  assert.equal(await page.locator('#pack-card-grid .pack-card-face').count(), 9);
  for (let index = 0; index < 2; index++) {
    await page.locator('#open-pack-btn').click();
    await page.locator('#reveal-all-btn').click();
    await waitText(page, '#open-packs-dialog .pack-status', 'All 9 cards revealed');
  }
  const opened = await readProfile(page);
  const rarities = opened.packs.flatMap(pack => pack.opening.cards.map(card => card.rarity));
  assert.deepEqual(['Common', 'Uncommon', 'Rare'].map(rarity => rarities.filter(value => value === rarity).length), [15, 9, 3]);
  const collectionSize = profile => Object.values(profile.collection).reduce((sum, quantity) => sum + quantity, 0);
  assert.equal(collectionSize(opened) - collectionSize(initial), 27);
  await page.locator('#open-packs-dialog [data-pack-close]').click();

  await page.locator('#title-screen [data-card-collection]').click();
  const sorting = page.locator('[data-collection-sort]');
  for (const order of ['id-asc', 'id-desc', 'name-asc', 'name-desc', 'cost-asc', 'cost-desc']) await sorting.selectOption(order);
  await page.locator('#collection-dialog [data-kind="creature"]').click();
  await page.locator('#collection-element').selectOption('Fire');
  assert(await page.locator('#collection-grid .collection-entry').count() > 0);
  await page.locator('#collection-dialog [data-kind="all"]').click();
  await page.locator('#collection-element').selectOption('all');
  const removeId = Object.keys(opened.collection).find(id => opened.collection[id] > (initial.collection[id] ?? 0));
  await page.locator('[data-collection-search]').fill(removeId);
  await page.locator(`[data-destroy-card="${removeId}"]`).click();
  assert.equal(await text(page, '[data-destroy-protected]'), String(initial.collection[removeId] ?? 0));
  const proceeds = Number.parseInt(await text(page, '[data-destroy-proceeds]'), 10);
  assert(proceeds > 0);
  await page.locator('[data-destroy-confirm]').click();
  await waitText(page, '.collection-notice', 'Destroyed 1 copy');
  const sold = await readProfile(page);
  assert.equal(sold.collection[removeId] ?? 0, opened.collection[removeId] - 1);
  assert.equal(sold.crystalShards, proceeds);
  await page.locator('#collection-dialog').getByRole('button', { name: 'Close', exact: true }).click();

  await page.locator('#manage-decks-btn').click();
  await page.locator(`[data-copy-deck="${sold.selectedDeckId}"]`).click();
  await page.locator('.deck-editor[open]').waitFor();
  const name = page.getByRole('textbox', { name: 'Deck name' });
  await name.fill('Browser verification deck');
  const add = page.locator('.deck-editor-grid [data-step="add"]:enabled').first();
  const addId = await add.getAttribute('data-card-id');
  await add.click();
  await waitText(page, '.deck-editor-count', '51/50');
  await page.locator('[data-editor-save]').click();
  await page.locator('.deck-editor[open]').waitFor({ state: 'hidden' });
  const oversized = await readProfile(page);
  const copy = Object.values(oversized.decks).find(deck => deck.name === 'Browser verification deck');
  assert(copy && copy.id !== sold.selectedDeckId);
  assert.deepEqual(oversized.decks[sold.selectedDeckId], sold.decks[sold.selectedDeckId]);
  await page.locator(`[data-open-deck="${copy.id}"]`).click();
  await page.locator(`.deck-editor-list [data-step="remove"][data-card-id="${addId}"]`).click();
  await waitText(page, '.deck-editor-count', '50/50 — Legal');
  await page.locator('[data-editor-save]').click();
  await page.locator('.deck-editor[open]').waitFor({ state: 'hidden' });
  await page.locator('[data-select-close]').click();
  await page.locator('#select-deck-btn').click();
  await page.locator(`[data-select-deck="${copy.id}"]`).click();
  await waitText(page, '#current-deck-name', 'Browser verification deck');
  assert.equal((await readProfile(page)).selectedDeckId, copy.id);
}

let failures = 0;
async function scenario(name, options, body, url = base) {
  const { specializedRival, readOnly, ...contextOptions } = options;
  const context = await browser.newContext({ viewport: desktop, ...contextOptions });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await installRandomFixture(page);
    const assertRivalFixture = specializedRival ? await installSpecializedRivalFixture(page) : undefined;
    if (readOnly) await page.addInitScript(() => { indexedDB.open = () => { throw new Error('Test storage unavailable'); }; });
    await page.goto(url);
    if (!readOnly) await waitText(page, '#title-screen [data-crystal-shards]', '200');
    await body(page);
    assertRivalFixture?.();
    assert.deepEqual(errors, [], 'no uncaught page errors');
    process.stdout.write(`PASS ${name}\n`);
  } catch (error) {
    failures++;
    process.stderr.write(`FAIL ${name}\n${error.stack}\n`);
  } finally { await context.close(); }
}

try {
  await scenario('1280×720 Player coin, Rival conversion, protected element, keyboard preview, reroll and duplicate confirmation',
    { specializedRival: true }, async page => {
      const before = await readProfile(page);
      const initial = await begin(page, { remaining: [0] });
      assert.deepEqual(new Set(await page.evaluate(() => window.setupArrowDirections)), new Set(['left', 'right']));
      await page.locator(outcomeSelector('rival')).waitFor();
      await waitText(page, '#setup-token-outcome', 'changed from Water to Fire');
      const highlighted = page.locator('#board .setup-converted');
      assert.equal(await highlighted.count(), 1);
      const converted = await highlighted.getAttribute('data-space-id');
      assert.equal(initial[converted], 'WATER');
      assert.equal((await board(page))[converted], 'FIRE');
      await page.locator(`${openSelection}[data-placement="2"]`).waitFor();
      await assertDialogFit(page, openSelection);
      await waitText(page, '#setup-protected-element', 'Fire territories are protected');
      assert.equal(await page.locator('#setup-confirm-token').isEnabled(), false);
      const conversionBoard = await board(page);
      const randomWords = await page.evaluate(() => window.setupWordCount);
      await page.getByRole('radio', { name: '+1 Water', exact: true }).focus();
      await page.keyboard.press('Space');
      assert.equal(await page.locator('#setup-token-preview').getAttribute('data-token'), 'water');
      await selectToken(page, 'skip', { hold: true });
      assert.deepEqual(await board(page), conversionBoard);
      assert.equal(await page.evaluate(() => window.setupWordCount), randomWords);
      assert.equal(await text(page, playerWallet), '200 C');
      await queueWords(page, shiftedShuffle);
      await selectToken(page, 'reroll', { duplicate: true });
      await page.locator(outcomeSelector('player')).waitFor();
      await page.locator('#board[data-setup-outcome="reroll"]').waitFor();
      await waitText(page, '#setup-token-outcome', 'Territories reshuffled');
      const rerolled = await board(page);
      assert.notDeepEqual(rerolled, conversionBoard);
      assert.deepEqual(elementCounts(rerolled), { FIRE: 6, WATER: 4, EARTH: 5, AIR: 5 });
      assert.equal(await page.evaluate(() => window.setupWordCount), randomWords + 19);
      await page.locator(openFinal).waitFor();
      assert.deepEqual(await page.locator('#setup-share-prices b').allTextContents(), ['10 C', '10 C', '10 C', '10 C']);
      assert.deepEqual(await page.locator('#setup-starting-wallets .setup-wallet > span').allTextContents(), ['200 C', '200 C']);
      await firstTurn(page);
      assert.deepEqual(await board(page), rerolled);
      assert.deepEqual(await readProfile(page), before);
    });

  await scenario('1920×1080 Rival coin, Player places first, elemental conversion, and Rival first turn', { viewport: largeDesktop }, async page => {
    await begin(page, { first: 'rival', remaining: [0] });
    await page.locator(`${openSelection}[data-placement="1"]`).waitFor();
    await assertDialogFit(page, openSelection);
    assert.equal(await page.locator(tokenInput('reroll')).count(), 0);
    assert.equal(await page.locator('#setup-protected-element').isVisible(), false);
    await selectToken(page, 'fire');
    await page.locator(outcomeSelector('player')).waitFor();
    await waitText(page, '#setup-token-outcome', 'changed from Water to Fire');
    assert.equal(await page.locator('#board .setup-converted').count(), 1);
    await page.locator(outcomeSelector('rival')).waitFor();
    await waitText(page, '#setup-token-outcome', '+50 starting crystals for Rival');
    await page.locator(openFinal).waitFor();
    assert.deepEqual(await page.locator('#setup-starting-wallets .setup-wallet > span').allTextContents(), ['200 C', '250 C']);
    await firstTurn(page, 'Rival');
  });

  await scenario('393×852 reduced motion, double Skip, normal turn controls, concession and fresh Rematch',
    { viewport: portrait, reducedMotion: 'reduce', hasTouch: true, isMobile: true }, async page => {
      const before = await readProfile(page);
      const initial = await begin(page);
      assert.equal(await page.locator('#setup-coin-face').evaluate(face => face.getAnimations({ subtree: true }).length), 0);
      assert.deepEqual(await page.evaluate(() => window.setupArrowDirections), ['left']);
      await page.locator(outcomeSelector('rival')).waitFor();
      await waitText(page, '#setup-token-outcome', '+50 starting crystals for Rival');
      await page.locator(openSelection).waitFor();
      await assertDialogFit(page, openSelection);
      await selectToken(page, 'skip');
      await page.locator(outcomeSelector('player')).waitFor();
      await waitText(page, '#setup-token-outcome', '+50 starting crystals for Player');
      await page.locator(openFinal).waitFor();
      assert.deepEqual(await page.locator('#setup-starting-wallets .setup-wallet > span').allTextContents(), ['250 C', '250 C']);
      await firstTurn(page);
      await untilWallet(page, 250);
      assert.equal(await text(page, rivalWallet), '250 C');
      assert.deepEqual(await board(page), initial);
      await page.locator('#pass-spells-btn').click();
      await page.locator('#roll-btn').click();
      await commitMovement(page);
      await page.waitForFunction(() => document.querySelector('#board .token[data-participant="player"]').closest('.space').dataset.spaceId !== '0');
      await page.waitForFunction(() => {
        const summon = document.querySelector('#turn-summon');
        const cast = document.querySelector('#spells-btn');
        const exits = document.querySelectorAll('#pass-spells-btn, #end-btn');
        return summon && !summon.hidden && cast && !cast.hidden &&
          [...exits].some(control => !control.hidden && !control.disabled);
      });
      await concede(page);
      assert.deepEqual(await readProfile(page), before);
      const rematch = await begin(page, { first: 'rival', shuffle: shiftedShuffle, control: '#result-restart' });
      assert.notDeepEqual(rematch, initial);
      assert.equal(await text(page, playerWallet), '200 C');
      assert.equal(await text(page, rivalWallet), '200 C');
      await page.locator(`${openSelection}[data-placement="1"]`).waitFor();
      assert.equal(await page.locator('#setup-confirm-token').isEnabled(), false);
      assert.equal(await page.locator('#setup-protected-element').isVisible(), false);
      await page.keyboard.press('Escape');
      await assertTitle(page);
      assert.deepEqual(await readProfile(page), before);
    });

  await scenario('852×393 cancellation during coin, rapid relaunch, focus and accessible token controls',
    { viewport: landscape, hasTouch: true, isMobile: true }, async page => {
      const profile = await readProfile(page);
      await queueWords(page, [...identityShuffle, 0]);
      await page.locator('#play-btn').click();
      await page.locator('#setup-coin-dialog[open]').getByRole('button', { name: 'Cancel Setup' }).click();
      await assertTitle(page);
      assert.equal(await page.locator('#play-btn').evaluate(button => button === document.activeElement), true);
      await begin(page, { first: 'rival', shuffle: shiftedShuffle });
      await page.locator(`${openSelection}[data-placement="1"]`).waitFor();
      await assertDialogFit(page, openSelection);
      await selectToken(page, 'earth', { hold: true });
      assert(await page.locator('#setup-token-preview .setup-token-face').isVisible());
      await page.locator('#setup-confirm-token').scrollIntoViewIfNeeded();
      assert(await page.locator('#setup-confirm-token').isVisible());
      await page.locator(openSelection).getByRole('button', { name: 'Cancel Setup' }).click();
      await assertTitle(page);
      assert.deepEqual(await readProfile(page), profile);
      assert.equal(await page.locator('#setup-coin-dialog[open], #setup-token-dialog[open], #match-result-dialog[open]').count(), 0);
    });

  await scenario('invalid deck is rejected before Play', {}, async page => {
    await readProfile(page, 'shorten');
    await page.locator('#play-btn').click();
    await waitText(page, '#start-message', '1 card');
    await assertTitle(page);
    assert.equal(await page.locator('#setup-coin-dialog[open]').count(), 0);
  });

  await scenario('newly invalid deck is rejected after setup with an authoritative read', { reducedMotion: 'reduce' }, async page => {
    await begin(page);
    await page.locator(openSelection).waitFor();
    await readProfile(page, 'shorten');
    await selectToken(page, 'skip');
    await assertTitle(page);
    await waitText(page, '#start-message', '1 card');
    assert.equal(await page.locator('#match-result-dialog[open]').count(), 0);
  });

  await scenario('profile replacement during setup prevents launch', { reducedMotion: 'reduce' }, async page => {
    const old = await readProfile(page);
    await begin(page);
    await page.locator(openSelection).waitFor();
    const fresh = await resetProfileInOtherTab(page);
    assert.notEqual(fresh.profileId, old.profileId);
    if (await page.locator(openSelection).isVisible()) await selectToken(page, 'skip');
    await assertTitle(page);
    await waitText(page, '#start-message', 'profile changed');
    assert.deepEqual(await readProfile(page), fresh);
  });

  await scenario('read-only practice proceeds through setup with unavailable IndexedDB', { readOnly: true, reducedMotion: 'reduce' }, async page => {
    await page.locator('#profile-storage-status:visible').waitFor();
    await begin(page);
    await finishWithSkip(page);
    await untilWallet(page, 250);
  });

  await scenario('pending Audio and final profile reads cannot reopen or launch a canceled setup', { reducedMotion: 'reduce' }, async page => {
    const original = await readProfile(page);
    await page.evaluate(() => {
      const random = Math.random;
      window.gameplaySamples = 0;
      Math.random = () => { window.gameplaySamples++; return random(); };
      const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
      Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
        ...complete,
        set(callback) {
          if (!window.holdProfileRead || this.mode !== 'readonly') return complete.set.call(this, callback);
          window.holdProfileRead = false;
          return complete.set.call(this, event => { window.releaseProfileRead = () => callback.call(this, event); });
        },
      });
      window.holdProfileRead = true;
    });
    const pendingRead = () => page.waitForFunction(() => typeof window.releaseProfileRead === 'function');
    const releaseRead = () => page.evaluate(async () => {
      const release = window.releaseProfileRead;
      window.releaseProfileRead = undefined;
      release();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    await page.locator('#title-screen [data-audio-settings]').click();
    await pendingRead();
    await begin(page);
    await releaseRead();
    await page.locator(openSelection).waitFor();
    assert.equal(await page.locator('#audio-dialog[open]').count(), 0);
    await selectToken(page, 'skip');
    await page.locator(openFinal).waitFor();
    await page.evaluate(() => { window.holdProfileRead = true; });
    await pendingRead();
    assert.equal(await page.evaluate(() => window.gameplaySamples), 0);
    await page.locator(openFinal).getByRole('button', { name: 'Cancel Setup' }).click();
    await assertTitle(page);
    await releaseRead();
    assert.equal(await page.locator('#game-screen').isVisible(), false);
    assert.equal(await page.locator('#match-result-dialog[open], #setup-token-dialog[open]').count(), 0);
    assert.deepEqual(await readProfile(page), original);
  });

  await scenario('live Base victory credits the original profile once and the earned pack opens', { reducedMotion: 'reduce' }, async page => {
    const original = await readProfile(page);
    await begin(page);
    await finishWithSkip(page);
    await winAtBase(page);
    await waitText(page, '#reward-dialog .reward-status', 'Rewards saved.');
    const rewarded = await readProfile(page);
    const receipts = Object.values(rewarded.matchRewards);
    assert.equal(rewarded.profileId, original.profileId);
    assert.equal(rewarded.crystalShards, 260);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].reward.finalTotalPower, 6000);
    assert.equal(receipts[0].reward.cr, 60);
    const earned = rewarded.packs.find(pack => pack.id === receipts[0].reward.packId);
    assert.equal(earned.source, 'victory');
    assert.equal(earned.opening, null);
    await page.locator('#reward-dialog .reward-continue').click();
    const pick = page.locator('#match-result-dialog[open] #result-open-packs');
    await pick.click();
    await waitText(page, '#open-packs-dialog [data-pack-count]', '3');
    const back = page.getByRole('button', { name: 'Back to Results', exact: true });
    await back.click();
    assert.deepEqual(await readProfile(page), rewarded);
    await pick.click();
    await page.getByLabel('Unopened pack').selectOption(earned.id);
    await page.locator('#open-pack-btn').click();
    await page.locator('#reveal-all-btn').click();
    await waitText(page, '#open-packs-dialog .pack-status', 'All 9 cards revealed');
    const opened = await readProfile(page);
    assert.equal(opened.packs.find(pack => pack.id === earned.id).opening.cards.length, 9);
    assert.deepEqual(opened.packs.filter(pack => pack.id !== earned.id), original.packs);
    assert.deepEqual(opened.matchRewards, rewarded.matchRewards);
    assert.equal(opened.crystalShards, rewarded.crystalShards);
    await back.click();
    await page.locator('#result-title-btn').click();
    await assertTitle(page);
  });

  await scenario('a live match cannot award an old profile’s victory to its replacement', { reducedMotion: 'reduce' }, async page => {
    const old = await readProfile(page);
    await begin(page);
    await finishWithSkip(page);
    const replacement = await resetProfileInOtherTab(page);
    assert.notEqual(replacement.profileId, old.profileId);
    await winAtBase(page);
    await waitText(page, '#reward-dialog .reward-status', 'profile has been replaced');
    await page.locator('#reward-dialog .reward-retry').click();
    await waitText(page, '#reward-dialog .reward-status', 'profile has been replaced');
    await page.locator('#reward-dialog .reward-continue').click();
    await page.locator('#reward-dialog .reward-warning').waitFor();
    await page.locator('#reward-dialog .reward-continue').click();
    await page.locator('#match-result-dialog[open]').waitFor();
    assert.deepEqual(await readProfile(page), replacement);
  });

  await scenario('desktop persistent purchase, pack recovery, collection destruction and deck legality', {}, checkEconomy);
  await scenario('portrait persistent purchase, pack recovery, collection destruction and deck legality',
    { viewport: portrait, reducedMotion: 'reduce', hasTouch: true, isMobile: true }, checkEconomy);

  if (subdirectory) await scenario('production subdirectory resolves assets and completes an actual random launch',
    { reducedMotion: 'reduce' }, async page => {
      await page.locator('#play-btn').click();
      await page.locator(openSelection).waitFor();
      await selectToken(page, 'skip');
      await page.locator(openFinal).waitFor();
      await page.locator('#game-screen:not([hidden]):not([inert])').waitFor();
      assert.equal(await page.locator('#board .space').count(), 24);
    }, subdirectory);
} finally {
  await browser.close();
}
if (failures) process.exitCode = 1;
