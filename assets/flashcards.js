const { patterns } = window.JPY5_DATA;
const ruby = window.JPY5GrammarRuby.render;
const renderExample = window.JPY5GrammarRuby.renderExample;
const escapeCard = window.JPY5GrammarRuby.escape;
const grammarStudy = window.JPY5GrammarStudy;
const studyNote = pattern => grammarStudy ? window.JPY5GrammarRuby.escape(grammarStudy.note(pattern)) : pattern.note;
const studyFormation = pattern => grammarStudy?.formation?.(pattern) ?? pattern.formation;
const studyComparison = pattern => grammarStudy?.renderComparison(pattern, { showExamples: false }) ||
  `<p class="contrast-note"><b>辨析</b>${pattern.contrast}</p>`;
const defaults = { deck:"summary", direction:"jp", shuffled:false, filter:"all", positions:{summary:0,examples:0}, order:{}, results:{}, starred:[] };
function loadCardState() {
  const stored = JPY5.read("flashcards", {});
  return {
    ...defaults, ...stored,
    positions: { ...defaults.positions, ...stored?.positions },
    order: stored?.order || {}, results: stored?.results || {}, starred: stored?.starred || [],
  };
}
let state = loadCardState();
let flipped = false;
let lastRating = null;
const query = new URLSearchParams(location.search);
const practiceWrong = query.get("practice") === "wrong";
const patternPractice = window.JPY5PatternPractice;
const targetedPattern = !practiceWrong && patternPractice?.requestedPattern(patterns);
const cardLesson = location.pathname.match(/chapter-(1[3-9]|20)-flashcards\.html$/)?.[1];
const scopedCards = () => Boolean(review || targetedPattern);
let review = null;

const deckSelector = document.querySelector(".book-flashcards .book-deck-selector");
const settingsButton = document.querySelector(".book-flashcards [data-card-settings]");
if (deckSelector && settingsButton) {
  settingsButton.closest(".book-workbook-heading").classList.add("grammar-card-heading");
  deckSelector.append(settingsButton);
  settingsButton.hidden = practiceWrong || Boolean(targetedPattern);
}

const flashcard = document.querySelector("#flashcard");
flashcard.removeAttribute("aria-label");
const flipHint = document.querySelector("#flip-hint");
flipHint.innerHTML = '<span class="book-card-touch-hint"></span><span class="book-card-keyboard-hint"></span>';
function updateFlipHint(expanded) {
  const action = expanded ? "返回題目" : "查看答案";
  flipHint.firstElementChild.textContent = "點按" + action;
  flipHint.lastElementChild.textContent = "點擊或按 Space " + action;
}
const cardActions = document.querySelector(".flashcard-area .card-actions");
const stats = document.querySelector(".flashcard-area .study-stats");
const cardToolbar = document.createElement("div");
cardToolbar.className = "grammar-card-toolbar book-card-toolbar";
cardActions.setAttribute("role", "group");
cardActions.setAttribute("aria-label", "記憶卡操作");
stats.insertAdjacentHTML("beforeend", '<span class="grammar-card-rating"><button class="grammar-card-undo" type="button" aria-label="撤銷上次評分" hidden>撤銷</button><span class="sr-only" role="status"></span></span>');
flashcard.before(stats);
flashcard.after(cardToolbar);
cardToolbar.append(cardActions);
const scoreDetails = document.createElement("details");
scoreDetails.className = "book-card-score-details";
scoreDetails.open = !matchMedia("(pointer: coarse)").matches;
scoreDetails.innerHTML = '<summary>自評紀錄</summary><div class="book-grammar-scores"><span data-grammar-right>目前答對 </span><span data-grammar-wrong>目前答錯 </span></div>';
scoreDetails.querySelector("[data-grammar-right]").append(cardActions.querySelector("#right-count"));
scoreDetails.querySelector("[data-grammar-wrong]").append(cardActions.querySelector("#wrong-count"));
cardToolbar.after(scoreDetails);
const starButton = cardActions.querySelector("#star-card");
starButton.setAttribute("aria-label", "收藏");
starButton.querySelector("small").textContent = "收藏";
const undoButton = stats.querySelector(".grammar-card-undo");
const ratingStatus = stats.querySelector('[role="status"]');
const returnAll = document.createElement("button");
returnAll.type = "button";
returnAll.className = "book-workbook-button grammar-card-return";
returnAll.textContent = "查看全部卡片";
returnAll.hidden = true;
flashcard.after(returnAll);

