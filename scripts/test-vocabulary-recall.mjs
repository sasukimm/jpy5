import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { chromium, webkit, devices } from "playwright";

const lessons = Array.from({length:8}, (_,index) => 13 + index);
const readAsset = name => readFileSync(new URL(`../assets/${name}`, import.meta.url), "utf8");
const fixtures = {};
let cueCount = 0;
let vocabularyCount = 0;
for (const lesson of lessons) {
  const window = {};
  const prefix = lesson === 13 ? "" : `ch${lesson}-`;
  for (const name of [
    `${prefix}vocabulary-data.js`, ...(lesson === 17 ? ["ch17-vocabulary-audit.js"] : []),
    "vocabulary-cues.js", "vocabulary-recall.js",
  ]) runInNewContext(readAsset(name), {window});
  const { JPY5_VOCABULARY:{items}, JPY5VocabularyCues, JPY5VocabularyRecall:recall } = window;
  const entries = Object.entries(JPY5VocabularyCues[lesson]);
  assert.ok(recall.cueFor(lesson, items[0]));
  for (const [id,[kana, cue, comparison]] of entries) {
    const item = items.find(word => String(word.id) === id);
    assert.ok(item?.kana.includes(kana), `L${lesson} id ${id} points at the wrong sense`);
    const marked = [...cue.matchAll(/\{([^{}]+)\}/gu)];
    assert.equal(marked.length, 1, cue);
    assert.match(marked[0][1], /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u, cue);
    assert.match(cue, /。$/u, cue);
    assert.ok(comparison.length);
    cueCount++;
  }
  for (const item of items) assert.ok(recall.hintFor(item), `No optional hint for L${lesson} id ${item.id}`);
  fixtures[lesson] = {
    total: items.length, first:items[0],
    fallback: items.findIndex(item => !recall.cueFor(lesson, item)) + 1,
  };
  vocabularyCount += items.length;
}
assert.equal(vocabularyCount, 1334);
console.log(`Verified ${cueCount} marked sentence cues and a safe optional hint for each of ${vocabularyCount} words.`);

