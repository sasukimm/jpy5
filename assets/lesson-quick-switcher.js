(() => {
  const visitKey = "jpy5-navigation-last-visit-v1";
  const lessonActivityKey = "jpy5-navigation-lesson-activity-v1.";
  const sizeKey = "jpy5-navigation-text-size-v1";
  const classLesson = 15;
  const moduleNames = new Map([
    ["vocabulary", "生字"], ["notes", "文法筆記"], ["reading", "閱讀"], ["textbook", "聽力"],
    ["review", "本課練習"], ["flashcards", "記憶卡"], ["quiz", "文法測驗"], ["history", "測驗紀錄"]
  ]);
  const page = location.pathname.split("/").pop();
  const chapter = page.match(/^chapter-(\d+)(?:-([a-z]+))?\.html$/);
  const chooser = document.querySelector("[data-home-lesson-picker]");
  const header = document.querySelector(".book-study-header");

  function routeFor(navigation, lesson, module) {
    if (!Number.isInteger(lesson) || !navigation.lessons.includes(lesson)) return null;
    const hub = navigation.hubs?.[lesson];
    if (hub !== `chapter-${lesson}.html`) return null;
    if (module === null) return hub;
    if (!moduleNames.has(module)) return null;
    const route = navigation.routes?.[lesson]?.[module];
    return route === `chapter-${lesson}-${module}.html` ? route : null;
  }

  function readVisit(navigation) {
    try {
      const visit = JSON.parse(localStorage.getItem(visitKey));
      if (visit?.version !== 1 || typeof visit.visitedAt !== "string") return null;
      const date = new Date(visit.visitedAt);
      if (!Number.isFinite(date.getTime()) || date.toISOString() !== visit.visitedAt) return null;
      const route = routeFor(navigation, visit.lesson, visit.module);
      return route ? { ...visit, route } : null;
    } catch {
      return null;
    }
  }

  function recordVisit(lesson, module) {
    try {
      localStorage.setItem(visitKey, JSON.stringify({
        version: 1, lesson, module, visitedAt: new Date().toISOString()
      }));
    } catch {}
  }

  function renderHome(navigation) {
    if (!routeFor(navigation, classLesson, null)) return;
    const select = chooser.querySelector("select");
    const title = chooser.querySelector("[data-home-lesson-title]");
    const activityNav = chooser.querySelector(".home-module-nav");
    const hub = chooser.querySelector("[data-selected-hub]");
    const resume = document.querySelector("[data-home-resume]");
    const visitHeading = resume.querySelector("[data-last-visit-heading]");
    const visitLink = resume.querySelector("[data-last-visit-link]");
    const activityLinks = [...activityNav.querySelectorAll("[data-module]")];

    function selectLesson(lesson) {
      const destination = routeFor(navigation, lesson, null);
      if (!destination) return;
      title.textContent = select.selectedOptions[0].dataset.title;
      for (const link of activityLinks) {
        const href = routeFor(navigation, lesson, link.dataset.module);
        link.hidden = !href;
        if (href) link.href = href;
      }
      activityNav.setAttribute("aria-label", `第 ${lesson} 課學習活動`);
      hub.href = destination;
      hub.setAttribute("aria-label", `本課總覽，第 ${lesson} 課`);
      const quiz = chooser.querySelector("[data-hy-module-quiz]");
      if (quiz) quiz.href = routeFor(navigation, lesson, "quiz") ?? destination;
    }

    function restoreHome() {
      const personalLesson = Number(select.dataset.homeLesson);
      const lesson = routeFor(navigation, personalLesson, null) ? personalLesson : classLesson;
      select.value = lesson;
      selectLesson(lesson);
      const visit = readVisit(navigation);
      resume.hidden = !visit;
      if (!visit) return;
      const name = moduleNames.get(visit.module) ?? "學習中心";
      visitHeading.textContent = `第 ${visit.lesson} 課・${name}`;
      visitLink.href = visit.route;
    }

    for (const option of select.options) {
      option.disabled = !routeFor(navigation, Number(option.value), null);
    }
    select.disabled = false;
    restoreHome();
    select.addEventListener("change", () => selectLesson(Number(select.value)));
    window.addEventListener("pageshow", event => { if (event.persisted) restoreHome(); });
  }

  if (header) {
    const lessonPicker = header.querySelector(".book-lesson-picker");
    const display = header.querySelector(".book-display");
    const menus = [lessonPicker, display, header.querySelector(".site-utilities")];
    const buttons = [...display.querySelectorAll("[data-study-size]")];
    const applySize = size => {
      if (!buttons.some(button => button.dataset.studySize === size)) size = "normal";
      document.documentElement.dataset.studySize = size;
      for (const button of buttons) button.setAttribute("aria-pressed", String(size === button.dataset.studySize));
    };
    try { applySize(localStorage.getItem(sizeKey)); } catch { applySize("normal"); }
    display.hidden = false;
    display.addEventListener("click", event => {
      const button = event.target.closest("[data-study-size]");
      if (!button) return;
      const size = button.dataset.studySize;
      applySize(size);
      try { localStorage.setItem(sizeKey, size); } catch {}
    });
    for (const menu of menus) {
      menu.addEventListener("toggle", () => {
        if (menu.open) menus.filter(other => other !== menu).forEach(other => { other.open = false; });
      });
    }
    function dismiss(event) {
      if (event.button !== 0) return;
      for (const menu of [lessonPicker, display]) if (!menu.contains(event.target)) menu.open = false;
    }
    document.addEventListener("click", dismiss, { capture: true });
    document.addEventListener("pointerup", event => {
      if (event.pointerType === "touch" && event.isPrimary) dismiss(event);
    }, { capture: true });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      const menu = [lessonPicker, display].find(candidate => candidate.open);
      if (!menu) return;
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary").focus();
    });
  }

  function addPracticeReturn() {
    const key = "jpy5-hiyori-return-v1";
    const ownerKey = "jpy5-sync-local-owner";
    const maxAge = 24 * 60 * 60 * 1000;
    const path = url => url.pathname + url.search;
    const bar = document.createElement("div");
    bar.className = "hy-source-return";
    bar.hidden = true;
    const button = document.createElement("button");
    button.type = "button";
    bar.append(button);
    let shown;
    let expiry;
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        const height = bar.getBoundingClientRect().height;
        if (height) document.documentElement.style.setProperty("--hy-source-return-height", height + "px");
        else document.documentElement.style.removeProperty("--hy-source-return-height");
      }).observe(bar);
    }

    function eligible() {
      try {
        const token = JSON.parse(sessionStorage.getItem(key));
        if (!token) return null;
        const age = Date.now() - token.at;
        if (token.owner !== (localStorage.getItem(ownerKey) || "guest") ||
            !Number.isFinite(token.at) || age < 0 || age >= maxAge) {
          sessionStorage.removeItem(key);
          return null;
        }
        if (token.target !== path(location) + location.hash || history.length < 2 ||
            typeof token.from !== "string" || !document.referrer) return null;
        const from = new URL(token.from, location.origin);
        const referrer = new URL(document.referrer);
        if (from.origin !== location.origin || referrer.origin !== location.origin ||
            token.from !== path(from) + from.hash || path(from) !== path(referrer)) return null;
        return token;
      } catch { return null; }
    }

    function keepAnchorVisible() {
      if (bar.hidden || !location.hash) return;
      let target;
      try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); }
      catch { return; }
      if (!target || target.matches(".book-notes .note-card > h3")) return;
      const headingTop = target.getBoundingClientRect().top;
      const barBottom = bar.getBoundingClientRect().bottom;
      const notesTools = document.querySelector(".hy-notes-toolbar")?.getBoundingClientRect();
      const clearance = notesTools?.height && notesTools.top <= barBottom + 2
        ? Math.max(barBottom, notesTools.bottom) : barBottom;
      if (headingTop >= -clearance && headingTop < clearance) {
        window.scrollBy({ top: headingTop - clearance - 4, behavior: "instant" });
      }
    }

    function refresh() {
      clearTimeout(expiry);
      const token = eligible();
      if (!token) { bar.hidden = true; shown = null; return; }
      shown = { at: token.at, depth: history.length };
      button.textContent = Number.isSafeInteger(token.position) && token.position > 0
        ? `回第 ${token.position} 題` : "返回練習";
      bar.hidden = false;
      if (!bar.isConnected) {
        document.body.prepend(bar);
        requestAnimationFrame(keepAnchorVisible);
      }
      expiry = setTimeout(refresh, Math.max(1, token.at + maxAge - Date.now()));
    }

    button.addEventListener("click", () => {
      const token = eligible();
      if (!shown || token?.at !== shown.at || history.length !== shown.depth) { refresh(); return; }
      try { sessionStorage.removeItem(key); } catch { refresh(); return; }
      refresh();
      history.back();
    });
    window.addEventListener("pageshow", () => {
      refresh();
      requestAnimationFrame(keepAnchorVisible);
    });
    window.addEventListener("hy:owner", refresh);
    window.addEventListener("storage", event => { if (event.key === ownerKey || event.key === null) refresh(); });
    window.addEventListener("hashchange", () => {
      if (shown && !eligible()) {
        try { sessionStorage.removeItem(key); } catch { /* The tab may disallow temporary storage. */ }
      }
      refresh();
    });
    refresh();
  }

  if (chapter) addPracticeReturn();
  if (!chapter && !chooser) return;
  fetch("assets/lesson-navigation.json", { cache: "no-store" })
    .then(response => response.ok ? response.json() : null)
    .then(navigation => {
      if (!Array.isArray(navigation?.lessons)) return;
      if (chooser) {
        renderHome(navigation);
        return;
      }
      const lesson = Number(chapter[1]);
      const module = chapter[2] ?? null;
      if (routeFor(navigation, lesson, module) !== page) return;
      if (header) {
        for (const link of header.querySelectorAll("[data-lesson-target]")) {
          const target = Number(link.dataset.lessonTarget);
          const destination = routeFor(navigation, target, module) ?? routeFor(navigation, target, null);
          if (destination) link.href = destination + link.hash;
        }
      }
      const resumeModule = document.querySelector("[data-hy-resume-module]");
      const restoreLessonActivity = () => {
        if (!resumeModule) return;
        let previous;
        try { previous = localStorage.getItem(lessonActivityKey + lesson); } catch {}
        const route = routeFor(navigation, lesson, previous);
        if (!route || !moduleNames.has(previous) || ["quiz", "history"].includes(previous)) {
          resumeModule.href = routeFor(navigation, lesson, "vocabulary");
          resumeModule.textContent = "從生字開始";
          return;
        }
        resumeModule.href = route;
        resumeModule.textContent = `返回${moduleNames.get(previous)}`;
      };
      const visitLesson = () => {
        recordVisit(lesson, module);
        if (moduleNames.has(module)) {
          try { localStorage.setItem(lessonActivityKey + lesson, module); } catch {}
        }
        restoreLessonActivity();
      };
      visitLesson();
      window.addEventListener("pageshow", event => { if (event.persisted) visitLesson(); });
    })
    .catch(() => {});
})();
