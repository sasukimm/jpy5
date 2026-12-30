import assert from "node:assert/strict";
import { readFile, mkdir, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium, webkit } from "playwright";
import { syncableKey } from "../assets/firebase-sync.mjs";

const types = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp",
  ".webmanifest": "application/manifest+json",
};
const server = createServer(async (request, response) => {
  const file = new URL(request.url, "http://localhost").pathname.slice(1) || "index.html";
  const publicPath = /^(?:[a-z0-9-]+\.html|manifest\.webmanifest|assets\/[a-z0-9._-]+)$/i.test(file);
  if (!publicPath || !Object.hasOwn(types, extname(file))) return response.writeHead(404).end();
  try {
    const bytes = await readFile(file);
    response.writeHead(200, { "Content-Type": types[extname(file)], "Cache-Control": "no-store" }).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const screenshots = process.env.JPY5_HIYORI_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function contextFor(browser) {
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  await context.route(/^https:\/\//, route => route.abort());
  await context.addInitScript(() => localStorage.setItem("jpy5.chapter13.theme", JSON.stringify("light")));
  return context;
}

async function loadHome(page, query = "") {
  await page.goto(base + query, { waitUntil: "load" });
  await page.waitForFunction(() => !document.querySelector("[data-home-lesson-picker] select").disabled);
  await page.getByRole("progressbar", { name: "今日三題練習目標" }).waitFor();
}

const picker = page => page.locator("[data-hy-lesson]");
const course = page => page.locator("[data-home-lesson-picker] select");
const action = (page, mode) => mode === "quick" ? page.locator("[data-hy-primary]") : page.locator('.hy-board-action[data-hy-start="' + mode + '"]');
const practice = page => page.locator("#hy-practice");
const reviewLabel = page => page.locator("[data-hy-due-label]");
const track = page => page.locator("[data-hy-track]");

async function headerBounds(page) {
  return page.locator(".site-header").evaluate(header =>
    [header, ...header.querySelectorAll(".brand, .site-nav a, .site-utilities > summary")].map(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    }));
}

async function setAppearance(page, theme) {
  await page.locator(".site-utilities > summary").click();
  await page.locator("[data-theme-select]").selectOption(theme);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
}

async function checkThemeArtwork(browser, engine) {
  const artwork = { light: "hiyori-coast.webp", dark: "hiyori-night.webp" };
  for (const theme of ["light", "dark"]) {
    const other = theme === "light" ? "dark" : "light";
    const context = await browser.newContext({ serviceWorkers: "block", colorScheme: other, reducedMotion: "reduce" });
    await context.route(/^https:\/\//, route => route.abort());
    await context.addInitScript(value => localStorage.setItem("jpy5-appearance-theme-v1", JSON.stringify(value)), theme);
    const page = await context.newPage();
    const requested = [];
    page.on("request", request => {
      const file = new URL(request.url()).pathname.split("/").at(-1);
      if (Object.values(artwork).includes(file)) requested.push(file);
    });
    const width = theme === "dark" ? 390 : 1440;
    await page.setViewportSize({ width, height: theme === "dark" ? 844 : 1000 });
    await loadHome(page);
    const scene = page.locator(".hy-hero-art");
    assert.deepEqual(requested, [artwork[theme]], "only the selected artwork loads on initial navigation");
    assert.match(await scene.evaluate(node => getComputedStyle(node).backgroundImage), new RegExp(artwork[theme]));
    if (theme === "dark") {
      await checkNightHeadlineContrast(page);
      for (const [width, height] of [[320, 568], [390, 664], [768, 1024], [1440, 1000]]) {
        await page.setViewportSize({ width, height });
        await picker(page).selectOption("19");
        await checkGeometry(page, width, height);
        if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-night-selected-" + width + ".png") });
        await checkNightHeadlineContrast(page);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await checkHeroControlContrast(page, picker(page));
      await checkHeroControlContrast(page, action(page, "quick"));
    }
    const newImage = page.waitForResponse(response => response.url().endsWith("/" + artwork[other]) && response.ok());
    await setAppearance(page, other);
    await newImage;
    assert.deepEqual(requested, [artwork[theme], artwork[other]], "a theme change loads its artwork on demand");
    await context.close();
  }
}

async function checkNightHeadlineContrast(page) {
  const geometry = await page.locator(".hy-hero h1").evaluate(heading => {
    const rects = Array.from(heading.querySelectorAll("span")).flatMap(span => {
      const range = document.createRange();
      range.selectNodeContents(span);
      return Array.from(range.getClientRects(), ({ left, top, right, bottom }) => ({ left, top, right, bottom }));
    });
    const ink = getComputedStyle(heading).color.match(/\d+/g).slice(0, 3).map(Number);
    heading.style.visibility = "hidden";
    return { ink, rects };
  });
  const screenshot = await page.screenshot({ scale: "css" });
  await page.locator(".hy-hero h1").evaluate(node => node.style.removeProperty("visibility"));
  const contrast = await page.evaluate(async ({ geometry, png }) => {
    const image = new Image();
    image.src = "data:image/png;base64," + png;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const luminance = channels => channels.reduce((sum, value, i) => {
      const channel = value / 255;
      return sum + (channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i];
    }, 0);
    const ink = luminance(geometry.ink);
    let min = Infinity;
    for (const { left, top, right, bottom } of geometry.rects) {
      const width = Math.round(right - left), height = Math.round(bottom - top);
      const pixels = context.getImageData(Math.round(left), Math.round(top), width, height).data;
      for (let j = 0; j < pixels.length; j += 4) {
        const surface = luminance([pixels[j], pixels[j + 1], pixels[j + 2]]);
        min = Math.min(min, (Math.max(ink, surface) + .05) / (Math.min(ink, surface) + .05));
      }
    }
    return min;
  }, { geometry, png: screenshot.toString("base64") });
  assert(contrast >= 3 && Number.isFinite(contrast), `headline has large-text contrast against the actual night art (${contrast.toFixed(2)}:1)`);
}

async function checkFaviconLinks() {
  const pages = (await readdir(".")).filter(path => path.endsWith(".html"));
  assert.equal(pages.length, 117);
  for (const page of pages) {
    const html = await readFile(page, "utf8");
    assert.match(html, /<head><script src="assets\/site-theme\.js"><\/script>/i, page);
    assert.equal((html.match(/src="assets\/site-theme\.js"/g) ?? []).length, 1, page);
    assert.deepEqual(html.match(/<link\b[^>]*\brel="icon"[^>]*>/g), [
      '<link rel="icon" href="assets/hiyori-favicon.svg" type="image/svg+xml">'
    ], page);
  }
  const response = await fetch(base + "assets/hiyori-favicon.svg");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/svg+xml");
  assert((await response.arrayBuffer()).byteLength < 1024);
  const home = await readFile("index.html", "utf8");
  assert.match(home, /<link rel="apple-touch-icon" href="assets\/app-icon\.png">/);
  console.log("PASS lightweight SVG favicon for all " + pages.length + " pages and correct MIME type.");
}

async function checkSharedTheme(browser, engine) {
  const context = await browser.newContext({ serviceWorkers: "block", colorScheme: "dark", viewport: { width: 390, height: 844 } });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  const assertMode = async (expected, tab = page) => {
    assert.equal(await tab.locator("html").getAttribute("data-theme"), expected);
    assert.equal(await tab.locator("html").getAttribute("data-theme-preference"), expected);
    assert.equal(await tab.locator("[data-theme-select]").inputValue(), expected);
  };

  await loadHome(page);
  const key = "jpy5-appearance-theme-v1";
  assert(!syncableKey(key));
  await page.evaluate(key => {
    localStorage.removeItem(key);
    localStorage.setItem("jpy5.chapter15.theme", '"dark"');
  }, key);
  await page.goto(base + "chapter-15-quiz.html");
  await assertMode("dark");
  await loadHome(page);
  await assertMode("dark");
  await setAppearance(page, "light");
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key), "light");

  // Freeze the deferred controller so the head script is responsible for the initial theme.
  await page.route(/\/assets\/(?:ch15-)?common\.js(?:\?|$)/, route => route.abort());
  await page.goto(base + "chapter-15-review.html", { waitUntil: "domcontentloaded" });
  await assertMode("light");
  await page.unroute(/\/assets\/(?:ch15-)?common\.js(?:\?|$)/);
  const pages = ["chapter-15-quiz.html", "chapter-15.html", "articles.html", "article-foundation-01-particles.html"];
  for (const path of pages) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await assertMode("light");
  }
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-theme-light-article.png") });
  const other = await context.newPage();
  await other.goto(base + "chapter-15-notes.html");
  await setAppearance(page, "dark");
  await other.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await assertMode("dark", other);
  await loadHome(page);
  await assertMode("dark");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.theme"))), "dark");
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-theme-dark-home.png") });
  await page.locator(".site-utilities > summary").click();
  await page.locator("[data-theme-select]").selectOption("auto");
  await other.waitForFunction(() => document.documentElement.dataset.themePreference === "auto");
  assert.equal(await other.locator("[data-theme-select]").inputValue(), "auto");
  await context.close();
}

async function checkSlowStart(browser) {
  for (const mode of ["quick", "deep", "unavailable"]) {
    const context = await contextFor(browser);
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    let release;
    const gated = new Promise(resolve => { release = resolve; });
    await page.route("**/assets/hiyori-deck.js", async route => {
      await gated;
      return mode === "unavailable" ? route.abort() : route.continue();
    });
    await page.goto(base, { waitUntil: "commit" });
    const button = action(page, mode === "deep" ? "deep" : "quick");
    await button.click();
    assert(await page.locator("[data-hy-loading]").isVisible());
    assert.equal(await button.getAttribute("aria-busy"), "true");
    await button.click();
    assert.equal(await page.evaluate(() => window.HiyoriPractice), undefined);
    release();
    if (mode === "unavailable") {
      await page.waitForURL("**/chapter-15-notes.html#teacher-december-dakejanaku");
    } else {
      await practice(page).waitFor();
      assert.match(await practice(page).locator(".hy-practice-head p").innerText(), mode === "deep" ? /第 15 課.+深入練習/ : /第 15 課.+三題短練/);
      assert.equal(page.url(), base);
      assert(!await page.locator("[data-hy-loading]").isVisible());
      await practice(page).locator('[data-hy-action="close"]').click();
      assert(!await practice(page).isVisible());
    }
    await context.close();
  }
  const noScript = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block" });
  await noScript.route(/^https:\/\//, route => route.abort());
  const page = await noScript.newPage();
  await page.goto(base);
  await action(page, "quick").click();
  await page.waitForURL("**/chapter-15-notes.html#teacher-december-dakejanaku");
  await noScript.close();
}

async function checkRatedCards(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14));
  await loadHome(page);
  await picker(page).selectOption("20");
  await action(page, "deep").click();
  await practice(page).locator('[data-hy-action="close"]').click();
  assert(!await action(page, "deep").isVisible());
  await page.goto(base + "chapter-20-flashcards.html");
  await page.waitForFunction(() => localStorage.getItem("jpy5-navigation-lesson-activity-v1.20") === "flashcards");
  for (const score of ["right", "wrong", "right"]) {
    await page.locator("#flashcard").click();
    await page.locator("#mark-" + score).click();
  }
  const recent = page.locator("[data-last-visit-link]");
  for (const date of [29, 30]) {
    await page.clock.setFixedTime(new Date(2026, 11, date, 16));
    await loadHome(page);
    assert.equal(await action(page, "quick").getAttribute("data-hy-start"), "quick");
    assert.equal(await picker(page).inputValue(), "15");
    assert.match(await action(page, "quick").innerText(), /3 題/);
    assert.match(await recent.innerText(), /第 20 課・記憶卡[\s\S]*已練 3／12 張・1 張錯卡/);
    assert.equal(await recent.getAttribute("href"), "chapter-20-flashcards.html?practice=wrong&deck=summary");
    assert.equal(await page.getByRole("region", { name: "其他課次" }).getByRole("link", { name: "第 20 課・接續深入練習" }).count(), 1);
    assert.equal(await track(page).getAttribute("aria-valuenow"), "0");
    assert(await page.locator(".home-module-nav").evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
    if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-rated-cards-day-" + date + ".png") });
  }
  await page.evaluate(async () => {
    const { applySnapshot } = await import("/assets/firebase-sync.mjs");
    const key = "jpy5.chapter20.flashcards";
    const saved = JSON.parse(localStorage.getItem(key));
    const catalog = JSON.parse(document.querySelector("#hy-card-catalog").textContent);
    const id = catalog[20].map(([name]) => "summary-" + name).find(name => !Object.hasOwn(saved.results, name));
    saved.results[id] = "right";
    saved.ratingUpdatedAt[id] = Date.now();
    applySnapshot({ [key]: JSON.stringify(saved) });
  });
  assert.match(await recent.innerText(), /已練 4／12 張・1 張錯卡/);
  assert.match(await page.locator("[data-hy-module-credit]").innerText(), /今日記憶卡 1 張/);
  await recent.click();
  await page.waitForURL("**/chapter-20-flashcards.html?practice=wrong&deck=summary");
  assert(await page.getByRole("region", { name: "錯卡重練" }).isVisible());
  await context.close();
}

async function checkLandscapeStart(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  for (const [width, height] of [[568, 320], [667, 340], [740, 360]]) {
    await page.setViewportSize({ width, height });
    await loadHome(page);
    for (const theme of ["light", "dark"]) {
      await setAppearance(page, theme);
      const box = await action(page, "quick").boundingBox();
      assert(box.y >= 0 && box.y + box.height <= height, `quick start is visible at ${width}×${height} in ${theme}`);
      assert.equal(await page.locator("[data-hy-module-quiz]").getAttribute("href"), "chapter-15-quiz.html");
      if (screenshots) await page.screenshot({ path: join(screenshots, `${engine}-landscape-start-${width}-${theme}.png`) });
    }
  }
  await context.close();
}

async function checkFaviconAppearance(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await loadHome(page);
  const url = await page.locator('link[rel="icon"]').evaluate(link => link.href);
  await page.setContent('<div style="display:inline-flex"><div style="background:#faf8f2;padding:16px"><img width="16" height="16"><img width="32" height="32"></div><div style="background:#101c24;padding:16px"><img width="16" height="16"><img width="32" height="32"></div></div>');
  await page.locator("img").evaluateAll((icons, url) => Promise.all(icons.map(icon => {
    icon.src = url;
    return icon.decode();
  })), url);
  assert.equal(await page.locator("img").count(), 4);
  if (screenshots) await page.locator("body > div").first().screenshot({ path: join(screenshots, engine + "-favicon-light-dark.png") });
  await context.close();
}

async function checkGeometry(page, width, height) {
  const geometry = await page.evaluate(() => {
    const main = document.querySelector(".home-page").getBoundingClientRect();
    const title = document.querySelector(".hy-hero h1");
    const phrases = [...title.children].map(span => {
      const range = document.createRange();
      range.selectNodeContents(span);
      const fragments = [...range.getClientRects()];
      return fragments.map(({ left, right, top }) => ({ left, right, top }));
    });
    return {
      main: { left: main.left, right: main.right },
      shortcuts: [...document.querySelectorAll(".home-module-nav a")].map(link => {
        const { height, bottom } = link.getBoundingClientRect();
        return { height, bottom };
      }),
      width: document.documentElement.scrollWidth,
      phrases
    };
  });
  assert(geometry.width <= width, `Horizontal overflow at ${width}px`);
  assert(geometry.phrases.every(fragments => fragments.length === 1
    && fragments[0].left >= geometry.main.left && fragments[0].right < geometry.main.right),
  `Split or clipped headline at ${width}px: ${await page.locator(".hy-hero h1").innerText()}`);
  assert(geometry.shortcuts.every(link => link.height >= 44), "Study links keep 44px touch targets");
  if (width === 390 && height === 844) {
    const lesson = await picker(page).inputValue();
    assert(geometry.shortcuts.every(link => link.bottom < height),
      `Five study links fit the initial 390px viewport for lesson ${lesson} (bottom ${geometry.shortcuts[0]?.bottom})`);
  }
}

async function checkLayout(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  const sizes = [[320, 568], [320, 780], [375, 812], [390, 844], [768, 1024], [1024, 768], [1440, 1000]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await loadHome(page);
    const original = await headerBounds(page);
    for (const lesson of ["15", "13", "14", "16", "17", "18", "19", "20"]) {
      await picker(page).selectOption(lesson);
      assert.equal(await course(page).inputValue(), lesson);
      assert.match(await action(page, "deep").getAttribute("href"), new RegExp(`chapter-${lesson}-textbook\\.html`));
      await checkGeometry(page, width, height);
    }
    if (width === 320 && height === 568) assert((await action(page, "quick").boundingBox()).y + (await action(page, "quick").boundingBox()).height < height);
    if (width === 768) assert(await page.locator(".hy-progress-count").evaluate(node => {
      const label = document.createRange();
      label.selectNodeContents(node.parentElement.firstChild);
      return Math.abs(node.getBoundingClientRect().top - label.getBoundingClientRect().top) < 1;
    }), "Tablet question count stays on the same line as its label");
    await picker(page).selectOption("15");
    assert.equal(await page.locator(".hy-quick").evaluate(element => getComputedStyle(element).transitionDuration), "0s");
    assert.equal(await page.locator("html").evaluate(element => getComputedStyle(element).scrollBehavior), "auto");
    if (screenshots) {
      await page.screenshot({ path: join(screenshots, `hiyori-home-${engine}-${width}-light.png`) });
      await setAppearance(page, "dark");
      await checkGeometry(page, width, height);
      await page.screenshot({ path: join(screenshots, `hiyori-home-${engine}-${width}-dark.png`) });
      await setAppearance(page, "light");
    }
    for (const pagePath of ["articles.html", "article-lesson-15-accepting-offers.html", "midterm.html"]) {
      await page.goto(base + pagePath, { waitUntil: "domcontentloaded" });
      assert.deepEqual(await headerBounds(page), original, `${pagePath} header at ${width}px in ${engine}`);
    }
  }
  if (screenshots) {
    await loadHome(page);
    await page.screenshot({ path: join(screenshots, `hiyori-home-${engine}-full.png`), fullPage: true });
  }
  await context.close();
}

async function checkPractice(browser) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await loadHome(page);
  assert.equal(await picker(page).inputValue(), "15");
  assert.equal(await reviewLabel(page).innerText(), "題組暫無到期題目");
  const forecast = page.locator("#hy-review-forecast");
  await action(page, "review").click();
  assert(await forecast.isVisible());
  assert.match(await forecast.innerText(), /按練習結果顯示複習日期/);
  await action(page, "review").click();
  assert.equal(await action(page, "review").getAttribute("aria-expanded"), "false");
  assert.equal(await track(page).getAttribute("aria-valuenow"), "0");
  assert.equal(await page.locator("[data-hy-pattern]").getAttribute("href"), "chapter-15-notes.html#ch15-grammar-dakejanaku");

  await page.locator('[data-module="vocabulary"]').click();
  await page.waitForURL("**/chapter-15-vocabulary.html");
  await page.locator("#vocab-wrong").click();
  await page.locator("#vocab-right").click();
  const twoCards = await page.context().newPage();
  await loadHome(twoCards);
  await twoCards.evaluate(() => {
    const key = "jpy5.chapter15.vocabulary.cards.v2";
    const state = JSON.parse(localStorage.getItem(key));
    state.results.undone = null;
    localStorage.setItem(key, JSON.stringify(state));
    dispatchEvent(new StorageEvent("storage", { key }));
  });
  assert.equal(await twoCards.locator("[data-hy-vocab-stats]").innerText(), "生字累計 2 / 146 詞・答對 1 詞");
  assert.equal(await twoCards.locator("[data-hy-module-credit]").innerText(), "今日生字 2 詞 ↓");
  assert(await twoCards.locator("[data-hy-module-credit]").isVisible());
  assert.equal(await track(twoCards).getAttribute("aria-valuenow"), "0");
  await twoCards.close();
  await page.locator("#vocab-right").click();
  await loadHome(page);
  assert.equal(await page.locator("[data-hy-vocab-stats]").innerText(), "生字累計 3 / 146 詞・答對 2 詞");
  assert.equal(await page.locator("[data-hy-module-credit]").innerText(), "今日生字 3 詞 ↓");
  assert.equal(await track(page).getAttribute("aria-valuenow"), "0", "Vocabulary records are separate from the question set");
  assert.equal(await page.locator("[data-hy-vocab-review]").innerText(), "重練 1 個錯詞 →");
  await page.locator("[data-hy-vocab-review]").click();
  await page.waitForURL(url => url.pathname.endsWith("chapter-15-vocabulary.html") && url.searchParams.get("practice") === "wrong");
  assert.equal(await page.locator('[data-vocab-filter="wrong"]').getAttribute("aria-pressed"), "true");
  assert.match(await page.locator("#vocab-card-number").innerText(), new RegExp("1 / 1"));
  await page.locator("#vocab-right").click();
  await loadHome(page);
  assert.equal(await page.locator("[data-hy-vocab-stats]").innerText(), "生字累計 3 / 146 詞・答對 3 詞");
  assert.equal(await page.locator("[data-hy-vocab-review]").isVisible(), false);
  await page.evaluate(() => {
    const key = "jpy5.chapter17.quiz.history";
    localStorage.setItem(key, JSON.stringify([{ date: new Date().toISOString(), total: 3, score: 2 }]));
    dispatchEvent(new StorageEvent("storage", { key }));
  });
  assert.equal(await page.locator("[data-hy-grammar-stats]").innerText(), "第 17 課・最近文法測驗・答對 2 / 3 題");
  assert.equal(await page.locator("[data-hy-grammar-history]").getAttribute("href"), "chapter-17-history.html");
  await page.evaluate(() => {
    localStorage.removeItem("jpy5.chapter15.vocabulary.cards.v2");
    localStorage.removeItem("jpy5.chapter17.quiz.history");
    dispatchEvent(new Event("hy:owner"));
  });
  assert.equal(await page.locator("#hy-module-progress").isVisible(), false);
  assert.equal(await page.locator("[data-hy-module-credit]").isVisible(), false);

  await course(page).selectOption("19");
  assert.equal(await picker(page).inputValue(), "19");
  await page.keyboard.press("Tab");
  const quick = action(page, "quick");
  await quick.focus();
  assert(await quick.evaluate(node => node.matches(":focus-visible")));
  await page.keyboard.press("Enter");
  await practice(page).locator("#hy-practice-title").waitFor();
  assert.match(await practice(page).innerText(), /第 19 課/);
  const reveal = practice(page).locator('[data-hy-action="reveal"]');
  await reveal.click();
  const answer = await page.evaluate(() => window.HiyoriDeck[19].cards.find(card => card.id === "situation").answer);
  await practice(page).locator('[data-hy-option="' + answer + '"]').click();
  await practice(page).locator('[data-hy-action="next"]').click();
  await practice(page).locator('[data-hy-action="skip"]').click();
  const unfinished = await practice(page).locator("#hy-practice-title").innerText();
  await practice(page).locator('[data-hy-action="close"]').click();
  assert.equal(await page.locator(":focus").getAttribute("data-hy-start"), "quick");
  assert.equal(await track(page).getAttribute("aria-valuenow"), "1");
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "續練第 3 題");
  const expected = await page.evaluate(() => window.HiyoriPractice.preview(19, "quick"));
  await action(page, "review").click();
  assert.match(await forecast.locator("li").innerText(), /第 19 課/);
  assert.match(await forecast.locator("time").getAttribute("datetime"), /[0-9]{4}-[0-9]{2}-[0-9]{2}/);
  await action(page, "review").click();
  if (screenshots) await page.screenshot({ path: join(screenshots, "hiyori-home-returning.png") });
  assert.equal((await page.locator(".hy-hero h1").innerText()).replace(/\s+/g, ""), "把過往經驗，用在新場合。");
  if (expected.canHint) assert.equal(await page.locator("[data-hy-pattern]").isVisible(), false);
  await course(page).selectOption("15");
  await page.getByRole("link", { name: "第 19 課・接續短練" }).click();
  await practice(page).locator("#hy-practice-title").waitFor();
  assert.equal(await practice(page).locator("#hy-practice-title").innerText(), unfinished);
  await practice(page).locator('[data-hy-action="close"]').click();

  await page.evaluate(() => {
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    localStorage.setItem("jpy5.chapter20.hiyori.v1", JSON.stringify({
      cards: { situation: { at: Date.now(), due: date, result: "incorrect", level: 0 } },
    }));
    dispatchEvent(new Event("hy:progress"));
  });
  assert.equal(await reviewLabel(page).innerText(), "第 20 課有 1 題到期");
  await action(page, "review").click();
  await practice(page).locator("#hy-practice-title").waitFor();
  assert.match(await practice(page).innerText(), /第 20 課/);
  await practice(page).locator('[data-hy-action="close"]').click();

  await loadHome(page, "?practice=deep&lesson=17&source=lesson");
  await practice(page).locator("#hy-practice-title").waitFor();
  assert.match(await practice(page).innerText(), /第 17 課/);
  assert.equal(new URL(page.url()).search, "?source=lesson");
  assert.equal(await course(page).inputValue(), "17");
  await practice(page).locator('[data-hy-action="close"]').click();
  await page.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await practice(page).getAttribute("open"), null);
  assert.equal(await course(page).inputValue(), await picker(page).inputValue());
  assert.match(await page.locator("[data-hy-primary-label]").innerText(), /續練第 [13] 題/);

  await loadHome(page, "?practice=quick&practice=deep&lesson=15");
  assert.equal(new URL(page.url()).search, "");
  assert.equal(await practice(page).getAttribute("open"), null);
  await context.close();

  const fallbackContext = await contextFor(browser);
  await fallbackContext.route("**/assets/hiyori-practice.js", route => route.abort());
  const fallback = await fallbackContext.newPage();
  await fallback.goto(base + "?practice=quick&lesson=15", { waitUntil: "domcontentloaded" });
  assert(await fallback.locator("[data-hy-error]").isVisible());
  assert.equal(await fallback.locator("[data-hy-error] a").getAttribute("href"), "chapter-15-notes.html#teacher-december-dakejanaku");
  await action(fallback, "quick").click();
  await fallback.waitForURL("**/chapter-15-notes.html#teacher-december-dakejanaku");
  assert.equal(await fallback.locator("#teacher-december-dakejanaku").getAttribute("open"), "");
  await fallbackContext.close();
}