const summaries = patterns.map(p => ({ id:`summary-${p.id}`, pattern:p.id, label:p.title, jp:p.title, zh:p.meaning, answer:`<h3 lang="ja">${ruby(p.title)}</h3><p>${p.meaning}</p><div class="formation" lang="ja">${ruby(studyFormation(p))}</div><p>${studyNote(p)}</p>${studyComparison(p)}` }));
function clozeExample(annotated) {
  const template = document.createElement("template");
  template.innerHTML = annotated;
  const targetNodes = new Set([...template.content.querySelectorAll("mark.grammar-target")]
    .map(mark => mark.closest("ruby") || mark));
  if (!targetNodes.size) return null;
  for (const target of targetNodes) {
    const blank = document.createElement("span");
    blank.dataset.grammarBlank = "";
    blank.setAttribute("aria-label", "空格");
    blank.textContent = "＿＿";
    target.replaceWith(blank);
  }
  for (const blank of template.content.querySelectorAll("[data-grammar-blank]")) {
    while (blank.nextSibling?.matches?.("[data-grammar-blank]")) blank.nextSibling.remove();
  }
  return template.innerHTML;
}
const examples = patterns.flatMap(pattern => (grammarStudy?.examples(pattern) || pattern.examples).map(([jp, zh], index) => {
  const annotated = renderExample(jp, pattern.id);
  return {
    id: `example-${pattern.id}-${index}`, pattern: pattern.id, label: pattern.title, jp, zh, annotated,
    cloze: clozeExample(annotated),
    answer: `<h3 lang="ja">${ruby(pattern.title)}</h3><p class="example-jp" lang="ja">${annotated}</p><p>${escapeCard(zh)}</p><div class="formation" lang="ja">${ruby(studyFormation(pattern))}</div>${studyComparison(pattern)}`,
  };
}));
const cardsIn = deck => deck === "summary" ? summaries : examples;
const baseDeck = () => {
  const cards = cardsIn(state.deck);
  return targetedPattern ? cards.filter(card => card.pattern === targetedPattern.id) : cards;
};

const notesReturn = patternPractice?.noteReturn(targetedPattern?.id);
if (notesReturn) {
  for (const link of document.querySelectorAll(".lesson-quick-sections a, .book-secondary-nav a")) {
    if (link.origin === notesReturn.origin && link.pathname === notesReturn.pathname) link.href = notesReturn.href;
  }
}
if (targetedPattern) {
  state.deck = "summary";
  state.filter = "all";
  state.shuffled = false;
  state.positions = { summary:0, examples:0 };
  const panel = document.createElement("section");
  panel.className = "book-grammar-review hy-pattern-card-route";
  panel.setAttribute("aria-label", "句型專練");
  panel.innerHTML = '<div><strong>句型專練</strong><p lang="ja"></p></div><a>返回原位筆記</a>';
  panel.querySelector("p").textContent = targetedPattern.title;
  panel.querySelector("a").href = notesReturn.href;
  const count = patternPractice.questions(targetedPattern.id).length;
  if (count) {
    const actions = document.createElement("div");
    actions.className = "hy-pattern-card-actions";
    const quiz = document.createElement("a");
    quiz.className = "hy-pattern-practice-primary";
    quiz.href = patternPractice.url("quiz", targetedPattern.id).href;
    quiz.textContent = "做 " + count + " 題";
    patternPractice.carryToQuiz(quiz, targetedPattern.id);
    actions.append(quiz, panel.querySelector("a"));
    panel.append(actions);
  }
  flashcard.closest(".flashcard-area").prepend(panel);
  const examplesTab = deckSelector?.querySelector('[data-deck="examples"]');
  if (examplesTab) examplesTab.disabled = !cardsIn("examples").some(card => card.pattern === targetedPattern.id);
}
if (practiceWrong) {
  const requested = query.get("deck");
  const preferred = ["summary", "examples"].includes(requested) ? requested : state.deck;
  const alternate = preferred === "summary" ? "examples" : "summary";
  const hasWrong = deck => cardsIn(deck).some(card => state.results[card.id] === "wrong");
  const deck = hasWrong(preferred) || !hasWrong(alternate) ? preferred : alternate;
  const panel = document.createElement("section");
  panel.className = "book-grammar-review";
  panel.setAttribute("aria-label", "錯卡重練");
  panel.innerHTML = '<div><strong>錯卡重練</strong><p role="status"></p></div><a>返回原本記憶卡</a>';
  const exit = panel.querySelector("a");
  const returnUrl = new URL(location.href);
  returnUrl.searchParams.delete("practice");
  returnUrl.searchParams.delete("deck");
  exit.href = returnUrl.href;
  exit.addEventListener("click", event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    location.replace(returnUrl.href);
  });
  flashcard.closest(".flashcard-area").prepend(panel);
  review = { exit, status: panel.querySelector('[role="status"]'), remaining: [], size: 0 };
  startReview(deck);
}

