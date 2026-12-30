const { items: vocabulary, sections } = window.JPY5_VOCABULARY;
const defaults = { section:"all", direction:"normal", random:false, filter:"all", index:0, orders:{}, results:{}, starred:[] };
let state = { ...defaults, ...JPY5.read("vocabulary.cards.v2", {}) };
state.orders ||= {}; state.results ||= {}; state.starred ||= [];
let flipped = false;
const practiceWrong = new URLSearchParams(location.search).get("practice") === "wrong";
let wrongReview;
const recall = window.JPY5VocabularyRecall.attach(13, vocabulary, { practiceWrong });

const $ = selector => document.querySelector(selector);
const byId = id => vocabulary.find(item => item.id === id);
const pronunciation = window.JPY5Pronunciation;
const sourceLabel = item => item.source ? item.source.label + (item.source.page ? ' · PDF第' + item.source.page + '頁（印刷第' + item.source.printedPage + '頁）' : '') : '';
const sourceLink = item => item.source ? '<small><a href="' + item.source.url + (item.source.page ? '#page=' + item.source.page : '') + '" target="_blank" rel="noopener">' + sourceLabel(item) + ' ↗</a></small>' : '';
const save = () => {
  if (practiceWrong) wrongReview?.rememberPosition();
  else JPY5.write("vocabulary.cards.v2", state);
};
const sectionItems = () => state.section === "all" ? vocabulary : vocabulary.filter(item => item.section === state.section);
const orderKey = () => `${state.section}-${state.random ? "random" : "normal"}`;

function orderedItems() {
  const base = sectionItems();
  if (!state.random) return base;
  const key = orderKey(), baseIds = base.map(item => item.id);
  const retained = [...new Set(state.orders[key] || [])].filter(id => baseIds.includes(id));
  state.orders[key] = [...retained, ...JPY5.shuffle(baseIds.filter(id => !retained.includes(id)))];
  return state.orders[key].map(byId).filter(Boolean);
}

function activeItems() {
  if (wrongReview) return wrongReview.items();
  const ordered = orderedItems();
  if (state.filter === "all") return ordered;
  if (state.filter === "starred") return ordered.filter(item => state.starred.includes(item.id));
  return ordered.filter(item => state.results[item.id] === state.filter);
}

function current() {
  const deck = activeItems();
  state.index = Math.min(Math.max(0, state.index), Math.max(0, deck.length - 1));
  return deck[state.index];
}

const frontText = item => state.direction === "normal" ? item.kana : (item.original || item.written);
const backTitle = item => state.direction === "normal" ? (item.original || item.written) : item.kana;
const frontLabel = () => state.direction === "normal" ? "平假名／片假名" : "漢字／外語原寫";
const sectionLabel = item => sections[item.section]?.label || "第 13 課";
function scriptLabel(item) { if (item.original) return "英文／外語原寫"; return item.written !== item.kana ? "漢字表記" : "日文表記"; }

function updateStats() {
  const { right, wrong } = recall.counts(state.results, state.firstRatings);
  $("#vocab-right-count").textContent = right;
  $("#vocab-wrong-count").textContent = wrong;
  $("#vocab-star-count").textContent = state.starred.length;
}

function renderList() {
  const search = recall.search(item => [item.kana, item.written, item.original, item.meaning, item.type, item.note, sectionLabel(item)], item => {
    const october = window.JPY5_TEACHER?.oct17?.vocabulary[item.written];
    return [window.JPY5_TEACHER?.vocabulary[item.written], october && { title: '17 OCT', text: [october.gloss, october.study].filter(Boolean).join(' ') }];
  });
  const { matches } = search;
  $("#vocab-list").innerHTML = matches.map(item => `<article class="vocab-row" id="vocab-${item.id}"><span>${item.id}</span><div><b lang="ja">${item.original || item.written}</b><small>${item.kana}${item.original ? ` · ${item.written}` : ""}</small></div>${pronunciation.button(item, "vocab-row-speak", `data-vocab-speak="${item.id}"`)}<p>${item.meaning}${item.note ? `<small>${item.note}</small>` : ""}${sourceLink(item)}</p><em>${item.type}<small>${sectionLabel(item)}</small></em>${recall.noteMatch(item, search)}${window.JPY5_TEACHER?.block(window.JPY5_TEACHER.vocabulary[item.written])||""}${window.JPY5_TEACHER?.oct17?.vocabularyBlock(item.written)||""}</article>`).join("");
  recall.showSearchRecovery(search);
  $("#vocab-count").textContent = `顯示 ${matches.length} / ${vocabulary.length}`;
}

