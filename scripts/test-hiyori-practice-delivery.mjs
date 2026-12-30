import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const output = "test-results/hiyori-practice-delivery";
const layoutOnly = process.argv.includes("--layout-only");
const axePath = process.env.JPY5_AXE_PATH;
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
  server.once("exit", code => reject(new Error("Practice server exited with " + code)));
});
const first = new Date("2027-01-03T10:00:00+08:00");
const tomorrow = "2027-01-04";
const later = "2027-01-07";
const recordKey = "jpy5.chapter15.hiyori.v1";
const runKey = "jpy5.chapter15.hiyori.activeRun";
const action = (page, name) => page.locator('#hy-practice [data-hy-action="' + name + '"]');
const field = page => page.locator("#hy-practice [data-hy-draft]");
const option = (page, index) => page.locator('#hy-practice [data-hy-option="' + index + '"]');
const currentRecord = (page, id) => page.evaluate(({ id, recordKey }) => JSON.parse(localStorage.getItem(recordKey))?.cards[id], { id, recordKey });

async function openPage(engine, viewport) {
  const context = await engine.newContext({ viewport, hasTouch: true, serviceWorkers: "block", timezoneId: "Asia/Hong_Kong" });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.clock.setFixedTime(first);
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);
  return { page, context };
}
async function close(page) {
  if (await action(page, "close").first().isVisible()) await action(page, "close").first().click();
  await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
}
async function seed(page, entries, index = 0, records = {}) {
  await close(page);
  await page.evaluate(({ entries, index, records, recordKey, runKey }) => {
    localStorage.setItem(recordKey, JSON.stringify({ cards: records }));
    localStorage.setItem(runKey, JSON.stringify({ review: { lesson: 15, mode: "review", index, entries } }));
    window.HiyoriPractice.start({ lesson: 15, mode: "review" });
  }, { entries, index, records, recordKey, runKey });
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const narrow = [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 740, height: 360 }];
      const wide = [{ width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }, { width: 900, height: 500 }];
      for (const viewport of [...narrow, ...wide]) {
        const { page, context } = await openPage(browser, viewport);
        const theme = viewport.width === 768 || viewport.width === 900 ? "dark" : "light";
        if (axePath) {
          await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
          await page.addScriptTag({ path: axePath });
        }
        const audit = async () => {
          if (!axePath) return;
          const violations = await page.evaluate(async () => (await axe.run("#hy-practice", {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
          })).violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]));
          assert.deepEqual(violations, [], engine.name() + " " + viewport.width + " " + theme);
        };
        await page.evaluate(() => window.HiyoriPractice.start({ lesson: 15, mode: "quick" }));
        const shell = () => page.locator("#hy-practice").boundingBox();
        const anchor = await shell();
        const closeTop = (await action(page, "close").first().boundingBox()).y;
        await action(page, "reveal").click();
        await option(page, 0).click();
        const wrong = await shell();
        const bottom = (await page.locator(".hy-practice-fixed").boundingBox());
        assert.ok(bottom.y + bottom.height <= viewport.height);
        if (viewport.width === 900) {
          const pane = page.locator(".hy-practice-scroll");
          assert.ok(await pane.evaluate(node => node.scrollHeight > node.clientHeight), "tall feedback uses inner scrolling");
          await page.locator("#hy-practice [data-hy-source]").scrollIntoViewIfNeeded();
          assert.ok(await pane.evaluate(node => node.scrollTop > 0), "source stays reachable within long feedback");
          assert.ok(Math.abs(closeTop - (await action(page, "close").first().boundingBox()).y) <= 2);
        }
        await audit();
        await action(page, "next").click();
        const listening = await shell();
        const listeningBottom = await page.locator(".hy-practice-side-footer").boundingBox();
        for (const box of [wrong, listening]) assert.ok(Math.abs(anchor.y - box.y) <= 2, "modal top is stable");
        assert.ok(Math.abs(closeTop - (await action(page, "close").first().boundingBox()).y) <= 2);
        if (narrow.includes(viewport)) {
          assert.ok(Math.abs(anchor.height - wrong.height) <= 2 && Math.abs(anchor.height - listening.height) <= 2,
            "narrow modal height is stable");
          assert.ok(Math.abs(bottom.y + bottom.height - listeningBottom.y - listeningBottom.height) <= 2, "narrow footer anchor is stable");
        } else if (viewport.height >= 768) {
          assert.ok(wrong.height - listening.height >= 40, "wide short tasks keep their natural height");
          assert.ok(listening.height < viewport.height * .68, "wide short tasks avoid an oversized empty canvas");
        }
        assert.ok(listeningBottom.y + listeningBottom.height <= viewport.height);
        await audit();
        if ([390, 768, 1440].includes(viewport.width)) {
          await page.screenshot({ path: output + "/" + engine.name() + "-" + viewport.width + "-listening-shell.png" });
        }
        console.log("PASS " + engine.name() + " " + viewport.width + "×" + viewport.height +
          ": stable header, usable footer, content fits" + (axePath ? " and WCAG axe checks" : ""));
        await context.close();
      }
      if (layoutOnly) continue;

      const { page, context } = await openPage(browser, { width: 375, height: 667 });
      for (const [sentence, form, example] of [
        ["お菓子が買えますだけじゃなく、陶器も作れるよ。", 0, "買えるだけじゃなく"],
        ["陶芸ができますだけでなく、お菓子も買えるよ。", 0, "できるだけでなく"],
        ["生け花展が見られますだけじゃなく、花束も作れます。", 1, "見られるだけじゃなく"],
      ]) {
        await seed(page, [{ id: form ? "situation" : "transfer", form }]);
        await field(page).fill(sentence);
        await action(page, "reveal").click();
        assert.ok((await page.locator("[data-hy-additive-attachment]").textContent()).includes(example));
        await action(page, "audit-review").click();
        assert.match(await page.locator("[data-hy-audit-checklist] ul").first().textContent(), /普通形/u);
        for (const input of await page.locator("[data-hy-audit-check]").all()) await input.check();
        assert.ok(await action(page, "audit-submit").isDisabled(), "matching meaning cannot bypass this syntax warning");
      }
      for (const phrase of [
        "お菓子の店だけじゃなくて、陶芸教室で器も作れるよ。",
        "「お菓子が買えます」だけじゃなくて、「陶芸もできます」と案内に書いてあったよ。",
      ]) {
        await seed(page, [{ id: "transfer", form: 0 }]);
        await field(page).fill(phrase);
        await action(page, "reveal").click();
        assert.equal(await page.locator("[data-hy-additive-attachment]").count(), 0);
      }
      await seed(page, [
        { id: "transfer", form: 0, result: "again", auditMisses: [3] },
        { id: "transfer", form: 0, retry: true, targeted: true },
      ], 1);
      assert.equal(await page.locator(".hy-practice-retry-tone").count(), 0);
      await field(page).fill("お菓子が買えるだけじゃなく、器も作れるよ。");
      await action(page, "reveal").click();
      const contrast = page.locator(".hy-practice-retry-tone");
      assert.match(await contrast.textContent(), /熟朋友.*作れるよ.*初次.*作れます/u);
      await page.screenshot({ path: output + "/" + engine.name() + "-375-targeted-tone.png" });

      await seed(page, [
        { id: "situation", form: 0, result: "correct", selected: 2 },
        { id: "transfer", form: 0, result: "self" },
        { id: "dialogue-7", form: 0 },
      ], 2, {
        situation: { id: "taiko", form: 0, level: 1, at: first.getTime(), result: "correct", due: tomorrow },
        transfer: { id: "market", form: 0, level: 2, at: first.getTime(), result: "self", due: later },
      });
      await action(page, "skip").click();
      const firstDate = page.locator('[data-hy-review-date="' + tomorrow + '"]');
      const nextDate = page.locator('[data-hy-review-date="' + later + '"]');
      await firstDate.locator("summary").click();
      await page.locator(".hy-practice-review-later > summary").click();
      await nextDate.locator("summary").click();
      assert.equal(await firstDate.locator("summary time").getAttribute("datetime"), tomorrow);
      assert.equal(await nextDate.locator("summary time").getAttribute("datetime"), later);
      assert.match(await firstDate.locator(".hy-practice-transitions").textContent(), /本輪.*太鼓.*下次.*插花展/u);
      assert.match(await nextDate.locator(".hy-practice-transitions").textContent(), /本輪.*市集.*下次.*圖書館/u);
      assert.equal(await page.locator(".hy-practice-transitions").count(), 2);
      await page.screenshot({ path: output + "/" + engine.name() + "-375-dated-recap.png" });
      console.log("PASS " + engine.name() + " exact ordinary-form feedback, protected nouns/quotation, post-response audience contrast, and two real review dates");
      await close(page);

      const listeningCard = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7"));
      for (const [choice, reason] of [["お言葉を甘えて", /人に甘える.*に.*を/u], ["お言葉に任せて", /交託.*領受邀請/u]]) {
        const wrong = listeningCard.options.indexOf(choice);
        await seed(page, [{ id: "dialogue-7", form: 0, result: "incorrect", selected: wrong }, { id: "transfer" }]);
        assert.match(await page.locator("[data-hy-feedback] .hy-practice-option-rationale").textContent(), reason);
      }
      await close(page);
      await page.evaluate(({ recordKey, runKey, first }) => {
        localStorage.removeItem(runKey);
        localStorage.setItem(recordKey, JSON.stringify({ cards: {
          "dialogue-7": { id: "missed", form: 0, level: 0, at: first - 86400000, result: "incorrect", due: "2027-01-03" },
        } }));
        window.HiyoriPractice.start({ lesson: 15, mode: "review" });
      }, { runKey, recordKey, first: first.getTime() });
      assert.equal(await page.locator("[data-hy-listening-recall]").count(), 1);
      assert.equal(await option(page, listeningCard.answer).count(), 0);
      assert.equal(await action(page, "reveal").isEnabled(), false);
      const privateScratch = "おことばにあまえて";
      await field(page).fill(privateScratch);
      assert.equal((await currentRecord(page, "dialogue-7")).id, "missed", "private reconstruction awards no credit");
      assert.equal(await action(page, "reveal").isEnabled(), false, "writing alone does not open audio scoring");
      assert.equal(await page.evaluate(text => JSON.stringify(localStorage).includes(text), privateScratch), false);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.HiyoriPractice);
      await page.evaluate(() => window.HiyoriPractice.start({ lesson: 15, mode: "review" }));
      assert.equal(await field(page).inputValue(), privateScratch);
      assert.equal(await option(page, listeningCard.answer).count(), 0);
      assert.equal(await action(page, "reveal").isEnabled(), false);
      await action(page, "play").click();
      const renderState = await page.waitForFunction(() => {
        const reveal = document.querySelector('[data-hy-action="reveal"]');
        const media = document.querySelector("#hy-practice audio");
        return !reveal.disabled ? "heard" : media.error ? "codec" : null;
      }, null, { timeout: 10000 }).then(handle => handle.jsonValue());
      if (renderState === "heard") {
        await action(page, "reveal").click();
        assert.match(await page.locator(".hy-practice-listening-draft").textContent(), /おことばにあまえて/u);
        assert.equal((await currentRecord(page, "dialogue-7")).id, "missed");
      } else {
        assert.equal(engine.name(), "webkit");
        await action(page, "text").click();
        await action(page, "reveal").click();
      }
      await option(page, listeningCard.answer).click();
      const final = await currentRecord(page, "dialogue-7");
      assert.equal(final.result, renderState === "heard" ? "correct" : "read");
      assert.equal(final.due, tomorrow);
      assert.equal(await page.evaluate(text => JSON.stringify(sessionStorage).includes(text), privateScratch), false);
      await context.close();
      console.log("PASS " + engine.name() + " distinct listening errors, private reconstruction and gated " + renderState + " completion");
    } finally { await browser.close(); }
  }
} finally { server.kill(); }
