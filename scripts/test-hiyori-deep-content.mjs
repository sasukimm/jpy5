import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { chromium, webkit } from "playwright";
import { interviewAudioWindow, shadowAudioWindows } from "./hiyori-audio-windows.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const sandbox = createContext({ window: {} });
const load = path => runInContext(read(path), sandbox, { filename: path });
const ordinary = value => JSON.parse(JSON.stringify(value));
load("assets/hiyori-deck.js");
load("assets/hiyori-listening.js");
load("assets/ch16-data.js");
load("assets/grammar-study-16.js");

const { HiyoriDeck: deck, HiyoriListening: listening, JPY5GrammarStudy: study, JPY5_DATA: grammar } = sandbox.window;
const lesson17Sandbox = createContext({ window: {} });
for (const file of ["assets/ch17-data.js", "assets/grammar-study-17.js"]) runInContext(read(file), lesson17Sandbox, { filename: file });
const { JPY5GrammarStudy: study17, JPY5_DATA: grammar17 } = lesson17Sandbox.window;
const patterns17 = Object.fromEntries(grammar17.patterns.map(pattern => [pattern.id, pattern]));
const formation17 = study17.formation(patterns17.kotokara);
assert.match(formation17.normalize("NFKC"), /なA\+な\/である\+ことから.*N\+である\+ことから/u);
assert.match(study17.note(patterns17.kotokara), /静かなことから.*静かであることから/u);
for (const pattern of grammar17.patterns) {
  assert.deepEqual(Array.from(study17.examples(pattern), ([jp]) => jp), Array.from(pattern.examples, ([jp]) => jp));
}
assert.match(study17.examples(patterns17.karanaru)[0][1], /接獲中國方面新提出的請求.*最快.*二十人/u);
assert.match(study17.examples(patterns17.karanaru)[2][1], /中央政府機關消防廳.*地方政府轄下/u);
assert.match(study17.examples(patterns17.toshitewa)[0][1], /加工成本/u);
assert.match(study17.examples(patterns17.toshitewa)[1][1], /一般認為.*煙草煙霧.*密切關係/u);
assert.match(study17.examples(patterns17.kotokara)[0][1], /據說.*日語的「カボチャ」.*被認為.*柬埔寨/u);
assert.match(study17.examples(patterns17.zaruwoenai)[2][1], /今後恐怕也不得不/u);
const grammar14Sandbox = createContext({ window: {} });
for (const file of ["assets/ch14-data.js", "assets/grammar-study-14.js"]) {
  runInContext(read(file), grammar14Sandbox, { filename: file });
}
const { JPY5GrammarStudy: study14, JPY5_DATA: grammar14 } = grammar14Sandbox.window;
const definition = grammar14.patterns.find(pattern => pattern.id === "towa");
const formation14 = "Xとは、Yのことだ／Xとは、～という意味だ";
assert.equal(study14.formation(definition), formation14);
assert.match(definition.formation, /N＋とは＋ものだ/u);
assert.equal(study14.examples(definition), definition.examples);
for (const suffix of ["meaning", "formation", "source"]) {
  assert.equal(deck[14].cards.find(card => card.id === `quiz-towa-${suffix}`).formation, formation14);
}
const modelText = value => value.normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "");
const priorCards = ["meaning", "shadow", "transfer", "transfer-next", "transfer-applied"];
const firstListen = {
  13: ["listen-proverb", /歌って暮らせば/u],
  14: ["dialogue-comprehension", /恐ろしい話/u],
  15: ["dialogue-7", /お言葉に甘えて/u],
  16: ["dialogue-comprehension", /バスで行っとけば|くよくよ/u],
  17: ["visit-comprehension", /遠慮なくいただきます/u],
  18: ["dialogue-comprehension", /私こそ、ごめん/u],
  19: ["dialogue-comprehension", /舞台装置|ロボット/u],
  20: ["interview-first-question", /日本で相撲を/u],
};
const goals = { previous: [], scenarioAssessments: [], definitionAssessments: [] };

