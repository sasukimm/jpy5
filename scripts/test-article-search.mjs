import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium, webkit } from "playwright";

const root = new URL("../", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp" };
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, "http://127.0.0.1").pathname.slice(1) || "index.html";
    if (!/^[a-z0-9./_-]+$/i.test(path) || path.split("/").includes("..")) return response.writeHead(404).end();
    const body = await readFile(new URL(path, root));
    response.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream" }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = "http://127.0.0.1:" + server.address().port + "/";
const ant = "article-lesson-15-ant-reading.html";
const indexPath = "assets/article-search.json";
const index = JSON.parse(await readFile(new URL(indexPath, root), "utf8"));
const extensions = [
  [16, "lesson-16-ferry-ticket", "キップ"],
  [17, "lesson-17-visiting-a-teacher", "ごぶさた"],
  [18, "lesson-18-making-up-backstage", "箱のこと"],
  [19, "lesson-19-school-radio", "こうないほうそう"],
  [20, "lesson-20-repair-cafe-interview", "しゅうりきょうしつ"],
];
assert.equal(Object.keys(index).length, 42);
assert(!JSON.stringify(index).includes("次（つぎ）は、予約していない人の待"));
assert(!JSON.stringify(index).includes("分流得唔得"), "Collapsed explanations are absent from the index");
assert(!JSON.stringify(index).includes("写真に短（みじか）い説明"), "New suggested answers stay out of search");
for (const [, slug] of extensions) assert.equal(index[slug].filter(([, , , question]) => question).length, 3);
assert(index["lesson-15-ant-reading"].some(([text, , , question]) => question && text.includes("係の人")));

async function runSearch(page) {
  const search = page.getByRole("searchbox");
  const antCard = page.locator('li.post-card:has(a[href="' + ant + '"])');
  assert.equal(await page.locator(".post-card:visible").count(), 42);
  for (const term of ["そこで", "のではないか", "係の人", "かかり", "カカリ"]) {
    await search.fill(term);
    await page.locator("[data-archive-body-ready]").waitFor();
    assert(await antCard.isVisible(), "The ant article matches " + term);
    assert(await antCard.locator(".archive-excerpt").isVisible());
    assert.match(await antCard.locator(".archive-excerpt").textContent(), /內文|練習題/u);
    if (term === "のではないか") {
      assert.equal(await antCard.locator("mark").textContent(), term);
      if (process.argv.includes("--screenshots")) {
        await page.screenshot({path:"test-results/rc17-search-" + page.context().browser().browserType().name() + ".png"});
      }
    }
  }
  await search.fill("假設你係當日嘅職員");
  assert.match(await antCard.locator(".archive-excerpt").textContent(), /練習題/u);
  for (const [lesson, slug, term] of extensions) {
    await search.fill(term);
    const card = page.locator(`.post-card[data-lesson="${lesson}"]:has(a[href="article-${slug}.html"])`);
    assert(await card.isVisible(), `L${lesson} matches its authored stage for ${term}`);
    assert.match(await card.locator(".archive-excerpt").textContent(), /內文|練習題/u);
  }
  await search.fill("第 １４ 課");
  assert.deepEqual(await page.locator(".post-card:visible a").evaluateAll(links => links.map(link => link.getAttribute("href"))), [
    "article-foundation-06-time-and-deadlines.html", "article-lesson-14-dictogloss-reconstruction.html"
  ]);
  await search.dispatchEvent("compositionstart");
  await search.fill("找不到的未完成組字");
  assert.equal(await page.locator(".post-card:visible").count(), 2);
  await search.dispatchEvent("compositionend");
  assert.equal(await page.locator(".post-card:visible").count(), 0);
  assert.equal(await page.evaluate(() => location.search), "");
  assert(await page.getByText("找不到符合條件的文章。試試其他關鍵字，或清除篩選再揀。").isVisible());
}