function setVocabularyStar(starred) {
  const button = $("#vocab-star");
  (button.querySelector("span") || button).textContent = starred ? "★" : "☆";
  button.setAttribute("aria-pressed", String(starred));
}

function renderCard() {
  const deck = activeItems(), item = current();
  document.querySelectorAll("[data-vocab-section]").forEach(button => {
    const active = button.dataset.vocabSection === state.section;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-vocab-direction]").forEach(button => {
    const active = button.dataset.vocabDirection === state.direction;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-vocab-filter]").forEach(button => {
    const active = button.dataset.vocabFilter === state.filter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#vocab-shuffle").classList.toggle("active", state.random);
  $("#vocab-shuffle").setAttribute("aria-pressed", String(state.random));
  $("#vocab-shuffle").textContent = state.random ? "隨機次序" : "循序模式";
  $("#vocab-jump").max = deck.length || 1; $("#vocab-jump").value = item ? state.index + 1 : ""; $("#vocab-total").textContent = `/ ${deck.length}`;
  updateStats();
  const card = $("#vocab-card"); card.disabled = !item;
  const showAnswer = Boolean(item && flipped);
  recall.prepare(item, state.direction, showAnswer);
  card.setAttribute("aria-expanded", String(showAnswer));
  $("#vocab-card-speaker").innerHTML = item ? pronunciation.button(item, "vocab-card-speak") : "";
  $("#vocab-card-number").textContent = item ? `${sectionLabel(item)} · ${state.index + 1} / ${deck.length}` : "沒有卡片";
  if (!item) {
    window.JPY5ExerciseHelp?.mountAfter($(".vocab-card-column [data-card-settings]") || card,"");
    $("#vocab-card-front").hidden = false; $("#vocab-card-back").hidden = true;
    $("#vocab-card-back").replaceChildren();
    $("#vocab-card-front").innerHTML = "<h2>這個分類暫時沒有卡片</h2><span>先完成或標記一些詞彙，再回來重溫。</span>";
    setVocabularyStar(false); save(); return;
  }
  window.JPY5ExerciseHelp?.mountAfter($(".vocab-card-column [data-card-settings]") || card,window.JPY5ExerciseHelp.renderMemory({key:`vocabulary:${item.id}`,kind:"詞彙表記",direction:state.direction,prompt:frontText(item),source:item.source?{kind:"authored",url:item.source.url,pdfPages:item.source.page?[item.source.page]:[],printedPages:item.source.printedPage?[item.source.printedPage]:[]}:undefined}));
  $("#vocab-card-front").hidden = flipped; $("#vocab-card-back").hidden = !flipped;
  $("#vocab-card-front").innerHTML = `<p>${frontLabel()}</p><h2 lang="ja">${recall.word(frontText(item))}</h2>${recall.front(item, state.direction)}`;
  $("#vocab-card-back").innerHTML = flipped ? `<h2 class="card-retained-prompt" lang="ja">${recall.word(frontText(item))}</h2><h2 class="card-revealed-answer" lang="ja">${recall.word(backTitle(item))}</h2>${item.original ? `<span class="vocab-writing">日文表記 · ${item.written}</span>` : ""}<strong>${item.meaning}</strong><span>${item.type}${item.note ? ` · ${item.note}` : ""}</span><small>${sourceLabel(item)}</small>` : "";
  setVocabularyStar(state.starred.includes(item.id)); save();
}

