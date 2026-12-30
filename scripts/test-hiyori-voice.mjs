import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const root = new URL("../", import.meta.url);
const preview = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  cwd: root, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  preview.stdout.on("data", chunk => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
    if (url) resolve(url[0]);
  });
  preview.on("error", reject);
  preview.once("exit", code => reject(new Error("Voice test preview exited: " + code)));
});
const evidence = "test-results/hiyori-voice";
await mkdir(evidence, { recursive: true });

function useSyntheticAudio({ unsupported, initialMode }) {
  const OriginalAudio = window.Audio;
  const realCreate = URL.createObjectURL.bind(URL);
  const realRevoke = URL.revokeObjectURL.bind(URL);
  const fixture = window.voiceFixture = {
    requests: [], streams: [], outputs: [], created: [], revoked: [], queued: [],
    mode: initialMode,
  };
  window.Audio = function (...args) {
    const audio = new OriginalAudio(...args);
    fixture.outputs.push(audio);
    return audio;
  };
  URL.createObjectURL = blob => {
    const url = realCreate(blob);
    fixture.created.push({ url, bytes: blob.size });
    return url;
  };
  URL.revokeObjectURL = url => {
    fixture.revoked.push(url);
    realRevoke(url);
  };
  // Replace capture in every context, including the unsupported-engine case.
  // The fixture never calls the host's getUserMedia.
  if (!navigator.mediaDevices) Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {} });
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value(constraints) {
    fixture.requests.push(constraints);
    if (fixture.mode === "denied") return Promise.reject(new DOMException("Fixture denial", "NotAllowedError"));
    const sound = new AudioContext();
    const output = sound.createMediaStreamDestination();
    const oscillator = sound.createOscillator();
    const gain = sound.createGain();
    oscillator.frequency.value = 180;
    gain.gain.value = .05;
    oscillator.connect(gain).connect(output);
    oscillator.start();
    void sound.resume();
    fixture.streams.push(output.stream);
    if (fixture.mode === "delayed") return new Promise(resolve => fixture.queued.push(() => resolve(output.stream)));
    return Promise.resolve(output.stream);
  } });
  if (unsupported) Object.defineProperty(window, "MediaRecorder", { configurable: true, value: undefined });
}

async function prepare(browser, settings = {}) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 }, serviceWorkers: "block", reducedMotion: "reduce",
  });
  await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  // Only these two new assets are absent until the release inventory is regenerated.
  await context.route(/\/assets\/hiyori-voice\.(?:js|css)$/u, async route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    await route.fulfill({
      body: await readFile(new URL(name, root)),
      contentType: name.endsWith(".js") ? "text/javascript" : "text/css",
    });
  });
  await context.addInitScript(useSyntheticAudio, { initialMode: "ready", ...settings });
  const page = await context.newPage();
  await page.clock.install();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice && window.HiyoriVoice);
  assert.deepEqual(await page.evaluate(() => voiceFixture.requests), []);
  return { context, page, errors };
}

const panel = page => page.locator("#hy-practice [data-hy-voice]");
const control = (page, name) => panel(page).locator('[data-voice-action="' + name + '"]');
const action = (page, name) => page.locator('#hy-practice [data-hy-action="' + name + '"]');
const status = page => panel(page).locator("[data-voice-status]");
const appAudio = "#hy-practice > audio";
const fixtureState = page => page.evaluate(() => ({
  requests: voiceFixture.requests,
  tracks: voiceFixture.streams.flatMap(stream => stream.getTracks()).map(track => track.readyState),
  created: voiceFixture.created, revoked: voiceFixture.revoked,
}));

async function shadow(page, lesson = 13) {
  assert.equal(await page.evaluate(lesson => window.HiyoriPractice.start({ lesson, mode: "deep", revisit: ["shadow"] }), lesson), true);
  assert.equal(await panel(page).count(), 1);
}
async function openPanel(page) {
  await panel(page).locator("summary").click();
  await status(page).waitFor();
}

async function recordShort(page) {
  await control(page, "record").click();
  await control(page, "stop").waitFor();
  // Allow actual synthetic audio frames to reach the browser encoder.
  await page.waitForTimeout(450);
  await control(page, "stop").click();
  await control(page, "own").waitFor();
}

