import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { dialogues, flowerFairEndings, flowerFairRegister, lessons, newQuickChoice, productionCues, productionRepairs, recall, shadowModels, shadowTextPractice, situationRetry, speechGuidance, textClues, variations } from "./hiyori-practice-content.mjs";
import { dictationVariants } from "./hiyori-dictation.mjs";
import { assessmentGoals } from "./hiyori-assessment-goals.mjs";
import { listeningChoiceFeedback } from "./hiyori-listening-feedback.mjs";
import { interviewAudioWindow, practiceAudioWindows, shadowAudioWindows } from "./hiyori-audio-windows.mjs";
import { deepSynthesis, deepTransfer, firstQuestionListening, invitationContrast, invitationFollowUps, invitationListening, pragmaticListening, quickListeningFollowUps, visitListening } from "./hiyori-deep-content.mjs";

const root = new URL("../", import.meta.url);
const packageFile = "assets/hiyori-deck.js";
const read = path => readFileSync(new URL(path, root), "utf8");

function pragmaticExcerpt(task, { start, end, turns, roleCue, href }) {
  const dialogue = new Set(turns.map(({ speaker }) => speaker)).size > 1;
  return {
    kind: "listening", listeningKind: dialogue ? "dialogue" : "single-speaker",
    heading: dialogue ? "聽會話片段" : "聽說話片段", title: task.title,
    prompt: task.question, readingPrompt: (dialogue ? "讀會話。" : "讀這段說話。") + task.question,
    options: task.options, answer: task.answer,
    transcript: turns.map(turn => turn.speaker + "｜" + turn.text).join("\n"), turns,
    revealTranscript: true, start, end, explanation: task.feedback[task.answer], roleCue,
    feedback: task.feedback.map((message, index) => index === task.answer ? "" : message),
    reviewGoal: task.reviewGoal, reviewScenario: task.reviewScenario, href,
  };
}

const comprehension = {
  13: ["說話者在這句話做了甚麼？", ["換句話重述諺語的意思", "轉到另一件事", "否定剛才聽到的解釋"], 0, "「つまり」引出歸納，「～ってことです」把歸納結果說出來。"],
  14: ["「かわいそう、それで」會把談話帶到哪裏？", ["返回故事開頭", "請對方解釋一個詞語", "承接人物的遭遇，請對方繼續說"], 2, "「かわいそう」回應人物的處境，「それで」把注意力帶到下一件事。"],
  15: ["聽到「お言葉に甘えて」，你可以預期對方下一句會怎樣接？", ["婉拒前往", "接受好意，確認可以前往", "稱讚主人擅長太鼓"], 1, "「お言葉に甘えて」表示願意領情，後面可以用「伺ってもよろしいですか」確認自己能前往。"],
  16: ["對方說「不幸中の幸い」，他在指出甚麼？", ["壞事中仍有值得慶幸的一面", "事故原本可以避免", "所有問題已經解決"], 0, "「不幸中の幸い」承認壞事已經發生，同時指出傷勢等後果沒有更嚴重。"],
  17: ["送點心前說「お口に合うかどうか分かりませんが」，對方最可能怎樣理解？", ["你得先問他是否吃過這款點心", "你擔心點心已經過期", "你希望他收下，語氣客氣而留有餘地"], 2, "「お口に合う」是合口味。說話者對對方的口味不作假設，後面的「どうぞ」才是邀請。"],
  18: ["爭執後，對方說「私こそ、ごめん」。這句的重點落在哪裏？", ["我才該道歉", "你才該道歉", "道歉之後就不談這件事"], 0, "「こそ」聚焦前面的「私」，把應該道歉的人選拉回自己。"],
  19: ["說了「生かせたらいいなと思います」之後，聽眾明白甚麼？", ["工作已經完成", "說話者希望有機會用上已有經驗", "在座每個人都必須有相同經驗"], 1, "「～たらいいな」把做得到某件事視為希望，仍然有待將來實現。"],
  20: ["訪問說「まず、伺いたいんですが」，受訪者下一步可以期待甚麼？", ["訪問者準備告辭", "訪問者將介紹自己的工作", "訪問者要問第一個問題"], 2, "「まず」安排次序，「伺う」表達禮貌地詢問。句尾的「が」緩和切入問題的語氣。"],
};

const targets = {
  13: "つまり、～ってこと？",
  14: "かわいそう。それで？",
  15: "～だけじゃなく、～も",
  16: "危うく～ところだった",
  17: "お口に合うかどうか分かりませんが",
  18: "私こそ、ごめん",
  19: "経験を～に生かしたい",
  20: "まず、伺いたいんですが",
};

