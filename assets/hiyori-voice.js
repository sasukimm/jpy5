(() => {
  "use strict";

  const limit = 15000;
  const permissionLimit = 30000;
  const stopTracks = stream => stream?.getTracks().forEach(track => track.stop());
  const micAvailable = () => typeof window.MediaRecorder === "function" &&
    typeof navigator.mediaDevices?.getUserMedia === "function";

  function createPanel(adapter, track) {
    const panel = document.createElement("details");
    panel.className = "hy-voice";
    panel.dataset.hyVoice = "";
    panel.innerHTML = `
      <summary>對照我的聲音</summary>
      <div class="hy-voice-body">
        <p>只供今題重聽，離開即刪除。不會上傳。</p>
        <p class="hy-voice-status" data-voice-status role="status"></p>
        <div class="hy-voice-actions" data-voice-replay hidden>
          <button type="button" data-voice-action="own">重聽我的錄音</button>
          <button type="button" data-voice-action="reference">重聽課本原聲</button>
        </div>
        <div class="hy-voice-actions">
          <button type="button" data-voice-action="record">開始錄音</button>
          <button type="button" data-voice-action="stop" hidden>停止錄音</button>
          <button type="button" data-voice-action="cancel" hidden>取消</button>
          <span data-voice-time aria-hidden="true" hidden></span>
          <button type="button" data-voice-action="delete" hidden>刪除錄音</button>
        </div>
      </div>`;

    const events = new AbortController();
    const on = (element, type, listener) => element?.addEventListener(type, listener, { signal: events.signal });
    const getButton = action => panel.querySelector('[data-voice-action="' + action + '"]');
    const status = panel.querySelector("[data-voice-status]");
    const time = panel.querySelector("[data-voice-time]");
    const replay = panel.querySelector("[data-voice-replay]");
    const ownAudio = new Audio();
    ownAudio.preload = "metadata";
    const referenceAudio = adapter.audio();
    let generation = 0;
    let phase = "idle";
    let take = null;
    let recordingUrl = "";
    let timer = null;
    let clock = null;
    let startedAt = 0;
    let referencePlaying = false;
    let notice = "";

    const active = () => panel.open && panel.isConnected && !document.hidden && adapter.active();

    function showTime() {
      const elapsed = Math.min(limit, Math.max(0, performance.now() - startedAt));
      const seconds = Math.floor(elapsed / 1000);
      time.textContent = `0:${String(seconds).padStart(2, "0")} / 0:15`;
    }

    function render() {
      const canRecord = micAvailable();
      const record = getButton("record");
      record.hidden = !canRecord || phase === "requesting" || phase === "recording" || phase === "finishing";
      record.textContent = recordingUrl ? "重錄" : "開始錄音";
      getButton("stop").hidden = phase !== "recording";
      getButton("cancel").hidden = phase !== "requesting";
      time.hidden = phase !== "recording";
      replay.hidden = !recordingUrl;
      getButton("delete").hidden = !recordingUrl;
      getButton("own").textContent = ownAudio.paused ? "重聽我的錄音" : "暫停我的錄音";
      getButton("reference").textContent = referencePlaying ? "暫停課本原聲" : "重聽課本原聲";
      getButton("reference").disabled = !adapter.referenceAvailable();
      status.textContent = notice || (canRecord ? "最多錄 15 秒。重聽後可自行比較節奏和發音。" : "這部裝置無法錄音。你可以照常開口練習，再作自評。");
    }

    function clearTimers() {
      clearTimeout(timer);
      clearInterval(clock);
      timer = clock = null;
    }

    function releaseTake() {
      if (!take) return;
      const { recorder, stream, chunks } = take;
      take = null;
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // The input may already have ended.
      } finally {
        stopTracks(stream);
        chunks.length = 0;
      }
    }

    function pauseReference() {
      if (!referencePlaying) return;
      referencePlaying = false;
      adapter.stopReference();
    }

    function discard(message = "") {
      generation++;
      clearTimers();
      releaseTake();
      ownAudio.pause();
      if (recordingUrl) {
        ownAudio.removeAttribute("src");
        ownAudio.load();
        URL.revokeObjectURL(recordingUrl);
        recordingUrl = "";
      }
      pauseReference();
      phase = "idle";
      notice = message;
      render();
    }

    function stopRecording() {
      if (phase !== "recording" || !take) return;
      clearTimers();
      const moveFocus = document.activeElement === getButton("stop");
      const { recorder, stream } = take;
      phase = "finishing";
      notice = "正在準備重聽。";
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        discard("未能完成錄音。你可以照常開口練習。");
        return;
      } finally {
        stopTracks(stream);
      }
      render();
      if (moveFocus) {
        status.tabIndex = -1;
        status.focus({ preventScroll: true });
      }
    }

    async function record() {
      if (!active() || !micAvailable() || phase === "recording" || phase === "requesting" || phase === "finishing") return;
      discard();
      adapter.stopReference();
      const request = generation;
      phase = "requesting";
      notice = "等待咪高峰權限。";
      render();
      getButton("cancel").focus({ preventScroll: true });
      timer = setTimeout(() => {
        if (request !== generation || !active()) return;
        discard("等候權限已逾時。可以再試，或照常自評。");
        getButton("record").focus({ preventScroll: true });
      }, permissionLimit);

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (request !== generation || !active()) {
          stopTracks(stream);
          return;
        }
        clearTimers();
        if (!stream.getAudioTracks().some(track => track.readyState === "live")) throw new Error();
        const recorder = new MediaRecorder(stream);
        const chunks = [];
        const currentTake = { recorder, stream, chunks };
        take = currentTake;
        const current = () => request === generation && take === currentTake && active();
        recorder.ondataavailable = event => {
          if (current() && event.data.size) chunks.push(event.data);
        };
        recorder.onstop = () => {
          stopTracks(stream);
          if (!current()) return;
          const blob = chunks.length && new Blob(chunks, { type: recorder.mimeType || chunks[0].type });
          releaseTake();
          if (!blob?.size) {
            discard("未能錄下聲音。可以再試，或照常自評。");
            return;
          }
          recordingUrl = URL.createObjectURL(blob);
          ownAudio.src = recordingUrl;
          phase = "ready";
          notice = "錄音已就緒。";
          render();
          if (document.activeElement === status) getButton("own").focus({ preventScroll: true });
        };
        recorder.onerror = () => {
          if (request === generation) discard("暫時無法錄音。可以照常開口練習和自評。");
        };
        recorder.start();
        phase = "recording";
        startedAt = performance.now();
        timer = setTimeout(stopRecording, limit);
        clock = setInterval(showTime, 250);
        notice = "錄音中";
        showTime();
        render();
        if (document.activeElement === getButton("cancel") || document.activeElement === document.body) {
          getButton("stop").focus({ preventScroll: true });
        }
      } catch {
        stopTracks(stream);
        if (request === generation && active()) {
          discard("暫時無法使用咪高峰。可以照常開口練習和自評。");
          panel.querySelector("summary").focus({ preventScroll: true });
        }
      }
    }

    async function playOwn() {
      if (!active() || !recordingUrl) return;
      if (!ownAudio.paused) {
        ownAudio.pause();
        return;
      }
      pauseReference();
      adapter.stopReference();
      const request = generation;
      try {
        ownAudio.currentTime = 0;
        await ownAudio.play();
        if (request !== generation || !active()) ownAudio.pause();
      } catch {
        if (request === generation && active()) {
          notice = "這段錄音未能播放。可以重錄或繼續練習。";
          render();
        }
      }
    }

    function playReference() {
      if (!active() || !recordingUrl || !adapter.referenceAvailable()) return;
      if (referencePlaying) pauseReference();
      else {
        ownAudio.pause();
        referencePlaying = adapter.playReference(track);
      }
      render();
    }

    on(panel.querySelector("summary"), "click", () => {
      if (panel.open) discard();
    });
    on(panel, "toggle", () => {
      if (!panel.open) discard();
      else render();
    });
    on(panel, "click", event => {
      const action = event.target.closest("[data-voice-action]")?.dataset.voiceAction;
      if (action === "record" && event.isTrusted) record();
      if (action === "stop") stopRecording();
      if (action === "own") playOwn();
      if (action === "reference") playReference();
      if (action === "delete" || action === "cancel") {
        discard(action === "delete" ? "已刪除錄音。" : "已取消錄音。");
        getButton("record").focus({ preventScroll: true });
      }
    });
    for (const event of ["play", "pause", "ended"]) on(ownAudio, event, render);
    for (const event of ["online", "offline"]) on(window, event, render);
    for (const event of ["pause", "ended", "error"]) on(referenceAudio, event, () => {
      if (referencePlaying && !adapter.referenceBusy()) {
        referencePlaying = false;
        adapter.refreshReference();
        render();
      }
    });

    render();
    return {
      panel, render, discard,
      beforeReference() {
        ownAudio.pause();
        pauseReference();
        if (phase === "recording" || phase === "requesting") discard("已停止錄音。聽完課本原聲後可以再錄。");
        else render();
      },
      dispose() {
        events.abort();
        discard();
        panel.remove();
      },
    };
  }

  window.HiyoriVoice = Object.freeze({
    create(adapter) {
      let mounted;
      let entry;
      let kind;
      const dispose = () => {
        mounted?.dispose();
        mounted = entry = kind = undefined;
      };
      return {
        sync(host, nextEntry, track) {
          if (!host || !track) { dispose(); return; }
          if (!mounted || entry !== nextEntry || kind !== host.dataset.hyVoiceSlot) {
            dispose();
            entry = nextEntry;
            kind = host.dataset.hyVoiceSlot;
            mounted = createPanel(adapter, track);
          }
          if (mounted.panel.parentElement !== host) host.replaceChildren(mounted.panel);
          mounted.render();
        },
        discard() { mounted?.discard(); },
        beforeReference() { mounted?.beforeReference(); },
        dispose,
      };
    },
  });
})();

