import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT:"0" }, stdio:["ignore", "pipe", "inherit"], windowsHide:true
});
const lines = createInterface({input:server.stdout});
try {
  let base;
  for await (const line of lines) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base);
  for (const [engine, touch] of [[chromium,true],[webkit,true],[chromium,false],[webkit,false]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({
        viewport: touch ? {width:375,height:667} : {width:1280,height:860}, hasTouch:touch, serviceWorkers:"block"
      });
      await context.route("https://**/*", route => route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      for (let lesson = 13; lesson <= 20; lesson++) {
        const url = base + "/chapter-" + lesson + "-flashcards.html";
        const key = "jpy5.chapter" + lesson + ".flashcards";
        await page.goto(url);
        const ids = await page.evaluate(key => {
          const ids = [summaries[0].id, examples[0].id, examples[1].id];
          localStorage.setItem(key, JSON.stringify({
            deck:"examples", direction:"zh", shuffled:false, filter:"all", positions:{summary:2,examples:3},
            order:{}, results:{[ids[0]]:"wrong",[ids[1]]:"wrong",[ids[2]]:"right"},
            ratingUpdatedAt:{[ids[0]]:100,[ids[1]]:200,[ids[2]]:300}, starred:[ids[2]]
          }));
          return ids;
        }, key);
        await page.reload();
        const pre = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
        const normal = await page.locator("#card-front h2").textContent();
        const card = page.locator("#flashcard");
        const score = page.locator(".book-card-score-details");
        assert.equal(await score.evaluate(details => details.open), !touch);
        assert.equal(await card.locator(".book-card-keyboard-hint").isVisible(), !touch);
        assert.equal(await card.locator(".book-card-touch-hint").isVisible(), touch);
        assert((await card.ariaSnapshot()).includes(normal));
        const right = page.getByRole("button", {name:"答對", exact:true});
        const wrong = page.getByRole("button", {name:"答錯", exact:true});
        assert.equal(await right.count(), 1);
        assert.equal(await wrong.count(), 1);

        await page.goto(url + "?practice=wrong&deck=summary");
        const review = page.getByRole("region", {name:"錯卡重練"});
        const status = review.getByRole("status");
        const exit = review.getByRole("link", {name:"返回原本記憶卡"});
        assert.equal(await status.textContent(), "本輪還有 1 / 1 張");
        assert.equal(await page.locator('[data-deck="summary"]').getAttribute("aria-pressed"), "true");
        assert(await page.locator("[data-card-settings]").isHidden());
        await wrong.click();
        assert.equal(await status.textContent(), "完成本輪。還有 1 張可重練。");
        await page.getByRole("button", {name:"撤銷上次評分"}).click();
        assert.equal(await status.textContent(), "本輪還有 1 / 1 張");
        await right.click();
        assert.equal(await status.textContent(), "這個卡組的錯卡都已重練答對。");
        const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
        assert.deepEqual(after.positions, pre.positions);
        assert.equal(after.deck, pre.deck);
        assert.equal(after.direction, pre.direction);
        assert.equal(after.filter, pre.filter);
        assert.equal(after.results[ids[0]], "right");
        assert.equal(after.results[ids[1]], "wrong");
        assert.equal(after.results[ids[2]], "right");
        assert(after.ratingUpdatedAt[ids[0]] > pre.ratingUpdatedAt[ids[0]]);
        await exit.click();
        await page.waitForURL(url);
        assert.equal(await page.locator("#card-front h2").textContent(), normal);
        await page.goto(url + "?practice=wrong&deck=summary");
        assert.equal(await page.locator('[data-deck="examples"]').getAttribute("aria-pressed"), "true");
        assert.equal(await status.textContent(), "本輪還有 1 / 1 張");
      }
      assert.deepEqual(errors, []);
      console.log(engine.name() + (touch ? " touch" : " desktop") + ": all eight grammar wrong-review links, undo, deck fallback, saved position and accessible names.");
    } finally { await browser.close(); }
  }
} finally { lines.close(); server.kill(); }
