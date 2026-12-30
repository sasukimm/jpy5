import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright";

const sandbox = { window: {} };
for (const file of ["quiz-assessment.js", "hiyori-deck.js"]) {
  runInNewContext(await readFile(new URL("../assets/" + file, import.meta.url), "utf8"), sandbox);
}
const { HiyoriDeck: deck, JPY5QuizAssessment: assessment } = sandbox.window;
let count = 0;
const countsByRevision = new Map();
const uniqueGoals = new Set();
for (const [lesson, unit] of Object.entries(deck)) {
  const cards = unit.cards.filter(card => card.assessmentVersion);
  assert.ok(cards.length, "every lesson exposes authored adaptive questions");
  assert.equal(unit.assessmentVersion, assessment.version);
  count += cards.length;
  for (const card of cards) {
    const legacy = { ...card.legacyContext, id: card.quizId };
    const expected = assessment.present({ assessmentVersion: assessment.version }, legacy, Number(lesson));
    assert.notEqual(expected, legacy, "the card has an authored presentation in the overlay");
    assert.deepEqual(card.options, expected.options);
    assert.deepEqual(card.feedback, expected.choiceFeedback);
    assert.equal(card.answer, legacy.answer);
    assert.equal(card.prompt, expected.prompt);
    assert.equal(card.assessmentLine, expected.assessmentLine || undefined);
    assert.equal(card.recallBeforeOptions, Boolean(card.assessmentLine));
    assert.equal(card.newMaterial, true);
    assert.equal(card.assessmentVersion, expected.assessmentVersion);
    assert.equal(card.contextVersion, card.assessmentVersion + 1);
    const oldProjection = assessment.present({ assessmentVersion: 1 }, legacy, Number(lesson));
    if (card.assessmentVersion === 1) assert.deepEqual(oldProjection.options, card.options);
    else {
      assert.equal(oldProjection, legacy, "an earlier assessment draft stays on its canonical options for a new definition card");
      assert.equal(card.reviewGoal, expected.reviewGoal);
    }
    countsByRevision.set(card.assessmentVersion, (countsByRevision.get(card.assessmentVersion) ?? 0) + 1);
    assert.ok(!uniqueGoals.has(card.reviewGoal), card.reviewGoal);
    uniqueGoals.add(card.reviewGoal);
    assert.doesNotMatch(card.reviewGoal, /[ぁ-ゖァ-ヺ]|＿/u);
  }
  if (Number(lesson) === 14) {
    const oldFormation = cards.filter(card => card.quizId.endsWith("-formation") &&
      card.legacyContext.options.includes("只可接動詞ます形"));
    assert.equal(oldFormation.length, 11, "all eleven repeated legacy distractors have replacement choices");
    for (const card of oldFormation) assert.ok(!card.options.includes("只可接動詞ます形"));
  }
}
assert.equal(countsByRevision.get(1), 82);
assert.equal(countsByRevision.get(2), 57);
assert.equal(count, 139);
console.log("PASS " + count + " adaptive cards across eight lessons match the authored assessment and retain original indices");

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const lines = createInterface({ input: server.stdout });
let browser;
try {
  let base;
  for await (const line of lines) { if ((base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0])) break; }
  assert.ok(base);
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, serviceWorkers: "block", timezoneId: "Asia/Hong_Kong" });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date("2027-01-03T10:00:00+08:00"));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);
  const action = name => page.locator('#hy-practice [data-hy-action="' + name + '"]');
  const prompt = page.locator("#hy-practice-title");
  const stem = page.locator(".hy-practice-context");
  const option = index => page.locator('#hy-practice [data-hy-option="' + index + '"]');
  const record = (lesson, id) => page.evaluate(({ lesson, id }) => JSON.parse(
    localStorage.getItem("jpy5.chapter" + lesson + ".hiyori.v1")).cards[id], { lesson, id });
  const close = async () => {
    await action("close").first().click();
    await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  };
  const seedDraft = (lesson, card, meta = {}) => page.evaluate(({ lesson, card, meta }) => {
    localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
      review: { lesson, mode: "review", index: 0, entries: [{ id: card.id, order: card.options.map((_, index) => index) }], ...meta },
    }));
    return window.HiyoriPractice.start({ lesson, mode: "review" });
  }, { lesson, card, meta });

  const old = deck[14].cards.find(card => card.id === "quiz-sai-formation");
  await seedDraft(14, old);
  assert.equal(await prompt.textContent(), old.legacyContext.prompt);
  assert.equal(await stem.count(), 0);
  assert.equal((await option(old.legacyContext.answer).textContent()).trim().endsWith(old.legacyContext.options[old.legacyContext.answer]), true);
  await option(old.legacyContext.answer).click();
  assert.equal((await record(14, old.id)).contextVersion, undefined);
  await close();

  await page.evaluate(id => {
    localStorage.setItem("jpy5.chapter14.hiyori.v1", JSON.stringify({ cards: {
      [id]: { id: "legacy-strong", at: Date.now() - 3 * 86400000, due: "2027-01-03", level: 3, result: "correct" },
    } }));
    window.HiyoriPractice.start({ lesson: 14, mode: "review" });
  }, old.id);
  assert.equal(await prompt.textContent(), old.prompt);
  assert.equal(await stem.textContent(), old.assessmentLine);
  assert.equal(await option(old.answer).count(), 0, "an answerable cloze waits for active recall before showing options");
  await action("reveal").click();
  const freshOrder = await page.locator("[data-hy-option]").evaluateAll(options => options.map(option => option.dataset.hyOption));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);
  await page.evaluate(() => window.HiyoriPractice.start({ lesson: 14, mode: "review" }));
  assert.equal(await stem.textContent(), old.assessmentLine);
  await action("reveal").click();
  assert.deepEqual(await page.locator("[data-hy-option]").evaluateAll(options => options.map(option => option.dataset.hyOption)), freshOrder);
  await option(old.answer).click();
  const modern = await record(14, old.id);
  assert.deepEqual([modern.result, modern.contextVersion, modern.level, modern.due], ["correct", old.contextVersion, 1, "2027-01-04"]);
  await close();

  const definition = deck[14].cards.find(card => card.assessmentVersion === 2);
  assert.ok(definition);
  await seedDraft(14, definition, { assessmentVersion: 1 });
  assert.equal(await prompt.textContent(), definition.legacyContext.prompt);
  assert.equal(await stem.count(), 0);
  assert.ok((await option(definition.legacyContext.answer).textContent()).trim().endsWith(
    definition.legacyContext.options[definition.legacyContext.answer]));
  await option(definition.legacyContext.answer).click();
  assert.equal((await record(14, definition.id)).contextVersion, undefined);
  await close();
  await seedDraft(14, definition, { assessmentVersion: deck[14].assessmentVersion });
  assert.equal(await prompt.textContent(), definition.prompt);
  if (definition.assessmentLine) await action("reveal").click();
  await option(definition.answer).click();
  assert.equal((await record(14, definition.id)).contextVersion, 3);
  await close();

  const fullSentence = deck[14].cards.find(card => card.id === "quiz-sai-source");
  assert.equal(fullSentence.recallBeforeOptions, false);
  await seedDraft(14, fullSentence, { assessmentVersion: 1 });
  assert.equal(await stem.count(), 0);
  assert.equal(await option(fullSentence.answer).isVisible(), true, "select-the-best sentence requires seeing alternatives");
  await close();

  for (const lesson of [15, 16, 18, 19, 20]) {
    const contextual = deck[lesson].cards.find(card => card.contextVersion === 1);
    assert.ok(contextual);
    await seedDraft(lesson, contextual, { contextVersion: 1 });
    assert.equal(await prompt.textContent(), contextual.prompt);
    assert.ok((await option(contextual.answer).textContent()).trim().endsWith(contextual.options[contextual.answer]));
    await option(contextual.answer).click();
    assert.equal((await record(lesson, contextual.id)).contextVersion, 1);
    await close();
  }

  const expected = await page.evaluate(id => {
    const lesson = 14;
    const cards = {};
    for (const card of window.HiyoriDeck[lesson].cards) {
      if (card.id !== id && card.kind === "choice") cards[card.id] = {
        id: card.id, at: Date.now(), due: "2027-01-04", level: 1, result: "correct",
      };
    }
    localStorage.removeItem("jpy5.chapter14.hiyori.activeRun");
    localStorage.setItem("jpy5.chapter14.hiyori.v1", JSON.stringify({ cards }));
    const forecast = window.HiyoriPractice.preview(lesson, "quick");
    window.HiyoriPractice.start({ lesson, mode: "quick" });
    return forecast;
  }, old.id);
  assert.equal(expected.prompt, old.prompt);
  assert.equal(await stem.textContent(), old.assessmentLine);
  assert.doesNotMatch(expected.goal + expected.target, /際/);
  await context.close();
  console.log("PASS old L14 saved choices, current L15/16 context and L18–20 challenge drafts, new L14 recall and scoring after reload, and actual fresh quick selection");
} finally {
  await browser?.close();
  server.kill();
}
