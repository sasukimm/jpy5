import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// A few fluent phrases run together. The textbook blank remains an answer,
// and learners may include the adjacent words heard in the playback range.
const spokenEdges = {
  17: {
    3: { prefix: ["今日は", "きょうは"] },
    4: { suffix: ["が"] },
    6: { prefix: ["もう"], suffix: ["だね"] },
    9: { suffix: ["も"] },
  },
  18: {
    4: { prefix: ["なんだ"] },
    6: {},
    10: { suffix: ["よ"] },
  },
  19: {
    6: { prefix: ["の", "ロボット作りの", "ロボットづくりの", "ろぼっとづくりの"] },
  },
  20: {
    1: { prefix: ["本日は", "ほんじつは"] },
    2: { prefix: ["を", "臥牙丸関を", "ががまる関を", "ががまるぜきを"] },
    7: {},
  },
};

const window = {};
const source = new URL("../assets/hiyori-listening.js", import.meta.url);
runInNewContext(readFileSync(source, "utf8"), { window });

// Full utterances checked against the local recording, separate from the
// original short-answer windows. The key is the lesson number.
export const shadowAudioWindows = {
  13: { start: 64.60, end: 69.60, text: "つまり、歌って暮らせば、いいことがいっぱいあるってことです。" },
  14: { start: 144.65, end: 147.42, text: "かわいそう。それで？" },
  15: { start: 140.80, end: 144.80, text: "あ、課長、お言葉に甘えて、聞かせていただきましょうよ。" },
  16: { start: 62.68, end: 66.28, text: "大けがをしなかっただけでも不幸中の幸いだよ。" },
  17: { start: 17.85, end: 21.15, text: "お口に合うかどうか分かりませんが、皆さんでどうぞ。" },
  18: { start: 116.50, end: 118.76, text: "私こそ、ごめん。" },
  19: { start: 147.42, end: 152.24, text: "ロボット作りの経験を舞台装置作りに生かせたらいいなと思います。" },
  20: { start: 31.74, end: 38.28, text: "まず、伺いたいんですが、グルジアの方が、なぜ、日本で相撲を取ろうと思われたのですか。" },
};

export const interviewAudioWindow = { start: 28.88, end: shadowAudioWindows[20].end };

export const practiceAudioWindows = Object.fromEntries(Object.entries(spokenEdges).map(([lesson, targets]) => [lesson,
  Object.fromEntries(Object.entries(targets).map(([id, affixes]) => {
    const range = window.HiyoriListening.shortRangeFor(lesson, id);
    assert.ok(range, `Lesson ${lesson}, listening target ${id} is missing its verified playback window`);
    return [id, { ...range, ...affixes }];
  })),
]));

