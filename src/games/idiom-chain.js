/* ============================================================
 * games/idiom-chain.js — 成语飞花令
 * ============================================================ */
(function () {
  "use strict";

  const BEST_KEY = "ny_party_idiom_best_v2";
  const RING_SEGMENTS = 12;
  const EXTRA_IDIOMS = [
    "一帆风顺","二龙腾飞","三阳开泰","四季平安","五福临门","六六大顺","七星高照","八方来财","九九同心","十全十美",
    "春暖花开","百花齐放","前程似锦","锦绣前程","马到成功","龙马精神","欣欣向荣","蒸蒸日上","心想事成","万事如意",
    "国泰民安","安居乐业","风调雨顺","五谷丰登","百业兴旺","人杰地灵","物华天宝","高山流水","海阔天空","鸟语花香",
    "神采飞扬","意气风发","朝气蓬勃","斗志昂扬","锐意进取","奋发图强","精益求精","持之以恒","锲而不舍","水滴石穿",
    "厚德载物","自强不息","学以致用","知行合一","博学多才","才高八斗","出口成章","妙笔生花","文思泉涌","对答如流",
    "举一反三","触类旁通","豁然开朗","茅塞顿开","恍然大悟","大彻大悟","身临其境","引人入胜","回味无穷","意犹未尽",
    "鸦雀无声","掌声雷动","欢声雷动","载歌载舞","欢声笑语","喜气洋洋","张灯结彩","火树银花","流光溢彩","金碧辉煌",
    "古色古香","雅俗共赏","喜闻乐见","脍炙人口","家喻户晓","妇孺皆知","老生常谈","妙语连珠","出口成章","舌灿莲花",
    "行云流水","龙飞凤舞","笔走龙蛇","入木三分","栩栩如生","惟妙惟肖","呼之欲出","巧夺天工","鬼斧神工","出神入化",
    "炉火纯青","登峰造极","炉火纯青","得心应手","游刃有余","熟能生巧","勤能补拙","笨鸟先飞","后来居上","青出于蓝",
    "百花齐放","百家争鸣","薪火相传","弦歌不辍","一脉相承","源远流长","博大精深","璀璨夺目","熠熠生辉","光芒万丈",
    "星河滚烫","人间理想","未来可期","来日方长","不负韶华","以梦为马","披荆斩棘","乘风破浪","扬帆远航","筑梦远航",
    "欢聚一堂","其乐融融","情同手足","志同道合","心心相印","莫逆之交","肝胆相照","荣辱与共","风雨同舟","同舟共济"
  ];

  const module = {
    container: null,
    app: null,
    deck: [],
    currentWord: "",
    words: [],
    streak: 0,
    best: 0,
    turnSec: 30,
    timeLeft: 30,
    running: false,
    paused: false,
    timer: null,
    _lastWhole: 0,
    _finished: false,
    _recorder: null,
    _recStream: null,
    _recChunks: [],
    _recTicker: null,
    _recDeadline: 0,
    _recording: false,
    _asrBusy: false,
    _judgeBusy: false,
    autoJudge: true,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.turnSec = Math.max(5, Number(app.getGameSettings().idiom_turn_sec) || 30);
      try {
        this.best = Number(localStorage.getItem(BEST_KEY)) || 0;
      } catch (_err) {
        this.best = 0;
      }
      try {
        this.autoJudge = localStorage.getItem("ny_idiom_autojudge") !== "0";
      } catch (_err) {
        this.autoJudge = true;
      }
      this.render();
      this.resetGame();
    },

    unmount() {
      this._stopTimer();
      this._stopRecordingCleanup();
      if (this.app) this.app.setDangerEdge(0, false);
      this.container = null;
    },

    render() {
      const ring = Array.from({ length: RING_SEGMENTS }, (_, i) => {
        const angle = (360 / RING_SEGMENTS) * i;
        return `<span class="ic-ring-seg" data-seg="${i}" style="transform: rotate(${angle}deg) translateY(-46px);"></span>`;
      }).join("");
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">成语飞花令 · 妙语连珠</div>
          <div class="topbar-group">
            <button id="ic-btn-reset" class="pill-btn" type="button">重新起令</button>
            <button id="ic-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="ic-wrap">
          <div class="paper-card ic-main">
            <div class="ic-topline">
              <div>
                <div class="ic-label">当前飞花令尾字</div>
                <div class="ic-current" id="ic-current"></div>
              </div>
              <div class="ic-ring-wrap">
                <div class="ic-ring" id="ic-ring">${ring}<span class="ic-ring-num tabular" id="ic-timer">${this.turnSec}</span></div>
                <div class="ic-ring-label">节奏圆环</div>
              </div>
            </div>
            <div class="ic-hint" id="ic-hint"></div>
            <div class="ic-input-row">
              <input id="ic-input" class="text-input ic-input" type="text" maxlength="24" autocomplete="off" placeholder="输入接龙成语，或口头接龙后由主持人录入" />
              <button id="ic-btn-confirm" class="btn-gold" type="button">确认上屏</button>
              <button id="ic-btn-oral" class="btn-outline" type="button">口头接龙已确认</button>
            </div>
            <div class="ic-voice-bar">
              <button id="ic-btn-mic" class="btn-gold ic-mic-btn" type="button">🎙 语音接龙（点此说话）</button>
              <span class="ic-voice-status" id="ic-voice-status">语音转文字（ASR）识别后自动填入上方，由 DeepSeek 裁判校验接龙</span>
            </div>
            <div class="ic-controls">
              <button id="ic-btn-pause" class="pill-btn" type="button">暂停计时</button>
              <button id="ic-btn-add" class="pill-btn" type="button">续 10 秒</button>
              <button id="ic-btn-hint" class="pill-btn" type="button">锦囊提示</button>
              <button id="ic-btn-ai" class="pill-btn active-tab" type="button">AI 锦囊</button>
              <button id="ic-btn-ai-judge" class="pill-btn" type="button">AI 判定</button>
              <button id="ic-btn-autojudge" class="pill-btn" type="button"></button>
              <span class="ic-score tabular">当前连击 <b id="ic-streak">0</b> · 本班最长 <b id="ic-best">0</b></span>
            </div>
            <div class="ic-message" id="ic-message">输入后按回车，或点击“确认上屏”。谐音接龙可点“口头接龙已确认”。</div>
            <div class="ic-ai-suggest" id="ic-ai-suggest" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;"></div>
          </div>
          <div class="paper-card ic-history-card">
            <div class="ic-history-head">
              <h3>红灯笼词墙</h3>
              <span class="hint-text">本轮已接 <b class="tabular" id="ic-count">0</b> 条</span>
            </div>
            <div class="ic-lantern-wall" id="ic-wall"></div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#ic-btn-reset"), () => {
        window.AudioEngine.playTap();
        this.resetGame();
      });
      this.app.bindTap(this.container.querySelector("#ic-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#ic-btn-confirm"), () => this.accept(false));
      this.app.bindTap(this.container.querySelector("#ic-btn-oral"), () => this.accept(true));
      this.app.bindTap(this.container.querySelector("#ic-btn-pause"), () => this.togglePause());
      this.app.bindTap(this.container.querySelector("#ic-btn-hint"), () => this.offlineHint());
      this.app.bindTap(this.container.querySelector("#ic-btn-ai"), () => this.aiHint());
      this.app.bindTap(this.container.querySelector("#ic-btn-ai-judge"), () => {
        const v = this.container?.querySelector("#ic-input")?.value.trim() || "";
        if (!v) { this._setMessage("请先在输入框写下或语音录入一个成语，再点「AI 判定」。"); return; }
        this.judgeWithAi(v, false);
      });
      this.app.bindTap(this.container.querySelector("#ic-btn-mic"), () => this.toggleVoice());
      this.app.bindTap(this.container.querySelector("#ic-btn-autojudge"), () => {
        this.autoJudge = !this.autoJudge;
        try { localStorage.setItem("ny_idiom_autojudge", this.autoJudge ? "1" : "0"); } catch (_err) {}
        this._syncAutoJudgeBtn();
        this._setVoiceStatus(this.autoJudge ? "语音录入后 DeepSeek 自动裁判，通过即上屏" : "语音录入后仅填入输入框，由主持人手动确认");
      });
      this._syncAutoJudgeBtn();
      this.app.bindTap(this.container.querySelector("#ic-btn-add"), () => {
        this.timeLeft = Math.min(this.turnSec + 30, this.timeLeft + 10);
        this._finished = false;
        this.running = true;
        this.paused = false;
        const pauseBtn = this.container.querySelector("#ic-btn-pause");
        if (pauseBtn) pauseBtn.textContent = "暂停计时";
        this._setMessage("已续 10 秒，继续接龙吧。");
        window.AudioEngine.playTap();
        this._updateTimerUI();
        this._updateRing();
        if (this.timer === null) this._startTimer();
      });
      this.container.querySelector("#ic-input").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.accept(false);
        }
      });
    },

    resetGame() {
      this._stopTimer();
      const merged = Array.from(new Set([...(this.app.getWords().idiom_chain || []), ...EXTRA_IDIOMS].map((w) => String(w || "").trim()).filter(Boolean)));
      this.fullBank = merged;
      this.deck = this.app.shuffle(merged);
      this.currentWord = this.deck.pop() || "";
      this.words = this.currentWord ? [this.currentWord] : [];
      this.streak = 0;
      this.timeLeft = this.turnSec;
      this.running = true;
      this.paused = false;
      this._finished = false;
      this._lastWhole = Math.ceil(this.timeLeft);
      const input = this.container?.querySelector("#ic-input");
      if (input) input.value = "";
      this._setMessage(
        this.currentWord
          ? "飞花令开始！请用当前尾字接一个成语。"
          : "成语词库为空，请老师在配置端添加成语词条。"
      );
      this._renderAll();
      if (this.currentWord) this._startTimer();
    },

    _startTimer() {
      this._stopTimer();
      const ticks = 10;
      this.timer = setInterval(() => {
        if (!this.container || !this.running || this.paused) return;
        this.timeLeft = Math.max(0, this.timeLeft - 1 / ticks);
        const whole = Math.ceil(this.timeLeft);
        const urgency = 1 - this.timeLeft / this.turnSec;
        if (whole !== this._lastWhole) {
          this._lastWhole = whole;
          if (whole <= 10 && whole > 0) {
            window.AudioEngine.playTick(urgency);
            this.app.setDangerEdge(0.25 + (10 - whole) * 0.055, whole <= 5 ? "fast" : true);
          }
        }
        if (this.timeLeft <= 0) {
          this.timeLeft = 0;
          this.running = false;
          this._finished = true;
          this._stopTimer();
          window.AudioEngine.playFreeze();
          this.app.setDangerEdge(0, false);
          this._setMessage("节奏圆环走完啦！可以点“续 10 秒”继续，或重新起令。");
        }
        this._updateTimerUI();
        this._updateRing();
      }, 100);
    },

    _stopTimer() {
      if (this.timer !== null) {
        clearInterval(this.timer);
        this.timer = null;
      }
    },

    togglePause() {
      if (!this.running) {
        if (this._finished) {
          this.app.toast("时间已到，请先点“续 10 秒”或“重新起令”", true);
          return;
        }
        return;
      }
      this.paused = !this.paused;
      const btn = this.container.querySelector("#ic-btn-pause");
      if (btn) btn.textContent = this.paused ? "继续计时" : "暂停计时";
      if (this.paused) this.app.setDangerEdge(0, false);
      window.AudioEngine.playTap();
    },

    accept(oral) {
      if (!this.container) return;
      const input = this.container.querySelector("#ic-input");
      const raw = input ? input.value.trim() : "";
      if (!this.currentWord) {
        this.app.toast("成语词库为空，请先在配置端添加词条", true);
        return;
      }
      if (!raw) {
        this._setMessage("请先输入成语，再由主持人点击确认。");
        window.AudioEngine.playWrong();
        return;
      }
      if (this.words.includes(raw)) {
        this._setMessage(`“${raw}”已经出现过啦，换一个试试。`);
        window.AudioEngine.playWrong();
        return;
      }
      const tail = this.currentWord.slice(-1);
      if (!oral && raw[0] !== tail) {
        this._setMessage(`这一轮要以“${tail}”字开头。如果是谐音接龙，请点“口头接龙已确认”。`);
        window.AudioEngine.playWrong();
        return;
      }
      this._commitWord(raw, `接上啦！“${raw}”尾字是“${raw.slice(-1)}”，继续加油。`);
      input?.focus({ preventScroll: true });
    },

    _commitWord(word, customMsg) {
      const input = this.container?.querySelector("#ic-input");
      this.words.push(word);
      this.currentWord = word;
      this.streak += 1;
      if (this.streak > this.best) {
        this.best = this.streak;
        try {
          localStorage.setItem(BEST_KEY, String(this.best));
        } catch (_err) {}
      }
      if (input) input.value = "";
      window.AudioEngine.playCorrect();
      if (window.FX) window.FX.burst(window.innerWidth * 0.32, window.innerHeight * 0.42, ["#fae09b", "#d9a63c", "#c82828"], 24);
      this._setMessage(customMsg || `接上啦！“${word}”尾字是“${word.slice(-1)}”，继续加油。`);
      this.timeLeft = this.turnSec;
      this._lastWhole = this.turnSec;
      this.running = true;
      this.paused = false;
      this._finished = false;
      const pauseBtn = this.container?.querySelector("#ic-btn-pause");
      if (pauseBtn) pauseBtn.textContent = "暂停计时";
      this.app.setDangerEdge(0, false);
      this._renderAll();
      this._startTimer();
    },

    _syncAutoJudgeBtn() {
      const b = this.container?.querySelector("#ic-btn-autojudge");
      if (b) b.textContent = this.autoJudge ? "语音自动判定：开" : "语音自动判定：关";
    },

    _setVoiceStatus(text, isError = false) {
      const el = this.container?.querySelector("#ic-voice-status");
      if (el) {
        el.textContent = text;
        el.classList.toggle("is-error", !!isError);
      }
    },

    _stopRecordingCleanup() {
      if (this._recTicker) {
        clearInterval(this._recTicker);
        this._recTicker = null;
      }
      if (this._wavSession) {
        try { this._wavSession.cancel(); } catch (_e) {}
        this._wavSession = null;
      }
      if (this._recStream) {
        this._recStream.getTracks().forEach((t) => {
          try { t.stop(); } catch (_e) {}
        });
      }
      this._recStream = null;
      this._recorder = null;
      this._recording = false;
      const btn = this.container?.querySelector("#ic-btn-mic");
      if (btn) {
        btn.classList.remove("is-recording");
        btn.textContent = "🎙 语音接龙（点此说话）";
        btn.disabled = this._asrBusy;
      }
    },

    async toggleVoice() {
      if (this._asrBusy || !window.LLMHelper || !window.LLMHelper.startWavRecording) return;
      if (this._recording) {
        this._finishVoice();
        return;
      }
      window.AudioEngine.playTap();
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        this._startWebSpeechFallback();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (!this.container) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getTracks().forEach((t) => { try { t.stop(); } catch (_e) {} });
        const session = await window.LLMHelper.startWavRecording({
          maxDurationMs: 8000,
          silenceAutoStopMs: 1100,
          targetSampleRate: 16000,
        });
        this._wavSession = session;
        this._recording = true;
        this._recDeadline = performance.now() + 8000;
        const btn = this.container.querySelector("#ic-btn-mic");
        if (btn) {
          btn.classList.add("is-recording");
          btn.textContent = "⏹ 聆听中… 说完自动识别（或点此停止）";
        }
        this._setVoiceStatus("正在聆听（16kHz WAV 高清录音）……说出四字成语后稍作停顿即可自动识别，最长 8 秒。");
        this._recTicker = setInterval(() => {
          if (!this._recording) return;
          const remain = Math.max(0, (this._recDeadline - performance.now()) / 1000);
          const curBtn = this.container && this.container.querySelector("#ic-btn-mic");
          if (curBtn) curBtn.textContent = `⏹ 聆听中 ${remain.toFixed(0)}s（点此结束）`;
          if (performance.now() >= this._recDeadline) this._finishVoice();
        }, 200);
        session.done.then((result) => this._handleWavResult(result)).catch((err) => {
          this._stopRecordingCleanup();
          if (this.container) this._setVoiceStatus(`录音处理失败：${(err && err.message) || err}`, true);
        });
      } catch (err) {
        this._stopRecordingCleanup();
        this._setVoiceStatus(`无法使用麦克风：${err && err.name === "NotAllowedError" ? "系统未授权麦克风权限，请在 macOS 设置 → 隐私与安全性 → 麦克风中允许本程序" : (err && err.message) || err}`, true);
        this._startWebSpeechFallback(true);
      }
    },

    _finishVoice() {
      if (!this._recording) return;
      this._recording = false;
      if (this._recTicker) {
        clearInterval(this._recTicker);
        this._recTicker = null;
      }
      if (this._wavSession) {
        try { this._wavSession.stop(); } catch (_e) {}
      }
      const btn = this.container && this.container.querySelector("#ic-btn-mic");
      if (btn) { btn.classList.remove("is-recording"); btn.textContent = "☁️ 正在整理录音…"; btn.disabled = true; }
    },

    async _handleWavResult(result) {
      this._stopRecordingCleanup();
      if (!this.container) return;
      if (!result || result.empty || !result.base64 || result.size < 1600) {
        this._setVoiceStatus("没有听清声音或说话太短，请靠近麦克风清晰地念出一个四字成语（至少半秒）。", true);
        window.AudioEngine.playWrong();
        return;
      }
      const mime = result.mimeType || "audio/wav";
      this._asrBusy = true;
      const btn = this.container.querySelector("#ic-btn-mic");
      if (btn) { btn.disabled = true; btn.textContent = "☁️ 正在语音识别…"; }
      this._setVoiceStatus("正在把语音转成文字（DeepSeek ASR / 语音识别接口）…");
      try {
        const res = await this.app.invoke("asr_transcribe", { audioBase64: result.base64, mimeType: mime });
        if (!this.container) return;
        const rawText = String((res && res.text) || "").trim();
        if (!rawText) throw new Error("没有识别到清晰的声音，请大声清晰地念出一个四字成语");
        const candidate = this._extractIdiomCandidate(rawText);
        const input = this.container.querySelector("#ic-input");
        if (input) input.value = candidate;
        window.AudioEngine.playTap();
        this._setVoiceStatus(`识别原文：「${rawText}」${candidate !== rawText ? ` → 提取成语「${candidate}」` : ""}`);
        if (this.autoJudge && window.LLMHelper && window.LLMHelper.isEnabled(this.app)) {
          await this.judgeWithAi(candidate, true);
        } else {
          this._setMessage(`语音已填入「${candidate}」，请核对后按回车或点「确认上屏」（谐音开头可点「口头接龙已确认」）。`);
        }
      } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        this._setVoiceStatus(`语音识别失败：${msg}`, true);
        this.app.toast(`语音识别失败：${msg}`, true);
      } finally {
        this._asrBusy = false;
        if (btn) { btn.disabled = false; btn.textContent = "🎙 语音接龙（点此说话）"; }
      }
    },

    _extractIdiomCandidate(raw) {
      const clean = String(raw || "").replace(/[\s，。！？、,.!?～~…·"'“”‘’：:；;（）()\-—]/g, "");
      if (/^[\u4e00-\u9fa5]{4}$/.test(clean)) return clean;
      const tail = (this.currentWord || "").slice(-1);
      for (let i = 0; i + 4 <= clean.length; i += 1) {
        const seg = clean.slice(i, i + 4);
        if (tail && seg[0] === tail) return seg;
      }
      return clean.length >= 4 ? clean.slice(0, 4) : clean;
    },

    async judgeWithAi(word, fromVoice) {
      if (this._judgeBusy || !this.container) return;
      const llmOn = window.LLMHelper && window.LLMHelper.isEnabled(this.app);
      if (!llmOn) {
        this._setMessage("未启用 LLM（DeepSeek）：已为你保留输入框，请手动点击「确认上屏」或由主持人核对。", false);
        this.app.toast("请先在配置端「AI 大模型与语音」启用并填写 DeepSeek API Key", true);
        return;
      }
      this._judgeBusy = true;
      const judgeBtn = this.container.querySelector("#ic-btn-ai-judge");
      if (judgeBtn) { judgeBtn.disabled = true; judgeBtn.textContent = "AI 裁判判定中…"; }
      this._setMessage(`DeepSeek 正在判定「${word}」能否接「${this.currentWord}」…`);
      const tail = (this.currentWord || "").slice(-1);
      const used = (this.words || []).join("、");
      try {
        const res = await window.LLMHelper.chat((cmd, args) => this.app.invoke(cmd, args), {
          system: "你是严格又亲切的成语飞花令裁判（语文老师）。只输出 JSON 对象，绝不输出任何额外文字。",
          prompt: `上一个成语是「${this.currentWord}」，尾字是「${tail}」。学生接龙输入（可能来自语音识别）是：「${word}」。\n已经用过的成语有：${used}。\n请判定：\n1) extracted：若输入夹杂口误/多字/语气词，提取其中最可能的一个标准四字成语（若本身已是标准四字成语就原样返回）；\n2) is_idiom：extracted 是否为真实存在的中文四字成语（含常见吉祥成语如「一帆风顺」「恭喜发财」）；\n3) chain_ok：extracted 的第一个字是否与尾字「${tail}」同字、同音或近音（声调不同也可放行，拼音相近即可）；\n4) repeated：extracted 是否已在“已经用过的成语”列表中（注意比较 extracted 而不是原始输入）。\n严格只返回 JSON：{"extracted":"四字成语","is_idiom":true,"chain_ok":true,"repeated":false,"reason":"25字以内的中文点评或纠正建议"}`,
          json: true,
        });
        if (!this.container) return;
        const r = window.LLMHelper.parseJsonLoose(res.content);
        const extracted = String(r.extracted || word).trim().replace(/[^\u4e00-\u9fa5]/g, "").slice(0, 6) || word;
        const cleanWord = extracted.slice(0, 4);
        const isIdiom = r.is_idiom !== false;
        const chainOk = !!r.chain_ok;
        const repeated = r.repeated === true || this.words.includes(cleanWord);
        const input = this.container.querySelector("#ic-input");
        if (isIdiom && chainOk && !repeated && /^[\u4e00-\u9fa5]{4}$/.test(cleanWord)) {
          this._commitWord(cleanWord, `✅ AI 裁判：${r.reason || "接得好"}（「${cleanWord}」接「${this.currentWord}」成功）`);
          this._setVoiceStatus(`语音接龙成功！「${cleanWord}」已上屏（下一轮以「${cleanWord.slice(-1)}」开头）`);
        } else {
          if (input) input.value = cleanWord;
          let why = r.reason || "请再试一次";
          if (repeated) why = `「${cleanWord}」本轮已经接过了，不能重复`;
          else if (!isIdiom) why = `「${cleanWord}」不像标准四字成语：${why}`;
          else if (!chainOk) why = `「${cleanWord}」首字需接「${tail}」（或谐音）：${why}`;
          this._setMessage(`❌ AI 裁判未放行：${why}（可修改重试，或点「口头接龙已确认」由主持人特批）`);
          this._setVoiceStatus(`未通过裁判：${why}`, true);
          window.AudioEngine.playWrong();
        }
      } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        this._setMessage(`AI 判定请求失败：${msg}。已把词语留在输入框，主持人可直接核对确认。`);
        this._setVoiceStatus(`AI 判定不可用：${msg}（可手动确认上屏）`, true);
      } finally {
        this._judgeBusy = false;
        if (judgeBtn) { judgeBtn.disabled = false; judgeBtn.textContent = "AI 判定"; }
      }
      void fromVoice;
    },

    _startWebSpeechFallback(silent) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        if (!silent) this._setVoiceStatus("当前环境不支持麦克风录音，请直接在上方输入框打字录入。", true);
        return;
      }
      try {
        const sr = new SR();
        sr.lang = "zh-CN";
        sr.interimResults = false;
        sr.maxAlternatives = 1;
        sr.onresult = (ev) => {
          const txt = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
          const cand = this._extractIdiomCandidate(txt);
          const input = this.container?.querySelector("#ic-input");
          if (input) input.value = cand;
          this._setVoiceStatus(`浏览器本地语音识别结果：「${txt}」`);
        };
        sr.onerror = () => this._setVoiceStatus("本地语音识别不可用，请改用打字录入。", true);
        sr.start();
        this._setVoiceStatus("正在使用本地语音识别，请说出成语…");
      } catch (_e) {}
    },


    offlineHint() {
      const tail = (this.currentWord || "").slice(-1);
      const bank = this.fullBank || [];
      const used = new Set(this.words || []);
      const matches = bank.filter((w) => w && w[0] === tail && !used.has(w));
      window.AudioEngine.playTap();
      if (!tail) { this.app.toast("先开始一局飞花令吧", true); return; }
      if (!matches.length) {
        this._setMessage(`词库里暂时没有“${tail}”开头的现成成语了——谐音开头也可以！点「口头接龙已确认」或让 AI 锦囊帮你出题。`);
        window.AudioEngine.playWrong();
        return;
      }
      const picks = this.app.shuffle(matches).slice(0, 3);
      this.renderSuggest(picks.map((w) => ({ word: w, hint: "词库内可用成语" })), false);
      this._setMessage(`锦囊提示：可以接“${picks.join(" / ")}”等（已列在下方，点击可直接上屏，但会少一点点挑战乐趣哦）`);
    },

    renderSuggest(list, autoAccept) {
      const box = this.container?.querySelector("#ic-ai-suggest");
      if (!box) return;
      box.innerHTML = list.map((it, i) => `<button class="pill-btn ic-sg-btn" data-sg="${i}" type="button" style="background:#fff6de;color:#6e1212;font-weight:900;padding:8px 14px;">${this.app.escapeHtml(it.word)}${it.hint ? `<span style="font-weight:600;font-size:0.78rem;margin-left:6px;opacity:0.78;">${this.app.escapeHtml(it.hint)}</span>` : ""}</button>`).join("");
      box.querySelectorAll("[data-sg]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          const item = list[Number(btn.dataset.sg)];
          const input = this.container?.querySelector("#ic-input");
          if (input && item) input.value = item.word;
          this.accept(true);
          box.innerHTML = "";
        });
      });
      void autoAccept;
    },

    async aiHint() {
      const tail = (this.currentWord || "").slice(-1);
      if (!tail) return;
      const llmOn = window.LLMHelper && window.LLMHelper.isEnabled(this.app);
      const used = (this.words || []).join("、");
      const fallbackItems = this.app.shuffle((this.fullBank || []).filter((w) => w[0] === tail && !this.words.includes(w))).slice(0, 3).map((w) => ({ word: w, hint: "词库锦囊" }));
      const btn = this.container.querySelector("#ic-btn-ai");
      if (btn) { btn.disabled = true; btn.textContent = "AI 思考中…"; }
      try {
        const res = await window.LLMHelper.chat((cmd, args) => this.app.invoke(cmd, args), {
          system: "你是成语飞花令裁判与语文老师。只输出 JSON，不要解释。",
          prompt: `我们在玩成语飞花令，上一个成语是「${this.currentWord}」，现在需要接以「${tail}」字开头（同音字开头也可以）的四字成语。已经用过的成语不要再用：${used.slice(0, 400)}。请给出 4 个不同的、正规且适合中学生的四字成语。严格返回 JSON 数组格式：[{"word":"成语","hint":"12字以内极简释义"}]`,
          json: true,
          fallback: "",
        });
        if (!res.offline && res.content) {
          const arr = window.LLMHelper.parseJsonLoose(res.content);
          const list = (Array.isArray(arr) ? arr : arr.items || arr.words || []).map((x) => typeof x === "string" ? { word: x, hint: "" } : { word: String(x.word || x.idiom || ""), hint: String(x.hint || x.meaning || "") }).filter((x) => x.word.length === 4);
          if (list.length) {
            this.renderSuggest(list, false);
            this._setMessage(`AI 锦囊来了！点击上方任意成语即可确认上屏，也可以照着意思口头接龙。（${res.offline ? "离线" : "在线 LLM"}）`);
            window.AudioEngine.playCorrect();
            return;
          }
        }
      } catch (err) {
        this.app.toast(`AI 暂时不可用，已切离线锦囊：${err && err.message ? err.message : err}`, true);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "AI 锦囊"; }
      }
      // 离线兜底
      if (!fallbackItems.length) {
        // 常见同音字兜底扩展
        const homo = { "风": "丰封峰", "花": "华滑画", "春": "纯唇", "月": "悦阅越", "心": "新欣星", "龙": "笼聋", "一": "衣依医", "金": "今斤巾", "山": "衫删", "水": "睡税" }[tail] || "";
        const extra = (this.fullBank || []).filter((w) => w && (homo.includes(w[0])) && !this.words.includes(w)).slice(0, 3).map((w) => ({ word: w, hint: "谐音同音可接" }));
        fallbackItems.push(...extra);
      }
      this.renderSuggest(fallbackItems, false);
      this._setMessage(fallbackItems.length ? "离线锦囊：从词库中为你挑了以下可接成语（点按钮直接上屏）：" : `“${tail}”字开头的词真冷门！试试谐音字开头，或点「口头接龙已确认」。`);
    },

    _setMessage(text) {
      const el = this.container?.querySelector("#ic-message");
      if (el) el.textContent = text;
    },

    _renderAll() {
      if (!this.container) return;
      const current = this.container.querySelector("#ic-current");
      if (current) {
        if (!this.currentWord) {
          current.textContent = "词库为空";
        } else {
          const head = this.currentWord.slice(0, -1);
          const tail = this.currentWord.slice(-1);
          current.innerHTML = `${this.app.escapeHtml(head)}<span class="ic-tail">${this.app.escapeHtml(tail)}</span>`;
        }
      }
      const hint = this.container.querySelector("#ic-hint");
      if (hint) {
        hint.textContent = this.currentWord
          ? `下一句请以“${this.currentWord.slice(-1)}”字开头（谐音可口头确认）`
          : "等待老师在配置端补充成语词库";
      }
      const streak = this.container.querySelector("#ic-streak");
      const best = this.container.querySelector("#ic-best");
      const count = this.container.querySelector("#ic-count");
      if (streak) streak.textContent = String(this.streak);
      if (best) best.textContent = String(this.best);
      if (count) count.textContent = String(Math.max(0, this.words.length - 1));
      this._renderWall();
      this._updateTimerUI();
      this._updateRing();
    },

    _renderWall() {
      const wall = this.container.querySelector("#ic-wall");
      if (!wall) return;
      if (!this.words.length) {
        wall.innerHTML = '<div class="hint-text">还没有词条，先从起手词开始吧。</div>';
        return;
      }
      wall.innerHTML = this.words
        .map(
          (w, i) => `<div class="ic-lantern ${i === this.words.length - 1 ? "is-current" : ""}">
            <span class="ic-lantern-cap"></span>
            <b>${this.app.escapeHtml(w)}</b>
            <small>${i === 0 ? "起手词" : `第 ${i} 接`}</small>
          </div>`
        )
        .join("");
      wall.scrollLeft = wall.scrollWidth;
    },

    _updateTimerUI() {
      const timer = this.container?.querySelector("#ic-timer");
      if (timer) timer.textContent = String(Math.ceil(this.timeLeft));
    },

    _updateRing() {
      const ring = this.container?.querySelector("#ic-ring");
      if (!ring) return;
      const ratio = this.turnSec > 0 ? this.timeLeft / this.turnSec : 0;
      const onCount = Math.ceil(ratio * RING_SEGMENTS);
      ring.querySelectorAll(".ic-ring-seg").forEach((seg, idx) => {
        seg.classList.toggle("is-off", idx >= onCount);
      });
      ring.classList.toggle("is-urgent", this.timeLeft <= 10 && this.timeLeft > 0);
    },
  };

  window.Games = window.Games || {};
  window.Games["idiom-chain"] = module;
})();