for (const lesson of [13, 14, 15, 16, 17, 18, 19, 20]) {
  const unit = deck[lesson];
  const card = id => unit.cards.find(item => item.id === id);
  assert.ok(priorCards.every(id => card(id)), "previously saved run can still resolve cards");
  assert.equal(unit.deep.length, 5);
  const [first, narrow, native, shadow, applied] = unit.deep.map(card);
  const [choice, quickListening, production] = unit.quick.map(card);
  const [quickListeningId, freshLanguage] = firstListen[lesson];
  assert.deepEqual([choice.kind, quickListening.kind, production.kind], ["choice", "listening", "transfer"]);
  assert.equal(quickListening.id, quickListeningId);
  assert.match(quickListening.transcript, freshLanguage);
  assert.doesNotMatch([choice.prompt, choice.context, ...choice.options, choice.explanation, ...choice.feedback].join(" "), freshLanguage);
  if (lesson !== 15) {
    assert.equal(quickListening.quickMeaning, true);
    assert.equal(quickListening.revealTranscript, true);
    assert.ok(quickListening.turns.length);
    assert.ok(quickListening.end - quickListening.start < 15);
    assert.equal(unit.cards.filter(card => card.quickMeaning).length, 1);
    assert.equal(quickListening.formsRequireHeard, true);
    assert.deepEqual(Array.from(quickListening.reviewFormOrder), [1, 0]);
    const followUp = quickListening.forms[0];
    assert.notEqual(followUp.prompt, quickListening.prompt);
    assert.notDeepEqual(Array.from(followUp.options), Array.from(quickListening.options));
    assert.equal(followUp.quickMeaning, true);
    assert.deepEqual([followUp.start, followUp.end, followUp.transcript], [quickListening.start, quickListening.end, quickListening.transcript]);
  } else {
    assert.equal(quickListening.quickMeaning, undefined);
    assert.equal(quickListening.id, "dialogue-7");
  }
  if (lesson === 13) {
    assert.match(first.forms[0].prompt, /最遲星期五/u);
    assert.match(first.forms[0].example, /金曜日までに/u);
  }
  assert.equal(first.id, "situation");
  assert.equal(Boolean(first.contextSpeaker), Boolean(first.context));
  const retry = first.retryRecall;
  assert.equal(retry.answer, first.answer);
  assert.equal(retry.options.length, first.options.length);
  assert.notEqual(retry.line, first.context);
  assert.equal(retry.version, [15, 18].includes(lesson) ? 3 : 2);
  assert.equal(retry.legacy.answer, retry.answer);
  if (lesson === 15) {
    assert.equal(retry.legacy.version, 2);
    assert.equal(retry.legacy.legacy.answer, retry.answer);
    assert.match(retry.options[0], /子ども.*演奏.*保護者.*楽器/u);
    assert.match(retry.options[2], /保護者.*演奏.*子ども.*楽器/u);
    assert.match(retry.explanation, /だけでなく.*だけじゃなく.*口語/u);
  }
  if (lesson === 18) {
    assert.equal(retry.legacy.version, 2);
    assert.equal(retry.legacy.legacy.answer, retry.answer);
    assert.equal(retry.legacy.line, "だって、＿＿んだもん。");
    assert.equal(retry.line, "＿＿。");
    assert.doesNotMatch(retry.cue, /だって|もん/u);
    assert.match(retry.options[retry.answer], /^だって、.*夜に雨が降る/u);
    assert.match(retry.options[0], /^折り畳み傘だって/u);
    assert.match(retry.options[1], /^天気予報だって/u);
    assert.match(retry.explanation, /句首.*理由.*名詞後面/u);
  }
  assert.notDeepEqual(ordinary(retry.legacy.options), ordinary(retry.options));
  assert.ok(native.preRevealGoal?.length >= 8, `Lesson ${lesson}: a full clip needs a safe pre-answer heading`);
  assert.equal(narrow.kind, "listening");
  assert.equal(native.kind, "listening");
  assert.equal(shadow.id, "shadow");
  assert.equal(applied.id, [15, 16, 17, 18, 20].includes(lesson) ? "transfer-synthesis" : "transfer-applied");
  assert.equal(native.context, undefined);
  assert.equal(native.hint, undefined);
  assert.equal(native.revealTranscript, true);
  assert.ok(native.options[native.answer]);
  assert.ok(native.options.every(choice => !native.prompt.includes(choice)));
  const guidedCard = [17, 20].includes(lesson) ? card("dialogue-comprehension") : native;
  assert.deepEqual([guidedCard.start, guidedCard.end], ordinary(listening.exerciseFor(lesson).range));
  assert.deepEqual(ordinary(guidedCard.turns.map(({ speaker, text }) => [speaker, text])), ordinary(listening.exerciseFor(lesson).transcript));
  if (lesson === 17) {
    assert.equal(native.id, "visit-comprehension");
    assert.deepEqual([native.start, native.end], [11.12, 25.18]);
    assert.match(native.transcript, /ご無沙汰しています。.*お久しぶりですね。.*皆さんでどうぞ。.*じゃ、遠慮なくいただきます。$/su);
    assert.doesNotMatch(native.transcript, /どうぞおかけください/u);
    assert.match(applied.example, /ご無沙汰しております.*家で焼いたクッキー.*ご家族の皆さんでどうぞ.*先生｜.*遠慮なくいただきます/su);
    assert.match(applied.forms[0].example, /久しぶり.*食べてね/su);
    assert.match(card("transfer-applied").example, /お休みのところ/u);
  }
  if (lesson === 16) {
    for (const task of [applied, ...applied.forms]) {
      assert.match(task.example, /ところで?し?た|ところだった/u);
      assert.match(task.example, /\n.+｜.*(?:よかった|不幸中の幸い)/u);
    }
  }
  if (lesson === 18) assert.match(applied.example, /ごめん。\n私｜.*私こそごめん/u);
  for (const drill of unit.cards) {
    if (drill.kind === "listening" && drill.options && /^dialogue-\d+$/u.test(drill.id)) {
      assert.equal(drill.feedback.length, drill.options.length);
      assert.equal(drill.feedback[drill.answer], "");
      assert.equal(new Set(drill.feedback.filter(Boolean)).size, drill.options.length - 1);
    }
    const revised = listening.shortRangeFor(lesson, Number(drill.id.replace(/^dialogue-/, "")));
    if (revised) assert.deepEqual({ start: drill.start, end: drill.end }, ordinary(revised), `Lesson ${lesson} ${drill.id} shared replay window`);
  }
  const { start, end, text } = shadowAudioWindows[lesson];
  assert.equal(shadow.shadowSentence, true);
  assert.deepEqual([shadow.start, shadow.end, shadow.transcript], [start, end, text]);
  assert.match(shadow.transcript, /[。？]$/u);
  assert.ok(shadow.end - shadow.start > 2, `Lesson ${lesson} models a full utterance`);
  assert.doesNotMatch(unit.target + unit.deepGoal + unit.goal, /かわいそう|ご無沙汰|お口に合う|私こそ|伺いたい|いいことがいっぱい/u);
  if (lesson === 15) {
    assert.deepEqual([shadow.start, shadow.end], [140.80, 144.80]);
    assert.equal(shadow.transcript, "あ、課長、お言葉に甘えて、聞かせていただきましょうよ。");
    assert.equal(unit.target, "～だけじゃなく、～も");
  }
  if (lesson === 20) {
    assert.equal(native.id, "interview-first-question");
    assert.equal(native.listeningKind, "dialogue");
    assert.equal(guidedCard.listeningKind, "single-speaker");
    assert.deepEqual([native.start, native.end], [28.88, 38.28]);
    assert.deepEqual({ start: native.start, end: native.end }, interviewAudioWindow);
    assert.deepEqual([shadow.start, shadow.end], [31.74, 38.28]);
    assert.equal(native.turns.length, 2);
    assert.equal(native.turns[0].text, "光栄です。よろしくお願いします。");
    assert.equal(native.turns[1].text, shadow.transcript);
    assert.match(native.options[native.answer], /欣然同意.*甚麼選擇在日本/u);
    assert.match(native.explanation, /光栄です.*伺いたいんですが/u);
    assert.match(card("transfer-applied").example, /伺ってもよろしいでしょうか/u);
    assert.equal(applied.twoRoles, true);
    assert.match(applied.example, /職人｜ええ、私でよければ。\n記者｜.*機械式の時計.*きっかけ.*いただけますか/u);
    assert.match(applied.prompt, /同意.*再回到訪問者.*為甚麼/u);
    assert.deepEqual(Array.from(applied.audit, check => check.kind ?? "meaning"), ["meaning", "meaning", "grammar", "register"]);
    assert(applied.cues.every(({ pattern }) => new RegExp(pattern, "u").test(applied.example)));
    assert(!new RegExp(applied.cues[3].pattern, "u").test(card("transfer-applied").example), "Permission alone is not the first interview question");
  }
  if (lesson === 15 || lesson === 18) assert.equal(native.roleCue, listening.exerciseFor(lesson).roleCue);
  assert.equal(applied.forms.length, 2);
  const samples = [shadow.example, applied.example, ...applied.forms.map(form => form.example)];
  assert.equal(new Set(samples.map(modelText)).size, 4, `Lesson ${lesson} must have three new contexts beyond the shadow model`);
  for (const task of [applied, ...applied.forms]) {
    assert.ok(task.criteria.length >= 2);
    assert.ok(task.reviewScenario);
    assert.ok(task.speechGuide.check && task.speechGuide.contrast);
  }
  for (const item of unit.cards.filter(item => item.contextVersion)) {
    const group = item.assessmentVersion === 1 ? goals.scenarioAssessments
      : item.assessmentVersion === 2 ? goals.definitionAssessments : goals.previous;
    group.push(item.reviewGoal);
  }
}