async function checkGoalState(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await loadHome(page);

  await action(page, "quick").click();
  await practice(page).locator('[data-hy-action="reveal"]').click();
  const answer = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "situation").answer);
  await practice(page).locator('[data-hy-option="' + (answer + 1) % 3 + '"]').click();
  await practice(page).locator('[data-hy-action="close"]').click();
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "回看第 1 題，再繼續");
  assert.equal(await page.locator("[data-hy-plan]").innerText(), "本輪結束再試 1 題");
  assert.equal(await reviewLabel(page).innerText(), "暫無其他到期題目");
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-queued-retry.png") });

  const tomorrowTime = await page.evaluate(() => {
    const now = Date.now();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dayOf = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, "0")).join("-");
    const day = dayOf(tomorrow);
    const later = new Date(tomorrow);
    later.setDate(later.getDate() + 2);
    const active = "jpy5.chapter15.hiyori.activeRun";
    const ids = window.HiyoriDeck[15].quick;
    const cards = Object.fromEntries(ids.map((id, index) => [id, {
      id: "fixture-" + index, at: now, due: day, result: ["correct", "read", "self"][index], level: 1,
    }]));
    localStorage.removeItem(active);
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards }));
    localStorage.setItem("jpy5.chapter17.hiyori.v1", JSON.stringify({ cards: {
      situation: { id: "recovered", at: now - 86400000, due: dayOf(later), result: "correct", level: 1, recovered: true }
    } }));
    dispatchEvent(new Event("hy:progress"));
    return tomorrow.getTime();
  });
  assert.equal(await page.locator(".hy-hero h1").innerText(), "今天達標了。");
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "查看複習安排");
  assert.equal(await page.locator("[data-hy-plan]").innerText(), "今天已練 3 題・明天補聽 1 題");
  assert.match(await reviewLabel(page).innerText(), /其中 1 題待補聽/);
  assert.match(await page.locator("[data-hy-alt-quick]").innerText(), /選做/);
  assert.equal(await page.locator("[data-hy-deep-title]").innerText(), "接續深入練習");
  assert.match(await page.locator("[data-hy-deep-detail]").innerText(), /18 秒對話片段聽辨、跟讀/);
  assert.match(await page.locator("[data-hy-deep-detail]").innerText(), /對話/);
  const skill = page.locator("[data-hy-next-skill]");
  assert.match(await skill.innerText(), /下次練習[\s\S]*明天・第 15 課・3 題，含 1 題補聽/);
  assert.doesNotMatch(await skill.innerText(), /甘えて|領情|提議/);
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-goal-met.png") });
  await setAppearance(page, "dark");
  await checkHeroControlContrast(page, action(page, "quick"));
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-goal-met-night.png") });
  await setAppearance(page, "light");
  await action(page, "quick").click();
  const forecast = page.locator("#hy-review-forecast");
  assert(await forecast.isVisible());
  const schedule = forecast.locator("ol > li");
  assert.equal(await schedule.count(), 2);
  assert.match(await schedule.nth(0).innerText(), /· 3 題[\s\S]*第 15 課 · 待補聽 1 題・表達自評 2 題/);
  const supplementType = await page.evaluate(() => HiyoriPractice.summary(15).upcomingItems.find(item => item.category === "audio")?.listeningLabel);
  assert.match(supplementType, /片段聽辨|短句聽辨/);
  assert((await schedule.nth(0).innerText()).includes(supplementType));
  assert.match(await schedule.nth(1).innerText(), /· 1 題[\s\S]*第 17 課 · 更正後重溫 1 題/);
  assert.doesNotMatch(await forecast.innerText(), /だけじゃなく|お言葉に甘えて/);
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-forecast-tomorrow.png"), fullPage: true });
  assert.equal(await practice(page).getAttribute("open"), null);
  await picker(page).selectOption("16");
  assert.match(await page.locator(".hy-hero h1").innerText(), /差一點發生/);
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "第 16 課短練");

  await page.clock.setFixedTime(tomorrowTime);
  await loadHome(page);
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "開始到期複習");
  assert.equal(await page.locator("[data-hy-pattern]").isVisible(), false);
  assert.doesNotMatch(await page.locator(".hy-hero h1").innerText(), /だけじゃなく|續練/);
  assert.match(await page.locator("[data-hy-plan]").innerText(), /先試着回想/);
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-next-day.png") });
  await action(page, "review").click();
  assert.match(await schedule.nth(0).innerText(), /今天可複習 · 3 題[\s\S]*待補聽 1 題・表達自評 2 題/);
  assert((await schedule.nth(0).innerText()).includes(supplementType));
  await context.setOffline(true);
  await page.evaluate(() => dispatchEvent(new Event("offline")));
  const supplement = forecast.getByRole("button", { name: /現在補聽第 15 課/ });
  assert(await supplement.isDisabled());
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await supplement.click();
  await practice(page).locator("#hy-practice-title").waitFor();
  assert.match(await practice(page).locator(".hy-practice-head").innerText(), /第 15 課/);
  await context.close();
}

