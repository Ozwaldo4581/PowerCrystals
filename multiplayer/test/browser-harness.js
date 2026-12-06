import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createProfile, PROFILE_KEY } from '../../profile.js';
import { catalog } from '../catalog.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const repo = fileURLToPath(new URL('../../', import.meta.url));
const wrangler = join(project, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const vite = join(repo, 'node_modules', 'vite', 'bin', 'vite.js');

async function availablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

function start(args, cwd, env) {
  const child = spawn(process.execPath, args, {
    cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => { output = (output + chunk).slice(-12_000); });
  }
  const exit = new Promise(resolve => {
    child.once('error', error => { output += String(error); resolve({ code: 1 }); });
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  function running() { return child.exitCode === null && child.signalCode === null; }
  return {
    exit,
    running,
    output: () => output,
    async stop() {
      if (running()) child.kill();
      await Promise.race([exit, delay(2000, undefined, { ref: false })]);
      if (running()) child.kill('SIGKILL');
      await exit;
    },
  };
}

async function ready(service, url, expectedStatus) {
  for (let attempt = 0; attempt < 120 && service.running(); attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(600) });
      await response.body?.cancel();
      if (response.status === expectedStatus) return;
    } catch {
      // A loopback proxy can start listening before its child server is ready.
    }
    await delay(125);
  }
  assert.fail('Local server did not respond at ' + url + '\n' + service.output());
}

async function startBuiltGame(services, temporary, { workerEntry, workerVars = {} } = {}) {
  const appPort = await availablePort();
  const workerPort = await availablePort();
  const app = 'http://127.0.0.1:' + appPort;
  const worker = 'http://127.0.0.1:' + workerPort;
  const buildDir = join(temporary, 'dist');

  const build = start([vite, 'build', '--outDir', buildDir], repo, { VITE_MULTIPLAYER_ORIGIN: worker });
  services.push(build);
  const { code } = await build.exit;
  assert.equal(code, 0, 'Production frontend build failed\n' + build.output());

  const backend = start([wrangler, 'dev', ...(workerEntry ? [workerEntry] : []), '--ip', '127.0.0.1', '--port', String(workerPort), '--inspector-port', '0',
    '--persist-to', join(temporary, 'worker-storage'), '--var', 'ALLOWED_ORIGINS:' + app,
    ...Object.entries(workerVars).flatMap(([key, value]) => ['--var', key + ':' + value])], project, {
    CI: 'true', WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: join(temporary, 'wrangler.log'), XDG_CONFIG_HOME: temporary,
  });
  const frontend = start([vite, 'preview', '--host', '127.0.0.1', '--port', String(appPort), '--strictPort',
    '--outDir', buildDir], repo, {});
  services.push(backend, frontend);
  await Promise.all([ready(backend, worker, 404), ready(frontend, app, 200)]);
  return { frontendOrigin: app, workerOrigin: worker };
}

export function useBrowserHarness({ workerEntry, workerVars, reuseOrigin = true } = {}) {
  let browser;
  let frontendOrigin;
  let workerOrigin;
  let temporary;
  const services = [];

  before(async () => {
    if (reuseOrigin && process.env.POWER_CRYSTALS_BROWSER_ORIGIN) {
      frontendOrigin = process.env.POWER_CRYSTALS_BROWSER_ORIGIN;
      workerOrigin = process.env.POWER_CRYSTALS_BROWSER_WORKER_ORIGIN;
    } else {
      temporary = await mkdtemp(join(tmpdir(), 'power-crystals-pvp-browser-'));
      ({ frontendOrigin, workerOrigin } = await startBuiltGame(services, temporary, { workerEntry, workerVars }));
    }
    const systemChromium = '/usr/bin/chromium';
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || (existsSync(systemChromium) ? systemChromium : undefined),
    });
  }, { timeout: 60_000 });

  after(async () => {
    await browser?.close();
    await Promise.all(services.map(service => service.stop()));
    if (temporary) await rm(temporary, { recursive: true, force: true, maxRetries: 5 });
  });

  return {
    get frontendOrigin() { return frontendOrigin; },
    get workerOrigin() { return workerOrigin; },
    page: (t, viewport, options) => browserPage(browser, t, viewport, options),
  };
}

async function browserPage(browser, t, viewport, { mobile = false } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(mobile && { isMobile: true, hasTouch: true }) });
  t.after(() => context.close());
  context.setDefaultTimeout(12_000);
  const page = await context.newPage();
  const errors = [];
  const snapshots = [];
  const messages = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', socket => {
    socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(payload.toString());
      if (message.type === 'snapshot') snapshots.push(message.room);
      if (message.type === 'error') messages.push(message.code);
    });
  });
  t.after(() => assert.deepEqual(errors, [], 'No uncaught browser errors'));
  return { context, page, snapshots, messages };
}

function profileFixture(label, recipe) {
  const profile = createProfile(catalog.decksById);
  const id = 'browser-test-rival-deck';
  for (const [cardId, quantity] of Object.entries(recipe)) {
    profile.collection[cardId] = Math.max(profile.collection[cardId] ?? 0, quantity);
  }
  profile.decks[id] = { id, name: label, cards: recipe };
  return { profile, id };
}

export async function useSavedDecks(page, label, recipe = catalog.decksById.rival_fixed.recipe) {
  const { profile, id } = profileFixture(label, recipe);
  await page.addInitScript(({ key, profile }) => {
    const seeded = 'power-crystals.pvp-browser-fixture-initialized';
    if (!sessionStorage.getItem(seeded)) {
      localStorage.setItem(key, JSON.stringify(profile));
      sessionStorage.setItem(seeded, 'true');
    }
  }, { key: PROFILE_KEY, profile });
  return id;
}

export async function waitForCondition(predicate, description, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  do {
    const result = predicate();
    if (result) return result;
    await delay(25);
  } while (Date.now() < deadline);
  assert.fail('Timed out waiting for ' + description);
}

export const roomNow = client => client.snapshots.at(-1);
export const waitForRoom = (client, predicate, description) => waitForCondition(() => {
  const room = roomNow(client);
  return room && predicate(room) && room;
}, description);