const cards15 = deck[15].cards;
const regularInvitation = cards15.find(card => card.id === "dialogue-7");
assert.equal(regularInvitation.options.length, 4);
assert.equal(regularInvitation.options[regularInvitation.answer], regularInvitation.transcript);
assert.equal(regularInvitation.formsRequireHeard, true);
assert.deepEqual(ordinary(regularInvitation.reviewFormOrder), [3, 1, 2]);
assert.equal(regularInvitation.forms.length, 3);
const [borrowBook, acceptLift, invitationListening] = regularInvitation.forms;
assert.match(borrowBook.example, /お言葉に甘えて、金曜日までお借りします/u);
assert.match(acceptLift.example, /お言葉に甘えて、駅までお願/u);
assert.equal(invitationListening.kind, "listening");
assert.deepEqual([invitationListening.start, invitationListening.end], [134.88, 144.80]);
assert.deepEqual(ordinary(invitationListening.turns), [
  { speaker: "イルワン", text: "いらっしゃいませんか。ご招待いたしますよ。" },
  { speaker: "ミラー", text: "え？ よろしいんですか。" },
  { speaker: "ミラー", text: "課長、お言葉に甘えて、聞かせていただきましょうよ。" },
]);
assert.equal(invitationListening.options[invitationListening.answer], "提議與課長一起領情去聽。");
assert.equal(invitationListening.preRevealGoal, "聽清米勒對課長說話的用意");
assert.doesNotMatch(invitationListening.preRevealGoal, /領情|提議/u);
assert.match(invitationListening.readingPrompt, /^讀會話/u);
assert.match(invitationListening.explanation, /お言葉に甘えて.*聞かせていただきましょうよ/u);
const invitationContrast = cards15.find(card => card.id === deck[15].objectiveFollowUp);
assert.equal(invitationContrast.kind, "choice");
assert.equal(invitationContrast.newMaterial, true);
assert.match(invitationContrast.options[invitationContrast.answer], /お言葉に甘えて、私は伺います/u);
assert.equal(invitationContrast.feedback.filter(Boolean).length, 3);
const final15 = cards15.find(card => card.id === "transfer-synthesis");
for (const task of [final15, ...final15.forms]) {
  assert.match(task.prompt, /不只……也……/u);
  assert.match(task.example, /だけ(?:じゃ|で(?:は)?)なく.*も.*\n.+｜.*お言葉に甘えて/u);
}
assert.match(final15.forms[0].example, /できるよ.*一緒に行かない.*\n友人B｜.*迎えに来てもらおうかな/u);
const marketRole = cards15.find(card => card.id === "transfer-dialogue");
assert.match(marketRole.example, /主催者｜[^\n]+\nお客さん｜/u);
assert.match(marketRole.prompt, /不只……也……/u);
assert.equal(marketRole.audit.length, 4);
assert.equal(goals.previous.length, 37);
assert.equal(new Set(goals.previous).size, 37);
assert.equal(goals.scenarioAssessments.length, 82);
assert.equal(new Set(goals.scenarioAssessments).size, 82);
assert.equal(goals.definitionAssessments.length, 57);
assert.equal(new Set(goals.definitionAssessments).size, 57);
const allGoals = Object.values(goals).flat();
assert.equal(new Set(allGoals).size, 176);
assert.ok(allGoals.every(goal => goal.length >= 8 && !/辨析文法用法|[ぁ-んァ-ヶ]/u.test(goal)));
assert.ok(goals.scenarioAssessments.every(goal => goal.length <= 16), "new practice headlines must stay compact on mobile");