const types = {".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css", ".json":"application/json"};
const root = process.cwd();
const server = createServer(async (request,response) => {
  const path = resolve(root, "." + new URL(request.url, "http://localhost").pathname);
  if (!path.startsWith(root + sep)) return response.writeHead(403).end();
  try {
    const bytes = await readFile(path);
    response.writeHead(200, {"Content-Type": types[extname(path)] || "application/octet-stream"});
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const screenshots = process.argv.includes("--screenshots");
const evidence = "test-results/rc1/language";
if (screenshots) await mkdir(evidence, { recursive: true });

async function exercise(engine, width, height=780) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ serviceWorkers:"block", viewport:{width,height} });
    await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    for (const lesson of lessons) {
      const { first, total, fallback } = fixtures[lesson];
      const key = `jpy5.chapter${lesson}.vocabulary.cards.v2`;
      const url = `${base}/chapter-${lesson}-vocabulary.html`;
      await page.goto(url);
      const card = page.locator("#vocab-card");
      const front = page.locator("#vocab-card-front");
      const back = page.locator("#vocab-card-back");
      const topProgress = page.locator("[data-vocab-recall-progress]");
      const rating = page.locator("[data-vocab-rating-message]");
      const undo = page.locator("[data-vocab-rating-undo]");
      const hint = page.locator("[data-vocab-recall-hint]");
      const firstPrompt = await front.locator("h2").textContent();
      assert.equal(firstPrompt, first.kana);
      assert.equal(await front.locator(".hy-vocab-cue mark").count(), 1);
      assert.equal(await back.textContent(), "");
      assert.equal(await topProgress.textContent(), `本課已練 0 / ${total}`);
      const initial = await topProgress.boundingBox();
      assert(initial && initial.y >= 0 && initial.y + initial.height <= height);
      if (lesson === 19) {
        assert.equal(await front.locator(".hy-vocab-cue").textContent(), "この遊具は、ようじ向けです。");
        assert.equal(await front.locator("mark").textContent(), "ようじ");
        if (screenshots) await page.screenshot({path:`${evidence}/vocabulary-${engine.name()}-${width}-cue.png`});
      }

      const right = page.locator("#vocab-right");
      const quick = await right.boundingBox();
      assert(quick && quick.y >= 0 && quick.y + quick.height <= height, `L${lesson}: quick rating below the viewport`);
      await right.click();
      assert.equal(await rating.textContent(), "已記為答對");
      assert.equal(await topProgress.textContent(), `本課已練 1 / ${total}`);
      assert.notEqual(await front.locator("h2").textContent(), firstPrompt);
      if (lesson === 19) {
        const lemma = front.locator(".hy-vocab-lemma");
        assert.equal(await lemma.textContent(), "りゅうこう");
        assert.equal(await lemma.evaluate(node => getComputedStyle(node).whiteSpace), "nowrap");
        assert.equal(await front.locator(".hy-vocab-suffix").textContent(), "[する]");
      }
      assert.equal(await page.evaluate(({key,id}) => JSON.parse(localStorage.getItem(key)).results[id],{key,id:first.id}),"right");
      assert(await card.evaluate(node => document.activeElement === node), "Rating returns keyboard focus to the next card");
      const nextCard = await page.locator("#vocab-card-number").innerText();
      await page.keyboard.press("Space");
      assert.equal(await card.getAttribute("aria-expanded"), "true");
      assert.equal(await topProgress.textContent(), "本課已練 1 / " + total, "Space flips the next card without rating it");
      assert.equal(await page.locator("#vocab-card-number").innerText(), nextCard);
      await page.keyboard.press("Space");
      const ratedActions = await right.boundingBox();
      assert(ratedActions && ratedActions.y + ratedActions.height <= height, `Rating actions should stay in reach after marking a short prompt (${lesson}: ${ratedActions?.y} + ${ratedActions?.height} > ${height})`);
      assert(Math.abs(ratedActions.y - quick.y) <= 1, "First rating moved the answer control at L" + lesson + " width " + width + ": " + quick.y + " → " + ratedActions.y);
      const undoBounds = await undo.boundingBox();
      assert(undoBounds && undoBounds.x >= 0 && undoBounds.x + undoBounds.width <= width, "Undo stays reachable on the small screen");
      const confirmation = await rating.boundingBox();
      assert(confirmation && confirmation.y >= 0 && confirmation.y + confirmation.height <= height, "Rating feedback outside viewport");
      if (lesson === 19 && screenshots) await page.screenshot({path:`${evidence}/vocabulary-${engine.name()}-${width}-rating.png`});
      await undo.click();
      assert.equal(await rating.textContent(), "已撤銷標記");
      assert.equal(await topProgress.textContent(), `本課已練 0 / ${total}`);
      assert.equal(await front.locator("h2").textContent(), firstPrompt);
      assert(Math.abs((await right.boundingBox()).y - quick.y) <= 1, "Undo keeps rating actions in place");
      assert.equal(await page.evaluate(({key,id}) => JSON.parse(localStorage.getItem(key)).results[id],{key,id:first.id}),null);

      if (width === 320 && lesson !== 19) continue;
      await card.focus();
      await page.keyboard.press("Space");
      assert.equal(await card.getAttribute("aria-expanded"), "true");
      const comparison = page.locator(".hy-vocab-comparison");
      assert(await comparison.isVisible());
      assert.equal(await comparison.locator("p").isVisible(), false);
      await comparison.locator("summary").click();
      assert(await comparison.locator("p").isVisible());
      if (lesson === 19) assert.match(await comparison.innerText(), /幼児.*用事.*楊枝/u);
      await card.focus();
      await page.keyboard.press("Space");
      assert.equal(await card.getAttribute("aria-expanded"), "false");
      const settings = page.locator("#book-card-settings");
      await page.locator("[data-card-settings]").click();
      const jump = settings.locator("#vocab-jump");
      await jump.fill(String(fallback));
      await jump.press("Tab");
      await settings.getByRole("button", {name:"完成"}).click();
      await hint.click();
      assert.equal(await hint.getAttribute("aria-expanded"), "true");
      assert(await front.locator("#hy-vocab-hint-text").isVisible());
      assert.equal(await back.textContent(), "");
      await hint.click();
      assert.equal(await front.locator("#hy-vocab-hint-text").isVisible(), false);
      await page.locator("[data-card-settings]").click();
      await settings.locator('[data-vocab-direction="reverse"]').click();
      await settings.getByRole("button", {name:"完成"}).click();
      assert.equal(await front.locator(".hy-vocab-cue").count(),0);
      assert.equal(await hint.isVisible(),false);
      assert.equal(await back.textContent(),"");
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      if (lesson === 19) {
        await page.evaluate(key => {
          const write = Storage.prototype.setItem;
          Storage.prototype.setItem = function (candidate,value) {
            if (candidate === key) throw new DOMException("Full storage","QuotaExceededError");
            return write.call(this,candidate,value);
          };
        },key);
        const held = await front.locator("h2").textContent();
        await right.click();
        assert.match(await rating.textContent(), /無法儲存/u);
        assert.equal(await front.locator("h2").textContent(), held);
        assert.equal(await topProgress.textContent(), `本課已練 0 / ${total}`);
      }
      await page.goto(url);
      const normal = await page.evaluate(({key,id}) => {
        const stored = JSON.parse(localStorage.getItem(key));
        stored.results[id] = "wrong";
        localStorage.setItem(key, JSON.stringify(stored));
        return stored;
      },{key,id:first.id});
      await page.goto(url + "?practice=wrong");
      const round = page.locator(".hy-vocab-review [role='status']");
      assert.equal(await round.textContent(), "本輪還有 1 / 1 個詞");
      assert.equal(await topProgress.isVisible(), false);
      await right.click();
      assert.equal(await round.textContent(), "本課的錯詞都已重練答對。");
      assert.equal(await undo.isVisible(),false);
      const rerated = await page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
      assert(rerated.ratingUpdatedAt[first.id] > (normal.ratingUpdatedAt?.[first.id] ?? 0));
      normal.results[first.id] = "right";
      normal.ratingUpdatedAt = { ...normal.ratingUpdatedAt, [first.id]: rerated.ratingUpdatedAt[first.id] };
      assert.deepEqual(rerated, normal);
    }
    assert.deepEqual(errors, []);
    console.log(`${engine.name()} ${width}px verified first-card recall and navigation, first-card hints, rating and undo, keyboard, fallback hints, reverse mode and blocked storage.`);
  } finally { await browser.close(); }
}

