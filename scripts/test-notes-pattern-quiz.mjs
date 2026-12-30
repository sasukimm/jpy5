import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], { env: { ...process.env, PORT:"0", JPY5_PREVIEW_SCOPE:"1" }, stdio:["ignore","pipe","inherit"] });
const lines = createInterface({ input: server.stdout });
const settle = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
});

async function lessonFlow(page, base, lesson, viaCard) {
  const prefix = base + "/chapter-" + lesson;
  const quiz = prefix + "-quiz.html";
  await page.goto(quiz);
  const stored = key => page.evaluate(key => JPY5.read(key, null), key);
  await page.locator(lesson >= 18 ? '[data-mode="challenge"]' : '[data-mode="exam"]').click();
  await page.locator("#random-order").check();
  const settings = await stored("quiz.settings");
  assert(settings);
  assert.equal(await stored("quiz.activeRun"), null);
  const bank = await page.evaluate(() => JPY5_DATA.questions.map(({ id, pattern }) => ({ id, pattern })));
  await page.goto(prefix + "-notes.html");
  const cards = page.locator("[data-note-pattern]");
  await cards.first().waitFor();
  const counts = await cards.evaluateAll(nodes => nodes.map(card => [card.dataset.notePattern, card.querySelector("[data-pattern-quiz]")?.textContent.trim()]));
  assert(counts.every(([pattern, label]) => label.startsWith("做 " + bank.filter(q => q.pattern === pattern).length + " 題")), "Every note uses its actual practice bank count");
  const chosen = lesson === 15 ? cards.filter({ has: page.locator('[data-pattern-quiz="dakejanaku"]') }) : cards.nth(1);
  const pattern = await chosen.getAttribute("data-note-pattern");
  const expected = bank.filter(q => q.pattern === pattern).map(q => q.id);
  assert(expected.length > 1);
  const recall = chosen.getByRole("link", { name:"回想句型" });
  const questions = chosen.getByRole("link", { name:"做 " + expected.length + " 題" });
  const entry = viaCard ? recall : questions;
  const offset = async () => chosen.evaluate(node => node.getBoundingClientRect().top);
  const back = page.locator("[data-pattern-return]:visible");
  await entry.scrollIntoViewIfNeeded();
  await settle(page);
  const oldTop = await offset();
  const notesUrl = page.url();
  await entry.press("Enter");
  if (viaCard) {
    const overview = page.getByRole("region", { name:"句型專練" });
    await overview.waitFor();
    for (const id of ["#prev-card","#next-card"]) {
      assert(await page.locator(id).isHidden());
      assert(await page.locator(id).isDisabled());
    }
    assert(await page.locator("#card-jump").isDisabled());
    const card = page.locator("#flashcard");
    await card.press("Space");
    await card.press("ArrowRight");
    assert(await page.locator("#card-back").isVisible(), "Arrow does not turn or reset a single card");
    assert.equal(await page.locator("#card-total").textContent(), "/ 1");
    assert.equal(await page.locator("#deck-label").textContent(), "句型概要 · 本句型");
    await overview.getByRole("link", { name:"做 " + expected.length + " 題" }).click();
  }
  await page.waitForURL(quiz + "?pattern=" + pattern);
  const start = page.getByRole("button", { name:"開始做 " + expected.length + " 題" });
  const heading = page.locator(".book-quiz .book-workbook-heading p");
  await start.waitFor();
  assert.equal(await heading.textContent(), "本句型 · " + expected.length + " 題");
  assert(await page.locator("#start-quiz").isHidden());
  assert(await page.locator("#quiz-runner").isHidden());
  assert.equal(await stored("quiz.activeRun"), null);
  assert.deepEqual(await stored("quiz.settings"), settings);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await start.click();
  await page.locator("#quiz-runner").waitFor();
  assert.equal(await heading.textContent(), "練習 · 本輪 " + expected.length + " 題");
  assert.deepEqual((await stored("quiz.activeRun")).questionIds, expected);
  assert.equal((await stored("quiz.activeRun")).mode, "practice");
  await page.locator("#quiz-options [data-answer]").first().click();
  assert(await page.locator("#answer-explanation").isVisible());
  const draft = await stored("quiz.activeRun");
  await back.click();
  await page.waitForURL(notesUrl);
  await settle(page);
  assert(await entry.evaluate(node => node === document.activeElement));
  assert(Math.abs(await offset() - oldTop) <= 2, "Returns to the original note position");
  assert.deepEqual(await stored("quiz.activeRun"), draft);
  await questions.click();
  await page.waitForURL(quiz + "?pattern=" + pattern);
  const resume = page.getByRole("button", { name:"繼續未完成測驗" });
  await resume.waitFor();
  assert(await start.isHidden());
  assert.deepEqual(await stored("quiz.activeRun"), draft, "An incoming shortcut cannot overwrite a pending run");
  await resume.click();
  assert.deepEqual(await stored("quiz.activeRun"), draft);
  await page.locator("#next-question").click();
  for (let i = 1; i < expected.length; i++) {
    await page.locator("#quiz-options [data-answer]").first().click();
    await page.locator("#next-question").click();
  }
  await page.locator("#quiz-result").waitFor();
  assert.equal(await stored("quiz.activeRun"), null);
  assert.deepEqual(await stored("quiz.settings"), settings);
  await back.click();
  await page.waitForURL(notesUrl);
  await settle(page);
  assert(await questions.evaluate(node => node === document.activeElement));
  await page.goto(quiz);
  await page.locator("#start-quiz").click();
  const normal = await stored("quiz.activeRun");
  assert.equal(normal?.mode, settings.mode);
  assert.notDeepEqual(normal.questionIds, expected, "Native setup launches its own question bank");
  await page.goto(quiz + "?pattern=" + pattern);
  await resume.waitFor();
  assert(await start.isHidden());
  assert.deepEqual(await stored("quiz.activeRun"), normal, "A different regular draft stays intact");
  for (const invalid of ["unknown", pattern + "&pattern=" + pattern]) {
    await page.goto(quiz + "?pattern=" + invalid);
    assert(await page.locator("#start-quiz").isVisible());
    assert.equal(await page.locator("[data-pattern-quiz-setup]").count(), 0);
    assert.deepEqual(await stored("quiz.activeRun"), normal);
  }
}

try {
  let base;
  for await (const line of lines) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+\/jpy5/)?.[0];
    if (base) break;
  }
  assert(base);
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const name = engine.name();
      const phone = name === "webkit";
      const context = await browser.newContext({ viewport: phone ? {width:320,height:568} : {width:820,height:1180}, hasTouch:phone, serviceWorkers:"block" });
      await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      for (let lesson = 13; lesson <= 20; lesson++) {
        await lessonFlow(page, base, lesson, (lesson % 2 === 0) === phone);
        console.log(name + " lesson " + lesson + " · count, scoped route, draft protection, progress and precise return");
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
} finally { lines.close(); server.kill(); }
