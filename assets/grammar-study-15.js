// App-authored comparisons. The lesson bank and teacher examples are independent.
(() => {
  const comparisons = {
    toieba: {
      explanation: "三個講法都可以由一個話題引出聯想。要睇後面點講先知係補充、追問定感嘆。想接住對方嘅話補充消息，可以用「といえば」。想確認對方指邊樣，可以用「というと、〜のことですか」。如果想講得特別有感情，可以用「あの〜といったら！」。",
      opener: "太鼓の実演を見てきました。",
      examples: [
        ["接話補充消息", "太鼓といえば、来週この町でも演奏会がありますよ。", "講起太鼓，下星期呢度都有演奏會。你俾咗對方一項新消息。"],
        ["追問係邊一種", "太鼓というと、和太鼓のことですか。", "你講嘅太鼓，係指和太鼓嗎？呢句想對方確認所指。"],
        ["回想當時嘅感受", "あの太鼓の迫力といったら！ 体まで震えました。", "嗰陣太鼓聲真係震撼。講者強調自己嘅感受，再用身體嘅反應講出程度。"],
      ],
      practice: {
        prompt: "朋友話佢報咗太鼓班。先用日語核實係咪初學者都可以參加嗰班。再換個目的，由太鼓班聯想到車站前另一個班。",
        examples: [
          ["核實所指", "太鼓教室というと、初心者も参加できるあの教室ですか。"],
          ["接話補充消息", "太鼓教室といえば、駅前にもありますよ。"],
        ],
        explanation: "先決定自己想對方答「係／唔係」，定係想分享新消息。同一個話題，句尾同後面講嘅內容會令目的唔同。",
      },
    },
    toiu: {
      explanation: "睇「という」後面接乜嘢。放喺句尾，可以轉述聽返嚟嘅消息。後面接名詞時，可以交代叫乜名，亦可以講明名詞嘅內容。",
      examples: [
        ["轉述消息", "駅前に新しい劇場ができるという。", "聽講車站前會開一間新劇場。消息來源唔係講者本人。"],
        ["介紹名稱", "「青空劇場」という劇場が駅前にできる。", "車站前會開一間叫「青空劇場」嘅劇場。呢度嘅「という」用嚟交代名稱。"],
      ],
    },
    wakedehanai: {
      explanation: "「全部〜わけではない」否定「全部」呢個講法，單憑呢句未知道實際做咗幾多。要清楚講一份都冇做，可以用「一つも〜ない」一類嘅說法。",
      examples: [
        ["否定全部", "配られた資料を全部読んだわけではない。", "派咗嗰啲資料，我唔係全部都睇過。"],
        ["完全冇讀", "配られた資料は一ページも読んでいない。", "派咗嗰啲資料，我一頁都未睇過。"],
      ],
    },
    dakejanaku: {
      explanation: "「も」加上第二件可以做嘅事，第一件事仍然成立。對朋友講「だけじゃなく」自然。接待訪客時用「だけでなく」配禮貌句尾亦自然，唔只限於寫文章。",
      examples: [
        ["同朋友介紹", "ここでは展示を見るだけじゃなく、作品を作ることもできるよ。", "呢度除咗睇展覽，仲可以自己整作品。"],
        ["向訪客介紹", "こちらでは展示をご覧いただけるだけでなく、ご自身で作品を作ることもできます。", "喺呢度除咗可以參觀展覽，亦可以親自製作作品。"],
      ],
    },
  };

  const readings = {
    太鼓: "たいこ", 和太鼓: "わだいこ", 実演: "じつえん", 見て: "みて", 来週: "らいしゅう", 町: "まち", 演奏会: "えんそうかい",
    迫力: "はくりょく", 体: "からだ", 震えました: "ふるえました", 教室: "きょうしつ", 初心者: "しょしんしゃ", 参加: "さんか",
    駅前: "えきまえ", 新しい: "あたらしい", 劇場: "げきじょう", 青空劇場: "あおぞらげきじょう",
    配られた: "くばられた", 資料: "しりょう", 全部: "ぜんぶ", 読んだ: "よんだ", 読んで: "よんで", 一: "いち",
    展示: "てんじ", 見る: "みる", 作品: "さくひん", 作る: "つくる", ご覧: "ごらん", ご自身: "ごじしん",
  };

  function renderComparison(pattern, { showExamples = true } = {}) {
    const comparison = comparisons[pattern.id];
    if (!comparison) return "";
    const { escape, createReadingRenderer } = window.JPY5GrammarRuby;
    const ruby = createReadingRenderer(readings, { separatedWords: ["太鼓教室", "全部読"] });
    const sentence = jp => `<span class="example-jp" lang="ja">${ruby(jp)}</span>`;
    const rows = examples => `<div data-grammar-comparison-examples>${examples.map(([role, jp, zh]) =>
      `<p><strong>${escape(role)}</strong>${sentence(jp)}${zh ? `<span class="example-zh">${escape(zh)}</span>` : ""}</p>`
    ).join("")}</div>`;
    const practice = comparison.practice;
    const exercise = practice ? `<details class="exercise-question-help" data-grammar-active-contrast>
      <summary>試下開口接話</summary><div><p>${escape(practice.prompt)}</p><details data-grammar-model><summary>查看兩個參考接法</summary>
      ${rows(practice.examples)}<p>${escape(practice.explanation)}</p></details></div></details>` : "";
    const expanded = showExamples ? `<div class="exercise-question-guidance"><details class="exercise-question-help" data-grammar-example-set>
      <summary>${comparison.opener ? "同一話題，三種接法" : "睇兩個例句點分"}</summary>
      <div>${comparison.opener ? `<p>對方先講 ${sentence(comparison.opener)}</p>` : ""}${rows(comparison.examples)}</div></details>${exercise}</div>` : "";
    return `<div class="contrast-note" data-grammar-comparison><b>辨析</b><p>${escape(comparison.explanation)}</p>${expanded}</div>`;
  }

  window.JPY5GrammarStudy = Object.freeze({ note: pattern => pattern.note, examples: pattern => pattern.examples, renderComparison });
})();
