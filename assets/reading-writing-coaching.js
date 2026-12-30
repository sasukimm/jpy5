(() => {
  const entries = {
    13: {
      draft: "#teacher-writing textarea",
      checks: [
        "用「～の頃」「そのうち」「～か月目／年目にして」「今でも」分清四個時間段。",
        "比較最初和現在的想法，補一件令你改變的具體經歷。",
        "重讀時間轉折。如果刪去其中一句，讀者仍看得出事情先後嗎？",
      ],
    },
    14: {
      draft: 'textarea[data-textbook-draft="challenge-essay"]',
      checks: [
        "先交代這個人或娛樂在哪些地方、哪些人之間受歡迎。",
        "每個理由補一個具體例子。讀者應看得出它怎樣吸引人。",
        "結尾歸納最主要的理由，讓它呼應開頭。",
      ],
    },
    15: {
      draft: 'textarea[data-textbook-draft="challenge-writing"]',
      checks: [
        "先說清楚你要比較螞蟻和人類社會的哪一點。",
        "用一個課文例子和一個自己想到的人類例子，說明相似或不同之處。",
        "以「～そうです」或「本文によると」交代讀到的資料，再用「～と思います」帶出自己的判斷。",
      ],
    },
    16: {
      draft: 'textarea[data-textbook-draft="challenge-article"]',
      checks: [
        "先用標題和首句交代主要事件，再補時間、地點和相關人物。",
        "把經過與結果按先後排列，讀者應能分清已發生的事與下一步安排。",
        "加入引語時，寫清楚是哪一位當事人說的。新聞稿先交代可查證的事，個人看法可另寫成評論。",
      ],
    },
    17: {
      draft: 'textarea[data-textbook-draft="challenge-writing"]',
      checks: [
        "先寫清楚是哪個公司或商品的名稱，再解釋名稱的意思。",
        "用「～ことから」或「～ところから」把名稱和具體事實連起來。",
        "傳聞可用「～と言われています」表達。查得到的資料可寫明出處。",
      ],
    },
    18: {
      draft: 'textarea[data-textbook-draft="challenge-scenario"]',
      checks: [
        "每句標明是「僕」還是渡邊昇說的，讓對話有清楚的來回。",
        "選一處加入聲調或小動作，讓讀者看得出人物對削鉛筆機的興趣。",
        "重讀相鄰兩句，核對動作和反應符合人物剛聽到的話。",
      ],
    },
    19: {
      draft: 'textarea[data-source-note="source-challenge"]',
      checks: [
        "先讓讀者明白誰參加、要做甚麼，以及活動如何進行。",
        "用一項具體行動支持每個預期效果。分開說明學會甚麼、怎樣合作、如何看待物品。",
        "結尾回到活動如何改變人和物品的關係，刪去重複的句子。",
      ],
      sample: {
        title: "学校の本を長く使うために",
        label: "應用程式範文 · 約四百字構成",
        paragraphs: [
          ["", "私の学校で、図書室の本を修理する会を開いたらどうだろう。生徒が三、四人の班になり、司書の先生と一緒に、よく読まれて傷んだ本を調べる。全部を一度に直すのは難しいので、班ごとに優先する本を一冊選び、選んだ理由も記録する。直した本は貸し出しの棚に戻し、作業の前後を写真に撮って紹介する。"],
          ["", "第一に、どこが傷みやすいかを見比べることで、本の作りや扱い方が分かる。第二に、手先の器用な人だけでなく、傷んだ場所を記録する人や、次に読む人のために扱い方を説明する人も必要になる。それぞれの得意なことを生かしながら、班の中で相談して進められる。第三に、自分で手入れした本が再び借りられると、物を長く使う意味を実感できるだろう。"],
          ["", "この活動を通して身につけたいのは、修理の技術だけではない。古い物でも手入れをすれば、次の人に役立つことがある。捨てる前によく見て、できることを考える習慣を育てたい。"],
        ],
      },
    },
    20: {
      draft: 'textarea[data-source-note="source-challenge"]',
      checks: [
        "開頭先說明這是甚麼，以及它和當地生活有甚麼關係。初次接觸的讀者應能跟得上。",
        "寫一個看得見或聽得到的細節，再介紹一位參與者或一種工作，說清楚吸引你的原因。",
        "想像讀者只看標題和圖片說明。標題能否引起好奇？圖說能否補充正文？",
      ],
      sample: {
        title: "竹でできた劇場で、香港の広東オペラに出会う",
        label: "應用程式範文 · 一頁雜誌文章",
        paragraphs: [
          ["", "香港の祭りでは、広場に大きな竹の劇場が現れることがあります。中で上演されるのは「粤劇（えつげき）」と呼ばれる広東オペラです。お寺の祭りなどで、神様に感謝するために芝居を奉納してきた習慣と関係があります。香港では、かつての村だけでなく、市街地でもこうした舞台が作られてきました。"],
          ["初めて見るなら、衣装と動きに注目", "広東語が分からなくても、衣装の色や役者の動きから場面の雰囲気が伝わってきます。例えば、同じ役者が舞台に立っていても、音楽が変わると、場面が急に緊張したものに感じられます。何を話しているかを全部理解するより、まず気になった動きを一つ見つけてみてください。"],
          ["舞台を支える人たち", "上演を支えているのは役者や演奏者だけではありません。竹を組む職人や、地元の祭りを準備する人たちもいます。祭りの時だけ現れる劇場には、芝居の面白さと、地域の人が力を合わせて一つの場を作る面白さがあります。機会があれば、芝居が始まる前に劇場の外からも見てみてください。"],
        ],
        caption: "写真案：会場の外から竹の劇場を撮る。キャプション例「祭りのために作られた仮設の劇場。竹の骨組みが外から見える。」",
        references: [
          ["香港非物質文化遺產辦事處 · 戲棚搭建技藝", "https://www.icho.hk/en/web/icho/representative_list_bamboo_theatre.html"],
          ["康文署 · 粵劇戲棚匯演", "https://www.lcsd.gov.hk/CE/CulturalService/Programme/sc/chinese_opera/programs_1593.html"],
        ],
      },
    },
  };

  const stage = document.getElementById("reading-practice-stage");
  const lesson = Number(location.pathname.match(/chapter-(\d+)-reading\.html$/u)?.[1]);
  const writing = entries[lesson];
  if (!stage || !writing) return;

  function node(tag, text, lang) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (lang) element.lang = lang;
    return element;
  }

  let guideOpen = false;
  let sampleOpen = false;

  function mount() {
    const draft = stage.querySelector(writing.draft);
    const task = draft?.closest("article");
    if (!task || task.querySelector("[data-writing-coach]")) return;

    const guide = node("details");
    guide.className = "hy-writing-coach";
    guide.dataset.writingCoach = "";
    guide.open = guideOpen;
    guide.addEventListener("toggle", () => { guideOpen = guide.open; });
    guide.append(node("summary", "查看修訂準則"));
    const checks = node("ol");
    checks.className = "hy-writing-coach-checks";
    checks.append(...writing.checks.map(check => node("li", check)));
    guide.append(checks);

    if (writing.sample) {
      const sample = writing.sample;
      const model = node("details");
      model.className = "hy-writing-coach-model";
      model.dataset.writingModel = "";
      model.open = sampleOpen;
      model.addEventListener("toggle", () => { sampleOpen = model.open; });
      model.append(node("summary", "查看應用程式範文"));
      const article = node("div");
      article.className = "hy-writing-coach-article";
      const label = node("p", sample.label);
      label.className = "hy-writing-coach-label";
      article.append(label, node("h3", sample.title, "ja"));
      for (const [heading, paragraph] of sample.paragraphs) {
        if (heading) article.append(node("h4", heading, "ja"));
        article.append(node("p", paragraph, "ja"));
      }
      if (sample.caption) {
        const caption = node("p", sample.caption, "ja");
        caption.className = "hy-writing-coach-caption";
        article.append(caption);
      }
      if (sample.references) {
        const links = node("p", "文化資料 ");
        links.className = "hy-writing-coach-label";
        for (const [index, [label, url]] of sample.references.entries()) {
          const link = node("a", label);
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener";
          if (index) links.append(" · ");
          links.append(link);
        }
        article.append(links);
      }
      model.append(article);
      guide.append(model);
    }

    const belowDraft = task.querySelector(".ch14-character-count, .teacher-writing-count") || draft.closest("label") || draft;
    belowDraft.after(guide);
  }

  mount();
  new MutationObserver(mount).observe(stage, { childList: true, subtree: true });
})();

