import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, windowsHide: true, stdio: ["ignore", "pipe", "inherit"]
});
const lines = createInterface({ input: server.stdout });
const screenshots = process.argv.includes("--screenshots");
const images = "test-results/hiyori-reader-panels";

function align(button, edge) {
  const stage = document.getElementById("reading-stage");
  const style = getComputedStyle(stage);
  const pane = ["auto", "scroll"].includes(style.overflowY) && stage.scrollHeight > stage.clientHeight;
  const dock = document.querySelector("[data-reading-dock]");
  const dockTop = dock?.getClientRects().length ? dock.getBoundingClientRect().top : innerHeight;
  const top = pane ? stage.getBoundingClientRect().top : 0;
  const bottom = pane ? Math.min(stage.getBoundingClientRect().bottom, dockTop) : dockTop;
  const box = button.getBoundingClientRect();
  const requested = edge === "end" ? bottom - box.height - 14 : top + 25;
  (pane ? stage : window).scrollBy({top: box.top - requested, behavior: "instant"});
  button.focus({preventScroll:true});
}

try {
  let base;
  for await (const line of lines) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base);
  if (screenshots) await mkdir(images, {recursive:true});
  for (const [engine, name] of [[chromium, "chromium"], [webkit, "webkit"]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({serviceWorkers: "block", reducedMotion:"reduce"});
      await context.route("https://**/*", request => request.abort());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const lesson = base + "/chapter-15-reading.html";
      const exercise = page.locator(".reader-companion");
      const first = page.locator('[data-reading-paragraph="1"]');
      const getScroll = () => page.evaluate(() => [scrollY, document.getElementById("reading-stage").scrollTop,
        document.querySelector(".reader-companion").scrollTop]);
      const row = type => {
        const control = first.locator(type === "translation" ? "[data-peek-paragraph]" : "[data-peek-notes]");
        const panel = first.locator(type === "translation" ? ".reader-translation" : ".reader-teacher-notes");
        const bar = first.locator(type === "translation" ? ".reader-panel-nav:has(+ .reader-translation)" : ".reader-panel-nav:has(+ .reader-teacher-notes)");
        return { control, panel, bar };
      };

      for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]]) {
        await page.setViewportSize({width,height});
        await page.goto(lesson);
        await first.waitFor();
        if (width >= 960) await exercise.evaluate(node => { node.scrollTop = 116; });
        if (width <= 390) {
          const display = page.locator(".reader-display");
          await display.locator("summary").click();
          const larger = display.locator("#font-up");
          while (await larger.isEnabled()) await larger.click();
          await page.keyboard.press("Escape");
        }
        for (const type of ["translation", "notes"]) {
          const { control, panel, bar } = row(type);
          const target = await control.boundingBox();
          assert(target.width >= 44 && target.height >= 44, name + " " + type + " tap area at " + width);
          await control.evaluate(align, "end");
          const before = await getScroll();
          const y = (await control.boundingBox()).y;
          await page.keyboard.press("Enter");
          assert(await panel.isVisible());
          assert.equal(await control.getAttribute("aria-expanded"), "true");
          assert(await bar.isVisible());
          const title = bar.locator("h2");
          const after = await getScroll();
          if (after[0] !== before[0] || after[1] !== before[1]) {
            assert(await title.evaluate(node => node === document.activeElement), name + " jump focus at " + width);
          } else {
            assert(await control.evaluate(node => node === document.activeElement), name + " retains focus for in-view panels");
            assert.match(await page.locator("#reading-stage [role=status].book-sr-only").textContent(), /^已展開/);
          }
          assert.equal(after[2], before[2], "Panel navigation preserves the separate study-pane scroll");
          assert(await panel.evaluate(node => {
            const pane = document.getElementById("reading-stage");
            const bar = node.previousElementSibling.getBoundingClientRect();
            const content = node.getBoundingClientRect();
            const dock = document.querySelector("[data-reading-dock]");
            const playerTop = dock?.getClientRects().length ? dock.getBoundingClientRect().top : innerHeight;
            const isSplitPane = ["auto", "scroll"].includes(getComputedStyle(pane).overflowY);
            const end = Math.min(playerTop, isSplitPane ? pane.getBoundingClientRect().bottom : innerHeight);
            return bar.top >= 0 && Math.min(content.bottom, content.top + 64) <= end;
          }), name + " visible content above player at " + width);
          if (screenshots && width === 390) await page.screenshot({path: images + "/" + name + "-" + type + "-390.png"});
          const back = bar.getByRole("button", {name:"返回第 1 段原文"});
          assert((await back.boundingBox()).height >= 44);
          await back.click();
          assert(await control.evaluate(node => node === document.activeElement), "Exact original control is focused");
          assert(Math.abs((await control.boundingBox()).y - y) <= 2, name + " preserves where the learner was reading at " + width);
          await page.keyboard.press("Space");
          assert(await panel.isHidden());
          assert.equal(await control.getAttribute("aria-expanded"), "false");
        }
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        if (width >= 960) assert(await page.evaluate(() =>
          document.documentElement.scrollHeight <= innerHeight + 1 && scrollY === 0), "No outer desktop scroll");
      }

      await page.setViewportSize({width:390,height:844});
      await page.goto(lesson);
      const full = page.locator("[data-reader-translation]");
      await full.click();
      const {bar: translationBar} = row("translation");
      assert.equal(await page.locator(".reader-translation:visible").count(),
        await page.locator(".unified-reading-paragraph").count());
      await translationBar.getByRole("button", {name:"返回全文翻譯按鈕"}).click();
      assert(await full.evaluate(node => node === document.activeElement));
      await page.keyboard.press("Enter");
      assert.equal(await page.locator(".reader-translation:visible").count(), 0);
      await page.goto(lesson + "?mode=teacher");
      assert(await first.locator(".reader-teacher-notes").isVisible());
      assert.equal(await page.locator("[data-peek-notes][aria-expanded=true]").count(), await page.locator("[data-peek-notes]").count());
      assert.equal(await page.locator(".reader-translation:visible").count(), 0);

      await page.setViewportSize({width:1440,height:1180});
      await page.goto(lesson);
      const visible = row("translation");
      await visible.control.evaluate(align, "start");
      const before = await getScroll();
      await page.keyboard.press("Enter");
      assert(await visible.panel.isVisible());
      assert.deepEqual(await getScroll(), before, "In-view panel expands without a scroll");
      assert(await visible.control.evaluate(node => node === document.activeElement));
      assert.deepEqual(errors, []);
      console.log(name + ": translation and teacher panels, exact return position/focus, independent panes, in-place reveal, full translation, teacher deep link and five viewports.");
    } finally {
      await browser.close();
    }
  }
} finally {
  lines.close();
  server.kill();
}
