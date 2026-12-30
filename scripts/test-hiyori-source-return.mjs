import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const output = "test-results/hiyori-source-return";
await mkdir(output, { recursive: true });
const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", buffer => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(buffer));
    if (url) resolve(url[0]);
  });
  server.once("error", reject);
  server.once("exit", code => reject(new Error("Source server exited with " + code)));
});
const key = "jpy5-hiyori-return-v1";
const ownerKey = "jpy5-sync-local-owner";
const notes = "/chapter-15-notes.html#ch15-grammar-dakejanaku";
const browsers = [];

async function setup(browser, viewport, hasTouch) {
  const context = await browser.newContext({ viewport, hasTouch, serviceWorkers: "block" });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  return { context, page };
}

async function waitForSettledNote(page) {
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const heading = document.getElementById("ch15-grammar-dakejanaku");
    const toolbar = document.querySelector(".hy-notes-toolbar")?.getBoundingClientRect();
    const strip = document.querySelector(".hy-source-return:not([hidden])")?.getBoundingClientRect();
    const clearance = Math.max(toolbar?.height ? toolbar.bottom : 0, strip?.height ? strip.bottom : 0);
    const top = heading?.getBoundingClientRect().top;
    if (!(top >= clearance && top < innerHeight * .55)) {
      delete window.hiyoriTestClearSince;
      return false;
    }
    window.hiyoriTestClearSince ??= performance.now();
    return performance.now() - window.hiyoriTestClearSince >= 360;
  });
  await page.evaluate(() => { delete window.hiyoriTestClearSince; });
}

function returnButton(page) {
  return page.locator(".hy-source-return button");
}

async function checkVisible(page) {
  const button = returnButton(page);
  await button.waitFor();
  const bounds = await button.boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 84 && bounds.height >= 44 && bounds.x >= 0);
  assert.ok(bounds.x + bounds.width <= page.viewportSize().width);
  assert.equal(await button.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === element;
  }), true, "physical control can be hit");
}

