import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { resolve, sep, extname } from "node:path";

const lessons = [13,14,15,16,17,18,19,20];
const initialCoverage = [8,22,9,10,5,8,8,12];
const extraCoverage = [8,11,0,0,10,8,8,12];
const fixtures = new Map();
const firstRevision = [];
const goals = new Set();
const raw = file => readFile(new URL(`../assets/${file}.js`,import.meta.url),"utf8");
for (const [index,lesson] of lessons.entries()) {
  const sandbox = {window:{},document:{title:`第 ${lesson} 課`}};
  const prefix = lesson === 13 ? "" : `ch${lesson}-`;
  runInNewContext(await raw(prefix+"data"),sandbox);
  if (lesson >= 18) runInNewContext(await raw(prefix+"quiz-data"),sandbox);
  runInNewContext(await raw("quiz-assessment"),sandbox);
  const {JPY5_DATA:data,JPY5QuizAssessment:overlay} = sandbox.window;
  const original = JSON.stringify(data);
  const items = [];
  for (const question of [...data.questions,...(data.noHintQuestions??[])]) {
    assert.equal(overlay.present({},question,lesson),question);
    assert.equal(overlay.present({assessmentVersion:999},question,lesson),question);
    const earlier = overlay.present({assessmentVersion:1},question,lesson);
    const revised = overlay.present({assessmentVersion:overlay.version},question,lesson);
    if (revised === question) continue;
    assert.equal(revised.answer,question.answer);
    assert.equal(revised.id,question.id);
    assert.equal(revised.pattern,question.pattern);
    assert.equal(revised.options.length,question.options.length);
    assert.equal(new Set(revised.options).size,4);
    assert.equal(revised.choiceFeedback.filter(Boolean).length,3);
    assert.ok(revised.explanation && /^[^\s]/u.test(revised.explanation));
    assert.ok(revised.options.every(option=>/[ぁ-んァ-ヴ]/u.test(option)));
    assert.ok(revised.options.every(option=>!revised.assessmentLine.includes(option)),`${lesson} ${question.id} embeds an answer`);
    if (earlier !== question) {
      firstRevision.push([lesson, earlier.id, earlier.prompt, earlier.assessmentLine, earlier.options, earlier.explanation, earlier.choiceFeedback, earlier.answer]);
      assert.equal(revised.assessmentVersion,1);
      const {assessmentVersion,...currentWording} = revised;
      assert.equal(JSON.stringify(currentWording),JSON.stringify(earlier),`${question.id} changed its revision 1 presentation`);
    } else {
      assert.equal(revised.assessmentVersion,2);
      assert.ok(question.kind === "meaning" || question.kind === "意思");
      assert.match(revised.reviewGoal,/^\p{Script=Han}{8,14}$/u);
      assert(!goals.has(revised.reviewGoal),`Repeated review goal: ${revised.reviewGoal}`);
      assert.ok(revised.assessmentLine.length > 6);
      goals.add(revised.reviewGoal);
    }
    if (revised.assessmentLine.includes("＿＿")) {
      assert.equal(revised.assessmentLine.split("＿＿").length,2);
      assert.ok(revised.options.every(option=>!/[。！？]$/u.test(option)));
    }
    items.push({question,revised});
  }
  assert.equal(items.filter(({revised})=>revised.assessmentVersion===1).length,initialCoverage[index],`Lesson ${lesson} first revision coverage`);
  assert.equal(items.filter(({revised})=>revised.assessmentVersion===2).length,extraCoverage[index],`Lesson ${lesson} meaning coverage`);
  assert.equal(JSON.stringify(data),original);
  fixtures.set(lesson,items);
}
assert.equal(firstRevision.length,82);
assert.equal(goals.size,57);
assert.equal(createHash("sha256").update(JSON.stringify(firstRevision)).digest("hex"),
  "553bce03b84349d532dfe39b8f2283d7e8119324f852de41c9438958a8c82b68", "The original 82 saved presentations must retain their literal content");

