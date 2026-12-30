window.JPY5VocabularyRecall = (() => {
  const stateKey = "vocabulary.cards.v2";
  const escape = value => String(value ?? "").replace(/[&<>"']/gu, char =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]
  );

  function cueFor(lesson, item) {
    const entry = window.JPY5VocabularyCues?.[lesson]?.[item.id];
    return entry && item.kana.includes(entry[0]) ? entry : null;
  }

  // Use the course gloss only if it contains no Japanese readings or kanji from
  // the spelling being tested. The word class is still useful when the gloss
  // would reveal the answer (for example, a Chinese gloss of 行為).
  function hintFor(item) {
    const answer = (item.original || item.written || "").normalize("NFKC").toLowerCase();
    const answerKanji = new Set(answer.match(/[\p{Script=Han}々〆]/gu) || []);
    const gloss = item.meaning.split(/[，、；,;：:（(。]/u)
      .map(part => part.trim()).find(part => {
        const value = part.normalize("NFKC").toLowerCase();
        return value && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value) &&
          ![...value].some(char => answerKanji.has(char)) && !(/\w/u.test(answer) && value.includes(answer));
      });
    if (gloss) return `詞義提示 · ${gloss}`;
    if (/\[する\]\s*$/u.test(String(item.kana ?? "").normalize("NFKC"))) {
      return "詞類提示 · 名詞，接「する」可做動詞";
    }
    const type = item.type || "";
    const kinds = [
      [/數詞|助数詞/u, "計數用語"], [/接頭/u, "放在詞語前面"], [/接尾/u, "接在詞語後面"],
      [/動詞/u, "動詞"], [/形容/u, "形容詞"], [/副詞/u, "副詞"], [/慣用|表現/u, "固定表達"],
      [/助詞/u, "助詞"], [/名詞/u, "名詞"],
    ];
    const kind = kinds.find(([pattern]) => pattern.test(type))?.[1];
    return kind ? `詞類提示 · ${kind}` : "想一想它在本課用於甚麼情境。";
  }

  const kanaFold = value => String(value ?? "").normalize("NFKC").toLowerCase()
    .replace(/[ァ-ヶ]/g, letter => String.fromCharCode(letter.charCodeAt(0) - 0x60));
  const kanaSounds = new Map();
  const soundRows = [
    ["あいうえお","a i u e o"], ["かきくけこ","ka ki ku ke ko"], ["がぎぐげご","ga gi gu ge go"],
    ["さしすせそ","sa shi su se so"], ["ざじずぜぞ","za ji zu ze zo"], ["たちつてと","ta chi tsu te to"],
    ["だぢづでど","da ji zu de do"], ["なにぬねの","na ni nu ne no"], ["はひふへほ","ha hi fu he ho"],
    ["ばびぶべぼ","ba bi bu be bo"], ["ぱぴぷぺぽ","pa pi pu pe po"], ["まみむめも","ma mi mu me mo"],
    ["やゆよ","ya yu yo"], ["らりるれろ","ra ri ru re ro"], ["わゐゑを","wa wi we o"],
    ["ぁぃぅぇぉゃゅょゔ","a i u e o ya yu yo vu"],
  ];
  for (const [kana, romaji] of soundRows) {
    romaji.split(" ").forEach((sound, index) => kanaSounds.set(kana[index], sound));
  }
  const digraphs = {
    き: "ky", ぎ: "gy", し: "sh", じ: "j", ち: "ch", ぢ: "j", に: "ny",
    ひ: "hy", び: "by", ぴ: "py", み: "my", り: "ry",
  };
  for (const [kana, onset] of Object.entries(digraphs)) {
    for (const [small, vowel] of [["ゃ","a"],["ゅ","u"],["ょ","o"]]) kanaSounds.set(kana + small, onset + vowel);
  }
  for (const [kana, sound] of Object.entries({
    いぇ:"ye", うぃ:"wi", うぇ:"we", うぉ:"wo", しぇ:"she", じぇ:"je", ちぇ:"che",
    つぁ:"tsa", つぃ:"tsi", つぇ:"tse", つぉ:"tso", てぃ:"ti", てゅ:"tyu",
    とぅ:"tu", でぃ:"di", でゅ:"dyu", どぅ:"du", ふぁ:"fa", ふぃ:"fi",
    ふぇ:"fe", ふぉ:"fo", ふゅ:"fyu", ゔぁ:"va", ゔぃ:"vi", ゔぇ:"ve", ゔぉ:"vo", ゔゅ:"vyu",
  })) kanaSounds.set(kana, sound);

  function romanize(value) {
    const kana = kanaFold(value);
    let result = "";
    for (let i = 0; i < kana.length; i++) {
      const char = kana[i];
      const pair = i + 1 < kana.length ? kanaSounds.get(kana.slice(i, i + 2)) : null;
      if (pair) {
        result += pair;
        i++;
      } else if (char === "っ") {
        const next = kanaSounds.get(kana.slice(i + 1, i + 3)) ?? kanaSounds.get(kana[i + 1]) ?? "";
        result += next.startsWith("ch") ? "t" : next.match(/^[b-df-hj-np-tv-z]/)?.[0] ?? "";
      } else if (char === "ん") {
        result += "n";
      } else if (char === "ー") {
        result += result.match(/[aeiou]$/)?.[0] ?? "";
      } else {
        result += kanaSounds.get(char) ?? char;
      }
    }
    return result;
  }

  // Accept macrons and unaccented input alongside the full kana syllables.
  const foldRoman = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "").replace(/([aeiou])\1|ou/g, match => match[0]);
  const isRoman = value => /^[a-z\u00e0-\u024f0-9'’\s-]+$/u.test(value);
  const isKana = value => /^[ぁ-ゖー]+$/u.test(value);

  function nearReading(query, candidate) {
    if (Math.abs(query.length - candidate.length) > 1 || query.length < 3 || query.length > 20) return false;
    let a = 0, b = 0, edits = 0;
    while (a < query.length && b < candidate.length) {
      if (query[a] === candidate[b]) { a++; b++; continue; }
      if (++edits > 1) return false;
      if (query.length >= candidate.length) a++;
      if (candidate.length >= query.length) b++;
    }
    return edits + query.length - a + candidate.length - b === 1;
  }

  const cantoneseHeadwords = new Map([["電球", "燈膽"], ["転職", "轉工"]]);

  function createSearch(items) {
    const input = document.getElementById("vocab-search");
    const sections = document.getElementById("list-section");
    const list = document.getElementById("vocab-list");
    const readings = new Map();

    const keyFor = item => {
      if (!readings.has(item.id)) {
        const reading = window.JPY5Pronunciation?.getPronunciationText(item) || item.kana;
        readings.set(item.id, { kana: kanaFold(reading), roman: foldRoman(romanize(reading)) });
      }
      return readings.get(item.id);
    };
    function search(fields, notes = () => []) {
      const query = kanaFold(input.value.trim());
      const roman = isRoman(query) ? foldRoman(query) : "";
      const inSection = item => sections.value === "all" || item.section === sections.value;
      const excerpts = new Map();
      const matchingRows = query ? items.flatMap(item => {
        const headwords = [item.written, item.original].map(kanaFold);
        if (headwords.includes(query)) return [{ item, rank: 0 }];
        const dictionaryHead = headwords[0].replace(/\s*\[する\]$/u, "");
        if (cantoneseHeadwords.get(dictionaryHead) === query) return [{ item, rank: 1 }];
        const reading = keyFor(item);
        if (reading.kana === query || (roman && reading.roman === roman)) return [{ item, rank: 1 }];
        if (fields(item).some(value => kanaFold(value).includes(query)) || (roman && reading.roman.includes(roman))) {
          return [{ item, rank: 2 }];
        }
        for (const note of notes(item)) {
          if (!note) continue;
          const text = String(note.text ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
          const title = String(note.title ?? "");
          const offset = kanaFold(text).indexOf(query);
          if (offset < 0 && !kanaFold(title).includes(query)) continue;
          const from = Math.max(0, offset - 9);
          const to = Math.min(text.length, from + Math.max(38, query.length + 10));
          excerpts.set(item.id, {
            title: title || note.label || "老師補充",
            text: (from ? "…" : "") + text.slice(from, to) + (to < text.length ? "…" : "")
          });
          return [{ item, rank: 3 }];
        }
        return [];
      }) : [];
      const found = query ? matchingRows.sort((a, b) => a.rank - b.rank).map(row => row.item) : items;
      const matches = found.filter(inSection);
      const near = !matches.length && !found.length && (roman || isKana(query))
        ? items.filter(item => inSection(item) && nearReading(roman || query, roman ? keyFor(item).roman : keyFor(item).kana))
        : [];
      const suggestions = [...new Set(near.map(item => item.kana))].slice(0, 3);
      return { matches, excerpts, otherSection: found.length > matches.length, suggestions };
    }
    function noteMatch(item, search) {
      const match = search.excerpts.get(item.id);
      if (!match) return "";
      return '<p class="hy-vocab-note-match"><strong>老師補充・' + escape(match.title) + '</strong>' +
        (match.text ? '<span>' + escape(match.text) + '</span>' : '') + '</p>';
    }
    function showSearchRecovery({ matches, otherSection, suggestions }) {
      if (matches.length) return;
      const empty = document.createElement("section");
      empty.className = "hy-vocab-search-empty";
      const title = document.createElement("h3");
      title.textContent = "找不到符合的詞語";
      const description = document.createElement("p");
      description.textContent = otherSection ? "其他分類有符合的詞語。" : "試試用較短的詞、假名或羅馬字搜尋。";
      const actions = document.createElement("div");
      const add = (label, control, value, language) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "book-workbook-button";
        button.textContent = label;
        if (language) button.lang = language;
        button.addEventListener("click", () => {
          control.value = value;
          control.dispatchEvent(new Event(control === input ? "input" : "change", { bubbles: true }));
          input.focus({ preventScroll: true });
        });
        actions.append(button);
      };
      for (const suggestion of suggestions) add(suggestion, input, suggestion, "ja");
      if (otherSection) add("搜尋所有分類", sections, "all");
      add("清除搜尋", input, "");
      empty.append(title, description, actions);
      list.append(empty);
    }
    return { search, noteMatch, showSearchRecovery };
  }

  function ratingChanges(current, id, value, undoFirst) {
    const priorStamp = current.ratingUpdatedAt?.[id];
    const stamp = Math.max(Date.now(), Number.isSafeInteger(priorStamp) ? priorStamp + 1 : 0);
    const changes = {
      results: { ...current.results, [id]: value },
      ratingUpdatedAt: { ...current.ratingUpdatedAt, [id]: stamp },
      ...(current.firstRatings && { firstRatings: current.firstRatings }),
    };
    // Only a genuinely ungraded card establishes a known first result.
    // Keep exact undo tombstones so a stale device cannot restore that attempt.
    const first = current.firstRatings?.[id];
    if (Number.isSafeInteger(undoFirst) && first?.[undoFirst]) {
      changes.firstRatings = { ...current.firstRatings, [id]: { ...first, [undoFirst]: null } };
    } else if (!undoFirst && value && current.results?.[id] == null &&
        !Object.values(first ?? {}).some(rating => rating === "right" || rating === "wrong")) {
      changes.firstRatings = { ...current.firstRatings, [id]: { ...first, [stamp]: value } };
    }
    return changes;
  }

  function attach(lesson, items, { practiceWrong }) {
    const wrap = document.querySelector(".vocab-card-wrap");
    const card = wrap.querySelector("#vocab-card");
    // Native text names the button from the current visible side of the card.
    card.removeAttribute("aria-label");
    const flipHint = card.querySelector("#vocab-flip-hint");
    flipHint.innerHTML = '<span class="book-card-touch-hint"></span><span class="book-card-keyboard-hint"></span>';
    const touchHint = flipHint.firstElementChild;
    const keyboardHint = flipHint.lastElementChild;
    const scores = document.getElementById("vocab-progress");
    const scoreDetails = document.createElement("details");
    scoreDetails.className = "book-card-score-details";
    scoreDetails.open = !matchMedia("(pointer: coarse)").matches;
    const scoreTitle = document.createElement("summary");
    scoreTitle.textContent = "自評紀錄";
    scores.before(scoreDetails);
    scoreDetails.append(scoreTitle, scores);
    const actions = wrap.parentElement.querySelector(".card-actions");
    const toolbar = document.createElement("div");
    toolbar.className = "book-card-toolbar";
    actions.before(toolbar);
    toolbar.append(actions);
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", "記憶卡操作");
    const comparison = document.createElement("details");
    comparison.className = "hy-vocab-comparison";
    comparison.hidden = true;
    const comparisonTitle = document.createElement("summary");
    comparisonTitle.textContent = "詞彙辨析";
    const comparisonText = document.createElement("p");
    comparison.append(comparisonTitle, comparisonText);
    toolbar.after(comparison);
    const listSearch = createSearch(items);
    const focusCard = () => {
      if (!card.disabled && card.getClientRects().length) card.focus({ preventScroll: true });
    };
    wrap.insertAdjacentHTML("beforebegin", `<div class="hy-vocab-support">
      <div class="hy-vocab-meta">
        <span data-vocab-recall-progress></span>
        <button type="button" class="hy-vocab-text-button" data-vocab-recall-hint aria-controls="hy-vocab-hint-text" aria-expanded="false" hidden>顯示提示</button>
      </div>
      <div class="hy-vocab-rating is-empty">
        <span data-vocab-rating-message role="status" aria-live="polite" aria-atomic="true"></span>
        <span data-vocab-rating-divider aria-hidden="true" hidden>·</span>
        <button type="button" class="hy-vocab-text-button" data-vocab-rating-undo aria-label="撤銷上次自評" hidden>撤銷</button>
      </div></div>`);
    const support = wrap.previousElementSibling;
    const progress = support.querySelector("[data-vocab-recall-progress]");
    const hintButton = support.querySelector("[data-vocab-recall-hint]");
    const status = support.querySelector("[data-vocab-rating-message]");
    const undoButton = support.querySelector("[data-vocab-rating-undo]");
    const rating = undoButton.parentElement;
    const divider = support.querySelector("[data-vocab-rating-divider]");
    let undoRating = null;
    let hintItem = null;
    let hintRevealed = false;
    progress.hidden = practiceWrong;

    function setHintVisible(revealed) {
      hintRevealed = revealed;
      const detail = document.getElementById("hy-vocab-hint-text");
      if (detail) detail.hidden = !revealed;
      hintButton.setAttribute("aria-expanded", String(revealed));
      hintButton.textContent = revealed ? "隱藏提示" : "顯示提示";
    }

    hintButton.addEventListener("click", () => setHintVisible(!hintRevealed));
    function announce(message, undoAction) {
      undoRating = undoAction;
      rating.classList.toggle("is-empty", !message);
      status.textContent = message;
      divider.hidden = undoButton.hidden = !undoAction;
    }
    undoButton.addEventListener("click", () => {
      undoRating?.();
      focusCard();
    });
    function clearFeedback() { announce(""); }
    window.addEventListener("hy:owner", clearFeedback);

    function counts(results, firstRatings) {
      let right = 0;
      let wrong = 0;
      let firstRight = 0;
      let known = 0;
      for (const item of items) {
        const latest = results[item.id];
        if (latest === "right") right++;
        else if (latest === "wrong") wrong++;
        else continue;
        const first = Object.entries(firstRatings?.[item.id] ?? {})
          .filter(([at, value]) => Number.isSafeInteger(Number(at)) && Number(at) > 0 && (value === "right" || value === "wrong"))
          .sort(([a], [b]) => Number(a) - Number(b))[0]?.[1];
        if (first) known++;
        if (first === "right") firstRight++;
      }
      const total = right + wrong;
      if (!practiceWrong) progress.textContent = `本課已練 ${total} / ${items.length}`;
      const current = document.createElement("span");
      current.dataset.vocabCurrentScore = "";
      current.textContent = `目前已答對 ${right} / ${total}`;
      const initial = document.createElement("span");
      initial.dataset.vocabFirstScore = "";
      initial.textContent = known ? `首次答對 ${firstRight} / ${known}` : total
        ? `首次結果不詳 · ${total} 詞` : "尚無首次作答紀錄";
      scores.replaceChildren(initial, current);
      if (known && total > known) {
        const unknown = document.createElement("small");
        unknown.textContent = `另有 ${total - known} 詞首次結果不詳`;
        scores.append(unknown);
      }
      return {right, wrong, total};
    }

    function prepare(item, direction, flipped) {
      if (item) card.dataset.vocabItem = item.id;
      else delete card.dataset.vocabItem;
      flipHint.hidden = !item;
      const action = flipped ? "返回題目" : "翻面";
      touchHint.textContent = "點按" + action;
      keyboardHint.textContent = "點擊或按 Space " + action;
      const available = item && direction === "normal" && !flipped && !cueFor(lesson, item);
      const nextHintItem = available ? item.id : null;
      if (hintItem !== nextHintItem) {
        hintItem = nextHintItem;
        setHintVisible(false);
      }
      hintButton.hidden = !available;

      const explanation = flipped && item ? cueFor(lesson, item)?.[2] : "";
      if (comparisonText.textContent !== (explanation || "")) comparison.open = false;
      comparisonText.textContent = explanation || "";
      comparison.hidden = !explanation;
    }

    function word(value) {
      const parts = /^(.{1,7})(\s+)(\[[^\]]+\])$/u.exec(value);
      if (parts) {
        return '<span class="hy-vocab-lemma">' + escape(parts[1]) + '</span>' + escape(parts[2])
          + '<small class="hy-vocab-suffix">' + escape(parts[3]) + '</small>';
      }
      const mixed = /^([\p{Script=Katakana}ー]+)([\p{Script=Hiragana}\p{Script=Han}々]+)$/u.exec(value);
      return mixed ? mixed.slice(1).map(unit => '<span class="hy-vocab-word-unit">' + escape(unit) + '</span>').join("<wbr>") : escape(value);
    }
    function front(item, direction) {
      if (direction !== "normal") return "";
      const cue = cueFor(lesson, item);
      if (!cue) return `<p id="hy-vocab-hint-text"${hintRevealed ? "" : " hidden"}>${escape(hintFor(item))}</p>`;
      const highlighted = escape(cue[1]).replace(/\{([^{}]+)\}/u, "<mark>$1</mark>");
      return `<p class="hy-vocab-cue" lang="ja">${highlighted}</p>`;
    }

    function mark({ item, value, state, save, advance, restore }) {
      const id = item.id;
      const read = () => JPY5.read(stateKey, null);
      const prior = (read()?.results || state.results)[id];
      function change(next, undoFirst) {
        const old = { results: state.results, ratingUpdatedAt: state.ratingUpdatedAt, firstRatings: state.firstRatings };
        const changes = ratingChanges(read() ?? state, id, next, undoFirst);
        Object.assign(state, changes);
        save();
        const saved = read();
        const at = changes.ratingUpdatedAt[id];
        if (saved?.results?.[id] === next && saved.ratingUpdatedAt?.[id] === at
            && (!changes.firstRatings || JSON.stringify(saved.firstRatings?.[id]) === JSON.stringify(changes.firstRatings[id]))) {
          return at;
        }
        Object.assign(state, old);
        return false;
      }
      const stamp = change(value);
      if (!stamp) {
        announce("無法儲存這次標記，請再試一次。");
        return;
      }
      advance();
      focusCard();
      announce(value === "right" ? "已記為答對" : "已記為答錯", () => {
        const stored = read();
        if (stored?.results?.[id] !== value || stored?.ratingUpdatedAt?.[id] !== stamp) {
          announce("這個詞的標記已更新。");
          return;
        }
        // Keep the ungraded value explicit so sync cannot re-add a removed score.
        const undoFirst = prior == null && stored.firstRatings?.[id]?.[stamp] === value ? stamp : undefined;
        if (!change(prior ?? null, undoFirst)) {
          announce("無法撤銷，請再試一次。", undoRating);
          return;
        }
        restore();
        announce("已撤銷標記");
      });
    }

    return { counts, prepare, word, front, mark, clearFeedback, focusCard, ...listSearch };
  }

  return { attach, cueFor, hintFor, ratingChanges };
})();