async function checkSearchAndCompactCard(engine) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ ...devices["iPhone 13"], serviceWorkers:"block", viewport:{width:320,height:640} });
    await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(base + "/chapter-15-vocabulary.html");
    const right = page.locator("#vocab-right");
    const card = page.locator("#vocab-card");
    const front = await right.boundingBox();
    await card.tap();
    const flipped = await right.boundingBox();
    assert(Math.abs(front.y - flipped.y) <= 1, "LED card action row moves on flipping: " + front.y + " → " + flipped.y);
    assert(flipped.y + flipped.height <= 640, "Compact card keeps rating actions in reach");
    const keptPrompt = page.locator("#vocab-card-back .card-retained-prompt");
    assert.deepEqual(await keptPrompt.locator(".hy-vocab-word-unit").allTextContents(), ["エルイーディー","でんきゅう"]);
    if (screenshots) await page.screenshot({path:"test-results/rc8-vocabulary-" + engine.name() + "-320-flipped.png"});
    await right.tap();
    await page.keyboard.press("Space");
    assert.equal(await page.locator("[data-vocab-recall-progress]").textContent(), "本課已練 1 / 146");
    assert.equal(await card.getAttribute("aria-expanded"), "true");

    await page.setViewportSize({width:390,height:844});
    for (const lesson of lessons) {
      await page.goto(base + "/chapter-" + lesson + "-vocabulary.html");
      await page.locator("[data-vocab-list-toggle]").tap();
      const input = page.locator("#vocab-search");
      assert.equal(await input.getAttribute("placeholder"), "中日文、假名、羅馬字");
      if (lesson === 15) {
        await page.setViewportSize({ width: 320, height: 640 });
        assert(await input.evaluate(field => {
          const context = document.createElement("canvas").getContext("2d");
          const placeholder = getComputedStyle(field, "::placeholder");
          const inputStyle = getComputedStyle(field);
          context.font = placeholder.fontSize + " " + placeholder.fontFamily;
          const room = field.clientWidth - parseFloat(inputStyle.paddingLeft) - parseFloat(inputStyle.paddingRight);
          return context.measureText(field.placeholder).width <= room;
        }), "Search placeholder fits at 320px");
        if (screenshots) await page.screenshot({path:"test-results/rc11-search-" + engine.name() + "-320.png"});
        await page.setViewportSize({ width: 390, height: 844 });
      }
      const boxes = page.locator("#vocab-list .vocab-row");
      const ids = () => boxes.evaluateAll(nodes => nodes.map(node => node.id));
      const reading = fixtures[lesson].first.kana;
      const katakana = reading.replace(/[ぁ-ゖ]/g, letter => String.fromCharCode(letter.charCodeAt(0) + 0x60));
      await input.fill(reading);
      const expected = await ids();
      assert(expected.includes("vocab-" + fixtures[lesson].first.id));
      await input.fill(katakana);
      assert.deepEqual(await ids(), expected, "Kana scripts match for L" + lesson);

      if (lesson !== 15) continue;
      for (const [query, headword] of [["燈膽", "電球"], ["轉工", "転職"]]) {
        await input.fill(query);
        const result = await boxes.locator("b").allTextContents();
        assert.equal(result[0]?.replace(/\s*\[する\]$/u, ""), headword);
      }
      await input.fill("電球");
      const ranked = await boxes.locator("b").allTextContents();
      assert.equal(ranked[0], "電球");
      assert(ranked.includes("寿命"));
      const teacherMatch = boxes.filter({ has: page.locator("b", { hasText: /^寿命$/ }) }).locator(".hy-vocab-note-match");
      assert(await teacherMatch.isVisible());
      assert.match(await teacherMatch.innerText(), /老師補充・電球と寿命/);
      assert.match(await teacherMatch.locator("span").innerText(), /LED 電燈泡/);
      if (screenshots) await page.screenshot({path:"test-results/rc13-note-search-" + engine.name() + ".png"});
      await input.fill("でんきゅう");
      const bulbs = await ids();
      assert.equal(bulbs.length,2);
      for (const query of ["デンキュウ","denkyuu","denkyū","ﾃﾞﾝｷｭｳ"]) {
        await input.fill(query);
        assert.deepEqual(await ids(), bulbs, "Equivalent query: " + query);
      }
      await input.fill("denkyux");
      assert.equal(await boxes.count(),0);
      await page.locator(".hy-vocab-search-empty").getByRole("button", { name: "でんきゅう", exact:true }).tap();
      assert.deepEqual(await ids(), bulbs);
      const section = page.locator("#list-section");
      await section.selectOption("speaking");
      assert.equal(await section.inputValue(), "speaking");
      await page.getByRole("button", {name:"搜尋所有分類"}).tap();
      assert.deepEqual(await ids(), bulbs);
      await section.selectOption("speaking");
      await input.fill("not-a-word");
      await page.getByRole("button", {name:"清除搜尋"}).tap();
      assert.equal(await input.inputValue(),"");
      assert.equal(await section.inputValue(),"speaking");
      assert(await boxes.count() > 0);
    }
    console.log(engine.name() + " passed stable 320×640 flip, focus cycle and eight-lesson kana/romaji search.");
  } finally { await browser.close(); }
}
try {
  if (!process.argv.includes("--search-only")) {
    const outcomes = await Promise.allSettled([exercise(chromium,360),exercise(webkit,360),exercise(webkit,320,568)]);
    for (const result of outcomes) if (result.status === "rejected") throw result.reason;
  }
  await checkSearchAndCompactCard(chromium);
  await checkSearchAndCompactCard(webkit);
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
