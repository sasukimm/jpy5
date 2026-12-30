import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" },
  stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", chunk => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
    if (url) resolve(url[0]);
  });
  server.once("error", reject);
  server.once("exit", code => reject(new Error("Practice server exited with " + code)));
});

const first = Date.parse("2026-05-15T10:00:00+08:00");
const dayMs = 86400000;
const lessons = Array.from({ length: 8 }, (_, index) => 13 + index);
const days = 56;

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ timezoneId: "Asia/Hong_Kong", serviceWorkers: "block" });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);

  // Use the public browser entry points for every plan. Seed known outcomes
  // between plans so 56 local dates do not require hundreds of audio plays.
  await page.evaluate(() => {
    const isoDate = (at, after = 0) => new Date(at + after * 86400000).toISOString().slice(0, 10);
    const close = async () => {
      const dialog = document.querySelector("#hy-practice");
      await new Promise(resolve => {
        dialog.addEventListener("close", resolve, { once: true });
        dialog.close();
      });
    };
    const latest = lesson => "jpy5.chapter" + lesson + ".hiyori.v1";
    const drafts = lesson => "jpy5.chapter" + lesson + ".hiyori.activeRun";

    async function plan(lesson, mode) {
      const preview = window.HiyoriPractice.preview(lesson, mode);
      if (!window.HiyoriPractice.start({ lesson, mode })) return { entries: [], preview };
      const run = JSON.parse(localStorage.getItem(drafts(lesson)))[mode];
      const cards = window.HiyoriDeck[lesson].cards;
      const entries = run.entries.map(({ id, form }) => {
        const card = cards.find(card => card.id === id);
        const material = form ? { ...card, ...card.forms[form - 1] } : card;
        const task = material.kind === "transfer" ? material.prompt : material.kind === "listening"
          ? material.start + "/" + material.end : card.id;
        return { id, form, kind: material.kind, prompt: material.prompt, quizId: card.quizId,
          task: material.kind + ":" + task, newMaterial: card.newMaterial,
          long: Boolean(material.revealTranscript || material.turns),
          curatedQuickExcerpt: material.quickMeaning === true && id === window.HiyoriDeck[lesson].quick[1] &&
            material.kind === "listening" && material.turns?.length > 0 && material.options?.length >= 3 &&
            Number.isFinite(material.start) && Number.isFinite(material.end) &&
            material.end > material.start && material.end - material.start < 18 };
      });
      const rendered = document.querySelector("#hy-practice-title").textContent;
      await close();
      localStorage.removeItem(drafts(lesson));
      return { entries, preview, rendered };
    }

    function mark(lesson, entries, written, offset = 0) {
      const key = latest(lesson);
      const { cards } = JSON.parse(localStorage.getItem(key) ?? '{"cards":{}}');
      const at = Date.now() + offset;
      for (const entry of entries) {
        const previous = cards[entry.id];
        const read = written && entry.kind === "listening";
        const result = read ? "read" : entry.kind === "transfer" ? "self" : "correct";
        const beforeDue = previous?.due > isoDate(at);
        const level = read ? (previous?.level ?? 0) : Math.min(5, (previous?.level ?? 0) + Number(!beforeDue));
        const textStage = read ? Math.min(4, (previous?.textStage ?? 0) + Number(!beforeDue || !previous?.textStage)) : undefined;
        const intervals = read ? [0, 1, 3, 7, 14] : [0, 1, 3, 7, 14, 30];
        const due = beforeDue ? previous.due : isoDate(at, intervals[read ? textStage : level]);
        cards[entry.id] = { id: String(at) + "/" + entry.id, at, due, level, result, form: entry.form, textStage };
      }
      localStorage.setItem(key, JSON.stringify({ cards }));
    }

    window.rotationTest = { plan, mark, latest, drafts, isoDate };
  });

  const observed = new Map(lessons.map(lesson => [lesson, []]));
  for (let day = 0; day < days; day++) {
    await page.clock.setFixedTime(new Date(first + day * dayMs));
    const rows = await page.evaluate(async ({ lessons, day }) => {
      const test = window.rotationTest;
      const rows = [];
      for (const lesson of lessons) {
        const written = lesson % 2 === 1;
        const { entries, preview, rendered } = await test.plan(lesson, "quick");
        test.mark(lesson, entries, written);
        let added = [];
        if (day % 3 === 0) {
          ({ entries: added } = await test.plan(lesson, "single"));
          test.mark(lesson, added, written, 5);
        }
        let repeat = [];
        if (day % 11 === 0) {
          ({ entries: repeat } = await test.plan(lesson, "quick"));
          test.mark(lesson, repeat, written, 10);
        }
        rows.push({ lesson, entries, preview, rendered, added, repeat,
          authoredQuick: window.HiyoriDeck[lesson].quick });
      }
      return rows;
    }, { lessons, day });

    for (const row of rows) {
      const where = "lesson " + row.lesson + ", day " + (day + 1);
      const ids = row.entries.map(entry => entry.id);
      assert.equal(ids.length, 3, where);
      assert.equal(new Set(ids).size, 3, where);
      assert.deepEqual(row.entries.map(entry => entry.kind), ["choice", "listening", "transfer"], where);
      assert.equal(row.preview.nextKind, row.entries[0].kind, where);
      assert.equal(row.preview.prompt, row.rendered, where);
      assert.equal(row.preview.total, 3, where);
      if (day === 0) assert.equal(row.preview.fresh, true, where);
      if (day === 0) assert.deepEqual(ids, row.authoredQuick, where);

      assert.ok(row.added.length <= 1, where);
      const sameDay = [...ids, ...row.added.map(entry => entry.id), ...row.repeat.map(entry => entry.id)];
      assert.equal(new Set(sameDay).size, sameDay.length, "same-day exercise IDs are distinct, " + where);
      const tasks = [...row.entries, ...row.added, ...row.repeat].map(entry => entry.task);
      assert.equal(new Set(tasks).size, tasks.length, "same-day authored prompts and clips are distinct, " + where);
      for (const card of [...row.entries, ...row.added, ...row.repeat]) {
        if (card.quizId) assert.equal(card.newMaterial, true, "practice uses vetted quiz material, " + where);
        assert.ok(!card.long || card.curatedQuickExcerpt, "quick rotation uses only short clips or its vetted meaning excerpt, " + where);
        assert.ok(!/^transfer-(?:applied|synthesis|dialogue)$/.test(card.id), where);
      }
      observed.get(row.lesson).push(row.entries);
    }
  }

  for (const [lesson, all] of observed) {
    assert.ok(new Set(all.slice(0, 7).map(entries => entries[0].id)).size >= 3, "early objective challenges vary in lesson " + lesson);
    const tail = all.slice(-20);
    const count = kind => new Set(tail.flat().filter(card => card.kind === kind).map(card => card.id)).size;
    const choices = count("choice");
    const audio = count("listening");
    const expressions = count("transfer");
    assert.ok(choices >= 5, "varied late objective choices in lesson " + lesson);
    assert.ok(audio >= 4, "varied late short clips in lesson " + lesson);
    assert.ok(expressions >= 2, "varied late expression prompts in lesson " + lesson);
    console.log("PASS lesson " + lesson + ": " + days + " days, final 20 include " + choices + " objective, " +
      audio + " audio, " + expressions + " expression IDs");
  }

  const priorities = await page.evaluate(async () => {
    const test = window.rotationTest;
    const now = Date.now();
    const record = (id, age, delay, result = "correct", form = 0) => ({
      id, result, form, level: 2, at: now - age * 86400000, due: test.isoDate(now, delay),
    });
    const lesson = 15;
    localStorage.setItem(test.latest(lesson), JSON.stringify({ cards: {
      "dialogue-1": record("listening-oldest", 11, 5, "read"),
      "dialogue-2": record("listening-overdue", 7, -2, "read"),
      "dialogue-3": record("listening-recent", 2, -1, "incorrect"),
      "dialogue-7": record("contextual-audio", 7, -3, "self", 2),
      situation: record("already-answered", 0, 2, "correct"),
    } }));
    const summary = window.HiyoriPractice.summary(lesson);
    const urgent = await test.plan(lesson, "quick");
    const cards = JSON.parse(localStorage.getItem(test.latest(lesson))).cards;
    delete cards["dialogue-3"];
    localStorage.setItem(test.latest(lesson), JSON.stringify({ cards }));
    const overdue = await test.plan(lesson, "quick");
    for (const card of window.HiyoriDeck[lesson].cards.filter(card => card.kind === "listening")) {
      if (!cards[card.id]) cards[card.id] = record(card.id, 3, 7, "read");
    }
    cards["dialogue-2"].due = test.isoDate(now, 1);
    localStorage.setItem(test.latest(lesson), JSON.stringify({ cards }));
    const fallback = await test.plan(lesson, "quick");
    return { summary, urgent, overdue, fallback };
  });
  assert.equal(priorities.urgent.entries[1].id, "dialogue-3", "an urgent error takes precedence");
  assert.equal(priorities.overdue.entries[1].id, "dialogue-2", "an overdue clip takes precedence over an unseen one");
  assert.equal(priorities.fallback.entries[1].id, "dialogue-1", "when quiet, choose the longest gap among upcoming clips");
  assert.ok(priorities.summary.dueItems.some(item => item.id === "dialogue-7" && item.kind === "listening"));
  assert.ok(!priorities.urgent.entries.some(item => item.id === "dialogue-7" || item.id === "situation"));
  console.log("PASS urgency, overdue clips, oldest fallback, and preservation of contextual listening due for review");
  const saved = await page.evaluate(async () => {
    const lesson = 15;
    const test = window.rotationTest;
    const now = Date.now();
    const cards = Object.fromEntries(window.HiyoriDeck[lesson].cards.filter(card => card.id !== "transfer-next").map(card => [card.id, {
      id: "today/" + card.id, at: now, due: test.isoDate(now, 1), level: 1,
      result: card.kind === "transfer" ? "self" : "correct", form: card.id === "transfer" ? 2 : 0,
    }]));
    localStorage.setItem(test.latest(lesson), JSON.stringify({ cards }));
    const single = await test.plan(lesson, "single");
    const entries = [{ id: "situation", form: 0, result: "correct" }, { id: "dialogue-8", form: 0 }];
    localStorage.setItem(test.drafts(lesson), JSON.stringify({
      quick: { id: "saved-before-update", lesson, mode: "quick", index: 1, entries },
    }));
    return { single, preserved: await test.plan(lesson, "quick") };
  });
  assert.equal(saved.single.preview.total, 0, "the same expression under an alias is already practiced");
  assert.equal(saved.single.entries.length, 0);
  assert.equal(saved.preserved.preview.resumed, true);
  assert.equal(saved.preserved.preview.position, 2);
  assert.deepEqual(saved.preserved.entries.map(entry => [entry.id, entry.form]), [["situation", 0], ["dialogue-8", 0]]);
  console.log("PASS same-prompt aliases cannot manufacture an extra task, and an old active draft remains intact");
  await context.close();
} finally {
  await browser?.close();
  server.kill();
}
