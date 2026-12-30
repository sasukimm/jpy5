import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { mergeSnapshots, syncableKey } from "../assets/firebase-sync.mjs";
import { practiceAudioWindows } from "./hiyori-audio-windows.mjs";

execFileSync(process.execPath, ["scripts/generate-hiyori-deck.mjs", "--check"], { stdio: "inherit" });

const variation = (id, at, due, level, result) => ({ id, at, due, level, result });
const key = "jpy5.chapter15.hiyori.v1";
const today = "2026-05-15";
const tomorrow = "2026-05-16";
const first = Date.parse(today + "T10:00:00+08:00");
const second = first + 1000;
const local = { [key]: JSON.stringify({ cards: {
  situation: variation("first", first, today, 0, "incorrect"),
  "dialogue-7": variation("audio", first, tomorrow, 1, "correct"),
  transfer: variation("aaa", second, tomorrow, 1, "self"),
} }) };
const cloud = { [key]: JSON.stringify({ cards: {
  "dialogue-7": { ...variation("written-reminder", second, tomorrow, 1, "read"), textStage: 3 },
  situation: { ...variation("second", second, tomorrow, 1, "correct"), form: 2, recovered: true },
  transfer: { ...variation("zzz", second, tomorrow, 0, "again"), form: 98, deferred: true },
  meaning: { ...variation("meaning", first, tomorrow, 1, "correct"), deferred: true },
} }) };
const merged = mergeSnapshots(local, cloud);
assert.deepEqual(merged, mergeSnapshots(cloud, local));
assert.deepEqual(merged, mergeSnapshots(merged, local));
const mergedCards = JSON.parse(merged[key]).cards;
assert.equal(mergedCards.situation.result, "correct");
assert.equal(mergedCards.situation.form, 2);
assert.equal(mergedCards.situation.recovered, true);
assert.equal(mergedCards["dialogue-7"].textStage, 3);
assert.equal(mergedCards.transfer.result, "again");
assert.equal(mergedCards.transfer.form, undefined);
assert.equal(mergedCards.transfer.deferred, true);
assert.equal(mergedCards.transfer.due, tomorrow);
assert.equal(mergedCards.meaning.form, undefined);
assert.equal(mergedCards.meaning.deferred, undefined);
assert.deepEqual(Object.keys(mergedCards), ["dialogue-7", "meaning", "situation", "transfer"]);
assert.equal(syncableKey("jpy5.chapter15.hiyori.activeRun"), false);

const contextId = "quiz-toiu-context";
const contextAttempt = variation("context-attempt", first, tomorrow, 2, "correct");
const contextSnapshot = record => ({ [key]: JSON.stringify({ cards: { [contextId]: record } }) });
const versioned = contextSnapshot({ ...contextAttempt, contextVersion: 1 });
const unversioned = contextSnapshot(contextAttempt);
const mergedContext = mergeSnapshots(versioned, unversioned);
assert.deepEqual(mergedContext, mergeSnapshots(unversioned, versioned));
assert.equal(JSON.parse(mergedContext[key]).cards[contextId].contextVersion, 1);
assert.equal(JSON.parse(mergeSnapshots({}, versioned)[key]).cards[contextId].contextVersion, 1);
const laterLegacy = contextSnapshot({ ...contextAttempt, id: "another-attempt", at: second });
assert.equal(JSON.parse(mergeSnapshots(versioned, laterLegacy)[key]).cards[contextId].contextVersion, undefined);
const malformedContext = contextSnapshot({ ...contextAttempt, contextVersion: "1" });
const emptyPractice = { [key]: JSON.stringify({ cards: {} }) };
assert.equal(JSON.parse(mergeSnapshots(malformedContext, emptyPractice)[key]).cards[contextId].contextVersion, undefined);
console.log("PASS deterministic concurrent merges, device-local drafts and preservation of question context versions");

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" },
  stdio: ["ignore", "pipe", "inherit"],
});
const base = await new Promise((resolve, reject) => {
  server.stdout.on("data", buffer => {
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(buffer));
    if (url) resolve(url[0]);
  });
  server.once("error", reject);
  server.once("exit", code => reject(new Error("Practice server exited with " + code)));
});
const selector = action => '#hy-practice [data-hy-action="' + action + '"]';
const action = (page, name) => page.locator(selector(name));
const option = (page, index) => page.locator("#hy-practice [data-hy-option='" + index + "']");
const summary = (page, lesson = 15) => page.evaluate(lesson => window.HiyoriPractice.summary(lesson), lesson);
const open = (page, lesson, mode) => page.evaluate(options => window.HiyoriPractice.start(options), { lesson, mode });
const state = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const title = page => page.locator("#hy-practice-title").textContent();
const audio = "#hy-practice audio";
const focus = page => page.evaluate(() => document.activeElement?.id);
const shotDir = "test-results/hiyori-practice";
await mkdir(shotDir, { recursive: true });

async function makePage(browser, viewport) {
  const context = await browser.newContext({
    viewport, serviceWorkers: "block", timezoneId: "Asia/Hong_Kong", reducedMotion: "reduce",
  });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8500);
  await page.clock.setFixedTime(new Date(first));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);
  return { context, page };
}

async function reveal(page) {
  if (await action(page, "reveal").count()) await action(page, "reveal").click();
  else assert.ok(await page.locator(".hy-practice-option").count(), "already visible answer options");
}

async function showChecklist(page) {
  if (await action(page, "audit-review").isVisible()) await action(page, "audit-review").click();
}

async function recordSelf(page) {
  if (await page.locator("[data-hy-edit-block]:not([hidden])").isVisible()) await action(page, "focus-draft").click();
  await showChecklist(page);
  const submit = action(page, "audit-submit");
  if (!await submit.count()) {
    await action(page, "self").click();
    return;
  }
  const resolution = page.locator("[data-hy-audit-resolution]");
  if (await resolution.isVisible() && !await resolution.locator('[aria-pressed="true"]').count()) {
    const explain = action(page, "audit-confirmed");
    await (await explain.count() ? explain : action(page, "audit-corrected")).click();
  }
  if (!await submit.isEnabled()) await tickEveryPoint(page);
  assert.equal(await submit.isEnabled(), true);
  await submit.click();
}

async function markAuditAgain(page, expected) {
  const again = action(page, "audit-again");
  if ((await again.textContent()) === "有項未肯定") {
    assert.equal(await again.evaluate(button => button.closest(".hy-practice-audit-bar").hasAttribute("data-hy-audit-overview")), true);
    await again.click();
    assert.equal(await page.locator("[data-hy-audit-check]:focus").count(), 1, "choosing unsure leads to the checklist before saving");
  }
  assert.equal(await again.evaluate(button => button.closest(".hy-practice-audit-bar").hasAttribute("data-hy-audit-overview")), false);
  assert.match(await page.locator("#hy-audit-status").textContent(), /勾選已做到的項目/);
  if (expected) assert.equal(await again.textContent(), expected);
  await again.click();
}

async function openIndividualAudit(page) {
  const again = action(page, "audit-again");
  if (await again.isVisible() && await again.textContent() === "有項未肯定") await again.click();
}

async function tickEveryPoint(page) {
  await openIndividualAudit(page);
  for (const input of await page.locator("[data-hy-audit-check]").all()) await input.check();
}

async function revealOtherPractice(page, actionName) {
  const target = action(page, actionName);
  if (!await target.isVisible() && await page.locator("[data-hy-recap-optional] > summary").isVisible()) {
    await page.locator("[data-hy-recap-optional] > summary").click();
  }
  return target;
}

async function offlineFallback(page, context) {
  await reveal(page);
  await option(page, 2).click();
  await action(page, "next").click();
  assert.match(await title(page), /伊爾萬邀請你和課長/);
  await context.setOffline(true);
  await page.waitForFunction(() => document.querySelector('[data-hy-action="play"]').disabled);
  assert.equal(await action(page, "reveal").count(), 0, "the optional lead-in does not unlock the original assessment");
  await action(page, "text").click();
  assert.match(await title(page), /符合這個情境/);
  assert.doesNotMatch(await title(page), /先聽/);
  assert.equal(await page.locator(".hy-practice-model").count(), 0);
  assert.equal(await page.locator(".hy-practice-solution").count(), 0);
  await reveal(page);
  const answer = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7").answer);
  await option(page, (answer + 1) % 3).click();
  assert.match(await page.locator("[data-hy-feedback]").textContent(), /已核對文字答案.*補聽.*お言葉に甘えて/);
  assert.equal((await state(page)).cards["dialogue-7"].result, "read");
  assert.equal((await summary(page)).completedToday, 2);
  assert.equal((await summary(page)).textToday, 1);
  assert.equal((await summary(page)).due, 0);
  assert.equal((await summary(page)).pendingAudioItems[0].status, "待補聽");
  await context.setOffline(false);
}