async function checkMemoryState(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await loadHome(page);
  const memory = page.locator("[data-hy-memory]");
  assert.equal(await memory.isVisible(), false, "No empty memory dashboard");
  const expected = await page.evaluate(() => {
    const lesson = 15;
    const now = Date.now();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const due = [tomorrow.getFullYear(), String(tomorrow.getMonth() + 1).padStart(2, "0"), String(tomorrow.getDate()).padStart(2, "0")].join("-");
    const deck = window.HiyoriDeck[lesson];
    const correct = deck.cards.find(card => card.id === "situation");
    const listening = deck.cards.find(card => card.id === deck.quick[1] && card.kind === "listening");
    const idiom = deck.cards.find(card => card.id === "dialogue-3");
    const application = window.HiyoriDeck[19].cards.find(card => card.id === "situation");
    const cards = {
      [idiom.id]: { at: now, due, result: "correct", level: 2, id: "heard", form: 0 },
      [correct.id]: { at: now - 1000, due, result: "correct", level: 2, id: "delayed", form: 0 },
      [listening.id]: { at: now, due, result: "read", level: 0, id: "reading" },
      [deck.quick[2]]: { at: now, due, result: "self", level: 2, id: "self-assessment" },
    };
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards }));
    localStorage.setItem("jpy5.chapter19.hiyori.v1", JSON.stringify({ cards: {
      [application.id]: { at: now - 2000, due, result: "correct", level: 2, id: "recall-other-lesson", form: 0 }
    } }));
    dispatchEvent(new Event("hy:progress"));
    return [idiom, correct, application].map((card, index) => ({
      sample: card.options[card.answer],
      cue: index === 0 ? card.textClue : card.prompt,
      reason: card.explanation,
      href: card.href,
      lesson: index < 2 ? 15 : 19,
    }));
  });
  assert.equal(await memory.locator("[data-hy-memory-caption]").innerText(), "3 題隔日答對・1 題待補聽");
  await memory.locator(":scope > summary").click();
  assert.match(await memory.locator("li").first().innerText(), /2 題隔日答對・1 題自評・1 題文字練習/);
  const sample = memory.locator("[data-hy-memory-sample]");
  const answer = memory.locator("[data-hy-memory-answer]");
  const source = memory.locator("[data-hy-memory-source]");
  assert.equal(await sample.isVisible(), false);
  await memory.locator("[data-hy-memory-example] > summary").click();
  for (const [index, item] of expected.entries()) {
    if (index) await memory.getByRole("button", { name: "下一例" }).click();
    assert.equal(await memory.locator("[data-hy-memory-position]").innerText(), (index + 1) + "／3");
    assert.equal(await memory.locator("[data-hy-memory-course]").innerText(), "第 " + item.lesson + " 課");
    assert.equal(await memory.locator("[data-hy-memory-cue]").innerText(), item.cue);
    assert.equal(await source.getAttribute("href"), item.href);
    assert.equal(await sample.textContent(), "");
    await answer.locator("summary").click();
    await page.waitForFunction(text => document.querySelector("[data-hy-memory-sample]").textContent === text, item.sample);
    assert.equal(await sample.innerText(), item.sample);
    assert.equal(await memory.locator("[data-hy-memory-reason]").innerText(), item.reason);
    if (screenshots && index !== 1) {
      await page.setViewportSize({ width: 320, height: 740 });
      if (index === 2) await setAppearance(page, "dark");
      await memory.screenshot({ path: join(screenshots, engine + "-memory-" + (index === 0 ? "light" : "dark") + "-320.png") });
      assert(await memory.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      await setAppearance(page, "light");
    }
  }
  await memory.getByRole("button", { name: "下一例" }).click();
  assert.equal(await memory.locator("[data-hy-memory-position]").innerText(), "1／3");
  await memory.getByRole("button", { name: "上一例" }).click();
  assert.equal(await memory.locator("[data-hy-memory-position]").innerText(), "3／3");
  const supplement = memory.getByRole("button", { name: /補聽第 15 課・演出安排 2:21/ });
  await context.setOffline(true);
  await page.evaluate(() => dispatchEvent(new Event("offline")));
  assert(await supplement.isDisabled());
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await supplement.click();
  await practice(page).locator("#hy-practice-title").waitFor();
  assert.match(await practice(page).locator(".hy-practice-head").innerText(), /第 15 課/);
  await context.close();
}

