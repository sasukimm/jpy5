(() => {
  const ownerKey = "jpy5-sync-local-owner";
  const escape = value => String(value ?? "").replace(/[&<>"']/gu, char =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]
  );

  function localDay(time = new Date(), offset = 0) {
    const date = new Date(time);
    date.setDate(date.getDate() + offset);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2,"0")).join("-");
  }

  const keyFor = (lesson, owner) => `hiyori.vocab-context.v1.${lesson}.${encodeURIComponent(owner)}`;
  const validDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value);
  const aidLabels = { independent:"未用提示", hint:"用了提示", retry:"揭曉後再試", seen:"剛看過詞卡" };
  const count = value => Number.isSafeInteger(value) && value > 0 ? value : 0;
  const wordKey = value => (value || "").normalize("NFKC").replace(/[ァ-ヶ]/gu,
    kana => String.fromCharCode(kana.charCodeAt(0) - 0x60)).trim();

  function owner() {
    try { return localStorage.getItem(ownerKey) || "guest"; }
    catch { return null; }
  }

  function form(cue, written) {
    const split = /^([^{}]*)\{([^{}]+)\}([^{}]*)$/u.exec(cue);
    return split && written ? { before: split[1], kana: split[2], after: split[3], written } : null;
  }

  function cardsFor(lesson, items) {
    const recall = window.JPY5VocabularyRecall;
    const available = window.JPY5VocabularyContextCues?.[lesson] || {};
    return items.flatMap(item => {
      const base = recall.cueFor(lesson, item);
      const additional = available[item.id];
      if (!base || !additional) return [];
      const primary = form(base[1], additional[0]);
      const alternatives = [form(additional[1], additional[2]), form(additional[3], additional[4])];
      const forms = [primary, ...alternatives];
      return forms.every(Boolean) ? [{ item, forms, comparison: base[2] }] : [];
    });
  }

  function readRecords(lesson, activeOwner, cards) {
    if (activeOwner === null) return { records: {}, available: false };
    try {
      const stored = JSON.parse(localStorage.getItem(keyFor(lesson, activeOwner))) || {};
      const records = {};
      for (const { item } of cards) {
        const value = stored[item.id];
        if (validDay(value?.due) && [0, 1, 2].includes(value.form) && ["remembered", "again"].includes(value.result)) {
          records[item.id] = { due: value.due, form: value.form, result: value.result,
            attempts: count(value.attempts), streak: Math.min(3, count(value.streak)) };
          if (validDay(value.lastDay)) records[item.id].lastDay = value.lastDay;
          if (Object.hasOwn(aidLabels, value.aid)) records[item.id].aid = value.aid;
        }
      }
      return { records, available: true };
    } catch {
      return { records: {}, available: false };
    }
  }

  function selectRound(cards, records, today, exposed = [], exposedReview = false) {
    const seenWords = new Set(exposed.flatMap(item => [item.kana, item.written, item.original].map(wordKey)).filter(Boolean));
    const recentlySeen = item => [item.kana, item.written, item.original].map(wordKey).some(word => seenWords.has(word))
      || exposed.some(other => other.id === item.id);
    const pool = cards.filter(({item}) => exposedReview === recentlySeen(item));
    const fresh = pool.filter(({item}) => !Object.hasOwn(records, item.id));
    const due = pool.filter(({item}) => records[item.id]?.due <= today)
      .sort((a,b) => {
        const left = records[a.item.id], right = records[b.item.id];
        return left.due.localeCompare(right.due)
          || Number(right.result === "again") - Number(left.result === "again")
          || count(left.attempts) - count(right.attempts);
      });
    const selected = [];
    const selectedWords = new Set();
    function take(source, limit) {
      for (const card of source) {
        if (selected.length >= limit) break;
        const aliases = [card.item.kana, card.item.written, card.item.original].map(wordKey).filter(Boolean);
        if (aliases.some(alias => selectedWords.has(alias))) continue;
        selected.push(card);
        aliases.forEach(alias => selectedWords.add(alias));
      }
    }
    take(due, fresh.length ? 2 : 3);
    take(fresh, 3);
    take(due, 3);
    return selected.map(card => {
      const previous = records[card.item.id];
      // For an already exposed card, use an alternative to its normal card sentence.
      let formIndex = ((previous?.form ?? (exposedReview ? 0 : -1)) + 1) % card.forms.length;
      if (exposedReview && formIndex === 0) formIndex = 1;
      const viewed = exposedReview ? [0, formIndex] : [formIndex];
      return { card, formIndex, review: Boolean(previous), aid: exposedReview ? "seen" : "independent", viewed };
    });
  }

  function nextRecord(previous, form, result, aid, now = new Date()) {
    const lastDay = localDay(now);
    const independent = result === "remembered" && aid === "independent";
    const streak = independent
      ? Math.min(3, previous?.lastDay === lastDay ? count(previous.streak) || 1 : count(previous?.streak) + 1) : 0;
    return { due: localDay(now, [1, 1, 3, 7][streak]), form, result, aid, lastDay, streak,
      attempts: Math.min(9999, count(previous?.attempts) + 1) };
  }

  function trackExposed(lesson, items, dialog) {
    const card = document.getElementById("vocab-card");
    const byId = new Map(items.map(item => [String(item.id), item]));
    const tabKey = () => `${keyFor(lesson, owner() ?? "unavailable")}.seen`;
    let recent = [];
    let lastKey;
    let frame;

    function visibleWord() {
      if (dialog.open || !card?.dataset.vocabItem || card.closest("[data-vocab-context-direct]")) return null;
      const word = card.querySelector("#vocab-card-front:not([hidden]) h2, #vocab-card-back:not([hidden]) h2");
      const rect = word?.getBoundingClientRect();
      return rect?.height && rect.bottom > 0 && rect.top < innerHeight ? card.dataset.vocabItem : null;
    }

    function exposed(revealed) {
      const key = tabKey();
      if (key !== lastKey) {
        recent = [];
        try {
          const saved = JSON.parse(sessionStorage.getItem(key));
          if (Array.isArray(saved)) recent = saved;
        } catch { /* Recent words can still be tracked in this view. */ }
        lastKey = key;
      }
      const now = Date.now();
      recent = recent.filter(entry => byId.has(entry?.id) && Number.isFinite(entry.at)
        && now >= entry.at && now - entry.at < 10 * 60 * 1000);
      const current = revealed ? String(revealed.id) : visibleWord();
      if (current && (recent[0]?.id !== current || now - recent[0].at >= 1000)) {
        recent = [{id:current, at:now}, ...recent.filter(entry => entry.id !== current)].slice(0, 3);
        try { sessionStorage.setItem(key, JSON.stringify(recent)); } catch {}
      }
      return recent.map(entry => byId.get(entry.id));
    }

    function observe() {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        exposed();
      });
    }
    if (card) new MutationObserver(observe).observe(card, {attributeFilter:["data-vocab-item", "aria-expanded"]});
    window.addEventListener("scroll", observe, {passive:true});
    window.addEventListener("resize", observe);
    observe();
    return exposed;
  }

  function sentence(current, answer = false) {
    const prompt = current.card.forms[current.formIndex];
    const target = answer
      ? `<mark>${escape(prompt.written)}</mark>`
      : '<span class="hy-vctx-blank" aria-label="空格">＿＿</span>';
    return escape(prompt.before) + target + escape(prompt.after);
  }

  const normalizeDraft = draft => draft.normalize("NFKC").trim().replace(/[。！？、.!?,]+$/u, "").trimEnd();

  const godanEndings = {う:"い", く:"き", ぐ:"ぎ", す:"し", つ:"ち", ぬ:"に", ぶ:"び", む:"み", る:"り"};
  const teTaEndings = {う:["って","った"], く:["いて","いた"], ぐ:["いで","いだ"], す:["して","した"],
    つ:["って","った"], ぬ:["んで","んだ"], ぶ:["んで","んだ"], む:["んで","んだ"], る:["って","った"]};
  const verifiedStems = {"口に出す":"口に出し", "くちにだす":"くちにだし", "気にかける":"気にかけ", "きにかける":"きにかけ"};

  function formIssueFor(lesson, item, prompt, draft) {
    const entered = normalizeDraft(draft);
    if (lesson === 13 && item.id === 2 && /^(?:入る|はいる)(?:ます|ました)$/u.test(entered)) {
      return "「入る」嘅ます形係「入ります」，過去式係「入りました」。加入公司任職，本課用「入社する」；過去式係「入社した／入社しました」。";
    }
    const verbClass = /動詞(?:・)?(III|II|I)(?:・|$)/u.exec(item.type.normalize("NFKC"))?.[1];
    const dictionary = [item.written, item.kana].map(value => value.normalize("NFKC").split("/")[0]
      .replace(/\s*\(.*$/u, "").replace(/\s*\[する\]$/u, "する").trim());
    const targetForms = [prompt.written, prompt.kana].map(normalizeDraft);
    // Block only the exact dictionary form when an expected inflection of that
    // same verb is verified. Other words remain open to learner self-assessment.
    if (dictionary.includes(entered) && !targetForms.includes(entered)) {
      const ending = entered.at(-1);
      const teTa = verbClass === "I" ? teTaEndings[ending] : verbClass === "II" && ending === "る" ? ["て", "た"] : null;
      const inflections = entered.endsWith("する")
        ? ["して", "した"].map(suffix => entered.slice(0, -2) + suffix)
        : (teTa ?? []).map(suffix => entered.slice(0, -1) + suffix);
      const required = inflections.find(value => targetForms.includes(value));
      if (required) {
        const sequence = /(?:て|で)$/u.test(required) && prompt.after.startsWith("から") ? `，接成「${required}から」先表示做完再做下一件事` : "";
        return `你認得呢個詞。呢格要用「${required}」${sequence}。`;
      }
    }
    const literal = /^(\S+?)(?:ます|ました)$/u.exec(entered)?.[1];
    if (!literal) return "";
    if (dictionary.includes(literal)) {
      const ending = literal.at(-1);
      const stem = literal.endsWith("する") ? literal.slice(0, -2) + "し"
        : verifiedStems[literal] || (verbClass === "II" && ending === "る" ? literal.slice(0, -1)
          : verbClass === "I" && godanEndings[ending] ? literal.slice(0, -1) + godanEndings[ending] : "");
      if (stem) return `「${literal}」要先改成「${stem}」，再接「ます／ました」：${stem}ます／${stem}ました。`;
    }
    const suru = [prompt.written, prompt.kana].some(answer => {
      const verbal = /^(.*?)(?:する|した)$/u.exec(answer);
      const base = verbal?.[1] ?? (/^(?:する|した|して)/u.test(prompt.after) ? answer : "");
      return base && (literal === base + "する" || literal === base + "した");
    });
    return suru ? "「する」嘅丁寧形係「します」，丁寧過去式係「しました」。「する」或「した」後面唔可以直接加「ます」。" : "";
  }

  function nearMissFor(lesson, itemId, draft) {
    const entered = normalizeDraft(draft);
    const distinctions = window.JPY5VocabularyContextNearMisses?.[lesson]?.[itemId];
    return distinctions?.find(([forms]) => forms.includes(entered))?.[1];
  }

  function attach(lesson, items, cards) {
    if (!cards.length) return;
    const nav = document.querySelector(".book-secondary-nav");
    const settings = document.getElementById("book-card-settings");
    const reset = document.getElementById("reset-vocabulary");
    if (!nav || !settings || !reset) return;
    const launch = document.createElement("button");
    launch.type = "button";
    launch.textContent = "情境回想";
    launch.dataset.vocabContextStart = "";
    launch.setAttribute("aria-haspopup","dialog");
    launch.setAttribute("aria-controls","hy-vocab-context");
    nav.querySelector("[data-vocab-cards]").after(launch);
    const settingsLaunch = launch.cloneNode(true);
    settingsLaunch.className = "book-workbook-button";
    settingsLaunch.textContent = "開始情境回想";
    settingsLaunch.removeAttribute("data-vocab-context-start");
    settingsLaunch.dataset.vocabContextSettings = "";
    reset.before(settingsLaunch);

    const dialog = document.createElement("dialog");
    dialog.id = "hy-vocab-context";
    dialog.className = "hy-vocab-context";
    dialog.setAttribute("aria-labelledby", "hy-vctx-title");
    dialog.innerHTML = `<header><div><h2 id="hy-vctx-title">情境回想</h2>
      <p>每輪最多三題 · 進度只存本機</p></div>
      <button type="button" data-vctx-action="close" aria-label="返回生字卡">×</button></header>
      <div class="hy-vctx-body"></div>`;
    document.body.append(dialog);
    const body = dialog.querySelector(".hy-vctx-body");
    let run = null;
    const direct = new URLSearchParams(location.search).get("practice") === "context";
    const cardColumn = document.querySelector(".vocab-card-column");
    const exposedWords = trackExposed(lesson, items, dialog);
    if (direct) cardColumn?.setAttribute("data-vocab-context-direct", "");

    function close() {
      if (!dialog.open) return;
      run = null;
      body.replaceChildren();
      dialog.close();
    }

    function sameOwner() {
      if (run && run.owner === owner()) return true;
      close();
      return false;
    }

    function focus(selector) { body.querySelector(selector)?.focus({ preventScroll: true }); }

    function renderPrompt() {
      const row = run.rows[run.index];
      const prompt = row.card.forms[row.formIndex];
      const stage = row.aid === "seen" ? "剛看過 · 重溫" : row.aid === "retry" ? "換句再試" : row.review ? "到期 · 換句重溫" : "新詞";
      const earlier = run.index === 0 && run.completedEarlierToday ? ` · 今日已自評 ${run.completedEarlierToday} 題` : "";
      body.innerHTML = `<p class="hy-vctx-step">本輪 ${run.index + 1} / ${run.rows.length} · ${stage}${earlier}</p>
        <p class="hy-vctx-instruction">先想出符合語境的日語。核對本課用詞後自評，意思和語氣合適的近義說法也可以。</p>
        <p class="hy-vctx-jp" lang="ja" tabindex="-1" data-vctx-prompt>${sentence(row)}</p>
        <label class="hy-vctx-input">可先輸入你想到的日語
          <input type="text" lang="ja" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" data-vctx-draft>
        </label>
        <details class="hy-vctx-hint"><summary>需要提示</summary><p>${escape(window.JPY5VocabularyRecall.hintFor(row.card.item).replace(/[）)]+$/u, ""))}</p></details>
        <div class="hy-vctx-actions" data-vctx-before>
          <button type="button" class="primary-button" data-vctx-action="reveal">核對用法</button>
        </div>
        <p class="hy-vctx-warning" role="status">${run.storageReadable ? "" : "這部裝置無法讀取練習進度，仍可完成本輪。"}</p>`;
      run.answer = `<section data-vctx-answer>
          <p class="hy-vctx-reference">這課用詞 · 參考答案</p>
          <p class="hy-vctx-reading" data-vctx-support></p>
          <p class="hy-vctx-jp" lang="ja" tabindex="-1" data-vctx-form>${sentence(row, true)}</p>
          <p class="hy-vctx-reading">空格讀音 <span lang="ja">${escape(prompt.kana)}</span></p>
          <p class="hy-vctx-reading hy-vctx-recalled" data-vctx-recalled hidden></p>
          <p class="hy-vctx-comparison" data-vctx-comparison><strong>辨析</strong> <span>${escape(row.card.comparison)}</span></p>
          <div class="hy-vctx-actions hy-vctx-answer-actions">
            <button type="button" class="secondary-button" data-vctx-action="again">還要再練</button>
            <button type="button" class="primary-button" data-vctx-action="remembered">我想到了</button>
            ${row.viewed.length < row.card.forms.length ? '<button type="button" class="secondary-button" data-vctx-action="retry">換句再試</button>' : ""}
          </div>
        </section>`;
      run.revealed = false;
      run.formIssue = false;
      focus("[data-vctx-prompt]");
    }

    function reveal() {
      if (!sameOwner() || !run.rows[run.index] || run.revealed) return;
      run.revealed = true;
      const row = run.rows[run.index];
      // An answer already revealed in an abandoned round counts as recently seen.
      exposedWords(row.card.item);
      if (row.aid === "independent" && body.querySelector(".hy-vctx-hint").open) row.aid = "hint";
      const before = body.querySelector("[data-vctx-before]");
      before.insertAdjacentHTML("afterend", run.answer);
      body.querySelector("[data-vctx-support]").textContent = aidLabels[row.aid] + " · 按回想結果自評";
      const draft = body.querySelector("[data-vctx-draft]").value.trim();
      const prompt = row.card.forms[row.formIndex];
      body.querySelectorAll(".hy-vctx-instruction, [data-vctx-prompt], .hy-vctx-input, .hy-vctx-hint, [data-vctx-before]")
        .forEach(element => { element.hidden = true; });
      if (draft) {
        const recalled = body.querySelector("[data-vctx-recalled]");
        const text = document.createElement("span");
        text.lang = "ja";
        text.textContent = draft;
        recalled.append("你的回想 · ", text);
        recalled.hidden = false;
        const issue = formIssueFor(lesson, row.card.item, prompt, draft);
        const note = nearMissFor(lesson, row.card.item.id, draft);
        if (issue || note) {
          const comparison = body.querySelector("[data-vctx-comparison]");
          comparison.querySelector("strong").textContent = issue ? "活用要改" : "你填的用詞";
          comparison.querySelector("span").textContent = issue || note;
        }
        if (issue) {
          run.formIssue = true;
          body.querySelector('[data-vctx-action="remembered"]').hidden = true;
        } else if (![prompt.written, prompt.kana].includes(normalizeDraft(draft))) {
          const advice = document.createElement("p");
          advice.className = "hy-vctx-reading";
          advice.textContent = "如果用咗其他說法，先核對意思同語氣，再比較本課用詞同活用。";
          recalled.after(advice);
        }
      }
      dialog.scrollTop = 0;
      focus("[data-vctx-form]");
    }

    function showDone(completed) {
      const today = localDay();
      const {records} = readRecords(lesson, run.owner, cards);
      const more = selectRound(cards, records, today, run.exposed).length;
      const seenOnly = !more && selectRound(cards, records, today, run.exposed, true).length;
      const nextDue = Object.values(records).map(value => value.due).filter(day => day > today).sort()[0];
      const dateLabel = nextDue === localDay(new Date(), 1) ? "明天" : nextDue || "";
      const heading = completed ? "這輪完成" : seenOnly ? "先留一點時間再回想" : "今天的情境題已練完";
      const rating = completed ? `<p>自評想起 ${run.remembered} / ${run.rows.length} 題：獨立想起 ${run.independent} 題，借助提示或重溫後想起 ${run.remembered - run.independent} 題。</p>`
        : seenOnly ? "<p>這會兒可練的詞剛在詞卡看過。可稍後再來，也可換句重溫。</p>" : "";
      const nextLabel = dateLabel ? `下次換句重溫 · ${dateLabel}` : "";
      body.innerHTML = `<h3 tabindex="-1" data-vctx-complete>${heading}</h3>${rating}
        ${nextLabel ? `<p>${escape(nextLabel)}</p>` : ""}
        ${run.unsaved ? '<p class="hy-vctx-warning" role="status">有標記未能儲存，未安排這些詞的隔日重溫。</p>' : ""}
        <div class="hy-vctx-actions">
          <button type="button" class="secondary-button" data-vctx-action="close">返回生字卡</button>
          ${more && !run.unsaved ? '<button type="button" class="primary-button" data-vctx-action="start">再練一輪</button>' : ""}
          ${seenOnly && !run.unsaved ? '<button type="button" class="secondary-button" data-vctx-action="seen">換句重溫剛看過的詞</button>' : ""}
        </div>`;
      focus("[data-vctx-complete]");
    }

    function start(exposedReview = false) {
      const activeOwner = owner();
      const snapshot = readRecords(lesson, activeOwner, cards);
      const exposed = run?.owner === activeOwner ? run.exposed : exposedWords();
      const today = localDay();
      const completedEarlierToday = Object.values(snapshot.records).filter(record => record.lastDay === today).length;
      run = {
        owner: activeOwner, exposed, rows: selectRound(cards, snapshot.records, today, exposed, exposedReview),
        completedEarlierToday,
        index: 0, remembered: 0, independent: 0, unsaved: 0, storageReadable: snapshot.available,
      };
      if (!dialog.open) dialog.showModal();
      if (run.rows.length) renderPrompt();
      else showDone(false);
    }

    function rate(result) {
      if (!sameOwner() || !run.revealed || (result === "remembered" && run.formIssue)) return;
      const selected = run.rows[run.index];
      const { records } = readRecords(lesson, run.owner, cards);
      try {
        if (run.owner === null) throw new Error("Storage unavailable");
        const id = selected.card.item.id;
        records[id] = nextRecord(records[id], selected.formIndex, result, selected.aid);
        localStorage.setItem(keyFor(lesson, run.owner), JSON.stringify(records));
      } catch {
        run.unsaved++;
      }
      if (result === "remembered") {
        run.remembered++;
        if (selected.aid === "independent") run.independent++;
      }
      run.index++;
      if (run.index === run.rows.length) showDone(true);
      else renderPrompt();
    }

    launch.addEventListener("click", () => start());
    settingsLaunch.addEventListener("click", () => {
      settings.addEventListener("close", () => start(), {once: true});
      settings.close();
    });
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      run = null;
      body.replaceChildren();
      if (cardColumn?.hasAttribute("data-vocab-context-direct")) {
        cardColumn.removeAttribute("data-vocab-context-direct");
        const url = new URL(location.href);
        url.searchParams.delete("practice");
        try { history.replaceState(history.state, "", url); } catch {}
      }
      launch.focus({preventScroll:true});
    });
    dialog.addEventListener("click", event => {
      const action = event.target.closest("[data-vctx-action]")?.dataset.vctxAction;
      if (action === "close") close();
      if (action === "start" || action === "seen") start(action === "seen");
      if (action === "reveal") reveal();
      if (action === "retry" && sameOwner() && run.revealed) {
        const row = run.rows[run.index];
        const next = row.card.forms.findIndex((_, index) => !row.viewed.includes(index));
        if (next >= 0) {
          row.formIndex = next;
          row.viewed.push(next);
          row.aid = "retry";
          dialog.scrollTop = 0;
          renderPrompt();
        }
      }
      if (action === "remembered" || action === "again") rate(action);
    });
    dialog.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || !event.target.matches("[data-vctx-draft]")) return;
      event.preventDefault();
      reveal();
    });
    dialog.addEventListener("toggle", event => {
      if (event.target.matches(".hy-vctx-hint") && event.target.open && run && !run.revealed) {
        const row = run.rows[run.index];
        if (row.aid === "independent") row.aid = "hint";
      }
    }, true);
    if (direct) start();
    window.addEventListener("hy:owner", close);
    window.addEventListener("storage", event => { if (event.key === ownerKey || event.key === null) close(); });
  }

  window.JPY5VocabularyContext = { cardsFor, formIssueFor, localDay, nearMissFor, selectRound, nextRecord };
  if (typeof document === "undefined" || new URLSearchParams(location.search).get("practice") === "wrong") return;
  const lesson = Number(location.pathname.match(/chapter-([0-9]+)-vocabulary\.html$/u)?.[1]);
  const items = window.JPY5_VOCABULARY?.items;
  if (lesson && items && window.JPY5VocabularyRecall) attach(lesson, items, cardsFor(lesson, items));
})();
