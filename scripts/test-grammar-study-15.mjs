import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { chromium, webkit } from "playwright";

const sandbox = { window: {} };
const load = async name => runInNewContext(await readFile(`assets/${name}.js`, "utf8"), sandbox);
await load("ch15-data");
await load("grammar-ruby");
const { JPY5_DATA: source } = sandbox.window;
const unchanged = JSON.stringify(source);
await load("grammar-study-15");
const study = sandbox.window.JPY5GrammarStudy;
const revised = ["toiu", "wakedehanai", "dakejanaku", "toieba"];
for (const pattern of source.patterns) {
  assert.equal(study.note(pattern), pattern.note);
  assert.equal(study.examples(pattern), pattern.examples);
  assert.equal(Boolean(study.renderComparison(pattern)), revised.includes(pattern.id));
  assert.doesNotMatch(study.renderComparison(pattern, { showExamples: false }), /data-grammar-comparison-examples/u);
}
assert.equal(JSON.stringify(source), unchanged);

const topicExamples = [
  "太鼓の実演を見てきました。",
  "太鼓といえば、来週この町でも演奏会がありますよ。",
  "太鼓というと、和太鼓のことですか。",
  "あの太鼓の迫力といったら！ 体まで震えました。",
];
const models = [
  "太鼓教室というと、初心者も参加できるあの教室ですか。",
  "太鼓教室といえば、駅前にもありますよ。",
];
const output = "test-results/lesson15-study-contrast";
await mkdir(output, { recursive: true });

const baseText = locator => locator.evaluateAll(nodes => nodes.map(node => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll("rt").forEach(mark => mark.remove());
  return copy.textContent;
}));

async function browserChecks(engine, viewport) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      const file = url.pathname.slice(1);
      return url.origin === "http://localhost" && /^(chapter-15-notes\.html|assets\/[\w.-]+\.(?:js|mjs|css|json))$/u.test(file)
        ? route.fulfill({ path: file }) : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://localhost/chapter-15-notes.html#ch15-grammar-toieba");
    const section = page.locator('[data-note-pattern="toieba"] [data-grammar-comparison]');
    const examples = section.locator("[data-grammar-example-set]");
    const practice = section.locator("[data-grammar-active-contrast]");
    const answer = practice.locator("[data-grammar-model]");
    assert.deepEqual(await baseText(examples.locator(".example-jp")), topicExamples);
    assert.equal(await examples.locator(".example-jp:visible").count(), 0);
    assert.equal(await answer.locator(".example-jp:visible").count(), 0);
    await examples.locator("summary").press("Enter");
    assert.equal(await examples.locator("[data-grammar-comparison-examples] .example-jp:visible").count(), 3);
    assert.equal(await examples.locator(":scope > div > p > .example-jp").isVisible(), true);
    await practice.locator(":scope > summary").click();
    assert.match(await practice.locator(":scope > div > p").textContent(), /初學者.*換個目的/u);
    assert.equal(await answer.locator(".example-jp:visible").count(), 0);
    await answer.locator("summary").press("Enter");
    assert.deepEqual(await baseText(answer.locator(".example-jp:visible")), models);
    const readings = await section.locator("ruby").evaluateAll(nodes => nodes.map(ruby => [ruby.firstChild.textContent,ruby.querySelector("rt").textContent]));
    for (const [word, kana] of [["実演", "じつえん"], ["和太鼓", "わだいこ"], ["初心者", "しょしんしゃ"], ["迫力", "はくりょく"]]) {
      assert(readings.some(([base, reading])=>base===word && reading===kana),`${word} must be read ${kana}`);
    }
    assert.equal(await section.locator("ruby ruby").count(),0);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await section.screenshot({ path: `${output}/${engine.name()}-${viewport.width}.png` });

    const original = page.locator('[data-note-pattern="toieba"] > .examples-list .example-jp');
    assert.deepEqual(await baseText(original), Array.from(source.patterns.find(({id})=>id==="toieba").examples, ([jp])=>jp));
    const paired = page.locator('[data-note-pattern="dakejanaku"] .examples-list mark.grammar-target');
    assert.equal((await paired.allTextContents()).filter(text=>text==="も").length,4);
    assert.deepEqual(errors,[]);
    console.log(`${engine.name()} ${viewport.width}px: L15 same-topic examples, active contrast, and existing source examples/markers passed.`);
  } finally { await browser.close(); }
}

const outcomes=await Promise.allSettled([
  browserChecks(chromium,{width:1280,height:900}),
  browserChecks(webkit,{width:320,height:700}),
]);
for(const outcome of outcomes) if(outcome.status==="rejected") throw outcome.reason;