async function chromiumAudio(browser) {
  const { context, page, errors } = await prepare(browser);
  try {
    for (const lesson of [13, 14, 15, 16, 17, 18, 19, 20]) {
      await shadow(page, lesson);
      await panel(page).locator("summary").focus();
      await page.keyboard.press("Enter");
      assert.match(await panel(page).textContent(), /只供今題重聽，離開即刪除。不會上傳/u);
      assert.deepEqual((await fixtureState(page)).requests, []);
      await page.keyboard.press("Escape");
      await page.locator("#hy-practice").waitFor({ state: "hidden" });
    }
    await shadow(page);
    await openPanel(page);
    await control(page, "record").evaluate(button => button.click());
    assert.deepEqual((await fixtureState(page)).requests, [], "Programmatic activation cannot request the microphone");
    await action(page, "play").click();
    await page.waitForFunction(selector => !document.querySelector(selector).paused, appAudio);
    await control(page, "record").focus();
    await page.keyboard.press("Enter");
    await control(page, "stop").waitFor();
    assert.equal(await page.locator(appAudio).evaluate(audio => audio.paused), true);
    assert.match(await status(page).textContent(), /錄音中/u);
    assert.deepEqual((await fixtureState(page)).requests, [{ audio: true }]);
    assert.deepEqual((await fixtureState(page)).tracks, ["live"]);
    await page.screenshot({ path: evidence + "/chromium-320-recording.png" });
    await page.waitForTimeout(500);
    await control(page, "stop").click();
    await control(page, "own").waitFor();
    const recorded = await fixtureState(page);
    assert.deepEqual(recorded.tracks, ["ended"]);
    assert.ok(recorded.created[0].bytes > 0);
    assert.deepEqual(recorded.revoked, []);
    const readyBounds = await Promise.all(["own", "reference", "record", "delete"].map(name => control(page, name).boundingBox()));
    assert.equal(readyBounds[0].y, readyBounds[1].y, "Replay controls fit together at 320px");
    assert.equal(readyBounds[2].y, readyBounds[3].y, "Record and delete controls share a row at 320px");
    assert.ok(readyBounds[0].y < readyBounds[2].y, "The comparison actions take visual priority");
    await control(page, "delete").scrollIntoViewIfNeeded();
    await page.screenshot({ path: evidence + "/chromium-320-ready.png" });
    await control(page, "own").click();
    await page.waitForFunction(() => voiceFixture.outputs.some(audio => !audio.paused && audio.currentTime > .01));
    assert.equal(await page.locator(appAudio).evaluate(audio => audio.paused), true);
    await control(page, "reference").click();
    await page.waitForFunction(selector => {
      const media = document.querySelector(selector);
      return !media.paused && !media.seeking && media.currentTime >= 64.60 && media.currentTime < 65.60;
    }, appAudio);
    assert.equal(await page.evaluate(() => voiceFixture.outputs.every(audio => audio.paused)), true);
    assert.equal(await action(page, "reveal").isVisible(), true);
    await action(page, "reveal").click();
    assert.equal(await control(page, "own").isVisible(), true, "Moving the same step's markup retains its local take");
    await control(page, "delete").click();
    assert.deepEqual((await fixtureState(page)).revoked, [recorded.created[0].url]);
    assert.equal(await page.locator(appAudio).evaluate(audio => audio.paused), true);

    await control(page, "record").click();
    await control(page, "stop").waitFor();
    await page.waitForTimeout(600);
    await page.clock.runFor(15100);
    await control(page, "own").waitFor();
    assert.deepEqual((await fixtureState(page)).tracks, ["ended", "ended"], "Automatic cutoff ends capture");
    const atLimit = (await fixtureState(page)).created.at(-1).url;
    await panel(page).locator("summary").click();
    assert.ok((await fixtureState(page)).revoked.includes(atLimit));

    await openPanel(page);
    await control(page, "record").click();
    await control(page, "stop").waitFor();
    assert.equal((await fixtureState(page)).tracks.at(-1), "live");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
    assert.equal((await fixtureState(page)).tracks.at(-1), "ended", "A hidden tab immediately relinquishes the active stream");
    assert.equal((await fixtureState(page)).created.length, 2);

    await recordShort(page);
    const beforeExit = await fixtureState(page);
    assert.equal(await page.evaluate(() => [localStorage, sessionStorage].some(storage =>
      Object.keys(storage).some(key => storage.getItem(key)?.includes("blob:")))), false);
    await page.evaluate(() => window.addEventListener("pagehide", () => {
      const disposed = voiceFixture.created.every(({ url }) => voiceFixture.revoked.includes(url)) &&
        voiceFixture.streams.every(stream => stream.getTracks().every(track => track.readyState === "ended"));
      // Carry only a test assertion across the document replacement.
      sessionStorage.setItem("test-voice-navigation-disposed", String(disposed));
    }, { once: true }));
    await page.goto(base + "/?voice-navigation");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("test-voice-navigation-disposed")), "true");
    assert.ok(beforeExit.created.length >= 3);
    assert.deepEqual(errors, []);
    console.log("PASS Chromium eight shadow slots, native recording/replay, reference exclusion, 15-second cutoff, disclosure and navigation cleanup");
  } finally {
    await context.close();
  }
}

