(() => {
  const returnLink = document.querySelector('.reader-page .reader-returns a[href="articles.html"]');
  if (returnLink && history.length > 1) {
    let backToResults = history.state?.hiyoriArticleBack === true;
    if (!backToResults) {
      try {
        const key = "jpy5-article-return-v1";
        const transfer = JSON.parse(sessionStorage.getItem(key));
        const source = new URL(document.referrer);
        const archive = new URL(returnLink.href);
        const age = Date.now() - transfer?.at;
        if (transfer?.to === location.pathname && source.origin === location.origin && source.pathname === archive.pathname
            && transfer.from === source.pathname + source.search && age >= 0 && age < 300000) {
          sessionStorage.removeItem(key);
          history.replaceState({ ...history.state, hiyoriArticleBack: true }, "");
          backToResults = true;
        }
      } catch {}
    }
    if (backToResults) {
      returnLink.textContent = "← 返回搜尋結果";
      returnLink.addEventListener("click", event => {
        if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        history.back();
      });
    }
  }

  const utilities = document.querySelector(".site-utilities");
  if (!utilities) return;
  const summary = utilities.querySelector("summary");

  function dismissOutside(event) {
    if (event.button === 0 && utilities.open && !utilities.contains(event.target) && !document.querySelector("dialog[open]")) {
      utilities.open = false;
    }
  }

  // Safari may omit click on blank space. Scrolling cancels the touch pointer.
  document.addEventListener("pointerup", event => {
    if (event.pointerType === "touch" && event.isPrimary) dismissOutside(event);
  }, { capture: true });
  // Capture before a modal can close and restore focus in its own handler.
  document.addEventListener("click", dismissOutside, { capture: true });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !utilities.open || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    utilities.open = false;
    summary.focus();
  });
})();
