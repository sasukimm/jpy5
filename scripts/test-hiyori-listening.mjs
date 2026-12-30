import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { chromium, webkit } from "playwright";
import { mockSegmentMedia } from "./segment-media-fixture.mjs";

const preview = spawn(process.execPath, ["scripts/serve-public.mjs"], {
  env: { ...process.env, PORT: "0" }, windowsHide: true, stdio: ["ignore", "pipe", "inherit"]
});
const lines = createInterface({ input: preview.stdout });
const screenshots = process.argv.includes("--screenshots");
const pictureDir = "test-results/hiyori-listening";
const expected = new Map([
  [13, [64.60, 69.60, 64.60, 69.60, 1, "歌って暮らせば"]],
  [14, [101.32, 106.03, 104.16, 106.03, 2, "恐ろしい話だね"]],
  [15, [129.77, 147.53, 141.09, 144.80, 0, "お言葉に甘えて"]],
  [16, [89.70, 100.03, 98.10, 99.98, 1, "くよくよしないで"]],
  [17, [108.38, 116.47, 114.67, 116.47, 2, "お父さんが鬼なの"]],
  [18, [108.28, 118.80, 116.50, 118.76, 0, "私こそ、ごめん"]],
  [19, [147.42, 152.24, 149.34, 152.24, 1, "舞台装置作り"]],
  [20, [11.55, 26.53, 22.94, 26.53, 2, "ご紹介させていただきたい"]]
]);

