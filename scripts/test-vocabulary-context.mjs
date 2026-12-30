import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { chromium, webkit } from "playwright";

const lessons = Array.from({length:8}, (_,index) => 13 + index);
const files = ["vocabulary-cues.js","vocabulary-recall.js","vocabulary-context-cues.js","vocabulary-context.js"];
const readAsset = name => readFileSync(new URL(`../assets/${name}`, import.meta.url), "utf8");
const promptText = form => form.before + "＿＿" + form.after;
const answerText = form => form.before + form.written + form.after;
const reports = {};
const nearMissFixtures = {
  13: [6, "ほうき", /吸い取る.*掃除機/u],
  14: [3, "チェックアウト", /退房.*チェックイン/u],
  15: [1, "電球", /總稱.*發光二極管.*LED電球/u],
  16: [23, "非難", /指責.*避難/u],
  17: [1, "自治体", /範圍較闊.*市町村.*47.*都道府県/u],
  18: [23, "避難", /安全地方.*非難/u],
  19: [1, "用事", /要辦.*幼児/u],
  20: [2, "稲刈り", /收割.*田植え/u],
};
let total = 0;
for (const lesson of lessons) {
  const window = {};
  const prefix = lesson === 13 ? "" : `ch${lesson}-`;
  const sources = [`${prefix}vocabulary-data.js`, ...(lesson === 17 ? ["ch17-vocabulary-audit.js"] : []), ...files];
  sources.forEach(file => runInNewContext(readAsset(file), {window}));
  const study = window.JPY5VocabularyContext;
  const items = window.JPY5_VOCABULARY.items;
  const cards = study.cardsFor(lesson,items);
  const [fixtureId, draft, expectedNote] = nearMissFixtures[lesson];
  assert.ok(cards.some(card => card.item.id === fixtureId));
  assert.match(study.nearMissFor(lesson, fixtureId, draft + "。"), expectedNote);
  assert.equal(study.nearMissFor(lesson, fixtureId, draft + "と別の語"), undefined);
  assert.equal(study.nearMissFor(lesson, fixtureId, cards.find(card => card.item.id === fixtureId).forms[0].written), undefined);
  if (lesson === 19) assert.equal(study.nearMissFor(lesson, 1, "ようじ"), undefined);
  assert.equal(cards.length, Object.keys(window.JPY5VocabularyContextCues[lesson]).length);
  assert.equal(cards.length, Object.keys(window.JPY5VocabularyCues[lesson]).length);
  assert.equal(cards[0].item.id, items[0].id);
  for (const card of cards) {
    assert.equal(new Set(card.forms.map(promptText)).size, 3, `Repeated cue for L${lesson} ${card.item.kana}`);
    for (const cue of card.forms) {
      const rendered = promptText(cue).normalize("NFKC");
      assert(!rendered.includes(cue.written.normalize("NFKC")), `L${lesson} rendered prompt repeats ${cue.written}`);
      assert.match(cue.kana, /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u);
      assert.ok(cue.written);
      assert.ok(cue.after.endsWith("。"));
    }
  }
  const records = {};
  for (const {item} of cards.slice(0,3)) records[item.id] = {due:"2027-01-02",form:0,result:"remembered"};
  records[cards[0].item.id].result = "again";
  assert.ok(study.selectRound(cards,records,"2027-01-01").every(row => !row.review && row.formIndex===0));
  const retry = study.selectRound(cards,records,"2027-01-02");
  assert.equal(retry[0].card.item.id,cards[0].item.id);
  assert.equal(retry[0].formIndex,1);
  assert.equal(retry[0].review,true);
  assert.equal(retry.filter(row => row.review).length,2);
  assert.equal(retry.filter(row => !row.review).length,1);
  if (lesson === 13) {
    for (const [id, draft, expected] of [[1,"絞るます",/絞ります／絞りました/u], [3,"口に出すました",/口に出します／口に出しました/u]]) {
      const card = cards.find(card => card.item.id === id);
      assert.match(study.formIssueFor(lesson, card.item, card.forms[0], draft), expected);
      assert.equal(study.formIssueFor(lesson, card.item, card.forms[0], draft.replace("ま"," ま")), "");
    }
    const towel = cards.find(card => card.item.id === 1);
    assert.match(study.formIssueFor(lesson, towel.item, towel.forms[0], "絞る"), /絞ってから/u);
    assert.match(study.formIssueFor(lesson, towel.item, towel.forms[0], "しぼる。"), /しぼってから/u);
    for (const draft of ["絞って", "しぼって", "水を切って", "搾る"]) {
      assert.equal(study.formIssueFor(lesson, towel.item, towel.forms[0], draft), "");
    }
    assert.equal(study.formIssueFor(lesson, towel.item, { ...towel.forms[0], written:"絞る", kana:"しぼる" }, "絞る"), "");
    const hypothetical = {id:999, kana:"みのがす", written:"見逃す", type:"動詞Ⅰ・他"};
    assert.match(study.formIssueFor(lesson, hypothetical, {kana:"みのがした",written:"見逃した",after:"。"}, "見逃すます"), /見逃します／見逃しました/u);
    assert.equal(study.formIssueFor(lesson, cards[0].item, cards[0].forms[0], "水をきります"), "");
  }
  if (lesson === 16) {
    const polite = cards.find(card => card.item.id === 4);
    assert.match(study.formIssueFor(lesson, polite.item, polite.forms[0], "従うました"), /従います／従いました/u);
  }
  assert.equal(new Set(retry.map(row => row.card.item.kana.normalize("NFKC"))).size, retry.length);
  assert(study.selectRound(cards, records, "2027-01-02", [cards[0].item, cards[1].item])
    .every(row => row.card.item.id !== cards[0].item.id && row.card.item.id !== cards[1].item.id));
  assert.equal(study.selectRound([cards[0]], {}, "2027-01-01", [cards[0].item]).length, 0);
  const exposedReview = study.selectRound([cards[0]], {}, "2027-01-01", [cards[0].item], true)[0];
  assert.equal(exposedReview.aid, "seen");
  assert.equal(exposedReview.formIndex, 1);
  const firstSuccess = study.nextRecord(null, 0, "remembered", "independent", new Date(2027, 0, 1));
  const secondSuccess = study.nextRecord(firstSuccess, 1, "remembered", "independent", new Date(2027, 0, 2));
  assert.equal(firstSuccess.due, "2027-01-02");
  assert.equal(secondSuccess.due, "2027-01-05");
  assert.equal(secondSuccess.attempts, 2);
  const aided = study.nextRecord(secondSuccess, 2, "remembered", "hint", new Date(2027, 0, 5));
  assert.equal(aided.streak, 0);
  assert.equal(aided.due, "2027-01-06");
  reports[lesson] = cards;
  total += cards.length;
}
assert.equal(total,80);
assert.match(promptText(reports[13].find(card => card.item.id === 3).forms[0]), /黙っているつもりだったのに.*つい/u);
for (const form of reports[15][0].forms) {
  assert.match(promptText(form), /発光ダイオード/u);
  assert.doesNotMatch(promptText(form), /LED|エルイーディー/u);
  assert.equal(form.written, "LED電球");
}
console.log("Verified 80 curated words with 240 distinct contextual prompts across eight lessons.");

