const {patterns,questions,noHintQuestions=[]}=window.JPY5_DATA;
const grammarRuby=window.JPY5GrammarRuby;
const grammarText=window.JPY5GrammarText;
const allQuestions=[...questions,...noHintQuestions];
const quizProgress=window.JPY5QuizProgress;
const practicePattern=window.JPY5PatternPractice?.requestedPattern(patterns);
const storedSettings=JPY5.read("quiz.settings",{});
const savedSettings=storedSettings&&typeof storedSettings==="object"?storedSettings:{};
const validModes=new Set(["practice","exam","challenge"]);
let settings={mode:validModes.has(savedSettings.mode)?savedSettings.mode:"practice",selected:new Set((Array.isArray(savedSettings.selected)?savedSettings.selected:undefined)?.filter(id=>patterns.some(pattern=>pattern.id===id))||patterns.map(pattern=>pattern.id))};
let run=null;

const saveSettings=()=>JPY5.write("quiz.settings",{mode:settings.mode,selected:[...settings.selected],random:document.querySelector("#random-order")?.checked||false,wrongOnly:document.querySelector("#wrong-only")?.checked||false,starredOnly:document.querySelector("#starred-only")?.checked||false});
const reviewId=id=>allQuestions.some(question=>question.id===id)?id:id.replace(/-(1|2)$/,"-app-$1");
const starred=()=>[...new Set(quizProgress.list("quiz.starred").map(reviewId))];
const setStarred=value=>JPY5.write("quiz.starred",value);
const questionKindLabels={"意思":"意思","接續":"接續",meaning:"意思",formation:"接續",context:"情境",contrast:"辨析"};
const isChallenge=()=>settings.mode==="challenge";
const challengeDisplay=window.JPY5QuizChallenge;
const assessment=window.JPY5QuizAssessment;
function displayQuestion(question,attempt) {
  const base=challengeDisplay?.present(question,attempt.contextVersion)??question;
  return assessment?.present(attempt,base)??base;
}

let quizSelection;
function updateModeControls() {
  for (const button of document.querySelectorAll("[data-mode]")) {
    const selected = button.dataset.mode === settings.mode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
  document.querySelector("#guided-question-setup").hidden = isChallenge();
  document.querySelector("#challenge-mode-note").hidden = !isChallenge();
  quizSelection?.refresh();
}

function setup() {
  document.querySelector("#random-order").checked = Boolean(savedSettings.random);
  document.querySelector("#wrong-only").checked = Boolean(savedSettings.wrongOnly);
  document.querySelector("#starred-only").checked = Boolean(savedSettings.starredOnly);
  quizSelection = quizProgress.setupSelection({
    patterns, settings, saveSettings,
    count: () => buildQuestions(false).length,
    renderTitle: grammarRuby.render,
  });
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.onclick = () => {
      settings.mode = button.dataset.mode;
      updateModeControls();
      saveSettings();
    };
  }
  updateModeControls();
}
function buildQuestions(randomize = true){
  let pool=isChallenge()?noHintQuestions:questions.filter(question=>settings.selected.has(question.pattern));
  if(document.querySelector("#wrong-only").checked){
    const wrong=quizProgress.list("quiz.lastWrong").map(reviewId);
    pool=pool.filter(question=>wrong.includes(question.id));
  }
  if(document.querySelector("#starred-only").checked)pool=pool.filter(question=>starred().includes(question.id));
  if(randomize&&document.querySelector("#random-order").checked)pool=JPY5.shuffle(pool);
  return pool;
}

function start(customPool, { mode = settings.mode } = {}){
  const pool=customPool||buildQuestions();
  if(!pool.length){
    document.querySelector("#setup-message").textContent=isChallenge()?"這個篩選沒有無提示題目；可取消錯題／標記篩選後再試。":"這個篩選沒有題目，請選擇其他句型或重溫分類。";
    return;
  }
  const nextRun=quizProgress.create(pool,mode);
  assessment?.mark(nextRun);
  if(mode==="challenge"&&challengeDisplay)nextRun.contextVersion=challengeDisplay.version;
  if(!quizProgress.save(nextRun,{replace:true,ifEmpty:Boolean(practicePattern)}))return;
  run=nextRun;
  document.querySelector("#quiz-setup").hidden=true;
  document.querySelector("#quiz-result").hidden=true;
  document.querySelector("#quiz-runner").hidden=false;
  renderQuestion();
}