const market = cards15.find(card => card.id === "transfer");
assert.match(market.repairs[0].before, /もあるよ/u);
assert.match(market.repairs[0].after, /もできるよ/u);
assert.doesNotMatch(market.repairs[0].after, /できます/u);
assert.match(marketRole.repairs[0].after, /もできます/u);
assert.ok(market.forms.every(form => !form.repairs), "A library or photography task does not inherit the market repairs");
assert.match(market.prompt, /遊客角度/u);
assert.match(market.example, /お菓子が買える/u);
assert.equal(market.alternativeExample.example, "お菓子が買えるだけじゃなくて、自分で器も作れるよ。");
assert.match(market.alternativeExample.note, /「売る」.*攤檔.*遊客視角/u);
const goodMeaning = "おやつが買えるし、自分で焼き物も作れるんだよ";
assert.deepEqual(Array.from(market.cues, ({ pattern }) => new RegExp(pattern, "u").test(goodMeaning)), [true, true, false]);
assert.equal(market.audit[2].kind, "grammar");
assert.equal(market.audit[3].kind, "register");
const politeModels = [
  "生け花の展示をご覧いただけるだけでなく、花束もお作りいただけます。",
  "当ホテルでは朝食だけでなく、夜には駅までの無料送迎バスもございます。",
];
const situationForms = cards15.find(card => card.id === "situation").forms;
assert.match(situationForms[0].alternativeExample.example, /ご覧いただける.*お楽しみいただけます/u);
for (const [index, draft] of politeModels.entries()) {
  const form = situationForms[index];
  assert.ok(form.cues.every(cue => new RegExp(cue.pattern, "u").test(draft)), form.title);
  assert.equal(form.audit[2].kind, "grammar");
  assert.equal(form.audit[3].kind, "register");
}
const photographer = market.forms[1].cues.find(cue => cue.label === "能和攝影師交談");
const substitution = text => !new RegExp(photographer.pattern, "u").test(text) && new RegExp(photographer.substitution.pattern, "u").test(text);
assert.equal(substitution("写真が見られるだけじゃなく、カメラも買えますよ。"), true);
assert.equal(substitution("写真も見られます。カメラも買えますし、撮影した方に質問することもできます。"), false);
assert.equal(substitution("写真が見られます。カメラも買えますか？"), false);
assert.equal(substitution("写真が見られます。カメラは買えません。"), false);
const interview = deck[20].cards.find(card => card.id === "transfer");
const abrupt = "まず、伺いたいんですが、なぜ日本で陶芸を学ぼうと思ったんだ？";
assert.ok(interview.cues.every(({ pattern }) => new RegExp(pattern, "u").test(abrupt)));
assert.match(abrupt, new RegExp(interview.registerCaution, "u"));
assert.doesNotMatch(interview.example, new RegExp(interview.registerCaution, "u"));
assert.match(interview.speechGuide.contrast, /と思ったんだ.*と思われたのですか/u);

