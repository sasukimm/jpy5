(() => {
  const settings = document.getElementById('book-card-settings');
  const settingsButton = document.querySelector('[data-card-settings]');
  settingsButton.addEventListener('click', () => settings.showModal());
  settings.addEventListener('close', () => settingsButton.focus({ preventScroll: true }));

  const listButton = document.querySelector('[data-vocab-list-toggle]');
  if (!listButton) return;

  const cardsButton = document.querySelector('[data-vocab-cards]');
  const adverbButton = document.querySelector('[data-vocab-adverbs]');
  const layout = document.querySelector('.vocab-complete-layout');
  const page = document.querySelector('.book-vocabulary');
  const list = document.getElementById('book-vocab-list');
  const search = document.getElementById('vocab-search');
  const adverbs = document.getElementById('teacher-adverbs');
  const sources = document.getElementById('vocab-sources');
  const desktop = matchMedia('(min-width: 960px)');
  const cardFront = document.getElementById('vocab-card-front');
  const measurement = document.createElement('canvas').getContext('2d');

  function fitWord() {
    const word = cardFront.querySelector('h2[lang="ja"]');
    const available = cardFront.clientWidth;
    if (!word || !available || !measurement) return;
    word.style.removeProperty('font-size');
    const style = getComputedStyle(word);
    const base = parseFloat(style.fontSize);
    measurement.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const width = measurement.measureText(word.textContent).width;
    if (width <= available) return;
    const minimum = desktop.matches ? 40 : 32;
    word.style.fontSize = `${Math.max(minimum, Math.floor(base * (available - 2) / width))}px`;
  }

  function showView(target) {
    const open = list.contains(target);
    const notes = adverbs.contains(target);
    layout.hidden = notes;
    adverbs.hidden = !notes;
    for (const link of document.querySelectorAll('[data-lesson-target]')) {
      const path = link.getAttribute('href').split('#')[0];
      link.setAttribute('href', notes ? path + '#teacher-adverbs' : path);
    }
    sources.hidden = !sources.contains(target);
    list.hidden = !open;
    page.classList.toggle('is-list-open', open);
    cardsButton.setAttribute('aria-pressed', String(!open && !notes));
    adverbButton.setAttribute('aria-pressed', String(notes));
    listButton.setAttribute('aria-pressed', String(open));
  }

  function hashTarget() {
    return document.getElementById(location.hash.slice(1));
  }

  function followHash() {
    let target = hashTarget();
    const wordId = location.hash.match(/^#vocab-(\d+)$/)?.[1];
    if (!target && wordId && window.JPY5_VOCABULARY.items.some(item => String(item.id) === wordId)) {
      // An explicit word link takes precedence over filters that hide that row.
      search.value = '';
      document.getElementById('list-section').value = 'all';
      search.dispatchEvent(new Event('input'));
      target = hashTarget();
    }
    showView(target);
    if (!list.contains(target) && !adverbs.contains(target) && !sources.contains(target)) return;
    // Vocabulary rows are rendered before this script. Reveal their enclosing
    // panel before scrolling, including links opened from another lesson.
    for (let disclosure = target.parentElement.closest('details'); disclosure; disclosure = disclosure.parentElement.closest('details')) {
      disclosure.open = true;
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }

  function selectView(view) {
    const target = hashTarget();
    if (list.contains(target) || adverbs.contains(target) || sources.contains(target)) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    showView(view);
  }
  cardsButton.addEventListener('click', () => selectView(null));
  listButton.addEventListener('click', () => selectView(list));
  adverbButton.addEventListener('click', () => selectView(adverbs));
  page.querySelectorAll('.book-card-foot a[href^="#"]').forEach(link => {
    link.addEventListener('click', () => {
      if (location.hash === link.hash) followHash();
    });
  });
  desktop.addEventListener('change', () => {
    const focusWasInCard = page.querySelector('.vocab-card-column').contains(document.activeElement);
    if (focusWasInCard && !desktop.matches && !list.hidden) listButton.focus({ preventScroll: true });
  });
  window.JPY5AttachWrongVocabulary?.(({ vocabulary, state, render }) => {
    const key = "vocabulary.cards.v2";
    const column = page.querySelector(".vocab-card-column");
    const cardWrap = column.querySelector(".vocab-card-wrap");
    const actions = column.querySelector(".book-card-toolbar");
    const card = column.querySelector("#vocab-card");
    const panel = document.createElement("section");
    panel.className = "hy-vocab-review";
    panel.setAttribute("aria-labelledby", "hy-vocab-review-title");
    panel.innerHTML = `
      <div>
        <h2 id="hy-vocab-review-title">錯詞重練</h2>
        <p role="status"></p>
        <p role="alert" hidden></p>
      </div>
      <div class="hy-vocab-review-actions">
        <button type="button" class="book-workbook-button" data-review-undo aria-label="撤銷上次自評" hidden>撤銷</button>
        <button type="button" class="book-workbook-button" data-review-repeat hidden>再練錯詞</button>
        <a href="#" data-review-exit>返回原本生字卡</a>
      </div>`;
    column.prepend(panel);
    settingsButton.hidden = true;
    const status = panel.querySelector('[role="status"]');
    const alert = panel.querySelector('[role="alert"]');
    const repeat = panel.querySelector("[data-review-repeat]");
    const undo = panel.querySelector("[data-review-undo]");
    status.after(column.querySelector(".book-card-score-details"));
    const exit = panel.querySelector("[data-review-exit]");
    const returnUrl = new URL(location.href);
    returnUrl.searchParams.delete("practice");
    exit.href = returnUrl.href;
    const resolveDraftKey = () => {
      const owner = localStorage.getItem("jpy5-sync-local-owner") || "guest";
      return "jpy5-wrong-vocab:" + location.pathname + ":" + owner;
    };
    let draftKey;
    let draft;
    try {
      draftKey = resolveDraftKey();
      draft = JSON.parse(sessionStorage.getItem(draftKey));
    } catch { /* The review remains usable without tab storage. */ }
    const clearDraft = () => {
      try { if (draftKey) sessionStorage.removeItem(draftKey); } catch {}
    };
    exit.addEventListener("click", event => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      clearDraft();
      location.replace(returnUrl.href);
    });
    window.addEventListener("hy:owner", () => location.replace(returnUrl.href), { once: true });

    const readProgress = () => JPY5.read(key, {}) ?? {};
    const wrongItems = () => vocabulary.filter(item => state.results[item.id] === "wrong");
    const initial = wrongItems();
    const restorable = Array.isArray(draft?.remaining) && Number.isInteger(draft.roundSize) &&
      draft.roundSize > 0 && draft.roundSize <= vocabulary.length;
    let remaining = restorable ? initial.filter(item => draft.remaining.includes(item.id)) : initial;
    let roundSize = restorable ? draft.roundSize : remaining.length;
    let lastRating = restorable && draft.lastRating;
    const validRating = (current, rating) => rating && vocabulary.some(item => item.id === rating.id)
      && (rating.value === "right" || rating.value === "wrong") && Number.isSafeInteger(rating.stamp)
      && current.results?.[rating.id] === rating.value && current.ratingUpdatedAt?.[rating.id] === rating.stamp;
    if (!validRating(readProgress(), lastRating)) lastRating = null;
    if (restorable) {
      const resumed = remaining.findIndex(item => item.id === draft.current);
      state.index = Math.max(0, resumed);
    }
    let lastDraft;
    function rememberPosition() {
      if (!draftKey) return;
      const snapshot = JSON.stringify({
        remaining: remaining.map(item => item.id), roundSize, current: remaining[state.index]?.id, lastRating
      });
      if (snapshot === lastDraft) return;
      try {
        sessionStorage.setItem(draftKey, snapshot);
        lastDraft = snapshot;
      } catch {}
    }

    function updatePanel() {
      const count = remaining.length;
      const unresolved = wrongItems().length;
      status.textContent = count ? `本輪還有 ${count} / ${roundSize} 個詞`
        : !roundSize ? "這課沒有待重練的錯詞。"
        : unresolved ? `完成本輪。還有 ${unresolved} 個錯詞可再練。`
        : "本課的錯詞都已重練答對。";
      repeat.hidden = count > 0 || unresolved === 0;
      undo.hidden = !lastRating;
      cardWrap.hidden = actions.hidden = count === 0;
    }

    function saveChange(current, changes, verified) {
      JPY5.write(key, { ...current, ...changes });
      const saved = readProgress();
      alert.hidden = verified(saved);
      alert.textContent = alert.hidden ? "" : "無法儲存這次標記，請再試一次。";
      if (!alert.hidden) return false;
      state.results = saved.results ?? {};
      state.firstRatings = saved.firstRatings;
      state.starred = Array.isArray(saved.starred) ? saved.starred : [];
      return true;
    }

    repeat.addEventListener("click", () => {
      state.results = readProgress().results ?? {};
      remaining = wrongItems();
      lastRating = null;
      roundSize = remaining.length;
      state.index = 0;
      updatePanel();
      render({ resetFlip: true });
      (remaining.length ? card : exit).focus();
    });
    undo.addEventListener("click", () => {
      const current = readProgress();
      if (!validRating(current, lastRating)) {
        lastRating = null;
        state.results = current.results ?? {};
        state.firstRatings = current.firstRatings;
        updatePanel();
        render({ resetFlip: true });
        alert.hidden = false;
        alert.textContent = "這個詞的標記已更新。";
        (remaining.length ? card : exit).focus();
        return;
      }
      const item = vocabulary.find(word => word.id === lastRating.id);
      const changes = window.JPY5VocabularyRecall.ratingChanges(current, item.id, "wrong");
      if (!saveChange(current, changes, saved => saved.results?.[item.id] === "wrong"
        && saved.ratingUpdatedAt?.[item.id] === changes.ratingUpdatedAt[item.id])) return;
      if (!remaining.includes(item)) remaining.splice(lastRating.index, 0, item);
      state.index = remaining.indexOf(item);
      lastRating = null;
      updatePanel();
      render({ resetFlip: true });
      card.focus();
    });
    updatePanel();

    return {
      items: () => remaining,
      rememberPosition,
      mark(item, value) {
        const current = readProgress();
        const changes = window.JPY5VocabularyRecall.ratingChanges(current, item.id, value);
        if (!saveChange(current, changes, saved => saved.results?.[item.id] === value
          && saved.ratingUpdatedAt?.[item.id] === changes.ratingUpdatedAt[item.id])) return;
        lastRating = { id: item.id, value, stamp: changes.ratingUpdatedAt[item.id], index: state.index };
        remaining.splice(state.index, 1);
        state.index %= remaining.length || 1;
        updatePanel();
        render({ resetFlip: true });
        if (!remaining.length) (repeat.hidden ? exit : repeat).focus();
      },
      star(item) {
        const current = readProgress();
        const existing = Array.isArray(current.starred) ? current.starred : [];
        const active = !existing.includes(item.id);
        const starred = active ? [...existing, item.id] : existing.filter(id => id !== item.id);
        if (saveChange(current, { starred }, saved => (saved.starred ?? []).includes(item.id) === active)) render();
      }
    };
  });

  addEventListener('hashchange', followHash);
  followHash();
  let fitFrame;
  function queueFit() {
    if (fitFrame !== undefined) return;
    fitFrame = requestAnimationFrame(() => {
      fitFrame = undefined;
      fitWord();
    });
  }
  new MutationObserver(queueFit).observe(cardFront, { childList: true });
  if ('ResizeObserver' in window) {
    let previousWidth;
    new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width === previousWidth) return;
      previousWidth = width;
      queueFit();
    }).observe(cardFront);
  }
  document.fonts?.ready.then(queueFit);
  queueFit();
})();
