import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname } from "node:path";
import { chromium, webkit } from "playwright";

const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  const file = new URL(req.url, "http://localhost").pathname.slice(1);
  if (!/^(?:chapter-\d+-quiz\.html|assets\/[a-z0-9._-]+)$/i.test(file)) return res.writeHead(404).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const screenshots = process.env.JPY5_QUIZ_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function verifyQuestionViewport(page) {
  await page.waitForFunction(() => document.activeElement.id === "question-prompt");
  assert(await page.locator("#quiz-runner").evaluate(runner => {
    const progress = runner.querySelector(".quiz-progress").getBoundingClientRect();
    const prompt = runner.querySelector("#question-prompt").getBoundingClientRect();
    const next = runner.querySelector("#next-question").getBoundingClientRect();
    return progress.top >= 0 && progress.bottom <= prompt.top && prompt.bottom <= next.top && next.bottom <= innerHeight;
  }), "progress, question and Next fit together in the active viewport");
  assert(!await page.locator("footer").isVisible());
}

async function verifyStartViewport(start) {
  assert(await start.evaluate(button => {
    const rect = button.getBoundingClientRect();
    return rect.width > 0 && rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth &&
      rect.top >= 0 && rect.bottom <= innerHeight &&
      button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }), "start action stays visible and directly tappable while selecting patterns");
}