function renderQuestion(){quizSelection.showRun(run);
  const question=displayQuestion(run.questions[run.index],run),pattern=patterns.find(item=>item.id===question.pattern),challenge=run.mode==="challenge";
  run.answered=run.answers[question.id]!==undefined;
  document.querySelector("#quiz-progress-text").innerHTML=challenge?`${run.index+1} / ${run.questions.length} · 無提示情境辨析`:`${run.index+1} / ${run.questions.length} · ${question.assessment?"運用辨析":`<span lang="ja">${grammarRuby.render(pattern.title)}</span>`}`;
  document.querySelector("#quiz-progress-bar").style.width=`${(run.index+1)/run.questions.length*100}%`;
  document.querySelector("#question-kind").textContent=challenge?"App 延伸練習 · 無提示情境辨析":"應用程式文法練習 · "+(question.assessment?"情境運用（App 自編）":questionKindLabels[question.kind]||question.kind);
  document.querySelector("#question-prompt").innerHTML=grammarText.prompt(question,challenge?"":pattern.title);
  window.JPY5ExerciseHelp?.mountAfter(document.querySelector("#question-prompt"),run.mode === "exam" || (challenge && !run.answered) ? "" : question.assessment ? assessment.help(question) : window.JPY5ExerciseHelp.renderQuiz(question));
  const plainChoices=challenge&&question.reviewGoal;
  document.querySelector("#quiz-options").innerHTML=(question.assessment?window.JPY5QuizChoices.order(run,question):question.options.map((_,index)=>index)).map(index=>`<button data-answer="${index}" lang="${plainChoices?"ja":grammarText.choiceLanguage(question,index)}">${plainChoices?grammarRuby.escape(question.options[index]):grammarText.choice(question,index)}</button>`).join("");
  document.querySelectorAll("[data-answer]").forEach(button=>button.onclick=()=>choose(Number(button.dataset.answer)));
  document.querySelector("#answer-explanation").textContent="";
  document.querySelector("#next-question").textContent=run.index===run.questions.length-1?(challenge?"完成辨析 →":"完成測驗 →"):(challenge?"下一個情境 →":"下一題 →");
  document.querySelector("#next-question").disabled=!run.answered;
  updateStar();
  if(run.answered){
    if(run.mode!=="exam")showAnswer();
    else document.querySelectorAll("[data-answer]").forEach(button=>button.classList.toggle("selected",Number(button.dataset.answer)===run.answers[question.id]));
  }
}

function choose(answer){
  const question=run.questions[run.index];
  if(run.mode!=="exam"&&run.answered)return;
  run.answers[question.id]=answer;
  run.answered=true;if(!saveProgress())return;if(run.mode!=="exam")showAnswer();
  else{
    document.querySelectorAll("[data-answer]").forEach(button=>button.classList.toggle("selected",Number(button.dataset.answer)===answer));
    document.querySelector("#next-question").disabled=false;
  }
}

function showAnswer(){
  const question=displayQuestion(run.questions[run.index],run),selected=run.answers[question.id],pattern=patterns.find(item=>item.id===question.pattern),challenge=run.mode==="challenge";
  if (challenge) window.JPY5ExerciseHelp?.mountAfter(document.querySelector("#question-prompt"),window.JPY5ExerciseHelp.renderQuiz(question));
  const selectedNuance=challenge&&question.choiceFeedback?.[selected]?`<span class="choice-nuance"><strong>你所選項目的語氣：</strong>${grammarRuby.escape(question.choiceFeedback[selected])}</span>`:"";
  const target=challenge?`<span class="answer-target"><strong>這題重點：</strong><span lang="ja">${grammarRuby.render(pattern.title)}</span></span>`:"";
  quizProgress.showPracticeFeedback(question, selected, selectedNuance + target + (assessment?.detail(question,selected)??""));
}

