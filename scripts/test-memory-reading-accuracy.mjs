import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { chromium, webkit } from "playwright";

const window = {};
runInNewContext(await readFile("assets/reading-ruby.js","utf8"),{window});
const segmented = (word,reading,explicit) => JSON.parse(JSON.stringify(window.JPY5ReadingRuby.segment(word,reading,explicit)));
assert.deepEqual(segmented("何に","なにに"), [["何","なに"],["に"]]);
assert.deepEqual(segmented("何と何","なにとなに"), [["何","なに"],["と"],["何","なに"]]);
assert.deepEqual(segmented("問いかける","といかける"), [["問","と"],["いかける"]]);
assert.deepEqual(segmented("6回","ろっかい"), [["6回","ろっかい"]]);
assert.deepEqual(segmented("聞き分け","ききわけ"), [["聞","き"],["き"],["分","わ"],["け"]]);
assert.deepEqual(segmented("聞き方","きききかた"), [["聞き方","きききかた"]]);
assert.deepEqual(segmented("小人","しょうにん",[["小人","こども"]]), [["小人","こども"]]);

const root = process.cwd();
const types = {".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css", ".json":"application/json"};
const server = createServer(async (request,response) => {
  const path = resolve(root, "." + new URL(request.url, "http://localhost").pathname);
  if (!path.startsWith(root + sep)) return response.writeHead(403).end();
  try {
    const bytes = await readFile(path);
    response.writeHead(200, {"Content-Type": types[extname(path)] || "application/octet-stream"});
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0,"127.0.0.1",done));
const base = `http://127.0.0.1:${server.address().port}`;
const shots = process.argv.includes("--screenshots");
const evidence = process.env.JPY5_MEMORY_SCREENSHOTS || "test-results/rc1/language";
if (shots) await mkdir(evidence,{recursive:true});

async function check(engine, width, height) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width,height},reducedMotion:"reduce"});
    await context.route("**/*", route => route.request().url().startsWith(base+"/") ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    let clozeCount = 0;
    for (let lesson=13; lesson<=20; lesson++) {
      await page.goto(`${base}/chapter-${lesson}-flashcards.html`);
      await page.locator('[data-deck="examples"]').click();
      const cards = await page.evaluate(() => examples.map(card => {
        const read = markup => {
          const box=document.createElement("div");
          box.innerHTML=markup;
          box.querySelectorAll("rt").forEach(node=>node.remove());
          box.querySelectorAll("br").forEach(node=>node.replaceWith("\n"));
          return box;
        };
        const original=read(card.annotated);
        const gap=read(card.cloze);
        const marks=[...original.querySelectorAll("mark.grammar-target")];
        return {
          id:card.id,jp:card.jp,base:original.textContent,gap:gap.textContent,target:card.label,
          blanks:gap.querySelectorAll("[data-grammar-blank]").length,
          marked:marks.map(mark=>mark.textContent).join(""),
          remainingHighlight: gap.querySelectorAll("mark.grammar-target").length,
        };
      }));
      for (const card of cards) {
        assert.equal(card.base,card.jp,card.id);
        assert.ok(card.blanks && card.gap !== card.base,card.id);
        assert.equal(card.remainingHighlight,0);
      }
      clozeCount += cards.length;
      const first = cards[0];
      const flashcard = page.locator("#flashcard");
      const front = page.locator("#card-front");
      const back = page.locator("#card-back");
      const kicker = page.locator("#card-kicker");
      const markRight = page.locator("#mark-right");
      const undo = page.getByRole("button", { name: "撤銷上次評分" });
      const checkThumbZone = async () => assert(await markRight.evaluate(button => {
        const card = document.querySelector("#flashcard").getBoundingClientRect();
        const toolbar = button.closest(".book-card-toolbar").getBoundingClientRect();
        const control = button.getBoundingClientRect();
        const targetTop = Math.min(card.bottom, innerHeight - toolbar.height);
        return control.height >= 44 && control.top >= 0 && control.bottom <= innerHeight + 1
          && Math.abs(toolbar.top - targetTop) <= 1
          && button.contains(document.elementFromPoint(control.x + control.width / 2, control.y + control.height / 2));
      }), "The rating control stays reachable immediately below the card or in the sticky bottom row");
      assert(await page.locator(".book-deck-selector").evaluate(row => {
        const deck = row.querySelector("[data-deck]").getBoundingClientRect();
        const settings = row.querySelector("[data-card-settings]").getBoundingClientRect();
        return deck.top < settings.bottom && settings.top < deck.bottom;
      }), "Settings and deck should share one row");
      assert.match(await page.locator("footer").innerText(), /登入後可跨裝置同步/);
      assert.equal(await kicker.textContent(),`1/${cards.length}`);
      assert.equal(await front.locator("[data-grammar-blank]").count(), first.blanks);
      assert.equal(await back.textContent(),"");
      const help = page.locator(`[data-question-help="flashcard:${first.id}"]`);
      assert.equal(await help.getByText("中文提示",{exact:true}).count(),1);
      assert.equal(await help.getAttribute("open"),null);
      if (shots && lesson===19) await page.screenshot({path:`${evidence}/memory-card-${engine.name()}-${width}-front.png`});
      await flashcard.evaluate(node => node.focus({ preventScroll: true }));
      await checkThumbZone();
      if (lesson === 15) {
        assert(await front.locator("h2").evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
        if (shots) await page.screenshot({path:`${evidence}/memory-card-${engine.name()}-${width}-ready.png`});
      }
      await page.keyboard.press("Space");
      assert.equal(await flashcard.getAttribute("aria-expanded"),"true");
      await checkThumbZone();
      const revealed = await back.locator(".card-retained-block h2").evaluate(node=>{
        const copy=node.cloneNode(true);copy.querySelectorAll("rt").forEach(part=>part.remove());copy.querySelectorAll("br").forEach(part=>part.replaceWith("\n"));return copy.textContent;
      });
      assert.equal(revealed,first.jp);
      assert.equal(await back.locator(".contrast-note").count(),1);
      assert(await back.evaluate(node => node.scrollHeight <= node.clientHeight + 1), "No hidden answer overflow");
      if (lesson === 15 && width <= 390) {
        assert(await back.locator(".card-retained-block mark.grammar-target").evaluateAll(marks =>
          marks.every(mark => mark.getClientRects().length === 1)
        ));
        assert.equal(await back.locator(".grammar-card-answer-unit").first().innerText(), "という。");
      }
      if (shots && lesson===19) await page.screenshot({path:`${evidence}/memory-card-${engine.name()}-${width}-back.png`});
      if (shots && lesson===15) await page.screenshot({path:`${evidence}/memory-card-${engine.name()}-${width}-revealed.png`});
      await markRight.click();
      const key=`jpy5.chapter${lesson}.flashcards`;
      const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
      assert.deepEqual((await saved()).results, { [first.id]: "right" });
      assert.equal(await kicker.textContent(),`2/${cards.length}`);
      assert.equal(await page.locator(":focus").getAttribute("id"), "flashcard");
      await checkThumbZone();
      await page.keyboard.press("Space");
      assert.equal(await flashcard.getAttribute("aria-expanded"),"true");
      assert.deepEqual((await saved()).results, { [first.id]: "right" });
      await checkThumbZone();
      await undo.click();
      assert.equal(await kicker.textContent(), `1/${cards.length}`);
      assert.equal(await flashcard.getAttribute("aria-expanded"),"false");
      assert.deepEqual((await saved()).results, { [first.id]: null });
      assert.match(await page.locator("#fc-stats").innerText(), /^已練 0 /);
      await flashcard.click();
      await markRight.click();
      await page.reload();
      assert.equal(await kicker.textContent(),`2/${cards.length}`);
      await page.locator("[data-card-settings]").click();
      await page.locator("#book-card-settings").locator('[data-direction="zh"]').click();
      await page.locator("#book-card-settings").getByRole("button",{name:"完成"}).click();
      assert.equal(await front.locator("[data-grammar-blank]").count(),0);
      assert.equal(await kicker.textContent(),`2/${cards.length}`);
      if (lesson === 15) {
        const settings = page.locator("#book-card-settings");
        const changeSettings = async selector => {
          await page.locator("[data-card-settings]").click();
          await settings.locator(selector).click();
          await settings.getByRole("button", { name: "完成" }).click();
        };
        await page.locator("#mark-wrong").click();
        await page.locator("#mark-wrong").click();
        await changeSettings('[data-filter="wrong"]');
        assert.equal(await kicker.textContent(), "1/2");
        const nextPrompt = await front.innerText();
        await markRight.click();
        assert.equal(await kicker.textContent(), "1/1");
        assert.notEqual(await front.innerText(), nextPrompt);
        await undo.click();
        assert.equal(await front.innerText(), nextPrompt);
        assert.equal((await saved()).results[cards[1].id], "wrong");
        await markRight.click();
        await markRight.click();
        assert(await page.locator("#next-card").isDisabled());
        assert.equal(await flashcard.getAttribute("disabled"), "");
        await undo.click();
        assert.equal(await kicker.textContent(), "1/1");
        await markRight.click();
        await page.getByRole("button", { name: "查看全部卡片" }).click();
        assert.equal(await kicker.textContent(), `1/${cards.length}`);
        assert.deepEqual((await saved()).results, Object.fromEntries(cards.slice(0, 3).map(card => [card.id, "right"])));
        await page.locator('[data-deck="summary"]').click();
        assert.match(await page.locator("#fc-stats").innerText(), /^已練 0 \/ /);
      }

      await page.goto(`${base}/chapter-${lesson}-reading.html`);
      const count = await page.locator(".translation-original ruby").count();
      assert.ok(count > 10, `Missing reading ruby for Lesson ${lesson}`);
      const zero = await page.locator(".translation-original ruby rt").evaluateAll(nodes=>nodes.filter(node=>!node.textContent.trim()).length);
      assert.equal(zero,0,`Empty reading in Lesson ${lesson}`);
      const passages = await page.locator("[data-reading-paragraph] .translation-original").evaluateAll(nodes=>nodes.map(node=>{
        const copy=node.cloneNode(true);copy.querySelectorAll("rt,rp").forEach(part=>part.remove());return copy.textContent.trim();
      }));
      const canonical = await page.evaluate(()=>window.JPY5_READING.paragraphs.map(row=>row.jp.trim()));
      assert.deepEqual(passages,canonical,`Displayed base text changed for Lesson ${lesson}`);
      if (lesson===18) {
        const target = page.locator('[data-reading-paragraph="3"] ruby').filter({hasText:/^何なに$/u});
        assert.equal(await target.count(),1,"expected 何（なに） in the third paragraph");
        if (shots) {
          await target.scrollIntoViewIfNeeded();
          await page.screenshot({path:`${evidence}/reading-ruby-${engine.name()}-${width}-lesson18.png`});
        }
      }
      if (lesson===17) {
        for(const [term,kana] of [["八角形","はっかくけい"],["新暦","しんれき"],["旧暦","きゅうれき"],["人心","じんしん"],["役人","やくにん"]]) {
          const target = page.locator(".translation-original ruby").filter({hasText:new RegExp(`^${term}${kana}$`,"u")});
          assert.ok(await target.count(),`Missing whole-word annotation for ${term}`);
        }
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
    }
    assert.equal(clozeCount,302);
    assert.deepEqual(errors,[]);
    console.log(`${engine.name()} ${width}×${height} verified all eight readings, 302 cloze formats, stable controls, flip/rate/Space, undo and wrong-only recovery.`);
  } finally{await browser.close();}
}

try {
  const outcomes=await Promise.allSettled([check(chromium,1440,900),check(chromium,390,844),check(webkit,320,568)]);
  for(const result of outcomes)if(result.status==="rejected")throw result.reason;
} finally {
  server.closeAllConnections();
  await new Promise(done=>server.close(done));
}
