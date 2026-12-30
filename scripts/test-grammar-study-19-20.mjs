import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { chromium, webkit } from "playwright";

const expected = {
  19: {
    patterns: 8, examples: 36, translations: 13,
    sourceHash: "2333857fc67ae970333225a7131e4eb72d3c563e1e0e79ad43ecd56c3c9d55fe",
  },
  20: {
    patterns: 12, examples: 48, translations: 21,
    sourceHash: "d97a0b89b3404dc2b8868af101ba721b48edc5031c3b93ad72a1c3736f0932b4",
  },
};
const readAsset = name => readFileSync(new URL(`../assets/${name}`, import.meta.url), "utf8");
const study = readAsset("grammar-study-19-20.js");
const fixtures = {};
for (const lesson of [19, 20]) {
  const window = {};
  const source = readAsset(`ch${lesson}-data.js`);
  const counts = expected[lesson];
  const sourceHash = createHash("sha256").update(source.replaceAll("\r\n", "\n")).digest("hex");
  assert.equal(sourceHash, counts.sourceHash, `Lesson ${lesson} handout data differs from the reviewed baseline`);
  runInNewContext(source, { window });
  const snapshot = JSON.stringify(window.JPY5_DATA);
  runInNewContext(readAsset("grammar-ruby.js"), { window });
  runInNewContext(readAsset(`ch${lesson}-grammar-ruby.js`), { window });
  runInNewContext(study, { window });
  const { JPY5_DATA: { patterns }, JPY5GrammarStudy: layer } = window;
  assert.equal(patterns.length, counts.patterns);
  fixtures[lesson] = patterns.map(pattern => {
    const html = layer.renderComparison(pattern);
    assert.equal((html.match(/data-grammar-comparison>/gu) || []).length, 1);
    assert.match(html, new RegExp(`data-grammar-source><small>講義來源 · g_2_${lesson}\\.pdf`));
    assert.ok((html.match(/lang="ja"/gu) || []).length >= 2, `${pattern.id} needs paired Japanese examples`);
    assert.doesNotMatch(html, /<\/small><\/p>.*data-grammar-comparison/u);
    assert.doesNotMatch(layer.renderComparison(pattern, {showExamples:false}), /data-grammar-comparison-examples/u);
    if (pattern.id === "shikanakatta") assert.match(html, /data-grammar-source-note.*しかなった/u);
    if (pattern.id === "bakaridenakumo") assert.match(html, /第 15 課.*だけじゃなく/u);
    if (pattern.id === "nihokanaranai") {
      assert.match(layer.formation(pattern), /こと.*から／…ため/u);
      assert.match(layer.note(pattern), /申し上げたにほかなりません.*た形.*謙讓語.*から／ため/u);
      assert.match(html, /気持ち.*表れ/u);
    }
    if (pattern.id === "todoujini") {
      assert.match(layer.formation(pattern), /なA＋である.*事件・動作/u);
      assert.match(layer.note(pattern), /静かであると同時に.*開店と同時に/u);
    }
    return { id: pattern.id, original: pattern.examples, revised: layer.examples(pattern) };
  });
  const pairs = fixtures[lesson].flatMap(({original,revised}) => Array.from(revised, (row,index) => [original[index],row]));
  assert.equal(pairs.length, counts.examples);
  assert.equal(pairs.filter(([original,revised]) => original[1] !== revised[1]).length, counts.translations);
  assert.ok(pairs.every(([original,revised]) => original[0] === revised[0]), "Study layer changed the Japanese examples");
  assert.equal(JSON.stringify(window.JPY5_DATA), snapshot, "Study layer mutated its handout data");
}
assert.match(fixtures[19].find(card => card.id === "wotaishoni").revised[0][1], /20 至 39 歲/u);
assert.match(fixtures[19].find(card => card.id === "nihokanaranai").revised[3][1], /在那間工廠工作多年/u);
assert.doesNotMatch(fixtures[19].find(card => card.id === "nihokanaranai").revised[3][1], /積勞/u);
const deckWindow = {};
runInNewContext(readAsset("hiyori-deck.js"), {window:deckWindow});
for (const lesson of [19, 20]) {
  const translations = new Map(fixtures[lesson].flatMap(card => Array.from(card.revised)));
  const sourcedCards = deckWindow.HiyoriDeck[lesson].cards.filter(card => card.sourceExample);
  assert.ok(sourcedCards.length > 0, "Expected source examples in the Hiyori deck");
  for (const card of sourcedCards) {
    const [jp, zh] = card.sourceExample;
    assert.equal(zh, translations.get(jp), `Lesson ${lesson} Hiyori card ${card.id} differs from the reviewed translation`);
  }
}
console.log("Verified 20 comparisons, 84 preserved Japanese examples and 34 revised translations across Lessons 19–20.");