function next(){
  if(run.answers[run.questions[run.index].id]===undefined)return;
  if(run.index<run.questions.length-1){run.index++;if(!saveProgress())return;renderQuestion();}
  else finish();
}

async function finish(){const completedRun=run;const saved=await quizProgress.complete(completedRun,()=>{
  const results=completedRun.questions.map(original=>{
    const question=displayQuestion(original,completedRun);
    return {questionId:question.id,question:{...question},selected:completedRun.answers[question.id],correct:completedRun.answers[question.id]===question.answer};
  });
  const score=results.filter(result=>result.correct).length,wrong=results.filter(result=>!result.correct).map(result=>result.questionId);
  JPY5.write("quiz.lastWrong",quizProgress.wrong(quizProgress.list("quiz.lastWrong").map(reviewId),results));
  const history=quizProgress.list("quiz.history");
  const attempt={id:completedRun.id,date:new Date().toISOString(),mode:completedRun.mode,score,total:results.length,results};
  JPY5.write("quiz.history",[attempt,...history].slice(0,100));
  if(!quizProgress.list("quiz.history").some(item=>item?.id===completedRun.id)||run!==completedRun)return;
  document.querySelector("#quiz-runner").hidden=true;
  document.querySelector("#quiz-result").hidden=false;
  document.querySelector("#result-score").textContent=`${score} / ${results.length}`;
  quizProgress.showResult({ run: completedRun, score, patterns, bank: completedRun.mode==="challenge"?noHintQuestions:questions, start: pool => start(pool, { mode: completedRun.mode }) });
  document.querySelector("#retry-wrong").hidden=!wrong.length;
  document.querySelector("#retry-wrong").onclick=()=>start(allQuestions.filter(question=>wrong.includes(question.id)), { mode: completedRun.mode });
  document.querySelector("#result-details").innerHTML=results.map(result=>{
    const question=result.question,pattern=patterns.find(item=>item.id===question.pattern);
    return `<details class="result-item"><summary>${result.correct?"✓":"✕"} ${grammarText.prompt(question,pattern?.title||"")}</summary><p>你的答案：${grammarText.answer(question,result.selected)}</p><p>正確答案：${grammarText.answer(question,question.answer)}</p><p>${grammarRuby.escape(question.explanation)}${assessment?.detail(question,result.selected)??""}</p>${completedRun.mode==="exam" && !question.assessment ? window.JPY5ExerciseHelp?.render(`quiz:${question.id}`) || "" : ""}</details>`;
  }).join("");
});if(saved)refreshResume();return saved;}

function updateStar(){
  const question=run.questions[run.index],list=starred();
  document.querySelector("#quiz-star").textContent=list.includes(question.id)?"★ 已標記":"☆ 標記";
}

document.querySelector("#start-quiz").onclick=()=>start();
document.querySelector("#next-question").onclick=next;
document.querySelector("#quit-quiz").onclick=()=>{document.querySelector("#quiz-runner").hidden=true;document.querySelector("#quiz-setup").hidden=false;refreshResume();};
document.querySelector("#new-quiz").onclick=()=>{document.querySelector("#quiz-result").hidden=true;document.querySelector("#quiz-setup").hidden=false;refreshResume();};
document.querySelector("#quiz-star").onclick=()=>{const id=run.questions[run.index].id,list=starred();setStarred(list.includes(id)?list.filter(item=>item!==id):[...list,id]);updateStar();};
setup();

function saveProgress(){if(quizProgress.save(run))return true;document.querySelector("#quiz-runner").hidden=true;document.querySelector("#quiz-setup").hidden=false;refreshResume();return false;}
const refreshResume=quizProgress.offer(allQuestions,["practice","exam","challenge"],saved=>{run=saved;if(!practicePattern){settings.mode=run.mode;updateModeControls();}document.querySelector("#quiz-setup").hidden=true;document.querySelector("#quiz-result").hidden=true;document.querySelector("#quiz-runner").hidden=false;renderQuestion();},practicePattern,start);
