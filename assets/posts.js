(() => {
  const list = document.querySelector("[data-posts]");
  if (!list) return;
  const archive = list.dataset.posts === "all";
  const topics = {
    grammar: "文法詞彙", conversation: "會話聆聽", reading: "閱讀理解",
    writing: "寫作練習", study: "學習方法", other: "其他"
  };
  const topicOf = value => typeof value === "string" && Object.hasOwn(topics, value) ? value : "other";
  const lessonOf = value => Number.isInteger(value) && value > 0 ? String(value) : "general";
  const lessonLabel = value => value === "general" ? "通用" : `第 ${value} 課`;
  const normalize = value => value.normalize("NFKC").trim().toLocaleLowerCase("zh-Hant")
    .replace(/[ァ-ヶヽヾ]/g, kana => String.fromCharCode(kana.charCodeAt(0) - 0x60));
  const chapterPhrase = /^第\s*\d+\s*課$/;

  const isText = value => typeof value === "string" && value.trim().length > 0;
  const isDate = value => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const isPost = post => post
    && typeof post.slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)
    && isText(post.title) && isText(post.summary) && isText(post.category)
    && isDate(post.publishedAt)
    && (post.updatedAt === undefined || (isDate(post.updatedAt) && post.updatedAt >= post.publishedAt))
    && Number.isInteger(post.readingMinutes) && post.readingMinutes > 0;

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function card(post, heading) {
    const item = element("li", null, "post-card");
    if (archive) {
      item.dataset.topic = topicOf(post.topic);
      item.dataset.lesson = lessonOf(post.lesson);
    }
    const link = element("a");
    link.href = `article-${post.slug}.html`;
    const date = element("time", post.publishedAt.replaceAll("-", "."));
    date.dateTime = post.publishedAt;
    const metadata = element("p", null, "post-meta");
    if (archive) {
      metadata.append(element("span", topics[topicOf(post.topic)]), element("span", lessonLabel(lessonOf(post.lesson))));
    }
    if (!archive || post.category !== topics[topicOf(post.topic)]) metadata.append(element("span", post.category));
    metadata.append(date, element("span", `約 ${post.readingMinutes} 分鐘`));
    const arrow = element("span", "↗", "post-arrow");
    arrow.setAttribute("aria-hidden", "true");
    if (archive) link.append(element(heading, post.title), element("p", post.summary), metadata, arrow);
    else link.append(metadata, element(heading, post.title), element("p", post.summary), arrow);
    item.append(link);
    return item;
  }

  // Enhance the complete HTML fallback before requesting metadata.
  const controls = archive && document.querySelector("[data-archive-controls]");
  let refreshArchive = () => {};
  if (controls) {
    const returnKey = "jpy5-article-return-v1";
    const search = controls.querySelector("[data-archive-search]");
    const topicGroup = controls.querySelector("[data-archive-topics]");
    const lessonSelect = controls.querySelector("[data-archive-lesson]");
    const status = controls.querySelector("[data-archive-status]");
    const filterDetails = controls.querySelector(".archive-filters");
    const filterSelection = controls.querySelector("[data-archive-selection]");
    const empty = document.querySelector("[data-archive-empty]");
    const compact = window.matchMedia("(max-width: 700px)");
    const fitFilters = () => { filterDetails.open = !compact.matches; };
    fitFilters();
    compact.addEventListener("change", fitFilters);
    const savedFilters = new URLSearchParams(location.search);
    search.value = history.state?.hiyoriArticleQuery ?? savedFilters.get("q") ?? "";
    const savedTopic = savedFilters.get("topic");
    let selectedTopic = Object.hasOwn(topics, savedTopic) ? savedTopic : "all";
    let selectedLesson = savedFilters.get("lesson") ?? "all";
    let composing = false;
    let query = "";
    let rows = [];
    let bodies;
    let indexRequest;
    let indexUnavailable = false;
    let returnPosition = history.state?.hiyoriArticlePosition;

    function restoreResult() {
      if (!returnPosition || (query && indexRequest && !bodies && !indexUnavailable)) return;
      const { slug, top } = returnPosition;
      const row = rows.find(item => item.slug === slug && !item.node.hidden);
      if (!row || !Number.isFinite(top)) return;
      returnPosition = null;
      requestAnimationFrame(() => {
        const current = rows.find(item => item.slug === slug && !item.node.hidden);
        if (!current) return;
        current.node.querySelector("a").focus({ preventScroll: true });
        const offset = Math.max(12, Math.min(top, innerHeight - 80));
        window.scrollBy({ top: current.node.getBoundingClientRect().top - offset, behavior: "instant" });
      });
    }

    function loadBodies() {
      if (indexRequest || !controls.dataset.archiveIndex) return;
      indexRequest = fetch(controls.dataset.archiveIndex)
        .then(response => {
          if (!response.ok) throw new Error("Article search index unavailable");
          return response.json();
        })
        .then(index => {
          if (!index || typeof index !== "object" || Array.isArray(index)) throw new Error("Invalid article search index");
          bodies = new Map(Object.entries(index).map(([slug, blocks]) => [slug, blocks
            .filter(block => Array.isArray(block) && block.length === 4 && block.slice(0, 3).every(value => typeof value === "string"))
            .map(([text, base, spoken, question]) => ({
              text, question, variants: [text, base, spoken].filter(Boolean).map(normalize)
            }))
          ]));
        })
        .catch(() => { indexUnavailable = true; })
        .finally(applyFilters);
    }

    function showExcerpt(node, block, terms) {
      let excerpt = node.querySelector(".archive-excerpt");
      if (!block) {
        excerpt?.remove();
        return;
      }
      if (!excerpt) {
        excerpt = element("p", null, "archive-excerpt");
        node.querySelector("a").append(excerpt);
      }
      const source = element("b", block.question ? "練習題" : "內文");
      const text = block.text;
      const normalized = normalize(text);
      const match = terms.map(term => [normalized.indexOf(term), term.length]).find(([at]) => at >= 0);
      const start = Math.max(0, (match?.[0] ?? 0) - 30);
      const end = Math.min(text.length, start + 105);
      const display = text.slice(start, end);
      const prefix = start ? "…" : "";
      const suffix = end < text.length ? "…" : "";
      if (!match || match[0] + match[1] > end || normalized.length !== text.length) {
        excerpt.replaceChildren(source, " " + prefix + display + suffix);
      } else {
        const [at, length] = match;
        excerpt.replaceChildren(source, " " + prefix + text.slice(start, at),
          element("mark", text.slice(at, at + length)), text.slice(at + length, end) + suffix);
      }
    }

    function applyFilters() {
      if (!composing) query = normalize(search.value);
      const terms = query.match(/第\s*\d+\s*課|\S+/g) ?? [];
      const bodyTerms = terms.filter(term => !chapterPhrase.test(term));
      if (bodyTerms.length) loadBodies();
      let count = 0;
      for (const { node, topic, lesson, text, slug } of rows) {
        const missing = terms.filter(term => !text.includes(term));
        const blocks = bodies?.get(slug) ?? [];
        const matches = (block, term) => block.variants.some(value => value.includes(term));
        const match = (selectedTopic === "all" || selectedTopic === topic)
          && (lessonSelect.value === "all" || lessonSelect.value === lesson)
          && missing.every(term => !chapterPhrase.test(term) && blocks.some(block => matches(block, term)));
        node.hidden = !match;
        if (match) count++;
        const sampleTerms = missing.length ? missing : bodyTerms;
        const sample = match && sampleTerms.length
          ? blocks.find(block => sampleTerms.every(term => matches(block, term)))
            ?? blocks.find(block => sampleTerms.some(term => matches(block, term)))
          : null;
        showExcerpt(node, sample, sampleTerms);
      }
      for (const button of topicGroup.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button.dataset.topic === selectedTopic));
      }
      const loading = bodyTerms.length && indexRequest && !bodies && !indexUnavailable;
      const suffix = loading ? " · 搜尋內文中" : bodyTerms.length && indexUnavailable ? " · 目前搜尋標題及摘要" : "";
      status.textContent = `顯示 ${count} / ${rows.length} 篇文章 · 最新在前${suffix}`;
      controls.toggleAttribute("data-archive-body-ready", Boolean(bodies));
      const filters = [];
      if (lessonSelect.value !== "all") filters.push(lessonLabel(lessonSelect.value));
      if (selectedTopic !== "all") filters.push(topics[selectedTopic]);
      filterSelection.textContent = filters.join("・");
      empty.hidden = count !== 0 || Boolean(loading);
      restoreResult();
    }

    refreshArchive = () => {
      const focusedTopic = topicGroup.contains(document.activeElement) ? document.activeElement.dataset.topic : null;
      rows = Array.from(list.children, node => ({
        node, topic: topicOf(node.dataset.topic),
        lesson: lessonOf(Number(node.dataset.lesson)),
        slug: node.querySelector("a").getAttribute("href").match(/^article-([a-z0-9-]+)\.html$/)?.[1],
        text: normalize(`${node.querySelector("h2").textContent} ${node.querySelector("p:not(.post-meta)").textContent}`)
      }));
      if (selectedTopic !== "all" && !rows.some(row => row.topic === selectedTopic)) selectedTopic = "all";
      topicGroup.replaceChildren(...["all", ...Object.keys(topics).filter(topic => rows.some(row => row.topic === topic))].map(topic => {
        const count = topic === "all" ? rows.length : rows.filter(row => row.topic === topic).length;
        const button = element("button", `${topic === "all" ? "全部" : topics[topic]} ${count}`);
        button.type = "button";
        button.dataset.topic = topic;
        button.setAttribute("aria-controls", list.id);
        return button;
      }));

      const lessons = [...new Set(rows.map(row => row.lesson))].sort((a, b) => {
        if (a === "general") return 1;
        if (b === "general") return -1;
        return Number(a) - Number(b);
      });
      lessonSelect.replaceChildren(...["all", ...lessons].map(lesson => {
        const option = element("option", lesson === "all" ? `所有課次（${rows.length}）` : `${lessonLabel(lesson)}（${rows.filter(row => row.lesson === lesson).length}）`);
        option.value = lesson;
        return option;
      }));
      lessonSelect.value = lessons.includes(selectedLesson) ? selectedLesson : "all";
      applyFilters();
      if (focusedTopic) (topicGroup.querySelector(`[data-topic="${focusedTopic}"]`) || topicGroup.querySelector("button")).focus();
    };
    function persistFilters() {
      if (composing) return;
      const url = new URL(location.href);
      url.searchParams.delete("q");
      for (const [key, value] of [["topic", selectedTopic], ["lesson", lessonSelect.value]]) {
        if (value && value !== "all") url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      const hiyoriArticleQuery = search.value.trim();
      if (url.href === location.href && (history.state?.hiyoriArticleQuery ?? "") === hiyoriArticleQuery) return;
      try { history.replaceState({ ...history.state, hiyoriArticleQuery }, "", url); } catch {}
    }
    const updateFilters = () => {
      returnPosition = null;
      if (history.state?.hiyoriArticlePosition) {
        const state = { ...history.state };
        delete state.hiyoriArticlePosition;
        try { history.replaceState(state, ""); } catch {}
      }
      applyFilters();
      persistFilters();
    };
    list.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target.closest("a[href]");
      if (!link || link.target && link.target !== "_self" || link.hasAttribute("download")) return;
      const row = rows.find(item => item.node.contains(link) && !item.node.hidden);
      if (!row?.slug) return;
      try { sessionStorage.removeItem(returnKey); } catch {}
      if (composing || !query && selectedTopic === "all" && lessonSelect.value === "all") return;
      persistFilters();
      try {
        history.replaceState({ ...history.state, hiyoriArticlePosition: { slug: row.slug, top: row.node.getBoundingClientRect().top } }, "");
        // This hand-off carries only routes. The private query stays on the archive's history entry.
        sessionStorage.setItem(returnKey, JSON.stringify({ from: location.pathname + location.search,
          to: new URL(link.href).pathname, at: Date.now() }));
      } catch {}
    });
    topicGroup.addEventListener("click", event => {
      const button = event.target.closest("button[data-topic]");
      if (!button) return;
      selectedTopic = button.dataset.topic;
      updateFilters();
    });
    search.addEventListener("compositionstart", () => { composing = true; });
    search.addEventListener("compositionend", () => { composing = false; updateFilters(); });
    search.addEventListener("input", event => { if (!composing && !event.isComposing) updateFilters(); });
    lessonSelect.addEventListener("change", () => {
      selectedLesson = lessonSelect.value;
      updateFilters();
    });
    function reset() {
      search.value = "";
      composing = false;
      selectedTopic = "all";
      selectedLesson = "all";
      lessonSelect.value = "all";
      updateFilters();
    }
    controls.querySelector("[data-archive-reset]").addEventListener("click", reset);
    empty.querySelector("button").addEventListener("click", () => { reset(); search.focus(); });
    window.addEventListener("pageshow", event => {
      if (event.persisted) returnPosition = history.state?.hiyoriArticlePosition;
      applyFilters();
    });
    refreshArchive();
    persistFilters();
    controls.hidden = false;
  }

  const validPosts = posts => Array.isArray(posts) && posts.every(isPost)
    && new Set(posts.map(post => post.slug)).size === posts.length;

  function loadPosts() {
    return fetch("assets/posts.json", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(posts => validPosts(posts) && posts.length
        ? posts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug, "en")) : null)
      .catch(() => null);
  }

  if (archive) {
    loadPosts().then(posts => {
      if (!posts) return;
      const focusedHref = list.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
      list.replaceChildren(...posts.map(post => card(post, "h2")));
      refreshArchive();
      if (focusedHref) Array.from(list.querySelectorAll("a")).find(link => link.getAttribute("href") === focusedHref)?.focus();
      list.dataset.postsReady = "";
    });
    return;
  }

  const recentKey = "hiyoriLatestArticles";
  const swap = document.querySelector("[data-posts-swap]");
  const status = document.querySelector("[data-posts-swap-status]");
  const stored = history.state?.[recentKey];
  let shown = [];
  let eligible = [];
  let pending;
  let revision = 0;
  const snapshot = ({ slug, title, summary, category, publishedAt, readingMinutes }) => ({
    slug, title, summary, category, publishedAt, readingMinutes,
  });

  function draw(pool, count) {
    const candidates = [...pool];
    for (let i = 0; i < count; i++) {
      const next = i + Math.floor(Math.random() * (candidates.length - i));
      [candidates[i], candidates[next]] = [candidates[next], candidates[i]];
    }
    return candidates.slice(0, count);
  }

  function render(records, ready) {
    const next = records.map(snapshot);
    if (JSON.stringify(shown) !== JSON.stringify(next) || !next.length && list.children.length) {
      list.replaceChildren(...next.map(post => card(post, "h3")));
    }
    shown = next;
    if (!ready) return;
    try { history.replaceState({ ...history.state, [recentKey]: shown }, ""); } catch {}
    list.dataset.postsReady = "";
    if (swap) swap.hidden = !shown.length || eligible.length - shown.length < shown.length;
  }

  const previous = validPosts(stored) && stored.length <= 3 ? stored : [];
  if (previous.length && !list.contains(document.activeElement)) render(previous, false);
  list.addEventListener("focusout", () => queueMicrotask(() => {
    if (!pending || list.contains(document.activeElement)) return;
    render(pending, true);
    pending = null;
  }));

  async function refreshLatest() {
    const request = ++revision;
    const posts = await loadPosts();
    if (!posts || request !== revision) return;
    eligible = posts.slice(0, 15);
    const index = new Map(eligible.map(post => [post.slug, post]));
    const count = Math.min(3, eligible.length);
    const kept = (shown.length ? shown : previous).map(post => index.get(post.slug)).filter(Boolean).slice(0, count);
    const pool = eligible.filter(post => !kept.includes(post));
    const next = [...kept, ...draw(pool, count - kept.length)];
    if (list.contains(document.activeElement)) pending = next;
    else {
      pending = null;
      render(next, true);
    }
  }

  swap?.addEventListener("click", () => {
    const displayed = new Set(shown.map(post => post.slug));
    const pool = eligible.filter(post => !displayed.has(post.slug));
    if (!shown.length || pool.length < shown.length) return;
    pending = null;
    swap.focus({ preventScroll: true });
    render(draw(pool, shown.length), true);
    if (status) status.textContent = `已換一批。第一篇是${shown[0].title}`;
  });

  refreshLatest();
  window.addEventListener("pageshow", event => { if (event.persisted) refreshLatest(); });
})();
