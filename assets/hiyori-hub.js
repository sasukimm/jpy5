(() => {
  const panel = document.querySelector("[data-hy-hub-lesson]");
  if (!panel) return;
  const { hyHubLesson: lesson, hyHubCards } = panel.dataset;
  const cards = new Set(hyHubCards.split(" "));
  const heading = panel.querySelector("h2");
  const description = panel.querySelector("p");
  const action = panel.querySelector(".hy-hub-primary");
  const label = panel.querySelector("[data-hy-hub-label]");
  const deep = panel.querySelector("[data-hy-hub-deep]");
  const initial = { heading: heading.textContent, description: description.textContent, label: label.textContent };
  const modes = { quick: "短練", deep: "深入練習", makeup: "補練", single: "一題加練", review: "到期複習" };
  const outcomes = new Set(["correct", "incorrect", "self", "again", "read"]);
  const ownerKey = "jpy5-sync-local-owner";
  const key = "jpy5.chapter" + lesson + ".hiyori.";
  const day = at => {
    if (!Number.isFinite(at)) return "";
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return "";
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, "0")).join("-");
  };
  let midnight;
  const quizLink = panel.querySelector("[data-hy-hub-quiz]");
  const { patterns, questions, noHintQuestions = [] } = window.JPY5_DATA;
  const quizBank = [...questions, ...noHintQuestions];
  const vocabulary = window.JPY5_VOCABULARY.items;
  const readingBank = window.JPY5_READING.questions;
  const conversation = window.JPY5_CONVERSATION;
  const listeningBank = conversation.comprehension ?? [];
  const blanks = conversation.listeningTargets ?? [];
  const grammarIds = patterns.flatMap(pattern => {
    const examples = window.JPY5GrammarStudy?.examples(pattern) ?? pattern.examples;
    return ["summary-" + pattern.id, ...examples.map((_, index) => "example-" + pattern.id + "-" + index)];
  });
  const grade = (question, answer) => Number.isInteger(answer) && answer >= 0 && answer < question.options.length
    ? answer === question.answer : null;
  const rating = answer => answer === "right" || answer === "wrong";
  const list = value => Array.isArray(value) ? value : [];
  const stats = (name, label, unit, bank, values) => ({
    name, label, unit, total: bank.length, done: values.filter(value => value !== null).length,
    correct: values.filter(value => value === true).length, scored: values.filter(value => typeof value === "boolean").length
  });
  const summarize = row => row.done + "/" + row.total + " " + row.unit;
  const accuracy = row => row.scored ? row.correct + "/" + row.scored + " 答對" : "未有評分";
  const coverage = document.createElement("details");
  coverage.className = "hy-hub-coverage";
  coverage.innerHTML = '<summary>查看覆蓋與答題表現</summary><p>各項以不重複項目計算。教材覆蓋＝已記錄項目 ÷ 項目總數。短練與未提交的測驗各自記錄。答題表現採用每題最近一次有評分的結果。</p><dl></dl>';
  document.querySelector(".tool-section .tool-grid").after(coverage);
  const breakdown = coverage.querySelector("dl");
  const summary = coverage.querySelector("summary");
  const ring = document.querySelector(".progress-ring");
  const coverageButton = document.createElement("button");
  coverageButton.type = "button";
  coverageButton.className = ring.className;
  coverageButton.append(...ring.childNodes);
  ring.replaceWith(coverageButton);
  coverageButton.addEventListener("click", () => {
    coverage.open = true;
    summary.focus({ preventScroll: true });
    summary.scrollIntoView({ block: "start", behavior: "instant" });
  });
  const counts = panel.querySelector("[data-hy-hub-count]");

  function refreshCoverage() {
    const vocabRatings = JPY5.read("vocabulary.cards.v2", {})?.results;
    const grammarRatings = JPY5.read("flashcards", {})?.results;
    const reading = JPY5.read("reading", {});
    const heard = JPY5.read("conversation", {});
    const history = list(JPY5.read("quiz.history", []));
    const readingExam = new Map();
    for (const attempt of list(reading?.attempts)) {
      for (const result of list(attempt?.results)) {
        if (typeof result?.ok === "boolean") readingExam.set(result.id, result.ok);
      }
    }
    const lastQuiz = new Map();
    const currentQuizIds = new Set(quizBank.map(question => question.id));
    for (const attempt of [...history].reverse().sort((a, b) => String(a?.date ?? "").localeCompare(String(b?.date ?? "")))) {
      for (const result of list(attempt?.results)) {
        if (!currentQuizIds.has(result?.questionId)) continue;
        if (typeof result.correct === "boolean") lastQuiz.set(result.questionId, result.correct);
        else if (Number.isInteger(result.selected) && result.selected >= 0) lastQuiz.set(result.questionId, "attempted");
      }
    }
    const rows = [
      stats("vocabulary", "生字", "已評估", vocabulary, vocabulary.map(item => rating(vocabRatings?.[item.id]) ? "rated" : null)),
      stats("grammar", "文法記憶卡", "張已評估", grammarIds, grammarIds.map(id => rating(grammarRatings?.[id]) ? "rated" : null)),
      stats("reading", "App 閱讀題", "題已作答", readingBank, readingBank.map(q => grade(q, reading?.answered?.[q.id]) ?? readingExam.get(q.id) ?? null)),
      listeningBank.length
        ? stats("listening", "聆聽理解", "題已作答", listeningBank, listeningBank.map(q => grade(q, heard?.comprehensionAnswers?.[q.id])))
        : stats("listening", "聆聽填空", "空已填", blanks, blanks.map(item => typeof heard?.drafts?.[item.id] === "string" && heard.drafts[item.id].trim() ? "draft" : null)),
      stats("quiz", "文法測驗", "題已作答", quizBank, quizBank.map(q => lastQuiz.get(q.id) ?? null))
    ];
    const done = rows.reduce((total, row) => total + row.done, 0);
    const total = rows.reduce((total, row) => total + row.total, 0);
    const percent = total ? done / total * 100 : 0;
    const roundedPercent = done < total ? Math.min(99, Math.round(percent)) : Math.round(percent);
    const percentText = percent > 0 && percent < 1 ? "<1%" : roundedPercent + "%";
    coverageButton.querySelector('[data-progress="overall"]').textContent = percentText;
    coverageButton.setAttribute("aria-label", percentText + " 教材覆蓋，查看覆蓋與答題表現");
    document.getElementById("hub-progress-bar").style.width = percent + "%";
    document.querySelector("[data-hy-coverage-total]").textContent = done + "／" + total + " 項已有紀錄";
    const metrics = rows.map(row => {
      const scored = row.name === "quiz" || row.name === "reading" || (row.name === "listening" && listeningBank.length);
      const text = summarize(row) + (scored ? " · " + accuracy(row) : "");
      document.querySelector('[data-progress="' + row.name + '"]').textContent = text;
      const term = document.createElement("dt");
      const value = document.createElement("dd");
      term.textContent = row.label;
      value.textContent = text;
      return [term, value];
    });
    breakdown.replaceChildren(...metrics.flat());
    const draft = window.JPY5QuizProgress.restore(quizBank, noHintQuestions.length ? ["practice", "exam", "challenge"] : ["practice", "exam"]);
    quizLink.href = "chapter-" + lesson + (draft ? "-quiz.html?resume=1" : history.length ? "-history.html" : "-quiz.html");
    quizLink.textContent = draft ? "繼續文法測驗" : history.length ? "查看測驗紀錄" : "文法測驗";
  }


  function read(name) {
    try { return JSON.parse(localStorage.getItem(key + name)); }
    catch { return null; }
  }

  function hasAttempt(draft, entry, index) {
    if (outcomes.has(entry.result) || entry.audioHeard === true || entry.auditFlagged === true) return true;
    if (typeof draft.id !== "string") return false;
    try {
      const owner = encodeURIComponent(localStorage.getItem(ownerKey) || "guest");
      const saved = JSON.parse(sessionStorage.getItem("jpy5-hiyori-tab:" + owner + ":" + draft.id + ":" + index));
      return typeof saved?.text === "string" && Boolean(saved.text.trim());
    } catch { return false; }
  }

  // The hub reads the existing practice records. The engine remains the sole writer.
  function pendingModes(storage, today) {
    const saved = storage?.mode ? { [storage.mode]: storage } : storage;
    return Object.entries(saved ?? {}).flatMap(([mode, draft]) => {
      if (!Object.hasOwn(modes, mode) || draft?.mode !== mode || draft.lesson !== Number(lesson)) return [];
      if (mode === "makeup" && draft.makeUpDate !== today) return [];
      const { entries, index } = draft;
      if (!Array.isArray(entries) || !entries.length || entries.length > 12 || !Number.isInteger(index) || index < 0 || index >= entries.length) return [];
      if (!entries.every(entry => cards.has(entry?.id) && (!entry.result || entry.result === "skip" || outcomes.has(entry.result)))) return [];
      if (!entries.some(entry => !entry.result)) return [];
      const date = day(draft.startedAt || draft.updatedAt);
      const current = date === today || entries.some((entry, index) => hasAttempt(draft, entry, index));
      return [{ mode, current, at: Number.isFinite(draft.updatedAt) ? draft.updatedAt : 0 }];
    }).sort((a, b) => b.at - a.at);
  }

  function refresh() {
    const now = new Date();
    const today = day(now.getTime());
    const records = read("v1")?.cards;
    const active = read("activeRun");
    const checked = new Set([...cards].filter(id => {
      const record = records?.[id];
      return outcomes.has(record?.result) && day(record.at) === today;
    }));
    const drafts = pendingModes(active, today);
    const resume = drafts.find(draft => draft.current);
    const missed = active?.makeUpPlan;
    const remaining = missed?.date === today && Array.isArray(missed.ids)
      ? Math.min(2, [...new Set(missed.ids)].filter(id => cards.has(id) && !checked.has(id)).length) : 0;
    const count = checked.size;
    counts.textContent = count + " 題";
    refreshCoverage();

    let view = { ...initial, mode: "quick" };

    if (resume) {
      view = { mode: resume.mode, heading: "本課練習可接續", description: "上次開啟的題組已保留。", label: "接續" + modes[resume.mode] };
    } else if (remaining && count < 3) {
      view = { mode: "makeup", heading: "今日補練", description: "略過的題目可以接着練。", label: "補練 " + remaining + " 題" };
    } else if (count) {
      const done = count >= 3;
      const message = done ? "可以先休息，或自行加練。" : "可以再練一輪，或接續下方教材。";
      view = { mode: "quick", heading: done ? "三題小目標已達成" : initial.heading, description: message, label: "選做・" + (drafts.some(draft => draft.mode === "quick") ? "接續短練" : "短練") };
    } else if (drafts.some(draft => draft.mode === "quick")) {
      view = { mode: "quick", heading: "本課題組", description: "上次的短練可以接續。", label: "接續短練" };
    }

    if (heading.textContent !== view.heading) heading.textContent = view.heading;
    if (description.textContent !== view.description) description.textContent = view.description;
    label.textContent = view.label;
    action.href = "index.html?practice=" + view.mode + "&lesson=" + lesson;
    deep.hidden = view.mode === "deep";

    window.clearTimeout(midnight);
    const next = new Date(now);
    next.setHours(24, 0, 0, 0);
    midnight = window.setTimeout(refresh, next - now + 100);
  }

  window.addEventListener("pageshow", refresh);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("hy:progress", refresh);
  window.addEventListener("hy:owner", refresh);
  window.addEventListener("storage", event => {
    if (!event.key || event.key === ownerKey || (event.key.startsWith(key) || event.key.startsWith("jpy5.chapter" + lesson + "."))) refresh();
  });
  refresh();
})();
