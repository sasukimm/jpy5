(() => {
  const key = "jpy5-appearance-theme-v1";
  const choices = new Set(["light", "dark", "auto"]);
  const root = document.documentElement;
  function read(storageKey) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (choices.has(raw)) return raw;
      const value = JSON.parse(raw);
      return choices.has(value) ? value : null;
    } catch {
      return null;
    }
  }
  function save(value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }
  function previousPreference() {
    const chapterKey = lesson => "jpy5.chapter" + lesson + ".theme";
    const home = read(chapterKey(13));
    if (home) return home;
    const currentLesson = location.pathname.match(/(?:^|\/)chapter-(1[3-9]|20)(?:[.-]|$)/)?.[1];
    const current = currentLesson && read(chapterKey(currentLesson));
    const saved = [14, 15, 16, 17, 18, 19, 20].map(lesson => read(chapterKey(lesson)));
    return (current && current !== "auto" ? current : null)
      ?? saved.find(value => value && value !== "auto") ?? current ?? saved.find(Boolean) ?? null;
  }

  let preference = read(key);
  if (!preference) {
    preference = previousPreference();
    if (preference) save(preference);
    else preference = "auto";
  }
  function apply() {
    const hour = new Date().getHours();
    const theme = preference === "auto" ? (hour >= 18 || hour < 6 ? "dark" : "light") : preference;
    root.dataset.theme = theme;
    root.dataset.themePreference = preference;
    document.querySelectorAll("[data-theme-select]").forEach(select => { select.value = preference; });
  }
  function set(value) {
    if (!choices.has(value)) return;
    preference = value;
    save(value);
    apply();
  }
  function restore() {
    preference = read(key) ?? previousPreference() ?? "auto";
    apply();
  }

  window.JPY5Theme = { set };
  apply();
  document.addEventListener("DOMContentLoaded", apply, { once: true });
  document.addEventListener("change", event => {
    if (event.target.matches?.("[data-theme-select]")) set(event.target.value);
  });
  window.addEventListener("storage", event => { if (!event.key || event.key === key) restore(); });
  window.addEventListener("pageshow", event => { if (event.persisted) restore(); });
  const refreshAuto = () => { if (preference === "auto") apply(); };
  window.addEventListener("focus", refreshAuto);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAuto(); });
  setInterval(refreshAuto, 60000);
})();
