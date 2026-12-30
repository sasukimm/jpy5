import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";

const preview = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"]
});
const urls = createInterface({input: preview.stdout});
const captures = process.argv.includes("--screenshots");
const dir = "test-results/hiyori-interiors";
const pages = [
  ["hub", "chapter-15.html"],
  ["long-title", "chapter-16.html"],
  ["vocabulary", "chapter-15-vocabulary.html"],
  ["grammar", "chapter-15-notes.html"],
  ["reader", "chapter-15-reading.html"],
  ["listening", "chapter-15-textbook.html"],
  ["worksheet", "chapter-15-review.html"],
  ["quiz", "chapter-15-quiz.html"],
  ["history", "chapter-15-history.html"],
  ["archive", "articles.html"],
  ["article", "article-lesson-15-accepting-offers.html"],
  ["midterm", "midterm.html"]
];
const widths = [
  {width: 375, height: 812}, {width: 390, height: 844}, {width: 768, height: 1024},
  {width: 844, height: 390}, {width: 1024, height: 768}, {width: 1440, height: 1000}
];

function firstUrl() {
  return new Promise((resolve, reject) => {
    preview.once("error", reject);
    preview.once("exit", code => reject(new Error(`Preview exited with ${code}`)));
    urls.on("line", line => {
      const url = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) resolve(url + "/");
    });
  });
}

async function verifyHubPractice(context, base, name) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14));
  const panel = page.locator(".hy-hub-actions");
  const primary = panel.locator(".hy-hub-primary");
  const label = panel.locator("[data-hy-hub-label]");
  const hub = base + "chapter-15.html";
  const practice = page.locator("#hy-practice");
  const action = actionName => practice.locator('[data-hy-action="' + actionName + '"]').first();
  const incoming = [];
  page.on("request", request => incoming.push(request.url()));

  for (let lesson = 13; lesson <= 20; lesson++) {
    incoming.length = 0;
    await page.goto(base + "chapter-" + lesson + ".html");
    assert.equal(await label.textContent(), "開始 3 題短練");
    assert.equal(await primary.getAttribute("href"), "index.html?practice=quick&lesson=" + lesson);
    assert.equal(await page.locator(".progress-ring > span").textContent(), "教材覆蓋");
    assert.equal(await panel.getByRole("link", { name: "文法測驗" }).getAttribute("href"), "chapter-" + lesson + "-quiz.html");
    assert.equal(incoming.filter(url => url.endsWith("/assets/hiyori-hub.js")).length, 1);
    assert(!incoming.some(url => /\/assets\/hiyori-(?:deck|practice)\.js/.test(url)));
  }

  await page.goto(base + "chapter-15-vocabulary.html");
  await page.waitForFunction(() => localStorage.getItem("jpy5-navigation-lesson-activity-v1.15") === "vocabulary");
  await page.goto(hub);
  const moduleResume = panel.locator("[data-hy-resume-module]");
  await page.waitForFunction(() => document.querySelector("[data-hy-resume-module]").textContent === "返回生字");
  assert.equal(await moduleResume.getAttribute("href"), "chapter-15-vocabulary.html");
  await primary.click();
  await practice.locator("#hy-practice-title").waitFor();
  const answer = async id => {
    if (await action("reveal").count()) await action("reveal").click();
    const index = await page.evaluate(id => window.HiyoriDeck[15].cards.find(card => card.id === id).answer, id);
    await practice.locator('[data-hy-option="' + index + '"]').click();
    await action("next").click();
  };
  await answer("situation");
  await action("close").click();
  await page.goto(hub);
  assert.equal(await label.textContent(), "接續短練");
  assert.equal(await panel.locator("[data-hy-hub-count]").textContent(), "1 題");
  assert.equal(await panel.locator("p").textContent(), "上次開啟的題組已保留。");
  await primary.click();
  await action("text").click();
  await answer("dialogue-7");
  await practice.locator("[data-hy-draft]").fill("どら焼きが買えるだけでなく、ろくろで茶碗を作ることもできるよ。");
  if (await action("reveal").count()) await action("reveal").click();
  if (await action("audit-review").isVisible()) await action("audit-review").click();
  const audit = practice.locator("[data-hy-audit-check]");
  assert.equal(await audit.count(), 4);
  if (await audit.first().isDisabled()) await (await action("audit-confirmed").count() ? action("audit-confirmed") : action("audit-corrected")).click();
  if (!await audit.first().isVisible()) {
    assert.equal(await action("audit-again").textContent(), "有項未肯定");
    await action("audit-again").click();
  }
  for (const check of await audit.all()) await check.check();
  await action("audit-submit").click();
  if (await action("next").count()) await action("next").click();
  assert.match(await practice.locator("#hy-practice-title").innerText(), /已完成 3／3/);
  await practice.locator('.hy-practice-course-link[href="chapter-15.html"]').click();
  await page.waitForURL(hub);
  await panel.getByRole("heading", { name: "三題小目標已達成", exact: true }).waitFor();
  assert.equal(await panel.locator("h2").textContent(), "三題小目標已達成");
  assert.equal(await panel.locator("[data-hy-hub-count]").textContent(), "3 題");
  assert.equal(await label.textContent(), "選做・短練");
  assert.equal(await page.locator('[data-progress="overall"]').textContent(), "0%");
  assert.equal(await moduleResume.getAttribute("href"), "chapter-15-vocabulary.html");
  await page.locator(".site-utilities > summary").click();
  await page.locator("[data-theme-select]").selectOption("dark");
  await page.keyboard.press("Escape");
  for (const viewport of [widths[1], widths[2], widths[5]]) {
    await page.setViewportSize(viewport);
    assert(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    if (captures) await page.screenshot({ path: `${dir}/${name}-hub-finished-${viewport.width}-dark.png` });
  }

  await page.setViewportSize(widths[1]);
  await page.goto(base);
  await page.locator('.hy-board-action[data-hy-start="deep"]').click();
  const prompt = await practice.locator("#hy-practice-title").innerText();
  await action("close").click();
  await page.goto(hub);
  assert.equal(await label.textContent(), "接續深入練習");
  assert(!await panel.locator("[data-hy-hub-deep]").isVisible());
  assert.equal(await primary.getAttribute("href"), "index.html?practice=deep&lesson=15");
  if (captures) await page.screenshot({ path: `${dir}/${name}-hub-deep-resume-390-dark.png` });
  await primary.click();
  assert.equal(await practice.locator("#hy-practice-title").innerText(), prompt);
  await action("close").click();
  await page.goto(hub);
  await page.clock.setFixedTime(new Date(2026, 11, 30, 9));
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  assert.equal(await label.textContent(), "開始 3 題短練", "yesterday's untouched deep draft is not a recommendation today");

  await page.evaluate(() => {
    localStorage.setItem("jpy5.chapter15.hiyori.v1", '{"cards":{"old-card":{"result":"correct","at":' + Date.now() + '}}}');
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", "invalid json");
    dispatchEvent(new Event("hy:owner"));
  });
  assert.equal(await panel.locator("h2").textContent(), "本課題組");
  await page.close();
}