const types = {".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".mjs":"text/javascript"};
const root = process.cwd();
const server = createServer(async (req,res) => {
  const file=resolve(root,"."+new URL(req.url,"http://localhost").pathname);
  if (!file.startsWith(root+sep) || !types[extname(file)]) return res.writeHead(404).end();
  try { res.writeHead(200,{"Content-Type":types[extname(file)]}).end(await readFile(file)); }
  catch { res.end(); }
});
await new Promise(done=>server.listen(0,"127.0.0.1",done));
const base = `http://127.0.0.1:${server.address().port}`;
const plain = locator => locator.evaluateAll(nodes=>nodes.map(node=>{
  const copy=node.cloneNode(true);
  copy.querySelectorAll("rt, :scope > .hy-quiz-option-label").forEach(mark=>mark.remove());
  return copy.textContent;
}));

async function seed(page, {questionId, selected, lesson, version}) {
  await page.evaluate(({questionId,selected,lesson,version})=>{
    const question=window.JPY5_DATA.questions.find(item=>item.id===questionId);
    const prior=window.JPY5QuizProgress.create([question],"practice");
    if ([14,15,16].includes(lesson)) prior.optionBankVersion=2;
    if (version) prior.assessmentVersion=version;
    prior.answers[questionId]=selected;
    if(!window.JPY5QuizProgress.save(prior,{replace:true}))throw new Error("Could not create legacy draft");
  },{questionId,selected,lesson,version});
}

async function run(engine, mode, width) {
  const browser=await engine.launch();
  try {
    const context=await browser.newContext({viewport:{width,height:768},serviceWorkers:"block",reducedMotion:"reduce"});
    await context.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());
    const page=await context.newPage();
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const options=page.locator("#quiz-options button");
    const browserFixtures = lessons.flatMap(lesson => [1,2].flatMap(version => {
      const representative=fixtures.get(lesson).find(({revised})=>revised.assessmentVersion===version);
      return representative ? [{lesson,...representative}] : [];
    }));
    for(const {lesson,question,revised} of browserFixtures) {
      const oldVersion=revised.assessmentVersion===2?1:undefined;
      const url=base+`/chapter-${lesson}-quiz.html`;
      const wrong=(revised.answer+1)%revised.options.length;
      await page.goto(url);
      const legacyText=await page.evaluate(question=>question.options.map((_,index)=>{
        const fragment=document.createElement("template");
        fragment.innerHTML=window.JPY5GrammarText.choice(question,index);
        fragment.content.querySelectorAll("rt").forEach(mark=>mark.remove());
        return fragment.content.textContent;
      }),question);
      await page.evaluate(()=>JPY5.write("quiz.history",[]));
      await seed(page,{questionId:question.id,selected:wrong,lesson,version:oldVersion});
      await page.reload();
      await page.locator("#continue-quiz").click();
      assert.deepEqual(new Set(await plain(options)),new Set(legacyText));
      assert.equal(await page.locator('#quiz-options [data-answer="'+wrong+'"] .hy-quiz-option-label').textContent(),"你的答案");
      if (lesson===14) {
        const smallRuby=page.locator('#quiz-progress-text rt').first();
        if (await smallRuby.count()) {
          await page.evaluate(()=>{document.documentElement.dataset.theme="light";});
          const contrast=await smallRuby.evaluate(node=>{
            const luminance=rgb=>[...rgb.matchAll(/\d+(?:\.\d+)?/gu)].slice(0,3).map(c=>+c[0]/255)
              .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
              .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
            const fg=luminance(getComputedStyle(node).color);
            let parent=node.parentElement;
            while(parent && getComputedStyle(parent).backgroundColor==="rgba(0, 0, 0, 0)")parent=parent.parentElement;
            const bg=luminance(getComputedStyle(parent??document.documentElement).backgroundColor);
            return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
          });
          assert.ok(contrast>=4.5,`Legacy ruby contrast: ${contrast}`);
        }
      }
      await page.locator("#next-question").click();
      await page.locator("#quiz-result").waitFor();
      await page.evaluate(questionId=>JPY5.write("quiz.lastWrong",[questionId]),question.id);
      await page.locator("#new-quiz").click();
      await page.locator("#wrong-only").check();
      await page.locator(`[data-mode="${mode}"]`).click();
      await page.locator("#start-quiz").click();
      assert.match(await page.locator("#question-kind").textContent(),/App 自編/u);
      assert.equal(await page.locator("#quiz-progress-text [lang=ja]").count(),0);
      assert.match(await page.locator("#question-prompt").textContent(),new RegExp(revised.prompt.replace(/[.*+?^${}()|[\]\\]/gu,"\\$&"),"u"));
      if(revised.assessmentLine) assert.equal(await page.locator("#question-prompt [lang=ja]").textContent(),revised.assessmentLine);
      const order=await options.allTextContents();
      assert.deepEqual(new Set(order),new Set(revised.options));
      assert.equal(await options.locator("rt").count(),0);
      const active=()=>page.evaluate(()=>JPY5.read("quiz.activeRun",null));
      assert.equal((await active()).assessmentVersion,2);
      if(mode==="practice") {
        await page.locator("#quiz-runner .exercise-question-help summary").click();
        await page.locator("#quiz-runner .exercise-question-help p").waitFor();
      } else assert.equal(await page.locator("#quiz-runner .exercise-question-help").count(),0);
      await page.locator(`[data-answer="${wrong}"]`).click();
      await page.reload();
      await page.locator("#continue-quiz").click();
      assert.deepEqual(await plain(options),order);
      assert.equal((await active()).answers[question.id],wrong);
      if(mode==="practice")assert.equal(await page.locator("#answer-explanation .choice-nuance").textContent(),revised.choiceFeedback[wrong]);
      else assert.equal(await page.locator("#answer-explanation").textContent(),"");
      await page.locator("#next-question").click();
      await page.locator("#quiz-result").waitFor();
      assert.equal(await page.locator("#result-score").textContent(),"0 / 1");
      assert.equal(await page.locator("#result-details .choice-nuance").textContent(),revised.choiceFeedback[wrong]);
      if(question.id==="wotaishoni-meaning") {
        const note=page.locator('#result-details a[href*="grammar-wotaishoni"]');
        assert.match(await note.textContent(),/調查對象與設計受眾/u);
        await page.locator('#result-details summary').click();
        await note.click();
        await page.waitForURL('**/chapter-19-notes.html#ch19-grammar-wotaishoni');
        assert.deepEqual(await plain(page.locator('[data-grammar-id="wotaishoni"] [data-grammar-comparison] .example-jp')), [
          "高校生を対象に、進路について調査した。",
          "高校生向けに、進路ガイドを作った。",
        ]);
      }
      await page.goto(base+`/chapter-${lesson}-history.html`);
      const records=page.locator(".history-card");
      assert.equal(await records.count(),2);
      for(const [index,entry] of [revised,question].entries()) {
        await records.nth(index).locator("summary").click();
        const choices=index===0?entry.options:legacyText;
        assert.deepEqual(await plain(records.nth(index).locator(".history-answer > span")),[
          "你的答案："+choices[wrong],"正確答案："+choices[entry.answer],
        ]);
      }
      if (revised.assessmentVersion===1) {
        await page.goto(url);
        await seed(page,{questionId:question.id,selected:wrong,lesson,version:1});
        await page.reload();
        await page.locator("#continue-quiz").click();
        assert.equal((await active()).assessmentVersion,1);
        assert.deepEqual(new Set(await plain(options)),new Set(revised.options));
        assert.equal(await page.locator("#answer-explanation .choice-nuance").textContent(),revised.choiceFeedback[wrong]);
        await page.locator("#next-question").click();
        await page.locator("#quiz-result").waitFor();
        await page.goto(base+`/chapter-${lesson}-history.html`);
        const latest=page.locator(".history-card").first();
        await latest.locator("summary").click();
        assert.deepEqual(await plain(latest.locator(".history-answer > span")),[
          "你的答案："+revised.options[wrong],"正確答案："+revised.options[revised.answer],
        ]);
      }
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    assert.deepEqual(errors,[]);
    console.log(`${engine.name()} ${width}px: eight lessons preserve legacy/new drafts, choice order, scoring, feedback and history (${mode}).`);
  } finally { await browser.close(); }
}

try {
  const results=await Promise.allSettled([run(chromium,"practice",360),run(webkit,"exam",1280)]);
  for(const result of results)if(result.status==="rejected")throw result.reason;
  console.log("Verified 82 original variants and 57 new meaning scenarios against canonical IDs, answer indices, and the saved revision 1 baseline.");
} finally {
  server.closeAllConnections();
  await new Promise(done=>server.close(done));
}
