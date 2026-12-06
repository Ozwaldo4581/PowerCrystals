import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { get } from "node:https";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const project = fileURLToPath(new URL("../", import.meta.url));
const wrangler = join(project, "node_modules", "wrangler", "bin", "wrangler.js");
const title = "Power Crystals — Multiplayer Connectivity Test";
const button = (view, name) => view.getByRole("button", { name, exact: true });
const status = (view, id, value) => view.locator(id).filter({ hasText: value }).waitFor();

async function availablePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

function responds(origin) {
  return new Promise(resolve => {
    const request = get(origin, { rejectUnauthorized: false, timeout: 750 }, response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.once("error", () => resolve(false));
    request.once("timeout", () => request.destroy());
  });
}

async function startWorker({ ttl } = {}) {
  const port = await availablePort();
  const origin = `https://127.0.0.1:${port}`;
  const externalOrigin = `https://localhost:${port}`;
  const persistence = mkdtempSync(join(tmpdir(), "power-crystals-browser-"));
  const args = [
    wrangler, "dev", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", "0",
    "--local-protocol", "https", "--persist-to", persistence,
    "--var", `ALLOWED_ORIGINS:${externalOrigin}`,
  ];
  if (ttl) args.push("--var", `ROOM_TTL_MS:${ttl}`);
  const child = spawn(process.execPath, args, {
    cwd: project,
    env: {
      ...process.env,
      CI: "true",
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_LOG_PATH: join(persistence, "wrangler.log"),
      XDG_CONFIG_HOME: persistence,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => { output = (output + chunk).slice(-6000); });
  }
  let stopped = false;
  const exit = new Promise(resolve => {
    child.once("exit", () => { stopped = true; resolve(); });
    child.once("error", error => { stopped = true; output += error.message; resolve(); });
  });
  async function stop() {
    if (!stopped) {
      child.kill();
      await Promise.race([exit, delay(2000, undefined, { ref: false })]);
      if (!stopped) child.kill("SIGKILL");
      await exit;
    }
    await rm(persistence, { recursive: true, force: true, maxRetries: 5 });
  }
  for (let attempt = 0; attempt < 100 && !stopped; attempt++) {
    if (await responds(origin)) return { origin, externalOrigin, stop };
    await delay(150);
  }
  await stop();
  throw new Error(`Local Wrangler did not start:\n${output}`);
}

let browser;
let worker;

before(async () => {
  const systemChromium = "/usr/bin/chromium";
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync(systemChromium) ? systemChromium : undefined),
    // Wrangler dev uses a self-signed certificate, including on its WSS listener.
    args: ["--ignore-certificate-errors"],
  });
  worker = await startWorker();
}, { timeout: 35_000 });

after(async () => {
  await browser?.close();
  await worker?.stop();
});

async function openContext(t, options = {}) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(10_000);
  const errors = [];
  context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, [], "browser should have no uncaught page errors");
  });
  return context;
}

async function assertViewport(page) {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    "the layout should fit without horizontal document scrolling",
  );
}

async function activateWithKeyboard(page, control) {
  for (let index = 0; index < 12; index++) {
    await page.keyboard.press("Tab");
    if (await control.evaluate(element => document.activeElement === element)) {
      await page.keyboard.press("Enter");
      return;
    }
  }
  assert.fail("Create Room should be reachable with Tab");
}

async function roomCode(view) {
  await status(view, "#connection-status", /^Connected$/);
  const code = await view.getByRole("textbox", { name: "Room invitation code" }).inputValue();
  assert.match(code, /^[A-F0-9]{24}$/);
  return code;
}

async function joinRoom(view, code) {
  await view.getByRole("textbox", { name: "Invitation code", exact: true }).fill(code);
  await button(view, "Join Room").click();
  await status(view, "#connection-status", /^Connected$/);
}

async function checkCounter(view, expected) {
  await status(view, "#shared-counter", new RegExp(`^${expected}$`));
}

