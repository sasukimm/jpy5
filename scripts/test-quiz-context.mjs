import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { chromium, webkit } from "playwright";

const fixtures = {};
const readAsset = path => readFileSync(new URL("../assets/"+path, import.meta.url),"utf8");
const lessonDeck = {};
runInNewContext(readAsset("hiyori-deck.js"),{window:lessonDeck});
for (const lesson of [15,16]) {
  const window = {};
  runInNewContext(readAsset(`ch${lesson}-data.js`),{window});
  const initial = JSON.stringify(window.JPY5_DATA);
  runInNewContext(readAsset("quiz-context.js"),{window});
  const api = window.JPY5QuizContext;
  const questions = window.JPY5_DATA.questions;
  let updated = 0;
  for (const q of questions) {
    assert.equal(api.present(q,undefined),q);
    const revised = api.present(q,api.version);
    if (revised === q) continue;
    updated++;
    assert.equal(revised.id,q.id);
    assert.equal(revised.answer,q.answer);
    assert.equal(revised.options[q.answer],q.options[q.answer]);
    assert.equal(new Set(revised.options).size,4);
    assert.equal(revised.choiceFeedback.filter(Boolean).length,3);
    assert.ok(revised.contextHint && revised.explanation);
    assert.notEqual(revised.prompt,q.prompt);
    const card = lessonDeck.HiyoriDeck[lesson].cards.find(card=>card.quizId===q.id);
    assert.equal(card.optionLanguage,"ja");
    assert.equal(card.topic,undefined);
    assert.equal(JSON.stringify(card.options),JSON.stringify(revised.options));
    assert.equal(JSON.stringify(card.legacyContext.options),JSON.stringify(q.options));
    assert.equal(card.answer,q.answer);
  }
  assert.equal(updated,lesson===15?9:10);
  assert.equal(JSON.stringify(window.JPY5_DATA),initial);
  const rows=questions.filter(q=>q.id.endsWith("-context")&&q.kind==="context");
  fixtures[lesson]=Object.fromEntries(rows.map(q=>[q.id,{original:q,revised:api.present(q,1)}]));
}
console.log("Verified 19 versioned scenarios with unchanged source banks, correct choices and numeric indices.");

const root=process.cwd();
const types={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".mjs":"text/javascript"};
const server=createServer(async(request,response)=>{
  const path=resolve(root,"."+(new URL(request.url,"http://localhost").pathname==="/"?"/index.html":new URL(request.url,"http://localhost").pathname));
  if(!path.startsWith(root+sep))return response.writeHead(403).end();
  try{
    response.writeHead(200,{"Content-Type": types[extname(path)] || "application/octet-stream"});
    response.end(await readFile(path));
  }catch{response.end();}
});
await new Promise(done=>server.listen(0,"127.0.0.1",done));
const base=`http://127.0.0.1:${server.address().port}`;
const screenshots=process.argv.includes("--screenshots");
const output="test-results/rc1/language";
if(screenshots)await mkdir(output,{recursive:true});

const optionsWithoutAnnotations = options => options.evaluateAll(nodes => nodes.map(node => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll("rt, :scope > .hy-quiz-option-label").forEach(annotation => annotation.remove());
  return copy.textContent;
}));

async function verifyBadges(options, selected, correct) {
  const badges = await options.locator(":scope > .hy-quiz-option-label").evaluateAll(nodes => nodes.map(node => [
    Number(node.parentElement.dataset.answer), node.textContent, node.lang,
  ]));
  const expected = selected === correct
    ? [[correct, "你的答案・正解", "zh-Hant"]]
    : [[correct, "正解", "zh-Hant"], [selected, "你的答案", "zh-Hant"]];
  assert.deepEqual(badges.sort((a,b) => a[0]-b[0]), expected.sort((a,b) => a[0]-b[0]));
}

async function verifyHistoryAnswers(entry, question, selected) {
  assert.deepEqual(await optionsWithoutAnnotations(entry.locator(":scope > span")), [
    "你的答案：" + question.options[selected],
    "正確答案：" + question.options[question.answer],
  ]);
  assert.equal(await entry.locator(".hy-quiz-option-label").count(), 0);
}