const tokoro = grammar.patterns.find(pattern => pattern.id === "tokorodatta");
const targetIndex = tokoro.examples.findIndex(([jp]) => jp.includes("注意していただかなければ"));
const revisedChinese = "多得你提醒，唔係我就唔記得喇。";
assert.match(tokoro.examples[targetIndex][1], /若你不提醒/u);
assert.deepEqual(ordinary(study.examples(tokoro)[targetIndex]), [tokoro.examples[targetIndex][0], revisedChinese]);
assert.equal(study.examples(tokoro).length, tokoro.examples.length);
const caused = grammar.patterns.find(pattern => pattern.id === "niyotte");
assert.match(caused.contrast, /本課扱的是原因用法/u);
assert.match(study.renderComparison(caused), /今課學的是原因用法/u);
console.log("PASS eight deep sequences, whole utterance shadows, distinct L20 interview and criteria, 24 scenario forms, 37 prior and 139 assessment goals, and separated diagnostics");

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  cwd: root, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", chunk => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
    if (url) resolve(url[0]);
  });
  server.on("error", reject);
  server.once("exit", code => reject(new Error("Practice server exited: " + code)));
});

const action = (page, name) => page.locator(`#hy-practice [data-hy-action="${name}"]`);
const japanese = "ロボット作りの経験を舞台装置作りに生かせたらいいなと思います。";

