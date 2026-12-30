import assert from "node:assert/strict";
import { practiceAudioWindows } from "./hiyori-audio-windows.mjs";

// Each group begins with the textbook spelling. Groups are independent so a
// learner can use kana for an unfamiliar word while keeping the surrounding kanji.
const spellingGroups = {
  17: {
    1: [["ご無沙汰", "ごぶさた", "御無沙汰"]],
    2: [["口", "くち"], ["合う", "あう"], ["分かりません", "わかりません"]],
    3: [["休み", "やすみ"], ["ところ", "所"]],
    4: [["何", "なん"], ["おかまい", "お構い"], ["できません", "出来ません"]],
    5: [["お父さん", "おとうさん"], ["お友達", "お友だち", "おともだち"]],
    6: [["お兄ちゃん", "おにいちゃん"]],
    7: [],
    8: [["お父さん", "おとうさん"], ["鬼", "おに"]],
    9: [["おじさん", "小父さん"]],
  },
  18: {
    1: [["何か", "なにか"], ["捜してる", "探してる", "さがしてる"]],
    2: [["食器", "しょっき"], ["多すぎる", "多過ぎる", "おおすぎる", "おお過ぎる"]],
    3: [],
    4: [],
    5: [["だいたい", "大体"], ["食器", "しょっき"]],
    6: [["何", "なん"]],
    7: [["あなた", "貴方"]],
    8: [["いったい", "一体"], ["何", "なん"]],
    9: [["お互い", "おたがい"], ["さま", "様"]],
    10: [["だいたい", "大体"], ["君", "きみ"], ["整理", "せいり"], ["下手", "へた"]],
    11: [["言わ", "いわ"], ["いい", "良い"]],
    12: [["ごめん", "御免"], ["言い", "いい"], ["過ぎ", "すぎ"]],
    13: [["私", "わたし"], ["ごめん", "御免"]],
  },
  19: {
    1: [["まず", "先ず"], ["部長", "ぶちょう"], ["挨拶", "あいさつ"]],
    2: [["一言", "ひと言", "ひとこと"], ["願い", "ねがい"]],
    3: [["ありきたり", "有り来たり", "有りきたり", "あり来たり"], ["自己", "じこ"], ["紹介", "しょうかい"]],
    4: [["こちら", "此方"], ["時計", "とけい"], ["回り", "まわり"]],
    5: [["自慢", "じまん"], ["話", "ばなし"]],
    6: [["経験", "けいけん"]],
    7: [["生かせ", "いかせ", "活かせ"], ["いい", "良い"], ["思い", "おもい"]],
    8: [["いわゆる", "所謂"], ["ボール", "ぼーる"], ["拾い", "ひろい"]],
  },
  20: {
    1: [
      ["忙しい", "いそがしい"], ["ところ", "所"], ["時間", "じかん"],
      ["いただき", "頂き"], ["ありがとう", "有難う", "有り難う"],
    ],
    2: [["ご紹介", "ごしょうかい", "御紹介"], ["いただき", "頂き"], ["思って", "おもって"], ["参りました", "まいりました"]],
    3: [["まず", "先ず"], ["伺い", "うかがい"]],
    4: [["ああ", "あー"]],
    5: [["大変", "たいへん"], ["こと", "事"], ["思い", "おもい"]],
    6: [["ご活躍", "ごかつやく", "御活躍"], ["期待", "きたい"]],
    7: [
      ["今日", "きょう"], ["貴重", "きちょう"], ["時間", "じかん"],
      ["楽しい", "たのしい"], ["話", "はなし"], ["ありがとう", "有難う", "有り難う"],
    ],
  },
};

export function dictationVariants(lesson, targetId, transcript) {
  const target = `Lesson ${lesson}, listening target ${targetId}`;
  const groups = spellingGroups[lesson]?.[targetId];
  assert.ok(groups, `${target} is missing a dictation spelling review`);

  let variants = [""];
  let offset = 0;
  for (const spellings of groups) {
    const canonical = spellings[0];
    const start = transcript.indexOf(canonical, offset);
    assert.ok(start >= offset, `${target} no longer contains ${canonical} in the expected position`);
    const fixed = transcript.slice(offset, start);
    variants = variants.flatMap(prefix => spellings.map(spelling => prefix + fixed + spelling));
    offset = start + canonical.length;
  }
  const ending = transcript.slice(offset);
  return variants.map(prefix => prefix + ending).filter(answer => answer !== transcript);
}

export function textbookDictationVariants(lesson, target) {
  const variants = dictationVariants(lesson, target.id, target.answer);
  const { prefix = [], suffix = [] } = practiceAudioWindows[lesson]?.[target.id] ?? {};
  if (!prefix.length && !suffix.length) return variants;
  const endings = ["", ...suffix];
  const beginnings = ["", ...prefix];
  const answers = [target.answer, ...variants, ...(target.variants ?? [])];
  const withEdges = beginnings.flatMap(before => endings.flatMap(after =>
    before || after ? answers.map(answer => before + answer + after) : []
  ));
  return [...new Set([...variants, ...withEdges])];
}