async function checkRecapTicket(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 740 });
  await loadHome(page);
  await action(page, "quick").click();
  const dialog = practice(page);
  const control = name => dialog.locator('[data-hy-action="' + name + '"]').first();
  await control("reveal").click();
  const answer = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "situation").answer);
  await dialog.locator('[data-hy-option="' + answer + '"]').click();
  await control("next").click();
  await control("skip").click();
  await control("skip").click();
  const recap = dialog.locator(".hy-practice-recap");
  assert(await recap.getAttribute("data-hy-recap-earned") !== null);
  assert(await recap.evaluate(node => {
    const stamp = getComputedStyle(node, "::after");
    const title = document.createRange();
    title.selectNodeContents(node.querySelector("h2"));
    return stamp.maskImage !== "none" && title.getBoundingClientRect().right < node.getBoundingClientRect().right - parseFloat(stamp.width);
  }));
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, engine + "-recap-ticket-light-320.png") });
    await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    await page.screenshot({ path: join(screenshots, engine + "-recap-ticket-dark-320.png") });
  }
  await control("close").click();
  await page.evaluate(() => window.HiyoriPractice.start({ lesson: 15, mode: "quick" }));
  await control("skip").click();
  await control("skip").click();
  await control("skip").click();
  assert.match(await recap.innerText(), /本輪未作答/);
  assert.equal(await recap.getAttribute("data-hy-recap-earned"), null);
  assert(await recap.evaluate(node => getComputedStyle(node, "::after").content === "none"));
  await context.close();
}

