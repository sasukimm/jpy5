// Device-local drafts: cloud snapshots deliberately exclude active runs.
window.JPY5QuizProgress = (() => {
  const key="quiz.activeRun", version=1;
  const signature=q=>window.JPY5ProtectedLesson==='14' ? window.JPY5QuestionSignatures?.[q.id] : JSON.stringify([q.id,q.pattern,q.signaturePrompt ?? q.prompt,q.options,q.answer]);
  const list=(key)=>{
    const value=JPY5.read(key,[]);if(!Array.isArray(value))return [];
    return key==='quiz.starred'||key==='quiz.lastWrong'?value.filter(id=>typeof id==='string'):value;
  };
  const id=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`;
  function notice(message,runner=false){
    const node=document.querySelector("#resume-message");if(node)node.textContent=message;
    if(runner&&message&&!document.querySelector("#quiz-runner")?.hidden){const feedback=document.querySelector("#answer-explanation");if(feedback)feedback.textContent=message;}
  }
  function create(questions,mode){return {id:id(),mode,questions,index:0,answers:{},answered:false,startedAt:new Date().toISOString(),revision:0};}
  function owns(run){const stored=JPY5.read(key,null);return stored?.id===run.id&&stored.revision===run.revision;}
  function save(run,{replace=false,ifEmpty=false}={}){
    if(!run||run.finished)return false;
    if (ifEmpty && JPY5.read(key, null)) {
      notice("有一份已儲存的測驗，請先繼續該份測驗。");
      return false;
    }
    if(!replace&&!owns(run)){
      notice("另一個分頁已更新這份測驗。請返回設定，繼續最新進度或開始新測驗。",true);
      return false;
    }
    const stored={version,id:run.id,mode:run.mode,questionIds:run.questions.map(q=>q.id),signatures:run.questions.map(signature),index:run.index,answers:{...run.answers},startedAt:run.startedAt,revision:run.revision+1,...(run.optionBankVersion===2?{optionBankVersion:2}:{}),...(run.contextVersion===1?{contextVersion:1}:{}),...window.JPY5QuizAssessment?.metadata(run)};
    JPY5.write(key,stored);
    if(JSON.stringify(JPY5.read(key,null))!==JSON.stringify(stored)){
      notice("未能儲存測驗進度，請檢查瀏覽器儲存空間。",true);return false;
    }
    run.revision=stored.revision;return true;
  }
  function restore(bank,modes){
    const stored=JPY5.read(key,null);
    if(!stored)return null;
    const ids=stored.questionIds;
    if(![0,version].includes(stored.version??0)||typeof stored.id!=="string"||!modes.includes(stored.mode)||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||!Number.isInteger(stored.index)||stored.index<0||stored.index>=ids.length||!Number.isInteger(stored.revision)||stored.revision<1||!stored.answers||typeof stored.answers!=="object"||Array.isArray(stored.answers)){
      notice("已儲存的測驗格式無法讀取。請開始新測驗；其他學習紀錄會保留。");return null;
    }
    const questions=ids.map(item=>bank.find(q=>q.id===item));
    if(questions.some((q,i)=>!q||stored.signatures?.[i]!==signature(q))){
      notice("題庫已更新，這份測驗不能安全繼續。請開始新測驗；已完成的紀錄會保留。");return null;
    }
    const answers={};
    for(const [item,answer] of Object.entries(stored.answers)){
      const q=questions.find(q=>q.id===item);
      if(!q||!Number.isInteger(answer)||answer<0||answer>=q.options.length){notice("已儲存的答案無法讀取。請開始新測驗。");return null;}
      answers[item]=answer;
    }
    if(questions.slice(0,stored.index).some(q=>answers[q.id]===undefined)){notice("已儲存的答案不完整。請開始新測驗。");return null;}
    if(list("quiz.history").some(attempt=>attempt?.id===stored.id))return null;
    return {...stored,questions,answers,answered:answers[questions[stored.index].id]!==undefined};
  }
  function offerPattern(pattern, start, refreshResume) {
    const practice = window.JPY5PatternPractice;
    const pool = practice.questions(pattern.id);
    if (!pool.length) return;
    const setup = document.getElementById("quiz-setup");
    const panel = document.createElement("section");
    panel.className = "hy-quiz-pattern-practice";
    panel.setAttribute("aria-labelledby", "pattern-practice-title");
    panel.innerHTML = '<h2 id="pattern-practice-title">句型練習</h2><p lang="ja"></p><p>每題作答後都有解析。</p>' +
      '<div class="hy-pattern-quiz-actions"><button class="primary-button" type="button"></button>' +
      '<a data-pattern-return>返回原位筆記</a><a data-pattern-full>開啟完整測驗設定</a></div>';
    panel.querySelector("[lang=ja]").textContent = pattern.title;
    const begins = panel.querySelector("button");
    begins.textContent = "開始做 " + pool.length + " 題";
    const notesLink = panel.querySelector("[data-pattern-return]");
    notesLink.href = practice.noteReturn(pattern.id).href;
    panel.querySelector("[data-pattern-full]").href = practice.url("quiz").href;
    setup.dataset.patternQuizSetup = "";
    setup.prepend(panel);
    for (const parent of document.querySelectorAll("#quiz-runner .runner-actions, #quiz-result .runner-actions")) {
      const link = notesLink.cloneNode(true);
      link.className = "secondary-button hy-pattern-quiz-return";
      parent.append(link);
    }
    const continueButton = document.getElementById("continue-quiz");
    begins.addEventListener("click", () => {
      start(pool, { mode: "practice" });
      refreshResume();
    });
    return saved => {
      begins.hidden = Boolean(JPY5.read(key, null));
      if (saved && !continueButton.hidden) {
        notice("已有未完成的測驗（已答 " + Object.keys(saved.answers).length + "／" + saved.questions.length + " 題）。先繼續，再開始新一輪。");
      }
    };
  }

  function offer(bank,modes,onResume,pattern,start){
    const button=document.querySelector("#continue-quiz");
    if(!button)return;
    let refreshPattern;
    const refresh=()=>{
      const saved=restore(bank,modes);button.hidden=!saved;
      if(!JPY5.read(key,null))notice("");
      if(saved)notice(`未完成測驗：${saved.index+1} / ${saved.questions.length}，已答 ${Object.keys(saved.answers).length} 題。可繼續或開始新測驗。`);
      refreshPattern?.(saved);
    };
    button.onclick=()=>{const saved=restore(bank,modes);if(saved)onResume(saved);};
    window.addEventListener("storage",event=>{if(event.key===null||event.key?.endsWith('.quiz.activeRun'))refresh();});
    if (pattern) {
      refreshPattern = offerPattern(pattern, start, refresh);
      window.addEventListener("pageshow", refresh);
    }
    refresh();
    const params = new URLSearchParams(location.search);
    if (!pattern && params.getAll("resume").length === 1 && params.get("resume") === "1") {
      params.delete("resume");
      const query = params.toString();
      history.replaceState(history.state, "", location.pathname + (query ? "?" + query : "") + location.hash);
      if (!button.hidden) queueMicrotask(() => button.click());
    }
    return refresh;
  }
  async function complete(run,commit){
    if(!run||run.finished)return false;
    const finish=()=>{
      if(run.finished)return false;
      if(list("quiz.history").some(attempt=>attempt?.id===run.id)){run.finished=true;return false;}
      if(!owns(run)){notice("測驗進度已在另一分頁更新。請繼續最新進度後完成。",true);return false;}
      commit();
      if(!list("quiz.history").some(attempt=>attempt?.id===run.id)){notice("未能儲存完成紀錄，請稍後重試。",true);return false;}
      run.finished=true;
      if(owns(run))JPY5.remove(key);
      return true;
    };
    // Serialize completion across same-origin tabs where Web Locks is available.
    return navigator.locks?.request? navigator.locks.request('jpy5-quiz-finish',finish):finish();
  }
  function wrong(previous,results){
    const attempted=new Set(results.filter(r=>Number.isInteger(r.selected)).map(r=>r.questionId));
    return [...new Set([...(Array.isArray(previous)?previous:[]).filter(id=>!attempted.has(id)),...results.filter(r=>Number.isInteger(r.selected)&&!r.correct).map(r=>r.questionId)])];
  }

  const patternNumbers = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  function focusStep(id) {
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (!target || target.closest("[hidden]")) return;
      const runner = target.closest("#quiz-runner");
      const questionStart = id === "question-prompt";
      if (questionStart && runner?.querySelector(".hy-quiz-feedback-title")) return;
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      const header = document.querySelector(".site-header");
      const fixedHeader = header && ["fixed", "sticky"].includes(getComputedStyle(header).position)
        ? header.getBoundingClientRect().bottom : 0;
      const top = Math.max(16, fixedHeader + 8);
      const progress = runner?.querySelector(".quiz-progress")?.getBoundingClientRect();
      if (questionStart && progress) {
        window.scrollBy({ top: progress.top - top, behavior: "instant" });
        return;
      }
      const bounds = target.getBoundingClientRect();
      const actions = runner?.querySelector(".runner-actions")?.getBoundingClientRect();
      const correction = id === "answer-explanation";
      const lowerEdge = correction && actions ? Math.min(innerHeight, actions.top) : innerHeight;
      if (bounds.top < top || bounds.bottom > lowerEdge) {
        const prompt = correction ? document.getElementById("question-prompt")?.getBoundingClientRect() : null;
        const available = innerHeight - (actions?.height ?? 0);
        const context = [progress, prompt].find(part => part && bounds.bottom - part.top + top + 8 <= available);
        if (context) {
          window.scrollBy({ top: context.top - top, behavior: "instant" });
        } else target.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
  }

  function showResult({ run, score, patterns, bank, start }) {
    const completedPatterns = new Set(run.questions.map(question => question.pattern));
    const message = document.querySelector("#result-message");
    const singleIndex = completedPatterns.size === 1
      ? patterns.findIndex(pattern => completedPatterns.has(pattern.id))
      : -1;
    const subject = singleIndex >= 0 ? "句型" + (patternNumbers[singleIndex] ?? String(singleIndex + 1)) + "本輪" : "本輪";
    const verdict = score === run.questions.length
      ? subject + "全對。"
      : "本輪錯題已加入針對性重溫。";
    const coverage = document.createElement("span");
    coverage.className = "hy-quiz-result-coverage";
    coverage.textContent = "本輪涵蓋 " + completedPatterns.size + "／" + patterns.length + " 個句型。";
    message.replaceChildren(verdict + " ", coverage);
    document.querySelector("#result-score").setAttribute("aria-describedby", message.id);
    focusStep("result-score");

    let mix = document.querySelector("#mix-other-patterns");
    if (!mix) {
      mix = document.createElement("button");
      mix.type = "button";
      mix.id = "mix-other-patterns";
      mix.className = "secondary-button";
      document.querySelector("#retry-wrong").after(mix);
    }
    const otherPatterns = new Map();
    for (const question of bank) {
      if (completedPatterns.has(question.pattern)) continue;
      if (!otherPatterns.has(question.pattern)) otherPatterns.set(question.pattern, []);
      otherPatterns.get(question.pattern).push(question);
    }
    const mixSize = Math.min(3, otherPatterns.size);
    mix.hidden = !mixSize;
    mix.textContent = "混練其他句型・" + mixSize + " 題";
    mix.onclick = () => {
      const pool = JPY5.shuffle([...otherPatterns.values()]).slice(0, mixSize).map(group => JPY5.shuffle([...group])[0]);
      start(pool);
    };
  }

  function showPracticeFeedback(question, selected, detail = "") {
    const grammar = window.JPY5GrammarText;
    for (const disclosure of document.querySelectorAll("#quiz-runner details.exercise-question-help[open]")) {
      disclosure.open = false;
    }
    document.querySelectorAll("#quiz-options [data-answer]").forEach(button => {
      const index = Number(button.dataset.answer);
      if (question.assessment) button.innerHTML = grammar.choice(question, index, { readings: true });
      const correct = index === question.answer;
      const chosen = index === selected;
      button.disabled = true;
      button.classList.toggle("correct", correct);
      button.classList.toggle("wrong", chosen && !correct);
      if (!correct && !chosen) return;
      const badge = document.createElement("span");
      badge.className = "hy-quiz-option-label";
      badge.lang = "zh-Hant";
      badge.textContent = correct && chosen ? "你的答案・正解" : correct ? "正解" : "你的答案";
      button.append(badge);
    });
    const feedback = document.querySelector("#answer-explanation");
    document.querySelector("#hy-quiz-answer-instruction").hidden = true;
    const heading = selected === question.answer ? "答對了" : "正確答案";
    feedback.innerHTML = '<strong class="hy-quiz-feedback-title">' + heading + '</strong>' +
      (selected === question.answer ? "" : '<span class="hy-quiz-feedback-answer">' + grammar.answer(question, question.answer) + '</span>') +
      '<span class="hy-quiz-feedback-detail">' + window.JPY5GrammarRuby.escape(question.explanation) + '</span>' + detail;
    document.querySelector("#next-question").disabled = false;
    focusStep("answer-explanation");
  }

  function setupSelection({ patterns, settings, saveSettings, count, renderTitle }) {
    const root = document.querySelector("#pattern-filters");
    const heading = document.querySelector(".book-quiz .book-workbook-heading p");
    heading?.setAttribute("role", "status");
    const start = document.querySelector("#start-quiz");
    const message = document.querySelector("#setup-message");
    const startBar = document.createElement("div");
    startBar.className = "hy-quiz-start-bar";
    start.before(startBar);
    startBar.append(message, start);
    start.setAttribute("aria-describedby", message.id);
    const options = document.querySelector("#quiz-options");
    const instruction = document.createElement("p");
    instruction.id = "hy-quiz-answer-instruction";
    options.before(instruction, document.querySelector("#answer-explanation"));
    options.setAttribute("aria-describedby", instruction.id);
    const modes = { practice: "練習", exam: "考試", challenge: "無提示辨析" };
    const practice = window.JPY5PatternPractice;
    const pattern = practice?.requestedPattern(patterns);
    const patternCount = pattern ? practice.questions(pattern.id).length : 0;
    const ids = patterns.map(pattern => pattern.id);
    root.classList.add("hy-quiz-filters");
    root.innerHTML = '<div class="hy-quiz-filter-tools"><button type="button" data-pattern="all">全選</button>' +
      '<button type="button" data-pattern-clear>清除</button><span id="hy-quiz-selection-tip">可先選一個句型，再加選其他句型。</span></div>' +
      '<div class="hy-quiz-pattern-list" role="group" aria-label="句型" aria-describedby="hy-quiz-selection-tip"></div>';
    const collection = root.querySelector(".hy-quiz-pattern-list");
    const rows = patterns.map((pattern, index) => {
      const row = document.createElement("div");
      row.className = "hy-quiz-pattern-row";
      const check = document.createElement("button");
      check.type = "button";
      check.dataset.pattern = pattern.id;
      check.setAttribute("role", "checkbox");
      check.innerHTML = '<span class="hy-quiz-check" aria-hidden="true"></span><span class="hy-quiz-number" aria-hidden="true"></span>' +
        '<span lang="ja">' + renderTitle(pattern.title) + '</span>';
      check.querySelector(".hy-quiz-number").textContent = patternNumbers[index] || String(index + 1);
      const only = document.createElement("button");
      only.type = "button";
      only.dataset.patternOnly = pattern.id;
      only.textContent = "只練";
      only.setAttribute("aria-label", "只練這個句型 " + pattern.title);
      row.append(check, only);
      collection.append(row);
      return { check, only, id: pattern.id };
    });
    function updateHeading(mode, size, running = false) {
      if (heading) heading.textContent = (modes[mode] || modes.practice) + " · " + (running ? "本輪 " : "已選 ") + size + " 題";
    }
    function refresh() {
      for (const { check, id } of rows) {
        const selected = settings.selected.has(id);
        check.setAttribute("aria-checked", String(selected));
        check.classList.toggle("active", selected);
      }
      const size = count();
      start.textContent = size ? "開始 " + size + " 題 →" : "開始 0 題";
      start.disabled = !size;
      if (heading && patternCount) heading.textContent = "本句型 · " + patternCount + " 題";
      else updateHeading(settings.mode, size);
      message.textContent = size ? "" : "目前沒有符合篩選的題目。";
    }
    function change(selected) {
      settings.selected = selected;
      saveSettings();
      refresh();
    }
    root.querySelector('[data-pattern="all"]').onclick = () => change(new Set(ids));
    root.querySelector("[data-pattern-clear]").onclick = () => change(new Set());
    for (const { check, only, id } of rows) {
      check.onclick = () => {
        if (settings.selected.size === ids.length) return change(new Set([id]));
        const selected = new Set(settings.selected);
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        change(selected);
      };
      only.onclick = () => change(new Set([id]));
    }
    for (const selector of ["#wrong-only", "#starred-only", "#random-order"]) {
      document.querySelector(selector).addEventListener("change", () => {
        saveSettings();
        refresh();
      });
    }
    for (const selector of ["#quit-quiz", "#new-quiz"]) {
      document.querySelector(selector).addEventListener("click", refresh);
    }
    window.addEventListener("storage", event => {
      if (event.key?.endsWith(".quiz.lastWrong") || event.key?.endsWith(".quiz.starred")) {
        if (!document.querySelector("#quiz-setup").hidden) refresh();
      }
    });
    refresh();
    return {
      refresh,
      showRun(run) {
        updateHeading(run.mode, run.questions.length, true);
        instruction.hidden = false;
        instruction.textContent = run.mode === "exam"
          ? "可更改本題答案，完成測驗後查看解析。"
          : "點選即記錄答案，再查看解析。";
        focusStep("question-prompt");
      }
    };
  }
  return {create,save,restore,offer,complete,wrong,list,setupSelection,showResult,showPracticeFeedback};
})();