try {
  const base = await firstUrl();
  const heroImage = await fetch(base + "assets/hiyori-coast.webp", {method: "HEAD"});
  assert.equal(heroImage.status, 200);
  assert.equal(heroImage.headers.get("content-type"), "image/webp");
  assert.equal((await fetch(base + "test-results/goal.md")).status, 404);
  if (captures) await mkdir(dir, {recursive: true});
  for (const [name, engine] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({
        viewport: widths[1], serviceWorkers: "block", reducedMotion: "reduce", hasTouch: true
      });
      await context.route("**/*", target =>
        target.request().url().startsWith(base) ? target.continue() : target.abort());
      await context.addInitScript(() => {
        for (let i = 13; i <= 20; i++) {
          const key = 'jpy5.chapter' + i + '.theme';
          if (!localStorage.getItem(key)) localStorage.setItem(key, '"light"');
        }
      });
      const hubContext = await browser.newContext({
        viewport: widths[1], serviceWorkers: "block", reducedMotion: "reduce", hasTouch: true
      });
      await hubContext.route(/^https:\/\//, route => route.abort());
      await verifyHubPractice(hubContext, base, name);
      await hubContext.close();
      console.log(`${name}: eight lightweight hub entries, real completed short practice, resumed quick/deep, malformed records, local rollover, dark mobile/tablet/desktop.`);
      if (process.argv.includes("--hub-only")) continue;
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push([page.url(), error.message]));
      const go = async path => {
        const response = await page.goto(base + path);
        assert.equal(response.status(), 200, path);
      };
      await go("chapter-15.html");
      assert.equal(await page.locator("[data-hy-resume-module]").textContent(), "從生字開始");
      assert.equal((await page.locator(".hy-hub-primary").getAttribute("href")), "index.html?practice=quick&lesson=15");
      await page.locator(".book-lesson-picker summary").focus();
      await page.keyboard.press("Enter");
      assert.equal(await page.locator(".book-lesson-picker").evaluate(el => el.open), true);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".book-lesson-picker").evaluate(el => el.open), false);
      assert(await page.locator(".book-lesson-picker summary").evaluate(el => el.matches(":focus-visible")));

      assert(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches));
      assert.equal(await page.locator("html").evaluate(el => getComputedStyle(el).scrollBehavior), "auto");
      await page.locator(".book-study-header .book-display > summary").click();
      await page.locator('[data-study-size="large"]').click();
      assert.equal(await page.locator("html").getAttribute("data-study-size"), "large");
      await page.locator('[data-study-size="normal"]').click();
      await go("chapter-15-vocabulary.html");
      await page.locator("[data-vocab-list-toggle]").click();
      await page.locator("#vocab-search").fill("あり");
      assert(await page.locator("#vocab-count").textContent());
      assert(await page.locator("#vocab-search").evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16));
      const moduleRoute = await page.locator(".book-lesson-menu [data-lesson-target='16']").getAttribute("href");
      assert.equal(moduleRoute, "chapter-16-vocabulary.html");
      await go("chapter-15.html");
      await page.waitForFunction(() => document.querySelector("[data-hy-resume-module]").textContent === "返回生字");
      assert.equal(await page.locator("[data-hy-resume-module]").getAttribute("href"), "chapter-15-vocabulary.html");

      await go("chapter-15-notes.html");
      await page.locator(".ch14-toc-trigger").click();
      const grammar = page.locator(".ch14-toc-sheet");
      await grammar.locator("input[type=search]").fill("という");
      if (captures) await page.screenshot({path: dir + "/" + name + "-grammar-search-390-light.png"});
      const results = grammar.locator(".ch14-toc-list a:visible");
      assert(await results.count() > 0);
      assert(await results.count() < await grammar.locator(".ch14-toc-list a").count());
      await results.first().click();
      assert.equal(await grammar.isVisible(), false);
      assert(await page.evaluate(() => document.activeElement.matches(".note-card h3")));
      await page.locator(".ch14-toc-trigger").click();
      await grammar.locator('select[aria-label="跳到老師補充"]').selectOption("teacher-december-wakedehanai");
      assert.equal(await page.locator("#teacher-december-wakedehanai").evaluate(node => node.open), true);

      await go("chapter-15-reading.html");
      const furigana = page.locator("#furigana-toggle");
      await furigana.click();
      assert.equal(await furigana.getAttribute("aria-pressed"), "false");
      assert.equal(await page.locator(".reading-audio-dock").isVisible(), true);
      await page.locator(".reader-header [data-reader-display]").click();
      await page.locator("#font-up").click();
      assert.equal(await page.locator(".reader-course-link").getAttribute("aria-label"), "返回首頁");

      await go("articles.html?q=接受&lesson=15");
      const search = page.locator("#archive-search");
      assert.equal(await search.inputValue(), "接受");
      assert.equal(await page.locator("#archive-lesson").inputValue(), "15");
      assert(await page.locator("#archive-posts .post-card:visible").count() > 0);
      await search.fill("xyznotfound");
      assert(await page.locator("[data-archive-empty]").isVisible());
      assert(!new URL(page.url()).searchParams.has("q"));
      await page.reload();
      assert.equal(await search.inputValue(), "xyznotfound");
      await page.locator("[data-archive-empty] button").click();
      assert.equal(await search.inputValue(), "");
      assert.equal(new URL(page.url()).search, "");

      await go("chapter-15.html");
      await page.locator(".book-study-header .site-utilities > summary").click();
      await page.locator("[data-theme-select]").selectOption("light");
      await page.keyboard.press("Escape");
      for (const [label, path] of pages) {
        await page.setViewportSize(widths[1]);
        await go(path);
        await page.locator("main h1").first().waitFor({state: "attached"});
        for (const viewport of widths) {
          await page.setViewportSize(viewport);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} ${label}: overflow at ${viewport.width}`);
          const pageTheme = await page.locator("html").getAttribute("data-theme");
          if (captures && [390, 844, 1440].includes(viewport.width) && ["hub", "reader", "archive", "midterm", "vocabulary"].includes(label)) {
            await page.screenshot({path: `${dir}/${name}-${label}-${viewport.width}-${pageTheme ?? "light"}.png`});
          }
        }
      }

      await page.setViewportSize(widths[1]);
      await go("chapter-15.html");
      await page.locator(".book-study-header .site-utilities > summary").click();
      await page.locator("[data-theme-select]").selectOption("dark");
      await page.keyboard.press("Escape");
      for (const [label, path] of pages.filter(([label]) => ["hub", "reader", "listening", "midterm"].includes(label))) {
        await go(path);
        if (label === "midterm") {
          await page.locator(".site-utilities > summary").click();
          await page.locator("[data-theme-select]").selectOption("dark");
          await page.keyboard.press("Escape");
          await page.reload();
        }
        assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
        if (captures) await page.screenshot({path: `${dir}/${name}-${label}-390-dark.png`});
      }
      assert.deepEqual(errors, []);
      console.log(`${name}: ${pages.length} interiors at ${widths.length} widths, keyboard, text zoom, reduced motion, lesson resume, vocabulary, grammar search and teacher shortcuts, furigana, article search, persisted dark mode.`);
    } finally {
      await browser.close();
    }
  }
} finally {
  urls.close();
  preview.kill();
}
