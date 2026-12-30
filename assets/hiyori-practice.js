(() => {
  "use strict";

  const deck = window.HiyoriDeck;
  const dialog = document.querySelector("#hy-practice");
  if (!deck || !dialog) return;

  const modes = { quick: "三題短練", single: "一題加練", makeup: "補練今日題目", deep: "深入練習", review: "到期重溫" };
  const ownerKey = "jpy5-sync-local-owner";
  const intervals = [0, 1, 3, 7, 14, 30];
  const textIntervals = [0, 1, 3, 7, 14];
  const lessonKey = lesson => "jpy5.chapter" + lesson + ".hiyori.";
  const recordKey = lesson => lessonKey(lesson) + "v1";
  const runKey = lesson => lessonKey(lesson) + "activeRun";
  const backup = new Map();
  const firstAttempts = new Map();
  const tabPrefix = "jpy5-hiyori-tab:";
  const sourceReturnKey = "jpy5-hiyori-return-v1";
  const language = "zh-HK";
  const escape = value => String(value ?? "").replace(/[&<>"']/g, match => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[match]
  ));
  const validResult = value => ["correct", "incorrect", "self", "again", "read"].includes(value);
  const knownLesson = lesson => Object.hasOwn(deck, lesson);
  const localDate = (time, days = 0) => {
    const date = new Date(time);
    date.setDate(date.getDate() + days);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, "0")).join("-");
  };
  const formatDate = value => new Intl.DateTimeFormat(language, { dateStyle: "medium" })
    .format(new Date(value + "T12:00:00"));

  let run = null;
  let ownerAtStart = null;
  let returnFocus = null;
  let audio = null;
  let player = null;
  let speedControl = null;
  let writingFailed = false;
  let view = {};
  let visibleHeight = window.visualViewport?.height ?? window.innerHeight;
  const voice = window.HiyoriVoice?.create({
    audio: () => audio,
    active: () => Boolean(run) && dialog.open && storageOwner() === ownerAtStart,
    referenceAvailable: () => Boolean(player && navigator.onLine),
    referenceBusy: () => Boolean(player?.playingSegment),
    refreshReference: updateMedia,
    stopReference() {
      player?.cancel(true);
      updateMedia();
    },
    playReference(track) {
      if (!player || !navigator.onLine || !run) return false;
      player.cancel(true);
      view.mediaRequested = false;
      updateMedia();
      const path = deck[run.lesson].audio;
      if (audio.getAttribute("src") !== path) audio.src = path;
      player.play(track);
      return true;
    },
  });

  function progress() {
    window.dispatchEvent(new Event("hy:progress"));
  }

  function storageOwner() {
    try { return localStorage.getItem(ownerKey) || "guest"; }
    catch { return "guest"; }
  }

  function read(key, fallback) {
    if (backup.has(key)) return backup.get(key);
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function save(key, value, sync = false) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
      backup.delete(key);
      if (sync) window.JPY5Sync?.localChanged();
      return true;
    } catch {
      backup.set(key, value);
      writingFailed = true;
      return false;
    }
  }

  function cardsFor(lesson) {
    return new Map(deck[lesson].cards.map(card => [card.id, card]));
  }

  function recordsFor(lesson) {
    const source = read(recordKey(lesson), {})?.cards;
    return source && typeof source === "object" && !Array.isArray(source) ? source : {};
  }

  function formalWrong(lesson) {
    const cards = deck[lesson].cards.filter(card => card.quizId);
    const ids = new Set(cards.map(card => card.quizId));
    const normalize = id => lesson >= 18 && !ids.has(id) ? id.replace(/-(1|2)$/, "-app-$1") : id;
    const history = read("jpy5.chapter" + lesson + ".quiz.history", []);
    const wrong = read("jpy5.chapter" + lesson + ".quiz.lastWrong", []);
    const latest = new Map();
    if (Array.isArray(history)) {
      const ordered = [...history].sort((a, b) => String(b?.date).localeCompare(String(a?.date)) || String(b?.id).localeCompare(String(a?.id)));
      for (const attempt of ordered) {
        if (!Array.isArray(attempt?.results)) continue;
        for (const result of attempt.results) {
          if (typeof result?.questionId !== "string" || !Number.isInteger(result.selected) || typeof result.correct !== "boolean") continue;
          const id = normalize(result.questionId);
          if (!latest.has(id)) latest.set(id, { correct: result.correct, at: Date.parse(attempt.date) || 0 });
        }
      }
    }
    const active = new Map();
    for (const [id, result] of latest) if (!result.correct) active.set("quiz-" + id, result.at);
    if (Array.isArray(wrong)) {
      for (const value of wrong) {
        if (typeof value !== "string") continue;
        const id = normalize(value);
        if (!latest.has(id)) active.set("quiz-" + id, 0);
      }
    }
    return active;
  }

  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const at = Date.parse(value + "T12:00:00");
    return Number.isFinite(at) && localDate(at) === value;
  }

  function dueItem(card, record, date, priority, quiz = false, form = nextForm(card, record, Date.parse(date + "T12:00:00"))) {
    const material = materialFor(card, form);
    const audio = material.kind === "listening" || material.kind === "shadow";
    const production = material.kind === "transfer" || material.kind === "shadow";
    const category = quiz ? "recall" : record?.result === "read" ? "audio"
      : record?.result === "correct" && record.recovered ? "recovery"
      : production ? "self" : "recall";
    const repaired = record?.recovered || (record?.level === 0 && (record.result === "correct" || record.result === "self"));
    let status = "到期重溫";
    let action = production ? "先想要說甚麼，再核對例句。" : audio ? "先聽錄音，再辨析說話者的意思。" : "先回想答案，再核對。";
    if (quiz) {
      status = "測驗錯題";
      action = "回想句子的意思，再辨析選項。";
    } else if (record?.result === "read") {
      status = "待補聽";
      action = "聽課本片段，再核對聽到的表達。";
    } else if (record?.result === "again" && production) {
      status = "待重說";
      action = "先開口，再對照例句檢查自己的表達。";
    } else if (record?.result === "incorrect") {
      status = "答錯待重試";
      action = production ? "換個情境，先試說一句，再核對自己的表達。"
        : audio ? "重聽關鍵部分，再作答。" : "再判斷語境和選項的意思。";
    } else if (repaired) {
      status = record.result === "self" ? "已自評待鞏固" : "已改正待鞏固";
      action = audio ? "再憑聽到的內容選答。" : record.result === "self" ? "換個情境先自己說一次。" : "隔一輪再獨立作答。";
    }
    if (!quiz && record?.deferred && record.result !== "read") {
      status = date === localDate(Date.now(), 1) ? "明天再試" : "待再試";
    }
    const scenario = material.preRevealGoal || material.reviewScenario || material.reviewTitle || material.title || material.heading;
    const title = card.reviewSkill && !material.preRevealGoal ? card.reviewSkill + "・" + scenario : scenario;
    return { id: card.id, title, scenario, form, status, action, priority, date, category, kind: material.kind,
      ...(material.kind === "listening" ? { listeningLabel: listeningLabel(material) } : {}) };
  }

  function pendingRetriesFor(lesson) {
    return new Set(Object.values(savedRuns(lesson)).flatMap(draft =>
      draft.entries.filter(item => item.retry && !item.result).map(item => item.id)
    ));
  }

  function schedule(lesson, at = Date.now()) {
    const today = localDate(at);
    const records = recordsFor(lesson);
    const quizWrong = formalWrong(lesson);
    const reviewDraft = savedRuns(lesson).review;
    const pinnedReview = new Map((reviewDraft?.entries ?? []).filter(entry => !entry.retry && !entry.result)
      .map(entry => [entry.id, entry.form ?? 0]));
    const due = [];
    const upcoming = [];
    const queued = pendingRetriesFor(lesson);
    let completedToday = 0;
    let textToday = 0;
    let listeningRecovery = null;

    for (const card of deck[lesson].cards) {
      const record = records[card.id];
      const quizAt = quizWrong.get(card.id);
      const hasRecord = validResult(record?.result) && Number.isFinite(record.at);
      if (hasRecord && localDate(record.at) === today) {
        completedToday++;
        if (record.result === "read") textToday++;
        const form = record.form ?? 0;
        if (record.result === "correct" && record.recovered === true && validDate(record.due)
            && materialFor(card, form)?.kind === "listening" && (!listeningRecovery || record.at > listeningRecovery.at)) {
          const item = dueItem(card, record, record.due, 2, false, form);
          listeningRecovery = { id: card.id, form, title: item.title, scenario: item.scenario, at: record.at, nextDate: record.due };
        }
      }
      if (queued.has(card.id)) continue;
      if (quizAt !== undefined && (!hasRecord || quizAt > record.at)) {
        due.push(dueItem(card, record, today, 0, true, pinnedReview.get(card.id) ?? nextForm(card, record, at)));
      } else if (hasRecord && validDate(record.due)) {
        if (record.due <= today) {
          const priority = ["correct", "self", "read"].includes(record.result) ? 2 : 1;
          due.push(dueItem(card, record, record.due, priority, false, pinnedReview.get(card.id) ?? nextForm(card, record, at)));
        } else {
          upcoming.push(dueItem(card, record, record.due, 2));
        }
      }
    }
    due.sort((a, b) => a.priority - b.priority || a.date.localeCompare(b.date));
    upcoming.sort((a, b) => a.date.localeCompare(b.date));
    return {
      records, due, upcoming, queued, nextDue: upcoming[0]?.date ?? null, completedToday, textToday, listeningRecovery,
      pendingAudio: upcoming.filter(item => item.category === "audio"),
      recoveries: upcoming.filter(item => records[item.id]?.recovered),
    };
  }

  function savedRuns(lesson) {
    const value = read(runKey(lesson), null);
    const drafts = value?.mode ? { [value.mode]: value } : value;
    const cards = cardsFor(lesson);
    return Object.fromEntries(Object.entries(drafts || {}).filter(([mode, saved]) => {
      return Object.hasOwn(modes, mode) && saved?.mode === mode && saved.lesson === lesson
        && (mode !== "makeup" || saved.makeUpDate === localDate(Date.now()))
        && Array.isArray(saved.entries) && saved.entries.length > 0 && saved.entries.length <= 12
        && Number.isInteger(saved.index) && saved.index >= 0 && saved.index < saved.entries.length
        && saved.entries.some(entry => !entry?.result)
        && saved.entries.every(entry => entry && cards.has(entry.id) && (!entry.result || entry.result === "skip" || validResult(entry.result)));
    }));
  }

  function attemptInDraft(draft, index, owner = storageOwner()) {
    const entry = draft.entries[index];
    if (validResult(entry?.result) || entry?.audioHeard || entry?.auditFlagged) return true;
    return Boolean(draft.id && readTabDraft(draft, index, owner)?.text?.trim());
  }

  function unattemptedDraft(draft) {
    return Boolean(draft && !draft.entries.some((_, index) => attemptInDraft(draft, index)));
  }

  function staleUnattempted(draft, unattempted) {
    const started = draft?.startedAt || draft?.updatedAt;
    return Boolean(unattempted && Number.isFinite(started) && started > 0 && localDate(started) < localDate(Date.now()));
  }

  function makeupCards(lesson, records = recordsFor(lesson)) {
    const plan = read(runKey(lesson), {})?.makeUpPlan;
    const today = localDate(Date.now());
    if (plan?.date !== today || !Array.isArray(plan.ids)) return [];
    const known = cardsFor(lesson);
    return [...new Set(plan.ids)].filter(id => known.has(id) &&
      (!validResult(records[id]?.result) || localDate(records[id]?.at) !== today)).slice(0, 2);
  }

  function summary(lesson = 15) {
    lesson = Number(lesson);
    if (!knownLesson(lesson)) return { due: 0, dueItems: [], upcomingItems: [], pendingAudioItems: [], recoveries: [], listeningRecovery: null, pendingRetries: 0, completedToday: 0, textToday: 0, makeUpRemaining: 0, reviewedToday: false, nextDue: null, resumable: false, resumableMode: null, resumableUnattempted: false, resumableStaleUnattempted: false, resumeView: null };
    const stats = schedule(lesson);
    const resume = Object.values(savedRuns(lesson)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    const unattempted = unattemptedDraft(resume);
    return {
      due: stats.due.length, dueItems: stats.due, upcomingItems: stats.upcoming, pendingAudioItems: stats.pendingAudio,
      recoveries: stats.recoveries, listeningRecovery: stats.listeningRecovery, pendingRetries: stats.queued.size,
      completedToday: stats.completedToday, textToday: stats.textToday, makeUpRemaining: makeupCards(lesson, stats.records).length,
      reviewedToday: read(runKey(lesson), {})?.reviewedOn === localDate(Date.now()),
      nextDue: stats.nextDue, resumable: Boolean(resume), resumableMode: resume?.mode ?? null,
      resumableUnattempted: unattempted, resumableStaleUnattempted: staleUnattempted(resume, unattempted),
      resumeView: resume ? (resume.entries[resume.index].result ? "feedback" : "answer") : null,
    };
  }

  function practicedToday(records, id, today = localDate(Date.now())) {
    const record = records[id];
    return validResult(record?.result) && localDate(record.at) === today;
  }

  function deepPlan(lesson, records = recordsFor(lesson)) {
    const ids = deck[lesson].deep;
    const revisit = ids.filter(id => practicedToday(records, id));
    const remaining = ids.filter(id => !practicedToday(records, id));
    return { ids: remaining.length ? remaining : ids, revisit: remaining.length ? revisit : [] };
  }

  function prioritizeDeep(draft, records) {
    if (draft?.mode !== "deep" || draft.revisiting) return draft;
    const remaining = draft.entries.slice(draft.index);
    if (remaining.some((entry, offset) => entry.result || entry.retry || entry.reading || entry.hintUsed
      || entry.exampleSeen || attemptInDraft(draft, draft.index + offset))) return draft;
    const next = remaining.filter(entry => !practicedToday(records, entry.id));
    if (!next.length || next.length === remaining.length) return draft;
    const revisit = remaining.filter(entry => practicedToday(records, entry.id));
    // Keep saved exercise content and choices intact. Only reorder untouched entries.
    return { ...draft, entries: [...draft.entries.slice(0, draft.index), ...next, ...revisit] };
  }

  function orderedReview(lesson, due) {
    const cards = cardsFor(lesson);
    const topic = item => {
      const card = materialFor(cards.get(item.id), item.form);
      return card.kind === "transfer" ? card.topic || card.reviewSkill || card.id : null;
    };
    const result = [];
    const remaining = [...due];
    while (remaining.length && result.length < 6) {
      const previous = result.at(-1);
      const lastTopic = previous && topic(previous);
      const next = remaining[0];
      let index = 0;
      if (lastTopic && topic(next) === lastTopic) {
        const different = item => item.date === next.date && topic(item) !== lastTopic;
        const contrast = remaining.findIndex(item => different(item) && topic(item));
        const anyOther = contrast < 0 ? remaining.findIndex(different) : contrast;
        if (anyOther >= 0) index = anyOther;
      }
      result.push(remaining.splice(index, 1)[0]);
    }
    return result.map(item => item.id);
  }

  const quickKinds = ["choice", "listening", "transfer"];

  function fitsQuick(base, material) {
    if (material.kind === "choice") return !base.quizId || base.newMaterial === true;
    if (material.kind === "listening") return Number.isFinite(material.start) && material.end > material.start
      && (material.quickMeaning === true ? material.options?.length >= 3 && Boolean(material.turns?.length)
        : !material.revealTranscript && !material.turns);
    if (material.kind === "transfer") return base.id === "situation" || base.id === "transfer"
      || base.id === "transfer-next" || Boolean(base.formsRequireHeard);
    return false;
  }

  function quickTaskKey(material) {
    if (material.kind === "transfer") return "expression:" + material.prompt;
    if (material.kind === "listening") return "segment:" + material.start + "/" + material.end;
    return material.kind + ":" + material.id;
  }

  function shortCandidates(lessonDeck, { due, records, queued }, at) {
    const today = localDate(at);
    const dueById = new Map(due.map(item => [item.id, item]));
    const history = new Map();
    const lastByTask = new Map();
    for (const base of lessonDeck.cards) {
      const record = records[base.id];
      if (!validResult(record?.result) || !Number.isFinite(record.at)) continue;
      history.set(base.id, record);
      const key = quickTaskKey(materialFor(base, Number.isInteger(record.form) ? record.form : 0));
      lastByTask.set(key, Math.max(record.at, lastByTask.get(key) ?? 0));
    }

    const candidates = [];
    for (const base of lessonDeck.cards) {
      if (queued.has(base.id)) continue;
      const record = history.get(base.id);
      const material = materialFor(base, nextForm(base, record, at));
      if (!fitsQuick(base, material)) continue;

      const key = quickTaskKey(material);
      const sameTaskAt = lastByTask.get(key);
      const last = Math.max(record?.at ?? 0, sameTaskAt ?? 0);
      const review = dueById.get(base.id);
      const rank = review?.priority < 2 ? 0 : review?.date < today ? 1
        : !record && sameTaskAt === undefined ? 2 : review ? 3 : 4;
      candidates.push({
        id: base.id, key, kind: material.kind, rank,
        practiced: practicedToday(records, base.id, today) || localDate(sameTaskAt) === today,
        date: review?.date ?? "", priority: review?.priority ?? 3,
        last, preferred: lessonDeck.quick.includes(base.id),
      });
    }
    return candidates.sort((a, b) => a.rank - b.rank || a.priority - b.priority || a.date.localeCompare(b.date)
      || a.last - b.last || Number(b.preferred) - Number(a.preferred));
  }

  function selectCards(lesson, mode) {
    const lessonDeck = deck[lesson];
    if (mode === "makeup") return makeupCards(lesson);
    const stats = schedule(lesson);
    if (mode === "review") return orderedReview(lesson, stats.due);
    if (mode === "deep") return deepPlan(lesson, stats.records).ids;

    const choices = shortCandidates(lessonDeck, stats, Date.now());
    if (mode === "single") return choices.filter(item => !item.practiced).slice(0, 1).map(item => item.id);

    const selected = new Set();
    const take = matches => {
      const item = choices.find(candidate => !selected.has(candidate.key) && matches(candidate));
      if (item) selected.add(item.key);
      return item?.id;
    };
    // Reserve one of each kind first. Fill shortages with another fresh task
    // before asking the learner to do something already done today.
    const planned = quickKinds.map(kind => take(item => item.kind === kind && !item.practiced));
    return planned.map((id, index) => id ?? take(item => !item.practiced)
      ?? take(item => item.kind === quickKinds[index]) ?? take(() => true)).filter(Boolean);
  }

  function nextForm(card, previous, at = Date.now()) {
    if (!card?.forms?.length || !Number.isFinite(previous?.at)) return 0;
    const last = Number.isInteger(previous.form) && previous.form >= 0 && previous.form <= card.forms.length ? previous.form : 0;
    if (localDate(previous.at) === localDate(at)) return last;
    if (card.formsRequireHeard) {
      if (materialFor(card, last).kind === "listening" && previous.result !== "correct") return last;
      const order = card.reviewFormOrder ?? card.forms.map((_, index) => index + 1);
      return order[(order.indexOf(last) + 1) % order.length];
    }
    return (last + 1) % (card.forms.length + 1);
  }

  function materialFor(card, form = 0) {
    const variant = card?.forms?.[form - 1];
    if (!variant) return card;
    return { ...card, options: undefined, answer: undefined, context: undefined, feedback: undefined, cues: undefined, audit: undefined,
      repairs: undefined, alternativeExample: undefined, registerExamples: undefined, optionLanguage: undefined, start: undefined, end: undefined, transcript: undefined, variants: undefined,
      textClue: undefined, clozeContext: undefined, spokenAffixes: undefined, turns: undefined, roleCue: undefined,
      revealTranscript: undefined, readingPrompt: undefined, preRevealGoal: undefined, ...variant };
  }

  function contextCard(card, contextVersion, assessmentVersion) {
    if (!card?.legacyContext) return card;
    const current = card.assessmentVersion
      ? Number.isSafeInteger(assessmentVersion) && assessmentVersion >= card.assessmentVersion
      : contextVersion === card.contextVersion;
    if (current) return card;
    return { ...card, optionLanguage: undefined, feedback: undefined, reviewGoal: undefined,
      assessmentLine: undefined, recallBeforeOptions: undefined, ...card.legacyContext, contextVersion: undefined };
  }

  function currentCard(entry) {
    return materialFor(contextCard(cardsFor(run.lesson).get(entry.id), run.contextVersion, run.assessmentVersion), entry.form);
  }

  function presentCard(card, reading) {
    return reading && card?.textPractice ? { ...card, ...card.textPractice } : card;
  }

  function retryMaterial(card, entry) {
    if (!entry?.retry || card?.id !== "situation" || card.kind !== "choice") return null;
    for (let recall = card.retryRecall; recall; recall = recall.legacy) {
      if (entry.retryRecallVersion === (recall.version ?? 1)) return recall;
    }
    return null;
  }

  function exerciseFor(entry) {
    const original = currentCard(entry);
    const recall = retryMaterial(original, entry);
    return presentCard(recall ? {
      ...original, options: recall.options, answer: recall.answer, feedback: recall.feedback, explanation: recall.explanation,
    } : original, view.reading || entry.textProduction);
  }

  function listeningLabel(card) {
    const kind = card.listeningKind ?? (card.turns?.length
      ? new Set(card.turns.map(turn => turn.speaker)).size > 1 ? "dialogue" : "single-speaker"
      : "short");
    return { short: "短句聽辨", dialogue: "對話片段聽辨", "single-speaker": "單人片段聽辨" }[kind] ?? "片段聽辨";
  }

  function preview(lesson = 15, mode = "quick") {
    lesson = Number(lesson);
    if (!knownLesson(lesson) || !Object.hasOwn(modes, mode)) return null;
    const records = recordsFor(lesson);
    const resume = prioritizeDeep(savedRuns(lesson)[mode], records);
    const ids = resume?.entries.map(entry => entry.id) ?? selectCards(lesson, mode);
    const position = resume?.index ?? 0;
    const lessonDeck = deck[lesson];
    const cards = cardsFor(lesson);
    const contextVersion = resume ? resume.contextVersion : lessonDeck.contextVersion;
    const assessmentVersion = resume ? resume.assessmentVersion : lessonDeck.assessmentVersion;
    const previewCard = index => {
      const base = cards.get(ids[index]);
      const entry = resume?.entries[index];
      const form = entry ? (entry.form ?? 0) : nextForm(base, records[ids[index]]);
      return { form, card: presentCard(materialFor(contextCard(base, contextVersion, assessmentVersion), form), entry?.reading) };
    };
    const { form, card } = previewCard(position);
    const activities = mode === "deep" ? ids.slice(position).flatMap((_, offset) => {
      const index = position + offset;
      if (resume?.entries[index].retry || resume?.entries[index].result) return [];
      const { card: step } = previewCard(index);
      const duration = step.end - step.start;
      const audioStep = step.kind === "listening" || step.kind === "shadow";
      const seconds = audioStep && Number.isFinite(duration) && duration > 0 ? Math.max(1, Math.round(duration)) : undefined;
      const twoRoles = step.kind === "transfer" && (step.twoRoles ?? /換做|換成[^。]{0,14}角色|換成對方|然後演|再演|改演/.test(step.prompt ?? ""));
      return [{ kind: step.kind, title: step.preRevealGoal || step.reviewGoal || step.title || step.heading,
        listeningLabel: step.kind === "listening" ? listeningLabel(step) : undefined, seconds, twoRoles }];
    }) : [];
    const fresh = !resume && !form && (mode === "quick" || mode === "deep")
      && ids.length === lessonDeck[mode].length && ids.every((id, index) => id === lessonDeck[mode][index]);
    const retry = Boolean(resume?.entries[position]?.retry);
    const unattempted = unattemptedDraft(resume);
    const initial = resume?.entries.filter(entry => !entry.retry).length ?? ids.length;
    const feedback = Boolean(resume?.entries[position]?.result);
    const beforeAnswer = !feedback ? card?.preRevealGoal : undefined;
    const goal = fresh ? (mode === "deep" ? lessonDeck.deepGoal : lessonDeck.goal)
      : beforeAnswer || card?.reviewGoal || (card?.topic && card.quizId ? "重溫 " + card.topic : card?.title || "目前沒有到期題目");
    return {
      goal, target: fresh ? lessonDeck.target : beforeAnswer || (card?.hint ? "先回想合適的日語表達" : card?.topic || card?.heading || ""),
      canHint: Boolean(card?.hint), feedback, scenario: beforeAnswer || (card?.reviewScenario ?? ""),
      reviewGoal: beforeAnswer || (card?.reviewGoal ?? ""),
      answered: resume?.entries.filter(entry => !entry.retry && validResult(entry.result)).length ?? 0,
      queuedRetries: resume?.entries.filter(entry => entry.retry && !entry.result).length ?? 0,
      href: card?.href || "chapter-" + lesson + ".html", nextKind: card?.kind ?? null,
      listeningLabel: card?.kind === "listening" ? listeningLabel(card) : undefined,
      prompt: retryMaterial(card, resume?.entries[position]) ? "先試着說出空白的部分"
        : isGuidedInvitation(lesson, mode, resume?.entries[position] ?? { id: ids[position], form })
        && !resume?.entries[position]?.result ? invitationPrompt : card?.prompt || "",
      position: ids.length ? position + 1 - (retry ? initial : 0) : 0,
      total: retry ? ids.length - initial : initial, resumed: Boolean(resume), unattempted,
      staleUnattempted: staleUnattempted(resume, unattempted), startedAt: resume?.startedAt ?? null,
      updatedAt: resume?.updatedAt ?? null, fresh, retry,
      minutes: Math.max(1, Math.ceil((ids.length - position) * (mode === "deep" ? 1.1 : 0.8))), activities,
    };
  }

  function record(entry, result, at, queueRetry, contextVersion) {
    const { id: cardId, form, retry } = entry;
    const records = recordsFor(run.lesson);
    const previous = records[cardId];
    const positive = result === "correct" || result === "self";
    // Repeating a successful prompt ahead of its due date does not grow the interval.
    const guided = (result === "self" && entry.assisted) || (result === "correct" && entry.roleHintUsed);
    const samePresentation = previous?.contextVersion === contextVersion;
    const recentSuccess = positive && !retry && !guided && samePresentation && validDate(previous?.due) && previous.due > localDate(at)
      && (previous.result === "correct" || previous.result === "self");
    const previousLevel = samePresentation ? Math.min(Math.max(Number(previous?.level) || 0, 0), intervals.length - 1) : 0;
    const sameTask = (previous?.form ?? 0) === (form ?? 0) && samePresentation;
    const listeningCorrect = result === "correct" && materialFor(cardsFor(run.lesson).get(cardId), form)?.kind === "listening";
    const repairedListening = listeningCorrect && !guided && sameTask && previous?.result === "incorrect"
      && Number.isFinite(previous.at) && previous.at > 0 && previous.at <= at;
    const preserveRecovery = listeningCorrect && !guided && sameTask && previous?.recovered && recentSuccess
      && localDate(previous.at) === localDate(at);
    const recovered = (positive && retry && !guided) || repairedListening || preserveRecovery;
    const level = result === "read" ? previousLevel
      : recovered || guided ? 1 : positive ? Math.min(previousLevel + Number(!recentSuccess), intervals.length - 1) : 0;
    const id = window.crypto?.randomUUID?.() ?? String(at) + "-" + Math.random().toString(36).slice(2);
    const textAgain = result === "read" && previous?.result === "read";
    const beforeTextReminder = textAgain && validDate(previous.due) && previous.due > localDate(at);
    const lastTextStage = Number.isInteger(previous?.textStage) ? Math.min(textIntervals.length - 1, Math.max(1, previous.textStage)) : 1;
    const textStage = result === "read" ? (textAgain ? Math.min(lastTextStage + Number(!beforeTextReminder), textIntervals.length - 1) : 1) : undefined;
    const unfinished = result === "incorrect" || result === "again" || (result === "read" && entry.textSelf === "again");
    const deferred = unfinished && (retry || !queueRetry || (previous?.deferred && validDate(previous.due) && previous.due > localDate(at)));
    entry.deferred = deferred || undefined;
    const waitDays = result === "read" ? textIntervals[textStage] : intervals[level];
    const due = deferred ? localDate(at, 1) : recentSuccess || beforeTextReminder ? previous.due : localDate(at, waitDays);
    save(recordKey(run.lesson), {
      cards: { ...records, [cardId]: { id, at, due, level, result, form, textStage, contextVersion,
        recovered: recovered || undefined, deferred: deferred || undefined } },
    }, true);
  }

  function persistRun() {
    if (run.manualAudio) { progress(); return; }
    const drafts = savedRuns(run.lesson);
    const today = localDate(Date.now());
    const session = read(runKey(run.lesson), {});
    const plan = session?.makeUpPlan;
    if (plan?.date === today && makeupCards(run.lesson).length) drafts.makeUpPlan = plan;
    if (session?.reviewedOn === today) drafts.reviewedOn = today;
    if (run.entries.some(entry => !entry.result)) {
      const lastUpdate = Math.max(0, ...Object.values(drafts).map(draft => Number(draft.updatedAt) || 0));
      run.updatedAt = Math.max(Date.now(), lastUpdate + 1);
      drafts[run.mode] = run;
    } else {
      delete drafts[run.mode];
      if (run.mode === "review" && run.entries.some(entry => validResult(entry.result) && practicedToday(recordsFor(run.lesson), entry.id, today))) {
        drafts.reviewedOn = today;
      }
      if (run.mode === "quick") {
        const initial = run.entries.filter(entry => !entry.retry);
        const skipped = initial.filter(entry => entry.result === "skip").map(entry => entry.id);
        const records = recordsFor(run.lesson);
        const hasAttemptToday = initial.some(entry => practicedToday(records, entry.id, today));
        if (skipped.length && hasAttemptToday) drafts.makeUpPlan = { date: today, ids: skipped };
        else if (!skipped.length) delete drafts.makeUpPlan;
      }
    }
    save(runKey(run.lesson), Object.keys(drafts).length ? drafts : null);
    progress();
  }

  function tabDraftKey(draft = run, index = run.index, owner = ownerAtStart) {
    return tabPrefix + encodeURIComponent(owner) + ":" + draft.id + ":" + index;
  }

  function readTabDraft(draft, index, owner) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(tabDraftKey(draft, index, owner)));
      return typeof saved?.text === "string" ? saved : null;
    } catch { return null; }
  }

  function loadTabDraft() {
    const entry = run.entries[run.index];
    if (!entry || entry.result) return;
    view.reading = entry.reading === true;
    if (view.reading) view.open = entry.readingOpen === true;
    const saved = readTabDraft(run, run.index, ownerAtStart);
    if (saved) {
      view.draft = saved.text;
      if (view.reading || currentCard(entry).kind === "transfer") view.open = saved.open === true;
      view.hint = saved.hint === true;
    }
  }

  function saveTabDraft() {
    const field = dialog.querySelector("[data-hy-draft]");
    if (!field || !run?.entries[run.index] || run.entries[run.index].result) return;
    try {
      if (field.value) sessionStorage.setItem(tabDraftKey(), JSON.stringify({ text: field.value, open: view.open, hint: view.hint }));
      else sessionStorage.removeItem(tabDraftKey());
    } catch { /* The current field works without temporary storage. */ }
  }

  function clearTabDraft() {
    try { sessionStorage.removeItem(tabDraftKey()); } catch { /* Storage may be unavailable. */ }
  }

  function clearOwnerDrafts() {
    try {
      for (let index = sessionStorage.length - 1; index >= 0; index--) {
        const key = sessionStorage.key(index);
        if (key?.startsWith(tabPrefix)) sessionStorage.removeItem(key);
      }
    } catch { /* Storage may be unavailable. */ }
    firstAttempts.clear();
  }

  function sameOwner() {
    if (storageOwner() === ownerAtStart) return true;
    ownerChanged();
    return false;
  }

  function saveResult(result, selected, auditMisses = []) {
    const entry = run.entries[run.index];
    if (!sameOwner() || entry.result) return;
    const card = currentCard(entry);
    const textProduction = Boolean(card.textPractice && view.reading && (result === "self" || result === "again"));
    if (textProduction) {
      entry.textProduction = true;
      entry.textSelf = result;
    }
    const at = Date.now();
    view.open = true;
    if (isGuidedInvitation(run.lesson, run.mode, entry)) clearTrack();
    entry.result = textProduction ? "read" : result;
    if (Number.isInteger(selected)) entry.selected = selected;
    if (result === "self" || result === "again") {
      const initial = entry.retry && run.entries.find(item => !item.retry && item.id === entry.id);
      const viewedExample = initial?.exampleSeen || (entry.exampleSeen && !entry.checkedAfter);
      const usedHint = entry.hintUsed || view.hint || initial?.hintUsed;
      const usedTargetedPractice = entry.retry && (entry.targeted || initial?.auditMisses?.length || initial?.missed?.length);
      const reviewed = entry.auditFlagged || initial?.auditFlagged || entry.generalGuideUsed || initial?.generalGuideUsed;
      entry.assistance = viewedExample ? "example" : usedHint ? "hint" : reviewed ? "reviewed"
        : entry.checkedAfter ? "checked" : usedTargetedPractice ? "targeted" : undefined;
      entry.assisted = Boolean(entry.assistance);
    }

    if (result === "again" && auditMisses.length) entry.auditMisses = auditMisses;
    const draft = dialog.querySelector("[data-hy-draft]")?.value;
    if (result === "again" && !entry.retry && draft?.trim()) firstAttempts.set(entry.id, draft);
    if (entry.retry && draft?.trim()) view.retryAttempt = draft;
    clearTabDraft();
    const unanswered = run.entries.slice(run.index + 1).filter(item => !item.retry).length;
    const queueRetry = !entry.retry && ((result === "incorrect" && unanswered >= 2)
      || (result === "again" && (auditMisses.length > 0 || unanswered >= 2)));
    record(entry, entry.result, at, queueRetry, card.contextVersion);
    if (queueRetry) {
      run.entries.push({ ...makeEntry(card, true, entry.form, entry.order), reading: textProduction || undefined,
        targeted: auditMisses.length > 0 && unanswered < 2 });
    }
    if (result === "self" && run.index + 1 === run.entries.length) {
      const before = firstAttempts.get(entry.id);
      const after = view.retryAttempt;
      view = before && after ? { finalComparison: { before, after } } : {};
      const field = dialog.querySelector("[data-hy-draft]");
      if (field) field.value = "";
      run.index++;
      stopMedia();
      persistRun();
      render();
      return;
    }
    persistRun();
    render("[data-hy-feedback]");
  }

  function submitAnswer(correct, selected) {
    const outcome = correct ? "correct" : "incorrect";
    if (view.reading) run.entries[run.index].textOutcome = outcome;
    saveResult(view.reading ? "read" : outcome, selected);
  }

  const invitationPrompt = "伊爾萬邀請你和課長看太鼓。先聽邀請，試用日語答應。";
  const invitationAudio = { start: 134.88, end: 137.95, playLabel: "播放邀請", completedStatus: "已聽完邀請。", guided: true };
  const replyAudio = { start: 134.88, end: 144.80, playLabel: "重播原對答", completedStatus: "重聽米勒怎樣向課長提議一起去。", guided: true };
  const replyVoiceModel = { start: 141.09, end: replyAudio.end };

  function isGuidedInvitation(lesson, mode, entry) {
    return lesson === 15 && mode === "quick" && entry?.id === "dialogue-7"
      && !entry.form && !entry.retry && !entry.listeningRecallVersion && !entry.reading && entry.result !== "read";
  }

  function activeTrack(card, entry) {
    if (!isGuidedInvitation(run.lesson, run.mode, entry)) return card;
    if (entry.result) return replyAudio;
    return view.inviteShort ? { ...card, playLabel: "播放短句" } : invitationAudio;
  }

  function clearTrack() {
    stopMedia();
    Object.assign(view, { mediaElapsed: 0, mediaPaused: false, mediaError: false, mediaCompleted: false, mediaWindow: null });
  }

  function initializeMedia() {
    if (audio || !window.JPY5SegmentPlayer || !window.JPY5PlaybackSpeed) return;
    audio = document.createElement("audio");
    audio.hidden = true;
    audio.preload = "none";
    dialog.prepend(audio);
    const placement = document.createElement("div");
    speedControl = window.JPY5PlaybackSpeed.attach([audio], placement);
    player = window.JPY5SegmentPlayer.attach(audio);
    for (const type of ["timeupdate", "seeked", "play", "playing", "pause", "ended", "error"]) {
      audio.addEventListener(type, () => {
        if (!dialog.open || !run || !view.mediaRequested) return;
        if (audio.error) view.mediaError = true;
        const range = view.mediaWindow;
        if (range && !audio.seeking && !audio.error) {
          if (view.mediaAwaiting && Math.abs(audio.currentTime - view.mediaStart) <= .14) view.mediaAwaiting = false;
          if (!view.mediaAwaiting) {
            view.mediaElapsed = Math.min(range.end - range.start, Math.max(0, audio.currentTime - range.start));
            if (audio.currentTime >= range.end - Math.min(.1, (range.end - range.start) / 4) && audio.currentTime <= range.end + .25) {
              view.mediaCompleted = true;
              if (!range.guided) view.heard = true;
            }
          }
          if (type === "pause" && !view.mediaCompleted && !view.mediaAwaiting) view.mediaPaused = true;
        }
        const entry = run.entries[run.index];
        if (entry && !entry.result && view.heard && !entry.audioHeard && sameOwner()) {
          entry.audioHeard = true;
          persistRun();
        }
        updateMedia();
      });
    }
  }

  function stopMedia() {
    voice?.dispose();
    if (!audio) return;
    view.mediaRequested = false;
    player.cancel(true);
    if (audio.hasAttribute("src")) {
      audio.removeAttribute("src");
      audio.load();
    }
  }

  function updateMedia() {
    for (const button of dialog.querySelectorAll('[data-hy-action="supplement"], [data-hy-action="audio"]')) button.disabled = !navigator.onLine;
    const unavailable = dialog.querySelector("[data-hy-audio-offline]");
    if (unavailable) unavailable.hidden = navigator.onLine;
    const play = dialog.querySelector('[data-hy-action="play"]');
    const pause = dialog.querySelector('[data-hy-action="pause"]');
    const status = dialog.querySelector("[data-hy-media-status]");
    const restart = dialog.querySelector('[data-hy-action="restart"]');
    if (!play || !pause || !status || !restart) return;
    const playing = Boolean(player?.playingSegment) && !audio.paused;
    play.disabled = !player || !navigator.onLine || playing;
    const playText = play.querySelector("[data-hy-play-label]");
    if (playText) playText.textContent = view.mediaPaused ? "繼續播放" : playText.dataset.hyPlayLabel;
    restart.hidden = !view.mediaRequested;
    restart.disabled = !navigator.onLine;
    const timeline = dialog.querySelector("[data-hy-media-progress]");
    if (timeline) {
      const elapsed = view.mediaElapsed || 0;
      timeline.value = elapsed;
      dialog.querySelector("[data-hy-media-time]").textContent = elapsed.toFixed(1) + " / " + Number(timeline.max).toFixed(1) + " 秒";
    }
    const audibleTask = dialog.querySelector("[data-hy-needs-audio]");
    if (audibleTask) audibleTask.disabled = !view.heard;
    const directShort = dialog.querySelector("[data-hy-direct-short]");
    const inviteTurn = dialog.querySelector("[data-hy-invite-turn]");
    if (inviteTurn) {
      if (view.mediaCompleted) view.invitationReady = true;
      inviteTurn.hidden = !view.invitationReady;
      inviteTurn.querySelector("button").disabled = playing || !navigator.onLine;
    }
    if (directShort) {
      directShort.hidden = Boolean(view.invitationReady);
      directShort.disabled = !navigator.onLine;
    }
    pause.disabled = !playing;
    if (view.mediaError || !navigator.onLine) {
      status.textContent = "未能載入錄音，可以先用文字練習。";
    } else if (playing) {
      if (status.textContent !== "播放中") status.textContent = "播放中";
    } else {
      const completed = status.dataset.hyCompletedStatus;
      const text = view.mediaPaused ? "已暫停。可以繼續或從頭播放。" : view.mediaCompleted
        ? completed || "試在心裏重說聽到的表達。需要時可慢速重播。"
        : view.mediaRequested ? "正在準備播放" : status.dataset.hyReadyStatus || "第一次先抓住整句，重播時再留意關鍵的詞。";
      if (status.textContent !== text) status.textContent = text;
    }
  }

  function playMedia(card, restart = false) {
    if (!player || !navigator.onLine) return;
    voice?.beforeReference();
    const resume = !restart && !view.mediaError && view.mediaPaused && view.mediaElapsed > 0;
    if (!resume) view.mediaElapsed = 0;
    view.mediaWindow = { start: card.start, end: card.end, guided: card.guided };
    if (!resume) view.mediaCompleted = false;
    view.mediaStart = card.start + view.mediaElapsed;
    view.mediaRequested = true;
    view.mediaAwaiting = true;
    view.mediaPaused = false;
    view.mediaError = false;
    const path = deck[run.lesson].audio;
    if (audio.getAttribute("src") !== path) audio.src = path;
    player.play({ start: view.mediaStart, end: card.end });
    updateMedia();
  }

  function button(action, text, classes = "", extra = "") {
    return '<button type="button" class="hy-practice-button ' + classes + '" data-hy-action="' + action + '" ' + extra + ">" + text + "</button>";
  }

  function audioControls(card, prominent = false) {
    const label = escape(card.playLabel || "播放片段");
    return '<div class="hy-practice-audio">' +
      button("play", '<svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true"><path fill="currentColor" d="m6 3 11 7-11 7Z"/></svg><span data-hy-play-label="' + label + '">' + label + '</span>',
        prominent ? "" : "hy-practice-button-secondary", !player || !navigator.onLine ? "disabled" : "") +
      button("pause", "暫停", "hy-practice-button-quiet", "disabled") +
      button("restart", "從頭播放", "hy-practice-button-quiet", "hidden") +
      '<div data-hy-speed-slot></div><div class="hy-practice-timeline"><progress data-hy-media-progress max="' + (card.end - card.start) +
      '" value="0" aria-label="片段播放進度"></progress><span data-hy-media-time aria-hidden="true"></span></div><span data-hy-media-status data-hy-completed-status="' +
      escape(card.completedStatus) + '" data-hy-ready-status="' + (card.guided ? "可以慢速重播。" : "") + '" role="status"></span></div>';
  }

  function optionOrder(card, saved) {
    const indices = card.options.map((_, index) => index);
    return Array.isArray(saved) && saved.length === indices.length && new Set(saved).size === indices.length
      && saved.every(index => indices.includes(index)) ? saved : indices;
  }

  function makeEntry(card, retry = false, form = 0, previousOrder, previous) {
    const entry = { id: card.id, retry, form };
    const material = materialFor(card, form);
    if (retry && material.id === "situation" && material.kind === "choice" && material.retryRecall) {
      entry.retryRecallVersion = material.retryRecall.version ?? 1;
    }
    const active = retryMaterial(material, entry) || material;
    if (material.kind === "listening" && material.options &&
        (retry || (previous?.result === "incorrect" && (previous.form ?? 0) === form))) entry.listeningRecallVersion = 1;
    if (active.options) {
      const order = active.options.map((_, index) => index);
      for (let index = order.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [order[index], order[swapIndex]] = [order[swapIndex], order[index]];
      }
      if (retry && order.indexOf(active.answer) === optionOrder(active, previousOrder).indexOf(active.answer)) {
        order.push(order.shift());
      }
      entry.order = order;
    }
    return entry;
  }

  function answerPicker(card, entry, reading = false) {
    if (!card.options) {
      return '<label class="hy-practice-field">空欄中的日語<input data-hy-dictation lang="ja" type="text" spellcheck="false" autocomplete="off"' +
        (!reading && card.spokenAffixes ? ' aria-describedby="hy-dictation-note"' : "") + "></label>" +

        button("check", "核對答案", "", "disabled");
    }
    const order = optionOrder(card, entry.order);
    return '<div class="hy-practice-options" aria-label="答案選項">' + order.map((index, position) =>
      button("pick", '<span aria-hidden="true">' + String.fromCharCode(65 + position) + '</span><span' + (card.optionLanguage ? ' lang="ja"' : "") + ">" + escape(card.options[index]) + "</span>",
        "hy-practice-option", 'data-hy-option="' + index + '"')).join("") + "</div>";
  }

  function inQuotedSpeech(text, index) {
    const before = text.slice(0, index);
    return Math.max(before.lastIndexOf("「"), before.lastIndexOf("『")) > Math.max(before.lastIndexOf("」"), before.lastIndexOf("』"));
  }

  function verbGuide(text) {
    for (const match of text.matchAll(/(?<=[うくぐすつぬぶむる])(?:こと|事)を((?:でき|出来)(?:ません(?:でした)?|ました|ます|なかった|ない|る|た))(?!だけ|限り|かぎり|範囲|ほど|ら)/gu)) {
      if (inQuotedSpeech(text, match.index)) continue;
      return { match, note: "表示能做某事時，用「動詞原形＋ことが" + match[1] +
        "」。要加上另一項活動，可以用「動詞原形＋ことも" + match[1] + "」。" };
    }
    for (const match of text.matchAll(/(?:でき|出来)るでした(?=$|[。！？!?\s、]|よ|ね|が|けど)/gu)) {
      if (!inQuotedSpeech(text, match.index)) {
        return { match, note: "介紹現在能做的事，跟朋友說「できるよ」，對客人說「できます」。動詞「できる」後面不用接「でした」。" };
      }
    }
    const ability = text.match(/([一-龯々ァ-ヺ]{1,10})(する)が?(できる|できます|できない|できません)/u);
    if (ability) {
      const [, noun, , abilityForm] = ability;
      return { match: ability, note: "「" + noun + "することが" + abilityForm + "」或「" + noun + abilityForm + "」。用動詞原形接「ことができる」。" };
    }
    const missingNominal = text.match(/(作る|買う|見る|借りる|予約する|話す)が?(できる|できます|できない|できません)/u);
    if (missingNominal) {
      return { match: missingNominal, note: "可說「" + missingNominal[1] + "ことが" + missingNominal[2] + "」。先用「こと」把動作變成名詞。" };
    }
    const listed = text.match(/たりするが(できる|できます|できない|できません)/u);
    if (listed) return { match: listed, note: "列舉活動可說「～たり、～たりすることが" + listed[1] + "」。" };
    const adjective = text.match(/(楽し|面白|暑|熱|寒|高|安)いでした/u);
    if (adjective) return { match: adjective, note: "い形容詞的禮貌過去式是「" + adjective[1] + "かったです」。" };
    const ending = text.match(/(?:でき|出来|作れ|買え|見られ|借りられ|話せ)です(?:[。！？!?]|\s|$)|(?:ますない|まする)(?:[。！？!?]|\s|$)/u);
    return ending ? { match: ending, note: "動詞的禮貌形用「ます」，否定可用「ません」。" } : null;
  }

  const abilityStem = "(?:予約でき|買うことができ|でき|出来|[作造創]れ|つくれ|買え|かえ|見られ|借りられ|話せ|使え|触れ|あり|行け|伺え|参加(?:し|でき)|体験(?:し|でき)|売ってい|うってい|販売してい|売られてい)";
  const negativeAbility = abilityStem + "(?:ません(?:でした)?|なかった|ない)";
  const positiveAbility = "(?:できる|出来る|[作造創]れる|つくれる|買える|かえる|見られる|借りられる|話せる|使える|触れる|ある|行ける|伺える|売っている|うっている)";
  const benefitChecks = [
    {
      kind: "restriction", title: "核對限定範圍",
      pattern: new RegExp("(?:[おご]?[\\p{Script=Han}\\p{Script=Katakana}ー]{1,18}|とうき|うつわ|おかし|おやつ|で|に|と|から|まで)しか(?!も)[^。！？!?、，,；;]{0,16}?" + negativeAbility, "gu"),
      note: "「しか〜ない」把範圍限於前面的項目。除了這一項，你有說清楚另一項活動嗎？",
    },
    {
      kind: "hedge", title: "核對傳達的把握",
      pattern: new RegExp(positiveAbility + "(?:と|とも)は?(?:限|かぎ)(?:ら(?:ない|なかった)|りません)", "gu"),
      note: "「とは限らない」表示未必如此。核對你是想保留這個可能，還是明確介紹這項活動。",
    },
    {
      kind: "denial", title: "核對前面那句",
      pattern: new RegExp(positiveAbility + "(?:という)?(?:わけ|訳)(?:で(?:は|も)|じゃ)(?:ない|なかった|ありません)", "gu"),
      note: "「わけではない」否定前面的說法。核對你是否有清楚介紹題目所需的活動。",
    },
    {
      kind: "double", title: "核對雙重否定",
      pattern: new RegExp(negativeAbility + "(?:こと(?:も|は)(?:ない|ありません)|(?:という)?(?:わけ|訳)(?:では|じゃ)(?:ない|ありません)|とは(?:言え|いえ)ない)", "gu"),
      note: "這裏有兩層否定，可以表示並非完全做不到。若要直接介紹好處，試用肯定形。",
    },
    {
      kind: "direct", title: "核對肯定與否定",
      pattern: new RegExp(negativeAbility, "gu"),
      note: "標記的是否定形。它指哪項活動？核對你有沒有清楚說出第二項可以做的事。",
    },
    {
      kind: "action", title: "核對第二項能做甚麼",
      pattern: /(?:陶器|陶芸|焼き物|うつわ|器|花束|ブーケ)(?:を|も|は)(?:自分で|自ら|手で)?(?:作りません|[作造]らない|つくらない)(?:よ|ね)?(?=[。！!\s]*$)/gu,
      note: "這裏說的是不做這件事。要介紹訪客可以親手做甚麼，請改用表示能力或機會的肯定形。",
    },
  ];

  function benefitCheck(text) {
    for (const { kind, title, pattern, note } of benefitChecks) {
      for (const match of text.matchAll(pattern)) {
        const after = text.slice(match.index + match[0].length);
        const question = /^(?:[？?]|か(?!ら)|(?:の|ん)?(?:です|でした)か|(?:でしょ(?:う)?|だろう)か)/u.test(after.trimStart());
        const endsClause = /^(?:$|[。！!、，,；;\s]|よ|ね|ぞ|(?:ん|の)?です|けれど|けど|が(?!でき)|ので|から)/u.test(after);
        if (!question && endsClause && !inQuotedSpeech(text, match.index)) return { kind, title, note, match };
      }
    }
    return null;
  }

  function inspectProduction(card, value) {
    const text = value.trim().normalize("NFC");
    const negative = card.positiveBenefits ? benefitCheck(text) : null;
    let deniedClause = "";
    if (negative && ["direct", "action"].includes(negative.kind)) {
      const { index } = negative.match;
      const separators = /[。！？!?、，,；;\n]/u;
      deniedClause = text.slice(0, index).split(separators).at(-1) + text.slice(index).split(separators)[0];
    }
    const outcomes = (card.cues ?? []).map(cue => {
      const expected = new RegExp(cue.pattern, "u");
      const purchase = cue.label === "親手做陶器" && text.match(
        /(?:陶芸(?:品)?|とうげい(?:ひん)?|陶器|とうき|焼き物|やきもの|うつわ|お皿)(?:(?:で|の)は|[がをもは])(?:買(?:える|えます|うこと[がも]でき(?:る|ます))|購入(?:でき(?:る|ます)|すること[がも]でき(?:る|ます)))(?:[よね])?(?=$|[、。！？!\s]|けど|し(?=[、。！\s]))/u,
      );
      const onlyPurchase = purchase && !expected.test(text.slice(0, purchase.index) + "。" + text.slice(purchase.index + purchase[0].length));
      const recognizedParaphrase = (card.reviewScenario === "文化中心插花展" && cue.label === "可以看插花展"
          && /(?:生け花|いけばな|華道)[^。！？\n]{0,13}?(?:ご覧|御覧)(?:にな[らりるれっ]|いただけ|頂け)/u.test(text))
        || (card.reviewScenario === "市集活動" && cue.label === "買到或找到在賣的點心"
          && /甘い(?:もの|物)[^、。！？\n]{0,14}?(?:買|かえ|かう|購入|販売|売|手に入)/u.test(text));
      const needsCheck = Boolean(text && (onlyPurchase || (!expected.test(text) && !recognizedParaphrase)));
      const replacement = onlyPurchase ? purchase : needsCheck && cue.substitution ? text.match(new RegExp(cue.substitution.pattern, "u")) : null;
      // Unfamiliar wording can justify an optional reminder. Only specific evidence raises a flag.
      return { ...cue, needsCheck, replacement,
        saysOpposite: Boolean(deniedClause && cue.caution && new RegExp(cue.caution, "u").test(deniedClause)) };
    });
    const plainPotential = text.match(/(でき|作れ|見られ|話せ|買え|借りられ)(る|た)(?:んだ)?(よ|ね)(?=[。！!?？]|\s|$)/u);
    const plain = Boolean(text && card.politeReply
      && (plainPotential || /(?:だよ|だね|だぞ|あるよ|あったよ|行くよ|行ったよ|(?:し|食べ)てね)(?:[。！!?？]|\s|$)|なんで[^。！？!?\n]{0,45}(?:の|んだ)[？?]/u.test(text)
        || (card.registerCaution && new RegExp(card.registerCaution, "u").test(text))));
    const pastPotential = card.positiveBenefits ? text.match(
      /(でき|作れ|見られ|話せ|買え|借りられ)(た|ました)(?:よ|ね|んです)?(?=[。！!?？]|\s|$)/u
    ) : null;
    const pastAvailability = Boolean(pastPotential || (text && card.positiveBenefits
      && /(?:あった|ありました)(?:よ|ね)?(?=[。！!?？]|\s|$)/u.test(text)));
    const actual = pastPotential || (plain && plainPotential);
    const toneContrast = actual ? "「" + actual[0] + "」可改成「" + actual[1] + "ます" +
      (plain && !pastAvailability ? plainPotential[3] : "") + "」。" +
      (pastAvailability ? "向對方交代現在可以做的事。" : "用禮貌句尾，語氣較適合這個情境。") : null;
    return { text, outcomes, negative, plain, pastAvailability, toneContrast, ending: verbGuide(text) };
  }

  function productionChecks(card) {
    if (card.audit) return card.audit;
    const meaning = card.cues?.length ? card.cues.map(({ label }, index) => ({ label, cues: [index] }))
      : (card.criteria ?? [card.check]).filter(Boolean).map(label => ({ label }));
    return [...meaning, { label: "句式和動詞接續完整", kind: "grammar" },
      { label: card.politeReply ? "句尾夠禮貌，適合對方" : "語氣適合對方和場合", kind: "register" }];
  }

  function currentAuditChecks() {
    return [...dialog.querySelectorAll("[data-hy-audit-check]")];
  }

  function individualAudit() {
    return Boolean(view.auditSelecting || view.auditCalibration || run.entries[run.index].auditFlagged);
  }

  function canConfirmAll(checks, done = checks.filter(input => input.checked).length) {
    return Boolean(checks.length && !done && !individualAudit() && !view.editing && !view.auditRepair
      && checks.every(input => view.auditSeen?.has(input.value)));
  }

  function seeAuditChecks(scroll) {
    const checklist = dialog.querySelector("[data-hy-audit-checklist]:not([hidden])");
    if (!scroll || !checklist || !view.open || view.editing) return;
    const limits = scroll.getBoundingClientRect();
    if (limits.height <= 0) return;
    view.auditSeen ??= new Set();
    const top = scroll.scrollTop;
    const bottom = top + limits.height;
    if (view.auditSpan?.width !== scroll.clientWidth) view.auditSpan = { width: scroll.clientWidth, top, bottom };
    else {
      view.auditSpan.top = Math.min(view.auditSpan.top, top);
      view.auditSpan.bottom = Math.max(view.auditSpan.bottom, bottom);
    }
    let added = false;
    for (const input of currentAuditChecks()) {
      if (view.auditSeen.has(input.value)) continue;
      const row = input.closest("label").getBoundingClientRect();
      const start = row.top - limits.top + top;
      const end = row.bottom - limits.top + top;
      if (row.height && start >= view.auditSpan.top - 2 && end <= view.auditSpan.bottom + 2) {
        view.auditSeen.add(input.value);
        added = true;
      }
    }
    if (added) refreshAuditAction();
  }

  function refreshAuditAction() {
    const submit = dialog.querySelector('[data-hy-action="audit-submit"]');
    const edit = dialog.querySelector('[data-hy-action="focus-draft"]');
    const review = dialog.querySelector('[data-hy-action="audit-review"]');
    const again = dialog.querySelector('[data-hy-action="audit-again"]');
    const repeat = dialog.querySelector('[data-hy-action="audit-repeat"]');
    const status = dialog.querySelector("#hy-audit-status");
    if (!submit || !status) return;

    const checks = currentAuditChecks();
    const done = checks.filter(input => input.checked).length;
    const unchecked = checks.length - done;
    const repair = view.auditNoResponse || (view.auditRepair && !view.auditChecklist);
    const unresolved = view.auditRepair && !view.auditDecision;
    const ready = checks.length > 0 && !unchecked && !unresolved && !view.editing;
    const selecting = individualAudit();
    const overview = !repair && !selecting;
    const confirmAll = canConfirmAll(checks, done);
    submit.closest(".hy-practice-audit-bar").toggleAttribute("data-hy-audit-overview", overview);
    dialog.querySelector("[data-hy-audit-checklist]").toggleAttribute("data-hy-individual", selecting);
    for (const input of checks) input.hidden = !selecting;
    edit.classList.toggle("hy-practice-button-secondary", !repair);
    edit.textContent = view.editing ? "完成修改" : dialog.querySelector("[data-hy-draft]")?.value.trim() ? "修改原句" : "寫下原句";
    review.hidden = !repair || view.editing || view.auditNoResponse;
    repeat.hidden = !view.auditNoResponse || view.editing;
    submit.hidden = Boolean(repair);
    submit.disabled = !ready && !confirmAll;
    submit.textContent = overview ? "全部做到" : "記下自評";
    again.hidden = Boolean(repair || ready);
    again.classList.remove("hy-practice-button-link");
    again.textContent = !selecting ? "有項未肯定" : run.entries[run.index].retry ? "明天再試" : "本輪尾再試";
    status.parentElement.hidden = Boolean(repair);
    const unseen = !view.auditRepair && !run.entries[run.index].auditFlagged
      && checks.some(input => !view.auditSeen?.has(input.value));
    status.textContent = selecting && unchecked
      ? done ? "已核對 " + done + "／" + checks.length + "。 勾選已做到的項目，再按「" + again.textContent + "」。"
        : "未核對要點。可勾選已做到的項目，或直接按「" + again.textContent + "」。"
      : !done && !unresolved ? (confirmAll ? "逐項對照，再選下方的自評結果" : unseen && !view.editing
        ? "向下看所有要點" : "不肯定的要點可留空")
        : "已核對 " + done + "／" + checks.length + (unresolved ? "・先確認最後說法" : "");
  }

  const contextMarkers = {
    13: /ピクニック|金曜日.*メール|会議.*月曜日|北口|コピー機|アレルギー/u,
    14: /(?:道が分かった|配送会社|正しい住所|電車を見逃|道に迷|山で)/u,
    15: /太鼓|たいこ|生け花|花束|朝食|送迎バス|陶芸|学習室|写真家|レプリカ|調理器具|絵はがき/u,
    16: /終電|身分証|資料|サイズ|箱.*ケーキ|車にぶつか|けががなく/u,
    17: /地元のお茶|地元のお菓子|家で焼いたクッキー|プリン|休みのところ/u,
    18: /声を荒らげ|数年前の行事|機材の使い方|名簿|箱を捨て/u,
    19: /ロボット|ポスター|写真を撮|お菓子を作|キャンパス|部費|幼稚園/u,
    20: /日本で陶芸|本屋を始め|時計の修理|展示館|試作の話|練習のため/u,
  };

  const scenarioText = value => value?.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "") ?? "";

  function wrongScenario(card, text, outcomes) {
    const marker = contextMarkers[run.lesson];
    if (!marker?.test(text)) return false;
    const meaningCues = card.audit ? card.audit.filter(check => !check.kind).flatMap(check => check.cues ?? [])
      .map(index => outcomes[index]).filter(Boolean)
      : outcomes.filter(cue => !cue.required && !cue.label.startsWith("把第二項"));
    if (meaningCues.some(cue => !cue.needsCheck && !cue.replacement)) return false;
    if (run.lesson === 15 && card.reviewScenario === "文化中心插花展" &&
        /(?:太鼓|たいこ)[^、。！？\n]{0,8}(?:演奏|体験|練習|叩く|たたく)/u.test(text)) return true;

    // Reusing a specific earlier model is stronger evidence than unfamiliar wording.
    const entered = scenarioText(text);
    const current = scenarioText(card.example);
    if (entered === current || entered.length < 12) return false;
    return deck[run.lesson].cards.some(base => {
      const alternates = [base, ...(base.forms ?? [])];
      return alternates.some(material => {
        const example = material.example ?? (base.id === "situation" ? material.options?.[material.answer] : "");
        return scenarioText(example) === entered;
      });
    });
  }

  function additiveAttachment(text) {
    const plain = { 買え: "買える", 買い: "買う", 作れ: "作れる", 作り: "作る", でき: "できる", 出来: "出来る",
      見られ: "見られる", 借りられ: "借りられる", 話せ: "話せる" };
    for (const match of text.matchAll(/([\p{Script=Han}\p{Script=Hiragana}]*?)(ます)(だけ(?:じゃ|では?)なく(?:て)?)/gu)) {
      if (inQuotedSpeech(text, match.index)) continue;
      const stem = Object.keys(plain).find(key => match[1].endsWith(key));
      const start = match.index + match[1].length - (stem?.length ?? 0);
      const fragment = text.slice(start, match.index + match[0].length);
      const replacement = stem ? plain[stem] + match[3] : null;
      return { match: Object.assign([fragment], { index: start }), attr: "data-hy-additive-attachment", title: "先換成動詞普通形",
        note: replacement ? "「" + fragment + "」可改成「" + replacement + "」。句尾才按對象選擇語氣。"
          : "這裏的動詞要先用普通形，再接「だけじゃなく」或「だけでなく」。句尾才按對象選擇語氣。" };
    }
    return null;
  }

  function productionWarning(card, evidence) {
    const { text, outcomes, negative, plain, pastAvailability, toneContrast, ending } = evidence;
    const response = scenarioText(text);
    const noJapaneseAnswer = /^(?:すみません|ごめん(?:なさい)?)?(?:[わ分判解]か(?:りません(?:でした)?|らない|んない)|知りません|知らない)(?:です)?$/u;
    const noChineseAnswer = /^(?:我(?:都|也)?)?(?:不知道|不太清楚|唔識|唔知|未諗到|答唔到|不懂|不会|不會)(?:呀|啊|喎|啦|呢|嘅|喇|啫|吖)?$/u;
    if (noJapaneseAnswer.test(response) || noChineseAnswer.test(response)) {
      return { attr: "data-hy-no-response", noResponse: true, title: "先再試一次",
        note: "這句只表示不清楚，還未回應題目的情境。可以重說一遍，或先看看示例。" };
    }
    if (wrongScenario(card, text, outcomes)) {
      return { attr: "data-hy-wrong-scenario", title: "先換回這題的情境",
        note: card.reviewScenario === "文化中心插花展"
          ? "你的句子在談太鼓或其他活動。這題要介紹插花展，請交代訪客可以看甚麼、親手做甚麼。"
          : "這句看來沿用了另一題的情境。回看這題的人物和事情，再改用原來的句式來回應。" };
    }
    const letters = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
    if (text && letters <= 3) return {
      attr: "data-hy-draft-fragment", fragment: true, title: "這是關鍵詞筆記嗎？",
      note: "可以先口頭補成完整回答，也可以修改原句，再核對自己有沒有說到重點。",
    };
    if (card.id === "transfer-synthesis" && card.reviewScenario === "博物館邀請和回應"
        && !/土曜|どようび/u.test(text)) {
      for (const match of text.matchAll(/日曜(?:日)?|にちようび/gu)) {
        const clause = text.slice(match.index + match[0].length).split(/[。！？!?\n]/u)[0].trim();
        const declined = /^(?:は|に(?:は)?|の|だと|なら|で)?(?:[、，,]\s*)?(?:無理|むり|だめ|ダメ|難し|むずかし|都合が悪|(?:行け|伺え|来られ|来れ|参加でき|行き|伺い|来|参加し)(?:ません(?!か)|ない)|(?:で(?:は)?|じゃ)なく|では(?:ない|ありません)|以外)/u.test(clause);
        if (declined || inQuotedSpeech(text, match.index)) continue;
        return { match, attr: "data-hy-museum-day", title: "對照邀請的日期",
          note: "題目是邀請星期六來。你寫了星期日。邀請和接受時，請核對兩個角色說的是同一天。" };
      }
    }
    const replacement = outcomes.find(cue => cue.replacement);
    if (replacement) return { match: replacement.replacement, attr: 'data-hy-substitution', title: "補回題目要求",
      note: replacement.label === "親手做陶器"
        ? "買成品和親手做是兩項不同的活動。後半句要讓朋友知道遊客可以親手做陶器。"
        : replacement.substitution.note };
    const polarity = negative && { match: negative.match, attr: 'data-hy-polarity="' + negative.kind + '"',
      title: negative.title, note: negative.note };
    const attachment = card.positiveBenefits ? additiveAttachment(text) : null;
    const verbForm = ending && { ...ending, attr: "data-hy-verb-form", title: "核對接續" };
    const issues = [attachment, polarity, verbForm].filter(Boolean);
    if (issues.length) return { ...issues[0], additional: issues.slice(1) };
    if (plain || pastAvailability) return {
      attr: (plain ? "data-hy-register" : "") + (pastAvailability ? " data-hy-tense" : ""),
      title: "核對" + (plain && pastAvailability ? "語氣和時態" : plain ? "語氣" : "時態"),
      note: toneContrast ?? card.speechGuide?.contrast ?? "讀一次句尾，確認對方和現在的情境。",
    };
    const required = outcomes.find(cue => cue.needsCheck && cue.required);
    const market = run.lesson === 15 && card.id === "transfer" && card.reviewScenario === "市集活動";
    const connector = market && evidence.text.match(/だけ(?:じゃ|で(?:は)?)なく(?:て)?/u);
    if (connector) {
      const second = evidence.text.slice(connector.index + connector[0].length);
      const hasAlso = /も/u.test(second);
      const performed = /器を作ります|陶芸を作ります|陶芸をします|器を作るよ/u.test(second);
      const canDo = /(?:でき|出来|作れ|つくれ|体験でき)/u.test(second);
      if (!hasAlso || (performed && !canDo)) return {
        attr: "data-hy-market-connector", title: "補好後半句",
        note: !hasAlso ? "後半句有冇用「も」講多一樣可以做嘅事？" : "後半句係講客人可以做乜，定係自己實際會做乜？",
        example: "器を作ることもできるよ。",
      };
    }
    return required ? { attr: "data-hy-required-form", title: "核對本課句式",
      note: "用本課句式把兩項意思連起來，再說一遍。你也可以保留自己的用詞。" } : null;
  }

  function draftCalibration(card, evidence, checks) {
    const { text, outcomes } = evidence;
    if (!text || !card.example) return null;
    const comparable = value => scenarioText(value?.replace(/^[^\n「。]+｜/gmu, ""));
    const answer = comparable(text);
    if ([card.example, card.alternativeExample?.example].some(sample => sample && answer === comparable(sample))) return null;

    const meaning = checks.filter(check => !check.kind);
    const known = meaning.filter(check => check.cues?.some(index => outcomes[index] &&
      !outcomes[index].required && !outcomes[index].label.startsWith("把第二項")));
    const uncertain = known.filter(check => check.cues.some(index => {
      const cue = outcomes[index];
      return cue?.needsCheck && !cue.required && !cue.label.startsWith("把第二項");
    }));

    const limited = card.positiveBenefits && (uncertain.length || !known.length)
      && /だけ(?:です(?:よ|ね)?|だ(?:よ|ね)?|でした|だった)?(?=$|[。！!\s])/u.test(text);
    if (limited) return {
      title: "題目要加上另一項",
      note: "「だけ」說的是只有這一項。請對照示例，留意" +
        (uncertain.length ? "「" + uncertain.map(check => check.label).join("」和「") + "」有沒有說出來。" : "第二項意思有沒有說出來。"),
    };
    if (uncertain.length) return {
      title: "對照這些題意",
      note: "請核對「" + uncertain.map(check => check.label).join("」和「") + "」有沒有用自己的話說出來。可以保留不同的用詞。",
    };
    if (known.length) return null;

    // With no authored cues, only use model words to offer a comparison, never a correctness claim.
    const model = card.example.replace(/^[^\n「。]+｜/gmu, "");
    const anchors = [...new Set((model.match(/[\p{Script=Han}\p{Script=Katakana}]{2,}/gu) ?? [])
      .filter(word => !/^(?:今日|今回|本日|時間|相手|自分|本当)$/u.test(word)))];
    const overlap = anchors.filter(word => text.includes(word)).length;
    if (overlap >= Math.min(2, anchors.length) && anchors.length && answer.length >= comparable(model).length * .55) return null;
    return {
      title: "先和示例對照題意",
      note: meaning.length ? "留意「" + meaning.slice(0, 3).map(check => check.label.replace(/。$/u, "")).join("」和「") +
        "」。用詞可以不同，逐項核對自己有沒有說到。"
        : "核對有沒有把題目要求的意思說清楚。用詞可以跟示例不同。",
    };
  }

  function refreshProduction() {
    const region = dialog.querySelector("[data-hy-evidence]");
    const draft = dialog.querySelector("[data-hy-draft]");
    if (!region || !draft) return;

    const entry = run.entries[run.index];
    const card = exerciseFor(entry);
    const evidence = inspectProduction(card, draft.value);
    const { text, outcomes } = evidence;
    const checks = productionChecks(card);
    const previous = entry.retry && run.entries.find(item => !item.retry && item.id === entry.id);
    const priorMisses = previous?.auditUnverified ? [] : previous?.auditMisses ?? [];
    const warning = productionWarning(card, evidence);
    const calibration = warning?.noResponse || warning?.fragment ? null : draftCalibration(card, evidence, checks);
    view.auditRepair = Boolean(warning);
    view.auditNoResponse = Boolean(warning?.noResponse);
    view.auditCalibration = Boolean(calibration);
    let changed = false;
    if (!view.editing && ((warning && !warning.noResponse) || calibration) && !entry.auditFlagged) {
      entry.auditFlagged = true;
      changed = true;
    }
    if (calibration && !view.editing && !view.auditModelOffered) {
      view.auditModelOffered = true;
      view.exampleOpen = true;
      if (!entry.exampleSeen) { entry.exampleSeen = true; changed = true; }
    }
    if (changed) persistRun();
    const guidance = warning ?? (calibration && { ...calibration, attr: "data-hy-calibration" });
    const issues = guidance ? [guidance, ...(guidance.additional ?? [])] : [];
    const marks = issues.map(issue => issue.match).filter(Boolean).sort((a, b) => a.index - b.index);
    let ownLine = "";
    let end = 0;
    for (const mark of marks) {
      if (mark.index < end) continue;
      ownLine += escape(text.slice(end, mark.index)) + "<mark>" + escape(mark[0]) + "</mark>";
      end = mark.index + mark[0].length;
    }
    ownLine += escape(text.slice(end));
    const tip = guidance ? '<p class="hy-practice-caution" ' + issues.map(issue => issue.attr).join(" ") +
      (calibration && warning ? " data-hy-calibration" : "") + ">" +
      issues.map(issue => "<strong>" + escape(issue.title) + "</strong> " + escape(issue.note)).join("<br>") +
      "</p>" + (guidance.example
        ? '<details class="hy-practice-reference hy-practice-repair-phrase" data-hy-audit-advice><summary>看後半句的改法</summary><p lang="ja">' +
          escape(guidance.example) + "</p></details>" : "") : "";
    const resolution = warning && !warning.noResponse ? '<div class="hy-practice-audit-resolution" data-hy-audit-resolution><p tabindex="-1">先確認你最後採用的說法。</p>' +
      button("audit-corrected", warning.fragment ? "我已口頭補成完整句" : "我已口頭改正", "hy-practice-button-quiet",
        'aria-pressed="' + (view.auditDecision === "corrected") + '"') +
      (warning.fragment ? "" : button("audit-confirmed", "我的說法也合適", "hy-practice-button-quiet",
        'aria-pressed="' + (view.auditDecision === "confirmed") + '"')) + "</div>" : "";
    const advisoryNotes = outcomes.filter(cue => cue.needsCheck && !cue.required && !cue.replacement && !cue.saysOpposite)
      .map(cue => cue.nudge);
    for (const check of checks) {
      if (check.note && check.cues?.some(index => outcomes[index]?.needsCheck)) advisoryNotes.push(check.note);
    }
    const toneOnly = card.registerExamples?.length && priorMisses.length === 1 && checks[priorMisses[0]]?.kind === "register";
    const friendTone = toneOnly && run.lesson === 15 && card.reviewScenario === "市集活動"
      ? '<dl class="hy-practice-register-examples hy-practice-retry-tone" aria-label="比較對朋友和初次見面的說法">' +
        '<div><dt>和熟朋友說</dt><dd lang="ja">作れるよ</dd></div><div><dt>初次接待客人</dt><dd lang="ja">作れます</dd></div></dl>' : "";
    const friendlyOption = !warning && run.lesson === 15 && card.reviewScenario === "市集活動"
      && /(?:でき|出来)ます(?:よ|ね)?(?=[。！!\s]|$)/u.test(text)
      ? '<small class="hy-practice-grammar-form">跟熟朋友也可以說 <span lang="ja">「できるよ」</span>。<span lang="ja">「できます」</span>較禮貌，意思一樣。</small>' : "";
    const guide = card.speechGuide?.check;
    if (guide) advisoryNotes.push(guide);
    const contrast = card.speechGuide?.contrast;
    if (contrast && contrast !== guide) advisoryNotes.push(contrast);
    const audience = card.registerExamples?.length
      ? '<dl class="hy-practice-register-examples">' + card.registerExamples.map(({ example, label }) =>
        "<div><dt>" + escape(label) + '</dt><dd lang="ja">' + escape(example) + "</dd></div>").join("") + "</dl>" : "";
    const advice = advisoryNotes.length || audience
      ? '<details class="hy-practice-reference hy-practice-audit-advice" data-hy-audit-advice><summary>' +
        (audience ? "核對要點和對話語氣" : "查看核對提示") + '</summary><ul>' +
        advisoryNotes.map(note => "<li>" + escape(note) + "</li>").join("") + "</ul>" + audience + "</details>" : "";
    const inlineSample = '<section class="hy-practice-example-section hy-practice-inline-sample" id="hy-practice-example" data-hy-example aria-label="示例回答"' +
      (view.exampleOpen ? "" : " hidden") + ">" + exampleFrame(card, entry) + "</section>";
    const rows = checks.map((check, index) => {
      const cues = (check.cues ?? []).map(cue => outcomes[cue]);
      const flagged = cues.some(cue => cue?.replacement || cue?.saysOpposite || (cue?.required && cue.needsCheck));
      const advisory = !flagged && cues.some(cue => cue?.needsCheck);
      const priorMiss = priorMisses.includes(index);
      const frame = check.kind === "grammar" && cues.some(cue => cue?.required)
        ? card.criteria?.map(criterion => criterion.match(/「([^」]+)」/u)?.[1]).find(Boolean) : null;
      const label = check.kind === "register" && check.label.includes("朋友") ? "用朋友之間的語氣" : check.label;
      const attachmentCue = card.positiveBenefits && check.kind === "grammar"
        ? '<small class="hy-practice-grammar-form">用 <span lang="ja">「だけじゃなく」</span> 時，動詞用普通形</small>' : "";
      const shownLabel = frame ? '動詞用普通形＋<span lang="ja">「' + escape(frame.replace(/^～/u, "").replace(/、～/gu, "…")) +
        '」</span>' : escape(label) + attachmentCue;
      return '<li' + (flagged || advisory ? ' data-hy-cue-missing' : "") + (advisory ? ' data-hy-cue-advisory' : "") +
        (priorMiss ? ' data-hy-prior-miss' : "") + '><label><input type="checkbox" data-hy-audit-check value="' + index + '"><strong>' +
        shownLabel + (check.kind === "register" ? friendlyOption : "") + '</strong>' + (priorMiss ? '<span class="hy-practice-prior-tag">前次待練</span>' : "") +
        (flagged ? '<span class="hy-practice-audit-tag">再核對</span>' : "") + "</label></li>";
    });
    const edit = button("focus-draft", view.editing ? "完成修改" : text ? "修改原句" : "寫下原句", "hy-practice-button-secondary",
      'aria-expanded="' + Boolean(view.editing) + '"');
    const sample = button(view.exampleOpen ? "hide-example" : "show-example", view.exampleOpen ? "收起示例" : "看示例",
      "hy-practice-button-link", 'data-hy-example-shortcut aria-controls="hy-practice-example" aria-expanded="' + Boolean(view.exampleOpen) + '"');
    const comparison = tip + friendTone + inlineSample;
    region.innerHTML = '<div class="hy-practice-audit-answer-head"><h3 tabindex="-1">你的回答</h3>' +
      '<div class="hy-practice-audit-answer-tools">' + edit + sample + "</div></div>" +
      (text ? '<p class="hy-practice-own-line" lang="ja">' + ownLine + "</p>"
        : '<p class="hy-practice-audit-note">回想剛才說的句子。</p>') + (view.auditChecklist ? "" : comparison) +
      '<div data-hy-audit-checklist' + (warning && (!view.auditChecklist || warning.noResponse) ? " hidden" : "") + '>' +
      '<h4 id="hy-audit-instruction" class="hy-practice-audit-heading" tabindex="-1">核對這 ' + checks.length + ' 項</h4>' +
      '<ul aria-labelledby="hy-audit-instruction">' + rows.join("") + "</ul>" + resolution + advice + "</div>" +
      (view.auditChecklist ? comparison : "");
    refreshAuditAction();
    requestAnimationFrame(updateScrollCue);
  }

  function repairNotes(card) {
    if (!card.repairs?.length) return "";
    return '<details class="hy-practice-reference hy-practice-repairs"><summary>常見改法</summary>' +
      card.repairs.map(repair => '<section><p><strong>原句</strong> <span lang="ja">' + escape(repair.before) +
        '</span></p><p><strong>可以改成</strong> <span lang="ja">' + escape(repair.after) +
        '</span></p><p class="hy-practice-repair-note">' + escape(repair.note) + '</p></section>').join("") + "</details>";
  }

  function exampleContent(card) {
    const alternate = card.alternativeExample;
    const comparison = alternate ? '<details class="hy-practice-reference" data-hy-alternative-example><summary>' +
      escape(alternate.label) + '</summary><p lang="ja">' + escape(alternate.example) + '</p><p>' + escape(alternate.note) + '</p></details>' : "";
    return model("示例回答", card.example, card.criteria ?? [card.check]) + comparison + repairNotes(card);
  }

  function exampleFrame(card, entry) {
    if (view.exampleOpen) {
      if (entry.result) return exampleContent(card) + button("hide-example", "收起示例", "hy-practice-button-link");
      const lines = (card.example || "").split("\n");
      const extra = lines.length > 1 || card.repairs?.length || card.alternativeExample;
      return model("參考說法", lines[0]) + (extra
        ? '<details class="hy-practice-reference hy-practice-expanded-example"><summary>完整示例與說明</summary>' +
          exampleContent(card) + "</details>" : "");
    }
    if (!entry.result) return "";
    return button("show-example", entry.exampleSeen ? "再看示例" : "查看示例", "hy-practice-button-secondary");
  }

  function inputAndModel(card, result) {
    if (card.kind === "transfer") {
      const instruction = card.textPractice && view.reading ? "先說完整回應，也可以寫下來" : "先試着說，再選擇是否寫下來";
      const entryField = '<label class="hy-practice-field">' + instruction + '<textarea data-hy-draft lang="ja" rows="2" autocomplete="off" spellcheck="false" maxlength="1000" aria-describedby="hy-tab-draft-note"></textarea></label>' +
        '<p id="hy-tab-draft-note" class="hy-practice-draft-note">文字暫存在這個分頁，送出或略過時清除。' +
        button("discard", "清除文字", "hy-practice-button-link") + "</p>";
      const retry = run.entries[run.index]?.retry;
      const promptHint = card.hint || (retry ? card.speechGuide?.check : "");
      const hint = promptHint && !view.open && !result
        ? (view.hint ? '<p class="hy-practice-clue" tabindex="-1">提示 <span' + (card.hint ? ' lang="ja"' : "") + '>' + escape(promptHint) + "</span></p>"
          : button("hint", retry && /[ぁ-ゖァ-ヺ]/u.test(promptHint) ? "看日語提示" : "想不起來？看提示", "hy-practice-button-link")) : "";
      if (!view.open && !result) return entryField + button("reveal", "試過了，開始自評") + hint;
      const evidence = !result ? '<section class="hy-practice-evidence" data-hy-evidence aria-label="自己的句子和核對線索"></section>' : "";
      const editable = !result ? '<div data-hy-edit-block' + (view.editing ? "" : " hidden") + ">" + entryField + "</div>" : "";
      if (!result) return editable + evidence;
      return '<section class="hy-practice-example-section" id="hy-practice-example" data-hy-example aria-label="示例回答">' +
        exampleFrame(card, run.entries[run.index]) + "</section>";
    }
    if (card.kind === "shadow") {
      if (!view.open && !result) return button("reveal", "查看分句示例", "hy-practice-button-secondary");
      if (view.hiddenModel && !result) return '<p class="hy-practice-shadow-instruction" tabindex="-1">現在遮住了文字。請試着說完整一句，再自評是否保留關鍵表達。</p>' +
        button("show-model", "再看一遍", "hy-practice-button-link");
      return model("錄音片段", card.transcript) + model("延伸到完整對話", card.example, [card.check]) +
        (!result ? button("hide-model", "遮住文字，再說一遍", "hy-practice-button-secondary") : "");
    }
    return "";
  }

  function model(title, example, criteria = []) {
    const notes = criteria.filter(Boolean).map(criterion => "<li>" + escape(criterion) + "</li>");
    return '<div class="hy-practice-model"><h3 tabindex="-1">' + title +
      '</h3><p class="hy-practice-example" lang="ja">' + escape(example) + "</p>" +
      (notes.length ? '<ul class="hy-practice-criterion">' + notes.join("") + "</ul>" : "") + "</div>";
  }

  function conversationTurns(turns) {
    return '<dl class="hy-practice-turns" lang="ja">' + turns.map(turn =>
      "<div><dt>" + escape(turn.speaker) + "</dt><dd>" + escape(turn.text) + "</dd></div>"
    ).join("") + "</dl>";
  }

  function readingCard(card) {
    return card.modelId ? cardsFor(run.lesson).get(card.modelId) : card;
  }

  function comparisonDetails(before, after) {
    return before && after ? '<details class="hy-practice-reference"><summary>對照這次和上次的句子</summary><p>第一次</p><p lang="ja">' +
      escape(before) + '</p><p>這一次</p><p lang="ja">' + escape(after) + "</p></details>" : "";
  }

  function sourceLink(card) {
    return '<p class="hy-practice-source"><a data-hy-source href="' + escape(card.href) + '">' +
      escape(card.sourceTitle || "回看第 " + run.lesson + " 課課本會話") + "</a></p>";
  }

  function answerWithFocus(value, phrase) {
    const at = phrase && value?.indexOf(phrase);
    if (typeof value !== "string" || !phrase || at < 0 || value.indexOf(phrase, at + phrase.length) >= 0) return escape(value);
    return escape(value.slice(0, at)) + "<mark>" + escape(phrase) + "</mark>" + escape(value.slice(at + phrase.length));
  }

  function feedbackFor(card, entry) {
    const { result, selected } = entry;
    const scored = result === "read" ? entry.textOutcome : result;
    const title = entry.textProduction ? (entry.textSelf === "self" ? "已記下文字代練的自評" : "已標記文字代練要點")
      : { correct: "答對了", incorrect: "再留意這一點", self: "已記下你的自評", again: "已加入重溫", read: "已核對文字答案" }[result];
    let notes = "";
    if (scored === "correct" || scored === "incorrect") {
      const exact = card.options?.[card.answer] || card.answer;
      const chosenFeedback = scored === "incorrect" ? card.feedback?.[selected] : "";
      const chosen = scored === "incorrect" ? (card.options?.[selected] || view.dictation) : "";
      const lang = card.optionLanguage ? ' lang="' + escape(card.optionLanguage) + '"' : !card.options && card.kind === "listening" ? ' lang="ja"' : "";
      const quoted = [...(chosenFeedback || "").matchAll(/「([^」]+)」/gu)].map(match => match[1]).filter(value => value.length > 1);
      const taikoContrast = run.lesson === 15 && card.id === "situation" && !retryMaterial(card, entry)
        ? [["体験はできません", "体験もできます"], ["演奏者と話すこともできます", "太鼓の演奏がある"]][selected]
        : null;
      const chosenFocus = taikoContrast?.[0] ?? quoted.find(value => chosen?.includes(value));
      const correctFocus = taikoContrast?.[1];
      const chosenLine = chosen ? '<div class="hy-practice-chosen"><p><strong>你的回答</strong> <span' + lang + '>' +
        answerWithFocus(chosen, chosenFocus) + '</span></p>' +
        (chosenFeedback ? '<p class="hy-practice-option-rationale"><strong>錯因</strong> ' + escape(chosenFeedback) + "</p>" : "") + "</div>" : "";
      const solution = '<p class="hy-practice-solution"><strong>' + (scored === "correct" ? "正確" : "參考答案") + '</strong> <span' +
        lang + '>' + answerWithFocus(exact, correctFocus) + '</span></p>' +
        (card.explanation ? "<p>" + escape(card.explanation) + "</p>" : "");
      const recall = retryMaterial(card, entry);
      const fullLine = recall ? '<p class="hy-practice-recall-solution" lang="ja">' +
        escape(recall.line.replace("＿＿", exact)) + "</p>" : "";
      notes = chosenLine + solution + fullLine;
    } else if (result === "again") {
      notes = entry.auditUnverified ? "<p>這次未逐項核對，已留待再試。</p>" : "<p>這次已記下需要補練的要點。</p>";
    }
    if (entry.roleHintUsed && result === "correct") notes += "<p>看提示後答對。下次可先只聽聲音，再自己判斷。</p>";
    if (entry.deferred && result !== "read") notes += "<p>已排到明天再試。</p>";
    if (result === "read") {
      const textResult = scored === "correct" ? "文字答對了。" : scored === "incorrect" ? "再比較你的答案和課本原句。" : "";
      notes = "<p>" + (entry.textProduction
        ? (entry.deferred && entry.textSelf === "again" ? "這段表達留待明天再試，原聲仍待補聽。" : "已練習表達，錄音另排補聽。")
        : textResult + "這次計作文字練習，錄音排在下次補聽。") + "</p>" + notes;
    }
    const addedRetry = !entry.retry && run.entries.some(item => item.retry && item.id === entry.id);
    if (addedRetry) notes += '<p class="hy-practice-retry-note">這題已排在初次題目之後。</p>';
    if (result === "self" && entry.assisted) {
      const context = { targeted: "這次按先前選的要點再試。", hint: "作答前參照了提示。", example: "這次參照了示例。", reviewed: "這次已核對自己的說法。", checked: "作答後查證過自己的說法。" };
      notes += "<p>" + context[entry.assistance] + "明天可再自己回想。</p>";
    }
    const reference = card.formation ? '<details class="hy-practice-reference"><summary>在這裏複習接續和例句</summary>' +
      '<p>' + escape(card.formation) + '</p><p lang="ja">' + escape(card.sourceExample?.[0]) + "</p><p>" +
      escape(card.sourceExample?.[1]) + "</p></details>" : "";
    if (card.turns) notes += '<section class="hy-practice-model"><h3>課本對話</h3>' + conversationTurns(card.turns) + "</section>";
    const comparison = entry.retry ? comparisonDetails(firstAttempts.get(entry.id), view.retryAttempt) : "";
    const source = sourceLink(card);
    return '<section class="hy-practice-feedback ' + (scored === "incorrect" || result === "again" ? "hy-practice-feedback-retry" : "") +
      '" data-hy-feedback tabindex="-1"><h3>' + title + "</h3>" + notes + comparison + reference + source + "</section>";
  }

  function listeningRecall(card, entry) {
    if (card.kind !== "listening" || !card.options || entry.listeningRecallVersion !== 1) return "";
    const whole = Boolean(card.turns?.length);
    return '<div class="hy-practice-listening-recall" data-hy-listening-recall>' +
      '<p id="hy-listening-recall-note">' + (whole
        ? "重聽後，先自己說出對話關鍵的意思。"
        : "重聽後，先自己試說聽到的日語。") + '</p>' +
      '<label class="hy-practice-field"><span>也可以寫下來（選填）</span><textarea data-hy-draft ' +
      (whole ? '' : 'lang="ja" ') + 'rows="1" maxlength="200" autocomplete="off" spellcheck="false" aria-describedby="hy-listening-recall-note hy-listening-draft-note"></textarea></label>' +
      '<p class="hy-practice-draft-note" id="hy-listening-draft-note">只在這個分頁暫存，作答、略過或切換練習時清除。</p></div>';
  }

  function sideActions(entry) {
    const recorded = currentCard(entry);
    const hasAudio = recorded.kind === "listening" || recorded.kind === "shadow";
    const fallback = hasAudio && view.reading;
    const invite = isGuidedInvitation(run.lesson, run.mode, entry) && !fallback && !view.inviteShort;
    return '<div class="hy-practice-side-actions">' +
      (invite ? button("invite-short", "略過邀請，直接辨音", "hy-practice-button-link", "data-hy-direct-short") : "") +
      (hasAudio && !fallback ? button("text", "改用文字練習", "hy-practice-button-link") : "") +
      (fallback ? button("audio", "返回聽辨", "hy-practice-button-link", 'aria-describedby="hy-audio-offline"') +
        '<span class="hy-practice-count-note" id="hy-audio-offline" data-hy-audio-offline role="status" hidden>目前離線，連線後可返回聽辨。</span>' : "") +
      button("skip", "跳過這題", "hy-practice-button-link") + "</div>";
  }

  function renderExercise(entry) {
    const recorded = currentCard(entry);
    const card = exerciseFor(entry);
    const result = entry.result;
    const hasAudio = recorded.kind === "listening" || recorded.kind === "shadow";
    const fallback = hasAudio && (view.reading || result === "read");
    const writtenRecall = Boolean(recorded.textPractice && (entry.textProduction || (!result && view.reading)));
    const alternate = fallback && !writtenRecall ? readingCard(recorded) : null;
    const guided = isGuidedInvitation(run.lesson, run.mode, entry) && !fallback;
    const invite = guided && !result && !view.inviteShort;
    const shadowVoice = voice && run.mode === "deep" && recorded.kind === "shadow" && !result && !fallback;
    const track = hasAudio && !fallback ? activeTrack(card, entry) : null;
    const recall = retryMaterial(recorded, entry);
    const scene = alternate ? alternate.clozeContext : recorded.assessmentLine || recorded.context;
    const speaker = recorded.kind === "choice" && recorded.contextSpeaker
      ? '<span class="hy-practice-context-speaker">' + escape(recorded.contextSpeaker) + "</span>" : "";
    const context = alternate?.turns ? conversationTurns(alternate.turns)
      : (scene ? '<div class="hy-practice-quote">' + speaker + '<p class="hy-practice-context" lang="ja">' + escape(scene) + "</p></div>" : "") +
        (alternate ? '<p class="hy-practice-clue">' + escape(alternate.textClue) + "</p>" : "");
    const dictationNote = !fallback && !result && card.spokenAffixes
      ? '<p class="hy-practice-count-note" id="hy-dictation-note">填上空欄即可。錄音中相接的字詞也可一併填寫。</p>' : "";
    let action = "";
    if (invite) {
      action = '<div class="hy-practice-invite-turn" data-hy-invite-turn hidden><p><strong>換你接話</strong> 想好後，聽米勒怎樣接。</p>' +
        button("invite-short", "我試過了，聽短句") + (voice ? '<div data-hy-voice-slot="reply"></div>' : "") + "</div>";
    } else if (alternate) {
      if (!result) action = view.open ? answerPicker(alternate, entry, true)
        : button("reveal", alternate.options ? "想好了，查看選項" : "填入表達");
    } else if (card.kind === "choice" || card.kind === "listening") {
      if (!result) {
        const reconstruction = !fallback ? listeningRecall(card, entry) : "";
        if (view.open || ((card.quizId || card.newMaterial) && !card.recallBeforeOptions)) {
          action = (reconstruction && view.draft?.trim() ? '<p class="hy-practice-listening-draft"><strong>你回想的說法</strong> ' +
            '<span' + (card.turns?.length ? "" : ' lang="ja"') + '>' + escape(view.draft.trim()) + '</span></p>' : "") + answerPicker(card, entry);
        } else {
          action = reconstruction + button("reveal", reconstruction || recall ? "試過了，查看選項"
            : card.kind === "listening" && !card.options ? "填寫聽到的內容" : "想好了，查看選項", "",
          card.kind === "listening" ? "data-hy-needs-audio disabled" : "");
        }
      }
    } else {
      action = inputAndModel(card, result);
      if (view.open && !result && card.kind === "shadow" && view.hiddenModel) {
        action += '<div class="hy-practice-actions">' +
          button("self", card.kind === "shadow" ? "我說完了，也保留了重點" : "做到這些要點", "",
            card.kind === "shadow" ? "data-hy-needs-audio disabled" : "") +
          button("again", "想再練一次", "hy-practice-button-secondary") + "</div>";
      }
    }
    const original = entry.retry && card.kind === "transfer" && run.entries.find(item => !item.retry && item.id === entry.id);
    const checklist = original?.auditMisses?.length ? productionChecks(card).map(check => check.label) : card.criteria ?? [card.check];
    const missed = (original?.auditMisses ?? original?.missed ?? []).map(index => checklist[index]).filter(Boolean);
    const missedEveryCheck = missed.length > 1 && missed.length === checklist.length;
    const coached = missedEveryCheck ? card.retryFocus ?? productionChecks(card).find(check => !check.kind)?.label : null;
    const focusChecks = (coached ? [coached] : missed).map(label =>
      label.replace(/(?:用|以)?「[^」]*[ぁ-ゖァ-ヺ][^」]*」/gu, "").trim().replace(/[。！]$/u, "") || "本課句式");
    const needsWork = original?.auditUnverified
      ? '<p class="hy-practice-review-cue">上次未逐項核對，今次先重說完整句。</p>'
      : missed.length ? '<p class="hy-practice-review-cue"><strong>這次先補</strong> ' +
        focusChecks.map(escape).join("、") + "。重說完整句，再核對全部 " + checklist.length + " 項。</p>" : "";
    const roleCue = hasAudio && !fallback && !result && card.roleCue
      ? run.lesson === 15 ? '<details class="hy-practice-reference hy-practice-listening-hint" data-hy-role-hint' +
        (entry.roleHintUsed ? " open" : "") + '><summary>需要分辨說話者？</summary><p class="hy-practice-role-cue">' +
        escape(card.roleCue) + "</p></details>"
        : '<p class="hy-practice-role-cue">' + escape(card.roleCue) + "</p>"
      : "";
    const practiced = run.mode === "deep" && !run.revisiting && !result && !entry.retry
      && practicedToday(recordsFor(run.lesson), entry.id);
    const revisitNotice = practiced ? '<p class="hy-practice-count-note">這題今天已做過，可再練一次或略過。</p>' : "";
    const auditing = !result && view.open && card.kind === "transfer";
    const due = !fallback && !result && !auditing && run.mode === "review" && schedule(run.lesson).due.find(item => item.id === card.id);
    const compactWrong = (result === "incorrect" || entry.textOutcome === "incorrect")
      && matchMedia("(max-width: 340px) and (max-height: 610px)").matches;
    const prompt = escape(alternate ? (alternate.readingPrompt || (alternate.options ? "哪一句最符合這個情境？" : "根據提示，填回對話中的日語。")) : card.prompt);
    const heading = '<h2 id="hy-practice-title" tabindex="-1">' +
      (compactWrong ? "核對答案" : auditing ? "核對回答" : invite ? escape(invitationPrompt) : recall ? "先試着說出空白的部分" : prompt) + "</h2>";
    const originalQuestion = '<details class="hy-practice-reference hy-practice-original"><summary>查看原題</summary><p>' +
      prompt + "</p>" + context + "</details>";
    const question = recall ? '<section class="hy-practice-recall"><p>' + escape(recall.cue) +
      '</p><p class="hy-practice-context" lang="ja" aria-label="' + escape(recall.line.replace("＿＿", "（空欄）")) +
      '">' + escape(recall.line) + "</p></section>" + originalQuestion
      : compactWrong || auditing ? originalQuestion : context;
    const replay = guided && result ? '<section class="hy-practice-reply"><h3>對照原對答</h3>' + audioControls(track, true) +
      "<p>伊爾萬先邀請兩位客人。米勒接着轉向中村課長，婉轉提議兩人一起去聽演出。</p></section>" : "";
    const listeningIntro = hasAudio && !fallback && !result && !view.open && !entry.listeningRecallVersion;
    return '<div class="hy-practice-step"' + (auditing ? ' data-hy-audit-open' : "") +
      (listeningIntro ? ' data-hy-listening-intro' : "") + '><p class="hy-practice-stage">' +
      (invite ? "先聽邀請" : writtenRecall ? card.heading : fallback ? "文字替代練習" : entry.retry ? (entry.targeted ? "針對要點再試" : "隔題重試") : card.heading) + '</p>' +
      heading + (due ? '<p class="hy-practice-review-cue"><strong>' + escape(due.status) + "</strong> " + escape(due.action) + "</p>" : "") +
      question + dictationNote + (auditing ? "" : needsWork) + revisitNotice + roleCue + (track && !result ? audioControls(track, invite) : "") +
      '<div class="hy-practice-response">' + action + (shadowVoice ? '<div data-hy-voice-slot="shadow"></div>' : "") + "</div>" + replay +
      (result ? feedbackFor(alternate ?? card, entry) : "") +
      (track && result && !guided ? audioControls(track) : "") +
      (auditing ? '<div class="hy-practice-actions" data-hy-footer>' + sideActions(entry) + "</div>" : "") + "</div>";
  }

  const reviewLabels = Object.freeze({
    audio: "待補聽", self: "表達自評", recovery: "更正後重溫", recall: "回想與辨析",
  });

  function reviewList(due, upcoming, transitions) {
    if (!due.length && !upcoming.length) return "";
    const byDate = new Map();
    for (const item of upcoming) {
      if (!byDate.has(item.date)) byDate.set(item.date, []);
      byDate.get(item.date).push(item);
    }
    const dates = [...byDate];
    const futureActivity = { audio: "補聽", self: "開口自評", recovery: "更正後再想", listening: "聽辨", recall: "回想與辨析" };
    const show = (label, items, date = "") => {
      const counts = Object.entries(futureActivity).map(([type, name]) => {
        const n = items.filter(item => (item.category === "recall" && item.kind === "listening" ? "listening" : item.category) === type).length;
        return n ? n + " 題" + name : "";
      }).filter(Boolean);
      const lines = items.map(item => {
        const changed = transitions.get(item.id);
        const name = changed ? '<strong class="hy-practice-transitions"><span>本輪</span> ' + escape(changed.from) +
          ' <span aria-hidden="true">→</span> <span>下次</span> ' + escape(item.scenario) + "</strong>" : "<strong>" + escape(item.title) + "</strong>";
        const originalDue = !date && validDate(item.date) && item.date < localDate(Date.now())
          ? ' · <time datetime="' + item.date + '">原定 ' + escape(formatDate(item.date)) + "</time>" : "";
        return "<li>" + name + '<span class="hy-practice-review-state">' + escape(item.status) + originalDue +
          '</span><span class="hy-practice-review-action">' + escape(item.action) + "</span>" + (item.category === "audio"
            ? button("supplement", "現在補聽", "hy-practice-button-link hy-practice-review-play", 'data-hy-card="' + escape(item.id) + '"') : "") + "</li>";
      }).join("");
      return '<details class="hy-practice-review-group"' + (date ? ' data-hy-review-date="' + date + '"' : ' data-hy-review-due') +
        '><summary><strong>' + (date ? '<time datetime="' + date + '">' + escape(label) + "</time>" : escape(label)) +
        ' · ' + items.length + ' 題</strong><span>' + escape(counts.join("・")) +
        "</span></summary><ul>" + lines + "</ul></details>";
    };
    const groups = (due.length ? show("已到期", due) : "") +
      (dates.length ? show(formatDate(dates[0][0]), dates[0][1], dates[0][0]) : "");
    const later = dates.slice(1).map(([date, items]) => show(formatDate(date), items, date)).join("");
    return '<section class="hy-practice-review-list"><h3>下次要練甚麼</h3>' + groups + (later
      ? '<details class="hy-practice-review-later"><summary>其後 ' + (dates.length - 1) + " 個複習日</summary>" + later + "</details>" : "") + "</section>";
  }

  function reviewTransitions(stats, initial, retries) {
    const latest = new Map([...initial, ...retries].filter(entry => validResult(entry.result)).map(entry => [entry.id, entry]));
    const upcoming = [...stats.dueItems, ...stats.upcomingItems];
    return new Map(upcoming.flatMap(item => {
      const previous = latest.get(item.id);
      if (!previous || (previous.form ?? 0) === item.form) return [];
      const card = currentCard(previous);
      const from = card.reviewScenario || card.reviewTitle || card.title;
      return from && item.scenario && from !== item.scenario ? [[item.id, { from }]] : [];
    }));
  }

  function finalSelfDetails() {
    const entry = run.entries.at(-1);
    if (!entry || (entry.result !== "self" && entry.textSelf !== "self")) return "";
    const card = presentCard(currentCard(entry), entry.textProduction);
    const comparison = comparisonDetails(view.finalComparison?.before, view.finalComparison?.after);
    return '<details class="hy-practice-reference hy-practice-final-model"><summary>最後一題的示例與資料</summary>' +
      exampleContent(card) + sourceLink(card) + "</details>" + comparison;
  }

  function recapAnswers(initial, corrected, firstText, expression) {
    const choices = initial.filter(entry => ["correct", "incorrect"].includes(entry.result));
    const listening = choices.filter(entry => currentCard(entry).kind === "listening");
    const listeningGroups = new Map();
    for (const entry of listening) {
      const label = listeningLabel(currentCard(entry));
      const group = listeningGroups.get(label) ?? [];
      group.push(entry);
      listeningGroups.set(label, group);
    }
    const listeningMetric = entries => {
      const assisted = entries.filter(entry => entry.roleHintUsed && entry.result === "correct").length;
      return objective(entries) + (assisted ? "・提示後答對 " + assisted + " 題" : "");
    };
    const selections = choices.filter(entry => currentCard(entry).kind !== "listening");
    const objective = entries => {
      const score = entries.filter(entry => entry.result === "correct").length + "／" + entries.length;
      const recovered = entries.filter(entry => entry.result === "incorrect" && corrected.has(entry.id)).length;
      return recovered ? '初答 ' + score + '，<span class="hy-practice-recap-retry">重試答對' +
        (entries.length > 1 ? " " + recovered + " 題" : "") + "</span>" : "答對 " + score;
    };
    const expressionMetric = entries => {
      if (entries.length === 1) {
        const entry = entries[0];
        if (entry.auditUnverified) return "未核對要點・待再練";
        const qualifier = entry.assistance ? { example: "示例後", hint: "提示後", checked: "查證後" }[entry.assistance] : "";
        const total = entry.auditTotal;
        const count = total ? (total - (entry.auditMisses?.length ?? 0)) + "／" + total + " 項" : "";
        if (entry.auditAll) return (qualifier || "") +
          (entry.assistance === "targeted" ? "按要點重試・" : entry.retry ? "再試・" : "") + "全部做到";
        if (entry.assistance === "reviewed" && total) return "重新核對 · " + count;
        if (entry.assistance === "targeted") return "按要點重試" + (total ? "・核對 " + count : "");
        return (qualifier || "") + (entry.retry ? "再試" : "") + (total ? "核對 " + count
          : entry.result === "self" || entry.textSelf === "self" ? "已核對" : "待補練");
      }
      const checked = entries.filter(entry => entry.result === "self" || entry.textSelf === "self").length;
      const unverified = entries.filter(entry => entry.auditUnverified).length;
      return unverified ? "完成自評 " + checked + " 題・" + unverified + " 題未核對"
        : "已核對 " + checked + "／" + entries.length + " 題";
    };
    const speaking = expression.filter(entry => currentCard(entry).kind === "transfer" && !entry.textProduction);
    const shadow = expression.filter(entry => currentCard(entry).kind === "shadow" && !entry.textProduction);
    const writing = expression.filter(entry => entry.textProduction);
    const metrics = [
      selections.length && ["選句", objective(selections)],
      ...Array.from(listeningGroups, ([label, entries]) => [label, listeningMetric(entries)]),
      firstText.length && ["文字代練", "答對 " + firstText.filter(entry => entry.textOutcome === "correct").length + "／" + firstText.length],
      speaking.length && ["造句自評", expressionMetric(speaking)],
      shadow.length && ["跟讀自評", expressionMetric(shadow)],
      writing.length && ["文字表達自評", expressionMetric(writing)],
    ].filter(Boolean);
    return metrics.length ? '<ul class="hy-practice-recap-answers" aria-label="本輪作答和自評">' + metrics.map(([label, result]) =>
      "<li><strong>" + label + "</strong><span>" + result + "</span></li>"
    ).join("") + "</ul>" : "";
  }

  function completion() {
    const lesson = run.lesson;
    const initial = run.entries.filter(entry => !entry.retry);
    const retries = run.entries.filter(entry => entry.retry);
    const count = (entries, outcome) => entries.filter(entry => entry.result === outcome).length;
    const objective = entries => count(entries, "correct") + count(entries, "incorrect");
    const selfRated = entry => entry.result === "self" || entry.result === "again";
    const rate = (right, total) => right + "／" + total;
    const answered = initial.filter(entry => validResult(entry.result)).length;
    const isTextQuestion = entry => entry.result === "read" && !entry.textProduction;
    const firstText = initial.filter(isTextQuestion);
    const laterText = retries.filter(isTextQuestion);
    const practicedExpression = entry => selfRated(entry) || entry.textProduction;
    const laterExpression = retries.filter(practicedExpression);
    const retriedIds = new Set(laterExpression.map(entry => entry.id));
    const firstExpression = initial.filter(entry => practicedExpression(entry) && !retriedIds.has(entry.id));
    const written = [...firstExpression, ...laterExpression].filter(entry => entry.textProduction);
    const writtenSelf = written.filter(entry => entry.textSelf === "self").length;
    const firstSelf = firstExpression.filter(selfRated);
    const laterSelf = laterExpression.filter(selfRated);
    const latestRecords = recordsFor(lesson);
    const heardPending = new Set(run.entries.filter(entry => entry.result === "read"
      && latestRecords[entry.id]?.result === "read").map(entry => entry.id));
    const assistance = entry => entry.assistance || (entry.assisted ? "example" : "independent");
    const selfCount = (entries, kind) => entries.filter(entry => entry.result === "self" && assistance(entry) === kind).length;
    const selfFact = (label, entries, kind) => {
      const n = selfCount(entries, kind);
      return n && [label, n + " 題"];
    };
    const stillPracticing = count(firstSelf, "again") + count(laterSelf, "again");
    const skipped = count(initial, "skip");
    const stats = summary(lesson);
    const objectiveId = deck[lesson].objectiveFollowUp;
    const practiced = initial.filter(entry => validResult(entry.result));
    const optionalContrast = run.mode === "review" && objectiveId && !stats.due && !savedRuns(lesson).single
      && practiced.some(entry => entry.id === "dialogue-7")
      && practiced.every(entry => currentCard(entry).kind === "transfer")
      && !practicedToday(latestRecords, objectiveId);

    const results = [
      objective(initial) && ["首次客觀題答對", rate(count(initial, "correct"), objective(initial))],
      firstText.length && ["首次文字代練答對", rate(firstText.filter(entry => entry.textOutcome === "correct").length, firstText.length)],
      selfFact("獨立自評", firstSelf, "independent"),
      selfFact("提示後自評", firstSelf, "hint"),
      selfFact("核對後自評", firstSelf, "reviewed"),
      selfFact("作答後查證並自評", firstSelf, "checked"),
      selfFact("看示例後自評", firstSelf, "example"),
      objective(retries) && ["客觀題再試答對", rate(count(retries, "correct"), objective(retries))],
      selfFact("重試後自評", laterSelf, "independent"),
      selfFact("提示後重試並自評", laterSelf, "hint"),
      selfFact("按要點重試並自評", laterSelf, "targeted"),
      selfFact("核對後重試並自評", laterSelf, "reviewed"),
      selfFact("重試後查證並自評", laterSelf, "checked"),
      selfFact("看示例後重試並自評", laterSelf, "example"),
      stillPracticing && ["待再練", stillPracticing + " 題"],
      laterText.length && ["再試文字代練答對", rate(laterText.filter(entry => entry.textOutcome === "correct").length, laterText.length)],
      writtenSelf && ["文字代練・表達自評", writtenSelf + " 題"],
      written.length > writtenSelf && ["文字代練・待再練", (written.length - writtenSelf) + " 題"],
      heardPending.size && ["待補聽", heardPending.size + " 題"],
      skipped && ["略過", skipped + " 題"],
    ];
    const facts = results.filter(Boolean).map(([term, value]) => "<div><dt>" + term + "</dt><dd>" + value + "</dd></div>").join("");
    const empty = initial.length === 0;
    const allSkipped = !empty && answered === 0;
    const title = empty ? "目前沒有到期題目" : "已完成 " + rate(answered, initial.length);
    const initialMisses = new Set(initial.filter(entry => entry.result === "incorrect").map(entry => entry.id));
    const correctRetries = retries.filter(entry => entry.result === "correct");
    const corrected = new Set(correctRetries.filter(entry => initialMisses.has(entry.id)).map(entry => entry.id));
    const otherCorrections = correctRetries.length - corrected.size;
    const pendingId = heardPending.values().next().value;
    const invitationFollowUp = lesson === 15 && run.mode === "quick"
      && initial.some(entry => entry.id === "dialogue-7" && !entry.form && ["correct", "incorrect"].includes(entry.result))
      && !practicedToday(latestRecords, "invitation-excerpt") && !savedRuns(lesson).single;
    const nextDay = localDate(Date.now(), 1);
    const firstSpacing = initial.some(entry => {
      const record = latestRecords[entry.id];
      return (entry.result === "correct" || entry.result === "self") && record?.level === 1
        && record.due === nextDay && localDate(record.at) === localDate(Date.now());
    });
    const keyFacts = [skipped && "略過 " + skipped + " 題", otherCorrections && "再試後答對 " + otherCorrections + " 題",
      heardPending.size && "待補聽 " + heardPending.size + " 題"].filter(Boolean);
    const suggested = [
      stats.due && ["review", "重溫到期題目"],
      stats.makeUpRemaining && !allSkipped && ["makeup", "補練 " + stats.makeUpRemaining + " 題"],
      pendingId && navigator.onLine && ["supplement", "現在補聽", 'data-hy-card="' + escape(pendingId) + '"'],
      allSkipped && !stats.due && [run.mode, "先試一題"],
      empty && !stats.due && ["quick", "開始短練"],
    ].filter(Boolean);
    const [nextStep, ...remaining] = suggested;
    const primary = nextStep ? button(nextStep[0], nextStep[1], "", nextStep[2] ?? "") : "";
    const optional = [
      ...remaining,
      pendingId && !navigator.onLine && ["supplement", "待連線補聽", 'data-hy-card="' + escape(pendingId) + '" disabled'],
      run.revisitIds?.length && ["deep-revisit", "重練前面做過的題目"],
      invitationFollowUp && ["invitation-follow-up", "選做・聽完整邀約"],
      optionalContrast && ["objective-follow-up", "選做・辨析邀請的意思"],
    ].filter(Boolean);
    const otherActions = optional.length ? '<details class="hy-practice-reference hy-practice-recap-optional" data-hy-recap-optional><summary>其他練習</summary>' +
      '<div class="hy-practice-actions">' + optional.map(([action, label, attributes]) =>
        button(action, label, "hy-practice-button-secondary", attributes ?? "")).join("") + "</div></details>" : "";
    return '<div class="hy-practice-step hy-practice-recap"' + (answered ? ' data-hy-recap-earned' : "") +
      '><p class="hy-practice-stage">第 ' + lesson + ' 課・本輪紀錄</p><h2 id="hy-practice-title" tabindex="-1">' +
      title + "</h2>" + (allSkipped ? "<p>本輪未作答</p>" : "") +
      recapAnswers(initial, corrected, firstText, [...firstExpression, ...laterExpression]) +
      (keyFacts.length ? '<ul class="hy-practice-recap-facts">' + keyFacts.map(fact => "<li>" + fact + "</li>").join("") + "</ul>" : "") +
      (primary ? '<div class="hy-practice-actions hy-practice-recap-actions">' + primary + "</div>" : "") +
      reviewList(stats.dueItems, stats.upcomingItems, reviewTransitions(stats, initial, retries)) +
      (firstSpacing ? '<p class="hy-practice-count-note hy-practice-spacing-note">先隔一天回想，再按作答調整複習間隔。</p>' : "") +
      (facts ? '<details class="hy-practice-reference hy-practice-recap-details"><summary>完整本輪成績</summary><dl class="hy-practice-results">' + facts + "</dl></details>" : "") +
      finalSelfDetails() + otherActions +
      '<div class="hy-practice-actions">' + button("close", "返回首頁", primary ? "hy-practice-button-secondary" : "") +
      '<a class="hy-practice-course-link" href="chapter-' + lesson + '.html">探索第 ' + lesson + " 課</a></div></div>";
  }

  function fixedFooter(entry) {
    if (!entry) return "";
    if (!entry.result && view.open && exerciseFor(entry).kind === "transfer") {
      return '<nav class="hy-practice-fixed hy-practice-audit-bar" aria-label="造句操作">' +
        '<div class="hy-practice-audit-info"><span class="hy-practice-audit-status" id="hy-audit-status" role="status"></span></div>' +
        '<div class="hy-practice-audit-actions">' +
        button("audit-again", "有項未肯定", "hy-practice-button-link") +
        button("audit-repeat", "再試這題", "", "hidden") +
        button("audit-review", "繼續自評", "hy-practice-button-link", "hidden") +
        button("audit-submit", "記下自評", "", 'aria-describedby="hy-audit-status" disabled') + "</div></nav>";
    }
    if (!entry.result) {
      const kind = exerciseFor(entry).kind;
      const scrollCue = view.open && (kind === "choice" || kind === "listening")
        ? '<span data-hy-scroll-cue="options" hidden>向下捲動查看更多選項</span>'
        : view.open && kind === "shadow" ? '<span data-hy-scroll-cue hidden>向下看跟讀操作</span>' : "";
      return '<div class="hy-practice-fixed hy-practice-side-footer" data-hy-footer>' + scrollCue + sideActions(entry) + "</div>";
    }
    const upcoming = run.entries[run.index + 1];
    const nextLabel = !upcoming ? "查看本輪紀錄" : upcoming.targeted ? "按要點重試" : upcoming.retry ? (entry.retry ? "下一個重試" : "開始隔題重試") : "下一題";
    return '<div class="hy-practice-fixed"><span data-hy-scroll-cue hidden>向下捲動查看更多</span>' +
      button("next", nextLabel + ' <span aria-hidden="true">→</span>') + "</div>";
  }

  function updateScrollCue() {
    const scroll = dialog.querySelector(".hy-practice-scroll");
    const cue = dialog.querySelector("[data-hy-scroll-cue]");
    const contentEnd = cue?.dataset.hyScrollCue === "options" ? scroll?.querySelector(".hy-practice-options")?.lastElementChild
      : scroll?.querySelector(".hy-practice-step")?.lastElementChild;
    if (cue) cue.hidden = !contentEnd || contentEnd.getBoundingClientRect().bottom <= scroll.getBoundingClientRect().bottom + 6;
    seeAuditChecks(scroll);
  }

  function syncDraftViewport() {
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const draft = document.activeElement;
    const focusedDraft = dialog.open && dialog.contains(draft) && draft.matches("[data-hy-draft], [data-hy-dictation]");
    const keyboard = viewport?.scale === 1 && height < window.innerHeight - 48;
    if (focusedDraft && keyboard) {
      dialog.style.setProperty("--hy-practice-viewport-height", height + "px");
      dialog.style.setProperty("--hy-practice-viewport-top", viewport.offsetTop + "px");
    } else if (!keyboard) {
      dialog.style.removeProperty("--hy-practice-viewport-height");
      dialog.style.removeProperty("--hy-practice-viewport-top");
    }

    if (focusedDraft && height < visibleHeight - 1) {
      requestAnimationFrame(() => {
        if (!dialog.open || draft !== document.activeElement || !draft.getClientRects().length) return;
        const pane = draft.closest(".hy-practice-scroll");
        if (!pane) return;
        const paneBounds = pane.getBoundingClientRect();
        const bounds = draft.getBoundingClientRect();
        const top = paneBounds.top + 4;
        const bottom = paneBounds.bottom - 4;
        if (bounds.height > bottom - top || bounds.top < top) pane.scrollTop += bounds.top - top;
        else if (bounds.bottom > bottom) pane.scrollTop += bounds.bottom - bottom;
        updateScrollCue();
      });
    }
    visibleHeight = height;
    updateScrollCue();
  }

  function render(focus = "#hy-practice-title") {
    const draft = dialog.querySelector("[data-hy-draft]")?.value;
    if (draft !== undefined) view.draft = draft;
    const entry = run.entries[run.index];
    const header = '<header class="hy-practice-head"><div><p>第 ' + run.lesson + " 課　<span aria-hidden=\"true\">/</span>　" +
      modes[run.mode] + '</p></div>' + button("close", '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>', "hy-practice-close", 'aria-label="離開練習"') + '</header>';
    const original = run.entries.filter(item => !item.retry).length;
    const extra = run.entries.length - original;
    const index = entry?.retry ? run.index + 1 - original : run.index + 1;
    const total = entry?.retry ? extra : original;
    const stage = entry?.retry ? "重試" : "本輪題目";
    const answered = run.entries.filter(item => !item.retry && validResult(item.result)).length;
    const skipped = run.entries.filter(item => !item.retry && item.result === "skip").length;
    const notice = entry && !entry.retry && extra
      ? '<span class="hy-practice-position-note">本輪後重試 ' + extra + " 題</span>" : "";
    const valueText = "已作答 " + answered + "／" + original + " 題" + (skipped ? "，略過 " + skipped + " 題" : "");
    const position = entry ? '<div class="hy-practice-position"><progress max="' + original + '" value="' + answered +
      '" aria-label="初次作答進度" aria-valuetext="' + valueText + '"></progress><span>' + stage + " " + index + " / " + total + "</span>" + notice + "</div>" : "";
    const warning = writingFailed ? '<p class="hy-practice-storage" role="status">這個裝置暫時無法儲存進度。關閉或重新載入頁面後，本輪紀錄可能會消失。</p>' : "";
    dialog.querySelector("[data-hy-content]").innerHTML = header + position +
      '<div class="hy-practice-scroll">' + warning + (entry ? renderExercise(entry) : completion()) + "</div>" + fixedFooter(entry);

    const draftField = dialog.querySelector("[data-hy-draft]");
    if (draftField) draftField.value = view.draft || "";
    refreshProduction();
    const speedSlot = dialog.querySelector("[data-hy-speed-slot]");
    if (speedSlot && speedControl) speedSlot.append(speedControl.closest("label"));
    const voiceSlot = dialog.querySelector("[data-hy-voice-slot]");
    if (voice) voice.sync(voiceSlot, entry, voiceSlot?.dataset.hyVoiceSlot === "reply" ? replyVoiceModel : entry && currentCard(entry));
    updateMedia();
    const target = dialog.querySelector(focus) || dialog.querySelector("#hy-practice-title");
    const evidence = target?.closest("[data-hy-evidence]");
    if (evidence || target?.matches("[data-hy-feedback]")) {
      target.focus({ preventScroll: true });
      const pane = dialog.querySelector(".hy-practice-scroll");
      pane.scrollTop = 0;
      if (evidence && (!view.auditRepair || view.auditCalibration) && matchMedia("(max-width: 340px) and (max-height: 610px)").matches) {
        pane.scrollTop = evidence.getBoundingClientRect().top - pane.getBoundingClientRect().top - 6;
      }
    } else target?.focus();
    requestAnimationFrame(updateScrollCue);
  }

  function focusInPane(target, before) {
    if (!target) return;
    const pane = dialog.querySelector(".hy-practice-scroll");
    target.focus({ preventScroll: true });
    if (!pane) return;
    const bounds = target.getBoundingClientRect();
    const earlier = before?.getBoundingClientRect();
    const top = earlier && bounds.bottom - earlier.top <= pane.clientHeight - 20 ? earlier.top : bounds.top;
    pane.scrollTop += top - pane.getBoundingClientRect().top - 10;
  }

  function ownerChanged() {
    if (dialog.open) dialog.close();
    stopMedia();
    run = null;
    view = {};
    backup.clear();
    clearOwnerDrafts();
    clearSourceReturn();
    writingFailed = false;
    progress();
  }

  function start({ lesson = 15, mode = "quick", revisit = [], objectiveFollowUp = false, invitationFollowUp = false } = {}, sourceRun = null) {
    lesson = Number(lesson);
    if (!knownLesson(lesson) || !Object.hasOwn(modes, mode) || typeof dialog.showModal !== "function") return false;
    if (dialog.open && !sameOwner()) return false;
    const records = recordsFor(lesson);
    const resume = prioritizeDeep(savedRuns(lesson)[mode], records);
    const deep = mode === "deep" ? deepPlan(lesson, records) : null;
    const repeats = mode === "deep" && !resume && Array.isArray(revisit)
      ? deck[lesson].deep.filter(id => revisit.includes(id)) : [];
    const revisiting = repeats.length > 0;
    const followUpId = invitationFollowUp && lesson === 15 ? "invitation-excerpt"
      : objectiveFollowUp ? deck[lesson].objectiveFollowUp : null;
    const objectiveId = mode === "single" ? followUpId : null;
    if (objectiveId && (resume || practicedToday(records, objectiveId))) return false;
    const objective = objectiveId && !practicedToday(records, objectiveId) ? cardsFor(lesson).get(objectiveId) : null;
    const entries = objective ? [objective.id] : revisiting ? repeats : deep?.ids ?? selectCards(lesson, mode);
    if ((mode === "makeup" || mode === "single") && !resume && !entries.length) return false;
    stopMedia();
    dialog.classList.add("hy-practice");
    dialog.setAttribute("aria-labelledby", "hy-practice-title");
    initializeMedia();
    if (!dialog.querySelector("[data-hy-content]")) {
      const content = document.createElement("div");
      content.dataset.hyContent = "";
      dialog.append(content);
    }
    view = {};
    ownerAtStart = storageOwner();
    if (!dialog.open) {
      returnFocus = document.activeElement;
      dialog.showModal();
    }
    const cards = cardsFor(lesson);
    run = sourceRun || (resume?.mode === mode ? resume : {
      lesson, mode, index: 0, contextVersion: deck[lesson].contextVersion, assessmentVersion: deck[lesson].assessmentVersion,
      startedAt: Date.now(),
      makeUpDate: mode === "makeup" ? localDate(Date.now()) : undefined,
      revisiting: revisiting || undefined, revisitIds: !revisiting && deep?.revisit.length ? deep.revisit : undefined,
      entries: entries.map(id => makeEntry(cards.get(id), false, nextForm(cards.get(id), records[id]), undefined, records[id])),
    });
    // Older saved sessions used their last update as the only date marker.
    run.startedAt ||= run.updatedAt || Date.now();
    run.id ||= window.crypto?.randomUUID?.() ?? String(Date.now()) + "-" + Math.random().toString(36).slice(2);
    loadTabDraft();
    if (!sourceRun && run.entries.length) persistRun();
    render(sourceRun ? "[data-hy-feedback]" : "#hy-practice-title");
    return true;
  }

  function startPendingAudio(lesson, cardId) {
    lesson = Number(lesson);
    if (!navigator.onLine || !knownLesson(lesson)) return false;
    const record = recordsFor(lesson)[cardId];
    if (record?.result !== "read") return false;
    const card = cardsFor(lesson).get(cardId);
    const form = record.form ?? 0;
    const material = materialFor(card, form);
    if (material?.kind !== "listening" && material?.kind !== "shadow") return false;
    return start({ lesson, mode: "review" }, {
      lesson, mode: "review", index: 0, manualAudio: true, entries: [makeEntry(card, false, form)],
    });
  }

  const pathWithHash = url => url.pathname + url.search + url.hash;

  function rememberSource(anchor) {
    const target = new URL(anchor.href, location.href);
    if (target.origin !== location.origin || !/^https?:$/.test(target.protocol) || target.href === location.href) return;
    const source = {
      owner: ownerAtStart, target: pathWithHash(target), from: pathWithHash(location),
      position: run.entries[run.index] ? run.index + 1 : null, label: "返回練習", at: Date.now(),
    };
    history.replaceState({ ...history.state, hyPracticeSource: { ...source, run } }, "");
    try { sessionStorage.setItem(sourceReturnKey, JSON.stringify(source)); }
    catch { /* Browser Back can still restore from history state. */ }
  }

  function clearSourceReturn(matching) {
    try {
      if (matching) {
        const current = JSON.parse(sessionStorage.getItem(sourceReturnKey));
        if (current?.owner !== matching.owner || current.from !== matching.from ||
            current.target !== matching.target || current.at !== matching.at) return;
      }
      sessionStorage.removeItem(sourceReturnKey);
    } catch { /* The tab may disallow temporary storage. */ }
  }

  function restoreFromSource() {
    const state = history.state;
    const saved = state?.hyPracticeSource;
    if (!saved) return;
    const clean = { ...state };
    delete clean.hyPracticeSource;
    history.replaceState(clean, "");
    if (saved.owner !== storageOwner() || !knownLesson(saved.run?.lesson) || !Array.isArray(saved.run.entries)) return;
    if (!saved.run.entries[saved.run.index]?.result &&
        !(saved.run.index === saved.run.entries.length && saved.run.entries.every(entry => entry.result))) return;
    if (start({ lesson: saved.run.lesson, mode: saved.run.mode }, saved.run)) clearSourceReturn(saved);
  }

  const normalized = value => value.normalize("NFKC").replace(/[\s。、，,.！？?!・「」『』]/gu, "");
  function matchesDictation(card, entered, isReading) {
    const correct = new Set([card.answer, ...(card.variants || [])].map(normalized));
    if (correct.has(entered)) return true;
    if (isReading || !card.spokenAffixes) return false;

    const { prefix = [], suffix = [] } = card.spokenAffixes;
    for (const before of ["", ...prefix.map(normalized)]) {
      if (!entered.startsWith(before)) continue;
      for (const after of ["", ...suffix.map(normalized)]) {
        if (!entered.endsWith(after) || entered.length <= before.length + after.length) continue;
        const blank = entered.slice(before.length, entered.length - after.length);
        if (correct.has(blank)) return true;
      }
    }
    return false;
  }

  dialog.addEventListener("click", event => {
    const source = event.target.closest("a[data-hy-source]");
    if (source && run && !event.defaultPrevented && !source.target && sameOwner() && event.button === 0 &&
        !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      rememberSource(source);
      stopMedia();
      return;
    }
    const target = event.target.closest("[data-hy-action]");
    if (!target || !run || !sameOwner()) return;
    const action = target.dataset.hyAction;
    if (action === "close") { voice?.dispose(); dialog.close(); return; }
    if (action === "supplement") { startPendingAudio(run.lesson, target.dataset.hyCard); return; }
    if (action === "deep-revisit") { start({ lesson: run.lesson, mode: "deep", revisit: run.revisitIds }); return; }
    if (action === "objective-follow-up" || action === "invitation-follow-up") {
      start({ lesson: run.lesson, mode: "single", objectiveFollowUp: action === "objective-follow-up",
        invitationFollowUp: action === "invitation-follow-up" });
      return;
    }
    if (Object.hasOwn(modes, action)) { start({ lesson: run.lesson, mode: action }); return; }
    const entry = run.entries[run.index];
    if (!entry) return;
    const card = currentCard(entry);
    if (action === "next" || action === "skip") {
      if (action === "skip") { entry.result = "skip"; clearTabDraft(); }
      stopMedia();
      // Clear drafts before moving forward, including the current DOM field.
      const draft = dialog.querySelector("[data-hy-draft]");
      if (draft) draft.value = "";
      view = {};
      run.index++;
      run = prioritizeDeep(run, recordsFor(run.lesson));
      loadTabDraft();
      persistRun();
      render();
      return;
    }
    if (action === "play" || action === "restart") { playMedia(activeTrack(card, entry), action === "restart"); return; }
    if (action === "invite-short") {
      const playNow = !target.hasAttribute("data-hy-direct-short");
      clearTrack();
      view.inviteShort = true;
      view.heard = false;
      render();
      if (playNow) playMedia(activeTrack(card, entry));
      return;
    }
    if (action === "pause") {
      if (view.mediaWindow && !view.mediaAwaiting && !audio.seeking) {
        view.mediaElapsed = Math.max(0, audio.currentTime - view.mediaWindow.start);
      }
      view.mediaPaused = true;
      player?.cancel(true);
      updateMedia();
      return;
    }
    if (action === "focus-draft") {
      const editor = dialog.querySelector("[data-hy-edit-block]");
      const field = dialog.querySelector("[data-hy-draft]");
      if (!editor || !field) return;
      view.editing = !view.editing;
      if (view.editing && view.auditRepair) view.auditChecklist = false;
      editor.hidden = !view.editing;
      target.setAttribute("aria-expanded", String(view.editing));
      if (view.auditRepair || !view.editing) refreshProduction();
      else refreshAuditAction();
      if (view.editing) focusInPane(field);
      else {
        const evidence = dialog.querySelector("[data-hy-evidence] h3");
        evidence?.focus({ preventScroll: true });
        dialog.querySelector(".hy-practice-scroll").scrollTop = 0;
      }
      return;
    }
    if (action === "show-example" || action === "hide-example") {
      view.exampleOpen = action === "show-example";
      view.auditSpan = undefined;
      if (view.exampleOpen && !entry.exampleSeen) {
        entry.exampleSeen = true;
        if (!entry.result && view.open && exerciseFor(entry).kind === "transfer") entry.checkedAfter = true;
        persistRun();
      }
      const example = dialog.querySelector("[data-hy-example]");
      example.hidden = !entry.result && !view.exampleOpen;
      example.innerHTML = exampleFrame(exerciseFor(entry), entry);
      const shortcut = dialog.querySelector("[data-hy-example-shortcut]");
      if (shortcut) {
        shortcut.dataset.hyAction = view.exampleOpen ? "hide-example" : "show-example";
        shortcut.textContent = view.exampleOpen ? "收起示例" : "看示例";
        shortcut.setAttribute("aria-expanded", String(view.exampleOpen));
      }
      if (!entry.result && dialog.querySelector("[data-hy-evidence]")) {
        if (view.auditChecklist && view.exampleOpen) dialog.querySelector("[data-hy-audit-checklist]")?.before(example);
        shortcut?.focus({ preventScroll: true });
      } else {
        focusInPane(view.exampleOpen ? example.querySelector("h3") : example.querySelector("button"));
      }
      return;
    }
    if (entry.result) return;
    if (action === "hint") {
      view.hint = true;
      if (/[ぁ-ゖァ-ヺ]/u.test(card.hint || card.speechGuide?.check || "")) entry.hintUsed = true;
      else entry.generalGuideUsed = true;
      persistRun();
      saveTabDraft();
      render(".hy-practice-clue");
    } else if (action === "discard") {
      const field = dialog.querySelector("[data-hy-draft]");
      if (field) { field.value = ""; field.focus(); }
      view.draft = "";
      view.auditDecision = undefined;
      clearTabDraft();
      refreshProduction();
    } else if (action === "text" || action === "audio") {
      if (action === "audio" && !navigator.onLine) return;
      clearTrack();
      if (entry.listeningRecallVersion === 1) {
        const draft = dialog.querySelector("[data-hy-draft]");
        if (draft) draft.value = "";
        view.draft = "";
        clearTabDraft();
      }
      view.reading = action === "text";
      view.open = false;
      entry.reading = view.reading;
      entry.readingOpen = false;
      persistRun();
      render();
    } else if (action === "hide-model" || action === "show-model") {
      view.hiddenModel = action === "hide-model";
      render(view.hiddenModel ? ".hy-practice-shadow-instruction" : ".hy-practice-model h3");
    } else if (action === "reveal") {
      view.open = true;
      if (view.reading) {
        entry.readingOpen = true;
        persistRun();
      }
      if (card.kind === "shadow" && !view.reading) {
        entry.exampleSeen = true;
        persistRun();
      }
      saveTabDraft();
      render("[data-hy-option], [data-hy-dictation], [data-hy-evidence]:not([hidden]) h3, .hy-practice-model h3");
    } else if (action === "pick") {
      const picked = Number(target.dataset.hyOption);
      const active = view.reading ? readingCard(card) : exerciseFor(entry);
      submitAnswer(picked === active.answer, picked);
    } else if (action === "check") {
      const field = dialog.querySelector("[data-hy-dictation]");
      const value = normalized(field.value);
      if (!value) return;
      view.dictation = field.value;
      const active = view.reading ? readingCard(card) : card;
      submitAnswer(matchesDictation(active, value, view.reading));
    } else if (action === "audit-repeat") {
      if (!view.auditNoResponse) return;
      clearTabDraft();
      dialog.querySelector("[data-hy-draft]").value = "";
      view.draft = "";
      view.auditRepair = false;
      view.auditNoResponse = false;
      view.auditSeen = undefined;
      view.auditSpan = undefined;
      view.exampleOpen = false;
      view.open = false;
      render();
    } else if (action === "audit-review") {
      if (view.auditNoResponse) return;
      view.auditChecklist = true;
      refreshProduction();
      focusInPane(currentAuditChecks()[0] ?? dialog.querySelector("#hy-audit-instruction"),
        dialog.querySelector(".hy-practice-own-line"));
    } else if (action === "audit-corrected" || action === "audit-confirmed") {
      view.auditDecision = action === "audit-corrected" ? "corrected" : "confirmed";
      for (const control of dialog.querySelectorAll("[data-hy-audit-resolution] button")) {
        control.setAttribute("aria-pressed", String(control === target));
      }
      refreshAuditAction();
    } else if (action === "audit-submit" || action === "audit-again") {
      if (view.auditNoResponse || (view.auditRepair && !view.auditChecklist)) return;
      const checks = currentAuditChecks();
      if (!checks.length) return;
      if (action === "audit-again" && !individualAudit()) {
        view.auditSelecting = true;
        refreshAuditAction();
        focusInPane(checks[0]);
        return;
      }
      const auditAll = action === "audit-submit" && canConfirmAll(checks);
      const missed = auditAll ? [] : checks.filter(input => !input.checked).map(input => Number(input.value));
      if (action === "audit-submit" && (missed.length || (view.auditRepair && !view.auditDecision))) return;
      entry.auditAll = auditAll || undefined;
      entry.auditUnverified = (action === "audit-again" && missed.length === checks.length) || undefined;
      entry.auditTotal = checks.length;
      saveResult(action === "audit-again" ? "again" : "self", undefined, missed);
    } else if (action === "self" || action === "again") {
      saveResult(action);
    }
  });
  dialog.addEventListener("input", event => {
    if (event.target.matches("[data-hy-draft]") && !event.isComposing) {
      view.auditDecision = undefined;
      view.auditSeen = undefined;
      view.auditSpan = undefined;
      saveTabDraft();
      refreshProduction();
    }
    if (event.target.matches("[data-hy-audit-check]")) refreshAuditAction();
    if (!event.target.matches("[data-hy-dictation]")) return;
    dialog.querySelector('[data-hy-action="check"]').disabled = !normalized(event.target.value);
  });
  dialog.addEventListener("compositionend", event => {
    if (!event.target.matches("[data-hy-draft]")) return;
    view.auditDecision = undefined;
    saveTabDraft();
    refreshProduction();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    dialog.style.removeProperty("--hy-practice-viewport-height");
    dialog.style.removeProperty("--hy-practice-viewport-top");
    stopMedia();
    run = null;
    view = {};
    firstAttempts.clear();
    dialog.querySelector("[data-hy-content]")?.replaceChildren();
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
    returnFocus = null;
    progress();
  });
  dialog.addEventListener("cancel", () => voice?.dispose());
  dialog.addEventListener("scroll", updateScrollCue, true);
  dialog.addEventListener("toggle", event => {
    const entry = run?.entries[run.index];
    if (entry && !entry.result && event.target.matches("[data-hy-role-hint]") && event.target.open && !entry.roleHintUsed) {
      entry.roleHintUsed = true;
      persistRun();
    }
    if (entry && !entry.result && event.target.matches("[data-hy-audit-advice]") && event.target.open && !entry.checkedAfter) {
      entry.checkedAfter = true;
      persistRun();
    }
    updateScrollCue();
  }, true);
  window.addEventListener("resize", syncDraftViewport);
  window.visualViewport?.addEventListener("resize", syncDraftViewport);
  window.visualViewport?.addEventListener("scroll", syncDraftViewport);
  window.addEventListener("pageshow", restoreFromSource);
  window.addEventListener("hy:owner", ownerChanged);
  window.addEventListener("storage", event => {
    if (event.key === ownerKey || event.key === null) ownerChanged();
    else if (/^jpy5\.chapter(?:1[3-9]|20)\.(?:hiyori\.|quiz\.(?:history|lastWrong))/.test(event.key)) progress();
  });
  window.addEventListener("online", updateMedia);
  window.addEventListener("offline", updateMedia);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) voice?.discard();
    else progress();
  });
  window.addEventListener("pagehide", () => voice?.discard());
  window.HiyoriPractice = { summary, start, preview, startPendingAudio, reviewLabels, lessons: Object.keys(deck).map(Number) };
})();