async function browserCheck(engine) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 }, serviceWorkers: "block", reducedMotion: "reduce" });
    await context.route(/^https:\/\//, route => route.abort());
    // The release inventory is generated separately. Serve this new local script in this fixture.
    await context.route(base + "/assets/grammar-study-14.js", route => route.fulfill({
      contentType: "text/javascript", body: read("assets/grammar-study-14.js"),
    }));
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const title = page.locator("#hy-practice-title");
    const closePractice = async () => {
      await action(page, "close").first().click();
      await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
    };
    const openReview = (lesson, id, form = 0) => page.evaluate(({ lesson, id, form }) => {
      localStorage.setItem(`jpy5.chapter${lesson}.hiyori.activeRun`, JSON.stringify({
        review: { lesson, mode: "review", index: 0, entries: [{ id, form }] },
      }));
      window.HiyoriPractice.start({ lesson, mode: "review" });
    }, { lesson, id, form });
    await page.goto(base + "/chapter-16-notes.html");
    const grammarCard = id => page.locator(`.note-card[data-grammar-id="${id}"]`);
    assert.match(await grammarCard("niyotte").locator(".contrast-note").textContent(), /今課學的是原因用法/u);
    assert.match(await grammarCard("tokorodatta").locator(".examples-list").textContent(), new RegExp(revisedChinese, "u"));
    assert.doesNotMatch(await grammarCard("tokorodatta").textContent(), /若你不提醒/u);

    await page.goto(base + "/chapter-16-flashcards.html");
    const jumpTo = async position => {
      await page.locator("[data-card-settings]").click();
      const settings = page.locator("#book-card-settings");
      await settings.locator("#card-jump").fill(String(position));
      await settings.locator("#card-jump").press("Tab");
      await settings.getByRole("button", { name: "完成" }).click();
    };
    await jumpTo(grammar.patterns.indexOf(caused) + 1);
    await page.locator("#flashcard").click();
    assert.match(await page.locator("#card-back").textContent(), /今課學的是原因用法/u);
    await page.locator('[data-deck="examples"]').click();
    const position = grammar.patterns.slice(0, grammar.patterns.indexOf(tokoro)).reduce((total, pattern) => total + pattern.examples.length, 0) + targetIndex + 1;
    await jumpTo(position);
    await page.locator("#flashcard").click();
    assert.match(await page.locator("#card-back").textContent(), new RegExp(revisedChinese, "u"));

    await page.goto(base + "/chapter-14-notes.html");
    const definitions = page.locator('[data-note-pattern="towa"]');
    assert.equal(await definitions.locator(".formation").evaluate(node => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll("rt").forEach(reading => reading.remove());
      return copy.textContent.replace(/\s+/gu, "");
    }), formation14);
    assert.match(await definitions.locator(".usage-note").textContent(), /實際|所指嘅事物/u);
    await page.goto(base + "/chapter-14-flashcards.html");
    await jumpTo(grammar14.patterns.indexOf(definition) + 1);
    await page.locator("#flashcard").click();
    assert.equal(await page.locator("#card-back .formation").evaluate(node => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll("rt").forEach(reading => reading.remove());
      return copy.textContent.replace(/\s+/gu, "");
    }), formation14);

    await page.goto(base + "/chapter-17-notes.html");
    await grammarCard("kotokara").waitFor();
    const textWithoutRuby = node => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll("rt, rp").forEach(reading => reading.remove());
      return copy.textContent.replace(/\s+/gu, "").normalize("NFKC");
    };
    assert.equal(await grammarCard("kotokara").locator(".formation").evaluate(textWithoutRuby), formation17.normalize("NFKC"));
    assert.equal(await grammarCard("kotokara").locator("[data-grammar-study-references] a").count(), 2);
    assert.match(await grammarCard("karanaru").locator(".example-zh").first().textContent(), /接獲中國方面新提出的請求/u);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await page.goto(base + "/chapter-17-flashcards.html");
    await jumpTo(grammar17.patterns.indexOf(patterns17.kotokara) + 1);
    await page.locator("#flashcard").click();
    assert.equal(await page.locator("#card-back .formation").evaluate(textWithoutRuby), formation17.normalize("NFKC"));
    await page.locator('[data-deck="examples"]').click();
    await jumpTo(1);
    await page.locator("#flashcard").click();
    assert.match(await page.locator("#card-back").textContent(), /接獲中國方面新提出的請求/u);

    await page.goto(base);
    await page.waitForFunction(() => window.HiyoriPractice);
    for (const [lesson, [id, freshLanguage]] of Object.entries(firstListen)) {
      await page.evaluate(lesson => window.HiyoriPractice.start({ lesson: Number(lesson), mode: "quick" }), lesson);
      const active = await page.evaluate(lesson =>
        JSON.parse(localStorage.getItem(`jpy5.chapter${lesson}.hiyori.activeRun`)).quick.entries.map(entry => entry.id), lesson);
      assert.deepEqual(active, Array.from(deck[lesson].quick), `Fresh lesson ${lesson} keeps three tasks including ${id}`);
      assert.doesNotMatch(await page.locator("#hy-practice").textContent(), freshLanguage);
      await action(page, "skip").click();
      assert.doesNotMatch(await page.locator("#hy-practice").textContent(), freshLanguage);
      assert.equal(await page.locator(".hy-practice-turns").count(), 0);
      if (Number(lesson) !== 15) assert.equal(await action(page, "reveal").isEnabled(), false);
      await closePractice();
      await page.evaluate(lesson => localStorage.removeItem(`jpy5.chapter${lesson}.hiyori.activeRun`), lesson);
    }
    await page.evaluate(() => window.HiyoriPractice.start({ lesson: 19, mode: "deep" }));
    await action(page, "skip").click();
    await action(page, "skip").click();
    assert.match(await page.locator("#hy-practice-title").textContent(), /未來工作/u);
    assert.doesNotMatch(await page.locator("#hy-practice").textContent(), /舞台装置作り/u);
    assert.equal(await action(page, "reveal").isEnabled(), false);
    await action(page, "play").click();
    await page.waitForFunction(() => document.querySelector("#hy-practice audio").error ||
      !document.querySelector('#hy-practice [data-hy-action="reveal"]').disabled);
    const mediaError = await page.locator("#hy-practice audio").evaluate(element => element.error?.code ?? 0);
    if (mediaError) {
      assert.equal(engine.name(), "webkit");
      assert.equal(mediaError, 4, "Windows WebKit lacks native MP3 support");
      assert.equal(await action(page, "reveal").isEnabled(), false);
      await action(page, "text").click();
      assert.ok((await page.locator(".hy-practice-turns").textContent()).includes(japanese));
    }
    await action(page, "reveal").click();
    if (!mediaError) assert.doesNotMatch(await page.locator("#hy-practice").textContent(), /舞台装置作り/u);
    await page.locator('#hy-practice [data-hy-option="1"]').click();
    assert.ok((await page.locator("#hy-practice").textContent()).includes(japanese));
    assert.match(await page.locator("[data-hy-feedback]").textContent(), /希望/u);
    if (mediaError) assert.match(await page.locator("[data-hy-feedback]").textContent(), /文字答案.*補聽/u);
    console.log(`PASS ${engine.name()} 320px L16 corrected displays and L19 ${mediaError ? "reading fallback after native MP3 error" : "verified native listening"}`);
    await closePractice();

    await page.evaluate(() => window.HiyoriPractice.start({ lesson: 17, mode: "deep" }));
    await action(page, "skip").click();
    await action(page, "skip").click();
    assert.match(await title.textContent(), /手信/u);
    assert.match(await page.locator(".hy-practice-role-cue").textContent(), /桑托斯.*米蘭達/u);
    assert.equal(await page.locator(".hy-practice-turns").count(), 0);
    assert.equal(await action(page, "reveal").isEnabled(), false);
    if (mediaError) await action(page, "text").click();
    else {
      await page.locator(".hy-practice select").selectOption("2");
      await action(page, "play").click();
      await page.waitForFunction(() => {
        const player = document.querySelector("#hy-practice audio");
        return !player.paused && !player.seeking && player.currentTime >= 11.12 && player.currentTime < 12.12;
      });
    }
    await action(page, "reveal").click();
    await page.locator('#hy-practice [data-hy-option="1"]').click();
    assert.match(await page.locator("[data-hy-feedback]").textContent(), /遠慮なくいただきます/u);
    if (!mediaError) {
      const end = await page.locator("#hy-practice audio").evaluate(player => player.currentTime);
      assert.ok(Math.abs(end - 25.18) < .08);
    }
    await closePractice();

    await page.evaluate(() => window.HiyoriPractice.start({ lesson: 20, mode: "deep" }));
    await action(page, "skip").click();
    await action(page, "skip").click();
    assert.equal(await title.textContent(), deck[20].cards.find(card => card.id === "interview-first-question").prompt);
    assert.equal(await page.locator(".hy-practice-turns").count(), 0);
    assert.doesNotMatch(await page.locator("#hy-practice").textContent(), /伺いたいんですが/u);
    await action(page, "text").click();
    assert.equal(await page.locator(".hy-practice-turns dt").count(), 2);
    assert.match(await page.locator(".hy-practice-turns dd").last().textContent(), /相撲を取ろうと思われたのですか。/u);
    await action(page, "reveal").click();
    await page.locator('#hy-practice [data-hy-option="1"]').click();
    assert.match(await page.locator("[data-hy-feedback]").textContent(), /欣然接受/u);
    await closePractice();

    await openReview(15, "dialogue-7", 3);
    assert.match(await title.textContent(), /向課長說話/u);
    assert.equal(await action(page, "reveal").isEnabled(), false);
    await action(page, "text").click();
    assert.match(await page.locator(".hy-practice-turns").textContent(), /聞かせていただきましょうよ/u);
    await action(page, "reveal").click();
    await page.locator('#hy-practice [data-hy-option="1"]').click();
    assert.match(await page.locator("[data-hy-feedback]").textContent(), /文字答案.*補聽/u);
    await closePractice();

    for (const [answer, feedback] of [[1, /兩個人都答應了/u], [2, /只確認自己的答覆/u]]) {
      await openReview(15, invitationContrast.id);
      assert.match(await title.textContent(), /裝訂示範/u);
      if (await action(page, "reveal").count()) await action(page, "reveal").click();
      assert.equal(await page.locator("#hy-practice [data-hy-option]").count(), 4);
      await page.locator(`#hy-practice [data-hy-option="${answer}"]`).click();
      assert.match(await page.locator("[data-hy-feedback]").textContent(), feedback);
      await closePractice();
    }
    const invitationRecords = await page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.v1")).cards);
    assert.equal(invitationRecords["dialogue-7"].result, "read", "The contrast does not rewrite the listening record");
    assert.equal(invitationRecords["invitation-contrast"].result, "correct");

    const drafts = politeModels.map((draft, index) => ({ lesson: 15, id: "situation", form: index + 1, draft }));
    for (const [id, form, alternate] of [
      ["transfer", 0, market.alternativeExample], ["situation", 1, situationForms[0].alternativeExample],
    ]) {
      await openReview(15, id, form);
      await page.locator("[data-hy-draft]").fill(alternate.example);
      await action(page, "reveal").click();
      assert.equal(await page.locator('[data-hy-cue-missing], [data-hy-audit-resolution]').count(), 0);
      const audience = page.locator("[data-hy-audit-advice]");
      await audience.locator("summary").click();
      assert.deepEqual(await audience.locator("dd:visible").allTextContents(), id === "transfer"
        ? ["器を作ることもできるよ。", "器を作ることもできます。"]
        : ["花束を作ることもできるよ。", "花束を作ることもできます。"]);
      await audience.locator("summary").click();
      assert.equal(await page.locator("[data-hy-alternative-example]").count(), 0);
      await action(page, "show-example").click();
      const fullExample = page.locator(".hy-practice-expanded-example > summary");
      if (await fullExample.count()) await fullExample.click();
      const comparison = page.locator("[data-hy-alternative-example]");
      await comparison.locator("summary").click();
      assert.equal(await comparison.locator('[lang="ja"]').textContent(), alternate.example);
      if (id === "transfer") {
        const repairs = page.locator(".hy-practice-repairs");
        await repairs.locator("summary").click();
        assert.match(await repairs.textContent(), /陶芸教室もあるよ.*作ることもできるよ/su);
        assert.doesNotMatch(await repairs.textContent(), /できます/u);
      }
      await closePractice();
    }
    for (const lesson of [13, 14, 15, 16, 17, 18, 19, 20]) {
      const { id, example, forms } = deck[lesson].cards.find(card => card.id === deck[lesson].deep.at(-1));
      for (const [form, draft] of [example, ...forms.map(entry => entry.example)].entries()) {
        drafts.push({ lesson, id, form, draft });
      }
    }
    for (const { lesson, id, form, draft } of drafts) {
      await openReview(lesson, id, form);
      await page.locator("[data-hy-draft]").fill(draft);
      await action(page, "reveal").click();
      const flags = page.locator('[data-hy-cue-missing], [data-hy-audit-resolution], [data-hy-polarity], [data-hy-register], [data-hy-verb-form]');
      assert.equal(await flags.count(), 0, `Lesson ${lesson} ${id} form ${form}: ${await flags.allTextContents()}`);
      await closePractice();
    }
    console.log(`PASS ${engine.name()} L17 conversation, L15 alternate text mode, and ${drafts.length} clean model drafts`);
  } finally {
    await browser.close();
  }
}

try {
  for (const engine of [chromium, webkit]) await browserCheck(engine);
} finally {
  server.kill();
}