function resetPosition() { state.index = 0; flipped = false; }
function move(step) { const deck=activeItems(); if(!deck.length)return; state.index=(state.index+step+deck.length)%deck.length; flipped=false; renderCard(); }
function mark(value) {
  const item=current(); if(!item)return;
  if (wrongReview) {
    wrongReview.mark(item, value);
    if (current()?.id !== item.id) recall.focusCard();
    return;
  }
  const previousFlip = flipped;
  const previousDirection = state.direction;
  recall.mark({
    item, value, state, save,
    advance() {
      if (!activeItems().length) { resetPosition(); renderCard(); }
      else move(1);
    },
    restore() {
      const index = activeItems().findIndex(word => word.id === item.id);
      if (index >= 0) {
        state.index = index;
        flipped = previousDirection === state.direction && previousFlip;
      }
      renderCard();
    },
  });
}

$("#vocab-search").addEventListener("input", renderList);
$("#list-section").addEventListener("change", renderList);
$("#vocab-card-speaker").addEventListener("pointerdown", event => event.stopPropagation());
$("#vocab-card-speaker").addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); const item=current(); if(item)pronunciation.speak(item); });
$("#vocab-list").addEventListener("pointerdown", event => { if(event.target.closest("[data-vocab-speak]"))event.stopPropagation(); });
$("#vocab-list").addEventListener("click", event => { const button=event.target.closest("[data-vocab-speak]"); if(!button)return; event.preventDefault(); event.stopPropagation(); const item=byId(Number(button.dataset.vocabSpeak)); if(item)pronunciation.speak(item); });
$("#vocab-card").onclick = () => { if(current()){flipped=!flipped;renderCard();} };
JPY5.bindSwipe($("#vocab-card"), {next:()=>move(1), previous:()=>move(-1)});
$("#vocab-prev").onclick = () => move(-1); $("#vocab-next").onclick = () => move(1);
$("#vocab-right").onclick = () => mark("right"); $("#vocab-wrong").onclick = () => mark("wrong");
$("#vocab-star").onclick = () => { const item=current(); if(!item)return; if(wrongReview){wrongReview.star(item);return;} state.starred=state.starred.includes(item.id)?state.starred.filter(id=>id!==item.id):[...state.starred,item.id]; renderCard(); };
$("#vocab-shuffle").onclick = () => { state.random=!state.random; resetPosition(); renderCard(); };
$("#vocab-jump").onchange = event => { state.index=Math.max(0,Number(event.target.value)-1); flipped=false; renderCard(); };
$("#reset-vocabulary").onclick = () => { if(confirm("清除全部 191 詞的記憶卡進度、答題標記和收藏？")){recall.clearFeedback();state=structuredClone(defaults);renderCard();} };
document.querySelectorAll("[data-vocab-section]").forEach(button => button.onclick=()=>{state.section=button.dataset.vocabSection;state.filter="all";resetPosition();renderCard();});
document.querySelectorAll("[data-vocab-direction]").forEach(button => button.onclick=()=>{state.direction=button.dataset.vocabDirection;flipped=false;renderCard();});
document.querySelectorAll("[data-vocab-filter]").forEach(button => button.onclick=()=>{state.filter=button.dataset.vocabFilter;resetPosition();renderCard();});
document.addEventListener("keydown", event => {
  const card = $("#vocab-card");
  if (event.defaultPrevented || event.target.closest("input,textarea,select,summary,a,dialog,[contenteditable],.exercise-question-guidance,button:not(#vocab-card)") || !card.getClientRects().length) return;
  if (event.code === "Space") {
    event.preventDefault();
    card.click();
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }
});
renderList(); renderCard();
if (practiceWrong) {
  window.JPY5AttachWrongVocabulary = attach => {
    state = { ...state, section: "all", filter: "wrong", random: false, index: 0 };
    wrongReview = attach({ vocabulary, state, render: ({ resetFlip = false } = {}) => { if (resetFlip) flipped = false; renderCard(); } });
    renderCard();
  };
}
