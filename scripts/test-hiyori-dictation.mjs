import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { dictationVariants, textbookDictationVariants } from "./hiyori-dictation.mjs";

// Full kana, one changed reading/wording, and optional mixed or alternate spelling.
const examples = {
  17: [
    ["ごぶさたしています", "ごぶさたいたします", "御無沙汰しています"],
    ["おくちにあうかどうかわかりませんが", "お口に会うかどうか分かりませんが", "お口にあうかどうかわかりませんが"],
    ["おやすみのところ", "おやすみのところで", "おやすみの所"],
    ["なんのおかまいもできません", "なにのおかまいもできません", "なんのお構いも出来ません"],
    ["おとうさんのおともだち", "おとうさんのおともだちです", "お父さんのお友だち"],
    ["おにいちゃん", "おねえちゃん"],
    ["あのね", "あのさ"],
    ["おとうさんがおになの", "おとうさんはおになの", "おとうさんが鬼なの"],
    ["おじさん", "叔父さん", "小父さん"],
  ],
  18: [
    ["しょっちゅうなにかさがしてるね", "しょっちゅう何か探しているね", "しょっちゅう何か探してるね", "しょっちゅうなにか捜してるね"],
    ["ちょっとしょっき、おおすぎるんじゃないの", "ちょっと食器、少なすぎるんじゃないの", "ちょっとしょっき、多過ぎるんじゃないの"],
    ["だって", "だつて"],
    ["もの", "もん"],
    ["だいたいしょっきだけじゃなくて", "だいたいしょっきだけじゃない", "大体しょっきだけじゃなくて"],
    ["なんだよ", "なにだよ"],
    ["あなたこそ", "あなたも", "貴方こそ"],
    ["いったいなんなの", "いったいなんだよ", "一体なんなの"],
    ["おたがいさまなんじゃない", "おたがいさまじゃない", "おたがい様なんじゃない"],
    ["だいたいきみはせいりがへたなんだ", "だいたいきみはせいりがへたです", "大体きみは整理がへたなんだ"],
    ["そんなにいわなくたっていいじゃない", "そんなに言わなくてもいいじゃない", "そんなにいわなくたって良いじゃない"],
    ["ごめん、ちょっといいすぎたみたい", "ごめん、ちょっと言いすぎてみたい", "御免、ちょっと言いすぎたみたい"],
    ["わたしこそ、ごめん", "わたしも、ごめん", "私こそ、御免"],
  ],
  19: [
    ["まず、ぶちょうのあいさつから。どうぞ", "まず、ぶちょうのあいさつです。どうぞ", "先ず、部長のあいさつから。どうぞ"],
    ["ひとことおねがいします", "ひとことおねがいしますか", "ひと言おねがいします"],
    ["ありきたりのじこしょうかいではなく", "ありきたりの自己紹介じゃなく", "有り来たりの自己しょうかいではなく"],
    ["こちらからとけいまわりに", "こちらから時計周りに", "こちらから時計まわりに"],
    ["ちょっとじまんばなしになりますが", "ちょっと自慢話になるけど", "ちょっと自慢ばなしになりますが"],
    ["けいけんを", "けいけんお"],
    ["いかせたらいいなとおもいます", "生かせたらいいと思います", "活かせたら良いなとおもいます"],
    ["いわゆるぼーるひろいです", "いわゆるボール拾いでした", "所謂ボールひろいです"],
  ],
  20: [
    ["おいそがしいところ、おじかんをいただき、ありがとうございます", "お忙しいところ、お時間をいただき、ありがとうございました", "お忙しい所、おじかんを頂き、有難うございます"],
    ["ごしょうかいさせていただきたいとおもってまいりました", "ご紹介させていただきたいと思って来ました", "御紹介させて頂きたいとおもって参りました"],
    ["まず、うかがいたいんですが", "まず、窺いたいんですが", "先ず、うかがいたいんですが"],
    ["ああ、そうだったんですか", "ああ、そうですか", "あー、そうだったんですか"],
    ["どんなにたいへんだったことかとおもいます", "どんなにたいへんだったかとおもいます", "どんなに大変だった事かとおもいます"],
    ["ごかつやくをきたいしています", "ご活躍を期待しております", "御活躍をきたいしています"],
    ["きょうはきちょうなおじかんとたのしいおはなしをありがとうございました", "こんにちは貴重なお時間と楽しいお話をありがとうございました", "きょうは貴重なおじかんと楽しいおはなしを有り難うございました"],
  ],
};

