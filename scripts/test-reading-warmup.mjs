import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, windowsHide: true, stdio: ["ignore", "pipe", "inherit"]
});
const lines = createInterface({ input: server.stdout });
const output = "test-results/hiyori-reader-warmup";
const screenshots = process.argv.includes("--screenshots");

try {
  let base;
  for await (const line of lines) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base);
  if (screenshots) await mkdir(output, {recursive:true});
  for (const [engine, name] of [[chromium, "chromium"], [webkit, "webkit"]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({serviceWorkers: "block", reducedMotion:"reduce"});
      await context.route("https://**/*", request => request.abort());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const prompts = new Set();

      for (let lesson = 13; lesson <= 20; lesson++) {
        const url = base + "/chapter-" + lesson + "-reading.html";
        await page.setViewportSize({width:390,height:844});
        await page.goto(url);
        const warmup = page.locator("[data-reader-warmup]");
        const paragraph = page.locator(".translation-original").first();
        assert(await warmup.isVisible());
        assert(await paragraph.isVisible(), "The article is available without a click");
        const text = await warmup.locator("p").textContent();
        assert(text.includes("？"));
        prompts.add(text);
        assert(await warmup.evaluate(node => Boolean(node.compareDocumentPosition(document.querySelector(".translation-original"))
          & Node.DOCUMENT_POSITION_FOLLOWING)));
        assert(await page.locator(".reader-reflection").evaluate(node => Boolean(node.compareDocumentPosition(
          [...document.querySelectorAll(".translation-original")].at(-1)) & Node.DOCUMENT_POSITION_PRECEDING)));
        if (screenshots && lesson === 15) await page.screenshot({path:output + "/" + name + "-390-lesson-15.png"});
        const question = warmup.getByRole("button", {name:"課本「考えてみよう」"});
        assert((await question.boundingBox()).height >= 44);
        await question.press("Enter");
        assert.equal(await page.locator("body").getAttribute("data-reader-view-state"), "practice");
        const target = page.locator("#reader-practice h2:focus");
        const section = await target.evaluate(node => {
          const label = node.cloneNode(true);
          label.querySelectorAll("rt").forEach(rt => rt.remove());
          return label.textContent;
        });
        assert.match(section, /^1\.\s*考えてみよう/, `L${lesson}: original textbook preparation, not a different activity`);
        await page.locator('[data-reader-view="original"]').click();
        assert(await warmup.isVisible());

        for (const [width, height] of [[320,640],[768,1024],[1024,768],[1440,900]]) {
          await page.setViewportSize({width,height});
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `L${lesson} width ${width}`);
          if (width >= 960) assert(await page.evaluate(() =>
            document.documentElement.scrollHeight <= innerHeight + 1 && scrollY === 0), `L${lesson} desktop stays within the viewport`);
        }
        if (lesson === 15) {
          const stage = page.locator("#reading-stage");
          await stage.evaluate(node => { node.scrollTop = 20; });
          const before = await stage.evaluate(node => node.scrollTop);
          await question.press("Enter");
          assert.equal(await stage.evaluate(node => node.scrollTop), before, "Switching the right pane preserves the left pane");
        }
        await page.goto(url + "?mode=translation");
        assert.equal(await warmup.count(), 0);
        assert(await page.locator(".reader-translation").first().isVisible());
        await page.goto(url + "#paragraph-1");
        assert.equal(await warmup.count(), 0);
        assert(await page.locator("#paragraph-1").isVisible());
      }
      assert.equal(prompts.size, 8);
      assert.deepEqual(errors, []);
      console.log(name + ": all 8 prompts above unobstructed original, tailored questions, after-reading reflection, exact textbook activities, direct modes/anchors, and responsive layouts.");
    } finally {
      await browser.close();
    }
  }
} finally {
  lines.close();
  server.kill();
}