async function checkLessonContinuity(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const assertLesson = async lesson => {
    assert.equal(await picker(page).inputValue(), String(lesson));
    assert.equal(await course(page).inputValue(), String(lesson));
    assert.equal(await page.locator("[data-selected-hub]").getAttribute("href"), "chapter-" + lesson + ".html");
    const hrefs = await page.locator(".home-module-nav a").evaluateAll(links => links.map(link => link.getAttribute("href")));
    assert.deepEqual(hrefs, ["vocabulary", "notes", "reading", "textbook", "review"].map(module => "chapter-" + lesson + "-" + module + ".html"));
  };
  await loadHome(page);
  await assertLesson(15);
  await picker(page).selectOption("20");
  await assertLesson(20);
  await action(page, "quick").click();
  await practice(page).locator('[data-hy-action="skip"]').click();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.querySelector("[data-home-lesson-picker] select").disabled);
  await assertLesson(20);
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "續練第 2 題");
  const classUpdate = page.getByRole("region", { name: "跟班進度" });
  assert.match(await classUpdate.innerText(), /第 15 課/);
  assert.equal(await classUpdate.locator("[data-hy-homework-original]").innerText(), "第 3 頁（老師冇講）");
  assert.equal(await classUpdate.locator(".hy-homework-status").innerText(), "待老師確認");
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-lesson20-resume.png") });

  await course(page).selectOption("19");
  await assertLesson(19);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await assertLesson(20);
  await action(page, "quick").click();
  await practice(page).locator('[data-hy-action="skip"]').click();
  await practice(page).locator('[data-hy-action="skip"]').click();
  await practice(page).locator('[data-hy-action="close"]').first().click();
  await assertLesson(20);
  await loadHome(page);
  await assertLesson(15);
  await page.evaluate(() => {
    localStorage.setItem("jpy5-sync-local-owner", "account:isolated-fixture");
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
    localStorage.setItem("jpy5.chapter18.hiyori.v1", JSON.stringify({
      cards: { situation: { id: "fixture", at: Date.now(), due: today, level: 0, result: "incorrect" } }
    }));
    dispatchEvent(new Event("hy:owner"));
  });
  await assertLesson(18);
  assert.equal(await page.locator("[data-hy-primary-label]").innerText(), "開始到期複習");
  await page.evaluate(() => {
    localStorage.removeItem("jpy5.chapter18.hiyori.v1");
    dispatchEvent(new StorageEvent("storage", { key: "jpy5-sync-local-owner", newValue: "guest" }));
  });
  await assertLesson(15);
  await context.close();
}
async function checkMakeup(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const today = new Date(2026, 11, 29, 14);
  await page.clock.setFixedTime(today);
  await loadHome(page);
  const primary = action(page, "quick");
  const label = primary.locator("[data-hy-primary-label]");
  const dialog = practice(page);
  const control = name => dialog.locator('[data-hy-action="' + name + '"]').first();
  await primary.click();
  await control("reveal").click();
  const answer = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "situation").answer);
  await dialog.locator('[data-hy-option="' + answer + '"]').click();
  await control("next").click();
  await control("skip").click();
  await control("skip").click();
  await control("close").click();
  assert.equal(await primary.getAttribute("data-hy-start"), "makeup");
  assert.equal(await label.innerText(), "補練 2 題");
  assert.equal(await track(page).getAttribute("aria-valuenow"), "1");
  assert.equal(await page.locator("[data-hy-pattern]").isVisible(), false);
  await action(page, "deep").click();
  const deepPrompt = await dialog.locator("#hy-practice-title").innerText();
  await control("close").click();
  assert.equal(await page.evaluate(() => HiyoriPractice.summary(15).resumableUnattempted), true);
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-makeup-home.png") });
  await page.reload();
  assert.equal(await label.innerText(), "補練 2 題");
  assert.equal(await page.locator('[data-hy-start="deep"]:visible').count(), 1);
  assert(!await page.locator("[data-hy-resume]").isVisible());
  await primary.click();
  assert(await control("text").isVisible());
  assert.match(await dialog.locator(".hy-practice-position").innerText(), /1 \/ 2/);
  await control("text").click();
  await control("close").click();
  assert.equal(await primary.getAttribute("data-hy-start"), "makeup");
  assert.match(await label.innerText(), /續練第 1 題/);
  await primary.click();
  assert(await control("audio").isVisible());
  await control("skip").click();
  assert.match(await dialog.locator(".hy-practice-position").innerText(), /2 \/ 2/);
  await control("close").click();
  await page.clock.setFixedTime(new Date(2026, 11, 30, 9));
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  assert.notEqual(await primary.getAttribute("data-hy-start"), "makeup");
  assert.doesNotMatch(await label.innerText(), /補練|續練/);
  assert.equal(await page.locator('[data-hy-start="review"]:not([aria-controls]):visible').count(), 1);
  assert.equal(await page.locator('[data-hy-start="deep"]:visible').count(), 1);
  await action(page, "deep").click();
  assert.equal(await dialog.locator("#hy-practice-title").innerText(), deepPrompt);
  await context.close();
}

async function checkCrossLessonWork(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14));
  await loadHome(page);
  const primary = action(page, "quick");
  const dialog = practice(page);
  const control = name => dialog.locator('[data-hy-action="' + name + '"]').first();
  const list = page.getByRole("region", { name: "其他課次" });
  assert(!await list.isVisible());
  await picker(page).selectOption("20");
  await action(page, "deep").click();
  await control("close").click();
  await course(page).selectOption("15");
  await primary.click();
  await control("reveal").click();
  const answer = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "situation").answer);
  await dialog.locator('[data-hy-option="' + answer + '"]').click();
  await control("next").click();
  await control("skip").click();
  await control("skip").click();
  await control("close").click();
  await page.reload();
  await page.waitForFunction(() => window.HiyoriPractice?.summary(15).makeUpRemaining === 2);
  assert.equal(await picker(page).inputValue(), "15");
  assert.equal(await course(page).inputValue(), "15");
  assert.match(await primary.innerText(), /補練 2 題/);
  for (const select of [picker(page), course(page)]) {
    assert.equal(await select.locator('option[value="15"]').textContent(), "第 15 課・補練 2 題");
  }
  const deepOther = list.getByRole("link", { name: "第 20 課・接續深入練習" });
  assert(await deepOther.isVisible());
  await page.setViewportSize({ width: 375, height: 812 });
  assert(await page.locator("[data-hy-deep-compact]").isVisible());
  assert(!await page.locator("[data-hy-deep-detail]").isVisible());
  assert.match(await page.locator("[data-hy-deep-compact]").innerText(), /餘\s*4 題[\s\S]*聽辨及跟讀/);
  assert(await page.locator("[data-hy-deep-compact]").evaluate(node => node.getBoundingClientRect().height <= parseFloat(getComputedStyle(node).lineHeight) * 2 + 1));
  assert.match(await page.locator("[data-hy-next-skill]").innerText(), /第 15 課・補聽/);
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-cross-lesson-makeup.png") });
  await primary.click();
  assert.match(await dialog.innerText(), /第 15 課/);
  assert.match(await dialog.locator(".hy-practice-position").innerText(), /1 \/ 2/);
  await control("close").click();
  await picker(page).selectOption("20");
  assert.match(await primary.innerText(), /續練第 1 題/);
  assert.equal(await course(page).inputValue(), "20");
  assert(await list.getByRole("link", { name: "第 15 課・接續今日補練" }).isVisible());
  await course(page).selectOption("15");
  await page.clock.setFixedTime(new Date(2026, 11, 30, 9));
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  assert(!await page.locator("[data-hy-makeup]").isVisible());
  assert.equal(await page.getByRole("link", { name: /補練 2 題/ }).count(), 0);
  assert.match(await primary.innerText(), /開始到期複習/);
  assert.match(await reviewLabel(page).innerText(), /1 題/);
  assert(await deepOther.isVisible());
  await context.close();
}

async function checkVoluntaryReview(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await loadHome(page);
  await checkGeometry(page, 390, 844);
  const extension = page.getByRole("link", { name: "本課延伸，第 15 課" });
  assert.equal(await extension.getAttribute("href"), "article-lesson-15-accepting-offers.html");
  const trio = await page.locator("#hy-featured-posts a").evaluateAll(links => links.map(link => link.getAttribute("href")));
  for (const [lesson, slug] of [[16, "ferry-ticket"], [17, "visiting-a-teacher"], [18, "making-up-backstage"], [19, "school-radio"], [20, "repair-cafe-interview"]]) {
    await course(page).selectOption(String(lesson));
    const article = page.getByRole("link", { name: `本課延伸，第 ${lesson} 課` });
    assert.equal(await article.getAttribute("href"), `article-lesson-${lesson}-${slug}.html`);
  }
  assert.deepEqual(await page.locator("#hy-featured-posts a").evaluateAll(links => links.map(link => link.getAttribute("href"))), trio);
  await picker(page).selectOption("15");
  await page.locator('[data-module="vocabulary"]').click();
  await page.waitForURL("**/chapter-15-vocabulary.html");
  await page.locator("#vocab-card").click();
  await page.locator("#vocab-wrong").click();
  await loadHome(page);
  assert.match(await reviewLabel(page).innerText(), /1 個錯詞可重溫/);
  await action(page, "review").click();
  const voluntary = page.locator("[data-hy-voluntary-review]");
  assert.match(await voluntary.innerText(), /自主複習[\s\S]*隨時選做/);
  assert.match(await page.locator("[data-hy-forecast-empty]").innerText(), /沒有安排題組的複習日期/);
  assert.equal(await track(page).getAttribute("aria-valuenow"), "0");
  assert.equal(await voluntary.getByRole("link", { name: /重練 1 個錯詞/ }).getAttribute("href"), "chapter-15-vocabulary.html?practice=wrong");
  await setAppearance(page, "dark");
  if (screenshots) await voluntary.locator("..").screenshot({ path: join(screenshots, engine + "-voluntary-review-dark.png") });
  await voluntary.getByRole("link", { name: /情境回想/ }).click();
  await page.waitForURL("**/chapter-15-vocabulary.html?practice=context");
  await page.locator("#hy-vocab-context[open]").waitFor();
  await context.close();
}

