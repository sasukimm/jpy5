import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, windowsHide: true, stdio: ["ignore", "pipe", "inherit"]
});
const output = createInterface({ input: server.stdout });
const screenshots = process.argv.includes("--screenshots");
const imageDir = "test-results/hiyori-interiors";
let base;
try {
  for await (const line of output) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base, "Local preview started");
  if (screenshots) await mkdir(imageDir, {recursive: true});
  for (const [engine, name] of [[chromium, "chromium"], [webkit, "webkit"]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"});
      await context.route("**/*", route =>
        route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));

      for (let lesson = 13; lesson <= 20; lesson++) {
        const url = `${base}/chapter-${lesson}-vocabulary.html`;
        const reviewUrl = url + "?practice=wrong";
        const key = `jpy5.chapter${lesson}.vocabulary.cards.v2`;
        await page.goto(url);
        const testData = await page.evaluate(key => {
          const items = JPY5_VOCABULARY.items;
          const first = items[0];
          const fromOtherSection = items.filter(item => item.section !== first.section).slice(0, 2);
          const wrong = [first.id, ...fromOtherSection.map(item => item.id)];
          const order = items.filter(item => item.section === first.section).map(item => item.id).reverse();
          const saved = {
            section: first.section, filter: "all", direction: "reverse", index: 2, random: true,
            results: Object.fromEntries(wrong.map(id => [id, "wrong"])), starred: [],
            orders: { [first.section + "-random"]: order }
          };
          localStorage.setItem(key, JSON.stringify(saved));
          return { wrong, saved };
        }, key);
        await page.reload();
        const priorCard = await page.locator("#vocab-card-front h2").textContent();
        await page.goto(reviewUrl);
        const panel = page.locator(".hy-vocab-review");
        const status = panel.getByRole("status");
        const exit = panel.getByRole("link", {name: "返回原本生字卡"});
        const repeat = panel.getByRole("button", {name: "再練錯詞"});
        const undo = panel.getByRole("button", {name: "撤銷上次自評"});
        const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
        assert.equal(await status.textContent(), "本輪還有 3 / 3 個詞", String(lesson));
        assert.equal(await page.locator('[data-vocab-filter="wrong"]').getAttribute("aria-pressed"), "true");
        assert.deepEqual(await read(), testData.saved, "starting review does not rewrite the normal deck");
        assert(await page.locator("#vocab-card-front").innerText().then(text => text.includes("漢字")));
        if (screenshots && lesson === 15) await page.screenshot({path: imageDir + "/" + name + "-wrong-vocab-390.png"});

        await page.locator("#vocab-card").click();
        await page.locator("#vocab-star").click();
        assert.equal(await page.locator("#vocab-card").getAttribute("aria-expanded"), "true");
        await page.locator("#vocab-wrong").click();
        assert.equal(await status.textContent(), "本輪還有 2 / 3 個詞");
        await page.locator("#vocab-right").click();
        await page.locator("#vocab-right").click();
        assert.equal(await status.textContent(), "完成本輪。還有 1 個錯詞可再練。");
        assert.equal(await page.locator("#vocab-card").isVisible(), false);
        assert(await repeat.evaluate(node => node === document.activeElement));
        const firstRound = await read();
        assert.equal(firstRound.results[testData.wrong[0]], "wrong");
        for (const id of testData.wrong.slice(1)) assert.equal(firstRound.results[id], "right");
        for (const id of testData.wrong) {
          assert(Number.isSafeInteger(firstRound.ratingUpdatedAt[id]) && firstRound.ratingUpdatedAt[id] > 0);
        }
        await repeat.click();
        assert.equal(await status.textContent(), "本輪還有 1 / 1 個詞");
        if (lesson === 15) {
          const retryPrompt = await page.locator("#vocab-card-front h2").textContent();
          await page.locator("#vocab-wrong").click();
          assert(await page.locator("#vocab-card").isHidden());
          await page.reload();
          assert(await undo.isVisible(), "The last wrong rating remains undoable after reload");
          await undo.click();
          assert.equal(await status.textContent(), "本輪還有 1 / 1 個詞");
          assert.equal(await page.locator("#vocab-card-front h2").textContent(), retryPrompt);
          const beforeFailure = await read();
          await page.evaluate(key => {
            const write = Storage.prototype.setItem;
            Storage.prototype.setItem = function (candidate, value) {
              if (candidate === key) throw new DOMException("Full storage", "QuotaExceededError");
              return write.call(this, candidate, value);
            };
          }, key);
          await page.locator("#vocab-right").click();
          assert(await panel.getByRole("alert").isVisible());
          assert.equal(await status.textContent(), "本輪還有 1 / 1 個詞");
          assert.deepEqual(await read(), beforeFailure);
          await page.reload();
        }
        await page.locator("#vocab-right").click();
        assert.equal(await status.textContent(), "本課的錯詞都已重練答對。");
        assert(await exit.evaluate(node => node === document.activeElement));
        await page.reload();
        assert(await undo.isVisible(), "The last correct rating remains undoable after reload");
        await undo.click();
        assert.equal(await status.textContent(), "本輪還有 1 / 1 個詞");
        assert.equal((await read()).results[testData.wrong[0]], "wrong");
        await page.locator("#vocab-right").click();
        assert.equal(await status.textContent(), "本課的錯詞都已重練答對。");
        assert.equal(await panel.locator("[data-vocab-first-score]").textContent(), "首次結果不詳 · 3 詞");
        assert.equal(await panel.locator("[data-vocab-current-score]").textContent(), "目前已答對 3 / 3");
        if (screenshots && lesson === 15) await page.screenshot({path: imageDir + "/" + name + "-wrong-vocab-complete-390.png"});
        const saved = await read();
        assert(saved.ratingUpdatedAt[testData.wrong[0]] > firstRound.ratingUpdatedAt[testData.wrong[0]]);
        assert.deepEqual(saved, {
          ...testData.saved,
          results: Object.fromEntries(testData.wrong.map(id => [id, "right"])),
          starred: [testData.wrong[0]],
          ratingUpdatedAt: { ...firstRound.ratingUpdatedAt, [testData.wrong[0]]: saved.ratingUpdatedAt[testData.wrong[0]] },
        });
        await exit.click();
        await page.waitForURL(url);
        assert.equal(await page.locator("#vocab-card-front h2").textContent(), priorCard);
        assert.equal(await page.locator("#vocab-jump").inputValue(), "3");
        await page.goto(reviewUrl);
        assert.equal(await status.textContent(), "這課沒有待重練的錯詞。");
        assert.equal(await repeat.isVisible(), false);
        assert.equal(await page.locator("#vocab-card").isVisible(), false);
        assert(await exit.isVisible());
      }
      const lesson20 = base + "/chapter-20-vocabulary.html";
      await page.goto(lesson20);
      await page.evaluate(() => localStorage.removeItem("jpy5.chapter20.vocabulary.cards.v2"));
      await page.reload();
      const stats = () => page.locator("#vocab-progress > span").allTextContents();
      await page.locator("#vocab-right").click();
      await page.locator("#vocab-right").click();
      await page.locator("#vocab-wrong").click();
      assert.deepEqual(await stats(), ["首次答對 2 / 3", "目前已答對 2 / 3"]);
      await page.getByRole("button", {name:"撤銷上次自評"}).click();
      assert.deepEqual(await stats(), ["首次答對 2 / 2", "目前已答對 2 / 2"]);
      await page.locator("#vocab-wrong").click();
      const regularCard = await page.locator("#vocab-card-front h2").textContent();
      await page.goto(lesson20 + "?practice=wrong");
      await page.locator("#vocab-right").click();
      assert.deepEqual(await stats(), ["首次答對 2 / 3", "目前已答對 3 / 3"]);
      await page.reload();
      assert.deepEqual(await stats(), ["首次答對 2 / 3", "目前已答對 3 / 3"]);
      await page.getByRole("link", { name:"返回原本生字卡" }).click();
      assert.equal(await page.locator("#vocab-card-front h2").textContent(), regularCard);
      assert.deepEqual(await stats(), ["首次答對 2 / 3", "目前已答對 3 / 3"]);

      await page.setViewportSize({width:375,height:667});
      for (const type of ["vocabulary", "flashcards"]) {
        await page.goto(base + "/chapter-15-" + type + ".html");
        const learnerCard = page.locator(type === "vocabulary" ? "#vocab-card" : "#flashcard");
        const area = page.getByRole("group", {name:"記憶卡操作"});
        assert.deepEqual(await area.getByRole("button").evaluateAll(buttons => buttons.map(button => button.getAttribute("aria-label"))),
          ["上一張", "答錯", "收藏", "答對", "下一張"]);
        assert(await learnerCard.evaluate(node => Boolean(node.compareDocumentPosition(document.querySelector(".book-card-toolbar")) & Node.DOCUMENT_POSITION_FOLLOWING)));
        assert.equal(await area.evaluate(node => getComputedStyle(node.closest(".book-card-toolbar")).position), "sticky");
        for (const [width,height] of [[320,568],[375,667],[390,844],[768,1024]]) {
          await page.setViewportSize({width,height});
          if (await learnerCard.getAttribute("aria-expanded") !== "true") await learnerCard.press("Enter");
          const box = await area.boundingBox();
          assert(box && box.y >= 0 && box.y + box.height <= height + 1,
            `${name} ${type} ${width}×${height}: toolbar ${JSON.stringify(box)}`);
          const controls = await area.getByRole("button").evaluateAll(buttons =>
            buttons.map(button => { const rect = button.getBoundingClientRect(); return [rect.width, rect.height]; })
          );
          assert(controls.every(([w,h]) => w >= 44 && h >= 44));
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          if (screenshots && width === 375) await page.screenshot({path:imageDir + "/" + name + "-" + type + "-controls-375.png"});
        }
      }
      assert.deepEqual(errors, []);
      console.log(`${name}: eight chapter review links, wrong/right retry and completion, favorites, storage failure, empty bank and preserved normal settings/card.`);
    } finally {
      await browser.close();
    }
  }
} finally {
  output.close();
  server.kill();
}
