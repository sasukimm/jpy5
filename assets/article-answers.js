(() => {
  "use strict";
  function mountReadings(reader) {
    const navigation = document.querySelector(".reader-returns");
    if (!navigation) return;
    const reading = /([\p{Script=Han}々]+)([（(])([ぁ-ゖァ-ヺー]+)([）)])/gu;
    const nodes = document.createTreeWalker(reader, NodeFilter.SHOW_TEXT);
    const annotations = [];
    while (nodes.nextNode()) {
      const text = nodes.currentNode;
      if (!text.parentElement.closest("[lang]")?.matches('[lang="ja"], [lang^="ja-"]')
          || text.parentElement.closest("ruby, rt, rp, script, style, code, button, [data-answer-blank]")) continue;
      const matches = [...text.data.matchAll(reading)].filter(match => match[2] === "（" ? match[4] === "）" : match[4] === ")");
      if (matches.length) annotations.push([text, matches]);
    }
    if (!annotations.length) return;
    for (const [text, matches] of annotations) {
      const fragment = document.createDocumentFragment();
      let start = 0;
      for (const match of matches) {
        const [source, kanji, open, kana, close] = match;
        const ruby = document.createElement("ruby");
        ruby.dataset.articleRuby = "";
        const literal = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });
        ruby.append(kanji, literal("rp", open), literal("rt", kana), literal("rp", close));
        fragment.append(text.data.slice(start, match.index), ruby);
        start = match.index + source.length;
      }
      fragment.append(text.data.slice(start));
      text.replaceWith(fragment);
    }

    const key = "jpy5-article-ruby-v1";
    const menu = document.createElement("details");
    menu.className = "article-ruby-menu";
    menu.innerHTML = '<summary>日文注音</summary><div role="group" aria-label="日文注音">' +
      '<button type="button" data-article-ruby-option="shown">顯示</button>' +
      '<button type="button" data-article-ruby-option="hidden">隱藏</button>' +
      '<button type="button" data-article-ruby-option="original">原文</button></div>';
    const summary = menu.querySelector("summary");
    const options = [...menu.querySelectorAll("button")];
    function apply(value) {
      const mode = options.some(button => button.dataset.articleRubyOption === value) ? value : "shown";
      reader.dataset.articleRubyMode = mode;
      for (const button of options) button.setAttribute("aria-pressed", String(button.dataset.articleRubyOption === mode));
    }
    function restore() {
      try { apply(localStorage.getItem(key)); } catch { apply(); }
    }
    restore();
    for (const button of options) button.onclick = () => {
      const mode = button.dataset.articleRubyOption;
      apply(mode);
      try { localStorage.setItem(key, mode); } catch {}
      menu.open = false;
      summary.focus({ preventScroll: true });
    };
    menu.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !menu.open) return;
      event.preventDefault();
      menu.open = false;
      summary.focus({ preventScroll: true });
    });
    window.addEventListener("pageshow", event => { if (event.persisted) restore(); });
    window.addEventListener("storage", event => { if (event.key === key || event.key === null) restore(); });
    navigation.append(menu);
  }

  document.querySelectorAll(".reader-article").forEach(mountReadings);
  if (typeof HTMLDialogElement === "undefined" || typeof HTMLDialogElement.prototype.showModal !== "function") return;

  document.querySelectorAll(".reader-article").forEach((reader, readerIndex) => {
    let dialog, heading, content, close, opener;
    const ensureDialog = () => {
      if (dialog) return;
      dialog = document.createElement("dialog");
      dialog.className = "article-answer-dialog";
      dialog.lang = "zh-Hant";
      heading = document.createElement("h2");
      heading.id = `article-answer-heading-${readerIndex + 1}`;
      dialog.setAttribute("aria-labelledby", heading.id);
      const header = document.createElement("div");
      header.className = "article-answer-header";
      close = document.createElement("button");
      close.type = "button";
      close.className = "article-answer-close";
      close.textContent = "關閉";
      close.addEventListener("click", () => dialog.close());
      header.append(heading, close);
      content = document.createElement("div");
      content.className = "article-answer-content";
      content.tabIndex = 0;
      content.setAttribute("aria-label", "答案內容");
      dialog.append(header, content);
      dialog.addEventListener("close", () => {
        content.replaceChildren();
        heading.textContent = "";
        const previous = opener;
        opener = null;
        if (previous?.isConnected) previous.focus({ preventScroll: true });
      });
      reader.append(dialog);
    };
    const questions = [...reader.querySelectorAll("[data-article-question]")];
    questions.forEach(question => {
      const number = question.dataset.articleQuestion;
      const answerId = question.dataset.answerId;
      if (!/^[1-9]\d*$/.test(number) || !answerId || questions.filter(node => node.dataset.articleQuestion === number || node.dataset.answerId === answerId).length !== 1) return;
      const matches = [...document.querySelectorAll("[id]")].filter(node => node.id === answerId);
      const answer = matches[0];
      if (matches.length !== 1 || !reader.contains(answer) || !answer.hasAttribute("data-article-answer") || answer === question || question.contains(answer)) return;
      const blanks = [...question.querySelectorAll("[data-answer-blank]")];
      const createControl = (blank, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.lang = "zh-Hant";
        button.className = blank ? "article-answer-blank" : "article-answer-button";
        button.textContent = blank ? blank.textContent : "答案與解釋";
        button.setAttribute("aria-label", `第 ${number} 題${blanks.length > 1 ? `，第 ${index + 1} 個空格` : blank ? "空格" : ""}，查看答案與解釋`);
        button.setAttribute("aria-haspopup", "dialog");
        button.addEventListener("click", () => {
          ensureDialog();
          opener = button;
          heading.textContent = `第 ${number} 題答案與解釋`;
          const clone = answer.cloneNode(true);
          clone.removeAttribute("id");
          clone.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
          content.replaceChildren(...clone.childNodes);
          dialog.showModal();
          close.focus({ preventScroll: true });
        });
        if (blank) blank.replaceChildren(button);
        else question.append(" ", button);
      };
      if (blanks.length) blanks.forEach(createControl);
      else createControl(null, 0);
    });
  });
})();
