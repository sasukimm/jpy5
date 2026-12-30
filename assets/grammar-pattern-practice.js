(() => {
  const lesson = location.pathname.match(/chapter-(1[3-9]|20)-(?:notes|flashcards|quiz)\.html$/)?.[1];
  if (!lesson) return;
  const key = "hiyori.note-card-return-v1." + lesson;
  const owner = () => localStorage.getItem("jpy5-sync-local-owner") || "guest";
  const route = url => url.pathname + url.search;
  function url(type, pattern) {
    const destination = new URL("chapter-" + lesson + "-" + type + ".html", location.href);
    if (pattern) destination.searchParams.set("pattern", pattern);
    return destination;
  }
  function readBookmark() {
    try {
      const data = JSON.parse(sessionStorage.getItem(key));
      const age = Date.now() - data?.at;
      if (data?.owner === owner() && age >= 0 && age <= 86400000) return data;
    } catch { /* Local storage access can be disabled. */ }
    return null;
  }
  function saveBookmark(data) {
    try { sessionStorage.setItem(key, JSON.stringify({ ...data, owner: owner() })); } catch {}
  }
  function incoming(pattern) {
    const data = readBookmark();
    if (!data) return null;
    try {
      const request = route(location);
      if (data.target !== request && data.quizTarget !== request) return null;
      const source = new URL(data.source, location.href);
      const referrer = new URL(document.referrer);
      if (source.origin !== location.origin || source.pathname !== url("notes").pathname || referrer.origin !== location.origin) return null;
      if (route(referrer) === route(source) || route(referrer) === request) return { data, source };
      if (pattern && data.quizTarget === request && data.target === route(url("flashcards", pattern)) && route(referrer) === data.target) {
        return { data, source };
      }
    } catch { /* Direct links can have no referrer. */ }
    return null;
  }
  function noteReturn(pattern) {
    const bookmark = incoming(pattern);
    if (bookmark) return bookmark.source;
    if (!pattern) return null;
    const notes = url("notes");
    notes.hash = "ch" + lesson + "-grammar-" + pattern;
    return notes;
  }
  function carryToQuiz(link, pattern) {
    link.addEventListener("click", event => {
      if (!plainClick(event)) return;
      const bookmark = incoming(pattern);
      if (bookmark) saveBookmark({ ...bookmark.data, quizTarget: route(url("quiz", pattern)) });
    });
  }
  function requestedPattern(patterns) {
    const values = new URLSearchParams(location.search).getAll("pattern");
    return values.length === 1 ? patterns.find(pattern => pattern.id === values[0]) : undefined;
  }
  function plainClick(event) {
    return !event.defaultPrevented && event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  }
  const questions = id => (window.JPY5_DATA?.questions ?? []).filter(question => question.pattern === id);
  window.JPY5PatternPractice = { url, route, key, readBookmark, saveBookmark, noteReturn, carryToQuiz, plainClick, requestedPattern, questions };
})();