try {
  for (const [name, type] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await type.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      await page.route(/^https:\/\//, route => route.abort());
      for (let lesson = 13; lesson <= 20; lesson++) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(base + "/chapter-" + lesson + "-quiz.html");
        const selection = await page.evaluate(lesson => {
          const { patterns, questions } = window.JPY5_DATA;
          const id = lesson === 15 ? "dakejanaku" : patterns[0].id;
          const match = questions.filter(question => question.pattern === id);
          window.JPY5.write("quiz.lastWrong", [match[0].id]);
          window.JPY5.write("quiz.starred", [match[0].id]);
          return { id, size: match.length, total: questions.length, patterns: patterns.length };
        }, lesson);
        const start = page.locator("#start-quiz");
        const header = page.locator(".book-workbook-heading p");
        const choice = page.locator('[data-pattern="' + selection.id + '"]');
        const summary = page.locator('[role="checkbox"][aria-checked="true"]');
        const solo = page.locator('[data-pattern-only="' + selection.id + '"]');
        assert.equal(await summary.count(), selection.patterns);
        assert.match(await start.innerText(), new RegExp("開始 " + selection.total + " 題"));
        await verifyStartViewport(start);
        if (lesson === 15) {
          await page.locator("[data-pattern-only]").first().click();
          assert.match(await start.innerText(), /開始 2 題/);
          await verifyStartViewport(start);
          if (screenshots) await page.screenshot({ path: screenshots + "/" + name + "-quiz-15-start-fixed.png" });
          await page.locator('[data-pattern="all"]').click();
        }
        await choice.click();
        assert.equal(await summary.count(), 1);
        assert.equal(await choice.getAttribute("aria-checked"), "true");
        assert.match(await start.innerText(), new RegExp("開始 " + selection.size + " 題"));
        assert.match(await header.innerText(), new RegExp("已選 " + selection.size + " 題"));
        if (lesson === 15) assert.equal(selection.size, 3);
        if (lesson === 15 && screenshots) await page.screenshot({ path: screenshots + "/" + name + "-quiz-15.png", fullPage: true });
        await page.locator("[data-pattern-clear]").click();
        assert.equal(await summary.count(), 0);
        assert(await start.isDisabled());
        await page.locator('[data-pattern="all"]').click();
        assert.equal(await summary.count(), selection.patterns);
        await solo.focus();
        await page.keyboard.press("Enter");
        assert.equal(await summary.count(), 1);
        await verifyStartViewport(start);
        await page.locator("#wrong-only").check();
        await page.locator("#starred-only").check();
        assert.match(await start.innerText(), /開始 1 題/);
        await verifyStartViewport(start);
        assert(await page.locator("#starred-only").evaluate(filter => {
          const bar = document.querySelector(".hy-quiz-start-bar").getBoundingClientRect();
          return filter.getBoundingClientRect().bottom <= bar.top;
        }), "last filter is reachable above the bottom bar");
        await page.locator('[data-mode="exam"]').click();
        assert.match(await header.innerText(), /考試 · 已選 1 題/);
        await start.click();
        assert(!await start.isVisible());
        assert.match(await header.innerText(), /考試 · 本輪 1 題/);
        assert.match(await page.locator("#quiz-progress-text").innerText(), /1 \/ 1/);
        await page.reload();
        await page.locator("#wrong-only").uncheck();
        await page.locator("#starred-only").uncheck();
        assert.match(await header.innerText(), new RegExp("已選 " + selection.size + " 題"));
        await page.locator("#continue-quiz").click();
        assert.match(await header.innerText(), /考試 · 本輪 1 題/);
        await page.setViewportSize({ width: 320, height: 568 });
        const answer = await page.evaluate(() => {
          const run = JPY5.read("quiz.activeRun", null);
          const question = JPY5_DATA.questions.find(item => item.id === run.questionIds[run.index]);
          return (window.JPY5QuizChoices?.question(run, question) ?? question).answer;
        });
        await page.locator('[data-answer="' + answer + '"]').click();
        assert.match(await page.locator("#hy-quiz-answer-instruction").innerText(), /可更改本題答案/);
        assert.equal(await page.locator("#answer-explanation").textContent(), "");
        assert.equal(await page.locator(".hy-quiz-option-label").count(), 0);
        await page.locator("#next-question").click();
        const result = page.locator("#quiz-result");
        await result.waitFor();
        assert(await page.locator("footer").isVisible());
        assert.equal(await page.locator("#result-score").innerText(), "1 / 1");
        assert.match(await page.locator("#result-message").textContent(), new RegExp("本輪全對。 本輪涵蓋 1／" + selection.patterns + " 個句型。"));
        if (lesson === 15) assert.match(await page.locator("#result-message").innerText(), /^句型⑧/);
        await page.waitForFunction(() => document.activeElement.id === "result-score");
        assert(await page.locator("#result-score").evaluate(node => {
          const rect = node.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        }));
        if (lesson === 15 && screenshots) await page.screenshot({ path: screenshots + "/" + name + "-quiz-15-score-320.png" });
        const mix = page.getByRole("button", { name: /混練其他句型・3 題/ });
        await mix.press("Enter");
        await verifyQuestionViewport(page);
        assert(await page.locator("#question-prompt").evaluate(node => {
          const rect = node.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        }));
        assert.match(await header.innerText(), /考試 · 本輪 3 題/);
        const other = await page.evaluate(() => {
          const run = JPY5.read("quiz.activeRun", null);
          return run.questionIds.map(id => window.JPY5_DATA.questions.find(question => question.id === id).pattern);
        });
        assert.equal(new Set(other).size, 3);
        assert(!other.includes(selection.id));
        await page.locator("[data-answer]").first().click();
        await page.locator("#next-question").click();
        await verifyQuestionViewport(page);
        assert((await page.locator("#quiz-progress-text").innerText()).startsWith("2 / 3"));
        assert(await page.locator("#question-prompt").evaluate(node => {
          const rect = node.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        }));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        await page.locator("#quit-quiz").click();
        assert(await page.locator("footer").isVisible());
        await page.locator('[data-mode="practice"]').click();
        await page.setViewportSize({ width: 360, height: 740 });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await start.click();
        await verifyQuestionViewport(page);
        if (lesson === 15 && screenshots) await page.screenshot({ path: screenshots + "/" + name + "-quiz-15-start-360.png" });
        const help = page.locator("#quiz-runner .exercise-question-help");
        if (await help.count()) await help.locator("summary").click();
        assert.match(await page.locator("#hy-quiz-answer-instruction").innerText(), /點選即記錄/);
        if (lesson === 15) {
          assert.match(await help.innerText(), /留意後半句的「も」/);
          assert.doesNotMatch(await help.innerText(), /提交|目前文法題要求/);
        }
        const wrong = await page.evaluate(() => {
          const run = JPY5.read("quiz.activeRun", null);
          const canonical = JPY5_DATA.questions.find(item => item.id === run.questionIds[run.index]);
          const question = window.JPY5QuizContext?.present(canonical, run.contextVersion)
            ?? window.JPY5QuizChoices?.question(run, canonical) ?? canonical;
          return (question.answer + 1) % question.options.length;
        });
        await page.locator('[data-answer="' + wrong + '"]').click();
        await page.waitForFunction(() => document.activeElement.id === "answer-explanation");
        assert.equal(await page.locator("#quiz-runner .exercise-question-help[open]").count(), 0);
        assert.match(await page.locator("#answer-explanation").innerText(), /正確答案/);
        assert.equal(await page.locator(".quiz-options .wrong .hy-quiz-option-label").innerText(), "你的答案");
        assert.equal(await page.locator(".quiz-options .correct .hy-quiz-option-label").innerText(), "正解");
        const checkCorrection = () => page.locator("#answer-explanation").evaluate(node => {
          const next = document.querySelector("#next-question").getBoundingClientRect();
          const feedback = node.getBoundingClientRect();
          return feedback.top >= 0 && feedback.bottom < next.top && next.bottom <= innerHeight;
        });
        assert(await checkCorrection());
        assert(await page.locator("#next-question").evaluate(button => {
          const rect = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }), "the fixed action is directly tappable");
        if (lesson === 15 && screenshots) await page.screenshot({ path: screenshots + "/" + name + "-quiz-15-visible-feedback.png" });
        await page.locator("#next-question").click();
        if (selection.size > 1) {
          await verifyQuestionViewport(page);
          assert((await page.locator("#quiz-progress-text").innerText()).startsWith("2 /"));
          if (lesson === 15 && screenshots) await page.screenshot({ path: screenshots + "/" + name + "-quiz-15-next-360.png" });
        }
        if (lesson === 15 && name === "chromium") {
          await page.locator("#quit-quiz").click();
          await page.setViewportSize({ width: 1440, height: 900 });
          await start.click();
          await help.locator("summary").click();
          await page.locator('[data-answer="' + wrong + '"]').click();
          await page.waitForFunction(() => document.activeElement.id === "answer-explanation");
          assert(await checkCorrection());
          if (screenshots) await page.screenshot({ path: screenshots + "/chromium-quiz-15-visible-feedback-desktop.png" });
          await page.setViewportSize({ width: 390, height: 844 });
        }
        console.log("PASS", name, "lesson", lesson, "selection, filters, exam resume, scoped score, new-pattern mix and visible practice feedback");
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