function readBrowserScript(path) {
  const window = {};
  runInNewContext(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), { window });
  return window;
}

const { HiyoriDeck } = readBrowserScript("assets/hiyori-deck.js");
const { HiyoriDictation } = readBrowserScript("assets/hiyori-dictation.js");
let textbookCount = 0;
let practiceCount = 0;
for (const [lesson, deck] of Object.entries(HiyoriDeck)) {
  const typedCards = deck.cards.filter(card => card.kind === "listening" && !card.options);
  if (!examples[lesson]) {
    assert.equal(typedCards.length, 0, `Add dictation fixtures for lesson ${lesson}`);
    continue;
  }
  const { JPY5_CONVERSATION } = readBrowserScript(`assets/ch${lesson}-conversation-data.js`);
  const targets = JPY5_CONVERSATION.listeningTargets;
  assert.equal(targets.length, examples[lesson].length, `Missing textbook fixtures for lesson ${lesson}`);
  const typedIds = new Set(typedCards.map(card => card.id));
  for (const target of targets) {
    const { id, answer } = target;
    const label = `Lesson ${lesson}, target ${id}`;
    const [kana, changed, ...alternates] = examples[lesson][id - 1];
    const variants = dictationVariants(lesson, id, answer);
    const textbook = Array.from(HiyoriDictation[lesson][id]);
    assert.deepEqual(textbook, textbookDictationVariants(lesson, target), `${label} textbook variants`);
    assert.ok(variants.every(variant => textbook.includes(variant)), `${label} retains core variants`);
    assert.ok(!textbook.includes(changed), `${label} textbook replay accepted changed wording`);
    assert.ok(!variants.includes(answer), `${label} duplicates the official answer`);
    assert.equal(new Set(variants).size, variants.length, `${label} has duplicate variants`);
    const valid = new Set([answer, ...variants, ...(target.variants || [])]);
    for (const form of [kana, ...alternates]) {
      assert.ok(valid.has(form), `${label} rejected ${form}`);
    }
    assert.ok(!valid.has(changed), `${label} accepted ${changed}`);
    textbookCount += 1;

    const practice = typedCards.find(card => card.id === `dialogue-${id}`);
    if (practice) {
      assert.equal(practice.answer, answer, `${label} changed the official answer`);
      assert.equal(practice.transcript, answer, `${label} changed the transcript`);
      assert.deepEqual(new Set([practice.answer, ...(practice.variants || [])]), valid, `${label} practice variants`);
      typedIds.delete(practice.id);
      practiceCount += 1;
    }
  }
  assert.equal(typedIds.size, 0, `Missing practice fixtures for lesson ${lesson}`);
}

assert.equal(textbookCount, 37);
assert.equal(practiceCount, 33);
assert.ok(HiyoriDictation[17][4].includes("何のおかまいもできませんが"));
assert.ok(HiyoriDictation[17][6].includes("もうお兄ちゃんだね"));
assert.ok(HiyoriDictation[17][9].includes("おじさんも"));
assert.ok(HiyoriDictation[18][4].includes("なんだもの"));
assert.ok(HiyoriDictation[19][6].includes("ロボット作りの経験を"));
assert.ok(HiyoriDictation[20][2].includes("臥牙丸関をご紹介させていただきたいと思って参りました"));
console.log(`Checked kana, spelling and rejected answers for ${textbookCount} textbook prompts and ${practiceCount} Hiyori cards.`);