async function verify(engine,mode,width){
  const browser=await engine.launch();
  try{
    const context=await browser.newContext({serviceWorkers:"block",viewport:{width,height:844},reducedMotion:"reduce"});
    await context.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());
    const page=await context.newPage();
    const issues=[];
    page.on("pageerror",error=>issues.push(error.message));
    for(const lesson of [15,16]){
      const all=fixtures[lesson];
      const chosen=all[lesson===15?"dakejanaku-context":"niyotte-context"];
      const legacy=chosen.original;
      const wrong=legacy.answer===0?1:0;
      const quizUrl=`${base}/chapter-${lesson}-quiz.html`;
      const historyUrl=`${base}/chapter-${lesson}-history.html`;
      const options=page.locator("#quiz-options button");
      await page.goto(quizUrl);
      await page.evaluate(({q,wrong,lesson})=>{
        const saved={
          version:1,id:`old-${lesson}`,mode:"practice",questionIds:[q.id],
          signatures:[JSON.stringify([q.id,q.pattern,q.prompt,q.options,q.answer])],
          index:0,answers:{[q.id]:wrong},startedAt:new Date().toISOString(),revision:1,
        };
        JPY5.write("quiz.activeRun",saved);
      },{q:legacy,wrong,lesson});
      await page.reload();
      await page.locator("#continue-quiz").click();
      assert.match(await page.locator("#question-prompt").innerText(),/自然/u);
      assert.deepEqual(await optionsWithoutAnnotations(options),Array.from(legacy.options));
      await verifyBadges(options,wrong,legacy.answer);
      assert.equal(await page.locator(`[data-answer="${wrong}"]`).evaluate(node=>node.classList.contains("wrong")),true);
      await page.locator("#next-question").click();
      await page.locator("#quiz-result").waitFor();
      assert.equal(await page.locator("#result-score").innerText(),"0 / 1");
      await page.goto(historyUrl);
      await page.locator(".history-card summary").click();
      const legacyHistory=page.locator(".history-answer");
      assert.match(await legacyHistory.locator("b").innerText(),/自然/u);
      await verifyHistoryAnswers(legacyHistory,legacy,wrong);
      assert.equal(await legacyHistory.locator(".choice-nuance").count(),0);
      assert.equal(await page.evaluate(()=>JPY5.read("quiz.history",[])[0].contextVersion),undefined);
      await page.evaluate(ids=>JPY5.write("quiz.lastWrong",ids),Object.keys(all));

      await page.goto(quizUrl);
      await page.locator("#wrong-only").check();
      await page.locator(`[data-mode="${mode}"]`).click();
      await page.locator("#start-quiz").click();
      const active=()=>page.evaluate(()=>JPY5.read("quiz.activeRun",null));
      const run=await active();
      assert.equal(run.contextVersion,1);
      assert.deepEqual(new Set(run.questionIds),new Set(Object.keys(all)));
      for(let position=0;position<run.questionIds.length;position++){
        const {original,revised}=all[run.questionIds[position]];
        const prompt=page.locator("#question-prompt");
        assert.equal(await prompt.textContent(),revised.prompt);
        assert.match(await page.locator("#quiz-progress-text").textContent(),/情境辨析/u);
        assert.equal(await page.locator("#quiz-progress-text [lang=ja]").count(),0);
        assert.equal(await options.locator("ruby").count(),0);
        const order=await options.allTextContents();
        assert.deepEqual(new Set(order),new Set(revised.options));
        if(mode==="exam")assert.equal(await page.locator(".exercise-question-guidance").isVisible(),false);
        else if(position===0){
          await page.locator(`[data-question-help="quiz:${original.id}"] summary`).click();
          assert.match(await page.locator(`[data-question-help="quiz:${original.id}"] p`).textContent(),new RegExp(revised.contextHint.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
        }
        if(position===0){
          await page.reload();
          await page.locator("#continue-quiz").click();
          assert.equal(await prompt.textContent(),revised.prompt);
          assert.deepEqual(await options.allTextContents(),order);
          assert.equal((await active()).contextVersion,1);
        }
        if(screenshots && original.id==="dakejanaku-context")await page.screenshot({path:`${output}/quiz-context-${engine.name()}-${width}.png`});
        const wrongIndex=original.answer===0?1:0;
        const answer=position===0?wrongIndex:original.answer;
        await page.locator(`[data-answer="${answer}"]`).click();
        if(mode==="practice"){
          assert.deepEqual(await optionsWithoutAnnotations(options),order);
          await verifyBadges(options,answer,original.answer);
          if(position===0){
            assert.equal(await page.locator("#answer-explanation .choice-nuance").textContent(),revised.choiceFeedback[answer]);
            assert.match(await page.locator("#answer-explanation").textContent(),/正確答案/u);
            await page.reload();
            await page.locator("#continue-quiz").click();
            assert.deepEqual(await optionsWithoutAnnotations(options),order);
            await verifyBadges(options,answer,original.answer);
          }
        }else{
          assert.deepEqual(await options.allTextContents(),order);
          assert.equal(await options.locator(".hy-quiz-option-label").count(),0);
          assert.equal(await page.locator(`#quiz-options [data-answer="${answer}"].selected`).count(),1);
        }
        assert.equal((await active()).answers[original.id],answer);
        await page.locator("#next-question").click();
      }
      await page.locator("#quiz-result").waitFor();
      assert.equal(await page.locator("#result-score").innerText(),`${run.questionIds.length-1} / ${run.questionIds.length}`);
      await page.goto(historyUrl);
      const history=page.locator(".history-card");
      assert.equal(await history.count(),2);
      await history.nth(0).locator("summary").click();
      assert.ok((await history.nth(0).textContent()).includes(all[run.questionIds[0]].revised.prompt));
      const { revised }=all[run.questionIds[0]];
      const wrongIndex=revised.answer===0?1:0;
      const currentHistory=history.nth(0).locator(".history-answer").first();
      await verifyHistoryAnswers(currentHistory,revised,wrongIndex);
      assert.equal(await currentHistory.locator(".choice-nuance").textContent(),revised.choiceFeedback[wrongIndex]);
      assert.equal(await page.evaluate(()=>JPY5.read("quiz.history",[])[0].contextVersion),1);
      await history.nth(1).locator("summary").click();
      assert.match(await history.nth(1).locator(".history-answer b").innerText(),/自然/u);
      await verifyHistoryAnswers(history.nth(1).locator(".history-answer"),legacy,wrong);

      await page.goto(quizUrl);
      const regular=await page.evaluate(()=>{
        const question=window.JPY5_DATA.questions.find(item=>item.kind==="meaning");
        const ordinaryRun=window.JPY5QuizProgress.create([question],"practice");
        ordinaryRun.contextVersion=window.JPY5QuizContext.version;
        ordinaryRun.optionBankVersion=2;
        if(!window.JPY5QuizProgress.save(ordinaryRun,{replace:true}))throw new Error("Could not seed a guided quiz question");
        return question;
      });
      await page.reload();
      await page.locator("#continue-quiz").click();
      const regularOrder=await optionsWithoutAnnotations(options);
      assert.deepEqual(new Set(regularOrder),new Set(regular.options));
      await page.locator(`[data-answer="${regular.answer}"]`).click();
      assert.deepEqual(await optionsWithoutAnnotations(options),regularOrder);
      await verifyBadges(options,regular.answer,regular.answer);
      await page.locator("#next-question").click();
      await page.locator("#quiz-result").waitFor();
      assert.equal(await page.locator("#result-score").innerText(),"1 / 1");
      await page.goto(historyUrl);
      const regularHistory=page.locator(".history-card").first();
      await regularHistory.locator("summary").click();
      await verifyHistoryAnswers(regularHistory.locator(".history-answer"),regular,regular.answer);
    }

    await page.goto(base+"/index.html");
    const match=fixtures[15]["dakejanaku-context"];
    const runKey="jpy5.chapter15.hiyori.activeRun";
    const item="quiz-dakejanaku-context";
    await page.evaluate(({runKey,item})=>{
      const run={lesson:15,mode:"review",id:"legacy-context-practice",index:0,entries:[{id:item,order:[0,1,2,3]}]};
      localStorage.setItem(runKey,JSON.stringify({review:run}));
    },{runKey,item});
    assert.equal(await page.evaluate(()=>HiyoriPractice.preview(15,"review").prompt),match.original.prompt);
    await page.evaluate(()=>HiyoriPractice.start({lesson:15,mode:"review"}));
    const dialog=page.locator("#hy-practice");
    assert.ok((await dialog.textContent()).includes(match.original.prompt));
    const legacyOptions=await dialog.locator("[data-hy-option] > span:last-child").allTextContents();
    assert.deepEqual(legacyOptions,Array.from(match.original.options));
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await page.evaluate(runKey=>{
      localStorage.removeItem(runKey);
      localStorage.setItem("jpy5.chapter15.quiz.lastWrong",JSON.stringify(["dakejanaku-context"]));
      localStorage.setItem("jpy5.chapter15.quiz.history","[]");
    },runKey);
    assert.equal(await page.evaluate(()=>HiyoriPractice.preview(15,"review").prompt),match.revised.prompt);
    assert.notEqual(await page.evaluate(()=>HiyoriPractice.preview(15,"review").target), "～だけじゃなく……も");
    await page.evaluate(()=>HiyoriPractice.start({lesson:15,mode:"review"}));
    const freshOptions=await dialog.locator("[data-hy-option] > span:last-child").allTextContents();
    assert.deepEqual(new Set(freshOptions),new Set(match.revised.options));
    assert.equal(await dialog.locator("[data-hy-option] ruby").count(),0);
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).review.contextVersion,runKey),1);
    assert.deepEqual(issues,[]);
    console.log(`${engine.name()} ${width}px: Lessons 15/16 ${mode} scenarios, legacy/new resume and history, ordinary quiz feedback, and Hiyori versioned resume passed.`);
  }finally{await browser.close();}
}

try{
  const outcomes=await Promise.allSettled([verify(chromium,"practice",1280),verify(webkit,"exam",390)]);
  for(const result of outcomes)if(result.status==="rejected")throw result.reason;
}finally{
  server.closeAllConnections();
  await new Promise(done=>server.close(done));
}