async function races(browser) {
  const { context, page, errors } = await prepare(browser, { initialMode: "delayed" });
  try {
    for (const exit of ["cancel", "skip", "owner", "hidden", "timeout"]) {
      await shadow(page, 14);
      await openPanel(page);
      await control(page, "record").click();
      await control(page, "cancel").waitFor();
      if (exit === "cancel") await panel(page).locator("summary").click();
      if (exit === "skip") await action(page, "skip").click();
      if (exit === "owner") await page.evaluate(() => window.dispatchEvent(new Event("hy:owner")));
      if (exit === "hidden") await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      if (exit === "timeout") {
        await page.clock.runFor(30100);
        assert.match(await status(page).textContent(), /已逾時/u);
      }
      await page.evaluate(() => voiceFixture.queued.shift()());
      await page.waitForFunction(() => voiceFixture.streams.every(stream =>
        stream.getTracks().every(track => track.readyState === "ended")));
      const state = await fixtureState(page);
      assert.equal(state.created.length, 0, exit);
      if (exit === "hidden") await page.evaluate(() => { delete document.hidden; });
      if (await page.locator("#hy-practice").isVisible()) {
        await action(page, "close").first().click();
        await page.locator("#hy-practice").waitFor({ state: "hidden" });
      }
    }
    await shadow(page);
    await openPanel(page);
    await page.evaluate(() => { voiceFixture.mode = "denied"; });
    await control(page, "record").click();
    await page.waitForFunction(() => /照常/.test(document.querySelector("[data-voice-status]").textContent));
    assert.equal(await action(page, "skip").isEnabled(), true);
    assert.deepEqual(errors, []);
    console.log("PASS late grants after disclosure collapse, skip, account switch, hidden tab and permission timeout, plus explicit denial");
  } finally {
    await context.close();
  }
}

async function invitation(browser) {
  const { context, page, errors } = await prepare(browser);
  try {
    await page.evaluate(() => window.HiyoriPractice.start({ lesson: 15, mode: "quick" }));
    await action(page, "skip").click();
    assert.equal(await panel(page).isVisible(), false);
    await action(page, "play").click();
    await panel(page).waitFor();
    assert.deepEqual((await fixtureState(page)).requests, []);
    await openPanel(page);
    await recordShort(page);
    await control(page, "reference").click();
    await page.waitForFunction(selector => {
      const media = document.querySelector(selector);
      return !media.paused && !media.seeking && media.currentTime >= 141.09 && media.currentTime < 142.09;
    }, appAudio);
    await action(page, "invite-short").filter({ hasText: "我試過了" }).click();
    const media = await fixtureState(page);
    assert.ok(media.revoked.includes(media.created[0].url));
    assert.equal(await panel(page).count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS invitation recording only after first listening, Miller's reference, and deletion before the exact-word exercise");
  } finally {
    await context.close();
  }
}

async function unsupported(browser) {
  const { context, page, errors } = await prepare(browser, { unsupported: true });
  try {
    await shadow(page, 20);
    await openPanel(page);
    assert.match(await status(page).textContent(), /無法錄音.*自評/u);
    assert.equal(await control(page, "record").isVisible(), false);
    assert.equal(await action(page, "skip").isEnabled(), true);
    await action(page, "text").click();
    assert.equal(await panel(page).count(), 0);
    assert.match(await page.locator("#hy-practice").textContent(), /大阪/u);
    assert.deepEqual((await fixtureState(page)).requests, []);
    assert.deepEqual(errors, []);
    console.log("PASS WebKit 320px unsupported-recorder fallback and continued text-only oral practice");
  } finally {
    await context.close();
  }
}

const chrome = await chromium.launch();
const safari = await webkit.launch();
try {
  await chromiumAudio(chrome);
  await races(chrome);
  await invitation(chrome);
  await unsupported(safari);
} finally {
  await Promise.all([chrome.close(), safari.close()]);
  preview.kill();
}