const previewTopics = {
  13: "重述對方意思",
  14: "承接話題與追問",
  15: targets[15],
  16: targets[16],
  17: "久別寒暄與送禮",
  18: "在爭執後接話與道歉",
  19: "把舊經驗帶到新工作",
  20: "由來意接到第一條問題",
};

const listeningScenes = {
  13: ["公司閒談", "聽桑托斯談諺語時怎樣接話"],
  14: ["旅途故事", "聽小川接過故事結局時的反應"],
  15: ["聚會談話", "聽清三人怎樣商量看演出"],
  16: ["事故對話", "聽清青木和加里娜各自怎樣回應"],
  17: ["登門拜訪", "聽優太說完後桑托斯怎樣接話"],
  18: ["家中對話", "聽清和泉怎樣接住對方的話"],
  19: ["迎新會", "聽馬約蘭談以後的工作"],
  20: ["人物訪問", "聽清訪問者自我介紹後的來意"],
};

const listeningNotes = {
  17: [
    "「ご無沙汰しています」用於久未聯絡後重逢。",
    "送上食物時先客氣地說不知道合不合口味，再請大家享用。",
    "「お休みのところ」承認造訪打擾了對方休息。",
    "主人以「何のおかまいもできませんが」謙稱沒甚麼可以招待，後面再請客人放鬆。",
    "池田從孩子的角度介紹桑托斯，所以說「爸爸的朋友」。",
    "這裏「お兄ちゃん」親切地說孩子已經長大一些了。",
    "「あのね」用來引起對方注意，再說明天要做的事。",
    "桑托斯用「～なの」帶着一點驚訝，確認爸爸會扮鬼。",
    "桑托斯對孩子以「おじさん」自稱，說自己小時候也踢足球。",
  ],
  18: [
    "「しょっちゅう」口語上表示經常。瓦特說泉又在找東西。",
    "「多すぎるんじゃないの」以反問提出判斷，瓦特覺得餐具太多。",
    "句首「だって」引出泉不願丟餐具的理由。",
    "句尾「もの」讓理由帶一點辯解和感情。",
    "「だけじゃなくて」把抱怨從餐具延伸到成堆的超市膠袋。",
    "「何だよ」在這裏帶不滿，追問那堆膠袋是怎麼回事。",
    "「あなたこそ」把批評反過來對準對方。",
    "「いったい」加重疑問。泉不只是問那些是甚麼書，也在質疑為何有一堆書。",
    "「お互いさま」指出兩人都有同類問題。",
    "「だいたい」在這段爭執中拉出更根本的抱怨，指責對方不會整理。",
    "「～なくたっていい」是「～なくてもいい」的口語說法。泉認為對方沒必要說得這麼重。",
    "「～たみたい」表示對自己剛才的言行作較緩和的判斷。",
    "「私こそ、ごめん」把道歉的重點放回自己身上，承接對方先提出的道歉。",
  ],
  19: [
    "司儀先請部長致辭。「どうぞ」把發言交給部長。",
    "「一言お願いします」是請對方簡短發言的常用說法。",
    "「ありきたり」指尋常而欠新意。司儀請新生分享能展現特色的事。",
    "「時計回り」交代環形座位上的發言次序。",
    "馬約蘭用「ちょっと自慢話になりますが」先緩和接下來談到自己獲獎的語氣。",
    "「経験を」指出要被運用的是以往做機械人的經驗。",
    "「生かせたらいいな」是以可能形「生かせる」表達希望，說的是自己想把經驗用上。",
    "「いわゆる」引入通俗的稱呼。松下說自己是所謂的撿球手。",
  ],
  20: [
    "「お忙しいところ」體諒對方忙碌，「お時間をいただき」謙遜地感謝對方撥空。",
    "「ご紹介させていただきたい」表示訪問者希望獲准在刊物中介紹受訪者。",
    "「伺う」是詢問的謙讓語，用來禮貌地引出第一題。",
    "「ああ、そうだったんですか」表示剛了解對方的往事，承接他的回憶。",
    "「どんなに～ことか」表示難以量度的程度。訪問者體諒受訪者初到日本的艱辛。",
    "「ご活躍を期待しています」在訪談收尾時祝願對方日後有更好的發展。",
    "訪問者用過去式道謝，感謝對方剛才抽出的時間與分享的故事。",
  ],
};

