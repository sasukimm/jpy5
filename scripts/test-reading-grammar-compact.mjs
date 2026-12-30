import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: {...process.env, PORT:"0"}, windowsHide:true, stdio:["ignore", "pipe", "inherit"]
});
const lines = createInterface({input:server.stdout});
const capture = process.argv.includes("--screenshots");
const output = "test-results/hiyori-grammar-compact";
let base;

function activePhrase(page) {
  return page.locator("[data-grammar-range-open]").evaluateAll(elements => elements.map(element => {
    const copy = element.cloneNode(true);
    copy.querySelectorAll("rt, rp").forEach(reading => reading.remove());
    return copy.textContent;
  }).join(""));
}

async function checkScopes(browser) {
  const page = await browser.newPage({viewport:{width:820,height:1180}, serviceWorkers:"block"});
  await page.route("https://**/*", route => route.abort());
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (let lesson = 13; lesson <= 20; lesson++) {
    if (lesson > 13) await page.evaluate(() => localStorage.removeItem("jpy5-reading-grammar-scope-v1"));
    await page.goto(base + "/chapter-" + lesson + "-reading.html");
    const grammar = page.getByRole("button", {name:"文法註釋", exact:true});
    const scope = page.getByRole("group", {name:"文法註釋範圍"});
    const all = scope.getByRole("button", {name:"全部"});
    const current = scope.getByRole("button", {name:"本課文法"});
    const hits = page.locator("#reading-stage [data-grammar-hit]");
    await grammar.waitFor();
    assert(await scope.isHidden());
    await grammar.click();
    assert.equal(await current.getAttribute("aria-pressed"), "true", "本課文法 is the fresh tablet default");
    assert.equal(await all.getAttribute("aria-pressed"), "false");
    await all.click();
    const allCount = await hits.count();
    assert.equal(await all.getAttribute("aria-pressed"), "true");
    await current.press("Enter");
    assert.equal(await current.getAttribute("aria-pressed"), "true");
    assert(await current.evaluate(button => button === document.activeElement));
    const filtered = await hits.evaluateAll(elements => elements.map(element => element.dataset.grammarHit.split(" ")).flat());
    const expected = await page.evaluate(number => Object.entries(window.JPY5_READING_GRAMMAR.sources)
      .filter(([, source]) => source.refs.some(ref => !ref.related && ref.schoolYear === 5 && ref.lesson === number))
      .map(([key]) => key), lesson);
    assert(filtered.length > 0 && await hits.count() < allCount);
    assert(filtered.every(key => expected.includes(key)), "Only this lesson's references remain in the filtered passage");
    assert(await hits.evaluateAll(elements => elements.every(element =>
      getComputedStyle(element).textDecorationLine === "underline" &&
      getComputedStyle(element).textDecorationStyle === "solid"
    )));
    if (lesson === 15) {
      const target = page.locator('[data-grammar-hit="about"]').first();
      await target.scrollIntoViewIfNeeded();
      await settleLayout(page);
      await target.press("Enter");
      await page.locator("[data-grammar-dialog]").waitFor({state:"visible"});
      assert.equal(await activePhrase(page), "働きアリに関する");
      if (capture) await page.screenshot({path:output + "/" + browser.browserType().name() + "-820-current.png"});
      await page.keyboard.press("Escape");
      assert.equal(await activePhrase(page), "");
      assert(await target.evaluate(element => element === document.activeElement));
    }
    await all.click();
    assert.equal(await hits.count(), allCount);
    if (lesson === 15) {
      const beginning = page.locator('[data-reading-sentence="1-2"] [data-grammar-hit~="modifier"][aria-label="一生懸命"]');
      await beginning.scrollIntoViewIfNeeded();
      await settleLayout(page);
      await beginning.press("Enter");
      const popup = page.locator("[data-grammar-dialog]");
      await popup.waitFor({state:"visible"});
      const phrase = "一生懸命働いているように見えるアリ";
      assert.equal(await activePhrase(page), phrase);
      assert.equal(await popup.getByRole("heading", {level:2}).textContent(), phrase);
      await page.keyboard.press("Escape");
      assert.equal(await activePhrase(page), "");
    }
    await grammar.click();
    assert(await scope.isHidden());
    assert.equal(await hits.count(), 0);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

function settleLayout(page) {
  // The popup intentionally dismisses on page or visual-viewport scroll.
  // Let the browser deliver queued scroll and resize events before measuring.
  return page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
try {
  for await (const line of lines) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base);
  if (capture) await mkdir(output, {recursive:true});
  for (const [engine, name] of [[chromium,"chromium"],[webkit,"webkit"]]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({viewport:{width:320,height:568}, serviceWorkers:"block", reducedMotion:"reduce", hasTouch:true});
      await page.route("https://**/*", route => route.abort());
      await page.goto(base + "/chapter-15-reading.html");
      const dock = page.locator("[data-reading-dock]");
      await dock.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await settleLayout(page);
      const firstLine = await page.locator('[data-reading-sentence="1-1"]').evaluate(element =>
        element.getClientRects()[0].bottom
      );
      const idleDock = await dock.boundingBox();
      assert(idleDock.height <= 54, "The idle player fits on one row");
      assert(firstLine < idleDock.y, "The opening line is completely above the idle player at 320×568");
      await page.goto(base + "/chapter-17-reading.html");
      await page.locator("[data-reading-dock]").waitFor();
      await page.evaluate(() => document.fonts.ready);
      const sentence = page.locator('[data-reading-sentence="1-1"]');
      assert.equal(await page.getByRole("button", {name:"逐句點讀"}).getAttribute("aria-pressed"), "true");
      assert.equal(await sentence.evaluate(node => getComputedStyle(node).boxShadow), "none");
      await page.keyboard.press("Tab");
      await sentence.focus();
      assert.notEqual(await sentence.evaluate(node => getComputedStyle(node).boxShadow), "none");
      await page.locator("[data-reader-grammar]").click();
      const all = page.getByRole("button", {name:"全部", exact:true});
      const current = page.getByRole("button", {name:"本課文法", exact:true});
      assert.equal(await current.getAttribute("aria-pressed"), "true", "A fresh phone defaults to the current lesson");
      await all.click();
      assert.equal(await all.getAttribute("aria-pressed"), "true");
      const hit = page.locator('[data-grammar-hit~="result"][data-grammar-hit~="modifierMono"]').filter({hasText:/ついている/}).first();
      await hit.evaluate(element => {
        const dock = document.querySelector("[data-reading-dock]").getBoundingClientRect();
        const box = element.getClientRects()[0];
        window.scrollBy({top:box.top - dock.top + 52, behavior:"instant"});
      });
      await settleLayout(page);
      await hit.evaluate(element => element.focus({preventScroll:true}));
      await settleLayout(page);
      assert(await hit.evaluate(element => {
        const dock = document.querySelector("[data-reading-dock]").getBoundingClientRect();
        const line = element.getClientRects()[0];
        return document.activeElement === element && line.top >= 0 && line.bottom < dock.top;
      }), "The tapped phrase is focused and visible above the player");
      await page.keyboard.press("Enter");
      const dialog = page.locator("#reading-grammar-dialog");
      const header = dialog.locator(".reading-grammar-header");
      const body = dialog.locator("[data-grammar-content]");
      const close = header.getByRole("button", {name:"關閉文法註釋"});
      const other = body.locator(".reading-grammar-other");
      await dialog.waitFor({state:"visible", timeout:5000});
      await settleLayout(page);
      assert(await dialog.isVisible());
      assert.equal(await hit.getAttribute("aria-expanded"), "true");
      assert(await hit.evaluate(element => element.hasAttribute("data-grammar-range-open")));
      assert.equal(await activePhrase(page), await header.locator("h2").textContent());
      assert.match(await header.locator("h2").textContent(), /ついている/);
      assert.equal(await body.locator(":scope > [data-grammar-analyses] > [data-grammar-analysis]").getAttribute("data-grammar-analysis"), "result");
      assert.equal(await other.locator('[data-grammar-analysis="modifierMono"]').isVisible(), false);
      assert.equal(await other.getAttribute("open"), null);
      assert((await close.boundingBox()).height >= 44);
      assert(await dialog.evaluate(element => {
        const box = element.getBoundingClientRect();
        const dock = document.querySelector("[data-reading-dock]").getBoundingClientRect();
        const line = parseFloat(getComputedStyle(document.querySelector('[data-grammar-open]').closest(".translation-original")).lineHeight);
        return box.top >= 0 && box.bottom <= dock.top && dock.top - box.height >= line * 2 - 1;
      }), "two lines of unobstructed text and the player remain available");
      const readingPosition = await page.evaluate(() => scrollY);
      if (capture) await page.screenshot({path:output + "/" + name + "-320-before.png"});
      await other.locator(":scope > summary").click();
      await other.locator('[data-grammar-analysis="modifierMono"]').waitFor();
      await settleLayout(page);
      const alternate = other.locator('[data-grammar-analysis="modifierMono"]');
      assert(await alternate.isVisible());
      await alternate.getByRole("button", {name:/標出原文/}).click();
      assert.equal(await activePhrase(page), "ついているもの");
      assert.match(await alternate.locator(".reading-grammar-excerpt").textContent(), /ついているもの/);
      const y = (await close.boundingBox()).y;
      await body.evaluate(element => {element.scrollTop = element.scrollHeight;});
      await settleLayout(page);
      assert(await dialog.isVisible(), "Internal scrolling leaves the popup open");
      assert(await body.evaluate(element => element.scrollTop > 0));
      assert(Math.abs((await close.boundingBox()).y - y) <= 1, "Close remains pinned while reading other meanings");
      assert.equal(await page.evaluate(() => scrollY), readingPosition);
      if (capture) await page.screenshot({path:output + "/" + name + "-320-scrolled.png"});
      await close.click();
      await dialog.waitFor({state:"hidden"});
      assert(await dialog.isHidden());
      assert.equal(await activePhrase(page), "");
      assert(await hit.evaluate(element => element === document.activeElement));
      await page.close();
      await checkScopes(browser);
      console.log(name + ": 320x568 overlap, complete selected ranges, pinned close and focus return; current-lesson scope and restored full scope on all eight pages.");
    } finally {
      await browser.close();
    }
  }
} finally {
  lines.close();
  server.kill();
}
