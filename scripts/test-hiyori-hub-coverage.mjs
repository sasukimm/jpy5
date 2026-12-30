import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], { env: { ...process.env, PORT:"0" }, stdio:["ignore","pipe","inherit"] });
let browser;
try {
  const base = await new Promise((resolve, reject) => {
    server.stdout.on("data", chunk => {
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
      if (match) resolve(match[0]);
    });
    server.once("exit", code => reject(new Error("Preview exited: " + code)));
  });
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport:{width:390,height:844}, serviceWorkers:"block" });
  await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (let lesson = 13; lesson <= 20; lesson++) {
    const route = base + "/chapter-" + lesson;
    await page.goto(route + ".html");
    const action = page.locator("[data-hy-hub-quiz]");
    const overall = page.locator('[data-progress="overall"]');
    const formula = page.locator(".hy-hub-coverage");
    const quiz = page.locator('[data-progress="quiz"]');
    const reading = page.locator('[data-progress="reading"]');
    const count = page.locator("[data-hy-hub-count]");
    await formula.waitFor();
    const extension = page.getByRole("link", { name: /^本課延伸/ });
    assert(await extension.isVisible());
    const href = await extension.getAttribute("href");
    assert.match(href, new RegExp("^article-lesson-" + lesson + "-"));
    assert.equal((await context.request.get(base + "/" + href)).status(), 200);
    assert.equal(await action.textContent(), "文法測驗");
    assert.equal(await overall.textContent(), "0%");
    assert.equal(await count.textContent(), "0 題");
    assert.match(await quiz.textContent(), /^0\/\d+ 題已作答 · 未有評分$/);
    await action.click();
    await page.locator("[data-pattern-only]").first().waitFor();
    const pattern = await page.evaluate(() => JPY5_DATA.patterns[1].id);
    await page.locator('[data-pattern-only="' + pattern + '"]').click();
    await page.locator("#start-quiz").click();
    const saved = () => page.evaluate(() => JPY5.read("quiz.activeRun", null));
    const chooseWrong = async () => {
      const option = await page.evaluate(() => {
        const draft = JPY5.read("quiz.activeRun", null);
        const question = JPY5_DATA.questions.find(q => q.id === draft.questionIds[draft.index]);
        return (question.answer + 1) % question.options.length;
      });
      await page.locator('[data-answer="' + option + '"]').click();
    };
    await chooseWrong();
    const draft = await saved();
    await page.goto(route + ".html");
    assert.equal(await overall.textContent(), "0%", "An unsubmitted quiz is not included");
    assert.equal(await action.textContent(), "繼續文法測驗");
    assert.equal(await action.getAttribute("href"), "chapter-" + lesson + "-quiz.html?resume=1");
    await action.click();
    await page.waitForURL(route + "-quiz.html");
    await page.locator("#quiz-runner").waitFor();
    assert.deepEqual(await saved(), draft);
    await page.locator("#next-question").click();
    for (let i = 1; i < draft.questionIds.length; i++) {
      await chooseWrong();
      await page.locator("#next-question").click();
    }
    await page.locator("#result-score").waitFor();
    assert.equal(await page.locator("#result-score").textContent(), "0 / " + draft.questionIds.length);
    await page.goto(route + ".html");
    const submitted = draft.questionIds.length;
    const total = Number((await page.locator("[data-hy-coverage-total]").textContent()).match(/／(\d+)/)[1]);
    assert.equal(await overall.textContent(), submitted / total * 100 < 1 ? "<1%" : Math.round(submitted / total * 100) + "%");
    assert.match(await quiz.textContent(), new RegExp("^" + submitted + "/\\d+ 題已作答 · 0/" + submitted + " 答對$"));
    assert.equal(await count.textContent(), "0 題", "Native quiz stays separate from today’s Hiyori practice");
    assert.equal(await action.textContent(), "查看測驗紀錄");
    assert.equal(await action.getAttribute("href"), "chapter-" + lesson + "-history.html");
    assert.equal(await page.locator('.hy-hub-links a[href*="-quiz.html"]').count(), 0);
    assert.equal(await page.locator('.subtools a[href*="-history.html"]').count(), 0);
    await page.getByRole("button", { name: /教材覆蓋，查看覆蓋與答題表現/ }).press("Enter");
    assert(await formula.locator("summary").evaluate(summary => document.activeElement === summary));
    assert(await formula.getByText("各項以不重複項目計算。", { exact:false }).isVisible());
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.evaluate(lesson => {
      const record = JPY5.read("quiz.history", [])[0];
      JPY5.write("quiz.activeRun", {id: record.id, mode:"practice"});
      const question = JPY5_READING.questions[0];
      JPY5.write("reading", {answered:{[question.id]: (question.answer + 1) % question.options.length}});
      record.results[0].selected = JPY5_DATA.questions.find(q => q.id === record.results[0].questionId).answer;
      JPY5.write("quiz.history", [record, { ...record, id:"older", date:"2000-01-01", results:[...record.results, {questionId:"retired", selected:0, correct:true}]}]);
      const panel = document.querySelector("[data-hy-hub-lesson]");
      const ids = panel.dataset.hyHubCards.split(" ").slice(0, 3);
      localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.v1", JSON.stringify({cards:Object.fromEntries(ids.map(id => [id,{result:"correct",at:Date.now()}]))}));
    }, lesson);
    await page.reload();
    assert.equal(await action.textContent(), "查看測驗紀錄", "A submitted ID or malformed run is not resumable");
    assert.equal(await count.textContent(), "3 題");
    assert.match(await quiz.textContent(), new RegExp("^" + submitted + "/\\d+ 題已作答 · 0/" + submitted + " 答對$"), "History retains original verdict and excludes retired IDs");
    assert.match(await reading.textContent(), /^1\/\d+ 題已作答 · 0\/1 答對$/);
    assert.equal(await page.locator("[data-hy-coverage-total]").textContent(), (submitted + 1) + "／" + total + " 項已有紀錄");
    console.log("PASS L" + lesson + " separate daily practice, unique coverage, history accuracy and valid resume");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