function startReview(deck) {
  state.deck = deck;
  state.filter = "wrong";
  state.positions[deck] = 0;
  review.remaining = cardsIn(deck).filter(card => state.results[card.id] === "wrong");
  review.size = review.remaining.length;
  returnAll.textContent = "再練此卡組";
}
const key = () => `${state.deck}-${state.direction}-${state.shuffled?"random":"normal"}`;
function orderedDeck() {
  const base = baseDeck();
  if (!state.shuffled) return base;
  if (!state.order[key()] || state.order[key()].length !== base.length) state.order[key()] = JPY5.shuffle(base.map(c=>c.id));
  return state.order[key()].map(id=>base.find(c=>c.id===id)).filter(Boolean);
}
function activeDeck(results = state.results) {
  if (review) return review.remaining;
  const cards=orderedDeck();
  if(state.filter==="all") return cards;
  if(state.filter==="starred") return cards.filter(c=>state.starred.includes(c.id));
  return cards.filter(c=>results[c.id]===state.filter);
}
function currentIndex(deck = activeDeck()) { return Math.min(Math.max(0,state.positions[state.deck]||0),Math.max(0,deck.length-1)); }
function save() { if (!scopedCards()) JPY5.write("flashcards",state); }

function announceRating(message = "", rating = null) {
  lastRating = rating;
  undoButton.hidden = !rating;
  ratingStatus.textContent = message;
}

function focusCard() {
  const target = flashcard.disabled ? (review && returnAll.hidden ? review.exit : returnAll) : flashcard;
  target.focus({ preventScroll: true });
  const prompt = flashcard.disabled ? target : flashcard.querySelector("#card-front h2");
  const bounds = prompt?.getBoundingClientRect();
  if (bounds && (bounds.top < 0 || bounds.bottom > Math.min(cardToolbar.getBoundingClientRect().top, innerHeight))) {
    target.scrollIntoView({ block: "start", behavior: "instant" });
  }
}

