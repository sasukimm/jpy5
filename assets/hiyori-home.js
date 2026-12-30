(() => {
  const classLesson = 15;
  const lessonPinKey = "jpy5-navigation-home-lesson-pin-v1";
  const modeLabels = { quick: "短練", single: "選做一題", makeup: "今日補練", deep: "深入練習", review: "到期複習" };
  const kindLabels = { choice: "語境辨析", listening: "聽辨", shadow: "跟讀", transfer: "開口練習", dialogue: "情境對話" };
  const listeningLabels = new Set(["短句聽辨", "對話片段聽辨", "單人片段聽辨", "片段聽辨"]);
  const listeningType = value => listeningLabels.has(value) ? value : null;
  const recallGoals = { choice: "回想合用的表達。", listening: "先聽，再辨認關鍵一句。", shadow: "聽一遍，再跟着說。", transfer: "換個情境，自己說一次。", dialogue: "換個情境，練習來回對話。" };
  const fallbackPage = { quick: "textbook.html", single: "textbook.html", makeup: "textbook.html", deep: "textbook.html", review: "review.html" };
  const intro = {
    13: { title: ["換句話說，", "確認彼此理解。"], pattern: "重述對方意思", words: 191 },
    14: { title: ["追問一句，", "讓故事說下去。"], pattern: "承接話題與追問", words: 227 },
    15: { title: ["介紹兩個亮點，", "聽懂對方回應。"], pattern: "～だけじゃなく、～も", note: "notes.html#ch15-grammar-dakejanaku", teacherNote: "notes.html#teacher-december-dakejanaku", words: 146 },
    16: { title: ["差一點發生，", "日語怎麼說？"], pattern: "危うく～ところだった", words: 185 },
    17: { title: ["久別重逢，", "得體地問候。"], pattern: "久別寒暄與送禮", words: 152 },
    18: { title: ["吵架之後，", "怎樣和好？"], pattern: "在爭執後接話與道歉", words: 108 },
    19: { title: ["把過往經驗，", "用在新場合。"], pattern: "把舊經驗帶到新工作", words: 176 },
    20: { title: ["開始訪談，", "問出第一題。"], pattern: "由來意接到第一條問題", words: 149 }
  };
  const lessonSelect = document.querySelector("[data-hy-lesson]");
  const moduleSelect = document.querySelector("[data-home-lesson-picker] select");
  const lessonPreference = document.querySelector("[data-hy-lesson-preference]");
  const lessonVisit = document.querySelector("[data-hy-lesson-visit]");
  const pinLesson = document.querySelector("[data-hy-pin-lesson]");
  const followClass = document.querySelector("[data-hy-follow-class]");
  const hero = document.querySelector(".hy-hero");
  const headlineFirst = document.querySelector("[data-hy-headline-first]");
  const headlineSecond = document.querySelector("[data-hy-headline-second]");
  const topic = document.querySelector("[data-hy-topic]");
  const pattern = document.querySelector("[data-hy-pattern]");
  const plan = document.querySelector("[data-hy-plan]");
  const primary = document.querySelector("[data-hy-primary]");
  const primaryLabel = document.querySelector("[data-hy-primary-label]");
  const primaryDetail = document.querySelector("[data-hy-primary-detail]");
  const deep = document.querySelector('[data-hy-start="deep"]');
  const deepTitle = document.querySelector("[data-hy-deep-title]");
  const deepDetail = document.querySelector("[data-hy-deep-detail]");
  const deepCompact = document.querySelector("[data-hy-deep-compact]");
  const single = document.querySelector("[data-hy-opt-single]");
  const quick = document.querySelector("[data-hy-alt-quick]");
  const review = document.querySelector('[data-hy-start="review"]');
  const reviewTitle = document.querySelector("[data-hy-review-title]");
  const reviewArrow = document.querySelector("[data-hy-review-arrow]");
  const forecastPanel = document.querySelector("#hy-review-forecast");
  const forecastEmpty = document.querySelector("[data-hy-forecast-empty]");
  const forecastList = document.querySelector("[data-hy-forecast-dates]");
  const forecastToggle = document.querySelector("[data-hy-forecast-toggle]");
  const forecastOffline = document.querySelector("[data-hy-forecast-offline]");
  const voluntary = document.querySelector("[data-hy-voluntary-review]");
  const voluntaryLesson = voluntary.querySelector("[data-hy-voluntary-lesson]");
  const voluntaryWrong = voluntary.querySelector("[data-hy-voluntary-wrong]");
  const voluntaryContext = voluntary.querySelector("[data-hy-voluntary-context]");
  const lessonRemainders = document.querySelector("[data-hy-lesson-remainders]");
  const moduleRoutes = document.querySelector(".home-module-nav");
  const progress = document.querySelector("[data-hy-progress]");
  const completed = document.querySelector("[data-hy-completed]");
  const track = document.querySelector("[data-hy-track]");
  const note = document.querySelector("[data-hy-progress-note]");
  const due = document.querySelector("[data-hy-due-label]");
  const listeningRecovery = document.querySelector("[data-hy-listening-recovery]");
  const recoveryScenario = listeningRecovery.querySelector("[data-hy-recovery-scenario]");
  const recoveryMessage = listeningRecovery.querySelector("[data-hy-recovery-message]");
  const nextSkill = document.querySelector("[data-hy-next-skill]");
  const nextSkillDetail = nextSkill.querySelector("[data-hy-next-skill-detail]");
  const extension = document.querySelector("[data-hy-module-extension]");
  const extensionSlugs = {
    13: "confirm-and-rephrase", 14: "aizuchi-and-storytelling", 15: "accepting-offers", 16: "ferry-ticket",
    17: "visiting-a-teacher", 18: "making-up-backstage", 19: "school-radio", 20: "repair-cafe-interview",
  };
  const resume = document.querySelector("[data-hy-resume]");
  const secondaryMakeup = document.querySelector("[data-hy-makeup]");
  const dueSummary = document.querySelector("[data-hy-due-summary]");
  const lastVisit = document.querySelector("[data-home-resume]");
  const lastVisitLink = lastVisit.querySelector("[data-last-visit-link]");
  const lastVisitTitle = lastVisit.querySelector("[data-last-visit-heading]");
  const resumeCardNumber = lastVisit.querySelector("[data-hy-resume-card]");
  const vocabulary = document.querySelector("[data-hy-vocab]");
  const vocabularyStats = document.querySelector("[data-hy-vocab-stats]");
  const vocabularyReview = document.querySelector("[data-hy-vocab-review]");
  const vocabularyContext = document.querySelector("[data-hy-vocab-context]");
  const cardProgress = document.querySelector("[data-hy-card-progress]");
  const cardStats = document.querySelector("[data-hy-card-stats]");
  const cardLink = document.querySelector("[data-hy-card-link]");
  const moduleCredit = document.querySelector("[data-hy-module-credit]");
  const moduleProgress = document.querySelector("#hy-module-progress");
  const grammarProgress = document.querySelector("[data-hy-grammar-progress]");
  const grammarStats = document.querySelector("[data-hy-grammar-stats]");
  const grammarHistory = document.querySelector("[data-hy-grammar-history]");
  const error = document.querySelector("[data-hy-error]");
  const memory = document.querySelector("[data-hy-memory]");
  const memoryCaption = memory.querySelector("[data-hy-memory-caption]");
  const memoryIntro = memory.querySelector("[data-hy-memory-intro]");
  const memoryLessons = memory.querySelector("[data-hy-memory-lessons]");
  const memoryExample = memory.querySelector("[data-hy-memory-example]");
  const memoryCourse = memory.querySelector("[data-hy-memory-course]");
  const memoryDate = memory.querySelector("[data-hy-memory-date]");
  const memoryCue = memory.querySelector("[data-hy-memory-cue]");
  const memoryAnswer = memory.querySelector("[data-hy-memory-answer]");
  const memorySample = memory.querySelector("[data-hy-memory-sample]");
  const memoryReason = memory.querySelector("[data-hy-memory-reason]");
  const memorySource = memory.querySelector("[data-hy-memory-source]");
  const memoryPages = memory.querySelector("[data-hy-memory-pages]");
  const memoryPosition = memory.querySelector("[data-hy-memory-position]");
  const memoryAudio = memory.querySelector("[data-hy-memory-audio]");
  const memoryButtons = memory.querySelector("[data-hy-memory-buttons]");
  const memoryOffline = memory.querySelector("[data-hy-memory-offline]");
  let memorySignature = "";
  let memorySamples = [];
  let memoryIndex = 0;
  let memorySampleKey = null;
  let forecastSignature = "";
  let remainderSignature = "";
  const lessons = [...lessonSelect.options].map(option => Number(option.value));
  let pinnedLesson = readLessonPin();
  let selectedLesson = classLesson;
  let lastPracticeLesson = null;
  let syncingModules = false;
  let userSelected = false;
  let continueToday = false;
  let dailyGoalReached = false;
  let nextAction = { lesson: classLesson, mode: "quick" };
  let reviewLesson = classLesson;
  let resumeSession = null;
  let cardRows = [];
  let vocabularyRows = [];
  const cardCatalog = JSON.parse(document.querySelector("#hy-card-catalog")?.textContent ?? "{}");

  function materialHref(lesson, mode, preview) {
    const source = preview?.href;
    if (typeof source === "string" && source.startsWith(`chapter-${lesson}-`) && !source.includes("/")) return source;
    return `chapter-${lesson}-${mode === "quick" && intro[lesson].teacherNote ? intro[lesson].teacherNote : fallbackPage[mode]}`;
  }

  function formatDue(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return null;
    const [, month, day] = date.split("-").map(Number);
    return `${month} 月 ${day} 日`;
  }

  function relativeDue(date) {
    const now = new Date();
    const dayKey = day => [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map(value => String(value).padStart(2, "0")).join("-");
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return date <= dayKey(now) ? "今天" : date === dayKey(tomorrow) ? "明天" : formatDue(date);
  }

  function readProgress(lesson, key) {
    try {
      return JSON.parse(localStorage.getItem(`jpy5.chapter${lesson}.${key}`));
    } catch {
      return null;
    }
  }

  function readLessonPin() {
    try {
      const lesson = Number(localStorage.getItem(lessonPinKey));
      return lesson !== classLesson && lessons.includes(lesson) ? lesson : null;
    } catch {
      return null;
    }
  }

  function setLessonPin(lesson) {
    try {
      if (lesson === null) localStorage.removeItem(lessonPinKey);
      else localStorage.setItem(lessonPinKey, String(lesson));
      if (readLessonPin() !== lesson) throw new Error("Lesson preference was not saved");
    } catch {
      error.textContent = "目前無法儲存課次選擇。";
      error.hidden = false;
      return false;
    }
    error.hidden = true;
    pinnedLesson = lesson;
    setLesson(pinnedLesson ?? classLesson);
    return true;
  }

  function renderLessonPreference() {
    const canPin = userSelected && selectedLesson !== classLesson && selectedLesson !== pinnedLesson;
    pinLesson.hidden = !canPin;
    lessonVisit.hidden = !canPin;
    followClass.hidden = !pinnedLesson;
    lessonPreference.hidden = !canPin && !pinnedLesson;
    if (canPin) pinLesson.textContent = "記住第 " + selectedLesson + " 課";
    if (pinnedLesson) followClass.setAttribute("aria-label", "取消記住第 " + pinnedLesson + " 課，改為跟班");
  }

  function renderLastVisitCard() {
    const href = lastVisitLink.getAttribute("href");
    const quizLesson = Number(/^chapter-(1[3-9]|20)-(?:quiz\.html(?:\?resume=1)?|history\.html)$/.exec(href)?.[1]);
    if (!lastVisit.hidden && quizLesson && lastVisitTitle.textContent === `第 ${quizLesson} 課・文法測驗`) {
      renderQuizVisit(quizLesson, href);
      return;
    }
    const grammarLesson = Number(/^chapter-(1[3-9]|20)-flashcards\.html(?:\?.*)?$/.exec(href)?.[1]);
    const grammar = !lastVisit.hidden && cardRows.find(row => row.lesson === grammarLesson);
    if (grammar) {
      const next = grammarCardHref(grammar);
      if (href !== next) lastVisitLink.href = next;
      lastVisitLink.firstElementChild.textContent = grammar.wrong ? "重溫" : "繼續";
      resumeCardNumber.hidden = false;
      resumeCardNumber.textContent = `已練 ${grammar.answered}／${grammar.total} 張` + (grammar.wrong ? `・${grammar.wrong} 張錯卡` : "");
      return;
    }
    if (grammarLesson && href.includes("?")) lastVisitLink.href = `chapter-${grammarLesson}-flashcards.html`;
    lastVisitLink.firstElementChild.textContent = "繼續";
    const lesson = Number(/^chapter-(1[3-9]|20)-vocabulary\.html$/.exec(href)?.[1]);
    const saved = !lastVisit.hidden && lesson ? readProgress(lesson, "vocabulary.cards.v2") : null;
    // The normal full-deck route opens at the same saved index. Other filters can clamp it.
    const index = saved?.section === "all" && saved?.filter === "all" ? saved.index : null;
    const known = Number.isInteger(index) && index > 0 && index < intro[lesson].words;
    resumeCardNumber.hidden = !known;
    resumeCardNumber.textContent = known ? "第 " + (index + 1) + " 張" : "";
  }

  function renderQuizVisit(lesson, href) {
    const candidate = readProgress(lesson, "quiz.history");
    const history = Array.isArray(candidate) ? candidate : [];
    const run = readProgress(lesson, "quiz.activeRun");
    const ids = run?.questionIds;
    const answers = run?.answers;
    // Only the quiz page has the original bank and can verify its signatures.
    // A structurally usable draft uses the quiz's own validated one-shot resume link.
    const pending = [0, 1].includes(run?.version ?? 0) && typeof run?.id === "string" && run.id !== "" && run.finished !== true
      && ["practice", "exam", "challenge"].includes(run.mode)
      && Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => typeof id === "string")
      && Array.isArray(run.signatures) && run.signatures.length === ids.length && run.signatures.every(value => typeof value === "string")
      && Number.isInteger(run.index) && run.index >= 0 && run.index < ids.length && Number.isInteger(run.revision) && run.revision > 0
      && answers && typeof answers === "object" && !Array.isArray(answers)
      && Object.entries(answers).every(([id, value]) => ids.includes(id) && Number.isInteger(value) && value >= 0)
      && ids.slice(0, run.index).every(id => Object.hasOwn(answers, id)) && !history.some(attempt => attempt?.id === run.id);
    const completed = history.filter(attempt => Number.isFinite(Date.parse(attempt?.date))
      && Number.isInteger(attempt.total) && attempt.total > 0 && Number.isInteger(attempt.score) && attempt.score >= 0 && attempt.score <= attempt.total)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
    const target = `chapter-${lesson}-` + (pending ? "quiz.html?resume=1" : completed ? "history.html" : "quiz.html");
    if (href !== target) lastVisitLink.href = target;
    lastVisitLink.firstElementChild.textContent = pending ? "返回" : completed ? "查看紀錄" : "開啟";
    resumeCardNumber.hidden = !pending && !completed;
    resumeCardNumber.textContent = pending ? `已答 ${Object.keys(answers).length}／${ids.length} 題`
      : completed ? `答對 ${completed.score}／${completed.total} 題` : "";
  }

  function vocabularyProgress(lesson, startOfToday, startOfTomorrow) {
    const record = readProgress(lesson, "vocabulary.cards.v2");
    let correct = 0;
    let wrong = 0;
    let today = 0;
    let at = 0;
    for (const [id, result] of Object.entries(record?.results ?? {})) {
      if (result === "right") correct++;
      else if (result === "wrong") wrong++;
      else continue;
      const stamp = record.ratingUpdatedAt?.[id];
      if (Number.isFinite(stamp) && stamp > 0 && stamp < startOfTomorrow) {
        at = Math.max(at, stamp);
        if (stamp >= startOfToday) today++;
      }
    }
    return { lesson, answered: correct + wrong, correct, wrong, today, at };
  }

  function grammarCardProgress(lesson, from, until) {
    const saved = readProgress(lesson, "flashcards");
    const patterns = cardCatalog[lesson] ?? [];
    const decks = {
      summary: patterns.map(([id]) => `summary-${id}`),
      examples: patterns.flatMap(([id, total]) => Array.from({ length: total }, (_, index) => `example-${id}-${index}`)),
    };
    const rows = Object.entries(decks).map(([deck, ids]) => {
      let answered = 0, wrong = 0, today = 0, at = 0;
      for (const id of ids) {
        const result = saved?.results?.[id];
        if (result !== "right" && result !== "wrong") continue;
        answered++;
        if (result === "wrong") wrong++;
        const stamp = saved.ratingUpdatedAt?.[id];
        if (Number.isFinite(stamp) && stamp > 0 && stamp < until) {
          at = Math.max(at, stamp);
          if (stamp >= from) today++;
        }
      }
      return { lesson, deck, total: ids.length, answered, wrong, today, at };
    });
    const current = rows.filter(row => row.answered).sort((a, b) => b.at - a.at || Number(b.deck === saved?.deck) - Number(a.deck === saved?.deck))[0];
    return current ? { ...current, today: rows.reduce((count, row) => count + row.today, 0) } : null;
  }

  function grammarCardHref(row) {
    return `chapter-${row.lesson}-flashcards.html` + (row.wrong ? `?practice=wrong&deck=${row.deck}` : "");
  }

  function readModuleActivity() {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    vocabularyRows = lessons.map(number => vocabularyProgress(number, today, tomorrow)).filter(row => row.answered);
    cardRows = lessons.map(number => grammarCardProgress(number, today, tomorrow)).filter(Boolean);
    return Math.max(0, ...[...vocabularyRows, ...cardRows].map(row => row.at));
  }

  function renderModulesProgress() {
    const lesson = nextAction.lesson;
    const todayCount = vocabularyRows.reduce((count, row) => count + row.today, 0);
    const vocab = vocabularyRows.find(row => row.lesson === lesson)
      ?? vocabularyRows.sort((a, b) => b.answered - a.answered)[0];
    vocabulary.hidden = !vocab;
    let credit = "";
    if (vocab) {
      const scope = vocab.lesson === lesson ? "" : `第 ${vocab.lesson} 課・`;
      credit = scope + `生字累計 ${vocab.answered} / ${intro[vocab.lesson].words} 詞`;
      vocabularyStats.textContent = credit + `・答對 ${vocab.correct} 詞`;
      vocabularyReview.hidden = !vocab.wrong;
      vocabularyReview.href = `chapter-${vocab.lesson}-vocabulary.html?practice=wrong`;
      vocabularyReview.textContent = `重練 ${vocab.wrong} 個錯詞 →`;
      vocabularyContext.href = `chapter-${vocab.lesson}-vocabulary.html?practice=context`;
    }

    const cards = cardRows.find(row => row.lesson === lesson) ?? [...cardRows].sort((a, b) => b.at - a.at)[0];
    cardProgress.hidden = !cards;
    if (cards) {
      const scope = cards.lesson === lesson ? "" : `第 ${cards.lesson} 課・`;
      const deck = cards.deck === "summary" ? "句型概要" : "例句練習";
      cardStats.textContent = scope + `${deck}記憶卡・已練 ${cards.answered}／${cards.total} 張`;
      cardLink.href = grammarCardHref(cards);
      cardLink.textContent = cards.wrong ? `重溫 ${cards.wrong} 張錯卡 →` : "繼續記憶卡 →";
      if (!credit) credit = scope + `記憶卡 ${cards.answered}／${cards.total} 張`;
    }

    let latest = null;
    for (const quizLesson of lessons) {
      const history = readProgress(quizLesson, "quiz.history");
      if (!Array.isArray(history)) continue;
      for (const attempt of history) {
        if (!Number.isInteger(attempt?.total) || attempt.total < 1 || !Number.isInteger(attempt.score)
          || attempt.score < 0 || attempt.score > attempt.total) continue;
        const time = Date.parse(attempt.date);
        if (Number.isFinite(time) && (!latest || time > latest.time)) latest = { quizLesson, time, attempt };
      }
    }
    grammarProgress.hidden = !latest;
    if (latest) {
      const scope = latest.quizLesson === lesson ? "" : `第 ${latest.quizLesson} 課・`;
      grammarStats.textContent = scope + `最近文法測驗・答對 ${latest.attempt.score} / ${latest.attempt.total} 題`;
      grammarHistory.href = `chapter-${latest.quizLesson}-history.html`;
      if (!credit) credit = scope + `文法答對 ${latest.attempt.score} / ${latest.attempt.total} 題`;
    }
    moduleCredit.hidden = moduleProgress.hidden = !vocab && !cards && !latest;
    const cardToday = cardRows.reduce((count, row) => count + row.today, 0);
    const todayCredit = [todayCount && `生字 ${todayCount} 詞`, cardToday && `記憶卡 ${cardToday} 張`].filter(Boolean);
    moduleCredit.textContent = todayCredit.length ? `今日${todayCredit.join("・")} ↓` : credit && credit + " ↓";
  }

  const plainExample = value => typeof value === "string"
    ? value.replace(/\{([^{}|]+)\|[^{}]+\}/gu, "$1").trim() : "";
  const memoryDateFormat = new Intl.DateTimeFormat("zh-Hant", { month: "long", day: "numeric" });

  function recalledSample(lesson, card, record) {
    // A changed source scenario cannot be recovered from older results that lack its version.
    if (card.legacyContext && (record.contextVersion == null || record.contextVersion !== card.contextVersion)) return null;
    const index = record.form ?? 0;
    const form = index === 0 ? card : card.forms?.[index - 1];
    if (!Number.isInteger(index) || index < 0 || !form) return null;
    const kind = form.kind ?? card.kind;
    const answer = plainExample(Array.isArray(form.options) ? form.options[form.answer] : form.answer);
    const cue = plainExample(kind === "listening" ? form.textClue || form.reviewScenario || form.title || form.prompt : form.prompt);
    const reason = plainExample(form.explanation || form.translation);
    const href = form.href || card.href;
    const date = new Date(record.at);
    if (!cue || !answer || !reason || !href || !Number.isFinite(date.getTime()) || record.at > Date.now()) return null;
    const lang = form.optionLanguage ?? card.optionLanguage ?? (kind === "listening" || /[ぁ-ゖァ-ヺ]/u.test(answer) ? "ja" : "zh-Hant");
    return { key: [lesson, card.id, index, record.at].join("/"), at: record.at, lesson, cue, answer, reason, href, lang };
  }

  function practiceMemory(lesson) {
    const records = readProgress(lesson, "hiyori.v1")?.cards;
    const cards = window.HiyoriDeck?.[lesson]?.cards ?? [];
    const row = { lesson, recalled: 0, self: 0, text: 0, samples: [] };
    for (const card of cards) {
      const record = records?.[card.id];
      if (!Number.isFinite(record?.at)) continue;
      if (record.result === "self" || record.result === "again") row.self++;
      if (record.result === "read") row.text++;
      if (record.result !== "correct" || !Number.isInteger(record.level) || record.level < 2) continue;
      row.recalled++;
      const sample = recalledSample(lesson, card, record);
      if (sample) row.samples.push(sample);
    }
    return row;
  }


  const audioScenes = {
    13: "聊天片段", 14: "動畫故事", 15: "聚會對話", 16: "朋友交談",
    17: "登門拜訪", 18: "家中對話", 19: "迎新會", 20: "人物訪談",
  };
  const lesson15Scenes = {
    "dialogue-1": "見面介紹", "dialogue-2": "聊起老店", "dialogue-3": "談到專長",
    "dialogue-4": "談到專長", "dialogue-5": "聚會閒談", "dialogue-6": "聚會閒談",
    "dialogue-7": "演出安排", "dialogue-8": "聚會對話", "invitation-excerpt": "完整對話",
  };

  function audioLabel(lesson, id) {
    const card = window.HiyoriDeck?.[lesson]?.cards.find(candidate => candidate.id === id);
    const title = card?.kind === "shadow" ? "跟讀片段" : lesson === classLesson ? lesson15Scenes[id] : null;
    const label = title ?? audioScenes[lesson];
    if (!Number.isFinite(card?.start)) return label;
    const seconds = Math.floor(card.start);
    return label + " " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }

  function audioButton(lesson, id, label, accessibleLabel = label) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.disabled = !navigator.onLine;
    button.setAttribute("aria-label", accessibleLabel);
    button.addEventListener("click", () => window.HiyoriPractice?.startPendingAudio(lesson, id));
    return button;
  }

  function renderMemoryAnswer() {
    const sample = memory.open && memoryExample.open && memoryAnswer.open ? memorySamples[memoryIndex] : null;
    memorySample.textContent = sample?.answer ?? "";
    memorySample.lang = sample?.lang ?? "zh-Hant";
    memoryReason.textContent = sample?.reason ?? "";
  }

  function showMemorySample(index) {
    memoryIndex = memorySamples.length ? (index + memorySamples.length) % memorySamples.length : 0;
    const sample = memorySamples[memoryIndex];
    if (memorySampleKey !== (sample?.key ?? null)) memoryAnswer.open = false;
    memorySampleKey = sample?.key ?? null;
    memoryExample.hidden = !sample;
    memoryPages.hidden = memorySamples.length < 2;
    memoryPosition.textContent = memorySamples.length > 1 ? (memoryIndex + 1) + "／" + memorySamples.length : "";
    memoryCourse.textContent = sample ? "第 " + sample.lesson + " 課" : "";
    const date = sample ? new Date(sample.at) : null;
    memoryDate.dateTime = date ? date.toISOString() : "";
    memoryDate.textContent = date ? memoryDateFormat.format(date) + " 記錄" : "";
    memoryCue.textContent = sample?.cue ?? "";
    if (sample) memorySource.href = materialHref(sample.lesson, "review", sample);
    else memoryExample.open = false;
    renderMemoryAnswer();
  }

  memoryAnswer.addEventListener("toggle", renderMemoryAnswer);
  for (const disclosure of [memory, memoryExample]) {
    disclosure.addEventListener("toggle", () => {
      if (disclosure.open) return;
      memoryAnswer.open = false;
      renderMemoryAnswer();
    });
  }
  memory.querySelector("[data-hy-memory-back]").addEventListener("click", () => showMemorySample(memoryIndex - 1));
  memory.querySelector("[data-hy-memory-next]").addEventListener("click", () => showMemorySample(memoryIndex + 1));

  function renderMemory(summaries) {
    if (document.querySelector("#hy-practice[open]")) return;
    const rows = lessons.map(practiceMemory).filter(row => row.recalled || row.self || row.text);
    const audio = [...summaries].flatMap(([lesson, summary]) => {
      const pending = [...(summary?.dueItems ?? []).filter(item => item.status === "待補聽"), ...(summary?.pendingAudioItems ?? [])];
      return [...new Set(pending.map(item => item.id))].map(id => ({ lesson, id }));
    });
    const online = navigator.onLine;
    const signature = JSON.stringify([rows, audio, online]);
    if (signature === memorySignature) return;
    memorySignature = signature;
    const focusInside = memory.contains(document.activeElement);
    const total = rows.reduce((count, row) => count + row.recalled, 0);
    const caption = [];
    if (total) caption.push(total + " 題隔日答對");
    if (audio.length) caption.push(audio.length + " 題待補聽");
    memory.hidden = !rows.length && !audio.length;
    memory.toggleAttribute("data-hy-memory-recalled", total > 0);
    memoryCaption.textContent = caption.join("・");
    memoryIntro.hidden = !rows.length;
    memoryLessons.replaceChildren(...rows.map(row => {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = "第 " + row.lesson + " 課";
      const facts = document.createElement("span");
      const values = [];
      if (row.recalled) values.push(row.recalled + " 題隔日答對");
      if (row.self) values.push(row.self + " 題自評");
      if (row.text) values.push(row.text + " 題文字練習");
      facts.textContent = values.join("・");
      item.append(label, facts);
      return item;
    }));
    memorySamples = rows.flatMap(row => row.samples).sort((a, b) => b.at - a.at);
    const previousSample = memory.open && memoryExample.open ? memorySampleKey : null;
    showMemorySample(Math.max(0, memorySamples.findIndex(sample => sample.key === previousSample)));

    memoryAudio.hidden = !audio.length;
    memoryOffline.hidden = online;
    memoryButtons.replaceChildren(...audio.map(({ lesson, id }) =>
      audioButton(lesson, id, "補聽第 " + lesson + " 課・" + audioLabel(lesson, id))));
    if (focusInside && (!memory.contains(document.activeElement) || !document.activeElement.getClientRects().length)) {
      (memory.hidden ? primary : memory.querySelector("summary")).focus();
    }
  }

  function showAdaptiveHeadline(goal) {
    const clauses = goal.match(/^([^，；]+[，；])(.+)$/u);
    const split = clauses && goal.length >= 14 && clauses[1].length <= 14 && clauses[2].length <= 14;
    headlineFirst.textContent = split ? clauses[1] : goal;
    headlineSecond.textContent = split ? clauses[2] : "";
  }

  function renderHero(practice, summaries, daily, activityAt) {
    const fixedLesson = userSelected || pinnedLesson !== null;
    const selectedResume = resumeSession?.lesson === selectedLesson ? resumeSession : null;
    const selectedDue = summaries.get(selectedLesson)?.due;
    const recommendedReview = selectedDue ? selectedLesson : fixedLesson ? null : reviewLesson;
    const reviewAction = summaries.get(recommendedReview)?.due ? { lesson: recommendedReview, mode: "review" } : null;
    const candidateResume = selectedResume ?? (!fixedLesson && !selectedDue ? resumeSession : null);
    const draft = candidateResume && practice?.preview(candidateResume.lesson, candidateResume.mode);
    const bareDraft = draft ? (draft.unattempted ?? draft.staleUnattempted) : summaries.get(candidateResume?.lesson)?.resumableStaleUnattempted;
    const recentCards = activityAt > 0 && activityAt >= (draft?.startedAt ?? draft?.updatedAt ?? Infinity);
    const makeupLesson = summaries.get(selectedLesson)?.makeUpRemaining ? selectedLesson
      : fixedLesson ? null : [lastPracticeLesson, ...lessons].find(lesson => summaries.get(lesson)?.makeUpRemaining > 0);
    const makeupAction = !dailyGoalReached && makeupLesson ? { lesson: makeupLesson, mode: "makeup" } : null;
    hero.toggleAttribute("data-hy-card-first", Boolean(bareDraft && recentCards && !reviewAction && !makeupAction));
    const competesWithDraft = action => action && (action.lesson !== candidateResume?.lesson || action.mode !== candidateResume?.mode);
    const recommendedResume = bareDraft && (competesWithDraft(reviewAction) || competesWithDraft(makeupAction) || recentCards || dailyGoalReached && !continueToday)
      ? null : candidateResume;
    const achieved = dailyGoalReached && !recommendedResume && !continueToday;
    const reviewedLesson = [lastPracticeLesson, selectedLesson, ...lessons].find(lesson => summaries.get(lesson)?.reviewedToday);
    const rest = !!reviewedLesson && daily.answered > 0 && !dailyGoalReached && !daily.due && !daily.retries
      && !resumeSession && !daily.makeup && !continueToday && (!fixedLesson || reviewedLesson === selectedLesson);
    const settled = achieved || rest;
    const defaultAction = { lesson: fixedLesson ? selectedLesson : rest ? reviewedLesson : lastPracticeLesson ?? selectedLesson, mode: "quick" };
    nextAction = recommendedResume ?? reviewAction ?? makeupAction ?? defaultAction;

    const { lesson, mode } = nextAction;
    const forecast = practice?.preview?.(lesson, mode);
    const extra = rest && daily.answered === 2 ? practice?.preview?.(lesson, "single") : null;
    single.hidden = extra?.total !== 1;
    if (!single.hidden) single.href = materialHref(lesson, "single", extra);
    const lessonIntro = intro[lesson];
    const fallbackTarget = window.HiyoriDeck?.[lesson]?.target ?? lessonIntro.pattern;
    const adapted = Boolean(forecast?.goal && (forecast.resumed || mode === "review" || mode === "makeup" || forecast.fresh === false || (forecast.fresh == null && forecast.target !== fallbackTarget)));
    const holdHint = mode === "review" || Boolean(adapted && !forecast.feedback
      && (forecast.canHint || forecast.nextKind === "listening" || forecast.nextKind === "shadow"));
    const listen = listeningType(forecast?.listeningLabel);
    const kind = listen ?? kindLabels[forecast?.nextKind];
    const safeGoal = forecast?.reviewGoal && !/[ぁ-ゖァ-ヺ]/.test(forecast.reviewGoal) ? forecast.reviewGoal : null;
    const specificGrammar = lesson === classLesson && (!adapted || forecast?.target === fallbackTarget);
    lessonSelect.value = String(fixedLesson ? selectedLesson : lesson);
    hero.classList.toggle("hy-hero-adapted", (adapted && !recommendedResume) || settled);
    if (achieved) {
      headlineFirst.textContent = "今天達標了。";
      headlineSecond.textContent = "";
      topic.textContent = "三題目標";
    } else if (rest) {
      headlineFirst.textContent = "今日複習完成。";
      headlineSecond.textContent = "";
      topic.textContent = "可以先休息";
    } else if (recommendedResume) {
      headlineFirst.textContent = lessonIntro.title[0];
      headlineSecond.textContent = lessonIntro.title[1];
      topic.textContent = listen ?? modeLabels[mode];
    } else if (holdHint) {
      showAdaptiveHeadline(safeGoal ?? recallGoals[forecast?.nextKind] ?? "先回想，再核對。");
      topic.textContent = listen ?? (mode === "makeup" ? "今日補練" : kind ?? "複習");
    } else {
      if (adapted) showAdaptiveHeadline(safeGoal ?? forecast.goal);
      else {
        headlineFirst.textContent = lessonIntro.title[0];
        headlineSecond.textContent = lessonIntro.title[1];
      }
      if (mode === "makeup") topic.textContent = "今日補練";
      else if (recommendedResume || mode === "review") topic.textContent = kind ?? modeLabels[mode];
      else topic.textContent = specificGrammar ? "文法⑧" : adapted ? kind ?? "新題組" : "會話";
    }

    const redundantTarget = adapted && safeGoal && forecast.target === "重溫文法";
    const target = settled || holdHint || redundantTarget ? "" : forecast?.target ?? fallbackTarget;
    pattern.closest(".hy-hero-pattern").hidden = !target;
    pattern.firstElementChild.textContent = target;
    pattern.firstElementChild.lang = /[ぁ-ゖァ-ヺ]/.test(target) ? "ja" : "zh-Hant";
    pattern.href = specificGrammar ? "chapter-" + lesson + "-" + lessonIntro.note : materialHref(lesson, mode, forecast);
    pattern.setAttribute("aria-label", target + (specificGrammar ? "，查看第 15 課文法⑧筆記" : "，查看第 " + lesson + " 課教材"));

    const planDetails = [];
    const lessonSummary = summaries.get(lesson);
    const reviewBeforeMakeup = !settled && mode === "review" && lessonSummary?.due > 0 && lessonSummary.makeUpRemaining > 0;
    const allRetries = reviewBeforeMakeup && lessonSummary.dueItems?.length === lessonSummary.due
      && lessonSummary.dueItems.every(item => item.status === "答錯待重試");
    if (settled) {
      planDetails.push("今天已練 " + daily.answered + " 題");
      if (daily.due > daily.audioToday) planDetails.push("今天可重溫 " + (daily.due - daily.audioToday) + " 題");
      if (rest && !single.hidden) planDetails.push("三題小目標還差 1 題");
      if (daily.audioToday) planDetails.push("今天可補聽 " + daily.audioToday + " 題");
      if (daily.audioNext) planDetails.push(relativeDue(daily.audioNext.date) + "補聽 " + daily.audioNext.count + " 題");
    } else if (reviewBeforeMakeup) {
      planDetails.push(`先${allRetries ? "重試" : "重溫"} ${lessonSummary.due} 題，再補練 ${lessonSummary.makeUpRemaining} 題。`);
    } else if (recommendedResume && Number.isInteger(forecast?.answered) && !forecast.retry) {
      if (dailyGoalReached) planDetails.push("已達成今日目標");
      if (forecast.queuedRetries) planDetails.push("本輪結束再試 " + forecast.queuedRetries + " 題");
    } else if (mode === "makeup") {
      planDetails.push("補回今天略過的題目。");
    } else if (holdHint) {
      planDetails.push("先試着回想，提示留在題內。");
    }
    plan.textContent = planDetails.join("・");
    plan.hidden = !planDetails.length;

    primary.toggleAttribute("data-hy-achieved", achieved);
    primary.toggleAttribute("data-hy-review-cleared", rest);
    primary.href = settled ? "#hy-review-forecast" : materialHref(lesson, mode, forecast);
    if (settled) {
      delete primary.dataset.hyStart;
      primaryLabel.textContent = "查看複習安排";
      primary.setAttribute("aria-controls", "hy-review-forecast");
      primary.setAttribute("aria-expanded", String(!forecastPanel.hidden));
    } else {
      primary.dataset.hyStart = mode;
      primary.removeAttribute("aria-controls");
      primary.removeAttribute("aria-expanded");
      if (recommendedResume && forecast?.feedback) primaryLabel.textContent = "回看第 " + forecast.position + " 題，再繼續";
      else if (recommendedResume && forecast?.position) {
        primaryLabel.textContent = (forecast.retry ? "重試" : "續練") + "第 " + forecast.position + " 題";
      } else if (recommendedResume) primaryLabel.textContent = "繼續練習";
      else if (mode === "makeup") primaryLabel.textContent = "補練 " + (forecast?.total ?? summaries.get(lesson).makeUpRemaining) + " 題";
      else if (allRetries) primaryLabel.textContent = `重試 ${lessonSummary.due} 題`;
      else primaryLabel.textContent = mode === "review" ? "開始到期複習" : "第 " + lesson + " 課短練";
    }

    const details = [];
    if (!settled && !recommendedResume) {
      if (mode === "review") details.push("本輪 " + (forecast?.total ?? summaries.get(lesson).due) + " 題");
      if (mode === "quick") details.push((forecast?.total || 3) + " 題");
      if (forecast?.minutes) details.push("約 " + forecast.minutes + " 分鐘");
      else if (mode === "quick") details.push("約 3 分鐘");
    }
    primaryDetail.textContent = details.join("・");
    primaryDetail.hidden = !details.length;
    quick.hidden = !settled && (mode === "quick" || mode === "makeup");
    const shortResume = resumeSession?.lesson === lesson && resumeSession.mode === "quick";
    quick.firstChild.textContent = rest ? "開始短練 " : achieved ? (shortResume ? "接續本輪（選做） " : "再練一輪（選做） ") : "改做短練 ";
    quick.href = materialHref(lesson, "quick");
    deep.href = materialHref(lesson, "deep");
    deep.hidden = primary.dataset.hyStart === "deep";
    hero.toggleAttribute("data-hy-ordered-work", Boolean(reviewBeforeMakeup));
    renderDeepPreview(practice, lesson, lessonSummary);
  }

  function renderDeepPreview(practice, lesson, summary) {
    const preview = practice?.preview?.(lesson, "deep");
    const labels = { choice: "語境辨析", listening: "聽辨", shadow: "跟讀", transfer: "造句", dialogue: "對話" };
    const activities = [...new Set((summary?.completedToday || preview?.resumed ? preview?.activities ?? [] : []).map(step => {
      if (step.kind === "listening") {
        const type = listeningType(step.listeningLabel) ?? "片段聽辨";
        return step.seconds ? `${step.seconds} 秒${type}` : type;
      }
      return step.twoRoles ? "對話" : labels[step.kind];
    }).filter(Boolean))];
    const total = preview?.total || window.HiyoriDeck?.[lesson]?.deep.length || 5;
    const hasShadow = preview?.activities?.some(step => step.kind === "shadow");
    const hasListening = preview?.activities?.some(step => step.kind === "listening");
    const adjusted = preview?.resumed || Boolean(summary?.completedToday && total < (window.HiyoriDeck?.[lesson]?.deep.length ?? total));
    const count = preview?.resumed ? preview.activities.length + (preview.queuedRetries ?? 0) : total;
    deepCompact.firstElementChild.textContent = (adjusted ? "餘 " : "") + count + " 題・";
    deepCompact.lastElementChild.textContent = hasListening && hasShadow ? "聽辨及跟讀"
      : hasListening ? "含聽辨" : hasShadow ? "含跟讀" : activities.length ? "語境與表達" : "聽辨與表達";
    deepTitle.textContent = summary?.due || summary?.makeUpRemaining ? "深入練習・選做"
      : activities.length && summary?.completedToday ? "接續深入練習" : "深入練習";
    if (!activities.length) {
      deepDetail.textContent = total + " 題" + (hasShadow ? "・含跟讀" : "・聽辨與表達");
      return;
    }
    const visible = activities.slice(0, 3);
    deepDetail.replaceChildren(total + " 題・", ...visible.map((text, index) => {
      const label = document.createElement("span");
      const last = index === visible.length - 1;
      label.textContent = text + (last ? (activities.length > 3 ? "等" : "") : "、");
      return label;
    }));
  }

  function showForecast(open) {
    if (review.hasAttribute("aria-controls")) {
      review.setAttribute("aria-expanded", String(open));
      reviewArrow.textContent = open ? "⌃" : "⌄";
    }
    if (primary.hasAttribute("aria-controls")) primary.setAttribute("aria-expanded", String(open));
    forecastToggle.setAttribute("aria-expanded", String(open));
    forecastToggle.lastElementChild.textContent = open ? "⌃" : "⌄";
    forecastPanel.hidden = !open;
  }

  const reviewCategories = window.HiyoriPractice?.reviewLabels ?? {
    audio: "待補聽", self: "表達自評", recovery: "更正後重溫", recall: "回想與辨析"
  };

  function renderVoluntaryReview() {
    const selected = vocabularyRows.find(row => row.lesson === nextAction.lesson);
    const wrong = selected?.wrong ? selected : [...vocabularyRows].sort((a, b) => b.at - a.at).find(row => row.wrong);
    const row = wrong ?? selected;
    voluntary.hidden = !row;
    if (!row) return 0;
    voluntaryLesson.textContent = `第 ${row.lesson} 課`;
    voluntaryWrong.hidden = !row.wrong;
    voluntaryWrong.href = `chapter-${row.lesson}-vocabulary.html?practice=wrong`;
    voluntaryWrong.textContent = `重練 ${row.wrong} 個錯詞 →`;
    voluntaryContext.href = `chapter-${row.lesson}-vocabulary.html?practice=context`;
    voluntaryContext.textContent = "情境回想 →";
    return row.wrong;
  }

  function forecastDay(date, today, rows) {
    const item = document.createElement("li");
    const dateHeading = document.createElement("h3");
    const time = document.createElement("time");
    time.dateTime = date;
    time.textContent = date === today ? "今天可複習" : formatDue(date);
    dateHeading.append(time, " · " + rows.reduce((count, [, items]) => count + items.length, 0) + " 題");
    item.append(dateHeading);
    for (const [lesson, items] of rows) {
      const lessonRow = document.createElement("div");
      const label = document.createElement("p");
      const title = document.createElement("strong");
      title.textContent = "第 " + lesson + " 課";
      const categories = Object.entries(reviewCategories).map(([key, name]) => {
        const matching = items.filter(entry => entry.category === key && (key !== "recall" || !entry.listeningLabel));
        const correctedKinds = key === "recovery" ? [...new Set(matching.map(item => item.listeningLabel).filter(Boolean))] : [];
        const detail = correctedKinds.length ? "（" + correctedKinds.join("、") + "）" : "";
        return matching.length ? name + " " + matching.length + " 題" + detail : "";
      }).filter(Boolean);
      const listening = items.filter(item => item.category === "recall" && item.listeningLabel);
      for (const label of listeningLabels) {
        const count = listening.filter(item => item.listeningLabel === label).length;
        if (count) categories.push(`${label} ${count} 題`);
      }
      label.append(title, " · " + categories.join("・"));
      lessonRow.append(label);
      const audio = items.filter(entry => entry.category === "audio");
      if (audio.length) {
        const clips = document.createElement("ul");
        for (const { id, title, listeningLabel } of audio) {
          const clip = document.createElement("li");
          const label = title && !/[ぁ-ゖァ-ヺ]/.test(title) ? title : audioLabel(lesson, id);
          clip.append((listeningLabel ? listeningLabel + "・" : "") + label,
            audioButton(lesson, id, "現在補聽", "現在補聽第 " + lesson + " 課・" + label));
          clips.append(clip);
        }
        lessonRow.append(clips);
      }
      item.append(lessonRow);
    }
    return item;
  }

  function renderForecast(summaries, noDue) {
    const primaryStartsReview = primary.dataset.hyStart === "review" && nextAction.lesson === reviewLesson;
    const primaryShowsForecast = primary.hasAttribute("aria-controls");
    const scheduleOnBoard = noDue || primaryStartsReview;
    review.hidden = scheduleOnBoard && primaryShowsForecast;
    dueSummary.hidden = !review.hidden;
    if (review.hidden) dueSummary.textContent = due.textContent;
    if (scheduleOnBoard) {
      reviewTitle.textContent = "複習安排";
      review.href = "#hy-review-forecast";
      review.setAttribute("aria-controls", "hy-review-forecast");
    } else {
      review.removeAttribute("aria-expanded");
      review.removeAttribute("aria-controls");
      reviewTitle.textContent = "到期複習";
      reviewArrow.textContent = "↗";
    }
    forecastToggle.hidden = scheduleOnBoard || primaryShowsForecast;
    showForecast(!forecastPanel.hidden);
    if (document.querySelector("#hy-practice[open]")) return;

    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
    const days = new Map();
    for (const [lesson, row] of summaries) {
      const items = [
        ...(row?.dueItems ?? []).map(item => ({ ...item, date: today })),
        ...(row?.upcomingItems ?? [])
      ];
      for (const { id, date, category, title, listeningLabel } of items) {
        if (!formatDue(date) || !Object.hasOwn(reviewCategories, category)) continue;
        if (!days.has(date)) days.set(date, new Map());
        const byLesson = days.get(date);
        if (!byLesson.has(lesson)) byLesson.set(lesson, []);
        byLesson.get(lesson).push({ id, category, title: category === "audio" ? title : "", listeningLabel: listeningType(listeningLabel) });
      }
    }
    const sortedDays = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => [date, [...rows]]);
    const signature = JSON.stringify([sortedDays, navigator.onLine]);
    if (signature === forecastSignature) return;
    forecastSignature = signature;
    const focusInside = forecastList.contains(document.activeElement);
    const rows = sortedDays.map(([date, byLesson]) => forecastDay(date, today, byLesson));
    forecastList.replaceChildren(...rows);
    forecastList.hidden = !rows.length;
    forecastEmpty.hidden = Boolean(rows.length);
    forecastOffline.hidden = navigator.onLine || !forecastList.querySelector("button");
    if (focusInside && !forecastList.contains(document.activeElement)) {
      (review.hidden ? primary : scheduleOnBoard ? review : forecastToggle.hidden ? primary : forecastToggle).focus();
    }
  }

  function renderNextSkill(summaries) {
    const items = [...summaries].flatMap(([lesson, summary]) => summary?.completedToday
      ? [...(summary.dueItems ?? []), ...(summary.upcomingItems ?? [])].map(item => ({ lesson, ...item })) : []);
    items.sort((a, b) => a.date.localeCompare(b.date));
    const makeupLesson = [nextAction.lesson, ...lessons].find(lesson => summaries.get(lesson)?.makeUpRemaining);
    const makeup = makeupLesson && window.HiyoriPractice?.preview(makeupLesson, "makeup");
    const missedAudio = !items.some(item => item.category === "audio") && makeup?.nextKind === "listening";
    const next = items[0];
    nextSkill.hidden = hero.hasAttribute("data-hy-ordered-work") || !listeningRecovery.hidden || (!next && !missedAudio);
    if (nextSkill.hidden) return;
    if (missedAudio) {
      const scene = makeup.reviewGoal && !/[ぁ-ゖァ-ヺ]/.test(makeup.reviewGoal) ? makeup.reviewGoal : "聽清片段再核對意思";
      nextSkillDetail.textContent = `第 ${makeupLesson} 課・補聽・${scene}`;
      return;
    }
    const { lesson, id, form, kind, category } = next;
    const sameDay = items.filter(item => item.date === next.date && item.lesson === lesson);
    const audioCount = sameDay.filter(item => item.category === "audio").length;
    if (sameDay.length > 1 && audioCount) {
      nextSkillDetail.textContent = relativeDue(next.date) + "・第 " + lesson + " 課・" + sameDay.length + " 題，含 " + audioCount + " 題補聽";
      return;
    }
    const card = window.HiyoriDeck?.[lesson]?.cards.find(item => item.id === id);
    const material = form > 0 ? card?.forms?.[form - 1] : card;
    const scene = kind === "listening" ? material?.preRevealGoal : material?.reviewScenario;
    const safeScene = scene && !/[ぁ-ゖァ-ヺ]/.test(scene) ? scene : "";
    const goal = category === "audio" ? "補聽" : listeningType(next.listeningLabel) ?? kindLabels[kind] ?? "回想與辨析";
    const detail = safeScene || (category === "audio" ? "聽清片段再核對意思" : next.action);
    nextSkillDetail.textContent = `${relativeDue(next.date)}・第 ${lesson} 課・${goal}` + (detail ? `・${detail}` : "");
  }

  function renderLessonRemainders(summaries) {
    const rows = [];
    for (const [lesson, summary] of summaries) {
      if (!summary || lesson === nextAction.lesson) continue;
      const actions = [];
      const { resumableMode, makeUpRemaining, due, pendingAudioItems } = summary;
      const advertisedReview = lesson === reviewLesson && due > 0;
      if (Object.hasOwn(modeLabels, resumableMode) && !(advertisedReview && resumableMode === "review")) actions.push([resumableMode, "接續" + modeLabels[resumableMode]]);
      if (makeUpRemaining && resumableMode !== "makeup") actions.push(["makeup", "補練 " + makeUpRemaining + " 題"]);
      if (due && !advertisedReview && resumableMode !== "review") actions.push(["review", "複習 " + due + " 題"]);
      if (pendingAudioItems?.length) actions.push(["audio", "待補聽 " + pendingAudioItems.length + " 題"]);
      if (actions.length) rows.push([lesson, actions]);
    }
    const section = lessonRemainders.parentElement;
    const cardFirst = hero.hasAttribute("data-hy-card-first");
    if (cardFirst && section.previousElementSibling !== moduleRoutes) moduleRoutes.after(section);
    else if (!cardFirst && section.nextElementSibling !== forecastPanel) forecastPanel.before(section);
    section.hidden = !rows.length;
    const signature = JSON.stringify(rows);
    if (signature === remainderSignature) return;
    remainderSignature = signature;
    const hadFocus = lessonRemainders.contains(document.activeElement);
    lessonRemainders.replaceChildren(...rows.map(([lesson, actions]) => {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      const scope = "第 " + lesson + " 課";
      label.textContent = scope;
      item.append(label);
      for (const [mode, text] of actions) {
        const link = document.createElement("a");
        link.textContent = text;
        link.setAttribute("aria-label", scope + "・" + text);
        if (mode === "audio") {
          link.href = "#hy-review-forecast";
          link.addEventListener("click", () => showForecast(true));
        } else {
          link.href = materialHref(lesson, mode);
          bindStart(link, () => ({ lesson, mode }));
        }
        item.append(link);
      }
      return item;
    }));
    if (hadFocus && !document.querySelector("#hy-practice[open]")) {
      (lessonRemainders.querySelector("a") ?? primary).focus({ preventScroll: true });
    }
  }

  function renderListeningRecovery(summaries) {
    const newest = [...summaries].filter(([, row]) => Number.isFinite(row?.listeningRecovery?.at))
      .sort(([, a], [, b]) => b.listeningRecovery.at - a.listeningRecovery.at)[0];
    listeningRecovery.hidden = !newest;
    if (!newest) return;
    const [lesson, { listeningRecovery: recovered }] = newest;
    const scenario = [recovered.scenario, recovered.title].find(text => typeof text === "string" && text && !/[ぁ-ゖァ-ヺ]/.test(text));
    recoveryScenario.textContent = `第 ${lesson} 課` + (scenario ? "・" + scenario : "・會話片段");
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const dateKey = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, "0")).join("-");
    const next = recovered.nextDate === dateKey(tomorrow) ? "明天再確認"
      : recovered.nextDate <= dateKey(now) ? "可以再次確認"
      : formatDue(recovered.nextDate) && formatDue(recovered.nextDate) + "再確認";
    recoveryMessage.textContent = "上次聽錯，今天已答對" + (next ? "，" + next : "") + "。";
  }

  function findResume(practice, summaries) {
    const options = [selectedLesson, ...lessons.filter(lesson => lesson !== selectedLesson)].flatMap(lesson => {
      const summary = summaries.get(lesson);
      const mode = summary?.resumableMode;
      if (!Object.hasOwn(modeLabels, mode)) return [];
      const untouched = summary.resumableUnattempted;
      if (untouched) {
        const drafts = Object.keys(modeLabels).filter(other => other !== mode).flatMap(other => {
          const preview = practice.preview(lesson, other);
          return preview?.resumed && !preview.unattempted ? [{ mode: other, at: preview.updatedAt ?? 0 }] : [];
        });
        const attempted = drafts.sort((a, b) => b.at - a.at)[0];
        if (attempted) return [{ lesson, mode: attempted.mode, untouched: false }];
      }
      return [{ lesson, mode, untouched }];
    });
    const fixed = userSelected || pinnedLesson !== null;
    if (fixed) return options.find(option => option.lesson === selectedLesson) ?? null;
    return options.find(option => !option.untouched) ?? options[0] ?? null;
  }

  function renderProgress() {
    const practice = window.HiyoriPractice;
    const activityAt = readModuleActivity();
    const summaries = new Map(lessons.map(lesson => [lesson, practice?.summary(lesson)]));
    const summary = summaries.get(selectedLesson);
    const reviewElsewhere = lessons.find(lesson => lesson !== selectedLesson && summaries.get(lesson)?.due > 0);
    reviewLesson = summary?.due ? selectedLesson : reviewElsewhere ?? selectedLesson;
    resumeSession = findResume(practice, summaries);
    const { lesson: resumeLesson, mode: resumeMode } = resumeSession ?? {};

    const all = [...summaries.values()];
    const answered = all.reduce((count, row) => count + (row?.completedToday ?? 0), 0);
    dailyGoalReached = answered >= 3;
    if (!dailyGoalReached) continueToday = false;
    const nextDate = all.map(row => row?.nextDue).filter(Boolean).sort()[0];
    const nextDue = formatDue(nextDate);
    const nextItems = all.flatMap(row => row?.upcomingItems ?? []).filter(item => item.date === nextDate);
    const upcoming = nextItems.length;
    const totalDue = all.reduce((count, row) => count + (row?.due ?? 0), 0);
    const audioToday = all.reduce((count, row) => count + (row?.dueItems?.filter(item => item.status === "待補聽").length ?? 0), 0);
    const futureAudio = all.flatMap(row => row?.pendingAudioItems ?? []).sort((a, b) => a.date.localeCompare(b.date));
    const audioNext = futureAudio.length ? { date: futureAudio[0].date, count: futureAudio.filter(item => item.date === futureAudio[0].date).length } : null;
    const audio = audioToday + futureAudio.length;
    const retries = all.reduce((count, row) => count + (row?.pendingRetries ?? 0), 0);
    const makeup = all.some(row => row?.makeUpRemaining > 0);
    const todayCleared = !totalDue && !retries && all.some(row => row?.reviewedToday);
    renderHero(practice, summaries, { answered, due: totalDue, audioToday, audioNext, retries, makeup }, activityAt);
    renderLessonPreference();
    renderLessonRemainders(summaries);
    synchronizeModules();
    renderModulesProgress();
    renderLastVisitCard();
    renderMemory(summaries);
    renderListeningRecovery(summaries);
    renderNextSkill(summaries);
    const wrongWords = renderVoluntaryReview();
    forecastEmpty.textContent = voluntary.hidden ? "完成一輪題組後，這裏會按練習結果顯示複習日期。" : "目前沒有安排題組的複習日期。";
    if (!summary) return;

    const reviewDue = summaries.get(reviewLesson)?.due ?? 0;
    if (reviewDue) {
      const scope = reviewLesson === selectedLesson ? reviewDue + " 題待複習" : `第 ${reviewLesson} 課有 ${reviewDue} 題到期`;
      due.textContent = scope + (totalDue > reviewDue ? "｜各課共 " + totalDue + " 題" : "");
    } else if (retries) due.textContent = "暫無其他到期題目";
    else if (nextDue && upcoming) {
      const pendingAudio = nextItems.filter(item => item.category === "audio").length;
      const prefix = todayCleared ? "今日已清・" : "";
      const pending = pendingAudio ? "・其中 " + pendingAudio + " 題待補聽" : "";
      const dateLabel = document.createElement("span");
      dateLabel.textContent = nextDue;
      const countLabel = document.createElement("span");
      countLabel.textContent = "有 " + upcoming + " 題";
      due.replaceChildren(prefix, dateLabel, countLabel, pending);
    } else if (todayCleared) due.textContent = "今日已清";
    else if (audio) due.textContent = "待補聽 " + audio + " 題";
    else if (wrongWords) due.textContent = `${wrongWords} 個錯詞可重溫`;
    else due.textContent = "題組暫無到期題目";
    review.href = materialHref(reviewLesson, "review");
    renderForecast(summaries, !totalDue);

    const target = Math.min(answered, 3);
    completed.textContent = answered;
    track.setAttribute("aria-valuenow", target);
    track.setAttribute("aria-valuetext", "今日題組練習 " + answered + " 題，目標 3 題");
    [...track.children].forEach((stop, index) => stop.classList.toggle("is-visited", index < target));
    if (answered >= 3) note.textContent = "達成三題小目標";
    else note.textContent = "三題小目標";

    const makeupCount = summaries.get(nextAction.lesson)?.makeUpRemaining;
    secondaryMakeup.hidden = !makeupCount || primary.dataset.hyStart === "makeup";
    if (!secondaryMakeup.hidden) {
      secondaryMakeup.href = materialHref(nextAction.lesson, "makeup");
      secondaryMakeup.textContent = `補練 ${makeupCount} 題 →`;
    }
    const represented = resumeMode === "deep" && !deep.hidden || resumeMode === "quick" && !quick.hidden
      || resumeMode === "makeup" && !secondaryMakeup.hidden || resumeMode === "review" && !review.hidden && !review.hasAttribute("aria-controls");
    resume.hidden = !resumeSession || nextAction === resumeSession || represented || resumeLesson !== nextAction.lesson;
    if (!resume.hidden) {
      resume.href = materialHref(resumeLesson, resumeMode);
      const scope = resumeLesson === nextAction.lesson ? "" : "第 " + resumeLesson + " 課";
      resume.textContent = "接續" + scope + modeLabels[resumeMode] + " →";
    }

    for (const select of [lessonSelect, moduleSelect]) {
      for (const option of select.options) {
        const lesson = Number(option.value);
        const row = summaries.get(lesson);
        const status = row?.makeUpRemaining ? "・補練 " + row.makeUpRemaining + " 題"
          : lesson === nextAction.lesson ? "" : row?.due ? "・複習 " + row.due + " 題" : row?.resumable ? "・可接續" : "";
        option.textContent = "第 " + lesson + " 課" + status;
      }
    }
    progress.hidden = false;
  }


  let midnightTimer;
  function scheduleDayRefresh() {
    window.clearTimeout(midnightTimer);
    const now = new Date();
    const currentDay = now.toDateString();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    midnightTimer = window.setTimeout(() => {
      // A paused or fixed clock should not keep rearming the same midnight.
      if (new Date().toDateString() === currentDay) return;
      if (!document.hidden) renderProgress();
      scheduleDayRefresh();
    }, midnight - now + 40);
  }

  function refreshWhenVisible() {
    if (document.hidden) return;
    renderProgress();
    scheduleDayRefresh();
  }

  function synchronizeModules() {
    const lesson = String(userSelected || pinnedLesson !== null ? selectedLesson : nextAction.lesson);
    extension.href = `article-lesson-${lesson}-${extensionSlugs[lesson]}.html`;
    extension.setAttribute("aria-label", `本課延伸，第 ${lesson} 課`);
    moduleSelect.dataset.homeLesson = lesson;
    if (moduleSelect.disabled || moduleSelect.value === lesson) return;
    syncingModules = true;
    moduleSelect.value = lesson;
    moduleSelect.dispatchEvent(new Event("change"));
    syncingModules = false;
  }

  function setLesson(lesson, explicit = false) {
    if (!lessons.includes(lesson)) return;
    selectedLesson = lesson;
    userSelected = explicit;
    if (!explicit) lastPracticeLesson = null;
    continueToday = explicit && dailyGoalReached;
    renderProgress();
  }

  function start(lesson, mode) {
    if (window.HiyoriPractice?.start({ lesson, mode }) !== true) return false;
    lastPracticeLesson = lesson;
    return true;
  }

  function bindStart(link, sessionFor) {
    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const session = sessionFor();
      if (link.getAttribute("aria-disabled") === "true" || (session && start(session.lesson, session.mode))) {
        event.preventDefault();
      }
    });
  }
  function bindForecast(link) {
    link.addEventListener("click", event => {
      if (!link.hasAttribute("aria-controls") || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      showForecast(forecastPanel.hidden);
      if (!forecastPanel.hidden) forecastPanel.scrollIntoView({ block: "nearest" });
    });
  }
  bindForecast(primary);
  bindForecast(review);
  bindForecast(forecastToggle);
  bindStart(primary, () => nextAction);
  bindStart(single, () => ({ lesson: nextAction.lesson, mode: "single" }));
  bindStart(quick, () => ({ lesson: nextAction.lesson, mode: "quick" }));
  bindStart(deep, () => ({ lesson: nextAction.lesson, mode: "deep" }));
  bindStart(review, () => ({ lesson: reviewLesson, mode: "review" }));
  bindStart(secondaryMakeup, () => ({ lesson: nextAction.lesson, mode: "makeup" }));
  bindStart(resume, () => resumeSession);
  document.querySelector("#hy-practice").addEventListener("close", () => {
    if (deep.hidden && document.activeElement === document.body) primary.focus({ preventScroll: true });
  });

  lessonSelect.disabled = false;
  lessonSelect.addEventListener("change", () => setLesson(Number(lessonSelect.value), true));
  moduleSelect.addEventListener("change", () => {
    if (!syncingModules) setLesson(Number(moduleSelect.value), true);
  });
  if (moduleSelect.disabled) {
    const moduleReady = new MutationObserver(() => {
      if (moduleSelect.disabled) return;
      moduleReady.disconnect();
      synchronizeModules();
    });
    moduleReady.observe(moduleSelect, { attributes: true, attributeFilter: ["disabled"] });
  }

  pinLesson.addEventListener("click", () => {
    if (setLessonPin(selectedLesson)) followClass.focus({ preventScroll: true });
  });
  followClass.addEventListener("click", () => {
    if (setLessonPin(null)) lessonSelect.focus({ preventScroll: true });
  });
  const visitObserver = new MutationObserver(renderLastVisitCard);
  visitObserver.observe(lastVisitLink, { attributes: true, attributeFilter: ["href"] });
  visitObserver.observe(lastVisit, { attributes: true, attributeFilter: ["hidden"] });
  setLesson(pinnedLesson ?? classLesson);
  scheduleDayRefresh();
  window.addEventListener("hy:progress", renderProgress);
  function resetOwnerView() {
    memory.open = false;
    memoryAnswer.open = false;
    memorySamples = [];
    memorySignature = "";
    showMemorySample(0);
    pinnedLesson = readLessonPin();
    setLesson(pinnedLesson ?? classLesson);
  }
  window.addEventListener("hy:owner", resetOwnerView);
  window.addEventListener("online", renderProgress);
  window.addEventListener("offline", renderProgress);
  window.addEventListener("storage", event => {
    if (!event.key || event.key === "jpy5-sync-local-owner") resetOwnerView();
    else if (event.key === lessonPinKey) {
      pinnedLesson = readLessonPin();
      if (userSelected) renderLessonPreference();
      else setLesson(pinnedLesson ?? classLesson);
    } else if (/\.(?:flashcards|vocabulary\.cards\.v2|quiz\.(?:history|activeRun))$/.test(event.key)) renderProgress();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) setLesson(pinnedLesson ?? classLesson);
    else renderProgress();
    scheduleDayRefresh();
  });
  document.addEventListener("visibilitychange", refreshWhenVisible);
  window.addEventListener("focus", refreshWhenVisible);

  const url = new URL(location.href);
  const requestedModes = url.searchParams.getAll("practice");
  const requestedLessons = url.searchParams.getAll("lesson");
  const userStarted = window.HiyoriStartBoot?.finish((lesson, mode) => {
    setLesson(lesson, true);
    return start(lesson, mode);
  });
  if (!requestedModes.length) return;
  url.searchParams.delete("practice");
  url.searchParams.delete("lesson");
  history.replaceState(history.state, "", url);
  if (userStarted) return;
  const [mode] = requestedModes;
  const [lessonValue] = requestedLessons;
  if (requestedModes.length !== 1 || requestedLessons.length !== 1
      || !Object.hasOwn(modeLabels, mode) || !/^(1[3-9]|20)$/.test(lessonValue ?? "")) return;
  const lesson = Number(lessonValue);
  setLesson(lesson, true);
  (mode === "deep" ? deep : mode === "review" ? review : primary).focus({ preventScroll: true });
  if (start(lesson, mode)) return;

  const material = document.createElement("a");
  material.href = materialHref(lesson, mode);
  material.textContent = `前往第 ${lesson} 課教材`;
  error.replaceChildren("目前未能開啟這輪練習。", material);
  error.hidden = false;
})();
