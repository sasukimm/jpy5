import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runInNewContext } from "node:vm";

function readLesson(lesson) {
  const window = {};
  const prefix = lesson === 13 ? "" : `ch${lesson}-`;
  for (const name of [
    `${prefix}data`, `${prefix}quiz-data`, `ch${lesson}-grammar-extra-data`,
    "grammar-ruby", `${prefix}grammar-ruby`, `ch${lesson}-textbook-exercises-data`, "textbook-exercises",
  ]) {
    const file = new URL(`../assets/${name}.js`, import.meta.url);
    if (existsSync(file)) runInNewContext(readFileSync(file, "utf8"), { window }, { filename: name });
  }
  return window;
}

const ruby = (word, reading) => `<ruby>${word}<rt>${reading}</rt></ruby>`;
const visible = html => html.replace(/<rt>[^<]*<\/rt>/gu, "").replace(/<br>/gu, "\n").replace(/<[^>]+>/gu, "")
  .replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&amp;/gu, "&");

const authoredExamples = {
  13: ["今回失敗しても", [["今回", "こんかい"], ["失敗", "しっぱい"]]],
  14: ["一度京都を訪ねたい", [["一度", "いちど"], ["京都", "きょうと"]]],
  15: ["卒業後郷里へ帰って", [["卒業後", "そつぎょうご"], ["郷里", "きょうり"]]],
  16: ["無事登頂に成功した", [["無事", "ぶじ"], ["登頂", "とうちょう"]]],
  17: ["今後大幅な修正", [["今後", "こんご"], ["大幅", "おおはば"]]],
  18: ["11時過ぎていた", [["時", "じ"], ["過ぎ", "すぎ"]]],
  19: ["今日では、マスメディア", [["今日", "こんにち"]]],
  20: ["長い間悩んだ末", [["長い間", "ながいあいだ"], ["悩んだ", "なやんだ"]]],
};
const quizWords = {
  17: [["一人", "ひとり"], ["五人", "ごにん"], ["電車", "でんしゃ"], ["同一人物", "どういつじんぶつ"]],
  18: [["本人", "ほんにん"], ["時々", "ときどき"], ["電話", "でんわ"]],
  19: [["日程", "にってい"], ["明日", "あす"], ["試験日", "しけんび"], ["他人", "たにん"], ["世代", "せだい"]],
  20: [["家族", "かぞく"], ["家探し", "いえさがし"], ["大学院", "だいがくいん"], ["何冊", "なんさつ"], ["何日", "なんにち"]],
};

const lessons = new Map();
let questionCount = 0;
let exampleCount = 0;
for (let lesson = 13; lesson <= 20; lesson++) {
  const window = readLesson(lesson);
  lessons.set(lesson, window);
  const { JPY5_DATA: data, JPY5GrammarRuby: reading, JPY5GrammarText: quiz } = window;
  const patterns = new Map(data.patterns.map(pattern => [pattern.id, pattern]));
  const questions = [...data.questions, ...(data.noHintQuestions || []), ...(data.legacyQuestions || [])];
  const quizHtml = [];
  for (const question of questions) {
    const label = `Lesson ${lesson} question ${question.id}`;
    assert.ok(patterns.has(question.pattern), `${label} has no matching grammar pattern`);
    assert.ok(question.options[question.answer], `${label} has no keyed answer`);
    assert.equal(new Set(question.options).size, question.options.length, `${label} duplicates a choice`);
    quizHtml.push(quiz.prompt(question, question.kind === "challenge" ? "" : patterns.get(question.pattern).title));
    question.options.forEach((_, index) => quizHtml.push(quiz.choice(question, index)));
    questionCount++;
  }

  for (const [word, kana] of quizWords[lesson] || []) {
    assert.ok(quizHtml.some(html => html.includes(ruby(word, kana))), `Lesson ${lesson} quiz lacks ${word}（${kana}）`);
  }

  const [excerpt, expected] = authoredExamples[lesson];
  let found = false;
  for (const pattern of data.patterns) {
    for (const [jp] of pattern.examples) {
      const html = reading.renderExample(jp, pattern.id);
      assert.equal(visible(html), jp, `Lesson ${lesson} ${pattern.id} changed the source text`);
      if (lesson === 15 && pattern.id === "dakejanaku") {
        const notesHtml = reading.renderNotesExample(jp, pattern.id);
        assert.equal(visible(notesHtml), jp, "paired highlighting keeps the original sentence");
        assert.match(notesHtml, /<mark class="grammar-target">も<\/mark>/u);
        assert.doesNotMatch(html, /<mark class="grammar-target">も<\/mark>/u, "flashcard cloze keeps its original target");
      }
      if (jp.includes(excerpt)) {
        for (const [word, kana] of expected) {
          assert.ok(html.includes(ruby(word, kana)), `Lesson ${lesson} example lacks ${word}（${kana}）`);
        }
        assert.match(html, /class="grammar-target"/u, `Lesson ${lesson} lacks grammar highlighting`);
        found = true;
      }
      exampleCount++;
    }
  }
  assert.ok(found, `Lesson ${lesson} did not exercise the reviewed grammar example`);
  const extra = reading.createReadingRenderer(window.JPY5_EXTRA_READINGS || {});
  for (const entry of window.JPY5_GRAMMAR_EXTRA || []) {
    for (const [jp] of entry.examples) assert.equal(visible(extra(jp)), jp, `Lesson ${lesson} supplement changed source text`);
  }
}

const getReading = lesson => lessons.get(lesson).JPY5GrammarRuby;
assert.equal(getReading(17).render("120日"), "120日");
assert.equal(getReading(17).render("星魚"), "星魚");
assert.equal(getReading(19).render("記念日"), "記念日");
assert.equal(getReading(19).render("15日"), "15日");
assert.equal(getReading(20).render("何台"), "何台");
assert.equal(getReading(18).render("父とお父さん"), ruby("父", "ちち") + "と" + ruby("お父さん", "おとうさん"));
assert.equal(getReading(18).render("来て、来なかった。"), ruby("来て", "きて") + "、" + ruby("来な", "こな") + "かった。");
assert.equal(getReading(20).render("お話と話し合った。"), "お" + ruby("話", "はなし") + "と" + ruby("話し合った", "はなしあった") + "。");

const supplement = getReading(19).createReadingRenderer(lessons.get(19).JPY5_EXTRA_READINGS);
assert.equal(supplement("他校と他人"), ruby("他校", "たこう") + "と他人");
assert.equal(supplement("明日<&>"), ruby("明日", "あす") + "&lt;&amp;&gt;");
assert.equal(lessons.get(19).JPY5_TEXTBOOK_EXERCISES.jp("{明日|あした}"), ruby("明日", "あした"));

console.log(`Lessons 13–20 grammar ruby checked: ${questionCount} question mappings, ${exampleCount} study examples, and supplement readings.`);
