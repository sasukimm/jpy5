(() => {
  let queued = null;
  let ready = false;
  let timeout;

  function finish(start) {
    ready = true;
    if (!queued) return false;
    const { lesson, mode, href, link, status } = queued;
    queued = null;
    clearTimeout(timeout);
    link.removeAttribute("aria-busy");
    status.hidden = true;
    if (!start?.(lesson, mode)) location.assign(href);
    return true;
  }

  document.addEventListener("click", event => {
    if (ready || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest?.("a[data-hy-start][data-hy-start-lesson]");
    if (!link || link.target || link.hasAttribute("download")) return;
    event.preventDefault();
    if (queued) return;
    const status = document.querySelector("[data-hy-loading]");
    queued = { lesson: Number(link.dataset.hyStartLesson), mode: link.dataset.hyStart, href: link.href, link, status };
    link.setAttribute("aria-busy", "true");
    status.hidden = false;
    timeout = setTimeout(() => finish(), 12000);
  }, true);

  document.addEventListener("DOMContentLoaded", () => { if (!ready) finish(); }, { once: true });
  window.HiyoriStartBoot = { finish };
})();