let chrome;
let safari;
try {
  chrome = await chromium.launch();
  safari = await webkit.launch();
  const mobile = await makePage(chrome, { width: 390, height: 844 });
  const { page, context } = mobile;
  assert.deepEqual(await page.evaluate(() => window.HiyoriPractice.lessons), [13, 14, 15, 16, 17, 18, 19, 20]);
  assert.deepEqual(await summary(page), { due: 0, dueItems: [], upcomingItems: [], pendingAudioItems: [], recoveries: [], listeningRecovery: null, pendingRetries: 0, completedToday: 0, textToday: 0, makeUpRemaining: 0, reviewedToday: false, nextDue: null, resumable: false, resumableMode: null, resumableUnattempted: false, resumableStaleUnattempted: false, resumeView: null });
  const fresh = await page.evaluate(() => window.HiyoriPractice.preview(15, "quick"));
  assert.equal(fresh.fresh, true);
  assert.equal(await page.evaluate(() => Object.values(window.HiyoriDeck).every(lesson =>
    lesson.cards.filter(card => card.kind === "listening").every(card =>
      card.revealTranscript ? Boolean(card.readingPrompt && card.turns?.length)
        : card.textClue && !card.textClue.includes(card.transcript)
          && (!card.clozeContext || card.transcript.length < 4 || !card.clozeContext.includes(card.transcript))
    )
  )), true, "text hints and cloze stems do not reveal the canonical answer");
  assert.match(fresh.goal, /兩項好處/);
  await page.locator('[data-hy-start="quick"]').first().click();
  assert.equal(await focus(page), "hy-practice-title");
  assert.match(await title(page), /太鼓/);
  const bounds = await page.locator("#hy-practice").boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
  assert.equal(await page.locator(".hy-practice-option").count(), 0);
  await reveal(page);
  const originalOrder = await page.locator(".hy-practice-option").evaluateAll(nodes => nodes.map(node => node.dataset.hyOption));
  await page.screenshot({ path: shotDir + "/chromium-390-choice.png" });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);
  assert.equal((await summary(page)).resumableMode, "quick");
  await open(page, 15, "quick");
  await reveal(page);
  assert.deepEqual(await page.locator(".hy-practice-option").evaluateAll(nodes => nodes.map(node => node.dataset.hyOption)), originalOrder, "option identities survive reloading");
  await option(page, 0).click();
  assert.match(await page.locator("[data-hy-feedback]").textContent(), /後半句說不能試打/);
  assert.equal((await summary(page)).due, 0);
  assert.equal((await summary(page)).pendingRetries, 1);
  assert.match(await page.locator(".hy-practice-position-note").textContent(), /重試 1 題/);
  assert.equal(await page.locator(".hy-practice-position progress").getAttribute("aria-valuetext"), "已作答 1／3 題");
  await action(page, "next").click();
  await page.locator("[data-hy-direct-short]").click();
  assert.equal(await action(page, "reveal").isEnabled(), false);
  await page.locator(".hy-practice select").selectOption("0.75");
  const rangeResponse = page.waitForResponse(response => response.url().endsWith("sound202406141718353250.mp3") && response.status() === 206);
  await action(page, "play").click();
  await rangeResponse;
  await page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    const clip = window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7");
    return !media.paused && media.currentTime >= clip.start + .22 && media.currentTime < clip.start + .6;
  }, audio);
  assert.equal(await page.locator(audio).evaluate(media => media.playbackRate), .75);
  await action(page, "pause").click();
  assert.equal(await page.locator(audio).evaluate(media => media.paused), true);
  assert.match(await page.locator("[data-hy-media-status]").textContent(), /已暫停/);
  assert.equal(await action(page, "reveal").isEnabled(), false);
  const pausedAt = await page.locator("[data-hy-media-progress]").evaluate(progress => progress.value);
  assert.ok(pausedAt >= .17 && pausedAt < .85);
  assert.match(await action(page, "play").textContent(), /繼續播放/);
  await action(page, "play").click();
  await page.waitForFunction(paused => {
    const media = document.querySelector("#hy-practice audio");
    const clip = window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7");
    return !media.paused && !media.seeking && media.currentTime >= clip.start + paused && media.currentTime < clip.end - .15;
  }, pausedAt);
  await action(page, "restart").click();
  assert.equal(await page.locator("[data-hy-media-progress]").evaluate(progress => progress.value), 0);
  assert.equal(await action(page, "reveal").isEnabled(), false);
  await page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    const official = window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7");
    return media.paused && Math.abs(media.currentTime - official.end) < .08;
  }, audio);
  await reveal(page);
  const known = await page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7").answer);
  await option(page, known).click();
  assert.match(await page.locator("[data-hy-feedback]").textContent(), /答對了/);
  await action(page, "next").click();
  assert.match(await page.locator(".hy-practice-position").textContent(), /本輪題目 3 \/ 3/);
  assert.equal(await page.locator(".hy-practice-position progress").getAttribute("aria-valuetext"), "已作答 2／3 題");
  await page.locator("[data-hy-draft]").fill("測試生徒的非保存回答");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.HiyoriPractice);
  await open(page, 15, "quick");
  assert.equal(await page.locator("[data-hy-draft]").inputValue(), "測試生徒的非保存回答");
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("測試生徒的非保存回答")), false);
  await reveal(page);
  assert.equal(await page.locator("[data-hy-calibration]").isVisible(), true, "a typed answer without the intended meaning receives a comparison");
  assert.equal(await page.locator("[data-hy-example]").isVisible(), true);
  assert.equal(await page.locator("[data-hy-draft]").isVisible(), false, "only the learner's complete sentence remains visible");
  assert.equal(await page.locator(".hy-practice-own-line").textContent(), "測試生徒的非保存回答");
  assert.equal(await action(page, "self").count(), 0, "an unrelated typed sentence gets cues rather than one-click self-credit");
  await action(page, "focus-draft").click();
  const paraphrase = "どら焼きが買えるだけでなく、ろくろで茶碗を作ることもできるよ。";
  await page.locator("[data-hy-draft]").fill(paraphrase);
  assert.equal(await page.locator("[data-hy-cue-missing]").count(), 0, "different wording still supports an independent audit");
  assert.equal(await page.locator(".hy-practice-evidence mark").count(), 0);
  assert.equal(await page.locator(".hy-practice-own-line").textContent(), paraphrase);
  assert.equal(await page.locator("[data-hy-audit-check]:checked").count(), 0, "the app never checks a requirement for the learner");
  assert.equal(await action(page, "audit-submit").textContent(), "記下自評");
  assert.equal(await action(page, "audit-submit").isEnabled(), false);
  assert.match(await page.locator("#hy-audit-status").textContent(), /勾選已做到的項目/);
  assert.equal(await action(page, "audit-again").textContent(), "本輪尾再試");
  assert.equal(await page.locator("[data-hy-example-shortcut]").count(), 1, "the audit has one example control");
  await page.screenshot({ path: shotDir + "/chromium-390-transfer.png" });
  await recordSelf(page);
  assert.match(await action(page, "next").textContent(), /開始隔題重試/);
  await action(page, "next").click();
  assert.match(await page.locator(".hy-practice-stage").textContent(), /隔題重試/);
  assert.match(await page.locator(".hy-practice-position").textContent(), /重試 1 \/ 1/);
  assert.equal(await page.locator(".hy-practice-position progress").getAttribute("aria-valuetext"), "已作答 3／3 題");
  const retryPreview = await page.evaluate(() => window.HiyoriPractice.preview(15, "quick"));
  assert.deepEqual([retryPreview.retry, retryPreview.position, retryPreview.total], [true, 1, 1]);
  await reveal(page);
  const retryOrder = await page.locator(".hy-practice-option").evaluateAll(nodes => nodes.map(node => node.dataset.hyOption));
  assert.notEqual(retryOrder.indexOf("2"), originalOrder.indexOf("2"), "the correct option changes displayed position on retry");
  await option(page, 2).click();
  await action(page, "next").click();
  assert.match(await title(page), /已完成 3／3/);
  assert.match(await page.locator(".hy-practice-results").textContent(), /首次客觀題答對1／2.*看示例後自評.*客觀題再試答對1／1/);
  assert.match(await page.locator(".hy-practice-review-list").textContent(), /已改正待鞏固/);
  assert.equal((await summary(page)).due, 0, "same-round correction is scheduled for tomorrow");
  assert.equal((await state(page)).cards.situation.due, tomorrow);
  assert.equal((await summary(page)).completedToday, 3);
  assert.equal((await summary(page)).nextDue, tomorrow);
  assert.equal((await summary(page)).resumable, false);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("測試生徒的非保存回答") || JSON.stringify(sessionStorage).includes("測試生徒的非保存回答")), false);
  await page.screenshot({ path: shotDir + "/chromium-390-complete.png" });
  await page.clock.setFixedTime(new Date(first + 86400000));
  assert.equal((await summary(page)).completedToday, 0);
  assert.equal((await summary(page)).due, 3);
  await action(page, "close").last().click();
  await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await open(page, 15, "review");
  assert.match(await title(page), /文化中心/);
  assert.doesNotMatch(await title(page), /だけじゃなく/);
  assert.equal(await page.getByText("～だけじゃなく、～も", { exact: true }).count(), 0);
  await action(page, "hint").click();
  await reveal(page);
  await recordSelf(page);
  assert.match(await page.locator("[data-hy-feedback]").textContent(), /參照了提示/);
  assert.equal((await state(page)).cards.situation.form, 1);
  assert.equal((await state(page)).cards.situation.due, "2026-05-17", "a hinted self-rating schedules an unassisted recall tomorrow");
  await action(page, "close").first().click();
  await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  console.log("PASS Chromium 390 quick flow, stable choices on reload, real 206 MP3 seek, pause/speed/boundary, production, spaced retry and local-date rollover");

  await open(page, 15, "deep");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  assert.equal((await summary(page)).resumableMode, "deep");
  await open(page, 15, "review");
  assert.match(await page.locator("[data-hy-feedback]").textContent(), /已記下你的自評/, "deep start preserves suspended review feedback");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#hy-practice").open);

  await page.evaluate(() => {
    const card = window.HiyoriDeck[18].cards.find(card => card.quizId?.endsWith("-app-1"));
    const legacy = card.quizId.replace("-app-", "-");
    localStorage.setItem("jpy5.chapter18.quiz.lastWrong", JSON.stringify([legacy]));
    localStorage.setItem("jpy5.chapter18.quiz.history", JSON.stringify([
      { id: "test-exam-attempt", date: "2026-05-02T09:00:00Z", results: [{ questionId: legacy, correct: false, selected: 0 }] },
    ]));
  });
  assert.equal((await summary(page, 18)).due, 1);
  await open(page, 18, "review");
  assert.equal(await title(page), await page.evaluate(() => window.HiyoriDeck[18].cards.find(card => card.quizId?.endsWith("-app-1")).prompt));
  await reveal(page);
  await option(page, await page.evaluate(() => window.HiyoriDeck[18].cards.find(card => card.quizId?.endsWith("-app-1")).answer)).click();
  assert.equal((await summary(page, 18)).due, 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter18.quiz.lastWrong")).length), 1);
  console.log("PASS mode-specific resumable sessions and read-only legacy quiz evidence");

  const ownership = await page.evaluate(async () => {
    const { initialiseFirebaseSync } = await import("/assets/firebase-sync.mjs");
    delete window.JPY5Sync;
    let changeOwner;
    const cloud = new Map();
    const snapshot = ref => ({ exists: () => cloud.has(ref), data: () => cloud.get(ref) });
    const sync = initialiseFirebaseSync(async () => ({
      auth: {},
      authSdk: {
        onAuthStateChanged(_auth, observer) { changeOwner = observer; },
        signOut() { return changeOwner(null); },
      },
      firestoreSdk: {
        doc(_db, _path, uid) { return uid; },
        async getDoc(ref) { return snapshot(ref); },
        async runTransaction(_db, transact) { return transact({ get: async ref => snapshot(ref), set: (ref, value) => { cloud.set(ref, value); } }); },
        onSnapshot() { return () => {}; },
        serverTimestamp() { return ""; },
      },
    }));
    await new Promise(resolve => setTimeout(resolve, 20));
    const before = localStorage.getItem("jpy5.chapter15.hiyori.v1");
    localStorage.setItem("jpy5-sync-local-account-hiyori-isolated-test-account", JSON.stringify({
      "jpy5.chapter15.hiyori.activeRun": '{"test":"account practice draft"}',
      "jpy5.chapter18.quiz.activeRun": '{"id":"account formal draft"}',
    }));
    await changeOwner({ uid: "hiyori-isolated-test-account", displayName: "測試用戶", email: "test@example.invalid" });
    const migrated = JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.v1"));
    const accountDrafts = [
      localStorage.getItem("jpy5.chapter15.hiyori.activeRun"),
      localStorage.getItem("jpy5.chapter18.quiz.activeRun"),
    ];
    const closed = !document.querySelector("#hy-practice").open;
    await sync.logout();
    const restored = localStorage.getItem("jpy5.chapter15.hiyori.v1") === before;
    await changeOwner({ uid: "hiyori-second-test-account", displayName: "另一測試用戶", email: "second@example.invalid" });
    const secondAccountData = localStorage.getItem("jpy5.chapter15.hiyori.v1");
    await sync.logout();
    return { migrated, before: JSON.parse(before), secondAccountData, accountDrafts, closed, restored };
  });
  assert.deepEqual(ownership.migrated, ownership.before);
  assert.deepEqual(ownership.accountDrafts, ['{"test":"account practice draft"}', '{"id":"account formal draft"}']);
  assert.equal(ownership.secondAccountData, null);
  assert.equal(ownership.closed, true);
  assert.equal(ownership.restored, true);
  console.log("PASS mock sign-in and logout isolate visitor progress and close the old dialog");
  await context.close();

  const failure = await makePage(chrome, { width: 768, height: 1024 });
  await failure.page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.includes(".hiyori.")) throw new DOMException("Test storage denied", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await open(failure.page, 15, "quick");
  assert.match(await failure.page.locator(".hy-practice-storage").textContent(), /暫時無法儲存/);
  await reveal(failure.page);
  await option(failure.page, 2).click();
  assert.equal((await summary(failure.page)).completedToday, 1);
  assert.equal(await state(failure.page), null);
  await failure.context.close();

  const guidedAudio = await makePage(chrome, { width: 375, height: 667 });
  await open(guidedAudio.page, 15, "quick");
  await action(guidedAudio.page, "skip").click();
  assert.match(await title(guidedAudio.page), /伊爾萬邀請你和課長.*試用日語答應/);
  assert.match(await action(guidedAudio.page, "play").textContent(), /播放邀請/);
  assert.equal(await action(guidedAudio.page, "reveal").count(), 0);
  assert.equal(await guidedAudio.page.locator("[data-hy-invite-turn]").isVisible(), false);
  await guidedAudio.page.screenshot({ path: shotDir + "/chromium-375-guided-invitation.png" });
  await guidedAudio.page.locator(".hy-practice select").selectOption("2");
  await action(guidedAudio.page, "play").click();
  await guidedAudio.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    return !media.paused && media.currentTime > 135.15 && media.currentTime < 136;
  }, audio);
  await action(guidedAudio.page, "pause").click();
  assert.match(await action(guidedAudio.page, "play").textContent(), /繼續播放/);
  await action(guidedAudio.page, "play").click();
  const spoken = guidedAudio.page.locator('[data-hy-invite-turn] [data-hy-action="invite-short"]');
  await spoken.waitFor();
  await guidedAudio.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    return media.paused && Math.abs(media.currentTime - 137.95) < .08;
  }, audio);
  assert.equal((await summary(guidedAudio.page)).completedToday, 0);
  assert.equal(await guidedAudio.page.locator("[data-hy-direct-short]").isVisible(), false, "only one advance after the invitation");
  await guidedAudio.page.setViewportSize({ width: 320, height: 568 });
  const turnBox = await spoken.boundingBox();
  assert.ok(turnBox.y >= 0 && turnBox.y + turnBox.height <= 568);
  await guidedAudio.page.screenshot({ path: shotDir + "/chromium-320-guided-your-turn.png" });
  await guidedAudio.page.locator(".hy-practice select").selectOption("1");
  await spoken.click();
  assert.match(await title(guidedAudio.page), /聽這個短語/);
  await guidedAudio.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    const clip = window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7");
    return !media.paused && media.currentTime >= clip.start && media.currentTime < clip.end - .15;
  }, audio);
  assert.equal(await action(guidedAudio.page, "reveal").isEnabled(), false);
  await reveal(guidedAudio.page);
  await guidedAudio.page.setViewportSize({ width: 375, height: 667 });
  await guidedAudio.page.locator(".hy-practice select").selectOption("2");
  await option(guidedAudio.page, known).click();
  assert.equal((await summary(guidedAudio.page)).completedToday, 1);
  assert.match(await guidedAudio.page.locator(".hy-practice-reply").textContent(), /米勒接着轉向中村課長.*兩人一起/);
  assert.match(await action(guidedAudio.page, "play").textContent(), /重播原對答/);
  await guidedAudio.page.screenshot({ path: shotDir + "/chromium-375-guided-reply.png" });
  await action(guidedAudio.page, "play").click();
  await guidedAudio.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    return !media.paused && media.currentTime >= 134.88 && media.currentTime < 136;
  }, audio);
  await guidedAudio.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    return media.paused && Math.abs(media.currentTime - 144.80) < .08;
  }, audio);
  await action(guidedAudio.page, "play").click();
  await action(guidedAudio.page, "next").click();
  assert.equal(await guidedAudio.page.locator(audio).evaluate(media => media.paused && !media.hasAttribute("src")), true);
  await guidedAudio.context.close();
  console.log("PASS real 3.07s invitation, ungraded speaking turn, original short assessment, 9.92s reply, and cancellation");

  const quickMeaning = await makePage(chrome, { width: 375, height: 667 });
  for (const lesson of [13, 14, 16, 17, 18, 19, 20]) {
    const authored = await quickMeaning.page.evaluate(lesson => {
      const deck = window.HiyoriDeck[lesson];
      const [, listening] = deck.quick;
      const card = deck.cards.find(item => item.id === listening);
      return { id: listening, prompt: card.prompt, seconds: card.end - card.start };
    }, lesson);
    const quick = await quickMeaning.page.evaluate(lesson => window.HiyoriPractice.preview(lesson, "quick"), lesson);
    assert.equal(quick.fresh, true);
    assert.equal(quick.nextKind, "choice");
    assert.ok(authored.seconds > 2 && authored.seconds < 18);
    await open(quickMeaning.page, lesson, "quick");
    await action(quickMeaning.page, "skip").click();
    const active = await quickMeaning.page.evaluate(lesson => ({
      id: JSON.parse(localStorage.getItem("jpy5.chapter" + lesson + ".hiyori.activeRun")).quick.entries[1].id,
      preview: window.HiyoriPractice.preview(lesson, "quick"),
    }), lesson);
    assert.equal(active.id, authored.id);
    assert.equal(active.preview.listeningLabel, [13, 19].includes(lesson) ? "單人片段聽辨" : "對話片段聽辨");
    assert.equal(active.preview.nextKind, "listening");
    assert.equal(await title(quickMeaning.page), authored.prompt);
    assert.equal(await quickMeaning.page.locator(".hy-practice-option").count(), 0);
    await action(quickMeaning.page, "text").click();
    await reveal(quickMeaning.page);
    assert.ok(await quickMeaning.page.locator(".hy-practice-option").count() >= 3);
    await action(quickMeaning.page, "close").first().click();
    await quickMeaning.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  }
  await quickMeaning.context.close();
  console.log("PASS fresh quick comprehension, actual preview scope and independent text access across seven lessons");

  const recallPractice = await makePage(chrome, { width: 375, height: 667 });
  for (const lesson of [13, 14, 15, 16, 17, 18, 19, 20]) {
    const original = await recallPractice.page.evaluate(lesson => {
      const card = window.HiyoriDeck[lesson].cards.find(item => item.id === "situation");
      localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
        review: { lesson, mode: "review", index: 0, entries: [{
          id: "situation", retry: true, retryRecallVersion: card.retryRecall.version ?? 1,
        }] },
      }));
      return { prompt: card.prompt, answer: card.answer, recall: card.retryRecall };
    }, lesson);
    await open(recallPractice.page, lesson, "review");
    assert.match(await title(recallPractice.page), /說出空白/);
    const cloze = await recallPractice.page.locator(".hy-practice-recall [lang=ja]").textContent();
    assert.match(cloze, /＿＿/);
    assert.equal(cloze, original.recall.line);
    assert.equal(original.recall.answer, original.answer);
    assert.equal(await recallPractice.page.locator(".hy-practice-option").count(), 0);
    assert.equal(await recallPractice.page.locator(".hy-practice-original").getAttribute("open"), null);
    if (lesson === 15) {
      assert.equal(cloze, "このイベントでは、＿＿。");
      assert.match(original.recall.options[original.recall.answer], /保護者.*演奏.*子ども.*楽器/u);
      assert.match(original.recall.options[0], /子ども.*演奏.*保護者.*楽器/u);
      assert.match(original.recall.feedback[0], /家長と子ども|家長和孩子.*對調/u);
      assert.match(original.recall.explanation, /だけでなく.*だけじゃなく.*口語/u);
    }
    await reveal(recallPractice.page);
    await option(recallPractice.page, original.answer).click();
    assert.match(await recallPractice.page.locator("[data-hy-feedback]").textContent(), /答對了/);
    assert.equal(await recallPractice.page.locator(".hy-practice-solution > span").textContent(), original.recall.options[original.answer]);
    assert.equal(await recallPractice.page.locator(".hy-practice-recall-solution").textContent(),
      cloze.replace("＿＿", original.recall.options[original.answer]));
    await action(recallPractice.page, "close").first().click();
    await recallPractice.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  }
  await recallPractice.page.evaluate(() => {
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "situation", retry: true, order: [1, 2, 0] }] },
    }));
  });
  await open(recallPractice.page, 15, "review");
  assert.match(await title(recallPractice.page), /招待客人.*太鼓/);
  assert.equal(await recallPractice.page.locator(".hy-practice-context-speaker").textContent(), "你邀請客人");
  assert.equal(await recallPractice.page.locator(".hy-practice-recall").count(), 0);
  await reveal(recallPractice.page);
  assert.match(await option(recallPractice.page, 2).textContent(), /太鼓の演奏.*体験/);
  await action(recallPractice.page, "close").first().click();
  await recallPractice.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  const v1 = await recallPractice.page.evaluate(() => {
    const { retryRecall } = window.HiyoriDeck[15].cards.find(card => card.id === "situation");
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{
        id: "situation", retry: true, retryRecallVersion: 1, order: [1, 0, 2],
      }] },
    }));
    return retryRecall.legacy.legacy;
  });
  await open(recallPractice.page, 15, "review");
  assert.equal(await recallPractice.page.locator(".hy-practice-recall [lang=ja]").textContent(), v1.line);
  await reveal(recallPractice.page);
  await option(recallPractice.page, v1.answer).click();
  assert.equal(await recallPractice.page.locator(".hy-practice-solution > span").textContent(), v1.options[v1.answer]);
  await action(recallPractice.page, "close").first().click();
  await recallPractice.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  const v2 = await recallPractice.page.evaluate(() => {
    const { retryRecall } = window.HiyoriDeck[15].cards.find(card => card.id === "situation");
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{
        id: "situation", retry: true, retryRecallVersion: 2, order: [2, 1, 0],
      }] },
    }));
    return retryRecall.legacy;
  });
  await open(recallPractice.page, 15, "review");
  assert.equal(await recallPractice.page.locator(".hy-practice-recall [lang=ja]").textContent(), v2.line);
  await reveal(recallPractice.page);
  await option(recallPractice.page, v2.answer).click();
  assert.equal(await recallPractice.page.locator(".hy-practice-solution > span").textContent(), v2.options[v2.answer]);
  await action(recallPractice.page, "close").first().click();
  await recallPractice.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  const misread = await recallPractice.page.evaluate(() => {
    const { retryRecall } = window.HiyoriDeck[15].cards.find(card => card.id === "situation");
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{
        id: "situation", retry: true, retryRecallVersion: retryRecall.version ?? 1,
      }] },
    }));
    return retryRecall.feedback[0];
  });
  await open(recallPractice.page, 15, "review");
  await reveal(recallPractice.page);
  await option(recallPractice.page, 0).click();
  assert.match(await recallPractice.page.locator("[data-hy-feedback]").textContent(), /再留意/);
  assert.ok((await recallPractice.page.locator("[data-hy-feedback]").textContent()).includes(misread));
  await recallPractice.context.close();
  console.log("PASS all eight authored recall fragments, contextual wrong feedback and resumed older choices");

  const narrow = await makePage(chrome, { width: 320, height: 568 });
  await open(narrow.page, 15, "quick");
  await reveal(narrow.page);
  const optionsCue = narrow.page.locator('[data-hy-scroll-cue="options"]');
  const lastChoice = narrow.page.locator(".hy-practice-option").last();
  const choices = await lastChoice.boundingBox();
  const optionsPane = await narrow.page.locator(".hy-practice-scroll").boundingBox();
  assert.ok(choices.y + choices.height <= 568);
  if (choices.y + choices.height > optionsPane.y + optionsPane.height + 6) {
    await optionsCue.waitFor({ state: "visible" });
    assert.match(await optionsCue.textContent(), /捲動.*選項/);
  }
  await narrow.page.locator(".hy-practice-option").first().focus();
  await narrow.page.keyboard.press("Tab");
  await narrow.page.keyboard.press("Tab");
  assert.equal(await lastChoice.evaluate(element => document.activeElement === element), true);
  await optionsCue.waitFor({ state: "hidden" });
  await option(narrow.page, 0).click();
  const next = await action(narrow.page, "next").boundingBox();
  assert.ok(next.y + next.height <= 568 && next.y >= 0, "advance remains visible with lengthy feedback");
  const collapsedPrompt = narrow.page.locator(".hy-practice-original");
  assert.equal(await collapsedPrompt.getAttribute("open"), null);
  assert.ok((await narrow.page.locator(".hy-practice-solution").boundingBox()).y < next.y);
  const rationale = narrow.page.locator("[data-hy-feedback] .hy-practice-chosen .hy-practice-option-rationale");
  assert.match(await rationale.textContent(), /錯因.*後半句說不能試打/);
  assert.equal(await narrow.page.locator(".hy-practice-chosen mark").textContent(), "体験はできません");
  assert.equal(await narrow.page.locator(".hy-practice-solution mark").textContent(), "体験もできます");
  assert.match(await narrow.page.locator(".hy-practice-solution").textContent(), /^參考答案/);
  const decoded = await rationale.boundingBox();
  assert.ok(decoded.y + decoded.height <= next.y, "correct answer and full option rationale remain visible at 320×568");
  await narrow.page.screenshot({ path: shotDir + "/chromium-320-feedback-first.png" });
  await collapsedPrompt.locator("summary").click();
  assert.match(await collapsedPrompt.textContent(), /招待客人.*太鼓/);
  await collapsedPrompt.locator("summary").click();
  const inlineReference = narrow.page.locator("[data-hy-feedback] .hy-practice-reference");
  await inlineReference.locator("summary").click();
  assert.match(await inlineReference.textContent(), /野菜も食べなければ/);
  await narrow.page.screenshot({ path: shotDir + "/chromium-320-sticky-feedback.png" });
  await narrow.page.locator("[data-hy-source]").click();
  await narrow.page.waitForURL("**/chapter-15-notes.html#ch15-grammar-dakejanaku");
  await narrow.page.locator("#ch15-grammar-dakejanaku").waitFor();
  const sourceReturn = await narrow.page.evaluate(() => JSON.parse(sessionStorage.getItem("jpy5-hiyori-return-v1")));
  assert.deepEqual(sourceReturn, { owner: "guest", from: "/", target: "/chapter-15-notes.html#ch15-grammar-dakejanaku",
    position: 1, label: "返回練習", at: first });
  await narrow.page.goBack();
  await narrow.page.waitForFunction(() => sessionStorage.getItem("jpy5-hiyori-return-v1") === null);
  await narrow.page.locator("#hy-practice[open] [data-hy-feedback]").waitFor();
  assert.match(await narrow.page.locator("[data-hy-feedback]").textContent(), /後半句說不能試打/);
  await narrow.page.keyboard.press("Escape");
  await narrow.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  assert.equal(await narrow.page.evaluate(token => {
    sessionStorage.setItem("jpy5-hiyori-return-v1", JSON.stringify(token));
    window.dispatchEvent(new Event("hy:owner"));
    return sessionStorage.getItem("jpy5-hiyori-return-v1");
  }, sourceReturn), null);

  await open(narrow.page, 14, "quick");
  for (let index = 0; index < 3; index++) await action(narrow.page, "skip").click();
  assert.match(await title(narrow.page), /已完成 0／3/);
  assert.match(await narrow.page.locator(".hy-practice-step").textContent(), /本輪未作答/);
  assert.equal(await narrow.page.locator(".hy-practice-recap-answers").count(), 0);
  assert.match(await action(narrow.page, "quick").textContent(), /先試一題/);
  assert.equal((await summary(narrow.page, 14)).completedToday, 0);
  await narrow.context.close();

  const forecast = await makePage(chrome, { width: 360, height: 760 });
  await open(forecast.page, 15, "quick");
  await reveal(forecast.page);
  await option(forecast.page, 0).click();
  const layout = await forecast.page.evaluate(() => {
    const pane = document.querySelector(".hy-practice-scroll");
    const heading = document.querySelector("#hy-practice-title").getBoundingClientRect();
    const next = document.querySelector('[data-hy-action="next"]').getBoundingClientRect();
    return { scroll: pane.scrollTop, heading: heading.top, top: pane.getBoundingClientRect().top,
      nextBottom: next.bottom, nextHeight: next.height };
  });
  assert.equal(layout.scroll, 0, "wrong answer keeps the complete prompt above the feedback");
  assert.ok(layout.heading >= layout.top && layout.nextBottom <= 760 && layout.nextHeight >= 44);
  await forecast.page.screenshot({ path: shotDir + "/chromium-360-feedback-prompt.png" });
  await forecast.page.locator(".hy-practice-scroll").evaluate(pane => { pane.scrollTop = pane.scrollHeight; });
  await forecast.page.waitForFunction(() => document.querySelector("[data-hy-scroll-cue]").hidden);
  await action(forecast.page, "next").click();
  await action(forecast.page, "text").click();
  await reveal(forecast.page);
  await option(forecast.page, known).click();
  await action(forecast.page, "next").click();
  await reveal(forecast.page);
  await recordSelf(forecast.page);
  await action(forecast.page, "next").click();
  await reveal(forecast.page);
  await option(forecast.page, 2).click();
  await action(forecast.page, "next").click();
  const tomorrowForecast = await summary(forecast.page);
  assert.equal(tomorrowForecast.due, 0);
  assert.equal(tomorrowForecast.nextDue, tomorrow);
  assert.deepEqual(tomorrowForecast.upcomingItems.map(({ id, date, category }) => [id, date, category]).sort(), [
    ["dialogue-7", tomorrow, "audio"], ["situation", tomorrow, "recovery"], ["transfer", tomorrow, "self"],
  ]);
  const dateGroup = forecast.page.locator('[data-hy-review-date="' + tomorrow + '"] > summary');
  assert.match(await dateGroup.textContent(), /3 題.*1 題補聽.*1 題開口自評.*1 題更正後再想/);
  assert.match(await forecast.page.locator(".hy-practice-results").textContent(), /首次文字代練答對1／1/);
  await forecast.page.screenshot({ path: shotDir + "/chromium-360-complete-forecast.png" });
  await forecast.context.close();

  const compare = await makePage(chrome, { width: 390, height: 844 });
  await open(compare.page, 15, "quick");
  await reveal(compare.page);
  await option(compare.page, 2).click();
  await action(compare.page, "next").click();
  await action(compare.page, "skip").click();
  const unrelated = "お菓子を買えるだけじゃなく、車も買えます。";
  await compare.page.locator("[data-hy-draft]").fill(unrelated);
  await reveal(compare.page);
  assert.equal(await action(compare.page, "self").count(), 0);
  assert.match(await compare.page.locator("[data-hy-cue-missing]").textContent(), /親手做陶器/);
  assert.equal(await compare.page.locator(".hy-practice-own-line").textContent(), unrelated);
  await compare.page.screenshot({ path: shotDir + "/chromium-390-production-missed-pottery.png" });
  await action(compare.page, "focus-draft").click();
  const field = compare.page.locator("[data-hy-draft]");
  await field.fill("お菓子を買えるだけじゃなく、陶芸もできないよ。");
  assert.match(await compare.page.locator("[data-hy-polarity]").textContent(), /核對肯定與否定/);
  assert.equal(await action(compare.page, "self").count(), 0);
  assert.equal(await action(compare.page, "audit-submit").isVisible(), false, "a flagged draft leads with editing");
  assert.equal(await compare.page.locator(".hy-practice-inline-sample > .hy-practice-model").isVisible(), true, "the automatic comparison stays accessible when editing");
  await compare.page.screenshot({ path: shotDir + "/chromium-390-production-negative.png" });
  await field.fill("お菓子を買えるだけじゃなく、陶器もできです。");
  assert.match(await compare.page.locator("[data-hy-verb-form]").textContent(), /核對接續.*禮貌形用「ます」/);
  await field.fill("お菓子を買えるだけじゃなく、陶器は作れません。");
  assert.match(await compare.page.locator("[data-hy-cue-missing]").filter({ hasText: "親手做陶器" }).textContent(), /親手做陶器.*再核對/);
  await field.fill(unrelated);
  await action(compare.page, "focus-draft").click();
  await showChecklist(compare.page);
  if (await action(compare.page, "show-example").last().isVisible()) await action(compare.page, "show-example").last().click();
  assert.match(await compare.page.locator(".hy-practice-model .hy-practice-example").first().textContent(), /器.*作れる|器.*作ることもできる|陶芸.*作れる/);
  const firstMeaning = compare.page.locator("[data-hy-audit-check]").first();
  await firstMeaning.check();
  assert.match(await compare.page.locator("#hy-audit-status").textContent(), /已核對 1／4/);
  assert.equal(await action(compare.page, "audit-submit").count(), 1);
  await markAuditAgain(compare.page);
  await action(compare.page, "next").click();
  const retryFocus = await compare.page.locator(".hy-practice-review-cue").textContent();
  assert.match(retryFocus, /親手做陶器.*重說完整句，再核對全部 4 項/);
  assert.doesNotMatch(retryFocus, /買到或找到在賣的點心/);
  await compare.page.locator("[data-hy-draft]").fill("和菓子が手に入り、磁器の制作にも参加できます。");
  await reveal(compare.page);
  assert.match(await compare.page.locator("[data-hy-prior-miss]").first().textContent(), /親手做陶器.*前次待練/);
  assert.match(await action(compare.page, "audit-again").textContent(), /有項未肯定|明天再試/);
  await recordSelf(compare.page);
  assert.equal((await summary(compare.page)).resumable, false, "final feedback retires the draft immediately");
  assert.match(await title(compare.page), /已完成 2／3/);
  assert.equal(await action(compare.page, "next").count(), 0, "a final self-rating goes directly to the recap");
  await compare.page.getByText("對照這次和上次的句子").click();
  assert.match(await compare.page.locator(".hy-practice-reference").filter({ hasText: "對照這次和上次的句子" }).textContent(), /車も買えます.*磁器の制作にも参加できます/);
  assert.equal(await compare.page.evaluate(() =>
    [localStorage, sessionStorage].some(storage => JSON.stringify(storage).includes("車も買えます") || JSON.stringify(storage).includes("磁器の制作にも参加できます"))
  ), false);
  assert.match(await compare.page.locator(".hy-practice-results").textContent(), /看示例後重試並自評1 題/);
  await compare.page.getByText("最後一題的示例與資料").click();
  await compare.page.locator("[data-hy-source]").click();
  await compare.page.waitForURL("**/chapter-15-notes.html#ch15-grammar-dakejanaku");
  await compare.page.goBack();
  await compare.page.locator("#hy-practice[open] #hy-practice-title").waitFor();
  assert.match(await title(compare.page), /已完成 2／3/, "Back from the final reference restores the recap");
  assert.doesNotMatch(await compare.page.locator(".hy-practice-results").textContent(), /客觀題再試答對|獨立自評|看示例後自評/);
  await compare.page.screenshot({ path: shotDir + "/chromium-390-partial-assisted-recap.png" });
  await compare.page.keyboard.press("Escape");
  await compare.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  assert.equal((await summary(compare.page)).resumable, false);
  await compare.context.close();

  const positiveRecap = await makePage(chrome, { width: 375, height: 667 });
  await open(positiveRecap.page, 15, "quick");
  await reveal(positiveRecap.page);
  await option(positiveRecap.page, 2).click();
  await action(positiveRecap.page, "next").click();
  await positiveRecap.page.locator("[data-hy-direct-short]").click();
  await positiveRecap.page.locator(".hy-practice select").selectOption("2");
  await action(positiveRecap.page, "play").click();
  await reveal(positiveRecap.page);
  await option(positiveRecap.page, known).click();
  await action(positiveRecap.page, "next").click();
  await reveal(positiveRecap.page);
  for (const point of await positiveRecap.page.locator("[data-hy-audit-checklist] li").all()) await point.scrollIntoViewIfNeeded();
  assert.equal(await action(positiveRecap.page, "audit-submit").textContent(), "全部做到");
  await recordSelf(positiveRecap.page);
  const answers = positiveRecap.page.locator(".hy-practice-recap-answers");
  assert.deepEqual(await answers.locator("li").allTextContents(), ["選句答對 1／1", "短句聽辨答對 1／1", "造句自評全部做到"]);
  assert.ok((await answers.boundingBox()).y < 450, "today's actual answers appear before the next-date plan");
  assert.match(await positiveRecap.page.locator(".hy-practice-review-list").textContent(), /下次要練甚麼.*2 題開口自評.*1 題聽辨/);
  assert.match(await positiveRecap.page.locator(".hy-practice-spacing-note").textContent(), /隔一天回想.*調整/);
  await positiveRecap.page.screenshot({ path: shotDir + "/chromium-375-recap-actual-and-next.png" });
  const shortBefore = (await state(positiveRecap.page)).cards["dialogue-7"];
  assert.equal((await summary(positiveRecap.page)).listeningRecovery, null, "first positive is not a correction");
  await (await revealOtherPractice(positiveRecap.page, "invitation-follow-up")).click();
  assert.match(await title(positiveRecap.page), /邀請|提議/);
  assert.equal(await positiveRecap.page.locator(".hy-practice-role-cue").isVisible(), false);
  assert.equal(await action(positiveRecap.page, "reveal").isEnabled(), false);
  await action(positiveRecap.page, "close").first().click();
  await positiveRecap.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  assert.equal((await summary(positiveRecap.page)).resumableMode, "single");
  await open(positiveRecap.page, 15, "single");
  await positiveRecap.page.locator("[data-hy-role-hint] summary").click();
  assert.equal(await positiveRecap.page.locator(".hy-practice-role-cue").isVisible(), true);
  assert.equal(await action(positiveRecap.page, "reveal").isEnabled(), false, "speaker help does not count as listening");
  await positiveRecap.page.locator(".hy-practice select").selectOption("2");
  await action(positiveRecap.page, "play").click();
  await action(positiveRecap.page, "reveal").click({ timeout: 15000 });
  const excerptAnswer = await positiveRecap.page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "invitation-excerpt").answer);
  await option(positiveRecap.page, excerptAnswer).click();
  await action(positiveRecap.page, "next").click();
  assert.deepEqual(await answers.locator("li").allTextContents(), ["對話片段聽辨答對 1／1・提示後答對 1 題"]);
  const separate = await state(positiveRecap.page);
  assert.deepEqual(separate.cards["dialogue-7"], shortBefore);
  assert.equal(separate.cards["invitation-excerpt"].result, "correct");
  assert.equal(separate.cards["invitation-excerpt"].due, tomorrow);
  await positiveRecap.context.close();

  const listeningRecovery = await makePage(chrome, { width: 375, height: 667 });
  await listeningRecovery.page.evaluate(({ key, yesterday, today }) => {
    localStorage.setItem(key, JSON.stringify({ cards: {
      "dialogue-7": { id: "previous-miss", at: yesterday, due: today, level: 0, result: "incorrect", form: 0 },
    } }));
  }, { key, yesterday: first - 86400000, today });
  assert.equal((await summary(listeningRecovery.page)).listeningRecovery, null);
  await open(listeningRecovery.page, 15, "review");
  await listeningRecovery.page.locator(".hy-practice select").selectOption("2");
  await action(listeningRecovery.page, "play").click();
  await reveal(listeningRecovery.page);
  await option(listeningRecovery.page, known).click();
  const repaired = (await state(listeningRecovery.page)).cards["dialogue-7"];
  assert.deepEqual([repaired.result, repaired.recovered, repaired.level, repaired.due], ["correct", true, 1, tomorrow]);
  const credit = (await summary(listeningRecovery.page)).listeningRecovery;
  assert.deepEqual([credit.id, credit.form, credit.at, credit.nextDate], ["dialogue-7", 0, first, tomorrow]);
  await listeningRecovery.page.clock.setFixedTime(new Date(first + 86400000));
  assert.equal((await summary(listeningRecovery.page)).listeningRecovery, null, "the learning credit only says today on its actual day");
  await listeningRecovery.context.close();
  console.log("PASS optional full invitation scores separately and the prior-day listening correction keeps a one-day interval");

  const partial = await makePage(chrome, { width: 375, height: 667 });
  await open(partial.page, 15, "quick");
  await reveal(partial.page);
  await option(partial.page, 0).click();
  await action(partial.page, "next").click();
  await action(partial.page, "text").click();
  await reveal(partial.page);
  await option(partial.page, known).click();
  await action(partial.page, "next").click();
  await action(partial.page, "skip").click();
  assert.equal((await summary(partial.page)).makeUpRemaining, 0, "finish the queued retry before offering make-up");
  await reveal(partial.page);
  await option(partial.page, 2).click();
  await action(partial.page, "next").click();
  assert.match(await title(partial.page), /已完成 2／3/);
  const partialSummary = await summary(partial.page);
  assert.equal(partialSummary.completedToday, 2);
  assert.equal(partialSummary.makeUpRemaining, 1);
  assert.match(await partial.page.locator(".hy-practice-recap-facts").textContent(), /略過 1 題.*待補聽 1 題/);
  assert.deepEqual(await partial.page.locator(".hy-practice-recap-answers li").allTextContents(), ["選句初答 0／1，重試答對", "文字代練答對 1／1"]);
  assert.match(await partial.page.locator(".hy-practice-results").textContent(), /首次客觀題答對0／1.*客觀題再試答對1／1/);
  assert.match(await partial.page.locator('[data-hy-review-date="' + tomorrow + '"] .hy-practice-transitions')
    .filter({ hasText: "太鼓" }).textContent(), /本輪.*太鼓.*下次.*插花展/);
  const primary = partial.page.locator(".hy-practice-recap-actions [data-hy-action]");
  assert.equal(await primary.getAttribute("data-hy-action"), "makeup");
  const primaryBox = await primary.boundingBox();
  assert.ok(primaryBox?.y >= 0 && primaryBox.y + primaryBox.height <= 667);
  const alternate = partial.page.locator('[data-hy-recap-optional] [data-hy-action="supplement"]');
  assert.equal(await alternate.isVisible(), false);
  await partial.page.locator("[data-hy-recap-optional] summary").click();
  assert.equal(await alternate.isVisible(), true);
  await partial.page.locator("[data-hy-recap-optional] summary").click();
  assert.match(await partial.page.locator(".hy-practice-recap-details summary").textContent(), /完整本輪成績/);
  await partial.page.screenshot({ path: shotDir + "/chromium-375-compact-recap.png" });
  await action(partial.page, "makeup").click();
  assert.match(await title(partial.page), /市集/);
  assert.match(await partial.page.locator(".hy-practice-position").textContent(), /1 \/ 1/);
  await reveal(partial.page);
  await recordSelf(partial.page);
  assert.equal((await summary(partial.page)).completedToday, 3);
  assert.equal((await summary(partial.page)).makeUpRemaining, 0);
  assert.equal(await open(partial.page, 15, "makeup"), false);
  await partial.context.close();

  const twoSlots = await makePage(chrome, { width: 375, height: 667 });
  await open(twoSlots.page, 15, "quick");
  await reveal(twoSlots.page);
  await option(twoSlots.page, 2).click();
  await action(twoSlots.page, "next").click();
  await action(twoSlots.page, "skip").click();
  await action(twoSlots.page, "skip").click();
  assert.equal((await summary(twoSlots.page)).makeUpRemaining, 2);
  await twoSlots.page.reload({ waitUntil: "domcontentloaded" });
  await twoSlots.page.waitForFunction(() => window.HiyoriPractice);
  assert.equal((await summary(twoSlots.page)).makeUpRemaining, 2);
  await open(twoSlots.page, 15, "makeup");
  assert.match(await title(twoSlots.page), /先聽/);
  await action(twoSlots.page, "skip").click();
  assert.match(await title(twoSlots.page), /市集/);
  await reveal(twoSlots.page);
  await recordSelf(twoSlots.page);
  assert.equal((await summary(twoSlots.page)).makeUpRemaining, 1, "a repeated skip remains a distinct unfinished slot");
  await action(twoSlots.page, "makeup").click();
  assert.equal((await summary(twoSlots.page)).resumableMode, "makeup");
  await twoSlots.page.clock.setFixedTime(new Date(first + 86400000));
  assert.equal((await summary(twoSlots.page)).makeUpRemaining, 0);
  assert.equal((await summary(twoSlots.page)).resumableMode, null, "an unfinished makeup session expires at local midnight");
  await twoSlots.context.close();

  const negativeAudit = await makePage(chrome, { width: 375, height: 667 });
  await negativeAudit.page.evaluate(({ key, first, today }) => localStorage.setItem(key, JSON.stringify({
    cards: { situation: { id: "previous-taiko", at: first - 86400000, due: today, level: 3, result: "correct", form: 0 } },
  })), { key, first, today });
  await open(negativeAudit.page, 15, "review");
  await negativeAudit.page.locator("[data-hy-draft]").fill("生け花展を見るだけじゃなく、小さな花束も作れません。");
  await reveal(negativeAudit.page);
  assert.equal(await negativeAudit.page.locator(".hy-practice-own-line mark").textContent(), "作れません");
  assert.equal(await negativeAudit.page.locator("[data-hy-audit-checklist]").isVisible(), false);
  assert.equal(await action(negativeAudit.page, "focus-draft").textContent(), "修改原句");
  assert.equal(await action(negativeAudit.page, "focus-draft").evaluate(button => button.classList.contains("hy-practice-button-secondary")), false);
  await negativeAudit.page.screenshot({ path: shotDir + "/chromium-375-flag-first.png" });
  await showChecklist(negativeAudit.page);
  assert.equal(await action(negativeAudit.page, "audit-submit").isDisabled(), true);
  await tickEveryPoint(negativeAudit.page);
  assert.equal(await action(negativeAudit.page, "audit-submit").textContent(), "記下自評");
  assert.equal(await action(negativeAudit.page, "audit-submit").isEnabled(), false);
  assert.equal((await state(negativeAudit.page)).cards.situation.id, "previous-taiko");
  await negativeAudit.page.screenshot({ path: shotDir + "/chromium-375-negative-audit.png" });
  await action(negativeAudit.page, "audit-corrected").click();
  await action(negativeAudit.page, "audit-submit").click();
  assert.match(await negativeAudit.page.locator(".hy-practice-results").textContent(), /核對後自評/);
  assert.doesNotMatch(await negativeAudit.page.locator(".hy-practice-results").textContent(), /獨立自評/);
  assert.equal((await state(negativeAudit.page)).cards.situation.due, tomorrow, "clarified flags do not lengthen an old interval");
  assert.equal((await state(negativeAudit.page)).cards.situation.level, 1);
  await negativeAudit.context.close();
  console.log("PASS 375 recap prioritizes audio, maps today's and next scenarios, resumes up to two skipped quick slots, and requires flag resolution before self-rating");

  const savedDeep = await makePage(chrome, { width: 390, height: 844 });
  await open(savedDeep.page, 15, "deep");
  const before = await savedDeep.page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).deep);
  await action(savedDeep.page, "close").first().click();
  await savedDeep.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await open(savedDeep.page, 15, "quick");
  await reveal(savedDeep.page);
  await option(savedDeep.page, 2).click();
  await action(savedDeep.page, "next").click();
  await action(savedDeep.page, "skip").click();
  await action(savedDeep.page, "skip").click();
  await action(savedDeep.page, "close").first().click();
  await savedDeep.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  const revisedDeep = await savedDeep.page.evaluate(() => window.HiyoriPractice.preview(15, "deep"));
  assert.match(revisedDeep.prompt, /聽這個短語/);
  await open(savedDeep.page, 15, "deep");
  assert.equal(await title(savedDeep.page), revisedDeep.prompt);
  const keptDeep = await savedDeep.page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).deep);
  assert.equal(keptDeep.id, before.id);
  assert.deepEqual([...keptDeep.entries].sort((a, b) => a.id.localeCompare(b.id)), [...before.entries].sort((a, b) => a.id.localeCompare(b.id)));
  assert.equal(keptDeep.entries.at(-1).id, "situation", "untouched earlier duplicate kept for deliberate revisiting");
  await savedDeep.context.close();

  const freshDeep = await makePage(chrome, { width: 375, height: 667 });
  await open(freshDeep.page, 15, "quick");
  await reveal(freshDeep.page);
  await option(freshDeep.page, 2).click();
  await action(freshDeep.page, "next").click();
  await action(freshDeep.page, "text").click();
  await reveal(freshDeep.page);
  await option(freshDeep.page, known).click();
  await action(freshDeep.page, "next").click();
  await reveal(freshDeep.page);
  await recordSelf(freshDeep.page);
  await action(freshDeep.page, "close").first().click();
  await freshDeep.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  const newPlan = await freshDeep.page.evaluate(() => window.HiyoriPractice.preview(15, "deep"));
  assert.deepEqual([newPlan.total, newPlan.fresh], [3, false]);
  assert.deepEqual(newPlan.activities.map(step => step.kind), ["listening", "shadow", "transfer"]);
  await open(freshDeep.page, 15, "deep");
  assert.equal(await title(freshDeep.page), newPlan.prompt);
  assert.match(await title(freshDeep.page), /誰邀請誰/);
  await freshDeep.page.screenshot({ path: shotDir + "/chromium-375-adaptive-deep.png" });
  await action(freshDeep.page, "close").first().click();
  await freshDeep.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  assert.equal((await summary(freshDeep.page)).resumableStaleUnattempted, false);
  assert.equal((await summary(freshDeep.page)).resumableUnattempted, true);
  const sameDayDraft = await freshDeep.page.evaluate(() => window.HiyoriPractice.preview(15, "deep"));
  assert.equal(sameDayDraft.unattempted, true);
  assert.equal(sameDayDraft.startedAt, first);
  assert.ok(sameDayDraft.updatedAt >= first);
  await freshDeep.page.clock.setFixedTime(new Date(first + 86400000));
  const overdue = await summary(freshDeep.page);
  assert.deepEqual([overdue.resumableMode, overdue.resumableStaleUnattempted, overdue.due], ["deep", true, 3]);
  assert.equal(await freshDeep.page.evaluate(() => window.HiyoriPractice.preview(15, "deep").staleUnattempted), true);
  await open(freshDeep.page, 15, "deep");
  assert.match(await title(freshDeep.page), /誰邀請誰/);
  await action(freshDeep.page, "text").click();
  await reveal(freshDeep.page);
  await option(freshDeep.page, 0).click();
  assert.equal((await summary(freshDeep.page)).resumableStaleUnattempted, false);
  await freshDeep.context.close();

  const repeatDeep = await makePage(chrome, { width: 375, height: 667 });
  await repeatDeep.page.evaluate(({ key, first, tomorrow }) => localStorage.setItem(key, JSON.stringify({
    cards: {
      situation: { id: "today-taiko", at: first, due: tomorrow, level: 1, result: "correct", form: 0 },
      "dialogue-7": { id: "today-clip", at: first, due: tomorrow, level: 1, result: "correct", form: 0 },
    },
  })), { key, first, tomorrow });
  await open(repeatDeep.page, 15, "deep");
  for (let index = 0; index < 3; index++) await action(repeatDeep.page, "skip").click();
  await (await revealOtherPractice(repeatDeep.page, "deep-revisit")).click();
  assert.match(await title(repeatDeep.page), /太鼓/);
  assert.match(await repeatDeep.page.locator(".hy-practice-position").textContent(), /1 \/ 2/);
  assert.equal((await summary(repeatDeep.page)).completedToday, 2);
  await repeatDeep.context.close();

  const grammar = await makePage(chrome, { width: 390, height: 844 });
  await grammar.page.evaluate(() => localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
    review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer" }] },
  })));
  await open(grammar.page, 15, "review");
  await grammar.page.locator("[data-hy-draft]").fill("日曜日の市では、お菓子が買えるだけじゃなく、陶芸も体験するができるよ。");
  await reveal(grammar.page);
  assert.equal(await grammar.page.locator(".hy-practice-own-line mark").textContent(), "体験するができる");
  assert.match(await grammar.page.locator("[data-hy-verb-form]").textContent(), /体験することができる.*体験できる/);
  await grammar.page.screenshot({ path: shotDir + "/chromium-390-verb-caution.png" });
  await action(grammar.page, "focus-draft").click();
  const grammarDraft = grammar.page.locator("[data-hy-draft]");
  await grammarDraft.fill("お菓子が買えるだけじゃなく、小さな花束を作ることをできます。");
  assert.match(await grammar.page.locator("[data-hy-verb-form]").textContent(), /ことができます.*こともできます/);
  assert.equal(await grammar.page.locator(".hy-practice-own-line mark").textContent(), "ことをできます");
  assert.equal(await grammar.page.locator(".hy-practice-caution").count(), 1);
  for (const response of ["お菓子が買えるだけじゃなく、陶芸も体験できるよ。",
    "お菓子を買えるだけじゃなく、器を作ることも出来ます。", "お菓子を買えるだけじゃなく、陶器を作ることを学べます。",
    "釉薬を流すことをできるだけ避けます。", "イベントの行事を出来る限り確認します。"]) {
    await grammarDraft.fill(response);
    assert.equal(await grammar.page.locator("[data-hy-verb-form]").count(), 0, response);
  }
  await grammarDraft.fill("お菓子を買いますだけじゃなく、陶器を作りません。");
  assert.match(await grammar.page.locator("[data-hy-additive-attachment]").textContent(), /買うだけじゃなく/);
  assert.match(await grammar.page.locator('[data-hy-polarity="action"]').textContent(), /不做.*訪客可以親手做/);
  assert.deepEqual(await grammar.page.locator(".hy-practice-own-line mark").allTextContents(),
    ["買いますだけじゃなく", "陶器を作りません"]);
  assert.equal(await grammar.page.locator(".hy-practice-caution").count(), 1);
  await grammar.context.close();

  const mixedReview = await makePage(chrome, { width: 390, height: 844 });
  await mixedReview.page.evaluate(({ key, first, today }) => localStorage.setItem(key, JSON.stringify({
    cards: {
      situation: { id: "taiko", at: first - 86400000, due: today, level: 0, result: "incorrect", form: 0 },
      transfer: { id: "market", at: first - 86400000, due: today, level: 0, result: "again", form: 0 },
      "dialogue-7": { id: "heard", at: first - 86400000, due: today, level: 1, result: "correct", form: 0 },
    },
  })), { key, first, today });
  await open(mixedReview.page, 15, "review");
  assert.match(await title(mixedReview.page), /插花展/);
  assert.match(await mixedReview.page.locator(".hy-practice-review-cue").textContent(), /試說一句/);
  assert.doesNotMatch(await mixedReview.page.locator(".hy-practice-review-cue").textContent(), /判斷.*選項/);
  await action(mixedReview.page, "skip").click();
  assert.match(await title(mixedReview.page), /米勒接着向課長說話/);
  await action(mixedReview.page, "skip").click();
  assert.match(await title(mixedReview.page), /圖書館.*借書/);
  await mixedReview.context.close();
  console.log("PASS deep adaptation, unchanged saved draft items, stale empty draft versus due, exact verb caution and spaced-topic interleaving");

  const meaningAudit = await makePage(chrome, { width: 390, height: 844 });
  await meaningAudit.page.evaluate(() => localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
    review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer" }] },
  })));
  await open(meaningAudit.page, 15, "review");
  const meaningDraft = meaningAudit.page.locator("[data-hy-draft]");
  await meaningDraft.fill("お菓子が買えるだけじゃなく、陶器しか売っていません。");
  await reveal(meaningAudit.page);
  await action(meaningAudit.page, "focus-draft").click();
  const samples = [
    ["陶器しか売っていません。", "restriction", "陶器しか売っていません", /範圍限於/],
    ["陶器も自分で作れるとは限らないよ。", "hedge", "作れるとは限らない", /未必如此/],
    ["陶器を造れるわけではないよ。", "denial", "造れるわけではない", /否定前面的說法/],
    ["陶芸を出来る訳じゃありません。", "denial", "出来る訳じゃありません", /否定前面的說法/],
    ["とうきしかうっていません。", "restriction", "とうきしかうっていません", /範圍限於/],
    ["陶芸も出来ないわけじゃないよ。", "double", "出来ないわけじゃない", /兩層否定/],
    ["陶芸もつくれないことはないよ。", "double", "つくれないことはない", /並非完全做不到/],
    ["陶芸の体験もできません。", "direct", "できません", /否定形/],
  ];
  for (const [tail, scope, selected, note] of samples) {
    await meaningDraft.fill("お菓子が買えるだけじゃなく、" + tail);
    assert.equal(await meaningAudit.page.locator("[data-hy-polarity]").getAttribute("data-hy-polarity"), scope);
    assert.equal(await meaningAudit.page.locator(".hy-practice-own-line mark").textContent(), selected);
    assert.match(await meaningAudit.page.locator("[data-hy-polarity]").textContent(), note);
  }
  for (const acceptable of [
    "お菓子が買えるだけじゃなく、陶器も自分で作れます。",
    "お菓子が買えるだけでなく、自分で器も作れます。",
    "おやつを買うだけではなく、陶芸体験もできます。",
    "お菓子も買えます。それだけではない。陶器も作れます。",
    "お菓子が買えるだけでなく、陶芸も体験してみませんか。",
    "お菓子が買えます。一緒に陶芸にも参加しませんか。",
    "ここでは陶芸も体験できないでしょうか。",
    "人気のお菓子が買えるし、そこでは陶芸の体験ができるのではないでしょうか。",
    "しかも陶芸の展示も楽しめます。",
  ]) {
    await meaningDraft.fill(acceptable);
    assert.equal(await meaningAudit.page.locator("[data-hy-polarity]").count(), 0, acceptable);
  }
  await meaningDraft.fill("車も買えます。");
  await action(meaningAudit.page, "focus-draft").click();
  await showChecklist(meaningAudit.page);
  await markAuditAgain(meaningAudit.page);
  await action(meaningAudit.page, "next").click();
  const coachedRetry = await meaningAudit.page.locator(".hy-practice-review-cue").textContent();
  assert.match(coachedRetry, /上次未逐項核對，今次先重說完整句/);
  assert.doesNotMatch(coachedRetry, /這次先補|點心/);
  assert.doesNotMatch(coachedRetry, /買點心、可親手做陶器|だけじゃなく|器も作れるよ/);
  assert.equal(await meaningAudit.page.locator(".hy-practice-clue").count(), 0);
  await action(meaningAudit.page, "hint").click();
  assert.match(await meaningAudit.page.locator(".hy-practice-clue").textContent(), /だけじゃなく/);
  await meaningAudit.context.close();

  const handoff = await makePage(chrome, { width: 375, height: 667 });
  await handoff.page.evaluate(() => localStorage.setItem("jpy5.chapter19.hiyori.activeRun", JSON.stringify({
    review: { lesson: 19, mode: "review", index: 0, entries: [{ id: "transfer-next" }] },
  })));
  await open(handoff.page, 19, "review");
  await handoff.page.locator("[data-hy-draft]").fill("田中さんは昨日話しました。");
  await reveal(handoff.page);
  assert.match(await handoff.page.locator(".hy-practice-caution").textContent(), /輪到誰.*簡短發言/);
  await markAuditAgain(handoff.page);
  assert.match(await handoff.page.locator("[data-hy-feedback]").textContent(), /未逐項核對/);
  await action(handoff.page, "next").click();
  const handoffCue = await handoff.page.locator(".hy-practice-review-cue").textContent();
  assert.match(handoffCue, /上次未逐項核對，今次先重說完整句/);
  assert.doesNotMatch(handoffCue, /輪到誰|簡短發言|句式和動詞|一言お願いします/);
  assert.equal(await handoff.page.locator(".hy-practice-clue").count(), 0);
  await reveal(handoff.page);
  assert.equal(await handoff.page.locator("[data-hy-prior-miss]").count(), 0);
  await markAuditAgain(handoff.page, "明天再試");
  await action(handoff.page, "next").click();
  assert.match(await handoff.page.locator(".hy-practice-recap-answers").textContent(), /未核對要點・待再練/);
  assert.doesNotMatch(await handoff.page.locator(".hy-practice-recap-answers").textContent(), /0／[234] 項/);
  await handoff.context.close();

  for (const variantInput of [
    [1, "今日は生け花の展示をご覧になれるだけでなく、小さな花束もお作りいただけます。"],
    [1, "生け花展をご覧になれますし、ご自分で小さな花束も作れます。"],
    [2, "当ホテルでは朝食だけでなく、夜には駅までの無料送迎バスもございます。"],
  ]) {
    const politeVariant = await makePage(chrome, { width: 390, height: 844 });
    await politeVariant.page.evaluate(form => localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "situation", form }] },
    })), variantInput[0]);
    await open(politeVariant.page, 15, "review");
    await politeVariant.page.locator("[data-hy-draft]").fill(variantInput[1]);
    await reveal(politeVariant.page);
    assert.equal(await politeVariant.page.locator("[data-hy-audit-resolution]").count(), 0, variantInput[1]);
    await recordSelf(politeVariant.page);
    assert.match(await politeVariant.page.locator(".hy-practice-results").textContent(), /獨立自評/);
    await politeVariant.context.close();
  }
  console.log("PASS scoped restrictions, hedges and double negation; benign offers and native keigo remain free of polarity penalties");

  const single = await makePage(chrome, { width: 375, height: 667 });
  await single.page.evaluate(({ key, first, tomorrow }) => localStorage.setItem(key, JSON.stringify({
    cards: {
      situation: { id: "answered-one", at: first, due: tomorrow, level: 1, result: "correct", form: 0 },
      "dialogue-7": { id: "answered-two", at: first, due: tomorrow, level: 1, result: "correct", form: 0 },
    },
  })), { key, first, tomorrow });
  const onePlan = await single.page.evaluate(() => window.HiyoriPractice.preview(15, "single"));
  assert.equal(onePlan.total, 1);
  assert.doesNotMatch(onePlan.prompt, /太鼓|這個短語/);
  await open(single.page, 15, "single");
  assert.equal(await title(single.page), onePlan.prompt);
  assert.match(await single.page.locator(".hy-practice-position").textContent(), /1 \/ 1/);
  assert.equal((await summary(single.page)).completedToday, 2);
  const oneCard = await single.page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).single.entries[0].id;
    return window.HiyoriDeck[15].cards.find(card => card.id === id);
  });
  assert.notEqual(oneCard.id, "situation");
  assert.notEqual(oneCard.id, "dialogue-7");
  await reveal(single.page);
  if (oneCard.kind === "choice") {
    await option(single.page, oneCard.answer).click();
    await action(single.page, "next").click();
  } else await recordSelf(single.page);
  assert.match(await title(single.page), /已完成 1／1/);
  assert.equal((await summary(single.page)).completedToday, 3);
  await single.context.close();
  console.log("PASS optional single-question session reaches the remaining daily target without repeats or automatic extra work");

  for (const width of [320, 375, 390]) {
    const photoAudit = await makePage(chrome, { width, height: width === 320 ? 568 : 667 });
    await photoAudit.page.evaluate(({ key, first, today }) => localStorage.setItem(key, JSON.stringify({
      cards: { transfer: { id: "photo-due", at: first - 86400000, due: today, level: 3, result: "self", form: 1 } },
    })), { key, first, today });
    await open(photoAudit.page, 15, "review");
    const photoDraft = photoAudit.page.locator("[data-hy-draft]");
    await photoDraft.fill("写真が見られるだけじゃなく、カメラも買えますよ。");
    await reveal(photoAudit.page);
    assert.match(await photoAudit.page.locator("[data-hy-substitution]").textContent(), /買相機.*攝影師交談/);
    assert.match(await photoAudit.page.locator(".hy-practice-own-line mark").textContent(), /カメラも買え/);
    assert.equal(await photoAudit.page.locator(".hy-practice-caution").count(), 1);
    assert.equal(await photoAudit.page.locator("[data-hy-audit-checklist]").isVisible(), false);
    const warning = await photoAudit.page.locator("[data-hy-substitution]").boundingBox();
    const sticky = await photoAudit.page.locator(".hy-practice-audit-bar").boundingBox();
    assert.ok(warning.y + warning.height <= sticky.y, "warning and repair action remain visible");
    await photoAudit.page.screenshot({ path: shotDir + "/chromium-" + width + "-substitution-repair.png" });

    if (width === 390) {
      await action(photoAudit.page, "focus-draft").click();
      await photoDraft.fill("写真の展示が見られるだけでなく、作品を撮影した方に質問もできます。カメラも買えます。");
      assert.equal(await photoAudit.page.locator("[data-hy-substitution]").count(), 0, "expected idea plus an extra idea is accepted");
      await action(photoAudit.page, "focus-draft").click();
      assert.equal(await photoAudit.page.locator("[data-hy-audit-checklist]").isVisible(), true);
    } else {
      await showChecklist(photoAudit.page);
      const firstCheck = photoAudit.page.locator("[data-hy-audit-check]").first();
      assert.equal(await firstCheck.evaluate(element => document.activeElement === element), true);
      const firstPoint = await firstCheck.boundingBox();
      const pane = await photoAudit.page.locator(".hy-practice-scroll").boundingBox();
      assert.ok(firstPoint.y >= pane.y && firstPoint.y + firstPoint.height <= pane.y + pane.height);
      assert.match(await photoAudit.page.locator("#hy-audit-status").textContent(), /^未核對要點/);
      await tickEveryPoint(photoAudit.page);
      assert.equal(await action(photoAudit.page, "audit-submit").isEnabled(), false);
      assert.equal((await state(photoAudit.page)).cards.transfer.id, "photo-due", "checkboxes alone cannot bypass a strong flag");
      await action(photoAudit.page, "audit-corrected").click();
    }
    await recordSelf(photoAudit.page);
    assert.match(await photoAudit.page.locator(".hy-practice-results").textContent(), /看示例後自評/);
    assert.doesNotMatch(await photoAudit.page.locator(".hy-practice-results").textContent(), /獨立自評/);
    assert.equal((await state(photoAudit.page)).cards.transfer.due, tomorrow);
    await photoAudit.context.close();
  }

  const potteryAudit = await makePage(chrome, { width: 320, height: 568 });
  await potteryAudit.page.evaluate(() => {
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer" }] },
    }));
  });
  await open(potteryAudit.page, 15, "review");
  await potteryAudit.page.locator("[data-hy-draft]").fill("お菓子が買えるだけじゃなく、陶芸も買えるよ。");
  await reveal(potteryAudit.page);
  assert.equal(await potteryAudit.page.locator(".hy-practice-own-line mark").textContent(), "陶芸も買えるよ");
  assert.match(await potteryAudit.page.locator("[data-hy-substitution]").textContent(), /買成品.*親手做/);
  await showChecklist(potteryAudit.page);
  await tickEveryPoint(potteryAudit.page);
  assert.equal(await action(potteryAudit.page, "audit-submit").isEnabled(), false);
  await action(potteryAudit.page, "focus-draft").click();
  await potteryAudit.page.locator("[data-hy-draft]").fill("お菓子が買えるだけじゃなく、陶芸も購入できる。");
  assert.equal(await potteryAudit.page.locator(".hy-practice-own-line mark").textContent(), "陶芸も購入できる");
  await potteryAudit.page.locator("[data-hy-draft]").fill("お菓子が買えるだけじゃなく、ろくろで茶碗も作れるよ。陶器も購入できる。");
  assert.equal(await potteryAudit.page.locator("[data-hy-substitution]").count(), 0);
  await potteryAudit.context.close();

  const hintAudit = await makePage(chrome, { width: 390, height: 844 });
  await hintAudit.page.evaluate(({ key, first, today }) => localStorage.setItem(key, JSON.stringify({
    cards: { transfer: { id: "photo-alternate", at: first - 86400000, due: today, level: 3, result: "self", form: 1 } },
  })), { key, first, today });
  await open(hintAudit.page, 15, "review");
  await hintAudit.page.locator("[data-hy-draft]").fill("写真を鑑賞するだけでなく、作者とも交流できます。カメラも買えるそうです。");
  await reveal(hintAudit.page);
  assert.equal(await hintAudit.page.locator("[data-hy-substitution]").count(), 0);
  assert.equal(await action(hintAudit.page, "audit-review").isVisible(), false);
  assert.equal(await hintAudit.page.locator("[data-hy-audit-checklist]").isVisible(), true);
  await hintAudit.page.locator("[data-hy-audit-advice] summary").click();
  await hintAudit.page.waitForFunction(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).review.entries[0].checkedAfter);
  await recordSelf(hintAudit.page);
  const checkedMetrics = await hintAudit.page.locator(".hy-practice-results").textContent();
  assert.match(checkedMetrics, /作答後查證並自評/);
  assert.doesNotMatch(checkedMetrics, /提示後自評|獨立自評/);
  await hintAudit.context.close();
  console.log("PASS compact scoped substitutions, open-to-edit and oral confirmation, optional guide records assistance, and valid additions stay eligible");

  const marketAudit = await makePage(chrome, { width: 375, height: 667 });
  await marketAudit.page.evaluate(() => localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
    review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer" }] },
  })));
  await open(marketAudit.page, 15, "review");
  const marketDraft = marketAudit.page.locator("[data-hy-draft]");
  await marketDraft.fill("日曜市ではお菓子を買うだけじゃなく、陶芸を作ります。");
  await reveal(marketAudit.page);
  assert.match(await marketAudit.page.locator("[data-hy-market-connector]").textContent(), /後半句.*も.*可以做/);
  const phrase = marketAudit.page.locator(".hy-practice-repair-phrase");
  assert.equal(await phrase.getAttribute("open"), null);
  assert.equal(await phrase.locator("[lang=ja]").isVisible(), false);
  await phrase.locator("summary").click();
  assert.match(await phrase.locator("[lang=ja]").textContent(), /器を作ることもできるよ/);
  await showChecklist(marketAudit.page);
  const line = await marketAudit.page.locator(".hy-practice-own-line").boundingBox();
  const pane = await marketAudit.page.locator(".hy-practice-scroll").boundingBox();
  assert.ok(line.y >= pane.y, "continuing to the audit keeps the original sentence visible");
  const firstCriterion = marketAudit.page.locator("[data-hy-audit-check]").first();
  assert.equal(await firstCriterion.evaluate(element => document.activeElement === element), true);
  const criterionBox = await firstCriterion.boundingBox();
  assert.ok(criterionBox.y >= pane.y && criterionBox.y + criterionBox.height <= pane.y + pane.height);
  if (await action(marketAudit.page, "show-example").isVisible()) await action(marketAudit.page, "show-example").click();
  assert.equal(await marketAudit.page.locator(".hy-practice-inline-sample > .hy-practice-model").isVisible(), true);
  assert.ok((await marketAudit.page.locator(".hy-practice-own-line").boundingBox()).y >= pane.y);
  await marketAudit.page.screenshot({ path: shotDir + "/chromium-375-focused-market-repair.png" });
  await action(marketAudit.page, "focus-draft").click();
  await marketDraft.fill("お菓子が買えるだけじゃなく、陶芸もできるでした。");
  assert.match(await marketAudit.page.locator("[data-hy-verb-form]").textContent(), /できるよ.*できます.*でした/);
  assert.equal(await marketAudit.page.locator(".hy-practice-own-line mark").textContent(), "できるでした");
  await marketDraft.fill("お菓子が買えるだけじゃなく、陶芸も体験できます。");
  assert.equal(await marketAudit.page.locator("[data-hy-verb-form], [data-hy-register]").count(), 0);
  assert.match(await marketAudit.page.locator("[data-hy-audit-checklist]").textContent(), /熟朋友.*できるよ.*できます/);
  await marketDraft.fill("甘いものが買えるだけじゃなく、陶芸も体験できるよ。");
  await action(marketAudit.page, "focus-draft").click();
  assert.equal(await marketAudit.page.locator("[data-hy-calibration]").count(), 0);
  await action(marketAudit.page, "focus-draft").click();
  await marketDraft.fill("お菓子が買えるだけじゃなく、陶芸も体験できました。");
  assert.equal(await marketAudit.page.locator("[data-hy-verb-form]").count(), 0);
  await marketAudit.context.close();

  const fluentAudit = await makePage(chrome, { width: 375, height: 667 });
  for (const lesson of [13, 14, 15, 16, 17, 18, 19, 20]) {
    const material = await fluentAudit.page.evaluate(lesson => {
      localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
        review: { lesson, mode: "review", index: 0, entries: [{ id: "transfer" }] },
      }));
      return window.HiyoriDeck[lesson].cards.find(card => card.id === "transfer");
    }, lesson);
    await fluentAudit.page.setViewportSize(lesson === 20 ? { width: 1280, height: 900 } : { width: 375, height: 667 });
    await open(fluentAudit.page, lesson, "review");
    const typed = lesson % 2 === 1;
    if (typed) await fluentAudit.page.locator("[data-hy-draft]").fill(material.example);
    await reveal(fluentAudit.page);
    const checklist = fluentAudit.page.locator("[data-hy-audit-checklist]");
    const save = action(fluentAudit.page, "audit-submit");
    assert.equal(await action(fluentAudit.page, "audit-review").isVisible(), false, "clean audit needs no separate repair, lesson " + lesson);
    const response = fluentAudit.page.locator(typed ? ".hy-practice-own-line" : ".hy-practice-audit-note");
    assert.match(await response.textContent(), typed ? /\S+/ : /剛才說的句子/);
    const checklistLabel = await checklist.locator('ul[aria-labelledby="hy-audit-instruction"]').textContent();
    assert.match(checklistLabel, /句|動詞|語氣|禮貌|だけじゃなく/);
    if (lesson === 15) assert.match(checklistLabel, /だけじゃなく…も.*朋友之間的語氣/);
    assert.match(await fluentAudit.page.locator("#hy-audit-status").textContent(), /逐項對照|不肯定的要點可留空|向下看所有要點/);
    assert.match(await save.textContent(), /全部做到|記下自評/);
    assert.equal(await fluentAudit.page.locator("[data-hy-audit-check]:visible").count(), 0, "matching typed and oral attempts start with plain text criteria");
    assert.equal(await fluentAudit.page.locator("[data-hy-audit-check]:checked").count(), 0);
    const bounds = await save.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= (lesson === 20 ? 900 : 667));
    if (lesson === 15 || lesson === 20) {
      await fluentAudit.page.screenshot({ path: shotDir + (lesson === 15 ? "/chromium-375-clean-self-audit.png" : "/chromium-desktop-oral-self-audit.png") });
    }
    for (const row of await checklist.locator("li").all()) await row.scrollIntoViewIfNeeded();
    await fluentAudit.page.waitForFunction(() => !document.querySelector('[data-hy-action="audit-submit"]').disabled);
    assert.match(await save.textContent(), /全部做到/);
    await save.click();
    assert.match(await fluentAudit.page.locator(".hy-practice-results").textContent(), /獨立自評/);
    assert.match(await fluentAudit.page.locator(".hy-practice-recap-answers").textContent(), /自評全部做到/);
    assert.doesNotMatch(await fluentAudit.page.locator(".hy-practice-recap-answers").textContent(), /核對 [0-9]/);
    await action(fluentAudit.page, "close").first().click();
    await fluentAudit.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  }
  console.log("PASS one explicit all-points confirmation for authored oral and typed responses across all eight lessons");

  await fluentAudit.page.setViewportSize({ width: 375, height: 667 });
  await fluentAudit.page.evaluate(() => {
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer", form: 1 }] },
    }));
  });
  await open(fluentAudit.page, 15, "review");
  await fluentAudit.page.locator("[data-hy-draft]").fill("本。");
  await reveal(fluentAudit.page);
  assert.match(await fluentAudit.page.locator("[data-hy-draft-fragment]").textContent(), /筆記.*口頭補成完整回答/);
  assert.equal(await fluentAudit.page.locator("[data-hy-audit-checklist]").isVisible(), false);
  await fluentAudit.page.screenshot({ path: shotDir + "/chromium-375-short-note.png" });
  await showChecklist(fluentAudit.page);
  assert.equal(await action(fluentAudit.page, "audit-submit").isDisabled(), true);
  assert.equal(await action(fluentAudit.page, "audit-confirmed").count(), 0);
  await tickEveryPoint(fluentAudit.page);
  assert.equal(await action(fluentAudit.page, "audit-submit").isEnabled(), false);
  await action(fluentAudit.page, "audit-corrected").click();
  assert.equal(await action(fluentAudit.page, "audit-submit").isEnabled(), true);
  await action(fluentAudit.page, "audit-submit").click();
  assert.match(await fluentAudit.page.locator(".hy-practice-results").textContent(), /核對後自評/);
  assert.match(await fluentAudit.page.locator(".hy-practice-recap-answers").textContent(), /重新核對.*4／4 項/);
  assert.doesNotMatch(await fluentAudit.page.locator(".hy-practice-results").textContent(), /獨立自評/);
  await fluentAudit.context.close();
  console.log("PASS short scratch note needs oral completion or revision before saving self-assessment");

  const tone = await makePage(chrome, { width: 320, height: 568 });
  await tone.page.evaluate(() => {
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "situation", form: 1 }] },
    }));
  });
  await open(tone.page, 15, "review");
  await tone.page.locator("[data-hy-draft]").fill("生け花展を見られるだけじゃなく、小さな花束を作ることもできたよ。");
  await reveal(tone.page);
  assert.match(await tone.page.locator("[data-hy-register][data-hy-tense]").textContent(), /語氣和時態.*できたよ.*できます.*現在/);
  assert.match(await tone.page.locator("[data-hy-audit-advice]").textContent(), /今天仍可做.*できます/);
  assert.equal(await tone.page.locator("[data-hy-audit-advice]").getAttribute("open"), null);
  const warning = await tone.page.locator("[data-hy-register]").boundingBox();
  const controls = await tone.page.locator(".hy-practice-audit-bar").boundingBox();
  assert.ok(warning.y >= 0 && warning.y + warning.height <= controls.y, "narrow audit scrolls the caution into view");
  for (const hitbox of await tone.page.locator(".hy-practice-audit-bar button:visible").all()) assert.ok((await hitbox.boundingBox()).height >= 44);
  await tone.page.screenshot({ path: shotDir + "/chromium-320-production-register.png" });
  await action(tone.page, "focus-draft").click();
  await tone.page.locator("[data-hy-draft]").fill("生け花展を見られるだけじゃなく、小さな花束も作れるよ。");
  assert.match(await tone.page.locator("[data-hy-register]").textContent(), /作れるよ.*作れますよ/);
  assert.doesNotMatch(await tone.page.locator("[data-hy-register]").textContent(), /できたよ|時態/);
  assert.equal(await tone.page.locator("[data-hy-tense]").count(), 0);
  const polite = "生け花の展示をご覧いただくだけでなく、ご自分で小さな花束をお作りいただくこともできます。";
  await tone.page.locator("[data-hy-draft]").fill(polite);
  assert.equal(await tone.page.locator("[data-hy-register], [data-hy-tense]").count(), 0);
  assert.match(await tone.page.locator("[data-hy-audit-advice]").textContent(), /今天仍可做.*できます/);
  assert.equal(await tone.page.locator("[data-hy-audit-advice]").getAttribute("open"), null);
  assert.equal(await tone.page.locator(".hy-practice-own-line").textContent(), polite);
  assert.equal(await tone.page.locator(".hy-practice-evidence mark").count(), 0);
  await recordSelf(tone.page);
  await tone.context.close();
  console.log("PASS 320 sticky footer and cautions, source and Back feedback, honest all-skip result, and ungraded adversarial sentence audit");

  const variant = await makePage(chrome, { width: 390, height: 844 });
  await variant.page.evaluate(({ key, first, tomorrow }) => localStorage.setItem(key, JSON.stringify({
    cards: { transfer: { id: "original-market", at: first, due: tomorrow, level: 1, result: "self", form: 0, recovered: true } },
  })), { key, first, tomorrow });
  assert.equal((await summary(variant.page)).recoveries[0].scenario, "圖書館服務");
  await variant.page.clock.setFixedTime(new Date(first + 86400000));
  assert.match((await summary(variant.page)).dueItems[0].title, /介紹兩項好處.*圖書館服務/);
  await open(variant.page, 15, "review");
  const library = await title(variant.page);
  assert.match(library, /圖書館.*借書/);
  await action(variant.page, "skip").click();
  assert.match(await variant.page.locator(".hy-practice-review-list").textContent(), /介紹兩項好處.*圖書館服務/);
  assert.doesNotMatch(await variant.page.locator(".hy-practice-review-list").textContent(), /市集/);
  await action(variant.page, "review").click();
  assert.equal(await title(variant.page), library, "skipping keeps the exact forecast review scenario");
  await reveal(variant.page);
  await openIndividualAudit(variant.page);
  await variant.page.locator("[data-hy-audit-check]").first().check();
  await markAuditAgain(variant.page);
  await action(variant.page, "next").click();
  assert.match(await variant.page.locator(".hy-practice-review-cue").textContent(), /預約小組自修室/);
  await reveal(variant.page);
  await recordSelf(variant.page);
  assert.equal(await action(variant.page, "next").count(), 0);
  const outcomes = await variant.page.locator(".hy-practice-results").textContent();
  assert.match(outcomes, /按要點重試並自評1 題/);
  assert.match(await variant.page.locator(".hy-practice-recap-answers").textContent(), /造句自評按要點重試.*(?:核對 4／4 項|全部做到)/);
  assert.doesNotMatch(outcomes, /獨立自評|待再練|客觀題再試答對/);
  await variant.page.screenshot({ path: shotDir + "/chromium-390-scenario-and-self-recap.png" });
  await variant.context.close();
  console.log("PASS scenario labels match tomorrow, the skipped exercise, and its next opening; guided production retry counts once");

  for (const legacy of [false, true]) {
    const versioning = await makePage(chrome, { width: 390, height: 844 });
    const expected = await versioning.page.evaluate(({ contextId, first, today, key, legacy }) => {
      const card = window.HiyoriDeck[15].cards.find(item => item.id === contextId);
      const earlier = { id: "known-context", at: first - 86400000, due: today, level: 1, result: "correct",
        contextVersion: legacy ? undefined : card.contextVersion };
      localStorage.setItem(key, JSON.stringify({ cards: { [contextId]: earlier } }));
      if (legacy) {
        localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
          review: { lesson: 15, mode: "review", index: 0, entries: [{ id: contextId }] },
        }));
      }
      return { prompt: legacy ? card.legacyContext.prompt : card.prompt, answer: card.answer, version: card.contextVersion };
    }, { contextId, first, today, key, legacy });
    await open(versioning.page, 15, "review");
    assert.equal(await title(versioning.page), expected.prompt);
    await option(versioning.page, expected.answer).click();
    const result = (await state(versioning.page)).cards[contextId];
    assert.equal(result.level, 2);
    assert.equal(result.contextVersion, legacy ? undefined : expected.version);
    await action(versioning.page, "close").first().click();
    await versioning.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
    await versioning.page.waitForFunction(({ legacy, prompt }) => {
      const memory = document.querySelector("[data-hy-memory]");
      const example = document.querySelector("[data-hy-memory-example]");
      const current = document.querySelector("[data-hy-memory-cue]").textContent;
      return !memory.hidden && example.hidden === legacy && (legacy || current === prompt);
    }, { legacy, prompt: expected.prompt });
    await versioning.context.close();
  }
  console.log("PASS modern practice saves the exact question version for the memory example while a resumed legacy question remains untagged");

  const deferred = await makePage(chrome, { width: 390, height: 844 });
  const formalQuestion = await deferred.page.evaluate(first => {
    const card = window.HiyoriDeck[15].cards.find(card => card.quizId && !card.recallBeforeOptions);
    localStorage.setItem("jpy5.chapter15.quiz.history", JSON.stringify([{
      id: "formal-wrong", date: new Date(first - 1000).toISOString(),
      results: [{ questionId: card.quizId, selected: (card.answer + 1) % card.options.length, correct: false }],
    }]));
    return { id: card.id, quizId: card.quizId, wrong: (card.answer + 1) % card.options.length };
  }, first);
  assert.equal((await summary(deferred.page)).dueItems[0].status, "測驗錯題");
  await open(deferred.page, 15, "review");
  assert.equal(await action(deferred.page, "reveal").count(), 0, "formal questions are answerable immediately");
  await option(deferred.page, formalQuestion.wrong).click();
  assert.match(await deferred.page.locator("[data-hy-feedback]").textContent(), /已排到明天再試/);
  await action(deferred.page, "next").click();
  assert.equal(await action(deferred.page, "review").count(), 0, "same round no longer offers the same deferred question");
  assert.equal((await state(deferred.page)).cards[formalQuestion.id].deferred, true);
  assert.equal((await summary(deferred.page)).due, 0);
  assert.equal((await summary(deferred.page)).upcomingItems[0].date, tomorrow);
  assert.equal((await summary(deferred.page)).upcomingItems[0].status, "明天再試");
  await deferred.page.reload({ waitUntil: "domcontentloaded" });
  await deferred.page.waitForFunction(() => window.HiyoriPractice);
  assert.equal((await summary(deferred.page)).due, 0, "older formal wrong result does not override deferral after reload");
  await deferred.page.clock.setFixedTime(new Date(first + 86400000));
  assert.deepEqual((await summary(deferred.page)).dueItems.map(item => [item.id, item.status]), [[formalQuestion.id, "待再試"]]);
  await open(deferred.page, 15, "review");
  assert.equal(await action(deferred.page, "reveal").count(), 0);
  assert.ok(await option(deferred.page, formalQuestion.wrong).isVisible());
  await deferred.context.close();

  const postponedSpeech = await makePage(chrome, { width: 390, height: 844 });
  await postponedSpeech.page.evaluate(({ key, first, today }) => localStorage.setItem(key, JSON.stringify({
    cards: { transfer: { id: "last-market", at: first - 86400000, due: today, level: 1, result: "self", form: 0 } },
  })), { key, first, today });
  await open(postponedSpeech.page, 15, "review");
  await reveal(postponedSpeech.page);
  await openIndividualAudit(postponedSpeech.page);
  await postponedSpeech.page.locator("[data-hy-audit-check]").first().check();
  await markAuditAgain(postponedSpeech.page);
  await action(postponedSpeech.page, "next").click();
  await reveal(postponedSpeech.page);
  await markAuditAgain(postponedSpeech.page, "明天再試");
  assert.match(await postponedSpeech.page.locator("[data-hy-feedback]").textContent(), /已排到明天再試/);
  await action(postponedSpeech.page, "next").click();
  const postponed = await summary(postponedSpeech.page);
  assert.equal(postponed.due, 0);
  assert.equal(postponed.upcomingItems[0].date, tomorrow);
  assert.equal(postponed.upcomingItems[0].category, "self");
  assert.equal(postponed.upcomingItems[0].scenario, "攝影展");
  await postponedSpeech.page.clock.setFixedTime(new Date(first + 86400000));
  await open(postponedSpeech.page, 15, "review");
  assert.match(await title(postponedSpeech.page), /攝影展/);
  await postponedSpeech.context.close();
  console.log("PASS review calendar shares date and unique categories, deferral overrides older formal errors, and existing questions present options immediately");

  const spaced = await makePage(chrome, { width: 768, height: 1024 });
  await spaced.page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ cards: {
      situation: { id: "taiko-mastered", at: Date.parse("2026-05-12T10:00:00+08:00"), due: "2026-05-15", level: 2, result: "correct" },
      "dialogue-7": { id: "audio", at: Date.parse("2026-05-12T10:00:00+08:00"), due: "2026-05-16", level: 2, result: "correct" },
      transfer: { id: "transfer", at: Date.parse("2026-05-12T10:00:00+08:00"), due: "2026-05-16", level: 2, result: "self" },
    } }));
  }, key);
  const rotated = await spaced.page.evaluate(() => window.HiyoriPractice.preview(15, "quick"));
  assert.equal(rotated.fresh, false);
  assert.doesNotMatch(rotated.prompt, /太鼓の発表会|太鼓演出/);
  assert.equal((await summary(spaced.page)).dueItems[0].id, "situation", "the mastered item is still available in due review");
  await open(spaced.page, 15, "quick");
  assert.equal(await title(spaced.page), rotated.prompt);
  await spaced.context.close();

  const daily = await makePage(chrome, { width: 390, height: 844 });
  const newClips = new Set();
  const newQuiz = new Set();
  for (let day = 0; day < 10; day++) {
    await daily.page.clock.setFixedTime(new Date(first + day * 86400000));
    const mode = (await summary(daily.page)).due ? "review" : "quick";
    const preview = await daily.page.evaluate(mode => window.HiyoriPractice.preview(15, mode), mode);
    await open(daily.page, 15, mode);
    assert.equal(await title(daily.page), preview.prompt);
    while (await action(daily.page, "skip").count()) {
      const card = await daily.page.evaluate(mode => {
        const run = JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun"))[mode];
        const entry = run.entries[run.index];
        const card = window.HiyoriDeck[15].cards.find(card => card.id === entry.id);
        return { ...card, ...(entry.form ? card.forms[entry.form - 1] : {}) };
      }, mode);
      if (card.quizId) {
        assert.equal(card.newMaterial, true, "automatic rotation uses vetted new questions");
        newQuiz.add(card.quizId);
      }
      if (card.kind === "listening" || card.kind === "shadow") {
        if (!(await state(daily.page))?.cards[card.id]) newClips.add(card.id);
        await action(daily.page, "text").click();
        await reveal(daily.page);
        if (card.options) await option(daily.page, card.answer).click();
        else {
          await daily.page.locator("[data-hy-dictation]").fill(card.transcript);
          await action(daily.page, "check").click();
        }
      } else {
        await reveal(daily.page);
        if (card.kind === "choice") await option(daily.page, card.answer).click();
        else await recordSelf(daily.page);
      }
      if (await action(daily.page, "next").count()) await action(daily.page, "next").click();
    }
    await action(daily.page, "close").last().click();
    await daily.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  }
  assert.ok(newClips.size >= 4, "repeated text substitutions make room for at least four distinct new clips");
  assert.ok(newQuiz.size >= 1, "the primary daily route eventually introduces unseen grammar");
  const written = Object.entries((await state(daily.page)).cards).find(([, item]) => item.result === "read" && item.textStage >= 2);
  assert.ok(written);
  assert.equal(written[1].level, 0, "written spacing never increases listening mastery");
  assert.equal(await daily.page.evaluate(id => window.HiyoriPractice.startPendingAudio(15, id), written[0]), true);
  assert.equal(await action(daily.page, "play").isEnabled(), true);
  await daily.context.close();
  console.log("PASS ten daily routes include " + newClips.size + " fresh audio segments and " + newQuiz.size +
    " vetted grammar questions, with independent written spacing and immediate manual audio");

  const deep = await makePage(chrome, { width: 820, height: 1180 });
  await open(deep.page, 15, "deep");
  assert.match(await title(deep.page), /太鼓/);
  await action(deep.page, "skip").click();
  assert.match(await title(deep.page), /短語/);
  await action(deep.page, "skip").click();
  assert.match(await title(deep.page), /誰邀請誰/);
  assert.match(await deep.page.locator(".hy-practice-role-cue").textContent(), /伊爾萬.*米勒.*中村/);
  assert.equal(await deep.page.locator(".hy-practice-role-cue").isVisible(), false);
  assert.doesNotMatch(await deep.page.locator("#hy-practice").textContent(), /お言葉に甘えて/);
  await deep.page.locator(".hy-practice select").selectOption("2");
  await action(deep.page, "play").click();
  await deep.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    const clip = window.HiyoriDeck[15].cards.find(card => card.id === "invitation-excerpt");
    return !media.paused && media.currentTime >= clip.start && media.currentTime < clip.start + 2.25;
  }, audio);
  assert.equal(await action(deep.page, "reveal").isEnabled(), false, "full context listens to the response before offering options");
  await action(deep.page, "reveal").click({ timeout: 12000 });
  await option(deep.page, 0).click();
  assert.match(await deep.page.locator(".hy-practice-model").textContent(), /お言葉に甘えて/);
  await action(deep.page, "next").click();
  assert.match(await title(deep.page), /一整句.*跟着說.*遮住原句重說一次/);
  await action(deep.page, "play").click();
  await reveal(deep.page);
  assert.match(await deep.page.locator(".hy-practice-model").last().textContent(), /日曜日に伺います/);
  await action(deep.page, "hide-model").click();
  assert.equal(await deep.page.locator(".hy-practice-model").count(), 0);
  await action(deep.page, "self").click();
  await action(deep.page, "next").click();
  assert.match(await title(deep.page), /博物館.*觸摸複製品/);
  await reveal(deep.page);
  assert.equal(await deep.page.locator(".hy-practice-example").count(), 0);
  await recordSelf(deep.page);
  assert.match(await title(deep.page), /已完成 3／5/);
  await deep.page.screenshot({ path: shotDir + "/chromium-820-deep-applied.png" });
  await action(deep.page, "close").first().click();
  await deep.page.waitForFunction(() => !document.querySelector("#hy-practice").open);

  await deep.page.evaluate(() => localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
    review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer-dialogue" }] },
  })));
  await open(deep.page, 15, "review");
  assert.match(await title(deep.page), /買到點心.*親手做陶器.*客人的角色.*道謝/);
  const roleDraft = deep.page.locator("[data-hy-draft]");
  await roleDraft.fill("お菓子の店だけじゃなく、陶芸教室もあります。");
  assert.equal(await deep.page.locator(".hy-practice-example").count(), 0, "no example before an attempt");
  await reveal(deep.page);
  assert.equal(await deep.page.locator("[data-hy-audit-check]").count(), 4);
  assert.match(await deep.page.locator("[data-hy-audit-advice]").textContent(), /只說有攤位或教室/);
  assert.match(await deep.page.locator("[data-hy-evidence]").textContent(), /接續、動詞和句尾都成句.*雙方的語氣適合初次見面/);
  await showChecklist(deep.page);
  assert.equal(await action(deep.page, "hide-example").isVisible(), true, "an incomplete typed attempt opens the comparison");
  await deep.page.locator(".hy-practice-expanded-example > summary").click();
  assert.match(await deep.page.locator(".hy-practice-expanded-example .hy-practice-example").textContent(), /主催者.*だけでなく.*\nお客さん.*お言葉に甘えて/);
  await deep.page.getByText("常見改法").click();
  assert.match(await deep.page.locator(".hy-practice-repairs").textContent(), /お菓子の店だけじゃなく、陶芸教室もあります。.*器を作ることもできます.*器を作るできます.*日曜日にいらしてください/);
  await action(deep.page, "hide-example").click();
  await action(deep.page, "focus-draft").click();
  await roleDraft.fill("日曜市では、お菓子が買えるだけでなく、陶芸教室で自分で器を作ることもできます。よろしければ、ぜひいらしてください。ありがとうございます。では、お言葉に甘えて、日曜日に伺います。");
  assert.equal(await deep.page.locator("[data-hy-cue-missing]").count(), 0);
  await recordSelf(deep.page);
  assert.match(await title(deep.page), /已完成 1／1/);
  await deep.page.screenshot({ path: shotDir + "/chromium-820-two-role-dialogue.png" });
  await deep.context.close();
  console.log("PASS day-four rotation retains mastered due item separately; deep follows recording, hidden re-say, and a two-role dialogue");

  const followUp = await makePage(chrome, { width: 390, height: 844 });
  const setupHeard = result => followUp.page.evaluate(({ key, first, today, result }) => localStorage.setItem(key, JSON.stringify({
    cards: { "dialogue-7": { id: "base-experience", at: first - 86400000, due: today, level: 1, result, form: 0 } },
  })), { key, first, today, result });
  const followUpPreview = () => followUp.page.evaluate(() => window.HiyoriPractice.preview(15, "review"));
  await setupHeard("read");
  assert.equal((await followUpPreview()).nextKind, "listening");
  assert.equal((await summary(followUp.page)).dueItems[0].category, "audio");
  assert.equal(await followUp.page.evaluate(() => window.HiyoriPractice.startPendingAudio(15, "dialogue-7")), true);
  assert.match(await title(followUp.page), /短語/);
  await action(followUp.page, "close").first().click();
  await followUp.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await setupHeard("incorrect");
  assert.equal((await followUpPreview()).nextKind, "listening");
  await setupHeard("correct");
  const contextual = await followUpPreview();
  assert.equal(contextual.nextKind, "listening");
  assert.equal(contextual.reviewGoal, "聽清米勒對課長說話的用意");
  assert.doesNotMatch(contextual.goal + contextual.target + contextual.scenario, /領情|提議/u);
  assert.doesNotMatch((await summary(followUp.page)).dueItems[0].title, /領情|提議/u);
  assert.match(contextual.prompt, /米勒接着向課長說話/);
  await open(followUp.page, 15, "review");
  assert.equal(await title(followUp.page), contextual.prompt);
  assert.match(await followUp.page.locator(".hy-practice-role-cue").textContent(), /伊爾萬|米勒/);
  assert.equal(await followUp.page.locator(".hy-practice-role-cue").isVisible(), false);
  assert.equal(await action(followUp.page, "reveal").isEnabled(), false);
  const contextualAnswer = await followUp.page.evaluate(() => window.HiyoriDeck[15].cards.find(card => card.id === "dialogue-7").forms[2].answer);
  await action(followUp.page, "text").click();
  await reveal(followUp.page);
  await option(followUp.page, contextualAnswer).click();
  assert.equal((await state(followUp.page)).cards["dialogue-7"].result, "read");
  assert.equal((await summary(followUp.page)).pendingAudioItems[0].form, 3);
  await action(followUp.page, "close").first().click();
  await followUp.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  assert.equal(await followUp.page.evaluate(() => window.HiyoriPractice.startPendingAudio(15, "dialogue-7")), true);
  assert.equal(await title(followUp.page), contextual.prompt);
  await followUp.page.locator(".hy-practice select").selectOption("2");
  await action(followUp.page, "play").click();
  await followUp.page.waitForFunction(() => {
    const media = document.querySelector("#hy-practice audio");
    return !media.paused && media.currentTime >= 134.88 && media.currentTime < 135.8;
  });
  assert.equal(await action(followUp.page, "reveal").isEnabled(), false);
  await reveal(followUp.page);
  await option(followUp.page, contextualAnswer).click();
  const heardContext = (await state(followUp.page)).cards["dialogue-7"];
  assert.equal(heardContext.form, 3);
  assert.equal(heardContext.result, "correct");
  assert.equal((await summary(followUp.page)).pendingAudioItems.length, 0);
  await action(followUp.page, "close").first().click();
  await followUp.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await followUp.page.clock.setFixedTime(new Date(heardContext.due + "T10:00:00+08:00"));
  const tomorrowTransfer = await followUpPreview();
  assert.equal(tomorrowTransfer.nextKind, "transfer");
  assert.match(tomorrowTransfer.prompt, /星期五/);
  await open(followUp.page, 15, "review");
  assert.equal(await title(followUp.page), tomorrowTransfer.prompt);
  assert.equal(await action(followUp.page, "play").count(), 0);
  await reveal(followUp.page);
  await recordSelf(followUp.page);
  const completedTransfer = (await state(followUp.page)).cards["dialogue-7"];
  assert.equal(completedTransfer.form, 1);
  assert.ok(completedTransfer.level > heardContext.level, "unflagged independent recall increases the interval");
  assert.match(await followUp.page.locator(".hy-practice-results").textContent(), /獨立自評/);
  const finishedReview = await summary(followUp.page);
  assert.equal(finishedReview.due, 0);
  assert.equal(finishedReview.reviewedToday, true);
  assert.match(await action(followUp.page, "objective-follow-up").textContent(), /選做/);
  await (await revealOtherPractice(followUp.page, "objective-follow-up")).click();
  assert.match(await title(followUp.page), /裝訂/);
  assert.match(await followUp.page.locator(".hy-practice-position").textContent(), /1 \/ 1/);
  assert.equal(await action(followUp.page, "reveal").count(), 0);
  await action(followUp.page, "skip").click();
  assert.equal((await state(followUp.page)).cards["invitation-contrast"], undefined, "skipping the optional contrast creates no review");
  await action(followUp.page, "close").first().click();
  await followUp.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await followUp.page.clock.setFixedTime(new Date(completedTransfer.due + "T10:00:00+08:00"));
  const secondTransfer = await followUpPreview();
  assert.equal(secondTransfer.nextKind, "transfer");
  assert.notEqual(secondTransfer.prompt, tomorrowTransfer.prompt);
  await open(followUp.page, 15, "quick");
  const audioSlot = await followUp.page.evaluate(() => JSON.parse(localStorage.getItem("jpy5.chapter15.hiyori.activeRun")).quick.entries[1].id);
  assert.notEqual(audioSlot, "dialogue-7", "the quick route still includes a real audio slot");
  await action(followUp.page, "close").first().click();
  await followUp.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await open(followUp.page, 15, "review");
  assert.equal(await title(followUp.page), secondTransfer.prompt);
  await reveal(followUp.page);
  await recordSelf(followUp.page);
  const lastTransfer = (await state(followUp.page)).cards["dialogue-7"];
  assert.equal(lastTransfer.form, 2);
  await action(followUp.page, "close").first().click();
  await followUp.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await followUp.page.clock.setFixedTime(new Date(lastTransfer.due + "T10:00:00+08:00"));
  assert.equal((await followUpPreview()).prompt, contextual.prompt, "the subsequent cycle returns to contextual listening");
  await followUp.context.close();
  console.log("PASS contextual listening follows base, text mode retains the same original audio form, then independent expression rotates");

  const museum = await makePage(chrome, { width: 320, height: 568 });
  await museum.page.evaluate(() => localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
    review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer-synthesis", form: 0 }] },
  })));
  await open(museum.page, 15, "review");
  const museumDraft = museum.page.locator("[data-hy-draft]");
  const sundayReply = "ありがとうございます。お言葉に甘えて、日曜日に伺います。";
  await museumDraft.fill(sundayReply);
  await reveal(museum.page);
  assert.match(await museum.page.locator("[data-hy-museum-day]").textContent(), /星期六.*星期日/);
  assert.equal(await museum.page.locator(".hy-practice-own-line mark").textContent(), "日曜日");
  assert.equal(await action(museum.page, "audit-submit").isVisible(), false);
  await action(museum.page, "focus-draft").click();
  for (const sentence of [sundayReply.replace("日曜日", "土曜"),
    sundayReply.replace("日曜日", "日曜日ではなく土曜日"),
    "日曜日には行きません。", "日曜ではなく別の日にお願いします。"]) {
    await museumDraft.fill(sentence);
    assert.equal(await museum.page.locator("[data-hy-museum-day]").count(), 0, sentence);
  }
  await museum.context.close();

  const textShadow = await makePage(chrome, { width: 390, height: 844 });
  const uniquePrompts = new Set();
  for (let lesson = 13; lesson <= 20; lesson++) {
    await textShadow.page.evaluate(lesson => {
      localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
        review: { lesson, mode: "review", index: 0, entries: [{ id: "shadow" }] },
      }));
    }, lesson);
    await open(textShadow.page, lesson, "review");
    const nativePrompt = await title(textShadow.page);
    await action(textShadow.page, "text").click();
    const prompt = await title(textShadow.page);
    assert.notEqual(prompt, nativePrompt);
    uniquePrompts.add(prompt);
    assert.match(await textShadow.page.locator(".hy-practice-stage").textContent(), /文字代練・情境開口/);
    assert.equal(await textShadow.page.locator(".hy-practice-option, .hy-practice-model").count(), 0);
    assert.equal(await textShadow.page.locator("[data-hy-draft]").isVisible(), true);
    if (lesson === 15) {
      await textShadow.page.locator("[data-hy-draft]").fill("ありがとうございます。日曜日に伺います。");
      await textShadow.page.keyboard.press("Escape");
      await textShadow.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
      await textShadow.page.reload({ waitUntil: "domcontentloaded" });
      await textShadow.page.waitForFunction(() => window.HiyoriPractice);
      await open(textShadow.page, lesson, "review");
      assert.equal(await title(textShadow.page), prompt);
      assert.equal(await textShadow.page.locator("[data-hy-draft]").inputValue(), "ありがとうございます。日曜日に伺います。");
    }
    assert.equal(await textShadow.page.locator(".hy-practice-example").count(), 0, "no model before the attempt");
    await reveal(textShadow.page);
    assert.equal(await textShadow.page.locator(".hy-practice-option").count(), 0);
    if (lesson === 15) {
      assert.equal(await textShadow.page.locator("[data-hy-calibration]").isVisible(), true, "the incomplete typed reply opens a comparison");
      assert.equal(await action(textShadow.page, "hide-example").isVisible(), true);
    } else {
      assert.equal(await textShadow.page.locator(".hy-practice-example").count(), 0, "the oral route doesn't show the model automatically");
      await action(textShadow.page, "show-example").click();
    }
    const model = await textShadow.page.locator(".hy-practice-example").textContent();
    assert.match(model, /[。？]/);
    assert.ok(model.length > 14);
    if (lesson === 15) {
      assert.match(model, /ありがとうございます.*お言葉に甘えて.*日曜日に伺います/);
      await textShadow.page.screenshot({ path: shotDir + "/chromium-390-shadow-text-model.png" });
    }
    await recordSelf(textShadow.page);
    assert.match(await title(textShadow.page), /已完成 1／1/);
    const metrics = await textShadow.page.locator(".hy-practice-results").textContent();
    assert.match(metrics, /文字代練・表達自評1 題.*待補聽1 題/);
    assert.doesNotMatch(metrics, /客觀題答對|文字代練答對/);
    const progress = await summary(textShadow.page, lesson);
    assert.ok(progress.pendingAudioItems.some(item => item.id === "shadow"));
    const recorded = await textShadow.page.evaluate(lesson => JSON.parse(localStorage.getItem("jpy5.chapter" + lesson + ".hiyori.v1")).cards.shadow, lesson);
    assert.equal(recorded.result, "read");
    assert.equal(recorded.level, 0);
    assert.equal(await action(textShadow.page, "next").count(), 0);
    await action(textShadow.page, "close").last().click();
    await textShadow.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  }
  assert.equal(uniquePrompts.size, 8);
  await textShadow.context.close();
  console.log("PASS all eight shadow text routes use concealed, contextual production with a complete model and pending audio");

  const dictation = await makePage(chrome, { width: 390, height: 844 });
  const adjusted = await dictation.page.evaluate(() => {
    return Object.fromEntries(Object.entries(window.HiyoriDeck).map(([lesson, data]) =>
      [lesson, Object.fromEntries(data.cards.filter(item => item.kind === "listening" || item.kind === "shadow")
        .map(item => [item.id, [item.start, item.end, item.shadowSentence]]))]));
  });
  for (const [lesson, windows] of Object.entries(practiceAudioWindows)) {
    for (const [id, { start, end }] of Object.entries(windows)) {
      assert.deepEqual(adjusted[lesson]["dialogue-" + id].slice(0, 2), [start, end]);
      assert.equal(adjusted[lesson].shadow[2], true, "shadowing has a verified whole-sentence source");
    }
  }
  async function checkDictation(lesson, id, answer, { reading = false, wanted = "答對了", checkEndpoint = false } = {}) {
    await dictation.page.evaluate(({ lesson, id }) => {
      localStorage.setItem("jpy5.chapter" + lesson + ".hiyori.activeRun", JSON.stringify({
        review: { lesson, mode: "review", index: 0, entries: [{ id: "dialogue-" + id }] },
      }));
    }, { lesson, id });
    await open(dictation.page, lesson, "review");
    if (reading) {
      await action(dictation.page, "text").click();
      assert.equal(await dictation.page.locator("#hy-dictation-note").count(), 0);
    } else {
      assert.match(await dictation.page.locator("#hy-dictation-note").textContent(), /填上空欄即可/);
      await dictation.page.locator(".hy-practice select").selectOption("2");
      await action(dictation.page, "play").click();
      if (checkEndpoint) {
        await dictation.page.waitForFunction(({ selector, end }) => {
          const media = document.querySelector(selector);
          return media.paused && Math.abs(media.currentTime - end) < .06;
        }, { selector: audio, end: practiceAudioWindows[lesson][id].end });
      }
    }
    await reveal(dictation.page);
    await dictation.page.locator("[data-hy-dictation]").fill(answer);
    await action(dictation.page, "check").click();
    assert.match(await dictation.page.locator("[data-hy-feedback]").textContent(), new RegExp(wanted));
    await dictation.page.keyboard.press("Escape");
    await dictation.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  }
  await checkDictation(17, 3, "きょうは、おやすみの所");
  await checkDictation(17, 4, "なんのお構いも出来ませんが");
  await checkDictation(17, 6, "もうおにいちゃんだね");
  await checkDictation(17, 6, "まだおにいちゃんだね", { wanted: "再留意這一點" });
  await checkDictation(18, 4, "なんだもの");
  await checkDictation(18, 4, "まさになんだもの", { wanted: "再留意這一點" });
  await checkDictation(18, 4, "なんだもの", { reading: true, wanted: "再比較" });
  await checkDictation(18, 10, "大体きみはせいりがへたなんだよ");
  await checkDictation(19, 6, "ロボットづくりのけいけんを");
  await checkDictation(20, 2, "ががまるぜきを御紹介させて頂きたいとおもってまいりました", { checkEndpoint: true });
  await dictation.context.close();
  console.log("PASS reviewed playback windows and shadow boundaries, exact adjacent-word dictation, care with unapproved affixes, and native segment end");

  const readingResume = await makePage(chrome, { width: 390, height: 844 });
  await open(readingResume.page, 15, "deep");
  await action(readingResume.page, "skip").click();
  await action(readingResume.page, "skip").click();
  await action(readingResume.page, "text").click();
  await reveal(readingResume.page);
  await readingResume.page.keyboard.press("Escape");
  await readingResume.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await readingResume.page.reload({ waitUntil: "domcontentloaded" });
  await readingResume.page.waitForFunction(() => window.HiyoriPractice);
  await open(readingResume.page, 15, "deep");
  assert.match(await title(readingResume.page), /讀四句對話/);
  assert.ok(await readingResume.page.locator(".hy-practice-option").count());
  await readingResume.context.setOffline(true);
  await readingResume.page.waitForFunction(() => document.querySelector('[data-hy-action="audio"]').disabled);
  assert.match(await readingResume.page.locator("#hy-audio-offline").textContent(), /連線後可返回聽辨/);
  await readingResume.context.setOffline(false);
  await action(readingResume.page, "audio").click();
  assert.match(await title(readingResume.page), /聽伊爾萬/);
  assert.equal(await action(readingResume.page, "reveal").isEnabled(), false);
  await readingResume.context.close();
  console.log("PASS text mode and revealed options persist across reload, and returning to audio requires listening");

  const webkitMobile = await makePage(safari, { width: 375, height: 812 });
  await open(webkitMobile.page, 15, "quick");
  await offlineFallback(webkitMobile.page, webkitMobile.context);
  await webkitMobile.page.screenshot({ path: shotDir + "/webkit-375-text-fallback.png" });
  await action(webkitMobile.page, "next").click();
  await reveal(webkitMobile.page);
  await recordSelf(webkitMobile.page);
  assert.equal((await summary(webkitMobile.page)).completedToday, 3);
  assert.match(await title(webkitMobile.page), /已完成 3／3/);
  assert.match(await webkitMobile.page.locator(".hy-practice-results").textContent(), /首次文字代練答對0／1.*待補聽1 題/);
  await webkitMobile.page.clock.setFixedTime(new Date(first + 86400000));
  assert.equal((await summary(webkitMobile.page)).dueItems.some(item => item.status === "待補聽"), true);
  assert.equal((await summary(webkitMobile.page)).textToday, 0);
  await webkitMobile.context.close();
  console.log("PASS Chromium refused storage retains temporary work; WebKit 375 text practice counts daily, defers listening to tomorrow and stays separate from audio mastery");

  const keyboard = await makePage(safari, { width: 320, height: 568 });
  await keyboard.page.evaluate(() => {
    localStorage.setItem("jpy5.chapter15.hiyori.activeRun", JSON.stringify({
      review: { lesson: 15, mode: "review", index: 0, entries: [{ id: "transfer" }] },
    }));
  });
  await open(keyboard.page, 15, "review");
  const keyboardDraft = keyboard.page.locator("[data-hy-draft]");
  await keyboardDraft.click();
  await keyboard.page.setViewportSize({ width: 320, height: 295 });
  const japaneseDraft = "日曜市ではお菓子が買えるだけじゃなく、陶芸で器を作ることもできるよ。";
  await keyboard.page.keyboard.insertText(japaneseDraft);
  const focusInView = () => {
    const draft = document.querySelector("[data-hy-draft]");
    const pane = draft.closest(".hy-practice-scroll").getBoundingClientRect();
    const bounds = draft.getBoundingClientRect();
    return draft === document.activeElement && bounds.top >= pane.top &&
      bounds.bottom <= pane.bottom && bounds.bottom <= innerHeight;
  };
  await keyboard.page.waitForFunction(focusInView);
  await keyboard.page.screenshot({ path: shotDir + "/webkit-320-draft-keyboard.png" });
  assert.equal(await keyboardDraft.inputValue(), japaneseDraft);
  await keyboard.page.setViewportSize({ width: 320, height: 568 });
  assert.equal(await keyboardDraft.evaluate(field => field === document.activeElement), true);
  assert.equal(await keyboardDraft.inputValue(), japaneseDraft);
  await keyboard.context.close();
  console.log("PASS WebKit focused Japanese draft remains visible when the keyboard reduces the viewport");

  const webkitWide = await makePage(safari, { width: 1440, height: 900 });
  await open(webkitWide.page, 15, "deep");
  await action(webkitWide.page, "skip").click();
  await action(webkitWide.page, "skip").click();
  assert.match(await title(webkitWide.page), /誰邀請誰/);
  await action(webkitWide.page, "text").click();
  assert.match(await title(webkitWide.page), /讀四句對話.*誰邀請誰/);
  assert.deepEqual(await webkitWide.page.locator(".hy-practice-turns dt").allTextContents(), ["イルワン", "ミラー", "ミラー", "中村課長"]);
  await webkitWide.page.screenshot({ path: shotDir + "/webkit-1440-offline-turns.png" });
  await webkitWide.page.keyboard.press("Escape");
  await webkitWide.page.waitForFunction(() => !document.querySelector("#hy-practice").open);
  await open(webkitWide.page, 15, "quick");
  await action(webkitWide.page, "skip").click();
  await webkitWide.page.locator("[data-hy-direct-short]").click();
  await action(webkitWide.page, "play").click();
  await webkitWide.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    return media.error || (media.currentTime > 141.9 && !media.seeking);
  }, audio);
  const cannotDecode = await webkitWide.page.locator(audio).evaluate(media => Boolean(media.error));
  if (cannotDecode) {
    assert.match(await webkitWide.page.locator("[data-hy-media-status]").textContent(), /未能載入錄音/);
    await action(webkitWide.page, "text").click();
    assert.match(await title(webkitWide.page), /符合這個情境/);
    assert.equal(await webkitWide.page.locator(".hy-practice-model").count(), 0);
    await reveal(webkitWide.page);
    assert.ok(await webkitWide.page.locator(".hy-practice-option").count() > 0);
    console.log("WebKit on this Windows host rejects the MP3; verified codec-error handling and readable fallback.");
  } else {
    await webkitWide.page.waitForFunction(selector => {
      const media = document.querySelector(selector);
      return media.paused && !media.seeking && media.currentTime > 142;
    }, audio);
    console.log("PASS WebKit native MP3 segment playback.");
  }
  await webkitWide.page.evaluate(() => document.documentElement.dataset.theme = "dark");
  await webkitWide.page.screenshot({ path: shotDir + "/webkit-1440-dark.png" });
  await webkitWide.page.keyboard.press("Escape");
  await webkitWide.page.waitForFunction(selector => {
    const media = document.querySelector(selector);
    return media.paused && !media.hasAttribute("src");
  }, audio);
  await webkitWide.context.close();
} finally {
  await Promise.allSettled([chrome?.close(), safari?.close()]);
  server.kill();
}