async function checkOrderedWork(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14));
  await loadHome(page);
  await action(page, "deep").click();
  await practice(page).locator('[data-hy-action="close"]').click();
  await page.evaluate(() => {
    const [choice, listening, speaking] = HiyoriDeck[15].quick;
    const key = "jpy5.chapter15.hiyori.activeRun";
    const active = JSON.parse(localStorage.getItem(key));
    active.makeUpPlan = { date: "2026-12-29", ids: [listening, speaking] };
    localStorage.setItem(key, JSON.stringify(active));
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards: {
      [choice]: { at: Date.now(), result: "incorrect", due: "2026-12-29", level: 0 },
    } }));
    dispatchEvent(new Event("hy:progress"));
  });
  const primary = action(page, "quick");
  assert.equal(await primary.getAttribute("data-hy-start"), "review");
  assert.match(await primary.innerText(), /重試 1 題/);
  assert.equal(await page.locator("[data-hy-plan]").innerText(), "先重試 1 題，再補練 2 題。");
  assert(await page.locator("[data-hy-makeup]").isVisible());
  assert.match(await action(page, "deep").innerText(), /深入練習・選做/);
  assert(!await page.locator("[data-hy-next-skill]").isVisible(), "numbered priorities replace a competing next-skill line");
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-review-first.png") });

  await page.evaluate(() => {
    const [choice, listening, speaking] = HiyoriDeck[15].quick;
    localStorage.removeItem("jpy5.chapter15.hiyori.activeRun");
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards: {
      [choice]: { at: Date.now(), result: "correct", due: "2026-12-30", level: 1 },
      [listening]: { at: Date.now(), result: "read", due: "2026-12-30", level: 0 },
      [speaking]: { at: Date.now(), result: "again", due: "2026-12-29", level: 0 },
    } }));
    dispatchEvent(new Event("hy:progress"));
  });
  assert.equal(await primary.getAttribute("data-hy-achieved"), "");
  assert.equal(await page.locator("[data-hy-plan]").innerText(), "今天已練 3 題・今天可重溫 1 題・明天補聽 1 題");
  const nextSkill = page.locator("[data-hy-next-skill]");
  assert.match(await nextSkill.innerText(), /今天・第 15 課・開口練習/);
  assert.doesNotMatch(await nextSkill.innerText(), /明天|補聽/);
  const materials = page.getByRole("link", { name: "課本練習與老師工作紙" });
  assert.equal(await materials.getAttribute("href"), "chapter-15-review.html");
  await page.setViewportSize({ width: 320, height: 640 });
  assert(await materials.evaluate(link => {
    const rect = link.getBoundingClientRect();
    return rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth && link.scrollWidth <= link.clientWidth + 1;
  }));
  await context.close();
}

async function checkStaleDeep(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 29, 9));
  await loadHome(page);
  await action(page, "deep").click();
  const title = await practice(page).locator("#hy-practice-title").innerText();
  await practice(page).locator('[data-hy-action="close"]').first().click();
  assert.equal(await action(page, "quick").getAttribute("data-hy-start"), "deep");
  await page.evaluate(() => {
    const cards = Object.fromEntries(window.HiyoriDeck[15].quick.map((id, index) => [id, {
      id: "completed-quick-" + index,
      result: ["correct", "read", "self"][index],
      at: Date.now(),
      due: "2026-12-30",
      level: 1
    }]));
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards }));
  });
  await page.clock.setFixedTime(new Date(2026, 11, 30, 9));
  await loadHome(page);
  const summary = await page.evaluate(() => window.HiyoriPractice.summary(15));
  assert(summary.resumableStaleUnattempted);
  assert.equal(summary.due, 3);
  assert.equal(await action(page, "quick").getAttribute("data-hy-start"), "review");
  const alternative = action(page, "deep");
  assert(await alternative.isVisible());
  assert(!await page.locator("[data-hy-resume]").isVisible());
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-stale-deep-home.png") });
  await alternative.click();
  assert.equal(await practice(page).locator("#hy-practice-title").innerText(), title);
  await context.close();
}

async function checkClearedReview(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 740 });
  const now = new Date(2026, 11, 30, 9);
  await page.clock.setFixedTime(now);
  await loadHome(page);
  const ids = await page.evaluate(() => {
    const choices = window.HiyoriDeck[15].cards.filter(card => card.kind === "choice"
      && Number.isInteger(card.answer) && !card.forms?.length && !card.legacyContext).slice(0, 3);
    const elapsed = new Date(2026, 11, 29, 9).getTime();
    const cards = Object.fromEntries(choices.map((card, index) => [card.id, {
      at: elapsed, due: index < 2 ? "2026-12-30" : "2026-12-31",
      result: "correct", level: 1, form: 0, id: "rest-review-" + index
    }]));
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards }));
    dispatchEvent(new Event("hy:progress"));
    return choices.map(card => card.id);
  });
  assert.equal(ids.length, 3);
  await action(page, "quick").click();
  const dialog = practice(page);
  for (let index = 0; index < 2; index++) {
    const reveal = dialog.locator('[data-hy-action="reveal"]');
    if (await reveal.isVisible()) await reveal.click();
    const answer = await page.evaluate(index => {
      const draft = JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).review;
      return window.HiyoriDeck[15].cards.find(card => card.id === draft.entries[index].id).answer;
    }, index);
    await dialog.locator('[data-hy-option="' + answer + '"]').click();
    const next = dialog.locator('[data-hy-action="next"]');
    if (await next.isVisible()) await next.click();
  }
  await dialog.locator(".hy-practice-recap").waitFor();
  await dialog.locator('[data-hy-action="close"]').last().click();
  const primary = action(page, "quick");
  const extra = page.locator("[data-hy-opt-single]");
  assert.equal(await primary.getAttribute("data-hy-start"), null);
  assert.equal(await page.locator("#hy-hero-heading").innerText(), "今日複習完成。");
  assert.match(await page.locator("[data-hy-plan]").innerText(), /今天已練 2 題.*差 1 題/);
  assert.match(await reviewLabel(page).textContent(), /今日已清.*12 月 31 日有 1 題/);
  assert.equal(await track(page).getAttribute("aria-valuenow"), "2");
  assert(await extra.isVisible());
  assert(await page.locator("[data-hy-alt-quick]").isVisible());
  assert(await action(page, "deep").isVisible());
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-review-complete-320.png") });
  await page.reload();
  assert(!(await dialog.isVisible()), "the single round is opt-in after reload");
  assert(await extra.isVisible());
  await extra.click();
  assert.match(await dialog.locator(".hy-practice-head").innerText(), /一題加練/);
  const added = await page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).single.entries);
  assert.equal(added.length, 1);
  assert(!ids.slice(0, 2).includes(added[0].id), "optional exercise is fresh today");
  await dialog.locator('[data-hy-action="close"]').first().click();
  assert.equal(await primary.getAttribute("data-hy-start"), "single");
  assert.match(await primary.locator("[data-hy-primary-label]").innerText(), /續練第 1 題/);
  assert(!(await extra.isVisible()));
  await context.close();
}

async function checkPinnedResume(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await loadHome(page);
  const pin = page.locator("[data-hy-pin-lesson]");
  const follow = page.locator("[data-hy-follow-class]");
  const resume = page.locator("[data-last-visit-link]");
  const pinKey = "jpy5-navigation-home-lesson-pin-v1";
  assert(!syncableKey(pinKey));
  assert(!await resume.isVisible());
  assert.match(await action(page, "quick").innerText(), /第 15 課短練/);
  await picker(page).selectOption("20");
  assert.match(await action(page, "quick").innerText(), /第 20 課短練/);
  assert.equal(await pin.innerText(), "記住第 20 課");
  assert.equal(await page.locator("[data-hy-lesson-visit]").innerText(), "只限今次");
  const vocab = page.locator('.home-module-nav [data-module="vocabulary"]');
  await vocab.click();
  await page.waitForURL("**/chapter-20-vocabulary.html");
  for (let index = 0; index < 3; index++) {
    await page.locator("#vocab-card").click();
    await page.locator("#vocab-right").click();
  }
  const fourth = page.locator("#vocab-card-number");
  const cue = await page.locator("#vocab-card-front h2").innerText();
  assert.match(await fourth.innerText(), /4 \/ 149/);
  await page.goBack();
  await resume.waitFor();
  await page.waitForFunction(() => document.querySelector("[data-hy-lesson]").value === "15");
  assert.equal(await course(page).inputValue(), "15");
  assert.match(await action(page, "quick").innerText(), /第 15 課短練/);
  assert.equal(await resume.getAttribute("href"), "chapter-20-vocabulary.html");
  assert.equal(await resume.locator("strong").innerText(), "第 20 課・生字");
  assert.equal(await resume.locator("small").innerText(), "第 4 張");
  assert.equal(await page.locator("[data-home-resume]:visible").count(), 1);
  for (const [width, height] of [[390, 844], [1366,768]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = await resume.boundingBox();
    assert(box.y >= 0 && box.y + box.height <= height, "last activity stays in the first viewport");
    const module = await vocab.boundingBox();
    assert(module.y < height, "existing module shortcuts still start in the first viewport");
    if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-vocab-continue-" + width + ".png") });
  }
  await setAppearance(page, "dark");
  await checkHeroControlContrast(page, picker(page));
  await checkHeroControlContrast(page, action(page, "quick"));
  await checkHeroControlContrast(page, resume);
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-vocab-continue-dark-focus.png") });
  await resume.hover();
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-vocab-continue-dark-hover.png") });
  await resume.click();
  await page.waitForURL("**/chapter-20-vocabulary.html");
  assert.match(await fourth.innerText(), /4 \/ 149/);
  assert.equal(await page.locator("#vocab-card-front h2").innerText(), cue);
  await loadHome(page);
  await setAppearance(page, "dark");
  await picker(page).selectOption("20");
  await checkHeroControlContrast(page, pin);
  await pin.click();
  assert(!await page.locator("[data-hy-lesson-visit]").isVisible());
  assert.equal(await page.evaluate(key => localStorage.getItem(key), pinKey), "20");
  await page.reload();
  await page.waitForFunction(() => document.querySelector("[data-hy-lesson]").value === "20");
  assert.equal(await course(page).inputValue(), "20");
  assert.equal(await resume.getAttribute("href"), "chapter-20-vocabulary.html");
  await follow.click();
  assert.equal(await picker(page).inputValue(), "15");
  assert.equal(await course(page).inputValue(), "15");
  assert.equal(await page.evaluate(key => localStorage.getItem(key), pinKey), null);
  await context.close();
}

async function checkPinnedWithDue(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 30, 14));
  await loadHome(page);
  await page.evaluate(() => {
    const cards = Object.fromEntries(window.HiyoriDeck[15].quick.map(id => [id, {
      at: Date.now() - 86400000, result: "correct", level: 1, due: "2026-12-30",
    }]));
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards }));
    dispatchEvent(new Event("hy:progress"));
  });
  assert.equal(await action(page, "quick").getAttribute("data-hy-start"), "review");
  await picker(page).selectOption("20");
  await page.locator("[data-hy-pin-lesson]").click();
  await page.reload();
  const assertPinned = async () => {
    assert.equal(await picker(page).inputValue(), "20");
    assert.equal(await course(page).inputValue(), "20");
    assert.equal(await page.locator("[data-hy-module-quiz]").getAttribute("href"), "chapter-20-quiz.html");
    assert.equal(await page.locator("[data-selected-hub]").getAttribute("href"), "chapter-20.html");
    const destinations = await page.locator(".home-module-nav a").evaluateAll(links => links.map(link => link.getAttribute("href")));
    assert(destinations.length === 5 && destinations.every(href => href.startsWith("chapter-20-")));
    assert.equal(await action(page, "quick").getAttribute("data-hy-start"), "quick");
    assert.equal(await reviewLabel(page).innerText(), "第 15 課有 3 題到期");
  };
  await assertPinned();
  assert(!await page.getByRole("region", { name: "其他課次" }).isVisible(), "The advertised L15 review appears once");
  await action(page, "review").click();
  assert.match(await practice(page).locator(".hy-practice-head p").innerText(), /第 15 課.+到期/);
  await practice(page).locator('[data-hy-action="close"]').click();
  await assertPinned();
  const quiz = page.getByRole("link", { name: "文法測驗" });
  await quiz.click();
  await page.waitForURL("**/chapter-20-quiz.html");
  await page.goBack();
  await assertPinned();
  for (const [width, height] of [[390,844], [768,1024], [1366,768]]) {
    await page.setViewportSize({ width, height });
    await setAppearance(page, "dark");
    await page.evaluate(() => scrollTo(0, 0));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-pinned-due-" + width + "-dark.png") });
  }
  await page.locator("[data-hy-follow-class]").click();
  assert.equal(await picker(page).inputValue(), "15");
  assert.equal(await course(page).inputValue(), "15");
  assert.equal(await action(page, "quick").getAttribute("data-hy-start"), "review");
  await context.close();
}

