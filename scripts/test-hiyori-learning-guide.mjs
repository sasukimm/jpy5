import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", output => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(output));
    if (url) resolve(url[0]);
  });
  server.once("error", reject);
  server.once("exit", code => reject(new Error("Guide server exited with " + code)));
});
const key = "jpy5-learning-guide-checklist-v1";
const ownerKey = "jpy5-sync-local-owner";
const browsers = [];

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    browsers.push(browser);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await context.route(/^https:\/\//, route => route.abort());
    await context.addInitScript(({ key }) => {
      window.guideSyncWrites = 0;
      window.JPY5Sync = { localChanged: () => window.guideSyncWrites++ };
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (window.blockGuideWrite && name === key) throw new DOMException("Synthetic quota", "QuotaExceededError");
        return set.call(this, name, value);
      };
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (window.blockGuideRead && name === key) throw new DOMException("Synthetic storage refusal", "SecurityError");
        return get.call(this, name);
      };
    }, { key });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const guide = page.locator("#learning-guide-dialog");
    const trigger = page.locator(".learning-guide-open").first();
    const open = async () => {
      await page.waitForFunction(() => !document.documentElement.classList.contains("learning-guide-open"));
      await trigger.evaluate(button => { button.closest("details").open = true; });
      await trigger.click();
    };
    const input = index => guide.locator('[data-guide-step="' + index + '"]');
    const status = guide.locator("[data-guide-status]");
    const progress = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);

    await page.evaluate(({ key, ownerKey }) => {
      localStorage.setItem(ownerKey, "guest");
      localStorage.setItem(key, "[true]");
    }, { key, ownerKey });
    await open();
    assert.equal(await input(0).isChecked(), true, "opening reads the current local checklist");
    assert.match(await guide.textContent(), /今日點樣開始練習.*短練.*深入練習.*到期複習.*文字代練另計.*語音錄音可選擇/);
    assert.match(await guide.textContent(), /一星期後重新測試自己/, "original checklist remains available");
    await page.evaluate(({ key, ownerKey }) => {
      localStorage.setItem(ownerKey, "account:learner");
      localStorage.setItem(key, "[false,true]");
      window.dispatchEvent(new Event("hy:owner"));
    }, { key, ownerKey });
    assert.equal(await input(0).isChecked(), false);
    assert.equal(await input(1).isChecked(), true);
    await input(2).check();
    assert.deepEqual(await progress(), [false, true, true], "a new owner never inherits checked values from the previous owner");

    await page.evaluate(({ key, ownerKey }) => {
      localStorage.setItem(ownerKey, "account:other");
      localStorage.setItem(key, "[false,false,false,true]");
      document.querySelector('[data-guide-step="0"]').click();
    }, { key, ownerKey });
    assert.deepEqual(await progress(), [false, false, false, true], "a stale-owner click cannot change the new owner's checklist");
    assert.match(await status.textContent(), /已切換帳戶/);

    await page.evaluate(key => localStorage.setItem(key, "[true,false,true]"), key);
    await page.waitForFunction(() => document.querySelector('[data-guide-step="0"]').checked
      && document.querySelector('[data-guide-step="2"]').checked);
    assert.equal(await input(3).isChecked(), false, "same-tab remote application refreshes the open guide");

    const otherTab = await context.newPage();
    await otherTab.goto(base, { waitUntil: "domcontentloaded" });
    await page.bringToFront();
    await otherTab.evaluate(key => localStorage.setItem(key, "[false,true,false,true]"), key);
    await page.waitForFunction(() => !document.querySelector('[data-guide-step="0"]').checked
      && document.querySelector('[data-guide-step="3"]').checked);
    await otherTab.close();

    await page.evaluate(() => { window.blockGuideWrite = true; });
    await input(0).click();
    assert.equal(await input(0).isChecked(), false, "a quota-denied write restores the persisted check");
    assert.deepEqual(await progress(), [false, true, false, true]);
    assert.match(await status.textContent(), /未記錄/);
    await guide.locator("[data-guide-reset]").click();
    assert.deepEqual(await progress(), [false, true, false, true], "blocked reset preserves every saved field");
    assert.equal(await page.evaluate(() => window.guideSyncWrites), 1, "only successful writes trigger sync");

    await page.evaluate(() => { window.blockGuideWrite = false; });
    await guide.locator("[data-guide-reset]").click();
    assert.deepEqual(await progress(), []);
    assert.equal(await status.isVisible(), false);
    await page.keyboard.press("Escape");
    await guide.waitFor({ state: "hidden" });
    await page.evaluate(key => {
      localStorage.setItem(key, "[false,false,true]");
      window.blockGuideRead = true;
    }, key);
    await open();
    assert.match(await status.textContent(), /無法讀取/);
    await page.evaluate(() => { window.blockGuideRead = false; });
    await page.waitForFunction(() => document.querySelector('[data-guide-step="2"]').checked);
    assert.equal(await status.isVisible(), false);
    assert.deepEqual(errors, []);
    await context.close();
    console.log("PASS " + engine.name() + " guide ownership, active remote updates, quota/refused storage, reset and preserved instructions");
  }
} finally {
  await Promise.allSettled(browsers.map(browser => browser.close()));
  server.kill();
}
