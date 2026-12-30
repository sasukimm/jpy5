const { patterns, questions } = window.JPY5_DATA;
const grammarRuby = window.JPY5GrammarRuby;
const grammarText=window.JPY5GrammarText;
const quizProgress=window.JPY5QuizProgress;
const practicePattern=window.JPY5PatternPractice?.requestedPattern(patterns);
const assessment=window.JPY5QuizAssessment;
const quizContext=window.JPY5QuizContext;
function presentedQuestion(question, activeRun=run) {
  const base=quizContext.present(question,activeRun.contextVersion);
  return assessment?.present(activeRun,base)??base;
}
const questionHelp=question=>question.contextHint ? quizContext.help(question, window.JPY5ExerciseHelp, grammarRuby.escape) : window.JPY5ExerciseHelp?.renderQuiz(question);
const selectedFeedback=(question,selected)=>question.contextHint && question.choiceFeedback[selected]
  ? `<span class="choice-nuance">${grammarRuby.escape(question.choiceFeedback[selected])}</span>` : "";
const storedSettings=JPY5.read("quiz.settings",{});
const savedSettings=storedSettings&&typeof storedSettings==="object"?storedSettings:{};
let settings={mode:["practice","exam"].includes(savedSettings.mode)?savedSettings.mode:"practice",selected:new Set((Array.isArray(savedSettings.selected)?savedSettings.selected:undefined)?.filter(id=>patterns.some(p=>p.id===id))||patterns.map(p=>p.id))}; let run=null;
const saveSettings=()=>JPY5.write("quiz.settings",{mode:settings.mode,selected:[...settings.selected],random:document.querySelector("#random-order")?.checked||false,wrongOnly:document.querySelector("#wrong-only")?.checked||false,starredOnly:document.querySelector("#starred-only")?.checked||false});
const starred=()=>quizProgress.list("quiz.starred"); const setStarred=v=>JPY5.write("quiz.starred",v);
let quizSelection;
function updateModeControls() {
  for (const button of document.querySelectorAll("[data-mode]")) {
    const selected = button.dataset.mode === settings.mode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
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
function buildQuestions(randomize = true){let pool=questions.filter(q=>settings.selected.has(q.pattern));if(document.querySelector("#wrong-only").checked){const wrong=quizProgress.list("quiz.lastWrong");pool=pool.filter(q=>wrong.includes(q.id));}if(document.querySelector("#starred-only").checked)pool=pool.filter(q=>starred().includes(q.id));if(randomize&&document.querySelector("#random-order").checked)pool=JPY5.shuffle(pool);return pool;}
function start(customPool, { mode = settings.mode } = {}){const pool=customPool||buildQuestions();if(!pool.length){document.querySelector("#setup-message").textContent="這個篩選沒有題目，請選擇其他句型或重溫分類。";return;}const nextRun=quizProgress.create(pool,mode);assessment?.mark(nextRun);nextRun.optionBankVersion=2;nextRun.contextVersion=quizContext.version;
  if(!quizProgress.save(nextRun,{replace:true,ifEmpty:Boolean(practicePattern)}))return;
  run=nextRun;document.querySelector("#quiz-setup").hidden=true;document.querySelector("#quiz-result").hidden=true;document.querySelector("#quiz-runner").hidden=false;renderQuestion();}
function renderOptions(question) {
  const indices = run.optionBankVersion === 2
    ? window.JPY5QuizChoices.order(run, question)
    : question.options.map((_, index) => index);
  return indices.map(index => {
    const label = question.contextHint ? grammarRuby.escape(question.options[index]) : grammarText.choice(question,index);
    return `<button data-answer="${index}" lang="${grammarText.choiceLanguage(question,index)}">${label}</button>`;
  }).join("");
}
function renderQuestion(){quizSelection.showRun(run);const q=presentedQuestion(run.questions[run.index]), p=patterns.find(x=>x.id===q.pattern);run.answered=run.answers[q.id]!==undefined;document.querySelector("#quiz-progress-text").innerHTML=`${run.index+1} / ${run.questions.length} · ${q.assessment ? "運用辨析" : q.contextHint ? "情境辨析" : `<span lang="ja">${grammarRuby.render(p.title)}</span>`}`;document.querySelector("#quiz-progress-bar").style.width=`${(run.index+1)/run.questions.length*100}%`;document.querySelector("#question-kind").textContent=q.assessment?"App 自編練習 · 情境運用":{meaning:"意思",formation:"接續",context:"情境",distinction:"辨析",register:"語體",nuance:"語感",error:"錯誤辨認"}[q.kind]||"情境";document.querySelector("#question-prompt").innerHTML=grammarText.prompt(q,p.title);let helpHost=document.querySelector("#quiz-question-help");if(!helpHost){helpHost=document.createElement("div");helpHost.id="quiz-question-help";document.querySelector("#question-prompt").insertAdjacentElement("afterend",helpHost)}helpHost.innerHTML=run.mode === "exam" ? "" : q.assessment ? assessment.help(q) : questionHelp(q);document.querySelector("#quiz-options").innerHTML=renderOptions(q);document.querySelectorAll("[data-answer]").forEach(b=>b.onclick=()=>choose(Number(b.dataset.answer)));document.querySelector("#answer-explanation").textContent="";document.querySelector("#next-question").textContent=run.index===run.questions.length-1?"完成測驗 →":"下一題 →";document.querySelector("#next-question").disabled=!run.answered;updateStar();if(run.answered){if(run.mode==="practice")showAnswer();else document.querySelectorAll("[data-answer]").forEach(b=>b.classList.toggle("selected",Number(b.dataset.answer)===run.answers[q.id]));}}
function choose(answer){const q=run.questions[run.index];if(run.mode==="practice"&&run.answered)return;run.answers[q.id]=answer;run.answered=true;if(!saveProgress())return;if(run.mode==="practice")showAnswer();else{document.querySelectorAll("[data-answer]").forEach(b=>b.classList.toggle("selected",Number(b.dataset.answer)===answer));document.querySelector("#next-question").disabled=false;}}
function showAnswer(){
  const question=presentedQuestion(run.questions[run.index]), selected=run.answers[question.id];
  if (question.contextHint) document.querySelectorAll("#quiz-options [data-answer]").forEach(button => {
    button.innerHTML=grammarText.choice(question, Number(button.dataset.answer));
  });
  quizProgress.showPracticeFeedback(question, selected, assessment?.detail(question,selected) || selectedFeedback(question,selected));
}
function next(){if(run.answers[run.questions[run.index].id]===undefined)return;if(run.index<run.questions.length-1){run.index++;if(!saveProgress())return;renderQuestion();}else finish();}
async function finish(){const completedRun=run;const saved=await quizProgress.complete(completedRun,()=>{const results=completedRun.questions.map(q=>({questionId:q.id,selected:completedRun.answers[q.id],correct:completedRun.answers[q.id]===q.answer}));const score=results.filter(r=>r.correct).length,wrong=results.filter(r=>!r.correct).map(r=>r.questionId);JPY5.write("quiz.lastWrong",quizProgress.wrong(quizProgress.list("quiz.lastWrong"),results));const history=quizProgress.list("quiz.history");const attempt={id:completedRun.id,date:new Date().toISOString(),mode:completedRun.mode,score,total:results.length,results,...(completedRun.contextVersion===quizContext.version?{contextVersion:completedRun.contextVersion}:{}),...assessment?.metadata(completedRun)};JPY5.write("quiz.history",[attempt,...history].slice(0,100));
  if(!quizProgress.list("quiz.history").some(item=>item?.id===completedRun.id)||run!==completedRun)return;document.querySelector("#quiz-runner").hidden=true;document.querySelector("#quiz-result").hidden=false;document.querySelector("#result-score").textContent=`${score} / ${results.length}`;quizProgress.showResult({ run: completedRun, score, patterns, bank: questions, start: pool => start(pool, { mode: completedRun.mode }) });document.querySelector("#retry-wrong").hidden=!wrong.length;document.querySelector("#retry-wrong").onclick=()=>start(questions.filter(q=>wrong.includes(q.id)), { mode: completedRun.mode });document.querySelector("#result-details").innerHTML=results.map(r=>{const q=presentedQuestion(questions.find(x=>x.id===r.questionId),completedRun),p=patterns.find(x=>x.id===q.pattern);return `<details class="result-item"><summary>${r.correct?"✓":"✕"} ${grammarText.prompt(q,p.title)}</summary><p>你的答案：${grammarText.answer(q,r.selected)}</p><p>正確答案：${grammarText.answer(q,q.answer)}</p><p>${grammarRuby.escape(q.explanation)}${assessment?.detail(q,r.selected) || selectedFeedback(q,r.selected)}</p>${completedRun.mode==="exam" && !q.assessment ? questionHelp(q) : ""}</details>`;}).join("");});if(saved)refreshResume();return saved;}
function updateStar(){const q=run.questions[run.index],list=starred();document.querySelector("#quiz-star").textContent=list.includes(q.id)?"★ 已標記":"☆ 標記";}
document.querySelector("#start-quiz").onclick=()=>start();document.querySelector("#next-question").onclick=next;document.querySelector("#quit-quiz").onclick=()=>{document.querySelector("#quiz-runner").hidden=true;document.querySelector("#quiz-setup").hidden=false;refreshResume();};document.querySelector("#new-quiz").onclick=()=>{document.querySelector("#quiz-result").hidden=true;document.querySelector("#quiz-setup").hidden=false;refreshResume();};document.querySelector("#quiz-star").onclick=()=>{const id=run.questions[run.index].id,list=starred();setStarred(list.includes(id)?list.filter(x=>x!==id):[...list,id]);updateStar();};
setup();

function saveProgress(){if(quizProgress.save(run))return true;document.querySelector("#quiz-runner").hidden=true;document.querySelector("#quiz-setup").hidden=false;refreshResume();return false;}
const refreshResume=quizProgress.offer(questions,["practice","exam"],saved=>{run=saved;if(!practicePattern){settings.mode=run.mode;updateModeControls();}document.querySelector("#quiz-setup").hidden=true;document.querySelector("#quiz-result").hidden=true;document.querySelector("#quiz-runner").hidden=false;renderQuestion();},practicePattern,start);