async function checkArticleTrio(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { Math.random = () => location.search.includes("fresh=") ? .999999 : 0; });
  let source = JSON.parse(await readFile("assets/posts.json", "utf8"));
  await page.route("**/assets/posts.json", route => route.fulfill({ json: source }));
  const recommended = page.locator("[data-posts=latest]");
  const anchors = recommended.locator(".post-card a");
  const slugs = () => anchors.evaluateAll(links => links.map(link => link.getAttribute("href").slice(8, -5)));
  const ready = () => recommended.locator("xpath=self::*[@data-posts-ready]").waitFor();
  await loadHome(page);
  await ready();
  assert.equal(await page.locator(".hy-hero-kicker-heading").innerText(), "今日練習");
  assert.match(await page.locator(".hy-material-label").innerText(), /查閱教材.*同步換課/s);
  assert.equal(await picker(page).getAttribute("aria-describedby"), await course(page).getAttribute("aria-describedby"));
  await picker(page).selectOption("20");
  assert.equal(await course(page).inputValue(), "20");
  await course(page).selectOption("15");
  assert.equal(await picker(page).inputValue(), "15");
  await checkGeometry(page, 390, 844);
  const original = await slugs();
  assert.equal(new Set(original).size, 3);
  await page.evaluate(() => history.replaceState({ ...history.state, sentinel: "keep" }, ""));
  for (let trip = 0; trip < 3; trip++) {
    await anchors.first().click();
    await page.waitForURL("**/article-" + original[0] + ".html");
    await page.goBack();
    await ready();
    assert.deepEqual(await slugs(), original, "return preserves the three cards and exact order");
  }
  await page.reload();
  await ready();
  assert.deepEqual(await slugs(), original);
  const swap = page.getByRole("button", { name: "換一批" });
  await swap.press("Enter");
  const refreshed = await slugs();
  assert.equal(new Set(refreshed).size, 3);
  assert(!refreshed.some(slug => original.includes(slug)));
  assert.equal(await page.evaluate(() => history.state.sentinel), "keep");
  assert(await swap.evaluate(button => document.activeElement === button));
  assert.match(await page.locator("[data-posts-swap-status]").textContent(), /已換一批/);
  if (screenshots) await recommended.locator("..", { has: swap }).screenshot({ path: join(screenshots, engine + "-article-trio.png") });
  await page.reload();
  await ready();
  assert.deepEqual(await slugs(), refreshed);
  const updatedTitle = "更新後的精選文章標題";
  source = source.filter(post => post.slug !== refreshed[1]).map(post => post.slug === refreshed[0] ? { ...post, title: updatedTitle } : post);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await recommended.getByRole("heading", { name: updatedTitle }).waitFor();
  const amended = await slugs();
  assert.equal(amended.length, 3);
  assert.deepEqual(amended.slice(0, 2), [refreshed[0], refreshed[2]]);
  assert(!amended.includes(refreshed[1]));
  await loadHome(page, "?fresh=1");
  await ready();
  assert.notDeepEqual(await slugs(), amended, "a fresh history entry samples independently");
  await page.goBack();
  await ready();
  assert.deepEqual(await slugs(), amended);
  await context.close();
}

async function checkQuizVisit(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const visit = page.locator("[data-last-visit-link]");
  const quiz = base + "chapter-15-quiz.html";
  const answerWrong = async () => {
    const index = await page.evaluate(() => {
      const run = JPY5.read("quiz.activeRun", null);
      const canonical = JPY5_DATA.questions.find(question => question.id === run.questionIds[run.index]);
      const context = window.JPY5QuizContext?.present(canonical, run.contextVersion) ?? canonical;
      const shown = window.JPY5QuizAssessment?.present(run, context) ?? context;
      return (shown.answer + 1) % shown.options.length;
    });
    await page.locator(`#quiz-options [data-answer="${index}"]`).click();
    await page.locator("#next-question").click();
  };

  await page.goto(quiz);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("jpy5-navigation-last-visit-v1"))?.module === "quiz");
  await loadHome(page);
  await visit.waitFor();
  assert.equal(await visit.getAttribute("href"), "chapter-15-quiz.html");
  assert.match(await visit.innerText(), /^開啟/);
  await visit.click();
  await page.locator('[data-pattern-only="dakejanaku"]').click();
  await page.locator("#start-quiz").click();
  await answerWrong();
  const draft = await page.evaluate(() => JPY5.read("quiz.activeRun", null));
  assert.equal(draft.index, 1);

  await loadHome(page);
  await visit.waitFor();
  assert.equal(await visit.getAttribute("href"), "chapter-15-quiz.html?resume=1");
  assert.match(await visit.innerText(), /返回[\s\S]*已答 1／3 題/);
  await visit.click();
  await page.locator("#quiz-runner").waitFor();
  assert.equal(page.url(), quiz);
  assert.match(await page.locator("#quiz-progress-text").innerText(), /^2 \/ 3/);
  assert.equal(await page.evaluate(() => JPY5.read("quiz.activeRun", null).id), draft.id);
  await answerWrong();
  await answerWrong();
  await page.locator("#quiz-result").waitFor();
  assert.equal(await page.locator("#result-score").innerText(), "0 / 3");

  await loadHome(page);
  await visit.waitFor();
  assert.equal(await visit.getAttribute("href"), "chapter-15-history.html");
  assert.match(await visit.innerText(), /^查看紀錄[\s\S]*答對 0／3 題/);
  assert.doesNotMatch(await visit.innerText(), /繼續/);
  await page.setViewportSize({ width: 320, height: 640 });
  await setAppearance(page, "dark");
  assert(await action(page, "quick").evaluate(node => {
    const cta = node.getBoundingClientRect();
    const copy = node.querySelector(".hy-quick-copy").getBoundingClientRect();
    const arrow = node.querySelector("svg").getBoundingClientRect();
    return cta.height >= 44 && arrow.left >= copy.right - 1 && Math.abs((arrow.top + arrow.bottom - cta.top - cta.bottom) / 2) < 2;
  }), "review CTA arrow remains centered beside its copy at 320px");
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-zero-quiz-visit.png") });
  await visit.click();
  await page.waitForURL("**/chapter-15-history.html");
  await context.close();
}

async function checkFocusedTrioReload(browser) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await loadHome(page);
  const list = page.locator("[data-posts=latest]");
  await page.locator("[data-posts-ready]").waitFor();
  const hrefs = () => list.locator("a").evaluateAll(links => links.map(link => link.getAttribute("href")));
  const original = await hrefs();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/assets/posts.json", async route => { await gate; await route.continue(); });
  await page.reload({ waitUntil: "domcontentloaded" });
  const originalLink = await list.locator("a").first().elementHandle();
  await originalLink.focus();
  const response = page.waitForResponse(result => result.url().endsWith("/posts.json"));
  release();
  await (await response).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator("[data-posts-ready]").count(), 0);
  assert(await originalLink.evaluate(link => document.activeElement === link && link.isConnected));
  assert.deepEqual(await hrefs(), original);
  await list.locator("a").nth(1).focus();
  assert.equal(await page.locator("[data-posts-ready]").count(), 0);
  await page.locator(".brand").focus();
  await page.locator("[data-posts-ready]").waitFor();
  assert.deepEqual(await hrefs(), original);
  await context.close();
}