async function currentRevision(view) {
  return Number(await view.locator("#state-revision").textContent());
}

async function readyBoth(first, second) {
  await button(first, "Ready").click();
  await button(second, "Ready").click();
  await status(first, "#player-2-readiness", /^Ready$/);
  await status(second, "#player-1-readiness", /^Ready$/);
}

test("desktop and mobile clients share turns and recover both seats across refresh and reopen", { timeout: 40_000 }, async t => {
  const desktop = await openContext(t, { viewport: { width: 1366, height: 768 } });
  const mobile = await openContext(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await desktop.grantPermissions(["clipboard-read", "clipboard-write"], { origin: worker.origin });
  await mobile.addInitScript(() => {
    // Leave this context's recovery to the manual button after the network returns.
    window.addEventListener("online", event => event.stopImmediatePropagation(), { once: true });
  });
  const first = await desktop.newPage();
  let second = await mobile.newPage();
  await Promise.all([first.goto(worker.origin), second.goto(worker.origin)]);
  assert.equal(await first.title(), title);
  await first.getByRole("heading", { name: "Power Crystals", exact: true }).waitFor();
  await assertViewport(first);
  await assertViewport(second);
  await first.bringToFront();
  await activateWithKeyboard(first, button(first, "Create Room"));
  const code = await roomCode(first);
  await status(first, "#room-status", "Waiting for a friend");
  assert.equal(await first.locator("#connection-status").evaluate(
    element => Boolean(element.closest('[role="status"], [aria-live]')),
  ), true, "connection changes should be announced");
  await button(first, "Copy invitation code").click();
  assert.equal(await first.evaluate(() => navigator.clipboard.readText()), code);
  await second.getByRole("textbox", { name: "Invitation code", exact: true }).fill("0".repeat(24));
  await button(second, "Join Room").click();
  await status(second, "#feedback", /room.*(found|exist|code)/i);
  await joinRoom(second, code);
  await status(first, "#participant-identity", /Player 1/);
  await status(second, "#participant-identity", /Player 2/);
  await status(first, "#player-2-connection", /^Connected$/);
  await status(second, "#player-1-connection", /^Connected$/);
  await status(second, "#room-status", "Waiting for readiness");
  assert.equal(await button(first, "Take Turn").isDisabled(), true);
  assert.equal(await button(second, "Take Turn").isDisabled(), true);
  await readyBoth(first, second);
  await status(first, "#active-participant", /^Player 1$/);
  await status(first, "#room-status", "Your turn");
  await status(second, "#room-status", /Opponent.s turn/);
  assert.equal(await button(second, "Take Turn").isDisabled(), true);

  let revision = await currentRevision(first);
  for (let counter = 1; counter <= 6; counter++) {
    const acting = counter % 2 === 1 ? first : second;
    await button(acting, "Take Turn").click();
    await Promise.all([checkCounter(first, counter), checkCounter(second, counter)]);
    assert.equal(await currentRevision(first), ++revision);
    assert.equal(await currentRevision(second), revision);
  }

  await first.reload();
  assert.equal(await roomCode(first), code);
  await status(first, "#participant-identity", /Player 1/);
  await checkCounter(first, 6);
  assert.equal(await currentRevision(first), revision);

  await second.close();
  await status(first, "#player-2-connection", /^Disconnected$/);
  assert.equal(await button(first, "Take Turn").isDisabled(), true);
  second = await mobile.newPage();
  await second.goto(worker.origin);
  assert.equal(await roomCode(second), code);
  await status(second, "#participant-identity", /Player 2/);
  await checkCounter(second, 6);
  assert.equal(await currentRevision(second), revision);
  await assertViewport(second);

  await mobile.setOffline(true);
  await status(first, "#player-2-connection", /^Disconnected$/);
  await status(second, "#connection-status", /^Disconnected$/);
  await mobile.setOffline(false);
  await second.waitForFunction(() => navigator.onLine);
  await button(second, "Reconnect").click();
  await status(second, "#connection-status", /^Connected$/);
  await status(first, "#player-2-connection", /^Connected$/);
  await checkCounter(second, 6);
  assert.equal(await currentRevision(second), revision);

  await button(first, "Take Turn").click();
  await Promise.all([checkCounter(first, 7), checkCounter(second, 7)]);

  await button(second, "Leave Room").click();
  await status(first, "#connection-status", "Room closed");
  await status(second, "#connection-status", "Room closed");
  await button(second, "Create Room").waitFor();
  await second.reload();
  await button(second, "Create Room").waitFor();
  assert.equal(await button(second, "Create Room").isEnabled(), true);
});

test("a configured HTTPS client in a cross-site iframe uses real WSS even with browser storage blocked", { timeout: 30_000 }, async t => {
  const context = await openContext(t, { viewport: { width: 720, height: 1000 } });
  await context.addInitScript(() => {
    if (window.top !== window) {
      Object.defineProperty(window, "localStorage", {
        get() { throw new DOMException("Storage access is blocked", "SecurityError"); },
      });
    }
  });
  // Serve the production static assets from a different origin, with the upload's
  // backend configuration pointing to the local test deployment.
  const configuration = await readFile(new URL("../public/backend-config.js", import.meta.url), "utf8");
  const externalConfiguration = configuration.replace(
    'export const configuredBackendOrigin = "";',
    `export const configuredBackendOrigin = ${JSON.stringify(worker.origin)};`,
  );
  assert.notEqual(configuration, externalConfiguration);
  await context.route(`${worker.externalOrigin}/backend-config.js`, route => route.fulfill({
    contentType: "text/javascript",
    body: externalConfiguration,
  }));
  const container = await context.newPage();
  const sockets = [];
  container.on("websocket", socket => sockets.push(new URL(socket.url())));
  const other = await openContext(t);
  const guest = await other.newPage();
  await Promise.all([container.goto(worker.origin), guest.goto(worker.origin)]);
  await container.setContent(`<!doctype html><html lang="en"><title>External test host</title>
    <iframe title="External client" src="${worker.externalOrigin}" width="360" height="800"></iframe>`);
  const frame = container.frameLocator('iframe[title="External client"]');
  await frame.getByRole("heading", { name: "Power Crystals", exact: true }).waitFor();
  await button(frame, "Create Room").click();
  const code = await roomCode(frame);
  await status(frame, "#storage-status", "Browser storage is unavailable");
  await button(frame, "Copy invitation code").click();
  await status(frame, "#feedback", "Invitation code selected");
  const selection = await frame.getByRole("textbox", { name: "Room invitation code" })
    .evaluate(input => input.value.slice(input.selectionStart, input.selectionEnd));
  assert.equal(selection, code);
  await joinRoom(guest, code);
  await readyBoth(frame, guest);
  await button(frame, "Take Turn").click();
  await Promise.all([checkCounter(frame, 1), checkCounter(guest, 1)]);
  await context.setOffline(true);
  await status(guest, "#player-1-connection", /^Disconnected$/);
  await status(frame, "#connection-status", /^Disconnected$/);
  await context.setOffline(false);
  await status(frame, "#connection-status", /^Connected$/);
  await status(frame, "#participant-identity", /Player 1/);
  await status(guest, "#player-1-connection", /^Connected$/);
  await checkCounter(frame, 1);
  assert.ok(sockets.some(socket => socket.protocol === "wss:" && socket.origin === worker.origin.replace("https:", "wss:")));
});

test("a server-expired room gives the 320px client recovery feedback", { timeout: 30_000 }, async t => {
  const expiringWorker = await startWorker({ ttl: 2500 });
  t.after(expiringWorker.stop);
  const context = await openContext(t, { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(expiringWorker.origin);
  await button(page, "Create Room").click();
  await roomCode(page);
  await status(page, "#connection-status", "Room expired");
  await button(page, "Create Room").waitFor();
  assert.equal(await button(page, "Create Room").isEnabled(), true);
  await assertViewport(page);
});