const types = {".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css", ".json":"application/json"};
const root = process.cwd();
const server = createServer(async (request,response) => {
  const path = resolve(root, "." + new URL(request.url, "http://localhost").pathname);
  if (!path.startsWith(root + sep)) return response.writeHead(403).end();
  try {
    const bytes = await readFile(path);
    response.writeHead(200, {"Content-Type": types[extname(path)] || "application/octet-stream"});
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const screenshots = process.argv.includes("--screenshots");
const evidence = "test-results/rc1/language";
if (screenshots) await mkdir(evidence,{recursive:true});

async function verify(engine, width, height) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({serviceWorkers:"block", viewport:{width,height}, timezoneId:"Asia/Hong_Kong", hasTouch:width<=360});
    await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
    await context.addInitScript(() => {
      localStorage.removeItem("jpy5-sync-local-owner");
      const OriginalDate = Date;
      window.vctxTestingTime = OriginalDate.parse("2027-01-01T15:55:00Z");
      window.Date = class extends OriginalDate {
        constructor(...values) { super(...(values.length ? values : [window.vctxTestingTime])); }
        static now() { return window.vctxTestingTime; }
      };
    });
    const page = await context.newPage();
    await page.bringToFront();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const original = lesson => base + "/chapter-" + lesson + "-vocabulary.html";
    const dialog = page.locator("#hy-vocab-context");
    const launch = page.locator("[data-vocab-context-start]");
    const prompt = dialog.locator("[data-vctx-prompt]");
    const draft = dialog.locator("[data-vctx-draft]");
    const reveal = dialog.getByRole("button", {name:"核對用法"});
    const close = () => dialog.getByRole("button", {name:"返回生字卡"}).first().click();
    const remember = dialog.getByRole("button", {name:"我想到了"});
    const read = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);

    for (const lesson of (width === 320 ? [16,17,19] : lessons)) {
      const recordsKey = "hiyori.vocab-context.v1." + lesson + ".guest";
      const standardKey = "jpy5.chapter" + lesson + ".vocabulary.cards.v2";
      await page.goto(original(lesson));
      const mainSnapshot = await page.evaluate(key => localStorage.getItem(key), standardKey);
      const shown = reports[lesson][0], first = reports[lesson][1];
      assert.equal(await page.locator("#vocab-card-front .hy-vocab-cue").textContent(),
        shown.forms[0].before + shown.forms[0].kana + shown.forms[0].after);
      const launchBox = await launch.boundingBox();
      assert(launchBox && launchBox.y >= 0 && launchBox.y + launchBox.height <= height);
      assert(await page.locator(".book-secondary-nav").evaluate(node => node.scrollWidth <= node.clientWidth));
      await launch.click();
      await dialog.waitFor({state:"visible"});
      assert.match(await dialog.innerText(), /進度只存本機/u);
      assert.equal(await prompt.textContent(), promptText(first.forms[0]));
      assert(!shown.forms.map(promptText).includes(await prompt.textContent()), "The just-viewed word is excluded");
      assert.equal(await dialog.locator("[data-vctx-answer]").count(), 0);
      await draft.fill(lesson === 13 ? "入るます" : "輸入只留在這個輸入框");
      if (screenshots && lesson === 16) await page.screenshot({path:evidence + "/vocabulary-context-" + engine.name() + "-" + width + "-prompt.png"});
      await draft.dispatchEvent("keydown", {key:"Enter", isComposing:true});
      assert.equal(await dialog.locator("[data-vctx-answer]").count(), 0);
      await draft.press("Enter");
      assert.equal(await dialog.locator("[data-vctx-form]").textContent(), answerText(first.forms[0]));
      assert.equal(await dialog.locator("[data-vctx-support]").textContent(), "未用提示 · 按回想結果自評");
      if (lesson === 13) {
        assert.match(await dialog.locator("[data-vctx-recalled]").textContent(), /入るます/u);
        assert.match(await dialog.locator("[data-vctx-comparison]").textContent(), /活用要改.*入ります.*入りました.*入社する/u);
        assert(await remember.isHidden());
        await dialog.locator('[data-vctx-action="remembered"]').evaluate(button => button.click());
        assert.equal(await read(recordsKey), null, "Known invalid inflection cannot become successful by dispatching a click");
      } else {
        assert.match(await dialog.locator("[data-vctx-recalled]").textContent(), /只留在這個輸入框/u);
      }
      const changeCue = dialog.getByRole("button", {name:"換句再試"});
      for (const action of [remember, changeCue, dialog.getByRole("button", {name:"還要再練"})]) {
        if (action === remember && lesson === 13) continue;
        const box = await action.boundingBox();
        assert(box.y >= 0 && box.y + box.height <= height, "Ratings stay in reach at " + width + "×" + height);
      }
      await changeCue.click();
      assert.equal(await draft.inputValue(), "");
      assert.equal(await prompt.textContent(), promptText(first.forms[1]));
      await reveal.click();
      assert.equal(await dialog.locator("[data-vctx-support]").textContent(), "揭曉後再試 · 按回想結果自評");
      await dialog.getByRole("button", {name:"還要再練"}).click();
      const saved = await read(recordsKey);
      assert.deepEqual(saved, {[first.item.id]: {due:"2027-01-02", form:1, result:"again",
        aid:"retry", lastDay:"2027-01-01", streak:0, attempts:1}});
      assert.equal(await page.evaluate(key => localStorage.getItem(key), standardKey), mainSnapshot);
      assert(!await page.evaluate(() => Object.keys(localStorage).some(key => localStorage.getItem(key)?.includes("只留在這個輸入框"))));

      await close();
      await launch.click();
      assert.match(await dialog.locator(".hy-vctx-step").textContent(), /^本輪 1 \/ 3.*今日已自評 1 題/u);
      assert.deepEqual(await read(recordsKey), saved, "Opening a new round preserves today's completed item");
      await close();
      await page.evaluate(() => { window.vctxTestingTime = Date.parse("2027-01-01T16:06:00Z"); });
      await page.locator("[data-card-settings]").click();
      await page.locator("#book-card-settings").getByRole("button",{name:"開始情境回想"}).click();
      await dialog.waitFor({state:"visible"});
      assert.match(await dialog.locator(".hy-vctx-step").textContent(), /到期 · 換句重溫/u);
      assert.equal(await prompt.textContent(), promptText(first.forms[2]));
      await dialog.locator(".hy-vctx-hint summary").click();
      await dialog.locator(".hy-vctx-hint summary").click();
      await reveal.click();
      assert.equal(await dialog.locator("[data-vctx-form]").textContent(), answerText(first.forms[2]));
      assert.equal(await dialog.locator("[data-vctx-support]").textContent(), "用了提示 · 按回想結果自評");
      await remember.click();
      for (let index = 1; index < 3; index++) {
        await reveal.click();
        await remember.click();
      }
      assert.equal(await dialog.locator("[data-vctx-complete]").textContent(), "這輪完成");
      assert.match(await dialog.innerText(), /自評想起 3 \/ 3 題：獨立想起 2 題，借助提示或重溫後想起 1 題/u);
      assert.match(await dialog.innerText(), /下次換句重溫 · 明天/u);
      if (screenshots && lesson === 19) await page.screenshot({path:evidence + "/vocabulary-context-" + engine.name() + "-" + width + "-summary.png"});

      if (lesson === 19) {
        await close();
        await launch.click();
        await draft.fill("登入前未完成的回答");
        await page.evaluate(() => {
          localStorage.setItem("jpy5-sync-local-owner", "account:test-vctx");
          dispatchEvent(new Event("hy:owner"));
        });
        assert(await dialog.isHidden());
        assert.equal(await dialog.locator("[data-vctx-draft]").count(), 0);
        await launch.click();
        assert.equal(await prompt.textContent(), promptText(first.forms[0]));
        await reveal.click();
        await remember.click();
        const key = "hiyori.vocab-context.v1.19.account%3Atest-vctx";
        const account = await read(key);
        assert.equal(account[first.item.id].due, "2027-01-03");
        assert.equal(account[first.item.id].aid, "independent");
        await page.evaluate(() => {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key.startsWith("hiyori.vocab-context.v1.")) throw new DOMException("Full", "QuotaExceededError");
            return original.call(this, key, value);
          };
        });
        for (let index = 0; index < 2; index++) {
          await reveal.click();
          await remember.click();
        }
        assert.match(await dialog.getByRole("status").textContent(), /未能儲存/u);
        assert.deepEqual(await read(key), account);
      }
    }

    // A direct entry in a fresh tab can recall the first word without displaying its card.
    const direct = await context.newPage();
    const directDialog = direct.locator("#hy-vocab-context");
    await direct.goto(original(13) + "?practice=context");
    await directDialog.waitFor({state:"visible"});
    assert.match(await directDialog.locator("[data-vctx-prompt]").textContent(), /ぬれたタオルを/u);
    await directDialog.locator("[data-vctx-draft]").fill("絞る");
    await directDialog.getByRole("button", {name:"核對用法"}).click();
    assert.match(await directDialog.locator("[data-vctx-comparison]").textContent(), /活用要改.*絞ってから/u);
    assert(await directDialog.getByRole("button", {name:"我想到了"}).isHidden());
    await directDialog.getByRole("button", {name:"返回生字卡"}).first().click();
    await direct.goto(original(17) + "?practice=context");
    await directDialog.waitFor({state:"visible"});
    assert(await direct.locator("#vocab-card").isHidden());
    assert.equal(await directDialog.locator("[data-vctx-prompt]").textContent(), promptText(reports[17][0].forms[0]));
    await directDialog.locator("[data-vctx-draft]").fill("自治体");
    await directDialog.getByRole("button", {name:"核對用法"}).click();
    assert.match(await directDialog.locator("[data-vctx-comparison]").textContent(), nearMissFixtures[17][2]);
    await directDialog.getByRole("button", {name:"返回生字卡"}).first().click();
    await direct.locator("#vocab-card").waitFor({state:"visible"});
    await direct.waitForURL(original(17));
    assert.equal(new URL(direct.url()).search, "");

    // If the only due item was just shown, offer transparent warm-up instead of an independent result.
    await direct.evaluate(({lesson, ids}) => {
      localStorage.removeItem("jpy5-sync-local-owner");
      localStorage.setItem("hiyori.vocab-context.v1." + lesson + ".guest", JSON.stringify(Object.fromEntries(
        ids.slice(1).map(id => [id, {due:"2027-02-01", form:0, result:"remembered"}])
      )));
    }, {lesson:17, ids:reports[17].map(card => card.item.id)});
    await direct.locator("[data-vocab-context-start]").click();
    assert.equal(await directDialog.locator("[data-vctx-complete]").textContent(), "先留一點時間再回想");
    assert.equal(await directDialog.locator("[data-vctx-prompt]").count(), 0);
    await directDialog.getByRole("button", {name:"換句重溫剛看過的詞"}).click();
    assert.equal(await directDialog.locator("[data-vctx-prompt]").textContent(), promptText(reports[17][0].forms[1]));
    await directDialog.getByRole("button", {name:"核對用法"}).click();
    assert.equal(await directDialog.locator("[data-vctx-support]").textContent(), "剛看過詞卡 · 按回想結果自評");
    await directDialog.getByRole("button", {name:"我想到了"}).click();
    assert.match(await directDialog.innerText(), /獨立想起 0 題/u);

    assert.deepEqual(errors, []);
    console.log(engine.name() + " " + width + "×" + height +
      ": excludes visible words, separates hint/retry, tests day boundary, direct entry, depleted bank and isolated history.");
  } finally { await browser.close(); }
}

try {
  await verify(chromium,360,780);
  await verify(webkit,360,780);
  await verify(webkit,320,568);
  await verify(chromium,1280,900);
  await verify(webkit,1280,900);
} finally {
  server.closeAllConnections();
  await new Promise(done=>server.close(done));
}
