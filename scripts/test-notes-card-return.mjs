import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env:{ ...process.env, PORT:"0" }, stdio:["ignore","pipe","inherit"], windowsHide:true
});
const lines = createInterface({input:server.stdout});

async function verify(engine, touch, base) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({serviceWorkers:"block", hasTouch:touch,
      viewport:touch ? {width:390,height:844} : {width:820,height:1024}});
    await context.route("https://**/*", route => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const settle = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    for (let lesson=13; lesson<=20; lesson++) {
      const notes = base + "/chapter-" + lesson + "-notes.html";
      const deck = base + "/chapter-" + lesson + "-flashcards.html";
      const key = "jpy5.chapter" + lesson + ".flashcards";
      await page.goto(deck);
      await page.evaluate(key => {
        localStorage.setItem(key, JSON.stringify({
          deck:"examples", direction:"zh", shuffled:false, filter:"all", positions:{summary:1,examples:2},
          order:{}, results:{}, starred:[summaries[0].id]
        }));
      }, key);
      const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
      const prior = await saved();
      await page.goto(notes);
      await page.evaluate(() => document.fonts.ready);
      const chosen = await page.evaluate(lesson => {
        const patterns = window.JPY5_DATA.patterns;
        return lesson === 15 ? patterns.find(item => item.id === "dakejanaku") : patterns.at(-1);
      }, lesson);
      const headingId = "ch" + lesson + "-grammar-" + chosen.id;
      const pane = page.locator(touch ? ".ch14-toc-sheet" : ".book-notes-index");
      const search = pane.getByRole("searchbox", {name:"搜尋句型"});
      const term = lesson === 15 ? "だけ" : chosen.title;
      if (touch) await page.locator(".ch14-toc-trigger").tap();
      await search.fill(term);
      const match = pane.locator('a[href="#' + headingId + '"]');
      assert(await match.isVisible());
      if (await pane.locator(touch ? ".ch14-toc-list a:visible" : ".book-notes-index-link:visible").count() === 1) {
        await search.press("Enter");
      } else await match.press("Enter");
      const heading = page.locator("#" + headingId);
      assert(await heading.evaluate(node => node === document.activeElement));
      const drill = page.locator('[data-drill-pattern="' + chosen.id + '"]');
      await drill.scrollIntoViewIfNeeded();
      await settle();
      const origin = page.url();
      const offset = await drill.evaluate(node => node.closest(".note-card").getBoundingClientRect().top);
      if (touch) await drill.tap();
      else await drill.press("Enter");

      await page.waitForURL(deck + "?pattern=" + chosen.id);
      const targeted = page.getByRole("region", {name:"句型專練"});
      assert.equal(await targeted.locator("p").textContent(), chosen.title);
      assert.equal(await page.locator('[data-deck="summary"]').getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("#card-total").textContent(), "/ 1");
      assert.deepEqual(await saved(), prior, "Entering a pattern leaves the normal deck intact");
      await page.getByRole("button", {name:"答對",exact:true}).click();
      const id = "summary-" + chosen.id;
      const rated = await saved();
      assert.equal(rated.results[id], "right");
      assert.deepEqual(rated.positions, prior.positions);
      assert.equal(rated.deck, prior.deck);
      assert.equal(rated.direction, prior.direction);
      assert.deepEqual(rated.starred, prior.starred);
      await page.getByRole("button", {name:"撤銷上次評分"}).click();
      assert.equal((await saved()).results[id], null);
      if (await page.locator('[data-deck="examples"]').isEnabled()) {
        await page.locator('[data-deck="examples"]').click();
        const count = await page.evaluate(() => examples.filter(card => card.pattern === targetedPattern.id).length);
        assert.equal(await page.locator("#card-total").textContent(), "/ " + count);
      }
      const back = lesson % 2 ? targeted.getByRole("link", {name:"返回原位筆記"}) :
        page.locator(".lesson-quick-sections").getByRole("link", {name:"文法",exact:true});
      if (touch) await back.tap();
      else await back.press("Enter");
      await page.waitForURL(origin);
      await settle();
      assert(await drill.evaluate(node => node === document.activeElement), "Restored focus reaches the original drill link");
      const restored = await drill.evaluate(node => node.closest(".note-card").getBoundingClientRect().top);
      assert(Math.abs(restored - offset) <= 2, "Restores the note position after leaving the card");
      if (touch) await page.locator(".ch14-toc-trigger").tap();
      assert.equal(await search.inputValue(), term);
      assert(await match.isVisible());
      if (touch) await page.keyboard.press("Escape");

      await page.goto(deck);
      assert.equal(await page.locator('[data-deck="examples"]').getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("#card-jump").inputValue(), "3");
      assert.deepEqual((await saved()).positions, prior.positions);
    }
    assert.deepEqual(errors, []);
    console.log(engine.name() + (touch ? " touch" : " iPad-width keyboard") +
      ": eight searches, exact scoped card links, durable rating and undo, main-navigation/explicit return and original positions.");
    await context.close();
  } finally { await browser.close(); }
}

try {
  let base;
  for await (const line of lines) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base);
  for (const engine of [chromium, webkit]) {
    for (const touch of [true, false]) await verify(engine, touch, base);
  }
} finally { lines.close(); server.kill(); }

