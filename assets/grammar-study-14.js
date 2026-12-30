(() => {
  const formation = pattern => pattern.id === "towa"
    ? "Xとは、Yのことだ／Xとは、～という意味だ"
    : pattern.formation;
  const note = pattern => pattern.id === "towa"
    ? "「Xとは」先提出要解釋嘅詞語或概念。後面講清楚所指嘅事物（Yのことだ），或者用一句話解釋意思（～という意味だ）。X 可以係名詞，亦可以係像「普遍的」咁引用嘅詞語。"
    : pattern.note;
  const renderComparison = pattern => pattern.id === "towa"
    ? '<p class="contrast-note"><b>辨析</b>「とは」後面要有實際嘅定義內容。口語講解詞語時，亦常用「Xというのは、～のことだ」。</p>'
    : "";
  window.JPY5GrammarStudy = Object.freeze({ formation, note, examples: pattern => pattern.examples, renderComparison });
})();