function saveRating(results, position, id, current) {
  const previousResults = state.results;
  const previousPosition = state.positions[state.deck];
  const previousStamps = state.ratingUpdatedAt;
  const priorStamp = current?.ratingUpdatedAt?.[id];
  const stamp = Math.max(Date.now(), Number.isSafeInteger(priorStamp) ? priorStamp + 1 : 0);
  state.results = results;
  state.ratingUpdatedAt = { ...current?.ratingUpdatedAt, [id]: stamp };
  state.positions[state.deck] = position;
  if (scopedCards()) JPY5.write("flashcards", { ...current, results, ratingUpdatedAt: state.ratingUpdatedAt });
  else save();
  const saved = JPY5.read("flashcards", null);
  if ((scopedCards() || saved?.positions?.[state.deck] === position) && saved?.ratingUpdatedAt?.[id] === stamp
    && JSON.stringify(saved.results) === JSON.stringify(results)) return stamp;
  state.results = previousResults;
  state.ratingUpdatedAt = previousStamps;
  state.positions[state.deck] = previousPosition;
  return false;
}
function frontMarkup(card, reveal=false) {
  if (state.deck === "summary") {
    return state.direction === "jp"
      ? `<h2 lang="ja">${ruby(card.jp)}</h2>${reveal ? "" : "<p>想一想這個句型的意思與接續。</p>"}`
      : `<h2>${escapeCard(card.zh)}</h2>${reveal ? "" : "<p>想出對應的日文句型。</p>"}`;
  }
  if (state.direction === "zh") {
    return `<h2>${escapeCard(card.zh)}</h2>${reveal ? "" : "<p>試用本課的一個句型說出這個意思。</p>"}`;
  }
  if (reveal) return `<h2 lang="ja">${card.annotated}</h2>`;
  const prompt = card.cloze ? "先回想空格應填的日語，再翻面對照例句。" : "先說說整句的意思，再翻面核對文法用法。";
  return `<h2 lang="ja">${card.cloze || card.annotated}</h2><p>${prompt}</p>`;
}
function backMarkup(card) {
  let details=card.answer;
  if(state.direction==="jp") details=details.replace(state.deck==="summary"?`<h3 lang="ja">${ruby(card.jp)}</h3>`:`<p class="example-jp" lang="ja">${card.annotated}</p>`,"");
  else details=details.replace(`<p>${escapeCard(card.zh)}</p>`,"");
  return `<div class="card-retained-block"><small>題目</small>${frontMarkup(card,true)}</div><div class="card-revealed-details"><small>答案與詳解</small>${details}</div>`;
}
function groupAnswerPunctuation(back) {
  for (const mark of back.querySelectorAll(".card-retained-block h2 mark.grammar-target")) {
    const text = mark.nextSibling;
    const punctuation = text?.nodeType === Node.TEXT_NODE && text.data.match(/^[。！？、」』）]+/u)?.[0];
    if (!punctuation || mark.closest("ruby")) continue;
    const group = document.createElement("span");
    group.className = "grammar-card-answer-unit";
    mark.before(group);
    group.append(mark, punctuation);
    text.deleteData(0, punctuation.length);
  }
}
function renderCardLabel(card, index, total) {
  const label = flipped || state.deck === "summary" && state.direction === "jp" ? `${card.label} · ` : "";
  document.querySelector("#card-kicker").textContent = `${label}${index+1}/${total}`;
}
function setCardStar(starred) {
  const button = document.querySelector("#star-card");
  (button.querySelector("#star-card-symbol") || button).textContent = starred ? "★" : "☆";
  button.setAttribute("aria-pressed", String(starred));
}
function render() {
  const deck=activeDeck(), index=currentIndex(deck), card=deck[index]; flipped=false;
  document.querySelectorAll("[data-deck], [data-direction], [data-filter]").forEach(button => {
    const [key, value] = Object.entries(button.dataset)[0];
    const selected = state[key] === value;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelector("#shuffle-toggle").textContent=state.shuffled?"隨機模式":"循序模式";
  document.querySelector("#shuffle-toggle").classList.toggle("active",state.shuffled);
  document.querySelector("#shuffle-toggle").setAttribute("aria-pressed", String(state.shuffled));
  setCardStar(Boolean(card && state.starred.includes(card.id)));
  const all = baseDeck();
  const right = all.filter(item => state.results[item.id] === "right").length;
  const wrong = all.filter(item => state.results[item.id] === "wrong").length;
  document.querySelector("#right-count").textContent=right; document.querySelector("#wrong-count").textContent=wrong;
  document.querySelector("#fc-stats").textContent=`已練 ${right + wrong} / ${all.length}`;
  document.querySelector("#deck-label").textContent=`${state.deck==="summary"?"句型概要":"例句練習"} · ${state.filter==="all"?(targetedPattern?"本句型":"全部"):state.filter==="right"?"答對":state.filter==="wrong"?"答錯":"已收藏"}`;
  const jump = document.querySelector("#card-jump");
  jump.disabled = deck.length < 2;
  jump.max = deck.length || 1;
  jump.value = card ? index + 1 : "";
  document.querySelector("#card-total").textContent = `/ ${deck.length}`;
  flashcard.disabled = !card;
  cardActions.querySelectorAll("button").forEach(button => { button.disabled = !card; });
  for (const selector of ["#prev-card", "#next-card"]) {
    const button = cardActions.querySelector(selector);
    button.hidden = button.disabled = deck.length < 2;
  }
  cardActions.classList.toggle("hy-single-card-actions", deck.length < 2);
  returnAll.hidden = Boolean(card) || state.filter === "all";
  if (review) {
    returnAll.hidden = Boolean(card) || !wrong;
    review.status.textContent = card ? `本輪還有 ${deck.length} / ${review.size} 張` :
      review.size ? (wrong ? `完成本輪。還有 ${wrong} 張可重練。` : "這個卡組的錯卡都已重練答對。") : "這個卡組暫無錯卡。";
  }
  const savedFilter = document.querySelector('[data-filter="starred"]');
  if (savedFilter) savedFilter.textContent = "已收藏";
  updateFlipHint(false);
  flashcard.setAttribute("aria-expanded","false");
  document.querySelector("#card-front").hidden=false;
  document.querySelector("#card-back").replaceChildren();
  document.querySelector("#card-back").hidden=true;
  if (!card) {
    window.JPY5ExerciseHelp?.mountAfter(scoreDetails, "");
    document.querySelector("#card-kicker").textContent = "沒有卡片";
    const empty = review?.size ? "完成本輪。" : state.filter === "wrong"
      ? "這個卡組目前沒有答錯的卡片。" : "這個分類暫時是空的。";
    document.querySelector("#card-front").innerHTML = "<h2>" + empty + "</h2>";
    document.querySelector("#flip-hint").hidden = true;
    save();
    return;
  }
  const help = window.JPY5ExerciseHelp;
  if (help) {
    const hint = state.deck === "examples" && state.direction === "jp" && card.cloze
      ? `<div class="exercise-question-guidance" data-exercise-guidance="flashcard:${card.id}"><details class="exercise-question-help" data-question-help="flashcard:${card.id}"><summary>中文提示</summary><div lang="zh-Hant"><p>${escapeCard(card.zh)}</p></div></details></div>`
      : help.renderMemory({key:`flashcard:${card.id}`,kind:state.deck==="summary"?"句型":"例句",direction:state.direction,prompt:state.direction==="jp"?card.jp:card.zh});
    help.mountAfter(scoreDetails,hint);
  }
  renderCardLabel(card,index,deck.length);
  document.querySelector("#card-front").innerHTML=frontMarkup(card);
  document.querySelector("#card-front").hidden=false; document.querySelector("#card-back").hidden=true; document.querySelector("#flip-hint").hidden=false;
  save();
}
function flip(){
  const deck=activeDeck(),index=currentIndex(),card=deck[index];if(!card)return;
  flipped=!flipped;
  const back = document.querySelector("#card-back");
  back.innerHTML = flipped ? backMarkup(card) : "";
  if (flipped) groupAnswerPunctuation(back);
  document.querySelector("#card-front").hidden=flipped;
  document.querySelector("#card-back").hidden=!flipped;
  renderCardLabel(card,index,deck.length);
  document.querySelector("#flashcard").setAttribute("aria-expanded",String(flipped));
  updateFlipHint(flipped);
}
function move(delta){ const d=activeDeck(); if(d.length<2)return; state.positions[state.deck]=(currentIndex()+delta+d.length)%d.length; render(); }
function mark(value) {
  const deck = activeDeck();
  const index = currentIndex(deck);
  const card = deck[index];
  if (!card) return;
  const stored = JPY5.read("flashcards", null) ?? state;
  const results = { ...stored.results };
  const prior = results[card.id];
  results[card.id] = value;
  const remaining = review ? deck.filter(entry => entry.id !== card.id) : activeDeck(results);
  const offset = remaining.some(item => item.id === card.id) ? 1 : 0;
  const next = remaining.length ? (index + offset) % remaining.length : 0;
  const stamp = saveRating(results, next, card.id, stored);
  if (!stamp) {
    announceRating("無法儲存評分，請再試一次。", lastRating);
    return;
  }
  if (review) review.remaining = remaining;
  render();
  announceRating(value === "right" ? "已記為答對。" : "已記為答錯。", { id: card.id, prior, value, stamp, deck, index });
  focusCard();
}
undoButton.onclick = () => {
  if (!lastRating) return;
  const { id, prior, value, stamp, deck, index: priorPosition } = lastRating;
  const stored = JPY5.read("flashcards", null) ?? state;
  const results = { ...stored.results };
  if (results[id] !== value || stored.ratingUpdatedAt?.[id] !== stamp) {
    if (scopedCards()) {
      state.results = stored.results ?? {};
      state.ratingUpdatedAt = stored.ratingUpdatedAt;
    } else state = loadCardState();
    render();
    announceRating("這張卡的評分已更新。");
    focusCard();
    return;
  }
  // Keep the ungraded value explicit so sync cannot re-add a removed score.
  results[id] = prior ?? null;
  const index = review ? priorPosition : activeDeck(results).findIndex(card => card.id === id);
  if (!saveRating(results, Math.max(0, index), id, stored)) {
    announceRating("無法撤銷評分，請再試一次。", lastRating);
    return;
  }
  if (review) review.remaining = deck;
  render();
  announceRating("已撤銷評分。");
  focusCard();
};

function selectFilter(filter) {
  state.filter = filter;
  state.positions[state.deck] = 0;
  announceRating();
  render();
}
returnAll.onclick = () => {
  if (review) { startReview(state.deck); announceRating(); render(); }
  else selectFilter("all");
  focusCard();
};
document.querySelectorAll("[data-deck]").forEach(button => button.onclick = () => {
  if (review) startReview(button.dataset.deck);
  else { state.deck = button.dataset.deck; state.filter = "all"; }
  announceRating();
  render();
});
document.querySelectorAll("[data-direction]").forEach(b=>b.onclick=()=>{state.direction=b.dataset.direction;announceRating();render();});
document.querySelectorAll("[data-filter]").forEach(b=>b.onclick=()=>selectFilter(b.dataset.filter));
document.querySelector("#shuffle-toggle").onclick=()=>{state.shuffled=!state.shuffled;state.positions[state.deck]=0;announceRating();render();};
flashcard.onclick=flip; document.querySelector("#prev-card").onclick=()=>move(-1); document.querySelector("#next-card").onclick=()=>move(1);
JPY5.bindSwipe(flashcard,{next:()=>move(1),previous:()=>move(-1)});
document.querySelector("#mark-right").onclick=()=>mark("right"); document.querySelector("#mark-wrong").onclick=()=>mark("wrong");
document.querySelector("#star-card").onclick = () => {
  const card = activeDeck()[currentIndex()];
  if (!card) return;
  const stored = scopedCards() ? JPY5.read("flashcards", {}) : state;
  const stars = stored.starred || [];
  const starred = stars.includes(card.id) ? stars.filter(id => id !== card.id) : [...stars, card.id];
  if (scopedCards()) {
    JPY5.write("flashcards", { ...stored, starred });
    state.starred = JPY5.read("flashcards", {}).starred || [];
  } else state.starred = starred;
  render();
};
document.querySelector("#card-jump").onchange=e=>{state.positions[state.deck]=Math.max(0,Number(e.target.value)-1);render();};
document.querySelector("#reset-flashcards").onclick=()=>{if(confirm("清除所有文法記憶卡進度和標記？")){state=structuredClone(defaults);announceRating();render();}};
window.addEventListener("hy:owner", () => {
  if (review) { location.replace(review.exit.href); return; }
  if (targetedPattern) { location.replace(location.pathname); return; }
  state = loadCardState();
  announceRating();
  render();
});
document.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.target.closest("input,select,textarea,a,summary,dialog,.exercise-question-guidance,button:not(#flashcard),[contenteditable]")) return;
  if (event.code === "Space") {
    event.preventDefault();
    if (!event.repeat) flip();
  }
  if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && activeDeck().length > 1) {
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }
});
render();
