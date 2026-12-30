// Lesson 17 reading aids. Each Japanese source example retains its original text.
window.JPY5GrammarStudy = (() => {
  const translations = {
    karanaru: {
      0: "日本政府接獲中國方面新提出的請求後，決定最快於二十日派出一支由二十人組成的醫療隊。",
      1: "日本國會由眾議院和參議院兩院組成。",
      2: "日本的消防組織由中央政府機關消防廳、地方政府轄下的消防本部和消防署，以及消防團組成。",
    },
    toshitewa: {
      0: "談到鎂合金的問題，首先可舉出材料難以加工和加工成本高兩點。",
      1: "談到日本生活習慣病的成因，一般認為這類疾病與所謂的飲食西化、缺乏運動及煙草煙霧有密切關係。",
      2: "可以說，這款新產品的主要特色是設計獨特、防水性能出色。",
    },
    niyori: {
      1: "藉着完善交通網，長途通勤成為可能。",
      2: "有了互聯網，人們就能很輕易地取得世界各地的資訊。",
      3: "這份資料揭示了許多事實。",
    },
    kotokara: {
      0: "據說，日語的「カボチャ」一名，源於南瓜被認為是從柬埔寨傳來的。",
      1: "這種魚外形酷似蛇，因此有了「ウミヘビ」這個名字。",
      2: "從汽車的防撞桿驗出受害者衣物的纖維，因此車主涉嫌撞人後逃逸。",
    },
    zaruwoenai: {
      1: "如果受到如此強烈的國際譴責，政府恐怕也不得不撤回計劃，回到未定案的狀態。",
      2: "由於資金不足，這項開發計劃今後恐怕也不得不作出大幅修訂。",
      3: "事情發展到倒閉這一步，不得不說大部分責任在 K 氏身上。",
    },
    ttara: {
      0: "太郎真是的，竟然在女生面前臉紅了。",
      3: "你真是的，忘了嗎？這不是我們的結婚紀念日嗎？",
    },
    nishitewa: {
      2: "才剛開始，就已經進步這麼多了啊。",
      3: "照說已打掃過，房間卻還是很髒。",
    },
    karaniwa: {
      2: "既然已下定決心相信這個人，就別再猶豫，站在他那邊直到最後吧。",
    },
    daroudesho: {
      1: "這麼重要的入職典禮，穿成那樣很失禮的。去換西裝。",
      3: "可不能那樣亂花錢，買樓的錢會花光的啊。",
    },
  };

  const formations = {
    niyori: "N＋により／によって｜V辭書形＋こと＋により／によって",
    kotokara: "V・いA普通形＋ことから／ところから｜なA＋な／である＋ことから／ところから｜N＋である＋ことから／ところから",
    nishitewa: "N＋にしては｜V・いA普通形＋にしては｜なA＋である＋にしては",
    karaniwa: "V・いA普通形＋からには｜N・なA＋である＋からには",
    daroudesho: "V・いA普通形＋だろう／でしょ｜N・なA現在肯定的語幹＋だろう／でしょ",
  };

  const supplements = {
    kotokara: {
      note: "前句交代判斷、命名或事件的根據。名詞或な形容詞作現在肯定述語時，留意接續。名詞用「会員であることから」，な形容詞可用「静かなことから」或「静かであることから」。以下三句為來源例句。",
      comparison: "動詞可用「似ていることから」或「検出されたことから」。名稱由來常用「ところから」，課文的「へびそっくりなところから」以「な」連接。",
      examples: [
        ["当日は会員限定の催しであることから、入場時に会員証を確認する。", "由於當日活動只供會員參與，入場時會查核會員證。"],
        ["この通りは夜でも静かなことから、夜間の撮影場所に選ばれた。", "這條街入夜後依然寧靜，因此獲選為夜間拍攝地點。"],
      ],
      references: [
        ["日本語教師たのすけ", "https://tanosuke.com/kotokara"],
        ["にほんごの里", "https://nihongonosato.com/jlpt/n2-grammar/n2-koto/"],
      ],
    },
    tehajimete: {
      note: "前面的經歷或條件讓後面的理解、發現或行動首次成為可能。以下三句為來源例句。",
      comparison: "例如「部品が全部そろってはじめて、組み立てられる」指零件齊了才組裝得到。「てから」可以單純交代先後。",
    },
    nishitewa: {
      comparison: "名詞可直接接「にしては」，例如「新人にしては」。動詞用普通形，例如「始めたばかりにしては」。な形容詞作現在肯定述語時，用「である」。後面說明哪一點出乎預期。",
      references: [["日本語教師たのすけ", "https://tanosuke.com/nishiteha-2/"]],
    },
    karaniwa: {
      comparison: "動詞可用「引き受けたからには」。名詞和な形容詞作現在肯定述語時，用「担当者であるからには」一類的接法。其他時態或否定形按句意變化。後項常提出責任、決心或合乎前提的評價。",
      references: [["絵でわかる日本語", "https://edewakarunihongo.com/%E3%80%9C%E3%81%8B%E3%82%89%E3%81%AB%E3%81%AF%E3%80%80jlpt-n3/"]],
    },
    daroudesho: {
      comparison: "「失礼でしょ」「だめだろう」的前項分別是「失礼」「だめ」。它們的現在肯定語幹直接接句尾。你認為對方本來知道規則時，聲調可讓這句聽起來像提醒，也可像責備。",
    },
  };

  function examples(pattern) {
    const revised = translations[pattern.id];
    if (!revised) return pattern.examples;
    return pattern.examples.map(([jp, zh], index) => [jp, revised[index] ?? zh]);
  }

  const comparisonReadings = {
    当日: "とうじつ", 会員限定: "かいいんげんてい", 催し: "もよおし", 入場時: "にゅうじょうじ", 会員証: "かいいんしょう", 確認: "かくにん",
    通り: "とおり", 夜: "よる", 静か: "しずか", 夜間: "やかん", 撮影場所: "さつえいばしょ", 選ばれた: "えらばれた",
  };

  function renderComparison(pattern, { showExamples = true } = {}) {
    const entry = supplements[pattern.id];
    if (!entry) return "";
    const { escape, render, createReadingRenderer } = window.JPY5GrammarRuby;
    const exampleRuby = createReadingRenderer(comparisonReadings, { fallback: render });
    const examples = showExamples && entry.examples ? "<ul data-grammar-comparison-examples>" + entry.examples.map(([jp, zh]) =>
      '<li><span class="example-jp" lang="ja">' + exampleRuby(jp) + '</span><span class="example-zh">' + escape(zh) + "</span></li>"
    ).join("") + "</ul>" : "";
    const references = showExamples && entry.references ? '<p data-grammar-study-references><small>接續參考 · ' + entry.references.map(([label, url]) =>
      '<a href="' + escape(url) + '" target="_blank" rel="noopener">' + escape(label) + "</a>"
    ).join(" · ") + "</small></p>" : "";
    return '<div class="contrast-note" data-grammar-comparison><b>辨析</b><p>' + escape(entry.comparison) + "</p>" + examples + "</div>" + references;
  }

  return {
    examples, renderComparison,
    note: pattern => supplements[pattern.id]?.note ?? pattern.note,
    formation: pattern => formations[pattern.id] ?? pattern.formation,
  };
})();