async function seedDestination(page, target, overrides = {}, options = {}) {
  const from = "/?test-source=1#lessons";
  await page.goto(base + from, { waitUntil: "domcontentloaded" });
  await page.evaluate(({ key, target, from, overrides, ownerKey, direct }) => {
    localStorage.removeItem(ownerKey);
    sessionStorage.setItem(key, JSON.stringify({
      owner: "guest", target, from, position: 3, label: "返回練習", at: Date.now(), ...overrides,
    }));
    if (direct) return;
    const a = document.createElement("a");
    a.href = target;
    a.id = "test-source-link";
    a.textContent = "查看教材";
    document.body.prepend(a);
  }, { key, target, from, overrides, ownerKey, direct: options.direct });
  if (options.direct) await page.goto(base + target, { waitUntil: "domcontentloaded" });
  else await page.locator("#test-source-link").click();
  await page.waitForLoadState("load");
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    browsers.push(browser);
    for (const device of [
      { name: "320-touch", viewport: { width: 320, height: 568 }, touch: true },
      { name: "390-touch", viewport: { width: 390, height: 844 }, touch: true },
      { name: "desktop", viewport: { width: 1280, height: 900 }, touch: false },
    ]) {
      const { context, page } = await setup(browser, device.viewport, device.touch);
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.HiyoriPractice);
      assert.equal(await page.evaluate(() => window.HiyoriPractice.start({ lesson: 15, mode: "quick" })), true);
      const reveal = page.locator('[data-hy-action="reveal"]');
      if (await reveal.isVisible()) await reveal.click();
      await page.locator('[data-hy-option="0"]').click();
      const feedback = page.locator("#hy-practice[open] [data-hy-feedback]");
      assert.match(await feedback.textContent(), /後半句說不能試打/);
      await page.locator("#hy-practice a[data-hy-source]").click();
      await page.waitForURL(base + notes);
      await checkVisible(page);
      await waitForSettledNote(page);
      if (device.touch) {
        await page.evaluate(async () => {
          await document.fonts.ready;
          const toolbar = document.querySelector(".hy-source-return");
          toolbar.style.minHeight = toolbar.getBoundingClientRect().height + 28 + "px";
        });
        await waitForSettledNote(page);
      }
      const bounds = await page.locator("#ch15-grammar-dakejanaku").boundingBox();
      const strip = await page.locator(".hy-source-return").boundingBox();
      assert.ok(bounds.y >= strip.y + strip.height - 1, "the linked heading is clear of the return lane");
      assert.equal(await returnButton(page).textContent(), "回第 1 題");
      await page.screenshot({ path: output + "/" + engine.name() + "-" + device.name + "-grammar.png" });
      if (device.touch) await returnButton(page).tap();
      else {
        await page.keyboard.press("Tab");
        // The return action is the first control; focus explicitly if navigation preserves an earlier focus origin.
        if (!await returnButton(page).evaluate(button => document.activeElement === button)) await returnButton(page).focus();
        await page.keyboard.press("Enter");
      }
      await page.waitForURL(base + "/");
      await feedback.waitFor();
      assert.match(await feedback.textContent(), /後半句說不能試打/);
      assert.equal(await page.evaluate(() => document.querySelector("#hy-practice").contains(document.activeElement)), true);
      assert.equal(await page.evaluate(key => sessionStorage.getItem(key), key), null, "the successful return consumes the token");
      await page.goForward({ waitUntil: "load" });
      await page.waitForURL(base + notes);
      assert.equal(await returnButton(page).isVisible(), false, "Forward does not resurrect the consumed return");

      await page.goto(base + notes);
      await waitForSettledNote(page);
      if (device.touch) {
        const backToLesson = page.getByRole("link", { name:"第 15 課 · 文法，返回課程總覽" });
        await backToLesson.waitFor();
        assert.equal(await backToLesson.getAttribute("href"), "chapter-15.html");
        const area = await backToLesson.boundingBox();
        assert(area.height >= 44 && area.y >= 0);
      }
      if (device.touch) {
        const initial = await page.evaluate(() => scrollY);
        await page.mouse.move(device.viewport.width * .6, device.viewport.height * .65);
        await page.mouse.wheel(0, 480);
        const moved = y => scrollY - y >= 12;
        if (!await page.waitForFunction(moved, initial, { timeout: 1500 }).then(() => true, () => false)) {
          await page.keyboard.press("PageDown");
          await page.waitForFunction(moved, initial);
        }
        const manual = await page.evaluate(() => scrollY);
        await page.evaluate(() => {
          const toolbar = document.querySelector(".hy-notes-toolbar");
          toolbar.style.top = "64px";
          window.dispatchEvent(new Event("resize"));
        });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const after = await page.evaluate(() => ({
          y: scrollY,
          title: document.getElementById("ch15-grammar-dakejanaku").getBoundingClientRect().top,
          clearance: document.querySelector(".hy-notes-toolbar").getBoundingClientRect().bottom,
        }));
        assert(after.title < after.clearance && after.y >= manual - 2,
          "Changing the sticky inset does not pull the learner back to a released anchor");
        await page.getByRole("link", { name:"第 15 課 · 文法，返回課程總覽" }).click();
        await page.waitForURL(base + "/chapter-15.html");
      }

      for (const module of ["textbook", "reading"]) {
        const destination = "/chapter-15-" + module + ".html";
        await seedDestination(page, destination, { position: null });
        await checkVisible(page);
        assert.equal(await returnButton(page).textContent(), "返回練習");
        const dock = page.locator(module === "reading" ? ".reading-audio-dock:visible, .reading-audio-workspace:visible"
          : "[data-play-context]:visible, .listening-audio-dock:visible, .audio-workspace:visible").first();
        await dock.waitFor();
        const player = await dock.boundingBox();
        const strip = await page.locator(".hy-source-return").boundingBox();
        assert.ok(player.y >= strip.y + strip.height, module + " controls stay clear of the return lane");
        await page.screenshot({ path: output + "/" + engine.name() + "-" + device.name + "-" + module + ".png" });
        await page.goBack();
        await page.waitForURL(base + "/?test-source=1#lessons");
      }
      await context.close();
      console.log("PASS " + engine.name() + " " + device.name + " anchored grammar feedback return, source media controls and one-use");
    }

    const { context, page } = await setup(browser, { width: 390, height: 844 }, true);
    const absent = async (overrides, options) => {
      await seedDestination(page, notes, overrides, options);
      assert.equal(await returnButton(page).isVisible(), false);
    };
    await absent({}, { direct: true });
    await absent({ from: "/?test-source=2#lessons" });
    await absent({ from: "https://example.test/?test-source=1" });
    await absent({ target: "/chapter-15-notes.html#speak-listen" });
    await absent({ owner: "other" });
    await absent({ at: Date.now() - 86400001 });
    await seedDestination(page, notes);
    await checkVisible(page);
    await page.evaluate(ownerKey => {
      localStorage.setItem(ownerKey, "other");
      window.dispatchEvent(new Event("hy:owner"));
    }, ownerKey);
    assert.equal(await returnButton(page).isVisible(), false);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), key), null);
    await seedDestination(page, notes);
    await checkVisible(page);
    await page.evaluate(() => { location.hash = "#speak-listen"; });
    await returnButton(page).waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), key), null, "new fragment visit retires the return");
    await context.close();
    console.log("PASS " + engine.name() + " source return rejects direct, stale, wrong account, different path/referrer and later hash visits");
  }
} finally {
  await Promise.allSettled(browsers.map(browser => browser.close()));
  server.kill();
}
