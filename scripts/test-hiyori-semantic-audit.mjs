import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const output = "test-results/rc22-practice";
await mkdir(output, { recursive: true });
const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", chunk => {
    const address = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
    if (address) resolve(address[0]);
  });
  server.once("error", reject);
  server.once("exit", code => reject(new Error("Local practice server exited with " + code)));
});

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const width of [320, 375]) {
        const height = width === 320 ? 568 : 667;
        const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: "block", hasTouch: true });
        await page.route(/^https:\/\//, route => route.abort());
        await page.goto(base, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => window.HiyoriPractice);
        if (width === 375) await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
        const coverage = await page.evaluate(async () => {
          const action = name => document.querySelector('#hy-practice [data-hy-action="' + name + '"]');
          const records = lesson => localStorage.getItem("jpy5.chapter" + lesson + ".hiyori.v1");
          const close = async () => {
            const dialog = document.querySelector("#hy-practice");
            if (!dialog.open) return;
            const closed = new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
            action("close").click();
            await closed;
          };
          const open = async (lesson, id, form) => {
            await close();
            localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
              review: { lesson, mode: "review", index: 0, entries: [{ id, form }] },
            }));
            if (!window.HiyoriPractice.start({ lesson, mode: "review" })) throw new Error("Cannot start " + id);
          };
          const submitDraft = text => {
            const field = document.querySelector("[data-hy-draft]");
            field.value = text;
            field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
            action("reveal").click();
          };
          const nonAnswers = ["わかりません", "分かりません。", "わからない", "知りません", "唔識", "不知道", "我唔識", "唔知呀", "我都唔知喎"];
          const failures = [];
          let total = 0;
          for (const [number, unit] of Object.entries(window.HiyoriDeck)) {
            const lesson = Number(number);
            for (const card of unit.cards) {
              for (const [form, item] of [card, ...(card.forms ?? [])].entries()) {
                if (item.kind !== "transfer" || !item.example) continue;
                await open(lesson, card.id, form);
                const before = records(lesson);
                const text = nonAnswers[total % nonAnswers.length];
                submitDraft(text);
                if (!document.querySelector("[data-hy-no-response]") || !action("audit-submit").disabled ||
                    action("audit-repeat").hidden) failures.push(lesson + " " + card.id + "/" + form + " allowed " + text);
                action("audit-repeat").click();
                if (records(lesson) !== before || document.querySelector("[data-hy-draft]")?.value !== "") {
                  failures.push(lesson + " " + card.id + "/" + form + " recorded a non-answer or kept it");
                }
                submitDraft(item.example);
                if (document.querySelector(".hy-practice-caution")) failures.push(lesson + " " + card.id + "/" + form + " flagged its own model");
                if (document.querySelector("[data-hy-audit-checklist]").hasAttribute("data-hy-individual")) {
                  failures.push(lesson + " " + card.id + "/" + form + " required extra checks for its own model");
                }
                total++;
              }
            }
          }
          const scenarios = [
            [13, "situation", 1, "transfer", 0],
            [14, "transfer", 1, "transfer-applied", 1],
            [15, "situation", 1, "situation", 0],
            [16, "situation", 1, "transfer-applied", 2],
            [17, "transfer", 1, "transfer", 0],
            [18, "situation", 1, "transfer-applied", 0],
            [19, "situation", 1, "situation", 0],
            [20, "transfer", 1, "transfer", 0],
          ];
          for (const [lesson, id, form, sibling, oldForm] of scenarios) {
            const base = window.HiyoriDeck[lesson].cards.find(card => card.id === sibling);
            const material = oldForm ? base.forms[oldForm - 1] : base;
            await open(lesson, id, form);
            submitDraft(material.example ?? material.options[material.answer]);
            if (!document.querySelector("[data-hy-wrong-scenario]") || !action("audit-submit").disabled) {
              failures.push("Earlier scenario escaped " + lesson + " " + id + "/" + form);
            }
          }
          await open(15, "situation", 1);
          submitDraft("太鼓の演奏が見られるだけじゃなく、試し打ちもできます。");
          return { total, scenarios: scenarios.length, failures };
        });
        assert.ok(coverage.total >= 80);
        assert.deepEqual(coverage.failures, []);
        assert.match(await page.locator("[data-hy-wrong-scenario]").textContent(), /太鼓.*插花展/u);
        if (await page.locator('[data-hy-action="show-example"]').isVisible()) await page.locator('[data-hy-action="show-example"]').tap();
        assert.match(await page.locator("[data-hy-example]").textContent(), /生け花.*花束/u);
        assert.equal(await page.locator("[data-hy-example]").locator("xpath=ancestor::section[@data-hy-evidence]").count(), 1);
        await page.screenshot({ path: output + "/" + engine.name() + "-" + width + "-prior-scenario.png" });
        await page.locator('[data-hy-action="close"]').first().click();
        await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
        const openAudit = ({ lesson, id, form }) => page.evaluate(({ lesson, id, form }) => {
          const first = Date.now() - 86400000;
          localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
            review: { lesson, mode: "review", index: 0, entries: [{ id, form }] },
          }));
          localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.v1", JSON.stringify({ cards: {
            [id]: { id: "prior", at: first, result: "self", level: 3, form },
          } }));
          window.HiyoriPractice.start({ lesson, mode: "review" });
        }, { lesson, id, form });
        const answer = async text => {
          await page.locator("[data-hy-draft]").fill(text);
          await page.locator('[data-hy-action="reveal"]').tap();
        };
        await openAudit({ lesson: 15, id: "transfer", form: 1 });
        await answer("本を借りるだけです。");
        await page.locator("[data-hy-calibration]").waitFor();
        assert.match(await page.locator("[data-hy-calibration]").textContent(), /只有這一項.*預約小組自修室/u);
        assert.equal(await page.locator("[data-hy-example]").isVisible(), true);
        assert.match(await page.locator("[data-hy-example]").textContent(), /学習室.*予約/u);
        assert.equal(await page.locator('[data-hy-action="audit-submit"]').isEnabled(), false);
        const verified = page.locator("[data-hy-audit-check]:visible");
        assert.equal(await verified.count(), 4);
        await verified.first().check();
        assert.equal(await page.locator('[data-hy-action="audit-submit"]').isEnabled(), false);
        await page.screenshot({ path: output + "/" + engine.name() + "-" + width + "-weak-library.png" });
        for (const input of await verified.all()) await input.check();
        await page.locator('[data-hy-action="audit-submit"]').tap();
        const result = await page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.v1")).cards.transfer);
        assert.equal(result.result, "self");
        assert.equal(result.level, 1, "checked work does not receive advanced spacing");
        await page.locator('[data-hy-action="close"]').first().click();
        await page.waitForFunction(() => !document.querySelector("#hy-practice").open);

        await openAudit({ lesson: 15, id: "transfer", form: 1 });
        await answer("図書も借りられますし、会議室も予約できますよ。");
        assert.equal(await page.locator("[data-hy-calibration]").count(), 0, "authored synonyms qualify");
        assert.equal(await page.locator("[data-hy-example]").isVisible(), false);
        assert.equal(await page.locator("[data-hy-audit-check]:visible").count(), 0, "matching drafts show plain criteria without ticks");
        assert.equal(await page.locator('[data-hy-action="audit-submit"]').textContent(), "全部做到");
        await page.locator('[data-hy-action="audit-again"]').tap();
        assert.equal(await page.locator("[data-hy-audit-check]:visible").count(), 4);
        assert.equal(await page.locator('[data-hy-action="audit-submit"]').isEnabled(), false);
        await page.locator('[data-hy-action="close"]').first().click();
        await page.waitForFunction(() => !document.querySelector("#hy-practice").open);

        await openAudit({ lesson: 15, id: "transfer", form: 2 });
        await answer("写真を見られますよ。");
        assert.match(await page.locator("[data-hy-calibration]").textContent(), /攝影師交談/u);
        assert.equal(await page.locator("[data-hy-example]").isVisible(), true);
        await page.locator('[data-hy-action="close"]').first().click();
        await page.waitForFunction(() => !document.querySelector("#hy-practice").open);

        await openAudit({ lesson: 13, id: "situation", form: 1 });
        await answer("別の話をしましょう。");
        assert.match(await page.locator("[data-hy-calibration]").textContent(), /交件方法/u);
        assert.equal(await page.locator('[data-hy-action="audit-submit"]').isEnabled(), false);
        console.log("PASS " + engine.name() + " " + width + ": omissions require individual checks, assisted spacing, valid synonyms, criteria without ticks before uncertainty");
        await page.locator('[data-hy-action="close"]').first().click();
        await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
        const dialogue = await page.evaluate(() => window.HiyoriDeck[20].cards.find(card => card.id === "transfer-synthesis"));
        await openAudit({ lesson: 20, id: dialogue.id, form: 0 });
        await answer(dialogue.example);
        assert.equal(await page.locator("[data-hy-calibration]").count(), 0);
        const bar = page.locator(".hy-practice-audit-bar");
        const affirmative = page.locator('[data-hy-action="audit-submit"]');
        const unsure = page.locator('[data-hy-action="audit-again"]');
        const buttons = await Promise.all([affirmative.boundingBox(), unsure.boundingBox(), bar.boundingBox()]);
        assert.ok(Math.abs(buttons[0].width - buttons[1].width) <= 1, "the two choices share the row");
        assert.ok(buttons[0].width + buttons[1].width >= buttons[2].width * .78, "the choices occupy the full track");
        assert.ok(buttons[0].height <= 58 && buttons[1].height <= 58, "short button labels stay compact");
        await page.locator("[data-hy-audit-checklist] li label").first().evaluate(label => {
          label.style.minHeight = label.closest(".hy-practice-scroll").clientHeight * 2 + "px";
        });
        await page.locator(".hy-practice-scroll").evaluate(pane => { pane.scrollTop = 0; });
        assert.equal(await affirmative.isEnabled(), false, "criteria below the initial viewport must first be passed");
        await page.locator(".hy-practice-scroll").evaluate(pane => { pane.scrollTop = pane.scrollHeight; });
        await page.waitForFunction(() => !document.querySelector('[data-hy-action="audit-submit"]').disabled);
        await page.screenshot({ path: output + "/" + engine.name() + "-" + width + "-l20-audit-scroll.png" });
        await affirmative.tap();
        assert.match(await page.locator("#hy-practice-title").textContent(), /已完成 1／1/u);
        console.log("PASS " + engine.name() + " " + width + ": L20 full response, equal full-width choices and long-label fast scroll unlock");
        await page.close();
        console.log("PASS " + engine.name() + " " + width + ": " + coverage.total +
          " non-answers blocked with no recorded result, all matching models accepted, and " +
          coverage.scenarios + " earlier scenarios caught");
      }
    } finally { await browser.close(); }
  }
} finally { server.kill(); }
