// Preserve supplied whole-word readings when kana boundaries are ambiguous.
window.JPY5ReadingRuby = (() => {
  const han = /[\p{Script=Han}々〆ヶ]/u;
  const parts = /[\p{Script=Han}々〆ヶ]+|[^\p{Script=Han}々〆ヶ]+/gu;

  const calendar = {
    八角形:"はっかくけい", 新暦:"しんれき", 旧暦:"きゅうれき", 初旬:"しょじゅん",
    長年:"ながねん", 明治時代:"めいじじだい", 政治体制:"せいじたいせい", 人心:"じんしん",
    一新:"いっしん", 会計年度:"かいけいねんど", 実施:"じっし", 予算不足:"よさんぶそく",
    新制度:"しんせいど", 導入:"どうにゅう", 役人:"やくにん", 補充:"ほじゅう",
    新政権:"しんせいけん", 決断:"けつだん", 翌年:"よくねん",
  };

  function segment(word, reading, explicit) {
    if (explicit) return explicit;
    if (!reading || !han.test(word)) return [[word]];
    const base = word.match(parts);
    if (base.length === 1) return [[word, reading]];
    const solutions = [];
    function align(index, offset, matched) {
      if (solutions.length > 1) return;
      if (index === base.length) {
        if (offset === reading.length) solutions.push(matched);
        return;
      }
      const part = base[index];
      if (!han.test(part)) {
        if (reading.startsWith(part, offset)) align(index + 1, offset + part.length, [...matched, [part]]);
        return;
      }
      if (index === base.length - 1) {
        if (offset < reading.length) align(index + 1, reading.length, [...matched, [part, reading.slice(offset)]]);
        return;
      }
      const next = base[index + 1];
      for (let end = reading.indexOf(next, offset + 1); end >= 0; end = reading.indexOf(next, end + 1)) {
        if (solutions.length > 1) break;
        align(index + 1, end, [...matched, [part, reading.slice(offset, end)]]);
      }
    }
    align(0, 0, []);
    return solutions.length === 1 ? solutions[0] : [[word, reading]];
  }

  function render(word, reading, explicit, escape) {
    return segment(word, reading, explicit).map(([base, kana]) => kana
      ? `<ruby>${escape(base)}<rt>${escape(kana)}</rt></ruby>`
      : escape(base)).join("");
  }

  return { segment, render, calendar };
})();