async function checkFilteredReturn(context, engine, { query = "うかがいたい", post = "article-lesson-20-repair-cafe-interview.html", readerScript = true } = {}) {
  const page = await context.newPage();
  const card = page.locator(`.post-card:has(a[href="${post}"])`);
  const returnLink = page.locator('.reader-returns a[href="articles.html"]');
  await page.goto(base + "articles.html");
  await page.getByRole("searchbox").fill(query);
  await page.locator("[data-archive-body-ready]").waitFor();
  assert.equal(await page.locator(".post-card:visible").count(), 1);
  await card.scrollIntoViewIfNeeded();
  const top = (await card.boundingBox()).y;
  const assertResults = async () => {
    await page.waitForURL("**/articles.html");
    await page.locator("[data-archive-body-ready]").waitFor();
    assert.equal(await page.getByRole("searchbox").inputValue(), query);
    assert.equal(await page.locator(".post-card:visible").count(), 1);
    await page.waitForFunction(el => document.activeElement === el, await card.locator("a").elementHandle());
    assert(Math.abs((await card.boundingBox()).y - top) < 32, engine + " restores the result's viewport position");
    assert(!new URL(page.url()).searchParams.has("q"));
  };
  await card.locator("a").click();
  await page.waitForURL("**/" + post);
  assert.equal(await page.locator('script[src*="article-answers.js"]').count(), Number(readerScript));
  assert.match(await returnLink.innerText(), /返回搜尋結果/);
  assert(!page.url().includes("?"));
  assert(!JSON.stringify(await page.evaluate(() => ({referrer:document.referrer,state:history.state,transfer:sessionStorage.getItem("jpy5-article-return-v1")}))).includes(query));
  await page.reload();
  assert.match(await returnLink.innerText(), /返回搜尋結果/);
  await returnLink.click();
  await assertResults();
  await card.locator("a").click();
  await page.goBack();
  await assertResults();

  const independent = await context.newPage();
  await independent.goto(base + post);
  assert.match(await independent.locator('.reader-returns a[href="articles.html"]').innerText(), /所有文章/);
  await independent.close();
  await page.close();
}

