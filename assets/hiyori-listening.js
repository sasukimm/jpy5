(() => {
  // Sentence playback corrections keyed by the original lesson and exercise ID.
  const shortRanges = {
    13: { 1: [34.60, 36.94], 2: [64.60, 69.60] },
    14: { 4: [104.16, 106.03], 6: [144.72, 147.58] },
    15: { 3: [68.75, 69.98], 5: [116.52, 118.49], 6: [119.53, 121.14], 7: [141.90, 143.11], 8: [149.94, 152.76] },
    16: {
      1: [32.60, 33.31], 2: [34.83, 35.64], 3: [52.04, 52.71], 4: [59.86, 60.66], 5: [64.43, 65.52],
      6: [84.01, 84.81], 7: [88.03, 88.73], 8: [90.53, 91.77], 9: [96.97, 97.83], 10: [98.10, 99.98],
    },
    17: { 2: [17.90, 20.10], 3: [30.76, 32.13], 4: [34.48, 36.28], 6: [55.25, 56.69], 8: [114.67, 116.47], 9: [131.68, 132.26] },
    18: { 4: [57.43, 58.46], 6: [67.92, 68.68], 10: [100.77, 103.13], 13: [116.50, 118.76] },
    19: { 3: [94.12, 96.68], 6: [147.42, 149.34], 7: [150.55, 152.24] },
    20: { 1: [11.93, 15.94], 2: [22.94, 26.53], 3: [31.69, 33.94], 5: [110.98, 113.32], 6: [211.30, 213.12], 7: [213.54, 217.50] },
  };

  function shortRangeFor(lesson, targetId) {
    const range = shortRanges[lesson]?.[targetId];
    if (!range) return;
    const [start, end] = range;
    return { start, end };
  }

  const exercises = {
    13: {
      focus: "聽出對方如何重述諺語",
      question: "桑托斯怎樣解釋剛才提到的巴西諺語？",
      options: ["即使一直唱歌，也不一定會遇上好事。", "若常唱着歌生活，就會遇上許多好事。", "遇上好事之後，人才會開心地唱歌。"],
      answer: 1,
      feedback: ["「暮らせば」提出條件，接着說的是會有好事。", "「歌って暮らせば」是條件，「いいことがいっぱいある」是結果。", "留意「～ば」所連接的前後次序。唱着歌生活是條件。"],
      range: [64.60, 69.60], key: 2, keyRange: shortRangeFor(13, 2),
      transcript: [["サントス", "つまり、歌って暮らせば、いいことがいっぱいあるってことです。"]],
      evidence: "歌って暮らせば、いいことがいっぱいある"
    },
    14: {
      focus: "聽出對方對故事的反應",
      question: "聽完鐵郎母親的遭遇，小川怎樣形容這段故事？",
      options: ["他覺得故事很有趣。", "他覺得鐵郎本人很可怕。", "他覺得故事很可怕。"],
      answer: 2,
      feedback: ["他說的是「恐ろしい」，並沒有說「面白い」。", "「恐ろしい」修飾的是「話」。", "「恐ろしい話だね」形容剛聽到的故事很可怕，句尾「ね」和對方分享感受。"],
      range: [101.32, 106.03], key: 4, keyRange: shortRangeFor(14, 4),
      transcript: [["ジャン", "犠牲になったってわけ。"], ["小川", "ええーっ、恐ろしい話だね。"]],
      evidence: "恐ろしい話だね"
    },
    15: {
      focus: "分清誰提出邀請、誰領情",
      question: "誰提出邀請？米勒接着怎樣回應？",
      options: [
        "伊爾萬邀請兩人去看演出。米勒提議和中村一起接受。",
        "伊爾萬邀請兩人去看演出。米勒提議請伊爾萬另選日子。",
        "中村邀請兩人去看演出。米勒提議和伊爾萬一起接受。"
      ],
      answer: 0,
      feedback: [
        "伊爾萬用「いらっしゃいませんか」邀請。米勒用「お言葉に甘えて」領情，再提議和中村一起去聽。",
        "米勒說「聞かせていただきましょうよ」，提議兩人接受邀請，並沒有提出改期。",
        "伊爾萬說自己會登台，再說「ご招待いたしますよ」。中村則問自己可否前往。"
      ],
      range: [129.77, 147.53], key: 7, keyRange: { start: 141.09, end: 144.80 },
      roleCue: "伊爾萬先說，接着是米勒，最後是中村課長。",
      transcript: [
        ["イルワン", "よろしかったら、この日曜日、昔の仲間と発表会に出るんですが、いらっしゃいませんか。ご招待いたしますよ。"],
        ["ミラー", "え？ よろしいんですか。"],
        ["ミラー", "課長、お言葉に甘えて、聞かせていただきましょうよ。"],
        ["中村課長", "本当にお伺いしてもよろしいんでしょうか。"]
      ],
      evidence: "課長、お言葉に甘えて、聞かせていただきましょうよ。"
    },
    16: {
      focus: "聽出對方怎樣安慰朋友",
      question: "青木後悔沒乘巴士。加里娜接着勸他怎樣做？",
      options: ["請他仔細想想當時是怎樣跌倒的。", "勸他別再為已發生的事煩惱。", "勸他下次一定要改乘巴士。"],
      answer: 1,
      feedback: ["加里娜接的是「くよくよしないで」，意思是別再為這件事煩惱。", "「くよくよ」指反覆為事情苦惱，「～しないで」是在勸他放下。", "提到巴士的是青木。加里娜叫他別再煩惱。"],
      range: [89.70, 100.03], key: 10, keyRange: shortRangeFor(16, 10),
      transcript: [["カリナ", "「何でもものは考えよう」だよ。"], ["青木", "でもなあ……。あーあ。バスで行っとけばよかったなあ。"], ["カリナ", "くよくよしないで。"]],
      evidence: "くよくよしないで。"
    },
    17: {
      focus: "聽清誰扮演哪個角色",
      question: "優太說明天會撒豆。照他的說法，誰會扮鬼？",
      options: ["優太自己。", "優太的媽媽。", "優太的爸爸。"],
      answer: 2,
      feedback: ["說明天撒豆的是優太。他用「お父さんが」指出扮鬼的是爸爸。", "留意「鬼になる」前面是「お父さんが」。", "優太說「お父さんが鬼になるんだよ」。桑托斯再問一句確認。"],
      range: [108.38, 116.47], key: 8, keyRange: shortRangeFor(17, 8),
      transcript: [["優太", "あのね、あした豆まきするんだ。お父さんが鬼になるんだよ。"], ["サントス", "へえ、お父さんが鬼なの。"]],
      evidence: "お父さんが鬼なの"
    },
    18: {
      focus: "聽懂兩人如何化解爭執",
      question: "爭執之後，誰先道歉？另一個人怎樣回應？",
      options: ["華特先道歉，和泉也道歉。", "和泉先道歉，華特也道歉。", "華特先道歉，和泉只表示同意收拾。"],
      answer: 0,
      feedback: ["華特先說「ごめん」。和泉用「私こそ、ごめん」回應，也承認自己有責任。", "先說「ちょっと言い過ぎたみたい」的人是華特。", "和泉說「私こそ、ごめん」。她也道歉，並非只同意收拾。"],
      range: [108.28, 118.80], key: 13, keyRange: shortRangeFor(18, 13),
      roleCue: "華特是男聲，和泉是女聲。",
      transcript: [["ワット", "ごめん、ちょっと言い過ぎたみたい。いずみが物を大事にするってことはよく分かってるよ。"], ["いずみ", "ううん、私こそ、ごめん。"]],
      evidence: "私こそ、ごめん"
    },
    19: {
      focus: "聽出說話者希望怎樣運用經驗",
      question: "馬約蘭希望把做機械人的經驗用在哪項劇團工作？",
      options: ["編寫劇本。", "製作舞台裝置。", "製作戲服。"],
      answer: 1,
      feedback: ["留意「経験を」之後，他說的是「舞台装置作り」。", "「舞台装置作りに」點出經驗要用的地方，「生かせたら」表示他希望能活用它。", "「舞台装置作り」是製作舞台裝置，不是製作戲服。"],
      range: [147.42, 152.24], key: 7, keyRange: { start: 149.34, end: 152.24 },
      transcript: [["マヨラン", "ロボット作りの経験を舞台装置作りに生かせたらいいなと思います。"]],
      evidence: "舞台装置作りに生かせたらいいなと思います"
    },
    20: {
      focus: "聽出訪談開場交代的目的",
      question: "訪問者道謝和自我介紹後，怎樣說明來訪的目的？",
      options: ["邀請臥牙丸代表研究中心舉行相撲示範。", "請臥牙丸為研究中心的刊物撰寫相撲專欄。", "在研究中心的刊物上介紹臥牙丸。"],
      answer: 2,
      feedback: ["「機関誌」是機構的刊物。訪問者交代刊物用途，並沒有提出示範邀請。", "「臥牙丸関を」是「紹介する」的賓語。訪問者要介紹臥牙丸。", "「機関誌『国際人』に」指出刊登的地方，「ご紹介させていただきたい」說明她希望介紹臥牙丸。"],
      range: [11.55, 26.53], key: 2, keyRange: { start: 22.94, end: 26.53 },
      transcript: [["イー・ジンジュ", "本日は、お忙しいところ、お時間をいただき、ありがとうございます。AKC研究センターのイー・ジンジュと申します。当センターの機関誌「国際人」に臥牙丸関をご紹介させていただきたいと思って参りました。"]],
      evidence: "臥牙丸関をご紹介させていただきたいと思って参りました"
    }
  };

  const replyPractice = {
    13: {
      scene: "同學話早啲準備，到時就冇咁慌。用日文換句話講，確認你有冇聽錯。",
      sample: "つまり、早めに準備しておけば、慌てずに済むってことですか。",
      checks: ["有冇保留「早啲準備」同結果之間嘅關係？", "有冇留位畀同學確認你嘅理解？"]
    },
    14: {
      scene: "朋友講到有人深夜見到架冇人揸嘅車慢慢駛近。用日文回應你嘅感受，再問落去。",
      sample: "怖い話だね。それで、その人はどうしたの？",
      checks: ["你係回應個故事，定係評論講故事嘅人？", "聽得出你想知後續點樣嗎？", "語氣適合同朋友傾偈嗎？"]
    },
    15: {
      scene: "同事邀請你去睇佢哋辦嘅展覽。先道謝同接受邀請，再請在場嘅部長一齊去。",
      sample: "お誘いありがとうございます。では、お言葉に甘えて、伺います。部長もご一緒にいかがですか。",
      checks: ["同事聽得出你多謝佢同答應出席嗎？", "有冇清楚邀請部長一齊去？", "對住部長，有冇用禮貌嘅問法，例如「いかがですか」？"]
    },
    16: {
      scene: "朋友冇帶遮，淋濕晒，一直話早知睇天氣。先表示理解，再用日文勸佢唔好再自責。",
      sample: "それは大変だったね。でも、あまりくよくよしないで。",
      checks: ["有冇先照顧朋友嘅感受？", "有冇用適合同朋友講嘅語氣勸佢放低？"]
    },
    17: {
      scene: "朋友話今年過年由家姐負責包餃子。用日文問一句，確認自己聽啱咗邊個負責。",
      sample: "へえ、お姉さんがぎょうざを作るの？",
      checks: ["「が」前面係咪你想確認嗰個人？", "句尾聽落似唔似向朋友確認？"]
    },
    18: {
      scene: "你同朋友為咗邊個做簡報而爭執。朋友先道歉，你都想承認自己講得太重。",
      sample: "ううん、私こそごめん。ちょっと言い過ぎたね。",
      checks: ["有冇回應朋友先開口道歉？", "有冇講清楚自己為咩道歉？"]
    },
    19: {
      scene: "你以前整過學校海報，依家想加入社團幫手設計活動宣傳。用日文介紹自己點樣幫到手。",
      sample: "学校でポスターを作った経験を、イベントの宣伝に生かせたらいいなと思います。",
      checks: ["有冇講出一項具體經驗？", "有冇講出打算將經驗用喺邊項社團工作？"]
    },
    20: {
      scene: "你代表學校刊物訪問社區圖書館嘅館長。先道謝，再用日文交代訪問目的。",
      sample: "お忙しいところ、お時間をいただき、ありがとうございます。学校の広報誌で図書館のお仕事をご紹介させていただきたいと思って参りました。",
      checks: ["有冇多謝對方抽時間受訪？", "有冇講清楚會喺邊度、介紹啲咩？", "語氣適合初次見面嘅正式訪問嗎？"]
    }
  };


  function mount({ audio, stage, modes, player, placeSpeed, updateNavigation }) {
    const lesson = Number(location.pathname.match(/chapter-(\d+)-textbook\.html$/)?.[1]);
    const exercise = exercises[lesson];
    const reply = replyPractice[lesson];
    const data = window.JPY5_CONVERSATION;
    const target = (data?.listeningTargets ?? data?.items)?.find(item => item.id === exercise?.key);
    if (!exercise || !target) return;

    const panel = document.createElement("section");
    panel.className = "hy-listening-panel";
    panel.id = "hy-listening-panel";
    panel.setAttribute("aria-labelledby", "hy-listening-title");
    panel.hidden = true;
    const timeline = (track, label) => `
      <div class="hy-listening-timeline">
        <progress data-listening-progress="${track}" aria-label="${label}播放進度" max="1" value="0"></progress>
        <span data-listening-time="${track}" aria-hidden="true"></span>
      </div>`;
    panel.innerHTML = `
      <header>
        <div>
          <h2 id="hy-listening-title" tabindex="-1">先聽後揭稿</h2>
          <p data-listening-focus></p>
        </div>
        <button type="button" data-open-dialogue>完整會話及原稿 <span aria-hidden="true">→</span></button>
      </header>
      <form>
        <fieldset>
          <legend></legend>
          <div class="hy-listening-audio">
            <button type="button" class="hy-listening-play" data-play-context>播放片段</button>
            <button type="button" data-listening-restart="context" aria-label="從頭播放片段" hidden>從頭播放</button>
            <div data-listening-speed></div>
            ${timeline("context", "片段")}
          </div>
          <p class="hy-listening-fallback" data-listening-fallback role="status" hidden>音訊未能播放。你可以展開原稿，從對話找出答案。</p>
          <div class="hy-listening-disclosures">
            ${exercise.roleCue ? `<details class="hy-listening-role-help" data-listening-role-help>
              <summary>查看說話者提示</summary>
              <p class="hy-listening-role-cue" data-listening-role-cue></p>
            </details>` : ""}
            <details class="hy-listening-transcript">
              <summary>查看這段原稿</summary>
              <dl lang="ja" tabindex="-1" aria-label="片段原稿"></dl>
            </details>
          </div>
          <p class="hy-listening-gate" data-listening-gate role="status"></p>
          <div class="hy-listening-options" hidden></div>
        </fieldset>
        <button type="submit" class="hy-listening-check" hidden disabled>核對答案</button>
      </form>
      <div class="hy-listening-evidence" hidden>
        <p data-listening-feedback role="status"></p>
        <blockquote lang="ja" data-listening-evidence></blockquote>
      </div>
      <div class="hy-listening-review-actions" hidden>
        <div class="hy-listening-key-player" data-key-player hidden>
          <button type="button" data-play-key>重播關鍵句</button>
          <button type="button" data-listening-restart="key" aria-label="從頭播放關鍵句" hidden>從頭播放</button>
          ${timeline("key", "關鍵句")}
        </div>
        <button type="button" data-listening-retry>重新聆聽</button>
      </div>
      <details class="hy-listening-output" data-listening-output hidden>
        <summary>情境口說 · 換個場合用日語回應</summary>
        <p data-output-scene></p>
        <p class="hy-listening-output-tip">先自己試講，再睇參考。</p>
        <details data-output-reference>
          <summary>參考說法及自我檢查</summary>
          <p class="hy-listening-output-sample" lang="ja" data-output-sample></p>
          <ul data-output-checks></ul>
        </details>
      </details>`;
    const opener = document.createElement("button");
    opener.type = "button";
    opener.className = "hy-listening-opener";
    opener.textContent = "先聽後揭稿";
    opener.setAttribute("aria-controls", panel.id);
    stage.before(opener, panel);

    const find = selector => panel.querySelector(selector);
    const form = find("form");
    const title = find("h2");
    const check = find(".hy-listening-check");
    const feedback = find("[data-listening-feedback]");
    const evidenceSection = find(".hy-listening-evidence");
    const gate = find("[data-listening-gate]");
    const options = find(".hy-listening-options");
    const reviewActions = find(".hy-listening-review-actions");
    const contextButton = find("[data-play-context]");
    const keyButton = find("[data-play-key]");
    const fallback = find("[data-listening-fallback]");
    const transcript = find(".hy-listening-transcript");
    const scriptLines = transcript.querySelector("dl");
    const roleHelp = find("[data-listening-role-help]");
    const output = find("[data-listening-output]");
    const outputReference = find("[data-output-reference]");
    find("[data-output-scene]").textContent = reply.scene;
    find("[data-output-sample]").textContent = reply.sample;
    for (const question of reply.checks) {
      const item = document.createElement("li");
      item.textContent = question;
      find("[data-output-checks]").append(item);
    }
    const workspace = audio.closest(".audio-workspace");
    const contextLabel = "播放片段";
    find("[data-listening-focus]").textContent = exercise.focus;
    find("legend").textContent = exercise.question;
    find("[data-listening-evidence]").textContent = exercise.evidence;
    for (const [value, text] of exercise.options.entries()) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "hy-listening-answer";
      input.value = value;
      input.disabled = true;
      label.append(input, text);
      options.append(label);
    }
    for (const [speaker, text] of exercise.transcript) {
      const row = document.createElement("div");
      const name = document.createElement("dt");
      const line = document.createElement("dd");
      name.textContent = speaker;
      line.textContent = text;
      row.append(name, line);
      scriptLines.append(row);
    }

    const [start, end] = exercise.range;
    const clip = { start, end };
    const inputs = [...form.querySelectorAll("[type=radio]")];
    const makeTrack = (name, button, range, labels) => ({
      button, range, labels, elapsed: 0, requested: false, pending: null,
      restart: find('[data-listening-restart="' + name + '"]'),
      progress: find('[data-listening-progress="' + name + '"]'),
      time: find('[data-listening-time="' + name + '"]')
    });
    const context = makeTrack("context", contextButton, clip, [contextLabel, "暫停片段", "繼續片段", "重播片段"]);
    const key = makeTrack("key", keyButton, exercise.keyRange ?? target, ["重播關鍵句", "暫停關鍵句", "繼續關鍵句", "重播關鍵句"]);
    let activeTrack;
    let playback;
    let listened = false;
    let usedTranscript = false;
    let usedRoleHint = false;
    let submitted = false;

    function updateGate() {
      const unlocked = listened || usedTranscript;
      const hint = usedRoleHint && !usedTranscript ? "已用說話者提示。" : "";
      const message = submitted ? "已核對答案。"
        : usedTranscript ? "原稿輔助作答。選好答案後，按「核對答案」。"
        : listened ? hint + "選好答案後，按「核對答案」。"
        : hint + "播放完畢後，選答案再按「核對答案」。";
      if (gate.textContent !== message) gate.textContent = message;
      options.hidden = check.hidden = !unlocked;
      check.disabled = !unlocked || submitted || !inputs.some(input => input.checked);
      for (const input of inputs) input.disabled = !unlocked || submitted;
      reviewActions.hidden = !usedTranscript && !submitted;
      find("[data-key-player]").hidden = !submitted;
    }

    function observePlayback() {
      if (!playback || activeTrack !== context || activeTrack.pending !== null || audio.seeking) return;
      const time = audio.currentTime;
      if (playback.startedAt === null) {
        if (!audio.paused) playback.startedAt = performance.now();
        return;
      }
      if (time < end - .12 || time > end + .15) return;
      // Exclude time spent paused, even if the browser has played this range before.
      if (playback.elapsed + performance.now() - playback.startedAt < (end - start) * 500 - 125) return;
      const played = audio.played;
      for (let index = 0; index < played.length; index++) {
        if (played.start(index) > start + .2 || played.end(index) < end - .12) continue;
        playback = null;
        listened = true;
        updateGate();
        return;
      }
    }

    function revealFallback() {
      playback = null;
      if (!panel.hidden) fallback.hidden = false;
      updateButtons();
    }

    function duration(track) {
      return track.range.end - track.range.start;
    }

    function isActive(track) {
      return activeTrack === track && (player.playingSegment || !audio.paused);
    }

    function canResume(track) {
      return track.elapsed > 0 && track.elapsed < duration(track) - .08;
    }

    function updateButtons() {
      for (const track of [context, key]) {
        const [initial, pause, resume, repeat] = track.labels;
        const text = isActive(track) ? pause : canResume(track) ? resume : track.requested ? repeat : initial;
        if (track.button.textContent !== text) track.button.textContent = text;
        track.restart.hidden = !track.requested;
        track.progress.max = duration(track);
        track.progress.value = track.elapsed;
        const time = track.elapsed.toFixed(1) + " / " + duration(track).toFixed(1) + " 秒";
        if (track.time.textContent !== time) {
          track.progress.setAttribute("aria-valuetext", time);
          track.time.textContent = time;
        }
      }
    }

    function updatePosition() {
      if (!activeTrack || audio.seeking) return;
      const { start, end } = activeTrack.range;
      const time = audio.currentTime;
      if (activeTrack.pending !== null) {
        if (audio.paused || Math.abs(time - activeTrack.pending) > .2) return;
        activeTrack.pending = null;
      }
      if (time >= start - .08 && time <= end + .12) {
        activeTrack.elapsed = Math.min(end - start, Math.max(time - start, 0));
      }
    }

    function pauseAttempt() {
      if (playback?.startedAt == null) return;
      playback.elapsed += performance.now() - playback.startedAt;
      playback.startedAt = null;
    }

    function play(track, restart = false) {
      if (navigator.onLine === false) {
        revealFallback();
        return;
      }
      updatePosition();
      if (!restart && isActive(track)) {
        pauseAttempt();
        track.pending = null;
        player.cancel(true);
        updateButtons();
        return;
      }
      const resume = !restart && canResume(track);
      if (!resume) track.elapsed = 0;
      if (track === context && !listened && !submitted) {
        if (!resume || !playback) playback = { elapsed: 0, startedAt: null };
      } else playback = null;
      activeTrack = track;
      track.requested = true;
      track.pending = track.range.start + track.elapsed;
      fallback.hidden = true;
      player.play({ start: track.pending, end: track.range.end });
      updateButtons();
    }

    for (const track of [context, key]) {
      track.button.addEventListener("click", () => play(track));
      track.restart.addEventListener("click", () => play(track, true));
    }
    for (const type of ["play", "playing", "pause", "ended", "seeked", "timeupdate"]) {
      audio.addEventListener(type, () => {
        updatePosition();
        observePlayback();
        if (type === "pause" && audio.paused && !player.playingSegment && audio.currentTime < end - .12) pauseAttempt();
        updateButtons();
      });
    }
    audio.addEventListener("error", revealFallback);
    audio.addEventListener("playing", () => { if (!panel.hidden) fallback.hidden = true; });
    window.addEventListener("offline", revealFallback);
    window.addEventListener("online", () => { fallback.hidden = !audio.error; });

    roleHelp?.addEventListener("toggle", () => {
      const cue = roleHelp.querySelector("[data-listening-role-cue]");
      cue.textContent = roleHelp.open ? exercise.roleCue : "";
      if (roleHelp.open && !submitted) {
        usedRoleHint = true;
        updateGate();
      }
    });
    transcript.addEventListener("toggle", () => {
      if (!transcript.open || panel.hidden) return;
      if (!submitted) {
        usedTranscript = true;
        updateGate();
      }
      scriptLines.focus({ preventScroll: true });
      const first = scriptLines.firstElementChild.getBoundingClientRect();
      const viewport = window.visualViewport?.height ?? window.innerHeight;
      if (first.top < 14 || first.bottom > viewport - 14) {
        transcript.querySelector("summary").scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
    form.addEventListener("change", event => { if (event.target.name === "hy-listening-answer") updateGate(); });
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (submitted || !(listened || usedTranscript)) return;
      const selected = new FormData(form).get("hy-listening-answer");
      if (selected === null) return;
      const index = Number(selected);
      const correct = index === exercise.answer;
      const reading = usedTranscript || transcript.open;
      const hinted = usedRoleHint || roleHelp?.open;
      submitted = true;
      for (const input of inputs) {
        if (Number(input.value) === exercise.answer) input.parentElement.dataset.result = "correct";
        else if (input.checked) input.parentElement.dataset.result = "incorrect";
      }
      updateGate();
      evidenceSection.hidden = output.hidden = false;
      evidenceSection.dataset.correct = String(correct);
      evidenceSection.dataset.basis = reading ? "reading" : hinted ? "hinted" : "listening";
      const method = reading ? "原稿輔助作答。" : hinted ? "說話者提示輔助。" : "聆聽作答。";
      feedback.textContent = method + (correct ? "答對了。" : "再聽聽關鍵句。") + exercise.feedback[index];
      feedback.tabIndex = -1;
      feedback.focus();
    });
    function resetPlayer() {
      playback = activeTrack = null;
      player.cancel(true);
      for (const track of [context, key]) {
        track.elapsed = 0;
        track.requested = false;
        track.pending = null;
      }
      updateButtons();
    }

    find("[data-listening-retry]").addEventListener("click", () => {
      resetPlayer();
      form.reset();
      for (const input of inputs) delete input.parentElement.dataset.result;
      listened = usedTranscript = usedRoleHint = submitted = false;
      transcript.open = false;
      if (roleHelp) roleHelp.open = false;
      evidenceSection.hidden = output.hidden = true;
      output.open = outputReference.open = false;
      updateGate();
      contextButton.focus();
    });

    function show(moveFocus = false) {
      player.cancel(true);
      document.body.classList.add("hy-listening-active");
      stage.hidden = workspace.hidden = opener.hidden = true;
      panel.hidden = false;
      updateNavigation(stage.dataset.listeningMode, true);
      placeSpeed(find("[data-listening-speed]"));
      fallback.hidden = !audio.error && navigator.onLine !== false;
      if (moveFocus) title.focus();
    }
    function close() {
      if (panel.hidden) return;
      resetPlayer();
      stage.hidden = workspace.hidden = opener.hidden = false;
      panel.hidden = true;
      updateNavigation(stage.dataset.listeningMode, false);
      document.body.classList.remove("hy-listening-active");
      placeSpeed(null);
    }
    find("[data-open-dialogue]").addEventListener("click", () => {
      modes.querySelector('[data-mode="dialogue"]').click();
      const heading = stage.querySelector(".stage-heading h2");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
      }
    });
    opener.addEventListener("click", () => show(true));
    modes.addEventListener("click", event => {
      const mode = event.target.closest("[data-mode]")?.dataset.mode;
      if (!mode) return;
      if (mode === "dialogue" && !panel.hidden && !submitted) {
        usedTranscript = true;
        updateGate();
      }
      close();
    }, true);
    updateButtons();
    updateGate();
    return {
      get active() { return !panel.hidden; },
      start(savedMode) {
        const requested = new URLSearchParams(location.search).get("mode");
        if (requested === "listen-first" || (requested === null && !location.hash && (!savedMode || savedMode === "dialogue"))) show();
      }
    };
  }

  window.HiyoriListening = Object.freeze({ mount, shortRangeFor, exerciseFor: lesson => exercises[lesson] });
})();
