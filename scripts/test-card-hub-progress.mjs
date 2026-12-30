import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { chromium } from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: {...process.env, PORT:"0"}, stdio:["ignore","pipe","inherit"], windowsHide:true
});
const lines = createInterface({input:server.stdout});
try {
  let base;
  for await (const chunk of lines) {
    base = chunk.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert(base);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({serviceWorkers:"block"});
    await context.route("https://**/*", route => route.abort());
    const cards = await context.newPage();
    const hub = await context.newPage();
    const errors = [];
    for (const page of [cards, hub]) page.on("pageerror", error => errors.push(error.message));

    async function counts(lesson, expected, overall = null) {
      await hub.goto(base + "/chapter-" + lesson + ".html");
      for (const [module, count] of Object.entries(expected)) {
        const progress = await hub.locator('[data-progress="' + module + '"]').first().textContent();
        assert.equal(Number(progress.split("/")[0]), count, "L" + lesson + " " + module);
      }
      if (overall !== null) {
        assert.equal(await hub.locator('[data-progress="overall"]').first().textContent(), overall);
      }
    }

    for (let lesson = 13; lesson <= 20; lesson++) {
      await counts(lesson, {vocabulary:0, grammar:0}, "0%");
      for (const config of [
        {path:"vocabulary", key:"vocabulary.cards.v2", counter:"vocabulary", right:"#vocab-right", wrong:"#vocab-wrong", undo:"撤銷上次自評"},
        {path:"flashcards", key:"flashcards", counter:"grammar", right:"#mark-right", wrong:"#mark-wrong", undo:"撤銷上次評分"}
      ]) {
        await cards.goto(base + "/chapter-" + lesson + "-" + config.path + ".html");
        const undo = cards.getByRole("button", {name:config.undo});
        const right = cards.locator(config.right);
        const wrong = cards.locator(config.wrong);
        const results = () => cards.evaluate(key => Object.values(JPY5.read(key, {}).results), config.key);

        await right.click();
        await counts(lesson, {[config.counter]:1});
        await undo.click();
        assert.deepEqual(await results(), [null], "The live undo retains its sync tombstone");
        await counts(lesson, {vocabulary:0, grammar:0}, "0%");

        await right.click();
        await wrong.click();
        await right.click();
        await counts(lesson, {[config.counter]:3});
        await undo.click();
        assert.deepEqual((await results()).sort(), [null,"right","wrong"].sort());
        await counts(lesson, {[config.counter]:2});
        // Leave the other module's independent test starting at an empty hub.
        await cards.evaluate(key => JPY5.remove(key), config.key);
      }
      console.log("L" + lesson + " truthful hub progress for two actual rating and undo flows");
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
} finally { lines.close(); server.kill(); }