try {
  let origin;
  for await (const line of lines) {
    origin = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (origin) break;
  }
  assert(origin, "Started public preview");
  if (screenshots) await mkdir(pictureDir, {recursive: true});
  const base = origin + "/";
  for (const [engine, name] of [[chromium, "chromium"], [webkit, "webkit"]]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"});
      await context.route("https://**/*", route => route.abort());
      const page = await context.newPage();
      let mockMedia = false;
      if (name === "webkit") {
        await page.goto(base + "chapter-13-textbook.html");
        await page.waitForFunction(() => {
          const media = document.querySelector("#lesson-audio");
          return media.error || media.readyState >= 1;
        }, null, {timeout:10000});
        const error = await page.locator("#lesson-audio").evaluate(audio => audio.error?.code);
        if (error === 4) {
          await page.locator("[data-play-context]").click();
          await page.locator("[data-listening-fallback]").waitFor();
          assert.equal(await page.locator("#hy-listening-panel").getByRole("radio").count(), 0);
          await page.getByText("查看這段原稿", {exact:true}).click();
          await page.locator("#hy-listening-panel").getByRole("radio").nth(1).check();
          await page.getByRole("button", {name:"核對答案"}).click();
          assert.equal(await page.locator(".hy-listening-evidence").getAttribute("data-basis"), "reading");
          console.log("webkit: host rejects native MP3 (MEDIA_ERR_SRC_NOT_SUPPORTED); verified real reading-assisted fallback, remaining media events simulated.");
          mockMedia = true;
          await context.addInitScript(mockSegmentMedia);
          await context.addInitScript(() => Object.defineProperties(HTMLMediaElement.prototype, {
            error: { get() { return null; } },
            duration: { get() { return 250; } }
          }));
        }
      }
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const nativePlaying = start => page.waitForFunction(start => {
        const audio = document.querySelector("#lesson-audio");
        return audio.readyState >= 2 && !audio.seeking && !audio.paused
          && audio.currentTime >= start && audio.currentTime < start + .8;
      }, start, {timeout: 10000});
      async function finishClip(panel, audio, start, end, resumeFrom = null) {
        const restart = panel.locator('[data-listening-restart="context"]');
        if (resumeFrom === null && await restart.isVisible()) await restart.click();
        else await panel.locator("[data-play-context]").click();
        await nativePlaying(resumeFrom ?? start);
        if (mockMedia) {
          await page.waitForTimeout((end - start) * 500 + 200);
          await audio.evaluate((node, [start, end]) => {
            Object.defineProperty(node, "played", {configurable:true,
              get: () => ({length:1, start:() => start, end:() => end})
            });
            node.currentTime = end;
            node.dispatchEvent(new Event("timeupdate"));
          }, [start, end]);
        }
        await panel.getByRole("radio").first().waitFor({state:"visible"});
        await page.waitForFunction(() => document.querySelector("#lesson-audio").paused);
      }

      for (const [lesson, [start, end, keyStart, keyEnd, answer, quote]] of expected) {
        const url = base + `chapter-${lesson}-textbook.html`;
        await page.goto(url);
        const panel = page.locator("#hy-listening-panel");
        const audio = page.locator("#lesson-audio");
        const stage = page.locator("#conversation-stage");
        assert(await panel.isVisible(), `L${lesson} uses the focused fresh route`);
        assert(!await stage.isVisible(), "Full transcript hidden by default");
        assert(!await panel.locator("dl").isVisible(), "Excerpt hidden before first listen");
        assert(!await panel.locator(".hy-listening-evidence").isVisible(), "Evidence hidden before answer");
        assert(!await panel.locator("[data-listening-output]").isVisible(), "Transfer scenario follows feedback");
        assert(await panel.locator("legend").isVisible());
        assert.match(await panel.locator("[data-listening-gate]").textContent(), /選答案再按「核對答案」/u);
        const roleCue = panel.locator("[data-listening-role-cue]");
        const roleHelp = panel.getByText("查看說話者提示", {exact:true});
        assert.equal(await roleHelp.isVisible(), lesson === 15 || lesson === 18);
        assert(!await roleCue.isVisible());
        if (await roleHelp.count()) assert.equal(await roleCue.textContent(), "", "No speaker order is exposed before explicit disclosure");
        assert.equal(await panel.getByRole("radio").count(), 0, "No answer choices before playback or original");
        assert(!await panel.getByRole("button", {name:"核對答案"}).isVisible());
        await panel.locator("form").evaluate(form => form.requestSubmit());
        assert(!await panel.locator(".hy-listening-evidence").isVisible());
        assert.equal(await page.locator(".listening-modes [aria-pressed=true]").count(), 0);
        if (screenshots && [15,20].includes(lesson)) {
          await page.screenshot({path: pictureDir + "/" + name + "-lesson-" + lesson + "-390.png"});
        }

        await panel.locator("[data-playback-speed]").selectOption("2");
        const contextPlay = panel.locator("[data-play-context]");
        const contextProgress = panel.locator('[data-listening-progress="context"]');
        const contextRestart = panel.locator('[data-listening-restart="context"]');
        assert.equal(await contextProgress.evaluate(node => node.value), 0);
        assert(Math.abs(await contextProgress.evaluate(node => node.max) - (end - start)) < .01);
        assert(await contextRestart.isHidden());
        await contextPlay.click();
        await nativePlaying(start);
        assert(end <= await audio.evaluate(node => node.duration), `L${lesson} real source duration`);
        assert.equal(await contextPlay.textContent(), "暫停片段");
        assert(await contextRestart.isVisible());
        if (lesson === 15) {
          if (mockMedia) await audio.evaluate((node, start) => {
            node.currentTime = start + 1;
            node.dispatchEvent(new Event("timeupdate"));
          }, start);
          await page.waitForFunction(() => document.querySelector('[data-listening-progress="context"]').value >= .8);
          assert.match(await panel.locator('[data-listening-time="context"]').textContent(), /\d+\.\d \/ \d+\.\d 秒/u);
          if (screenshots) await page.screenshot({path:pictureDir + "/" + name + "-lesson-15-playing-390.png"});
        }
        await contextPlay.click();
        assert(await audio.evaluate(node => node.paused));
        if (lesson === 15) {
          assert.equal(await contextPlay.textContent(), "繼續片段");
          const pausedAt = await contextProgress.evaluate(node => node.value);
          assert(pausedAt >= .8);
          await contextPlay.click();
          await nativePlaying(start + pausedAt - .05);
          assert.equal(await contextPlay.textContent(), "暫停片段");
          await contextPlay.click();
          assert(await audio.evaluate(node => node.paused));
        }
        assert.equal(await panel.getByRole("radio").count(), 0, "Brief play/pause cannot count as listening");
        const resumeFrom = lesson === 15 ? start + await contextProgress.evaluate(node => node.value) - .05 : null;
        await finishClip(panel, audio, start, end, resumeFrom);
        assert(Math.abs(await audio.evaluate(node => node.currentTime) - end) < .08, `L${lesson} full clip ends at measured boundary`);
        assert(Math.abs(await contextProgress.evaluate(node => node.value - node.max)) < .08, "The media timeline reaches the clip endpoint");
        assert.match(await panel.locator("[data-listening-gate]").textContent(), /選好答案後，按「核對答案」/u);

        const options = panel.getByRole("radio");
        assert.equal(await options.count(), 3);
        await options.nth((answer + 1) % 3).check();
        await panel.getByRole("button", {name:"核對答案"}).click();
        assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-correct"), "false");
        assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-basis"), "listening");
        assert((await panel.locator("[data-listening-evidence]").textContent()).includes(quote));
        await panel.getByText("查看這段原稿", {exact:true}).click();
        assert(await panel.locator("dl").isVisible());
        assert((await panel.locator("dl").innerText()).includes(quote));
        if (lesson === 15) assert.match(await panel.locator("dl").innerText(), /本当にお伺いしてもよろしいんでしょうか/u);
        if (lesson === 16) assert.match(await panel.locator("dl").innerText(), /何でもものは考えよう/u);
        const speed = panel.locator("[data-playback-speed]");
        const replayRate = lesson === 15 ? .75 : 2;
        await speed.selectOption(String(replayRate));
        await panel.getByRole("button",{name:"重播關鍵句"}).click();
        await nativePlaying(keyStart);
        assert.equal(await audio.evaluate(node => node.playbackRate), replayRate);
        const keyProgress = panel.locator('[data-listening-progress="key"]');
        assert(Math.abs(await keyProgress.evaluate(node => node.max) - (keyEnd - keyStart)) < .01);
        assert(await panel.locator('[data-listening-restart="key"]').isVisible());
        if (mockMedia) await audio.evaluate((node, stop) => {
            node.currentTime = stop + .04;
            node.dispatchEvent(new Event("timeupdate"));
          }, keyEnd);
        await page.waitForFunction(() => document.querySelector("#lesson-audio").paused);
        assert(Math.abs(await audio.evaluate(node => node.currentTime) - keyEnd) < .08, `L${lesson} key clip ends at measured boundary`);
        assert(Math.abs(await keyProgress.evaluate(node => node.value - node.max)) < .08, "Key sentence has its own timeline");
        if (lesson === 15) {
          if (screenshots) await page.screenshot({path: pictureDir + "/" + name + "-lesson-15-evidence-390.png"});
          await speed.selectOption("1");
        }
        await panel.getByRole("button",{name:"重新聆聽"}).click();
        assert(!await panel.locator("dl").isVisible());
        assert.equal(await contextProgress.evaluate(node => node.value), 0);
        assert(await keyProgress.isHidden());
        assert.equal(await options.count(), 0, "Listening retry masks transcript and resets eligibility");
        if (await roleHelp.count()) {
          await roleHelp.click();
          await page.waitForFunction(() => document.querySelector("[data-listening-role-cue]").textContent.length > 0);
          assert.match(await roleCue.textContent(), lesson === 15 ? /伊爾萬先說，接着是米勒，最後是中村課長/u : /華特是男聲，和泉是女聲/u);
          assert.match(await panel.locator("[data-listening-gate]").textContent(), /已用說話者提示/u);
          assert.equal(await options.count(), 0, "A speaker hint alone never unlocks the question");
          await roleHelp.click();
          assert(!await roleCue.isVisible());
          await speed.selectOption("2");
          await finishClip(panel, audio, start, end);
          await options.nth(answer).check();
          await panel.getByRole("button", { name: "核對答案" }).click();
          assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-basis"), "hinted");
          assert.match(await panel.locator("[data-listening-feedback]").textContent(), /^說話者提示輔助。答對了。/u);
          await panel.getByRole("button", { name: "重新聆聽" }).click();
          assert.doesNotMatch(await panel.locator("[data-listening-gate]").textContent(), /已用說話者提示/u);
        }
        const phone = lesson === 15 ? {width: 320, height: 620} : {width: 390, height: 844};
        await page.setViewportSize(phone);
        const disclose = panel.getByText("查看這段原稿", {exact:true});
        if (lesson === 15) await disclose.press("Enter");
        else await disclose.click();
        const firstLine = panel.locator(".hy-listening-transcript dd").first();
        await page.waitForFunction(() => document.activeElement.matches(".hy-listening-transcript dl"));
        const bounds = await firstLine.evaluate(line => {
          const text = line.getBoundingClientRect();
          const answers = document.querySelector(".hy-listening-options").getBoundingClientRect();
          return { top: text.top, bottom: text.bottom, options: answers.top, height: innerHeight };
        });
        assert(bounds.top >= 0 && bounds.bottom <= bounds.height && bounds.bottom < bounds.options,
          `L${lesson} first full sentence appears before the answers and inside the viewport ${JSON.stringify(bounds)}`);
        if (screenshots && (lesson === 15 || lesson === 18)) {
          await page.screenshot({path:pictureDir + "/" + name + "-lesson-" + lesson + "-script-" + phone.width + ".png"});
        }
        await panel.getByText("查看這段原稿", {exact:true}).click();
        await options.nth(answer).check();
        await panel.getByRole("button",{name:"核對答案"}).click();
        assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-correct"), "true");
        assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-basis"), "reading");
        const output = panel.locator("[data-listening-output]");
        const scene = output.locator("[data-output-scene]");
        const sample = output.locator("[data-output-sample]");
        const checks = output.locator("[data-output-checks] li");
        assert(await output.isVisible());
        assert(!await scene.isVisible() && !await sample.isVisible());
        await output.locator(":scope > summary").click();
        assert(await scene.isVisible() && !await sample.isVisible());
        if (lesson === 15) assert.match(await scene.textContent(), /展覽.*部長/);
        await output.locator("[data-output-reference] summary").click();
        assert(await sample.isVisible());
        assert.equal(await sample.getAttribute("lang"), "ja");
        assert([2, 3].includes(await checks.count()));
        assert(await panel.locator("[data-play-key]").isEnabled(), "No blocking step after the listening task");
        if (lesson === 15) assert.match(await sample.textContent(), /お言葉に甘えて.*部長もご一緒にいかがですか/);
        await page.setViewportSize({width: 390, height: 844});
        await panel.getByRole("button",{name:"重新聆聽"}).click();
        assert(!await output.isVisible());
        assert(!await sample.isVisible());
        if (lesson === 20) {
          await panel.locator("[data-play-context]").click();
          await nativePlaying(start);
          await audio.evaluate((node, end) => { node.currentTime = end; }, end);
          await page.waitForFunction(() => document.querySelector("#lesson-audio").paused);
          assert.equal(await options.count(), 0, "Jumping to the end does not qualify, even after a previous full listen");
          await finishClip(panel, audio, start, end);
          await options.nth(answer).check();
          await panel.getByRole("button", {name:"核對答案"}).click();
          assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-basis"), "listening");
        }

        await panel.locator("[data-play-context]").click();
        await nativePlaying(start);
        await panel.getByRole("button", { name: "完整會話及原稿" }).click();
        assert(!await panel.isVisible());
        assert(await stage.isVisible());
        assert(await stage.locator(".stage-heading h2").evaluate(node => node === document.activeElement));
        assert(await audio.evaluate(node => node.paused), "Exiting the focused mode pauses audio");
        await page.getByRole("button", {name:"先聽後揭稿", exact:true}).click();
        assert(await panel.isVisible());
        if (lesson !== 20) assert.equal(await panel.getByRole("radio").count(), 3, "Opening the complete transcript unlocks reading-assisted practice");
        await page.goto(url + "?mode=dialogue");
        assert(await stage.isVisible(), "Explicit full-conversation links still open the transcript");

        await page.goto(url + "?mode=listen-first");
        if (lesson === 15) {
          await contextPlay.click();
          await nativePlaying(start);
        }
        for (const [width, height] of [[320,620],[390,844],[768,1024],[844,390],[1440,900]]) {
          await page.setViewportSize({width,height});
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `L${lesson} ${name} ${width}px overflow`);
          if (lesson === 15) {
            const controls = await panel.locator(".hy-listening-audio").boundingBox();
            for (const control of [contextPlay, contextRestart, contextProgress, speed]) {
              const box = await control.boundingBox();
              assert(box.x >= controls.x && box.x + box.width <= controls.x + controls.width + 1);
            }
            if (width === 320 && screenshots) {
              await page.screenshot({path: pictureDir + "/" + name + "-lesson-15-playing-320.png"});
            }
          }
          if (width === 768 && lesson === 15) {
            const source = page.locator(".source-note > a.secondary-button");
            assert(await source.locator(".internet-required").isVisible());
            assert(await source.evaluate(link => {
              const label = document.createRange();
              label.selectNode(link.firstChild);
              const credit = link.previousElementSibling.getBoundingClientRect();
              return label.getClientRects().length === 1 && link.getBoundingClientRect().top >= credit.bottom;
            }), "The source link follows the credit block on one row at 768px");
            if (screenshots) await page.screenshot({path: pictureDir + "/" + name + "-lesson-15-source-768.png", fullPage: true});
          }
        }
        await page.setViewportSize({width:390,height:844});
      }
      assert.deepEqual(errors, []);
      console.log(`${name}: eight full clips and key replays (${mockMedia ? "controlled media" : "native MP3"}), answer workflow, role cue and five viewports.`);

      if (name === "chromium" && !process.argv.includes("--native-only")) {
        const offline = await browser.newContext();
        await offline.route("https://**/*", route => route.abort());
        const offlinePage = await offline.newPage();
        await offlinePage.goto(base + "chapter-15-textbook.html");
        await offlinePage.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector(".pwa-status")?.dataset.state === "online");
        await offlinePage.locator(".site-utilities > summary").click();
        await offlinePage.locator(".pwa-status").click();
        await offlinePage.locator("[data-offline-download]").click();
        await offlinePage.waitForFunction(() => document.querySelector(".pwa-status")?.dataset.state === "ready", null, {timeout:90000});
        await offline.setOffline(true);
        await offlinePage.reload();
        const panel = offlinePage.locator("#hy-listening-panel");
        await panel.locator("[data-play-context]").click();
        assert(await panel.locator("[data-listening-fallback]").isVisible());
        await panel.getByText("查看這段原稿", {exact:true}).click();
        assert(await panel.locator("dl").isVisible());
        await panel.getByRole("radio").first().check();
        await panel.getByRole("button",{name:"核對答案"}).click();
        assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-correct"), "true");
        assert.equal(await panel.locator(".hy-listening-evidence").getAttribute("data-basis"), "reading");
        await panel.getByRole("button",{name:"重新聆聽"}).click();
        assert.equal(await panel.getByRole("radio").count(), 0);
        assert(!await panel.locator("dl").isVisible());
        await offline.close();
        console.log("chromium: real offline installation, audio fallback, optional Japanese transcript and answer feedback.");
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  lines.close();
  preview.kill();
}
