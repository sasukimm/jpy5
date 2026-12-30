import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const root = new URL("../", import.meta.url);
const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  cwd: root, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", chunk => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
    if (url) resolve(url[0]);
  });
  server.on("error", reject);
  server.once("exit", code => reject(new Error("Reading preview exited: " + code)));
});
const evidence = "test-results/reading-writing-coaching";
await mkdir(evidence, { recursive: true });

async function check(engine, width) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width, height: 720 }, serviceWorkers: "block", reducedMotion: "reduce" });
    await context.route(/^https:\/\//, route => route.abort());
    // Exercise the authored assets before the release inventory is refreshed.
    await context.route(/\/assets\/reading-writing-coaching\.(js|css)$/u, async route => {
      const path = new URL(route.request().url()).pathname.slice(1);
      await route.fulfill({
        contentType: path.endsWith(".css") ? "text/css" : "text/javascript",
        body: await readFile(new URL(path, root)),
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const guide = page.locator("[data-writing-coach]");
    for (const lesson of [13, 14, 15, 16, 17, 18, 19, 20]) {
      const mode = lesson >= 19 ? "source" : "questions";
      const url = `${base}/chapter-${lesson}-reading.html?mode=${mode}`;
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await guide.waitFor().catch(async error => {
        const state = await page.locator("#reading-practice-stage textarea").evaluateAll(fields => fields.map(field => [field.dataset.textbookDraft, field.dataset.sourceNote]));
        throw new Error(`${engine.name()} Lesson ${lesson} writing guide: ${JSON.stringify(state)}. ${errors.join(" ")}`, { cause: error });
      });
      assert.equal(await guide.count(), 1);
      const draft = guide.locator("xpath=ancestor::article[1]").locator("textarea");
      assert.equal(await draft.count(), 1);
      const sampleDraft = `第${lesson}課。自分の下書きを保存します。`;
      await draft.fill(sampleDraft);
      assert.equal(await guide.locator("ol").isVisible(), false);
      await guide.locator(":scope > summary").click();
      assert.equal(await guide.locator("ol li:visible").count(), 3);
      if (lesson >= 19) {
        const model = guide.locator("[data-writing-model]");
        const article = model.locator(".hy-writing-coach-article");
        assert.equal(await article.isVisible(), false);
        await model.locator("summary").click();
        assert.match(await article.locator(".hy-writing-coach-label").first().textContent(), /^應用程式範文/u);
        assert.ok((await article.locator('p[lang="ja"]').allTextContents()).join("").length >= 340);
        if (lesson === 20) {
          assert.match(await article.locator("h3").textContent(), /香港の広東オペラ/u);
          assert.match(await article.locator(".hy-writing-coach-caption").textContent(), /キャプション例/u);
          assert.equal(await article.locator("a").count(), 2);
          await guide.screenshot({ path: `${evidence}/${engine.name()}-${width}-lesson20.png` });
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.reload({ waitUntil: "domcontentloaded" });
      await guide.waitFor();
      assert.equal(await draft.inputValue(), sampleDraft);
      assert.equal(await guide.locator("ol").isVisible(), false);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${engine.name()} ${width}px writing coaching in all eight lessons, opt-in models and retained drafts`);
  } finally {
    await browser.close();
  }
}

try {
  const outcomes = await Promise.allSettled([check(chromium, 320), check(webkit, 390)]);
  for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
} finally {
  server.kill();
}