async function checkRuby(context, engine) {
  const page = await context.newPage();
  await page.setViewportSize({width:320,height:640});
  const file = "article-lesson-17-visiting-a-teacher.html";
  const source = await readFile(new URL(file, root), "utf8");
  await page.goto(base + file + "#practice-heading");
  const exact = await page.evaluate(source => {
    const jp = root => [...root.querySelectorAll('.reader-article [lang="ja"]')].map(node => node.textContent);
    return [jp(document), jp(new DOMParser().parseFromString(source, "text/html"))];
  }, source);
  assert.deepEqual(...exact, "Runtime ruby preserves every Japanese text node's canonical text including parentheses");
  await page.evaluate(() => JPY5Theme.set("dark"));
  await page.evaluate(() => { document.documentElement.style.fontSize = "115%"; scrollTo(0,0); });
  const menu = page.locator(".article-ruby-menu");
  const ruby = page.locator(".reader-article ruby[data-article-ruby]").first();
  assert(await ruby.locator("rt").isVisible());
  assert(!await ruby.locator("rp").first().isVisible());
  const mode = async label => {
    await menu.locator("summary").click();
    const option = menu.getByRole("button", { name: label, exact: true });
    const box = await option.boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 320);
    await option.click();
  };
  await mode("隱藏");
  assert(!await ruby.locator("rt").isVisible());
  await mode("原文");
  assert(await ruby.locator("rp").first().isVisible());
  const opener = page.locator('[data-article-question="3"] button').first();
  await opener.click();
  assert(await page.locator(".article-answer-dialog ruby rp").first().isVisible());
  await page.keyboard.press("Escape");
  await page.reload();
  assert.equal(await page.locator(".reader-article").getAttribute("data-article-ruby-mode"), "original");
  await mode("顯示");
  assert(await ruby.locator("rt").isVisible());
  assert(!await ruby.locator("rp").first().isVisible());
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.argv.includes("--screenshots")) {
    await page.evaluate(() => scrollTo(0,0));
    await page.screenshot({path:`test-results/home22-ruby-${engine}-320-dark.png`});
  }
  await page.close();
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ viewport: {width:390,height:844}, serviceWorkers:"block" });
      await context.route("https://**/*", route => route.abort());
      const page = await context.newPage();
      const errors = [];
      const requests = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("request", request => requests.push(request.url()));
      await page.goto(base);
      await page.locator("[data-posts-ready]").waitFor();
      assert(!requests.includes(base + indexPath), "Home never fetches archive prose");
      await page.goto(base + "articles.html");
      await page.locator("[data-posts-ready]").waitFor();
      assert(!requests.includes(base + indexPath), "Archive can browse metadata without the index");
      await runSearch(page);
      assert.equal(requests.filter(url => url === base + indexPath).length, 1);
      await checkFilteredReturn(context, engine.name());
      await checkFilteredReturn(context, engine.name(), { query: "把一課拆成三次練習", post: "article-study-routine.html", readerScript: false });
      await checkRuby(context, engine.name());
      const blocked = await browser.newContext({ serviceWorkers: "block" });
      await blocked.route("https://**/*", route => route.abort());
      await blocked.addInitScript(() => Object.defineProperty(window, "sessionStorage", { get() { throw new Error("storage unavailable"); } }));
      const restricted = await blocked.newPage();
      await restricted.goto(base + "articles.html");
      await restricted.getByRole("searchbox").fill("うかがいたい");
      await restricted.locator("[data-archive-body-ready]").waitFor();
      await restricted.locator(".post-card:visible a").click();
      assert.match(await restricted.locator('.reader-returns a[href="articles.html"]').innerText(), /所有文章/);
      await restricted.goBack();
      assert.equal(await restricted.getByRole("searchbox").inputValue(), "うかがいたい");
      await blocked.close();
      await page.evaluate(() => JPY5Theme.set("dark"));
      for (const [lesson, slug] of extensions) {
        await page.goto(base + `article-${slug}.html`);
        assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
        assert.match(await page.locator(".reader-heading .post-meta").innerText(), /延伸練習/);
        assert.equal(await page.locator("[data-article-question]").count(), 3);
        assert.equal(await page.locator("[data-article-answer]:visible").count(), 0);
        assert.equal(await page.locator(`.reader-practice a[href^="chapter-${lesson}-"]`).count(), 2);
        const control = page.locator('[data-article-question="1"] button').first();
        await control.press("Enter");
        assert(await page.locator(".article-answer-dialog").isVisible());
        await page.keyboard.press("Escape");
        assert(!await page.locator(".article-answer-dialog").isVisible());
        assert(await control.evaluate(node => node === document.activeElement));
        if (process.argv.includes("--screenshots")) {
          await page.evaluate(() => scrollTo(0,0));
          await page.screenshot({path: `test-results/stories21-${engine.name()}-${lesson}-dark.png`});
        }
      }
      await page.route("**/article-search.json", route => route.abort());
      await page.goto(base + "articles.html?q=そこで");
      assert(await page.locator('li:has(a[href="' + ant + '"])').isVisible());
      await page.getByText(/目前搜尋標題及摘要/u).waitFor();
      assert.deepEqual(errors, []);
      await context.close();

      const noScript = await browser.newContext({ javaScriptEnabled: false, viewport: {width:320,height:620} });
      await noScript.route("https://**/*", route => route.abort());
      const reader = await noScript.newPage();
      await reader.goto(base + ant + "#festival-reading");
      const prediction = reader.locator(".article-prediction");
      const [ending, translation, reasoning] = await prediction.locator("details").all();
      for (const reveal of [ending, translation, reasoning]) assert.equal(await reveal.getAttribute("open"), null);
      assert.match(await prediction.locator(":scope > p").nth(1).textContent(), /做法.*結果.*邊批人/u);
      if (process.argv.includes("--screenshots")) {
        await prediction.screenshot({path:"test-results/rc17-ant-" + engine.name() + ".png"});
      }
      await ending.locator("summary").press("Enter");
      assert(await ending.locator("p").isVisible());
      assert(await translation.locator("p").isHidden());
      assert(await reasoning.locator("p").isHidden());
      await translation.locator("summary").click();
      assert(await translation.locator("p").isVisible());
      assert(await reasoning.locator("p").isHidden());
      await reasoning.locator("summary").click();
      assert(await reasoning.locator("p").isVisible());
      assert.equal(new URL(reader.url()).hash, "#festival-reading");
      await noScript.close();

      if (engine === chromium && process.argv.includes("--offline")) {
        const offline = await browser.newContext();
        await offline.route("https://**/*", route => route.abort());
        const page = await offline.newPage();
        await page.goto(base + "articles.html");
        await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector(".pwa-status")?.dataset.state === "online");
        await page.locator(".site-utilities > summary").click();
        await page.locator(".pwa-status").click();
        await page.locator("[data-offline-download]").click();
        await page.waitForFunction(() => document.querySelector(".pwa-status")?.dataset.state === "ready", null, {timeout:90000});
        assert(await page.evaluate(path => caches.match(new URL(path, location.href)).then(Boolean), indexPath));
        await offline.setOffline(true);
        await page.reload();
        await runSearch(page);
        await offline.close();
        console.log("Chromium: search reads the precached article index without a network.");
      }
      console.log(engine.name() + ": 42 articles, new chapter extensions in dark mode, public prose and practice matches, kana, IME, fallback and no-script prediction.");
    } finally { await browser.close(); }
  }
} finally { await new Promise(done => server.close(done)); }
