// Shared notes enhancement; retain the pilot's classes and Lesson 14 anchor IDs.
(() => {
  const lesson = location.pathname.match(/(?:^|\/)chapter-([1-9]\d*)-notes\.html$/)?.[1];
  if (!lesson) return;
  const prefix = `ch${lesson}`;
  const patterns = window.JPY5_DATA?.patterns;
  const cards = [...document.querySelectorAll('.grammar-grid[data-group] > .note-card')];
  if (!Array.isArray(patterns) || !patterns.length || cards.length !== patterns.length ||
      patterns.some(pattern => !pattern || typeof pattern.id !== 'string' || !/^[\w-]+$/.test(pattern.id) ||
        typeof pattern.title !== 'string' || !Array.isArray(pattern.examples)) ||
      new Set(patterns.map(pattern => pattern.id)).size !== patterns.length) return;
  const groups = [...document.querySelectorAll('.grammar-grid[data-group]')];
  const ordered = groups.flatMap(grid => patterns.filter(pattern => pattern.group === grid.dataset.group));
  if (ordered.length !== patterns.length || ordered.some((pattern, index) => {
    const card = cards[index], lists = card.querySelectorAll(':scope > .examples-list');
    return pattern !== patterns[index] || !card.querySelector(':scope > h3') ||
      card.parentElement.dataset.group !== pattern.group || lists.length !== 1 ||
      lists[0].children.length !== pattern.examples.length ||
      [...lists[0].children].some(node => !node.matches('.example')) ||
      document.getElementById(`${prefix}-grammar-${pattern.id}`) ||
      document.getElementById(`${prefix}-examples-${pattern.id}`);
  })) return;
  if (document.getElementById(`${prefix}-grammar-toc`) || document.getElementById(`${prefix}-toc-title`)) return;

  const mobile = matchMedia('(max-width: 680px)');
  const teacherNotes = [...document.querySelectorAll('.book-notes details.teacher-addition[id]')];
  const searchable = value => value.normalize('NFKC').toLocaleLowerCase().trim();
  document.body.classList.add('ch14-notes-mobile');

  function markFormulaBreaks(card) {
    const formula = card.querySelector(':scope > .formation');
    if (!formula) return;
    const walker = document.createTreeWalker(formula, NodeFilter.SHOW_TEXT);
    const points = [];
    let depth = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('rt')) continue;
      for (let index = 0; index < node.length; index++) {
        const character = node.data[index];
        if ('（(［[「'.includes(character)) depth++;
        else if ('）)］]」'.includes(character)) depth = Math.max(0, depth - 1);
        else if (!depth && '＋｜／'.includes(character)) points.push({ node, index, divider: character === '｜' });
      }
    }
    for (const { node, index, divider } of points.reverse()) {
      const breakpoint = document.createElement(divider ? 'br' : 'wbr');
      breakpoint.className = divider ? 'hy-formula-break hy-formula-divider' : 'hy-formula-break';
      node.splitText(index).before(breakpoint);
    }
  }

  function joinEnding(heading) {
    for (const node of [...heading.childNodes]) {
      if (node.nodeType !== 3) continue;
      const match = /(?:……|…)(?:も|まで|ない)$/.exec(node.data);
      if (!match) continue;
      const ending = document.createElement('span');
      ending.className = 'hy-grammar-ending';
      ending.textContent = match[0];
      node.splitText(match.index).replaceWith(ending);
    }
  }

  const headings = cards.map((card, index) => {
    const pattern = patterns[index], heading = card.querySelector(':scope > h3');
    heading.id = `${prefix}-grammar-${pattern.id}`;
    heading.tabIndex = -1;
    joinEnding(heading);
    markFormulaBreaks(card);
    card.dataset.grammarId = pattern.id;
    const list = card.querySelector(':scope > .examples-list');
    const remaining = [...list.children].slice(2);
    if (remaining.length) {
      const rest = document.createElement('div');
      rest.className = 'ch14-examples-rest';
      rest.id = `${prefix}-examples-${pattern.id}`;
      rest.append(...remaining);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ch14-examples-toggle';
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-controls', rest.id);
      toggle.textContent = `顯示其餘 ${remaining.length} 句`;
      toggle.addEventListener('click', () => {
        const top = toggle.getBoundingClientRect().top;
        const expanded = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? `收起其餘 ${remaining.length} 句` : `顯示其餘 ${remaining.length} 句`;
        rest.classList.toggle('is-expanded', expanded);
        // Keep the control under the finger, including when scroll anchoring runs.
        scrollInstantly(scrollY + toggle.getBoundingClientRect().top - top);
      });
      list.append(toggle, rest);
    }
    return heading;
  });

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'ch14-toc-trigger';
  trigger.textContent = '目錄';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', `${prefix}-grammar-toc`);
  trigger.setAttribute('aria-expanded', 'false');
  const sheet = document.createElement('dialog');
  sheet.id = `${prefix}-grammar-toc`;
  sheet.className = 'ch14-toc-sheet';
  sheet.setAttribute('aria-labelledby', `${prefix}-toc-title`);
  sheet.innerHTML = `<div class="ch14-toc-head"><h2 id="${prefix}-toc-title">文法目錄</h2><button type="button" class="ch14-toc-close" aria-label="關閉文法目錄">×</button></div><nav class="ch14-toc-list" aria-label="文法句型"></nav>`;
  const list = sheet.querySelector('nav');
  const numbers = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
  const links = patterns.map((pattern, index) => {
    const link = document.createElement('a');
    link.href = `#${headings[index].id}`;
    const number = document.createElement('span');
    number.className = 'ch14-toc-number';
    number.textContent = numbers[index] || String(index + 1);
    const title = document.createElement('span');
    title.lang = 'ja';
    title.textContent = pattern.title;
    const current = document.createElement('span');
    current.className = 'ch14-toc-current';
    current.textContent = '目前';
    link.append(number, title, current);
    link.addEventListener('click', event => {
      event.preventDefault();
      closeSheet(false);
      jumpTo(headings[index]);
    });
    list.append(link);
    return link;
  });
  function patternStart(target) {
    const numbering = target.matches('h3')
      ? target.closest('.note-card')?.querySelector('.card-topline')
      : null;
    return numbering?.getBoundingClientRect().height ? numbering : target;
  }

  function jumpTo(target) {
    const note = target.closest('details');
    if (note) note.open = true;
    target.focus({ preventScroll: true });
    scrollInstantly(scrollY + patternStart(target).getBoundingClientRect().top - topClearance() - 16);
    updateCurrent();
  }

  function addSearch(container, before, indexLinks, includeTeacher) {
    const controls = document.createElement('div');
    controls.className = 'hy-grammar-search';
    const search = document.createElement('input');
    search.type = 'search';
    search.setAttribute('aria-label', '搜尋句型');
    search.placeholder = '搜尋句型或意思';
    search.autocomplete = 'off';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.hidden = true;
    controls.append(search, status);
    const keys = patterns.map((pattern, index) => searchable([
      pattern.title, cards[index].querySelector('.meaning')?.textContent ?? "",
      ...Array.from(headings[index].querySelectorAll('rt'), node => node.textContent)
    ].join(' ')));
    const indexGroups = container === sheet ? [] : [...new Set(indexLinks.map(link => link.parentElement))];
    const apply = () => {
      const terms = searchable(search.value).split(/\s+/).filter(Boolean);
      const hits = [];
      indexLinks.forEach((link, index) => {
        link.hidden = !terms.every(term => keys[index].includes(term));
        if (!link.hidden) hits.push(link);
      });
      for (const group of indexGroups) group.hidden = !group.querySelector('.book-notes-index-link:not([hidden])');
      const single = terms.length && hits.length === 1 ? hits[0] : null;
      status.textContent = !hits.length ? '找不到符合的句型。' : single ? '按 Enter 跳到這個句型。' : '';
      status.hidden = !status.textContent;
      search.enterKeyHint = single ? 'go' : 'search';
      if (container === sheet) list.scrollTop = 0;
      return single;
    };
    let composing = false;
    search.addEventListener('compositionstart', () => { composing = true; });
    search.addEventListener('compositionend', () => { composing = false; apply(); });
    search.addEventListener('input', event => { if (!composing && !event.isComposing) apply(); });
    search.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || composing || event.isComposing || event.keyCode === 229) return;
      const result = apply();
      if (!result) return;
      event.preventDefault();
      result.click();
    });
    if (includeTeacher && teacherNotes.length) {
      const selector = document.createElement('select');
      selector.setAttribute('aria-label', '跳到老師補充');
      selector.append(new Option('跳到老師補充', ''));
      for (const note of teacherNotes) {
        const summary = note.querySelector(':scope > summary');
        if (!summary) continue;
        selector.append(new Option(summary.textContent.trim(), note.id));
      }
      selector.addEventListener('change', () => {
        const note = document.getElementById(selector.value);
        if (!note) return;
        selector.value = '';
        closeSheet(false);
        jumpTo(note.querySelector(':scope > summary'));
      });
      controls.append(selector);
    }
    container.insertBefore(controls, before);
  }
  addSearch(sheet, list, links, true);
  const desktopLinks = [];
  const desktopContents = document.querySelector('.book-notes-sections');
  if (desktopContents) {
    const sidebar = document.createElement('nav');
    sidebar.className = 'book-notes-index';
    sidebar.setAttribute('aria-label', '文法目錄');
    const title = document.createElement('h2');
    title.textContent = '句型目錄';
    sidebar.append(title);
    for (const grid of groups) {
      const group = document.createElement('div');
      const heading = document.createElement('a');
      heading.className = 'book-notes-index-group';
      heading.href = `#${grid.closest('.grammar-section').id}`;
      heading.lang = 'ja';
      heading.textContent = grid.dataset.group;
      group.append(heading);
      for (const card of cards.filter(card => card.parentElement === grid)) {
        const index = cards.indexOf(card);
        const link = links[index].cloneNode(true);
        link.className = 'book-notes-index-link';
        link.querySelector('.ch14-toc-current').remove();
        link.addEventListener('click', event => {
          if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          if (location.hash !== link.hash) history.pushState(history.state, "", link.hash);
          jumpTo(headings[index]);
        });
        desktopLinks[index] = link;
        group.append(link);
      }
      sidebar.append(group);
    }
    addSearch(sidebar, title.nextSibling, desktopLinks, true);
    desktopContents.before(sidebar);
  }
  const mobileToolbar = document.createElement('div');
  mobileToolbar.className = 'hy-notes-toolbar';
  const backToLesson = document.createElement("a");
  backToLesson.className = "hy-notes-lesson-link";
  backToLesson.href = "chapter-" + lesson + ".html";
  backToLesson.innerHTML = '<span aria-hidden="true">←</span> <span>第 ' + lesson + ' 課 · 文法</span>';
  backToLesson.setAttribute("aria-label", "第 " + lesson + " 課 · 文法，返回課程總覽");
  mobileToolbar.append(backToLesson, trigger);
  if (desktopContents) desktopContents.before(mobileToolbar);
  else document.querySelector('main').prepend(mobileToolbar);
  document.body.append(sheet);
  let savedY = 0;
  function scrollInstantly(top) {
    const root = document.documentElement, previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo({ top, left: 0, behavior: 'instant' });
    root.style.scrollBehavior = previous;
  }
  function topClearance() {
    const dock = mobileToolbar.getBoundingClientRect();
    const stickyInset = parseFloat(getComputedStyle(mobileToolbar).top) || 0;
    let bottom = mobile.matches ? dock.height + stickyInset : 0;
    const source = document.querySelector(".hy-source-return:not([hidden])");
    if (source) bottom = Math.max(bottom, source.getBoundingClientRect().height);
    for (const element of document.querySelectorAll('.site-header, .lesson-quick-switcher')) {
      const style = getComputedStyle(element), rect = element.getBoundingClientRect();
      if (['fixed', 'sticky'].includes(style.position) && rect.top <= parseFloat(style.top || 0) + 1) bottom = Math.max(bottom, rect.bottom);
    }
    return bottom;
  }
  let visibleIndex = -1;
  function updateCurrent() {
    const threshold = topClearance() + 30;
    let current = 0;
    headings.forEach((heading, index) => { if (patternStart(heading).getBoundingClientRect().top <= threshold) current = index; });
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) current = headings.length - 1;
    const active = desktopLinks[current];
    if (active && !active.hidden && !mobile.matches && visibleIndex !== current) {
      const sidebar = active.closest('nav');
      const box = sidebar.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.top < box.top || item.bottom > box.bottom) {
        sidebar.scrollTop += item.top - box.top - (box.height - item.height) / 2;
      }
      visibleIndex = current;
    }
    for (const entries of [links, desktopLinks]) {
      entries.forEach((link, index) => {
        if (index === current) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    }
  }
  function closeSheet(restoreFocus = true) {
    if (!sheet.open) return;
    sheet.close();
    document.body.classList.remove('ch14-toc-open');
    document.body.style.top = '';
    scrollInstantly(savedY);
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && mobile.matches) trigger.focus({ preventScroll: true });
  }
  trigger.addEventListener('click', () => {
    if (!mobile.matches) return;
    updateCurrent();
    savedY = scrollY;
    document.body.style.top = `-${savedY}px`;
    document.body.classList.add('ch14-toc-open');
    sheet.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    sheet.querySelector('.ch14-toc-close').focus({ preventScroll: true });
  });
  sheet.querySelector('.ch14-toc-close').addEventListener('click', () => closeSheet());
  sheet.addEventListener('cancel', event => { event.preventDefault(); closeSheet(); });
  sheet.addEventListener('click', event => {
    const rect = sheet.getBoundingClientRect();
    if (event.target === sheet && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) closeSheet();
  });
  mobile.addEventListener('change', () => { if (!mobile.matches) closeSheet(false); });
  let queued = false;
  function queueCurrent() {
    if (queued || sheet.open) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; updateCurrent(); });
  }
  addEventListener('scroll', queueCurrent, { passive: true });
  addEventListener('resize', () => { visibleIndex = -1; queueCurrent(); });
  updateCurrent();
  let anchor;
  let anchorFrame;
  let openingFrame;
  let settleTimer;
  let watchScrollAfter = 0;
  let anchorReady = false;
  let anchorGeometry;
  const nativeScrollQuiet = 160;
  const initialFragmentGrace = 420;
  function releaseAnchor() {
    anchor?.style.removeProperty("scroll-margin-block-start");
    anchor = null;
    anchorReady = false;
    anchorGeometry = null;
    watchScrollAfter = 0;
    clearTimeout(settleTimer);
    cancelAnimationFrame(anchorFrame);
    cancelAnimationFrame(openingFrame);
  }
  function allowNativeScroll(minimum = nativeScrollQuiet) {
    if (!anchor) return;
    const now = performance.now();
    watchScrollAfter = Math.max(watchScrollAfter, now + minimum);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(clearStickyControls, watchScrollAfter - now + 1);
  }
  function clearStickyControls() {
    if (!anchor) return;
    const scroller = document.scrollingElement ?? document.documentElement;
    const padding = parseFloat(getComputedStyle(scroller).scrollPaddingBlockStart) || 0;
    anchor.style.scrollMarginBlockStart = Math.max(0, topClearance() + 12 - padding) + "px";
    if (!anchorReady) return;
    cancelAnimationFrame(anchorFrame);
    anchorFrame = requestAnimationFrame(() => {
      if (!anchor) return;
      const delta = anchor.getBoundingClientRect().top - topClearance() - 12;
      if (delta < -1) {
        // WebKit may still dispatch the native fragment scroll after our first jump.
        allowNativeScroll();
        scrollInstantly(scrollY + delta);
      }
      rememberAnchorPosition();
    });
  }
  function rememberAnchorPosition() {
    if (anchor) anchorGeometry = { scroll: scrollY, documentTop: scrollY + anchor.getBoundingClientRect().top };
  }
  // After native fragment scrolling settles, scrollbars and assistive tools can take over without an input event.
  function releaseOnScroll() {
    if (!anchorReady || !anchorGeometry || Math.abs(scrollY - anchorGeometry.scroll) < 2) return;
    if (document.readyState !== "complete" || performance.now() < watchScrollAfter) {
      allowNativeScroll();
      return;
    }
    const documentTop = scrollY + anchor.getBoundingClientRect().top;
    if (Math.abs(documentTop - anchorGeometry.documentTop) < 2) releaseAnchor();
    else rememberAnchorPosition();
  }
  function openFragment() {
    releaseAnchor();
    const heading = headings.find(item => "#" + item.id === location.hash);
    if (!heading) return;
    anchor = heading;
    allowNativeScroll(initialFragmentGrace);
    clearStickyControls();
    openingFrame = requestAnimationFrame(() => {
      if (!anchor) return;
      jumpTo(anchor);
      anchorReady = true;
      rememberAnchorPosition();
      clearStickyControls();
    });
  }
  if (window.ResizeObserver) {
    const anchorLayout = new ResizeObserver(clearStickyControls);
    anchorLayout.observe(mobileToolbar);
    anchorLayout.observe(document.body);
  }
  addEventListener("scroll", releaseOnScroll, { passive: true });
  addEventListener("resize", clearStickyControls);
  addEventListener("pageshow", () => {
    allowNativeScroll(initialFragmentGrace);
    clearStickyControls();
  });
  document.fonts?.ready.then(clearStickyControls);
  for (const event of ["wheel", "touchstart", "touchmove", "pointerdown", "jpy5:notes-position-restored"]) {
    addEventListener(event, releaseAnchor, { passive: true, capture: true });
  }
  addEventListener("keydown", event => {
    if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) releaseAnchor();
  });
  addEventListener("hashchange", openFragment);
  openFragment();
})();