const lines = [];
for (const [key, authored] of Object.entries(lessons)) {
  const lesson = Number(key);
  // Each textbook script writes identical global names. Keep all reads within one lesson.
  const sandbox = createContext({ window: {} });
  const prefix = lesson === 13 ? "" : `ch${lesson}-`;
  const run = file => runInContext(read(file), sandbox, { filename: file, timeout: 1000 });
  run(`assets/${prefix}conversation-data.js`);
  run(`assets/${prefix}data.js`);
  run("assets/hiyori-listening.js");
  if (lesson >= 18) run(`assets/${prefix}quiz-data.js`);
  if (lesson >= 18) run("assets/quiz-challenge.js");
  if (lesson === 14) run("assets/grammar-study-14.js");
  if (lesson >= 19) run("assets/grammar-study-19-20.js");
  if (lesson === 16) run("assets/grammar-study-16.js");
  if (lesson === 17) run("assets/grammar-study-17.js");
  if (lesson === 15 || lesson === 16) run("assets/quiz-context.js");
  const quizContext = sandbox.window.JPY5QuizContext ?? sandbox.window.JPY5QuizChallenge;
  run("assets/quiz-assessment.js");
  const assessment = sandbox.window.JPY5QuizAssessment;
  const assessmentRun = { assessmentVersion: assessment.version };
  let hasAssessments = false;
  const listening = sandbox.window.HiyoriListening;
  const listeningExercise = listening.exerciseFor(lesson);

  const conversation = sandbox.window.JPY5_CONVERSATION;
  const grammar = sandbox.window.JPY5_DATA;
  const notes = `chapter-${lesson}-notes.html`;
  const supportsGrammarAnchor = read(notes).includes("ch14-notes-mobile.js");
  const material = pattern => ({
    href: notes + (supportsGrammarAnchor ? `#ch${lesson}-grammar-${pattern.id}` : ""),
    sourceTitle: "查看文法筆記",
    formation: sandbox.window.JPY5GrammarStudy?.formation?.(pattern) ?? pattern.formation,
    sourceExample: (sandbox.window.JPY5GrammarStudy?.examples(pattern) ?? pattern.examples)[0],
  });
  const featuredMaterial = lesson === 15 ? material(grammar.patterns.find(pattern => pattern.id === "dakejanaku")) : {};
  const productive = ([title, prompt, example, criteria]) => ({
    kind: "transfer", heading: "先開口或寫一句", title, prompt, example, criteria, hint: targets[lesson],
  });
  const textbook = `chapter-${lesson}-textbook.html`;
  const dialogueLink = textbook + "?mode=dialogue#conversation-stage";
  const audio = read(textbook).match(/id="lesson-audio"[^>]*src="([^"]+)"/)?.[1];
  assert.match(audio, /^assets\/audio\/listening\/[\w]+\.mp3$/, textbook);
  assert.ok(existsSync(new URL(audio, root)), audio);
  if (lesson !== 13) assert.equal(conversation.audio, audio, textbook);
  const dialogue = lesson <= 16 ? conversation.items : conversation.listeningTargets;
  const cards = [
    { id: "situation", kind: "choice", heading: "選一句日語", title: authored.goal, topic: targets[lesson], optionLanguage: "ja", ...authored.choice,
      retryRecall: situationRetry[lesson],
      href: textbook, ...featuredMaterial, ...(lesson === 15 ? { reviewSkill: "兩項好處的辨析與表達", reviewScenario: "太鼓邀約" } : {}),
      forms: [productive(recall[lesson].situation), ...(lesson === 15 ? [productive([
        "向旅客介紹兩項服務", "房客以為飯店只供應早餐。用一句有禮的日語補充，晚上還有免費接駁車去車站。",
        "朝食が付いているだけじゃなく、夜は駅までの無料送迎バスもあります。", ["保留早餐服務。", "用「も」加上晚上的接駁車。"],
      ])] : [])],
    },
  ];
  const quickChoice = newQuickChoice[lesson];
  const quickChoiceId = quickChoice ? "situation-quick" : "situation";
  if (quickChoice) cards.push({
    id: quickChoiceId, kind: "choice", heading: "選一句日語", topic: targets[lesson],
    optionLanguage: "ja", ...quickChoice, href: textbook,
  });
  const audioWindows = practiceAudioWindows[lesson] ?? {};
  for (const id of Object.keys(audioWindows)) {
    assert.ok(dialogue.some(target => target.id === Number(id)), `${lesson}: stale audio window for drill ${id}`);
  }
  for (const target of dialogue) {
    const id = `dialogue-${target.id}`;
    const answer = target.segments
      ? target.segments.map(segment => segment.text).join("")
      : target.jp || target.answer;
    assert.ok(Number.isFinite(target.start) && Number.isFinite(target.end) && target.start >= 0 && target.end > target.start, `${lesson} ${id}`);
    const preferred = authored.listen === target.id;
    let options = preferred && authored.listenOptions;
    if (!options && target.distractors?.length) {
      options = target.distractors.map(text => {
        if (!target.segments) return text;
        const fixed = target.segments.find(segment => segment.type === "fixed")?.text || "";
        return text.replace("／", fixed);
      });
      options.splice(target.id % (options.length + 1), 0, answer);
    }
    const textClue = textClues[lesson][target.id - 1];
    const variants = options ? target.variants : [...new Set([...(target.variants ?? []), ...dictationVariants(lesson, target.id, answer)])];
    const playback = audioWindows[target.id] ?? listening.shortRangeFor(lesson, target.id);
    const spokenAffixes = playback && (playback.prefix || playback.suffix)
      ? { prefix: playback.prefix, suffix: playback.suffix } : undefined;
    if (playback) {
      assert.ok(Number.isFinite(playback.start) && Number.isFinite(playback.end) && playback.start >= 0 && playback.end > playback.start
        && playback.start < target.end && playback.end > target.start, `${lesson}: invalid revised audio window for ${id}`);
    }
    if (spokenAffixes) {
      assert.ok(!options && [...(playback.prefix ?? []), ...(playback.suffix ?? [])].every(part => typeof part === "string" && part.trim()),
        `${lesson}: invalid spoken affixes for ${id}`);
    }
    assert.ok(textClue, `Missing reading clue: ${lesson} ${id}`);
    const distractors = listeningChoiceFeedback[lesson]?.[target.id];
    let feedback;
    if (options) {
      assert.ok(distractors?.length === options.length - 1, `Missing listening distractor feedback: ${lesson} ${id}`);
      feedback = distractors.slice();
      feedback.splice(options.indexOf(answer), 0, "");
    }
    cards.push({
      id, kind: "listening", heading: lesson === 15 && preferred ? "聽清一個短語" : "聽出關鍵一句",
      title: preferred ? ["重述諺語", "承接故事", "聽出領情的說法", "聽出安慰的重點", "辨認送點心的客氣話", "聽出回應道歉的說法", "聽出事例如何轉成願望", "辨認訪問的提問方式"][lesson - 13] : textClue.replace(/。$/, ""),
      textClue, clozeContext: target.context,
      prompt: !options ? "先聽錄音，再填寫空欄。"
        : lesson === 15 && preferred ? "先聽這個短語。哪一個說法與錄音相符？"
        : lesson === 16 && target.id === 9 ? "先聽短句，再找出表示後悔的表達。"
        : "先聽一遍。哪一句與錄音相符？",
      context: options ? undefined : target.context,
      start: playback?.start ?? target.start, end: playback?.end ?? target.end,
      spokenAffixes, options: options || undefined, optionLanguage: options ? "ja" : undefined, feedback,
      answer: options ? options.indexOf(answer) : answer,
      transcript: answer,
      variants,
      explanation: (preferred && authored.listenMeaning) || target.point || listeningNotes[lesson]?.[target.id - 1] || target.zh,
      href: textbook,
    });
  }

  const listen = cards.find(card => card.id === `dialogue-${authored.listen}`);
  assert.ok(listen, `Missing preferred audio for lesson ${lesson}`);
  if (lesson === 15) {
    const turns = listeningExercise.transcript.slice(0, 3).map(([speaker, text]) => ({ speaker, text }));
    const firstLine = turns[0].text.indexOf("いらっしゃいませんか。");
    assert.ok(firstLine >= 0, "Lesson 15 invitation excerpt opening changed");
    turns[0].text = turns[0].text.slice(firstLine);
    listen.formsRequireHeard = true;
    listen.reviewFormOrder = [3, 1, 2];
    listen.forms = [
      ...invitationFollowUps.map(form => ({ ...form, reviewGoal: "承接對方主動提出的好意" })),
      pragmaticExcerpt(invitationListening, { start: 134.88, end: 144.80, turns, roleCue: "伊爾萬先說，接着是米勒。", href: dialogueLink }),
    ];
    cards.push({ ...invitationContrast, href: dialogueLink });
  }
  const [prompt, options, answer, explanation] = comprehension[lesson];
  const shadow = shadowAudioWindows[lesson];
  cards.push(
    { id: "meaning", kind: "choice", heading: "理解對方的用意", title: "辨析會話用意", prompt, options, answer, explanation, context: listen.transcript, href: textbook },
    {
      id: "shadow", kind: "shadow", heading: "跟讀後，遮住再說", title: "跟讀並重說完整一句",
      prompt: "先聽課本的一整句，跟着說。遮住原句重說一次，再試下面的新情境。",
      transcript: shadow.text, explanation: listen.explanation, shadowSentence: true,
      start: shadow.start, end: shadow.end, href: textbook,
      example: shadowModels[lesson][0], check: shadowModels[lesson][1],
      textPractice: { kind: "transfer", heading: "文字代練・情境開口", title: "回想如何完整回應",
        speechGuide: speechGuidance[lesson].shadow, ...shadowTextPractice[lesson] },
    },
    { id: "transfer", kind: "transfer", heading: "換個情境，自己說一句", title: "情境開口", topic: targets[lesson], ...authored.transfer,
      repairs: productionRepairs[lesson], speechGuide: speechGuidance[lesson].transfer[0],
      hint: targets[lesson], href: textbook, ...featuredMaterial, ...(lesson === 15 ? { reviewSkill: "介紹兩項好處", reviewScenario: "市集活動" } : {}),
      forms: [productive(recall[lesson].transfer), { ...variations[lesson], kind: "transfer", heading: "先開口或寫一句", hint: targets[lesson] }],
    },
    { id: "transfer-next", kind: "transfer", heading: "換個情境，自己說一句", title: "情境開口延伸", topic: targets[lesson],
      ...variations[lesson], speechGuide: speechGuidance[lesson].transfer[2], href: textbook },
  );
  const [firstTransfer, ...laterTransfers] = deepTransfer[lesson];
  const twoSpeakerForm = lesson === 15 ? [{
    kind: "transfer", heading: "演練雙向對話", ...dialogues[lesson], reviewScenario: "週日市集的邀請和回應",
    speechGuide: speechGuidance[lesson].dialogue, cues: productionCues[lesson]["transfer-dialogue"],
    positiveBenefits: true, politeReply: true,
  }] : [];
  cards.push({ id: "transfer-applied", ...firstTransfer, forms: [...twoSpeakerForm, ...laterTransfers.map(form => ({ ...form }))], href: textbook });
  let finalPractice = "transfer-applied";
  if (deepSynthesis[lesson]) {
    const [opening, ...repeat] = deepSynthesis[lesson];
    const followUps = repeat;
    finalPractice = "transfer-synthesis";
    cards.push({ id: finalPractice, ...opening, heading: "演練雙向對話", forms: followUps.map(form => ({ ...form })), href: textbook });
  }

  if (dialogues[lesson]) cards.push({
    id: "transfer-dialogue", kind: "transfer", heading: "演練雙向對話", topic: targets[lesson],
    ...dialogues[lesson], speechGuide: speechGuidance[lesson].dialogue, href: textbook,
  });

  if (lesson === 15) {
    const turns = conversation.dialogue.slice(19, 23).map(([speaker, ...parts]) => ({
      speaker,
      text: parts.map(part => typeof part === "number" ? dialogue.find(item => item.id === part).jp : part).join(""),
    }));
    const excerpt = turns.map(turn => turn.speaker + "｜" + turn.text).join("\n");
    const [start, end] = listeningExercise.range;
    cards.push({
      id: "invitation-excerpt", kind: "listening", listeningKind: "dialogue", heading: "先聽完整邀請", title: "誰邀請誰去看甚麼",
      prompt: "聽伊爾萬、米勒和中村交談。誰邀請誰？對方怎樣回應？",
      options: ["伊爾萬請兩人來看演出。米勒提議接受，中村再確認。", "伊爾萬請兩人和舊伙伴一起演出。米勒提議參加，中村再確認。", "伊爾萬請兩人來看演出。米勒有興趣，但中村婉拒了。"],
      answer: 0, start, end, transcript: excerpt, revealTranscript: true, roleCue: listeningExercise.roleCue,
      turns, readingPrompt: "讀四句對話。誰邀請誰？對方怎樣回應？",
      explanation: "伊爾萬說自己會與舊伙伴「発表会に出る」，再問客人「いらっしゃいませんか」。米勒提議兩人領情去聽，中村確認是否真的可以前往。",
      feedback: ["", "「昔の仲間と発表会に出る」說的是伊爾萬自己要演出。「いらっしゃいませんか」是請米勒和中村來觀賞。", "「お伺いしてもよろしいんでしょうか」是在禮貌地確認能否前往，沒有婉拒。"],
      href: dialogueLink,
    });
  } else {
    const task = pragmaticListening[lesson];
    const turns = listeningExercise.transcript.map(([speaker, text]) => ({ speaker, text }));
    const [start, end] = listeningExercise.range;
    cards.push({ id: "dialogue-comprehension", ...pragmaticExcerpt(task, { start, end, turns, roleCue: listeningExercise.roleCue, href: dialogueLink }), readingPrompt: task.question });
  }

  if (lesson === 13) {
    const exercise = listeningExercise;
    const [start, end] = exercise.range;
    const turns = exercise.transcript.map(([speaker, text]) => ({ speaker, text }));
    cards.push({ id: "listen-proverb", ...pragmaticExcerpt({
      title: "聽出諺語中兩件事的關係",
      question: exercise.question, options: exercise.options, answer: exercise.answer, feedback: exercise.feedback,
      reviewGoal: "分辨諺語中兩件事的關係", reviewScenario: "公司閒談",
    }, { start, end, turns, href: dialogueLink }) });
  }

  if (lesson === 20) {
    const [assent, firstQuestion] = conversation.dialogue.slice(1, 3);
    const question = firstQuestion[1].replace(/③＿+/u, dialogue.find(item => item.id === 3).answer);
    assert.equal(question, shadow.text, "Lesson 20 full shadow must match the first question from the interview");
    const turns = [
      { speaker: assent[0], text: assent[1] },
      { speaker: firstQuestion[0], text: question },
    ];
    cards.push({ id: "interview-first-question", ...pragmaticExcerpt(firstQuestionListening, {
      ...interviewAudioWindow, turns, roleCue: "臥牙丸是男聲，訪問者是女聲。", href: dialogueLink,
    }) });
  }

  if (lesson === 17) {
    const turns = conversation.dialogue.slice(0, 4).map(([speaker, line]) => ({
      speaker, text: line.replace(/([①-⑳])＿+/gu, (_, number) => dialogue[number.codePointAt(0) - 9312].answer),
    }));
    const finalLine = turns.at(-1);
    assert.ok(finalLine.text.endsWith("あ、どうぞおかけください。"), "Lesson 17 visit excerpt closing changed");
    finalLine.text = finalLine.text.replace(/あ、どうぞおかけください。$/u, "");
    cards.push({ id: "visit-comprehension", ...pragmaticExcerpt(visitListening, {
      start: 11.12, end: 25.18, turns, roleCue: "桑托斯是男聲，米蘭達是女聲。", href: dialogueLink,
    }) });
  }

  const quiz = `chapter-${lesson}-quiz.html`;
  for (const [index, original] of [...grammar.questions, ...(grammar.noHintQuestions || [])].entries()) {
    const contextual = quizContext?.present(original, quizContext.version) ?? original;
    const assessed = assessment.present(assessmentRun, original, lesson);
    const useAssessment = assessed !== original && contextual === original;
    const assessmentVersion = useAssessment ? assessed.assessmentVersion ?? assessment.version : null;
    const reviewGoal = useAssessment
      ? (assessmentVersion === 1 ? assessmentGoals[lesson]?.[original.id] : assessed.reviewGoal)
      : contextual.reviewGoal;
    if (useAssessment) {
      hasAssessments = true;
      assert.ok(typeof reviewGoal === "string" && reviewGoal.length >= 8 && !/[ぁ-ゖァ-ヺ]/u.test(reviewGoal), `${lesson} ${original.id}: missing safe assessment goal`);
      assert.equal(assessed.answer, original.answer, `${lesson} ${original.id}: assessment changed the source answer index`);
      assert.equal(assessed.options.length, original.options.length, `${lesson} ${original.id}: incompatible choice count`);
      assert.ok(typeof assessed.assessmentLine === "string" && assessed.choiceFeedback.length === assessed.options.length,
        `${lesson} ${original.id}: incomplete assessment presentation`);
    }
    const item = useAssessment ? assessed : contextual;
    const pattern = grammar.patterns.find(pattern => pattern.id === item.pattern);
    cards.push({
      id: `quiz-${item.id}`, kind: "choice", heading: "重溫文法", quizId: item.id,
      title: "辨析文法用法", reviewTitle: "文法辨析・第 " + (index + 1) + " 題", topic: item !== original ? undefined : pattern?.title,
      newMaterial: useAssessment || (!/來源|原文|\bsource\b/.test(item.prompt) && !/^(register|meaning|definition)$/.test(item.kind ?? "")),
      prompt: item.prompt, options: item.options, optionLanguage: item !== original ? "ja" : undefined, answer: item.answer, explanation: item.explanation,
      feedback: item.choiceFeedback, href: quiz, sourceTitle: "回看本課文法測驗", ...(pattern ? material(pattern) : {}),
      ...(item !== original ? {
        reviewGoal,
        // Record presentations use one number per card. The original context family retains version 1.
        contextVersion: useAssessment ? assessmentVersion + 1 : quizContext.version,
        ...(useAssessment ? { assessmentVersion, assessmentLine: item.assessmentLine || undefined, recallBeforeOptions: Boolean(item.assessmentLine) } : {}),
        legacyContext: { topic: pattern?.title, prompt: original.prompt, options: original.options,
          answer: original.answer, explanation: original.explanation, feedback: original.choiceFeedback },
      } : {}),
    });
  }

  const contextualListen = ({ 15: "invitation-excerpt", 17: "visit-comprehension", 20: "interview-first-question" })[lesson] ?? "dialogue-comprehension";
  const quickListen = lesson === 15 ? listen.id : lesson === 13 ? "listen-proverb" : contextualListen;
  const ids = new Set();
  for (const card of cards) {
    assert.ok(!ids.has(card.id), `${lesson}: duplicate ${card.id}`);
    ids.add(card.id);
    const evidence = productionCues[lesson] ?? {};
    const [shortScene, fullGoal] = listeningScenes[lesson];
    if (card.kind === "listening") {
      if (lesson !== 15 && card.id === quickListen) {
        assert.ok(card.turns?.length && card.options?.length >= 3 && card.end - card.start < 18, `${lesson}: quick meaning needs a short, verified excerpt`);
        card.quickMeaning = true;
        card.formsRequireHeard = true;
        card.reviewFormOrder = [1, 0];
        card.forms = [{
          ...pragmaticExcerpt(quickListeningFollowUps[lesson], card),
          quickMeaning: true,
        }];
        assert.notEqual(card.forms[0].prompt, card.prompt, `${lesson}: a follow-up must ask a new question`);
      }
      const shortNumber = card.id.match(/^dialogue-(\d+)$/u)?.[1];
      card.preRevealGoal = shortNumber ? "聽清" + shortScene + "第 " + shortNumber + " 句"
        : card.reviewGoal ?? (card.id === "visit-comprehension" ? "聽清登門拜訪時的對答" : fullGoal);
    } else if (card.kind === "shadow") {
      card.preRevealGoal = "先聽再跟說" + shortScene;
    } else if (card.id === "meaning") {
      card.preRevealGoal = "判斷" + shortScene + "的說話用意";
    }
    if (evidence[card.id]) card.cues = evidence[card.id];
    if (card.kind === "transfer") {
      if (lesson === 15) card.positiveBenefits ??= true;
      if (lesson === 17 || lesson === 20 || card.id === "transfer-dialogue") card.politeReply ??= true;
    }
    card.forms?.forEach((form, index) => {
      if (form.kind === "listening") form.preRevealGoal = lesson === 15 ? "聽清米勒對課長說話的用意" : form.reviewGoal;
      else if (card.preRevealGoal) form.preRevealGoal = undefined;
      const cues = evidence[`${card.id}:${index + 1}`];
      if (cues) form.cues = cues;
      if (card.id === "situation") form.speechGuide = speechGuidance[lesson].situation[index];
      if (card.id === "transfer") form.speechGuide = speechGuidance[lesson].transfer[index + 1];
      form.reviewTitle = (form.title || card.title) + (form.kind === "listening" ? "・聆聽" : "・造句");
      if (lesson === 15 && card.id === "situation") form.reviewScenario = ["文化中心插花展", "飯店服務"][index];
      if (lesson === 15 && card.id === "situation" && index === 0) {
        form.alternativeExample = flowerFairRegister;
        form.registerExamples = flowerFairEndings;
      }
      if (lesson === 15 && card.id === "transfer") form.reviewScenario = ["圖書館服務", "攝影展"][index];
      if (lesson === 15 && ["situation", "transfer"].includes(card.id)) form.positiveBenefits = true;
      if (["situation", "transfer"].includes(card.id) && ((lesson === 15 && card.id === "situation") || lesson === 17 || lesson === 20)) form.politeReply = true;
      if (index === 0 && ["situation", "transfer"].includes(card.id)) {
        if ([17, 20].includes(lesson)) form.politeReply = false;
        if ([14, 15, 16, 18].includes(lesson) || ([13, 19].includes(lesson) && card.id === "transfer")) form.politeReply = true;
      }
      if (lesson === 15 && ["situation", "transfer"].includes(card.id) && cues) {
        form.audit = [
          { label: cues[0].label, cues: [0] }, { label: cues[1].label, cues: [1] },
          { label: "把第二項加進句中", kind: "grammar", cues: [2] },
          { label: "動詞和句尾配合對方及場合", kind: "register" },
        ];
      }
    });
    for (const material of [card, ...(card.forms ?? []), ...(card.textPractice ? [card.textPractice] : [])]) {
      if (material.textPractice) assert.ok(material.textPractice.example && material.textPractice.prompt && material.textPractice.criteria?.length >= 2);
      if (material.kind === "transfer") assert.ok(material.speechGuide?.check, `${lesson} ${card.id} missing speech guidance`);
      for (const check of material.audit ?? []) {
        assert.ok(check.label && (check.cues ?? []).every(index => Number.isInteger(index) && material.cues?.[index]), "production audit");
      }
      for (const repair of material.repairs ?? []) assert.ok(repair.before && repair.after && repair.note, "production repair");
      if (material.alternativeExample) {
        const { label, example, note } = material.alternativeExample;
        assert.ok(label && example && note, `${lesson} ${card.id} alternate example`);
      }
      if (material.registerExamples) {
        assert.equal(material.registerExamples.length, 2, `${lesson} ${card.id} register comparison`);
        assert.ok(material.registerExamples.every(({ label, example }) => label && example), `${lesson} ${card.id} register examples`);
      }
      for (const cue of material.cues ?? []) {
        const criteria = material.criteria ?? [material.check];
        assert.ok(criteria[cue.criterion] && cue.label && cue.nudge, `${lesson} ${card.id} cue`);
        assert.ok(new RegExp(cue.pattern, "u").test(material.example), `${lesson} ${card.id}: sample lacks ${cue.label}`);
        if (material.alternativeExample) assert.ok(new RegExp(cue.pattern, "u").test(material.alternativeExample.example), `${lesson} ${card.id}: alternate sample lacks ${cue.label}`);
        if (cue.substitution) {
          const pattern = new RegExp(cue.substitution.pattern, "u");
          assert.ok(cue.substitution.note && !pattern.test(material.example), `${lesson} ${card.id}: substitution matches its model`);
        }
      }
    }
    assert.ok(card.prompt?.trim(), `${lesson} ${card.id} missing prompt`);
    if (card.options) {
      assert.ok(card.options.length >= 2 && new Set(card.options).size === card.options.length, `${lesson} ${card.id} ambiguous choices`);
      assert.ok(typeof card.options[card.answer] === "string", `${lesson} ${card.id} invalid answer`);
    }
    if (card.retryRecall) {
      const { cue, line, options, answer, feedback, explanation, version, legacy } = card.retryRecall;
      assert.equal(version, [15, 18].includes(lesson) ? 3 : 2, `${lesson}: retry meaning version must be explicit`);
      assert.equal(legacy.answer, answer, `${lesson}: previous retries still score at the original index`);
      assert.equal(legacy.options.length, options.length, `${lesson}: previous retry option count must stay compatible`);
      if (version === 3) assert.equal(legacy.legacy.answer, answer, `L${lesson} v1 must keep the original scoring index`);
      assert.ok(cue && explanation && (line.match(/＿＿/gu) ?? []).length === 1, `${lesson} retry recall is missing a cloze`);
      assert.equal(answer, card.answer, `${lesson} retry recall changed the answer index`);
      assert.equal(options.length, card.options.length, `${lesson} retry recall changed the choice count`);
      assert.equal(feedback.length, options.length, `${lesson} retry recall feedback must match the choices`);
      assert.ok(options.every(text => !/[。！？]$/u.test(text)), `${lesson} retry recall choices should fill the blank`);
    }
    if (card.kind === "listening") assert.ok(card.explanation?.trim() && card.transcript && (!card.options || card.revealTranscript || card.options[card.answer] === card.transcript), `${lesson} ${card.id} transcript`);
  }

  const deepListen = ({ 13: "dialogue-1", 18: "dialogue-4", 19: "dialogue-3" })[lesson] ?? listen.id;
  assert.ok([quickChoiceId, quickListen, deepListen, contextualListen, finalPractice].every(id => ids.has(id)));
  const intro = {
    contextVersion: quizContext?.version,
    assessmentVersion: hasAssessments ? assessment.version : undefined,
    objectiveFollowUp: lesson === 15 ? invitationContrast.id : undefined,
    goal: authored.goal, deepGoal: authored.deepGoal ?? authored.goal, target: previewTopics[lesson], audio,
    quick: [quickChoiceId, quickListen, "transfer"],
    deep: ["situation", deepListen, contextualListen, "shadow", finalPractice],
  };
  lines.push(`  "${lesson}": { ...${JSON.stringify(intro)}, cards: [\n${cards.map(card => `    ${JSON.stringify(card)}`).join(",\n")}\n  ] }`);
  console.log(`Lesson ${lesson}: ${dialogue.length} audio segments, ${cards.filter(card => card.quizId).length} quiz IDs, ${cards.length} practice cards`);
}

const output = `// Generated by scripts/generate-hiyori-deck.mjs.\nwindow.HiyoriDeck = {\n${lines.join(",\n")}\n};\n`;
if (process.argv.includes("--check")) assert.equal(read(packageFile), output, "Hiyori deck needs regeneration");
else writeFileSync(new URL(packageFile, root), output);