async function checkListeningRecoveryCredit(browser, engine) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14));
  await loadHome(page);
  const evidence = page.locator("[data-hy-listening-recovery]");
  assert(!await evidence.isVisible());
  const update = result => page.evaluate(result => {
    const id = window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7").id;
    const record = { at: Date.now(), result, due: "2026-12-30", recovered: true, level: 1 };
    localStorage.setItem("jpy5.chapter15.hiyori.v1", JSON.stringify({ cards: { [id]: record } }));
    dispatchEvent(new Event("hy:progress"));
    return HiyoriPractice.summary(15).listeningRecovery;
  }, result);
  assert.equal(await update("read"), null);
  assert(!await evidence.isVisible());
  const actual = await update("correct");
  assert.equal(actual.id, "dialogue-7");
  assert.equal(actual.nextDate, "2026-12-30");
  assert.match(await evidence.innerText(), /聽辨進步[\s\S]*第 15 課・[\s\S]*上次聽錯，今天已答對，明天再確認。/);
  assert.doesNotMatch(await evidence.innerText(), /甘えて|掌握/);
  assert(!await page.locator("[data-hy-memory]").isVisible(), "Listening recovery does not count as successful delayed recall");
  await checkGeometry(page, 390, 844);
  await setAppearance(page, "dark");
  if (screenshots) await page.screenshot({ path: join(screenshots, engine + "-listening-recovered-dark.png") });
  await page.clock.setFixedTime(new Date(2026, 11, 30, 9));
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  assert(!await evidence.isVisible());
  await context.close();
}

async function checkHeroControlContrast(page, control) {
  const paint = () => control.evaluate(element => {
    const style = getComputedStyle(element);
    const heroBackground = getComputedStyle(element.closest(".hy-hero")).backgroundColor;
    const contentBackground = getComputedStyle(element.closest(".hy-hero-content")).backgroundColor;
    const rgba = color => (color.match(/[\d.]+/g) ?? []).map(Number);
    const blend = (top, bottom) => {
      const alpha = top[3] ?? 1;
      return bottom.slice(0, 3).map((value, i) => top[i] * alpha + value * (1 - alpha));
    };
    const luminance = color => rgba(color).slice(0, 3).reduce((sum, value, i) => {
      const channel = value / 255;
      const linear = channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      return sum + linear * [.2126, .7152, .0722][i];
    }, 0);
    const ratio = (foreground, background) => {
      const a = luminance(foreground), b = luminance(background);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    };
    const surface = blend(rgba(contentBackground), rgba(heroBackground));
    const background = "rgb(" + blend(rgba(style.backgroundColor), surface).join(",") + ")";
    const labels = [element, ...element.querySelectorAll("strong, small, span:not([aria-hidden])")]
      .filter(node => node.getClientRects().length);
    return {
      background,
      textContrast: Math.min(...labels.map(label => ratio(getComputedStyle(label).color, background))),
      focus: element === document.activeElement && element.matches(":focus-visible"),
      outlineContrast: ratio(style.outlineColor, "rgb(" + surface.join(",") + ")"),
      outlineWidth: parseFloat(style.outlineWidth),
    };
  });
  await page.mouse.move(0, 0);
  const normal = await paint();
  assert(normal.textContrast >= 4.5, "hero text is legible in dark theme");
  await control.hover();
  const hovered = await paint();
  assert(hovered.textContrast >= 4.5, "hover retains readable hero text");
  assert.notEqual(hovered.background, normal.background, "the control signals hover with a visible fill change");
  await page.mouse.move(0, 0);
  assert(await control.evaluate(element => element.tabIndex >= 0));
  await control.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  // WebKit can skip links in its default Tab order. Retain keyboard modality when
  // focusing a skipped link so the browser still exercises :focus-visible.
  if (!(await control.evaluate(element => document.activeElement === element))) await control.focus();
  const focused = await paint();
  assert(focused.focus && focused.outlineWidth >= 2 && focused.outlineContrast >= 3, "keyboard outline contrasts with the hero surface");
}

async function checkMidnight(browser) {
  const context = await contextFor(browser);
  const page = await context.newPage();
  await page.clock.install({time: new Date(2026, 11, 29, 23, 59, 41)});
  await page.addInitScript(() => {
    localStorage.setItem('jpy5.chapter15.hiyori.v1', JSON.stringify({
      cards: {situation:{id:'test', result:'correct', level:1, at:Date.now(), due:'2026-12-30'}}
    }));
  });
  await loadHome(page);
  const count = page.locator('[data-hy-completed]');
  assert.equal(await count.textContent(), '1');
  assert.equal(await reviewLabel(page).textContent(), '12 月 30 日有 1 題');
  await action(page, 'quick').click();
  const questionState = () => practice(page).evaluate(dialog => ({
    title: dialog.querySelector("#hy-practice-title").textContent,
    content: dialog.querySelector("[data-hy-content]").innerText,
    options: Array.from(dialog.querySelectorAll("[data-hy-option]"), option => ({
      label: option.textContent, pressed: option.getAttribute("aria-pressed"), disabled: option.disabled,
    })),
  }));
  const openQuestion = await questionState();
  await page.clock.fastForward(21_000);
  assert.equal(await count.textContent(), '0');
  assert.match(await reviewLabel(page).textContent(), /1 題待複習/);
  assert.deepEqual(await questionState(), openQuestion);
  await practice(page).locator('[data-hy-action="close"]').first().click();
  await page.clock.setFixedTime(new Date(2026, 11, 31, 9));
  await page.evaluate(() => {
    localStorage.setItem('jpy5.chapter15.hiyori.v1', JSON.stringify({
      cards: {situation:{id:'after-sleep',result:'correct',level:2,at:Date.now(),due:'2027-01-03'}}
    }));
    dispatchEvent(new Event('focus'));
  });
  assert.equal(await count.textContent(), '1');
  assert.equal(await practice(page).getAttribute('open'), null);
  await context.close();
}

try {
  await checkFaviconLinks();
  for (const [name, type] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await type.launch();
    try {
      if (process.env.JPY5_HIYORI_REV026_ONLY) {
        await checkOrderedWork(browser, name);
        console.log("PASS " + name + " retry then makeup, optional deep mode, distinct today/tomorrow after goal, and readable worksheet shortcut at 320px.");
        continue;
      }
      if (process.env.JPY5_HIYORI_REV025_ONLY) {
        await checkCrossLessonWork(browser, name);
        await checkVoluntaryReview(browser, name);
        await checkGoalState(browser, name);
        console.log("PASS " + name + " compact mobile details, real next skill, wrong-word/context review, current lesson extensions and cross-lesson priority.");
        continue;
      }
      if (process.env.JPY5_HIYORI_REV024_ONLY) {
        await checkFocusedTrioReload(browser);
        await checkQuizVisit(browser, name);
        await checkGoalState(browser, name);
        console.log("PASS " + name + " same-record focus deferral, honest quiz continuation and completed 0/3 history link, typed listening plans and forecast.");
        continue;
      }
      if (process.env.JPY5_HIYORI_TRIO_ONLY) {
        await checkArticleTrio(browser, name);
        await checkQuizVisit(browser, name);
        await checkPinnedWithDue(browser, name);
        console.log("PASS " + name + " same-entry trio across three article return trips, reload and BFCache; disjoint recast, live reconciliation, linked labels and pinned due routes.");
        continue;
      }
      if (process.env.JPY5_HIYORI_QUEUE_ONLY) {
        await checkMakeup(browser, name);
        await checkStaleDeep(browser, name);
        await checkPinnedWithDue(browser, name);
        console.log("PASS " + name + " today makeup outranks untouched deep, tomorrow due and one action per purpose, pin remains independent.");
        continue;
      }
      if (process.env.JPY5_HIYORI_DUE_RECOVERY_ONLY) {
        await checkPinnedWithDue(browser, name);
        await checkListeningRecoveryCredit(browser, name);
        console.log("PASS " + name + " pinned L20 routes with independent due L15, realistic listening recovery credit and midnight expiry.");
        continue;
      }
      if (process.env.JPY5_HIYORI_PRIORITY_ONLY) {
        await checkSlowStart(browser);
        await checkRatedCards(browser, name);
        await checkLandscapeStart(browser, name);
        console.log("PASS " + name + " slow startup and fallback, rated card priority across days, direct fault-card practice and landscape actions.");
        continue;
      }
      await checkThemeArtwork(browser, name);
      console.log("PASS " + name + " theme-selective artwork, contrast, responsive composition and on-demand switching.");
      if (process.env.JPY5_HIYORI_ART_ONLY) continue;
      if (process.env.JPY5_HIYORI_CONTINUITY_ONLY) {
        await checkSharedTheme(browser, name);
        await checkCrossLessonWork(browser, name);
        await checkPinnedResume(browser, name);
        console.log("PASS " + name + " shared early theme, recent activity, local pin and cross-lesson make-up.");
        continue;
      }
      if (process.env.JPY5_HIYORI_PIN_ONLY) {
        await checkPinnedResume(browser, name);
        console.log("PASS " + name + " recent activity, local pin and dark hero contrast, focus and hover.");
        continue;
      }
      await checkFaviconAppearance(browser, name);
      await checkSharedTheme(browser, name);
      if (!process.env.JPY5_HIYORI_INTERACTION_ONLY) {
        await checkLayout(browser, name);
        console.log("PASS " + name + " layout: eight lesson goals, five shortcuts above the fold at 390px, matching site headers and reduced motion.");
      }
      if (!process.env.JPY5_HIYORI_LAYOUT_ONLY) {
        await checkPractice(browser);
        await checkGoalState(browser, name);
        await checkMemoryState(browser, name);
        await checkRecapTicket(browser, name);
        await checkLessonContinuity(browser, name);
        await checkMakeup(browser, name);
        await checkCrossLessonWork(browser, name);
        await checkStaleDeep(browser, name);
        await checkClearedReview(browser, name);
        await checkPinnedResume(browser, name);
        await checkPinnedWithDue(browser, name);
        await checkListeningRecoveryCredit(browser, name);
        await checkMidnight(browser);
        await checkVoluntaryReview(browser, name);
        await checkArticleTrio(browser, name);
        console.log("PASS " + name + " interactive: vocabulary, forecast, keyboard focus, review/resume, one-use links, lesson continuity and midnight refresh.");
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