const root = process.cwd();
const mime = {
  ".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript",
  ".css":"text/css", ".json":"application/json", ".webmanifest":"application/manifest+json",
};
const server = createServer(async (request, response) => {
  const path = resolve(root, "." + new URL(request.url, "http://127.0.0.1").pathname);
  if (!path.startsWith(root + sep)) return response.writeHead(403).end();
  try {
    const bytes = await readFile(path);
    response.writeHead(200, {"Content-Type":mime[extname(path)] || "application/octet-stream", "Cache-Control":"no-store"});
    response.end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;

async function verifyBrowser(engine, width) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({serviceWorkers:"block", viewport:{width,height:900}});
    await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    for (const lesson of [19, 20]) {
      const cards = fixtures[lesson];
      await page.goto(`${base}/chapter-${lesson}-notes.html#ch${lesson}-grammar-${cards[0].id}`);
      const visibleCards = page.locator(".grammar-grid > .note-card");
      assert.equal(await visibleCards.count(), expected[lesson].patterns);
      for (const {id,revised} of cards) {
        const card = page.locator(`.note-card[data-grammar-id="${id}"]`);
        assert.equal(await card.locator("[data-grammar-comparison]").count(), 1, id);
        assert.equal(await card.locator("[data-grammar-comparison] [data-grammar-source]").count(), 0, id);
        assert.match(await card.locator("[data-grammar-source]").textContent(), new RegExp(`g_2_${lesson}`));
        assert.ok(await card.locator("[data-grammar-comparison-examples] li [lang='ja']").count() >= 2, id);
        const displayed = await card.locator(":scope > .examples-list .example").evaluateAll(nodes => nodes.map(node => {
          const japanese = node.querySelector(".example-jp").cloneNode(true);
          japanese.querySelectorAll("rt").forEach(reading => reading.remove());
          return [japanese.textContent, node.querySelector(".example-zh").textContent];
        }));
        assert.deepEqual(displayed, Array.from(revised, row => Array.from(row)), `${lesson} notes ${id}`);
      }
      const formation = page.locator(`[data-grammar-id="${lesson === 19 ? 'nihokanaranai' : 'todoujini'}"] .formation`);
      assert.match(await formation.textContent(), lesson === 19 ? /こと/u : /なA/u);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (lesson === 19) assert.doesNotMatch(await page.locator(".grammar-grid").allTextContents().then(text => text.join("")), /20到30歲|積勞/u);

      await page.goto(`${base}/chapter-${lesson}-flashcards.html`);
      await page.locator("#flashcard").click();
      assert.equal(await page.locator("[data-grammar-comparison]").count(), 1);
      assert.match(await page.locator("[data-grammar-source]").textContent(), new RegExp(`g_2_${lesson}`));
      await page.locator('[data-deck="examples"]').click();
      await page.locator("#flashcard").click();
      assert.ok((await page.locator("#card-back").textContent()).includes(cards[0].revised[0][1]), `${lesson} flashcard translation`);
      if (lesson === 19) {
        const index = cards.slice(0, 2).reduce((count, card) => count + card.revised.length, 0) + 4;
        await page.locator("[data-card-settings]").click();
        const settings = page.locator("#book-card-settings");
        const jump = settings.locator("#card-jump");
        await jump.fill(String(index));
        await jump.press("Tab");
        await settings.getByRole("button", {name: "完成"}).click();
        await page.locator("#flashcard").click();
        const revised = await page.locator("#card-back").textContent();
        assert.match(revised, /在那間工廠工作多年/u);
        assert.doesNotMatch(revised, /積勞/u);
      }
    }
    assert.deepEqual(errors, []);
    console.log(`${engine.name()} ${width}px verified both notes and flashcard pages, including all source examples and their displayed translations.`);
  } finally {
    await browser.close();
  }
}

try {
  const outcomes = await Promise.allSettled([
    verifyBrowser(chromium, 390),
    verifyBrowser(webkit, 390),
    verifyBrowser(chromium, 1280),
  ]);
  for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
