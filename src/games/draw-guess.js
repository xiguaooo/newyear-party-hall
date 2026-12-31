/* ============================================================
 * games/draw-guess.js — 你画我猜 & 3 段盲画接力
 * 盲画接力：一词接力 / 故事盲画接力（角色 × 场景 × 离谱转折）
 * 遮挡幕布为 DOM 实色层，不随 canvas 重绘丢失；笔画采用归一化坐标。
 * ============================================================ */
(function () {
  "use strict";

  const PALETTE = [
    "#3d1a14", "#c82828", "#d98d08", "#b47d1e",
    "#2f8f5b", "#2b7de9", "#8b46d9", "#784b3e",
  ];
  const WIDTHS = [4, 8, 14, 24];

  const ROLES = [
    "外卖员", "兵马俑", "孙悟空", "哪吒", "孙悟空的筋斗云", "故宫猫", "熊猫饲养员",
    "语文老师", "篮球校队中锋", "食堂阿姨", "广场舞领舞", "宇航员", "霸王龙", "美人鱼",
    "修勾（柴犬）", "橘猫大侠", "奥特曼", "灰姑娘", "白雪公主", "圣诞老人", "龙王",
    "哪吒的风火轮", "李白", "华佗", "包青天", "张飞", "诸葛亮", "快递分拣机器人",
    "校园保安队长", "奶茶店老板", "赛博朋克侠客", "纸壳恐龙", "穿拖鞋的超人", "功夫熊猫",
    "唐装兵马俑导游", "跳街舞的企鹅", "戴墨镜的章鱼", "会说话的保温杯", "考场上的铅笔精",
  ];

  const SCENES = [
    "月球表面", "火锅店后厨", "珠穆朗玛峰山顶", "海底龙宫", "学校操场", "班主任办公室",
    "太空空间站", "敦煌沙漠", "热带雨林", "深夜便利店", "迪士尼乐园", "春运火车站",
    "长城烽火台", "西湖断桥", "兵马俑坑", "云朵加工厂", "火山口", "冰雪大世界",
    "未来赛博城市", "古代的菜市场", "图书馆自习室", "海底两万里的潜水艇", "火星殖民地",
    "东北大澡堂", "云南泼水节现场", "除夕夜的厨房", "考试最后一分钟教室", "巨型蛋糕内部",
    "银河系收费站", "竹林深处茶馆", "魔法学校礼堂", "超级马里奥管道世界",
  ];

  const TWISTS = [
    "突然下起火锅雨", "从天而降的巨型榴莲", "警察叔叔送来一摞寒假作业", "一只会跳科目三的章鱼",
    "地面裂开冒出珍珠奶茶喷泉", "全员突然被吸进吸尘器", "天外飞来一口大铁锅", "突然出现一百只尖叫鸡",
    "下起了超大号饺子冰雹", "收到班主任的突击考试卷", "气球带着所有人飞上天", "脚下变成了蹦蹦床",
    "冒出一台巨型扭蛋机", "一只巨型鹅追着主角跑", "头顶掉下一车香菜", "突然响起唢呐神曲",
    "时空裂缝里伸出一只猫爪", "海底捞服务团队敲锣打鼓登场", "天上掉下无数红包雨", "主角的鞋子变成火箭",
    "旁边升起一座旋转木马", "蹦出一个会说相声的烤红薯", "巨型奶茶杯把人装走了", "一笔画里跑出一只恐龙",
    "全场灯光变成迪厅蹦迪", "飞来一张巨型五三试卷", "灭火器喷出了爆米花", "突然出现滑板冲浪的海豚",
    "地面变成巨大的麻将牌", "飞来一群穿西装的鸽子", "镜头里闯进一个自拍杆", "天降巨型红包砸中主角",
    "旁边挖出了一箱辣条宝藏", "忽然开启风扇把人吹飞", "神仙递来一杯冰镇快乐水", "大喇叭喊出起床号",
  ];

  const FUN_LABELS = [
    "抽象派巅峰之作", "毕加索看了直呼内行", "当代行为艺术珍品", "灵魂画手封神现场",
    "脑洞冲出大气层", "一本正经地胡说八道派", "儿童画界隐藏大佬", "谜之和谐国际主义",
    "线条自由奔放派", "全场唯一真迹（大概）", "印象派·失眠版", "春晚舞台美术遗珠",
  ];

  function cleanCardText(value) {
    return String(value || "").trim().replace(/\s+/g, " ").slice(0, 28);
  }

  const module = {
    container: null,
    app: null,
    canvas: null,
    ctx: null,
    mode: "classic", // classic | relay
    relayKind: "story", // story（默认推荐） | word
    orientation: "h", // h 左中右 | v 上中下
    phase: 0,
    revealed: false,
    color: PALETTE[0],
    lineWidth: 8,
    isEraser: false,
    strokes: [],
    activePointers: new Map(),
    wordDeck: [],
    currentWord: "",
    wordVisible: false,
    storyCombo: { role: "外卖员", scene: "月球表面", twist: "突然下起火锅雨" },
    recentStories: [],
    aiStoryQueue: [],
    aiLoading: false,
    phaseLocked: false,
    timeUp: false,
    timerSeconds: 90,
    timerLeft: 90,
    timerId: null,
    taskTimerId: null,
    taskShouldResumeTimer: false,
    handoffTimerId: null,
    handoffLeft: 0,
    revealTimerId: null,
    badgeTimerId: null,
    artName: "",
    artLabel: "",
    replayRaf: null,
    replaying: false,
    resizeHandler: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.timerSeconds = Math.max(10, Number(this.app.getGameSettings?.().draw_guess_round_sec) || 90);
      this.timerLeft = this.timerSeconds;
      this.wordDeck = (this.app.shuffle(this.app.getWords().draw_guess || [])) || [];
      this.currentWord = this.wordDeck.pop() || "春节联欢晚会";
      this.wordVisible = false;
      this.mode = "relay";
      this.relayKind = "story";
      this.orientation = "h";
      this.recentStories = [];
      this.aiStoryQueue = [];
      this._rollStoryCombo();

      this.render();
      this._initCanvas();
      this.resetBoard(false);
      this._updateRelayUI();
      this._updatePromptUI();
      this.resizeHandler = () => this._resizeCanvas();
      window.addEventListener("resize", this.resizeHandler);
    },

    unmount() {
      this._stopTimer();
      this._stopReplay();
      this._clearAuxTimers();
      if (this.resizeHandler) {
        window.removeEventListener("resize", this.resizeHandler);
        this.resizeHandler = null;
      }
      this.activePointers.clear();
      this.canvas = null;
      this.ctx = null;
      this.container = null;
    },

    _clearAuxTimers() {
      clearInterval(this.taskTimerId);
      clearInterval(this.handoffTimerId);
      clearTimeout(this.revealTimerId);
      clearTimeout(this.badgeTimerId);
      this.taskTimerId = null;
      this.handoffTimerId = null;
      this.revealTimerId = null;
      this.badgeTimerId = null;
    },

    _sound(name, ...args) {
      const fn = window.AudioEngine && window.AudioEngine[name];
      if (typeof fn === "function") fn.apply(window.AudioEngine, args);
    },

    _esc(value) {
      return this.app.escapeHtml(String(value ?? ""));
    },

    render() {
      this.container.innerHTML = `
        <div class="dg-root">
          <div class="module-topbar dg-topbar">
            <div class="module-title">🎨 画笔接力赛 · 三段盲画</div>
            <div class="topbar-group">
              <button class="pill-btn ${this.mode === "classic" ? "active-tab" : ""}" id="dg-mode-classic" type="button">常规画板</button>
              <button class="pill-btn ${this.mode === "relay" ? "active-tab" : ""}" id="dg-mode-relay" type="button">盲画接力</button>
              <span id="dg-relay-kind-tabs" class="dg-inline-group ${this.mode === "relay" ? "" : "hidden"}">
                <button class="pill-btn ${this.relayKind === "story" ? "active-tab" : ""}" data-rkind="story" type="button">故事盲画（推荐）</button>
                <button class="pill-btn ${this.relayKind === "word" ? "active-tab" : ""}" data-rkind="word" type="button">一词接力</button>
              </span>
              <button class="pill-btn ${this.mode === "relay" ? "" : "hidden"}" id="dg-orient-btn" type="button">分栏：左中右</button>
              <button class="pill-btn" id="dg-goto-lottery" type="button">去抽奖</button>
            </div>
          </div>

          <div class="draw-wrap">
            <div class="draw-prompt-bar dg-prompt-bar">
              <div class="dg-prompt-left">
                <span id="dg-prompt-label" class="dg-prompt-label">题目：</span>
                <span class="draw-prompt-word dg-word" id="dg-word"></span>
                <button class="pill-btn" id="dg-toggle-word" type="button">显示题目</button>
                <button class="pill-btn" id="dg-next-word" type="button">换一题</button>
                <button class="pill-btn dg-ai-btn hidden" id="dg-ai-story" type="button">✨ AI 出三组灵感词</button>
              </div>
              <div class="dg-timer-group">
                <span class="pill-btn dg-phase-pill" id="dg-phase-badge">第 1 棒 / 共 3 棒</span>
                <span class="tabular dg-timer" id="dg-timer">${this.timerSeconds}s</span>
                <button class="pill-btn" id="dg-timer-btn" type="button">开始计时</button>
              </div>
            </div>

            <div class="dg-reveal-strip hidden" id="dg-reveal-strip">
              <span class="dg-reveal-kicker">🎉 大幕揭晓</span>
              <label class="dg-name-label">作品名 <input id="dg-art-name" class="dg-art-name-input" maxlength="28" value="" /></label>
              <span class="dg-fun-label" id="dg-art-label"></span>
              <button class="pill-btn" id="dg-reroll-title" type="button">换个趣味称号</button>
            </div>

            <div class="draw-canvas-shell" id="dg-shell">
              <canvas id="dg-canvas"></canvas>
              <div id="dg-overlays" aria-hidden="true"></div>
              <div id="dg-task-layer"></div>
              <div id="dg-replay-badge" class="replay-badge hidden">回放中…</div>
            </div>

            <div class="draw-toolbar dg-toolbar">
              <div class="dg-toolbar-group">
                ${PALETTE.map(
                  (c, idx) => `<button class="color-swatch ${idx === 0 ? "selected" : ""}" data-color="${c}" style="background:${c};" type="button" aria-label="颜色 ${c}"></button>`
                ).join("")}
                <button class="pill-btn" id="dg-eraser" type="button">橡皮擦</button>
                <span class="dg-tool-sep"></span>
                ${WIDTHS.map(
                  (w) => `<button class="width-btn ${w === this.lineWidth ? "selected" : ""}" data-w="${w}" type="button" aria-label="笔刷粗细 ${w}">
                    <span style="display:block;width:${Math.min(26, w + 4)}px;height:${Math.min(26, w + 4)}px;border-radius:50%;background:#fff8eb;"></span>
                  </button>`
                ).join("")}
              </div>
              <div class="dg-toolbar-group" id="dg-actions">
                <button class="pill-btn" id="dg-undo" type="button">撤销本棒</button>
                <button class="pill-btn" id="dg-clear" type="button">清空本棒</button>
                <button class="btn-gold" id="dg-next-phase" type="button">交下一棒 ➔</button>
                <button class="btn-outline hidden" id="dg-replay-2x" type="button">2× 回放</button>
                <button class="btn-outline hidden" id="dg-replay-4x" type="button">4× 回放</button>
                <button class="btn-outline hidden" id="dg-replay-8x" type="button">8× 回放</button>
                <button class="btn-gold hidden" id="dg-new-round" type="button">再玩一局</button>
              </div>
            </div>
          </div>
          <div id="dg-handoff-root"></div>
        </div>
      `;

      const q = (sel) => this.container.querySelector(sel);
      this.app.bindTap(q("#dg-mode-classic"), () => this.switchMode("classic"));
      this.app.bindTap(q("#dg-mode-relay"), () => this.switchMode("relay"));
      this.container.querySelectorAll("[data-rkind]").forEach((btn) => {
        this.app.bindTap(btn, () => this.switchRelayKind(btn.dataset.rkind));
      });
      this.app.bindTap(q("#dg-orient-btn"), () => {
        if (this.mode !== "relay") return;
        this.orientation = this.orientation === "h" ? "v" : "h";
        q("#dg-orient-btn").textContent = this.orientation === "h" ? "分栏：左中右" : "分栏：上中下";
        this.resetBoard(true);
        this.app.toast("已切换分栏方向并开启新一局", false);
      });
      this.app.bindTap(q("#dg-goto-lottery"), () => this.app.navigate("lottery"));

      this.app.bindTap(q("#dg-toggle-word"), () => {
        if (this.mode === "relay") {
          this.showTaskCard();
          return;
        }
        this.wordVisible = !this.wordVisible;
        this._refreshWord();
      });
      this.app.bindTap(q("#dg-next-word"), () => this.nextInspiration());
      this.app.bindTap(q("#dg-ai-story"), () => this.requestAiStoryGroups());
      this.app.bindTap(q("#dg-reroll-title"), () => this._pickFunLabel());
      this.app.bindTap(q("#dg-timer-btn"), () => {
        if (this.revealed || this.phaseLocked || this.timeUp) return;
        if (this.timerId) {
          this._stopTimer();
          q("#dg-timer-btn").textContent = "继续计时";
        } else {
          this._hideTaskCard(false);
          if (this.timerLeft <= 0) this.timerLeft = this.timerSeconds;
          this._startTimer();
        }
      });

      this.container.querySelectorAll(".color-swatch").forEach((sw) => {
        this.app.bindTap(sw, () => {
          this.isEraser = false;
          this.color = sw.dataset.color;
          q("#dg-eraser").classList.remove("active-tab");
          this.container.querySelectorAll(".color-swatch").forEach((x) => x.classList.toggle("selected", x === sw));
          this._sound("playTap");
        });
      });
      this.app.bindTap(q("#dg-eraser"), () => {
        this.isEraser = !this.isEraser;
        q("#dg-eraser").classList.toggle("active-tab", this.isEraser);
        this._sound("playTap");
      });
      this.container.querySelectorAll(".width-btn").forEach((wb) => {
        this.app.bindTap(wb, () => {
          this.lineWidth = Number(wb.dataset.w);
          this.container.querySelectorAll(".width-btn").forEach((x) => x.classList.toggle("selected", x === wb));
          this._sound("playTap");
        });
      });

      this.app.bindTap(q("#dg-undo"), () => this.undo());
      this.app.bindTap(q("#dg-clear"), () => this.clearActivePhase());
      this.app.bindTap(q("#dg-next-phase"), () => this.advanceRelay());
      this.app.bindTap(q("#dg-replay-2x"), () => this.startReplay(2));
      this.app.bindTap(q("#dg-replay-4x"), () => this.startReplay(4));
      this.app.bindTap(q("#dg-replay-8x"), () => this.startReplay(8));
      this.app.bindTap(q("#dg-new-round"), () => this.newRound());
    },

    switchMode(newMode) {
      if (newMode !== "classic" && newMode !== "relay") return;
      this.mode = newMode;
      this.wordVisible = false;
      this._sound("playTap");
      this.resetBoard(true);
    },

    switchRelayKind(kind) {
      if (kind !== "story" && kind !== "word") return;
      this.relayKind = kind;
      this.mode = "relay";
      this.wordVisible = false;
      this._sound("playTap");
      this.resetBoard(true);
    },

    _llmReady() {
      const LLM = window.LLMHelper;
      if (!LLM || typeof LLM.isEnabled !== "function" || typeof LLM.chat !== "function") return false;
      const settings = typeof this.app.getSettings === "function" ? this.app.getSettings() : this.app.config?.settings;
      return !!LLM.isEnabled(settings);
    },

    async requestAiStoryGroups() {
      if (this.aiLoading || !this._llmReady()) return;
      const LLM = window.LLMHelper;
      const btn = this.container.querySelector("#dg-ai-story");
      this.aiLoading = true;
      if (btn) {
        btn.disabled = true;
        btn.textContent = "AI 脑洞创作中…";
      }
      try {
        const res = await LLM.chat((cmd, args) => this.app.invoke(cmd, args), {
          system: "你是初中班级晚会你画我猜的脑洞导演。组合必须有强烈反差、画面感强、适合初中生手绘，内容积极安全。只返回 JSON。",
          prompt: '请给出 3 组「主角/角色 + 场景/地点 + 离谱道具或突发转折」组合卡，参考风格：外卖员 + 月球表面 + 突然下起火锅雨。每组文字简短（每项 4~12 个汉字），返回格式：{"groups":[{"role":"...","scene":"...","twist":"..."}]}',
          json: true,
        });
        const parsed = LLM.parseJsonLoose(res.content);
        const rawList = Array.isArray(parsed)
          ? parsed
          : (parsed.groups || parsed.combos || parsed.items || parsed.inspirations || []);
        const groups = (Array.isArray(rawList) ? rawList : []).map((it) => {
          if (Array.isArray(it)) return { role: cleanCardText(it[0]), scene: cleanCardText(it[1]), twist: cleanCardText(it[2]) };
          return {
            role: cleanCardText(it.role || it.character || it["角色"] || it["主角"]),
            scene: cleanCardText(it.scene || it.place || it["场景"]),
            twist: cleanCardText(it.twist || it.item || it["转折"] || it["道具"]),
          };
        }).filter((g) => g.role && g.scene && g.twist);

        if (!groups.length) throw new Error("AI 未返回有效组合");
        this.aiStoryQueue = groups.slice();
        const first = this.aiStoryQueue.shift();
        this._applyStoryCombo(first);
        if (this.mode !== "relay" || this.relayKind !== "story") {
          this.relayKind = "story";
          this.mode = "relay";
        }
        this.wordVisible = false;
        this.resetBoard(true);
        this.app.toast(`AI 已生成 ${groups.length} 组灵感！当前用第 1 组，点「换一组灵感」可换其余 ${this.aiStoryQueue.length} 组`, false);
      } catch (_err) {
        this._rollStoryCombo();
        if (this.mode === "relay" && this.relayKind === "story" && !this.revealed) {
          this.resetBoard(true);
        }
        this.app.toast("AI 暂时没想好，已自动换一组内置爆笑灵感", false);
      } finally {
        this.aiLoading = false;
        if (this.container && btn) {
          btn.disabled = false;
          btn.textContent = "✨ AI 出三组灵感词";
        }
      }
    },

    _pickFrom(list) {
      return list[Math.floor(Math.random() * list.length)];
    },

    _rollStoryCombo() {
      let combo = null;
      for (let tries = 0; tries < 80; tries += 1) {
        const candidate = {
          role: this._pickFrom(ROLES),
          scene: this._pickFrom(SCENES),
          twist: this._pickFrom(TWISTS),
        };
        const key = `${candidate.role}|${candidate.scene}|${candidate.twist}`;
        if (!this.recentStories.includes(key)) {
          combo = candidate;
          break;
        }
      }
      this._applyStoryCombo(combo || { role: this._pickFrom(ROLES), scene: this._pickFrom(SCENES), twist: this._pickFrom(TWISTS) });
    },

    _applyStoryCombo(combo) {
      this.storyCombo = combo;
      const key = `${combo.role}|${combo.scene}|${combo.twist}`;
      this.recentStories.push(key);
      if (this.recentStories.length > 36) this.recentStories.shift();
    },

    nextStoryCombo() {
      if (this.aiStoryQueue.length) {
        this._applyStoryCombo(this.aiStoryQueue.shift());
      } else {
        this._rollStoryCombo();
      }
    },

    pickNextWord(silent = false) {
      if (this.wordDeck.length === 0) {
        this.wordDeck = this.app.shuffle(this.app.getWords().draw_guess || []) || [];
      }
      this.currentWord = this.wordDeck.pop() || "词库为空，请添加词条";
      if (this.currentWord === "词库为空，请添加词条" && !silent) {
        this.app.toast("画猜词库为空，可先在配置端添加词条", true);
      }
    },

    nextInspiration() {
      this._sound("playTap");
      this._hideTaskCard(false);
      if (this.mode === "relay" && this.relayKind === "story") {
        this.nextStoryCombo();
        this.resetBoard(true);
      } else {
        this.pickNextWord();
        this.wordVisible = this.mode === "classic";
        this.resetBoard(true);
      }
    },

    newRound() {
      this._hideTaskCard(false);
      if (this.mode === "relay" && this.relayKind === "story") this.nextStoryCombo();
      else this.pickNextWord();
      this.wordVisible = false;
      this.resetBoard(true);
    },

    _publicTaskText() {
      return [
        "第1棒：画出主角和场景主体，大胆起稿（具体词只看本棒任务卡）",
        "第2棒：看着露出的 10% 接缝接着画，把场景氛围画进去",
        "第3棒：把离谱道具 / 突发转折画进去救场，画完就揭晓！",
      ][this.phase] || "";
    },

    _taskCardData() {
      if (this.relayKind === "word") {
        return {
          tag: "一词接力 · 本棒共同题目",
          value: this.currentWord,
          task: this.phase === 0
            ? "画出这个词的核心特征，给后面两棒留足线索。"
            : `接着露出的 10% 接缝画「${this.currentWord}」，别画偏题！`,
        };
      }
      const c = this.storyCombo;
      if (this.phase === 0) {
        return { tag: "第 1 张卡 · 主角 / 角色", value: c.role, task: `画主角和场景主体：把「${c.role}」放进「${c.scene}」里，画大、画清楚！` };
      }
      if (this.phase === 1) {
        return { tag: "第 2 张卡 · 场景 / 地点", value: c.scene, task: `看着露出的 10% 接缝接着画，把你的「${c.scene}」场景元素融进去，别猜别人画的是谁！` };
      }
      return { tag: "第 3 张卡 · 离谱道具 / 转折", value: c.twist, task: `终极救场：把「${c.twist}」画进画面，让整幅故事彻底离谱起来！` };
    },

    _refreshWord() {
      if (!this.container) return;
      const el = this.container.querySelector("#dg-word");
      const btn = this.container.querySelector("#dg-toggle-word");
      const label = this.container.querySelector("#dg-prompt-label");
      if (!el || !btn || !label) return;

      if (this.mode === "relay" && this.relayKind === "story") {
        label.textContent = "本棒创作提示：";
        el.textContent = this.revealed
          ? `完整故事灵感：${this.storyCombo.role} × ${this.storyCombo.scene} × ${this.storyCombo.twist}`
          : this._publicTaskText();
        btn.textContent = this.revealed ? "看创作任务" : "查看本棒任务";
        btn.classList.toggle("hidden", this.revealed);
      } else {
        label.textContent = this.mode === "relay" ? "本棒题目：" : "题目：";
        el.textContent = this.wordVisible || this.revealed ? this.currentWord : "••••••（已隐藏）";
        btn.textContent = this.mode === "relay" ? "查看本棒任务" : (this.wordVisible ? "隐藏题目" : "显示题目");
        btn.classList.remove("hidden");
      }
    },

    _updatePromptUI() {
      if (!this.container) return;
      const q = (s) => this.container.querySelector(s);
      q("#dg-mode-classic").classList.toggle("active-tab", this.mode === "classic");
      q("#dg-mode-relay").classList.toggle("active-tab", this.mode === "relay");
      q("#dg-relay-kind-tabs").classList.toggle("hidden", this.mode !== "relay");
      q("#dg-orient-btn").classList.toggle("hidden", this.mode !== "relay");
      q("#dg-orient-btn").textContent = this.orientation === "h" ? "分栏：左中右" : "分栏：上中下";
      this.container.querySelectorAll("[data-rkind]").forEach((b) => b.classList.toggle("active-tab", b.dataset.rkind === this.relayKind));
      q("#dg-next-word").textContent = this.mode === "relay" && this.relayKind === "story" ? "换一组灵感" : "换一题";
      q("#dg-ai-story").classList.toggle("hidden", !(this.mode === "relay" && this.relayKind === "story" && this._llmReady()));
      q("#dg-reveal-strip").classList.toggle("hidden", !this.revealed);
      const undoBtn = q("#dg-undo");
      const clearBtn = q("#dg-clear");
      if (undoBtn) undoBtn.textContent = this.mode === "relay" && !this.revealed ? "撤销本棒" : "撤销";
      if (clearBtn) clearBtn.textContent = this.mode === "relay" && !this.revealed ? "清空本棒" : "清空";
      this._refreshWord();
    },

    _resetRoundMeta() {
      this._stopReplay();
      this._stopTimer();
      this._clearAuxTimers();
      this._closeHandoffOverlay();
      const taskLayer = this.container?.querySelector("#dg-task-layer");
      if (taskLayer) taskLayer.innerHTML = "";
      this.phase = 0;
      this.revealed = false;
      this.phaseLocked = false;
      this.timeUp = false;
      this.strokes = [];
      this.activePointers.clear();
      this.timerLeft = this.timerSeconds;
      this.artName = "";
      this.artLabel = "";
    },

    resetBoard(redraw = true) {
      if (!this.container) return;
      this._resetRoundMeta();
      const nameInput = this.container.querySelector("#dg-art-name");
      if (nameInput) nameInput.value = "";
      if (redraw && this.canvas) {
        this._redrawAll();
        this._updateRelayUI();
        this._updatePromptUI();
        const tEl = this.container.querySelector("#dg-timer");
        if (tEl) {
          tEl.textContent = `${this.timerLeft}s`;
          tEl.style.color = "#fae09b";
        }
        const tBtn = this.container.querySelector("#dg-timer-btn");
        if (tBtn) {
          tBtn.textContent = "开始计时";
          tBtn.disabled = false;
        }
        if (this.mode === "relay") this.showTaskCard();
      }
    },

    showTaskCard() {
      if (this.mode !== "relay" || this.revealed || this.phaseLocked) return;
      clearInterval(this.taskTimerId);
      this.taskTimerId = null;
      const wasRunning = !!this.timerId;
      this._stopTimer();
      this.taskShouldResumeTimer = wasRunning || this.timerLeft >= this.timerSeconds;

      const data = this._taskCardData();
      const layer = this.container.querySelector("#dg-task-layer");
      if (!layer) return;
      layer.innerHTML = `
        <div class="dg-task-card" role="dialog" aria-label="本棒任务卡">
          <div class="dg-task-tag">${this._esc(data.tag)} · 仅第 ${this.phase + 1} 棒表演者看</div>
          <div class="dg-task-value">${this._esc(data.value)}</div>
          <div class="dg-task-desc">${this._esc(data.task)}</div>
          <div class="dg-task-foot">
            <span><b id="dg-task-cd">5</b> 秒后自动收起防剧透</span>
            <button class="btn-gold dg-task-close-btn" id="dg-task-close" type="button">我记住了，开画！</button>
          </div>
        </div>
      `;
      this.app.bindTap(layer.querySelector("#dg-task-close"), () => this._hideTaskCard(true));

      const deadline = performance.now() + 5000;
      this.taskTimerId = setInterval(() => {
        if (!this.container) {
          clearInterval(this.taskTimerId);
          return;
        }
        const leftMs = deadline - performance.now();
        const cd = layer.querySelector("#dg-task-cd");
        if (leftMs <= 0) {
          this._hideTaskCard(true);
          return;
        }
        if (cd) cd.textContent = String(Math.max(1, Math.ceil(leftMs / 1000)));
      }, 150);
    },

    _hideTaskCard(resumeTimer = false) {
      clearInterval(this.taskTimerId);
      this.taskTimerId = null;
      const layer = this.container?.querySelector("#dg-task-layer");
      if (layer) layer.innerHTML = "";
      if (resumeTimer && this.taskShouldResumeTimer && !this.revealed && !this.phaseLocked && !this.timeUp && this.timerLeft > 0) {
        this._startTimer();
      } else if (!this.revealed && !this.phaseLocked && this.timerLeft > 0) {
        const btn = this.container?.querySelector("#dg-timer-btn");
        if (btn && !this.timerId) btn.textContent = "继续计时";
      }
      this.taskShouldResumeTimer = false;
    },

    _initCanvas() {
      this.canvas = this.container.querySelector("#dg-canvas");
      this.ctx = this.canvas.getContext("2d");
      this._resizeCanvas();

      this.canvas.addEventListener("pointerdown", (e) => this._onPointerDown(e));
      this.canvas.addEventListener("pointermove", (e) => this._onPointerMove(e));
      this.canvas.addEventListener("pointerup", (e) => this._onPointerUp(e));
      this.canvas.addEventListener("pointercancel", (e) => this._onPointerUp(e));
    },

    _resizeCanvas() {
      if (!this.canvas || !this.ctx || !this.container) return;
      const shell = this.container.querySelector("#dg-shell");
      if (!shell) return;
      const rect = shell.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.canvas.width = Math.max(300, Math.round(rect.width * dpr));
      this.canvas.height = Math.max(200, Math.round(rect.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._redrawAll();
    },

    _logicalSize() {
      const shell = this.container?.querySelector("#dg-shell");
      if (!shell) return { w: 1000, h: 500 };
      return { w: shell.clientWidth || 1000, h: shell.clientHeight || 500 };
    },

    _canDraw() {
      return !this.replaying && !this.revealed && !this.phaseLocked && !this.timeUp;
    },

    _pointFromEvent(e) {
      const rect = this.canvas.getBoundingClientRect();
      const w = rect.width || 1;
      const h = rect.height || 1;
      let nx = (e.clientX - rect.left) / w;
      let ny = (e.clientY - rect.top) / h;

      if (this.mode === "relay" && !this.revealed) {
        if (this.orientation === "h") {
          nx = Math.max(this.phase / 3, Math.min((this.phase + 1) / 3, nx));
        } else {
          ny = Math.max(this.phase / 3, Math.min((this.phase + 1) / 3, ny));
        }
      }
      return { x: Math.max(0, Math.min(1, nx)), y: Math.max(0, Math.min(1, ny)) };
    },

    _isInActiveZone(e) {
      if (this.mode !== "relay" || this.revealed) return true;
      const rect = this.canvas.getBoundingClientRect();
      const pos = this.orientation === "h"
        ? (e.clientX - rect.left) / (rect.width || 1)
        : (e.clientY - rect.top) / (rect.height || 1);
      return pos >= this.phase / 3 - 0.002 && pos <= (this.phase + 1) / 3 + 0.002;
    },

    _onPointerDown(e) {
      if (!this._canDraw()) return;
      if (this.mode === "relay" && !this._isInActiveZone(e)) return;
      e.preventDefault();
      if (this.taskTimerId !== null) this._hideTaskCard(true);
      if (this.canvas.setPointerCapture) {
        try { this.canvas.setPointerCapture(e.pointerId); } catch (_err) {}
      }
      const pt = this._pointFromEvent(e);
      const strokeColor = this.isEraser ? "#fff8eb" : this.color;
      const strokeWidth = this.isEraser ? Math.max(22, this.lineWidth * 2.2) : this.lineWidth;
      const size = this._logicalSize();
      const rec = {
        x: pt.x, y: pt.y,
        color: strokeColor,
        width: strokeWidth,
        lw: size.w,
        t: Math.round(performance.now()),
        phase: this.mode === "relay" ? this.phase : 0,
      };
      const stroke = { phase: rec.phase, color: rec.color, width: rec.width, points: [rec] };
      this.strokes.push(stroke);
      this.activePointers.set(e.pointerId, stroke);
      this._drawDot(rec, size);
    },

    _onPointerMove(e) {
      const stroke = this.activePointers.get(e.pointerId);
      if (!stroke || !this._canDraw()) return;
      e.preventDefault();
      const pt = this._pointFromEvent(e);
      const prev = stroke.points[stroke.points.length - 1];
      const size = this._logicalSize();
      if (Math.hypot((pt.x - prev.x) * size.w, (pt.y - prev.y) * size.h) < 1.8) return;
      const rec = {
        x: pt.x, y: pt.y,
        color: stroke.color,
        width: stroke.width,
        lw: size.w,
        t: Math.round(performance.now()),
        phase: stroke.phase,
      };
      stroke.points.push(rec);
      this._drawSegment(prev, rec, size);
    },

    _onPointerUp(e) {
      this.activePointers.delete(e.pointerId);
      if (this.mode === "classic" && this.container) {
        ["#dg-replay-2x", "#dg-replay-4x", "#dg-replay-8x"].forEach((sel) => {
          this.container.querySelector(sel)?.classList.toggle("hidden", this.strokes.length === 0);
        });
      }
    },

    _pointWidth(pt, size) {
      return pt.width * (size.w / (pt.lw || size.w));
    },

    _drawDot(pt, size = null) {
      const s = size || this._logicalSize();
      this.ctx.fillStyle = pt.color;
      this.ctx.beginPath();
      this.ctx.arc(pt.x * s.w, pt.y * s.h, this._pointWidth(pt, s) / 2, 0, Math.PI * 2);
      this.ctx.fill();
    },

    _drawSegment(p0, p1, size = null) {
      const s = size || this._logicalSize();
      this.ctx.strokeStyle = p1.color;
      this.ctx.lineWidth = this._pointWidth(p1, s);
      this.ctx.lineCap = "round";
      this.ctx.lineJoin = "round";
      this.ctx.beginPath();
      this.ctx.moveTo(p0.x * s.w, p0.y * s.h);
      this.ctx.lineTo(p1.x * s.w, p1.y * s.h);
      this.ctx.stroke();
    },

    _drawGuides(size) {
      if (this.mode !== "relay" || this.revealed) return;
      this.ctx.save();
      this.ctx.strokeStyle = "#d6a437";
      this.ctx.lineWidth = 2;
      this.ctx.setLineDash([8, 8]);
      for (let i = 1; i <= 2; i++) {
        this.ctx.beginPath();
        if (this.orientation === "h") {
          const x = (i / 3) * size.w;
          this.ctx.moveTo(x, 0);
          this.ctx.lineTo(x, size.h);
        } else {
          const y = (i / 3) * size.h;
          this.ctx.moveTo(0, y);
          this.ctx.lineTo(size.w, y);
        }
        this.ctx.stroke();
      }
      this.ctx.restore();
    },

    _redrawAll() {
      if (!this.ctx) return;
      const size = this._logicalSize();
      this.ctx.fillStyle = "#fff8eb";
      this.ctx.fillRect(0, 0, size.w, size.h);
      this._drawGuides(size);
      for (const stroke of this.strokes) {
        if (stroke.points.length === 1) this._drawDot(stroke.points[0], size);
        else {
          for (let i = 1; i < stroke.points.length; i++) this._drawSegment(stroke.points[i - 1], stroke.points[i], size);
        }
      }
    },

    undo() {
      if (!this._canDraw() || this.strokes.length === 0) return;
      if (this.mode === "relay") {
        let lastIdx = -1;
        for (let i = this.strokes.length - 1; i >= 0; i -= 1) {
          if (this.strokes[i].phase === this.phase) {
            lastIdx = i;
            break;
          }
        }
        if (lastIdx >= 0) this.strokes.splice(lastIdx, 1);
      } else {
        this.strokes.pop();
      }
      this._sound("playTap");
      this._redrawAll();
      this._updateRelayUI();
    },

    clearActivePhase() {
      if (!this._canDraw()) return;
      if (this.mode === "relay") this.strokes = this.strokes.filter((s) => s.phase !== this.phase);
      else this.strokes = [];
      this._sound("playTap");
      this._redrawAll();
      if (this.mode === "classic") {
        ["#dg-replay-2x", "#dg-replay-4x", "#dg-replay-8x"].forEach((sel) => {
          this.container.querySelector(sel)?.classList.toggle("hidden", this.strokes.length === 0);
        });
      }
    },

    advanceRelay() {
      if (this.mode !== "relay" || this.replaying || this.revealed || this.phaseLocked) return;
      this._openHandoff(false, true);
    },

    _openHandoff(isTimeUp = false, autoAdvance = true) {
      this._hideTaskCard(false);
      this._stopTimer();
      this.activePointers.clear();
      this.phaseLocked = true;

      const root = this.container.querySelector("#dg-handoff-root");
      if (!root) return;
      const cur = this.phase + 1;
      const next = cur + 1;
      const isLast = this.phase >= 2;
      const title = isTimeUp ? `⏰ 时间到 · 第 ${cur} 棒停笔！` : `第 ${cur} 棒封存完毕`;
      const sub = isLast
        ? (isTimeUp ? "第 3 棒作品已自动封笔，大幕即将拉开！" : "第 3 棒封存完毕 → 全场屏息，准备揭晓！")
        : (isTimeUp ? `画布已自动锁笔，请第 ${next} 棒同学上台（其他同学别偷看）` : `第 ${cur} 棒封存完毕 → 请第 ${next} 棒上台，其他同学别偷看`);
      const btnText = isLast ? "🎬 拉开大幕 · 见证大作" : `🎨 第 ${next} 棒已就位，开画！`;

      root.innerHTML = `
        <div class="dg-handoff-mask" role="dialog" aria-modal="true" aria-label="交棒换场">
          <div class="dg-handoff-frame">
            <div class="dg-handoff-lanterns">🏮 ✦ 大戏换场 · 盲画接力 ✦ 🏮</div>
            <h2 class="dg-handoff-title">${this._esc(title)}</h2>
            <p class="dg-handoff-sub">${this._esc(sub)}</p>
            ${!isLast ? '<div class="dg-handoff-rule">已封存幕布 100% 实色不透画，仅露出上一栏靠近接缝的 10% 供衔接</div>' : ""}
            <div class="dg-handoff-cd-wrap">${autoAdvance && !isTimeUp ? '<b id="dg-handoff-cd">3</b> 秒后自动换场，也可由主持人立即开场' : "本棒已停笔，点击按钮交接"}</div>
            <button class="btn-gold dg-handoff-btn" id="dg-handoff-go" type="button">${btnText}</button>
          </div>
        </div>
      `;
      this.app.bindTap(root.querySelector("#dg-handoff-go"), () => this._finishHandoff());
      this._sound("playCurtainWhoosh");

      clearInterval(this.handoffTimerId);
      this.handoffTimerId = null;
      if (autoAdvance && !isTimeUp) {
        this.handoffLeft = 3;
        this.handoffTimerId = setInterval(() => {
          this.handoffLeft -= 1;
          const cd = root.querySelector("#dg-handoff-cd");
          if (cd) cd.textContent = String(Math.max(0, this.handoffLeft));
          if (this.handoffLeft <= 0) this._finishHandoff();
        }, 1000);
      }
    },

    _closeHandoffOverlay() {
      clearInterval(this.handoffTimerId);
      this.handoffTimerId = null;
      const root = this.container?.querySelector("#dg-handoff-root");
      if (root) root.innerHTML = "";
      this.phaseLocked = false;
    },

    _finishHandoff() {
      if (!this.phaseLocked || !this.container) return;
      const wasTimeUp = this.timeUp;
      this._closeHandoffOverlay();
      if (this.phase < 2) {
        this.phase += 1;
        this.timeUp = false;
        this.timerLeft = this.timerSeconds;
        const tEl = this.container.querySelector("#dg-timer");
        if (tEl) {
          tEl.textContent = `${this.timerLeft}s`;
          tEl.style.color = "#fae09b";
        }
        const tBtn = this.container.querySelector("#dg-timer-btn");
        if (tBtn) {
          tBtn.textContent = "开始计时";
          tBtn.disabled = false;
        }
        this._redrawAll();
        this._updateRelayUI();
        this._updatePromptUI();
        if (!wasTimeUp) this.app.toast(`第 ${this.phase + 1} 棒就位！请先看本棒任务卡`, false);
        this.showTaskCard();
      } else {
        this._revealArtwork();
      }
    },

    _pickFunLabel() {
      this.artLabel = this._pickFrom(FUN_LABELS);
      if (this.container) {
        const el = this.container.querySelector("#dg-art-label");
        if (el) el.textContent = `🏷️ ${this.artLabel} · 离谱指数 ${82 + Math.floor(Math.random() * 18)}`;
      }
    },

    _revealArtwork() {
      this.revealed = true;
      this.timeUp = false;
      this.phaseLocked = false;
      this._stopTimer();
      const tBtn = this.container.querySelector("#dg-timer-btn");
      if (tBtn) {
        tBtn.textContent = "已停笔";
        tBtn.disabled = true;
      }
      const c = this.storyCombo;
      this.artName = this.mode === "relay" && this.relayKind === "story"
        ? `《${c.role}在${c.scene}遇上${c.twist.slice(0, 10)}》`
        : `《${this.currentWord} · 三棒神作》`;
      const nameInput = this.container.querySelector("#dg-art-name");
      if (nameInput) nameInput.value = this.artName;
      this._pickFunLabel();

      this._sound("playCurtainWhoosh");
      this._sound("playVictory");
      this._redrawAll();
      this._updateRelayUI(true);
      this._updatePromptUI();
      if (window.FX) {
        window.FX.confetti?.(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 90);
        window.FX.celebrate?.("SSR");
      }
    },

    _updateRelayUI(animateReveal = false) {
      if (!this.container) return;
      const ov = this.container.querySelector("#dg-overlays");
      const badge = this.container.querySelector("#dg-phase-badge");
      const nextBtn = this.container.querySelector("#dg-next-phase");
      const replayBtns = ["#dg-replay-2x", "#dg-replay-4x", "#dg-replay-8x"].map((s) => this.container.querySelector(s));
      const newRoundBtn = this.container.querySelector("#dg-new-round");
      clearTimeout(this.revealTimerId);
      this.revealTimerId = null;

      if (this.mode === "classic") {
        ov.innerHTML = "";
        badge.textContent = "常规自由画板";
        nextBtn.classList.add("hidden");
        replayBtns.forEach((b) => b.classList.toggle("hidden", this.strokes.length === 0));
        newRoundBtn.classList.add("hidden");
        return;
      }

      if (this.revealed) {
        badge.textContent = "🎉 大幕揭晓 · 抽象大作";
        nextBtn.classList.add("hidden");
        replayBtns.forEach((b) => b.classList.remove("hidden"));
        newRoundBtn.classList.remove("hidden");

        if (animateReveal) {
          ov.querySelectorAll(".relay-lock-zone").forEach((z, idx) => {
            z.classList.add(idx % 2 === 0 ? "dg-reveal-away-h" : "dg-reveal-away-v");
          });
          ov.querySelectorAll(".relay-curtain").forEach((c, idx) => {
            c.classList.remove("dg-curtain-solid");
            c.classList.add("dg-curtain-opening", this.orientation === "h"
              ? (idx % 2 === 0 ? "dg-open-left" : "dg-open-right")
              : (idx % 2 === 0 ? "dg-open-up" : "dg-open-down"));
          });
          ov.querySelectorAll(".dg-seam-tag").forEach((t) => t.remove());
          this.revealTimerId = setTimeout(() => {
            if (this.revealed && this.container) ov.innerHTML = "";
          }, 900);
        } else {
          ov.innerHTML = "";
        }
        return;
      }

      badge.textContent = `第 ${this.phase + 1} 棒 / 共 3 棒`;
      nextBtn.classList.remove("hidden");
      nextBtn.textContent = this.phase < 2 ? `交第 ${this.phase + 2} 棒 ➔` : "✨ 封存并揭晓大作！";
      replayBtns.forEach((b) => b.classList.add("hidden"));
      newRoundBtn.classList.add("hidden");

      const html = [];
      const isH = this.orientation === "h";
      const segPct = 100 / 3;

      // 已完成棒位：100% 不透明实色幕布。紧邻当前棒的上一栏只盖 90%，精确留接缝侧 10%。
      for (let i = 0; i < this.phase; i++) {
        const isAdjacent = i === this.phase - 1;
        const coverPct = isAdjacent ? segPct * 0.9 : segPct;
        const posPct = i * segPct;
        const style = isH
          ? `left:${posPct.toFixed(4)}%;top:0;bottom:0;width:${coverPct.toFixed(4)}%;`
          : `top:${posPct.toFixed(4)}%;left:0;right:0;height:${coverPct.toFixed(4)}%;`;
        html.push(
          `<div class="relay-curtain dg-curtain dg-curtain-solid ${isAdjacent ? "dg-adjacent-curtain" : ""}" style="${style}">
            <span class="dg-curtain-icon">🔒</span>
            <span>第 ${i + 1} 棒已封存</span>
            ${isAdjacent ? `<span class="dg-curtain-ten">${isH ? "右侧" : "下方"}仅露 10% 接缝</span>` : "<span class=\"dg-curtain-sub\">实色封存 · 绝不透画</span>"}
          </div>`
        );
      }

      // 未轮到的未来栏位同样是不透明锁定幕布
      for (let i = this.phase + 1; i < 3; i++) {
        const posPct = i * segPct;
        const style = isH
          ? `left:${posPct.toFixed(4)}%;top:0;bottom:0;width:${segPct.toFixed(4)}%;`
          : `top:${posPct.toFixed(4)}%;left:0;right:0;height:${segPct.toFixed(4)}%;`;
        html.push(
          `<div class="relay-lock-zone dg-lock-zone" style="${style}">
            <span class="dg-lock-icon">🔐</span>
            <span>未来栏位 · 防剧透锁定</span>
            <small>等待第 ${i + 1} 棒开画</small>
          </div>`
        );
      }

      if (this.phase > 0) {
        const seam = this.phase * segPct;
        const style = isH
          ? `left:${seam.toFixed(4)}%;top:10px;transform:translateX(-50%);`
          : `top:${seam.toFixed(4)}%;left:12px;transform:translateY(-50%);`;
        html.push(`<div class="dg-seam-tag" style="${style}">仅露 10% 接缝 ✦</div>`);
      }

      ov.innerHTML = html.join("");
    },

    startReplay(speed = 4) {
      if (this.strokes.length === 0) {
        this.app.toast("还没有可回放的笔迹哦", true);
        return;
      }
      this._stopReplay();
      this.replaying = true;
      const size = this._logicalSize();
      this.ctx.fillStyle = "#fff8eb";
      this.ctx.fillRect(0, 0, size.w, size.h);
      const badge = this.container.querySelector("#dg-replay-badge");
      badge.classList.remove("hidden");
      badge.textContent = `${speed}× 回放中…`;

      const events = [];
      let virtualT = 0;
      let lastRawT = null;
      for (const stroke of this.strokes) {
        for (let i = 0; i < stroke.points.length; i++) {
          const p = stroke.points[i];
          if (lastRawT !== null) {
            const gap = Math.max(4, Math.min(120, p.t - lastRawT));
            virtualT += i === 0 ? Math.min(90, gap) : gap;
          }
          lastRawT = p.t;
          events.push({ at: virtualT, isStart: i === 0, prev: i > 0 ? stroke.points[i - 1] : null, pt: p });
        }
      }

      const startTime = performance.now();
      let cursor = 0;
      const step = (now) => {
        if (!this.container || !this.replaying) return;
        const elapsed = (now - startTime) * speed;
        while (cursor < events.length && events[cursor].at <= elapsed) {
          const ev = events[cursor];
          if (ev.isStart) this._drawDot(ev.pt, size);
          else this._drawSegment(ev.prev, ev.pt, size);
          if (this.mode === "relay") badge.textContent = `${speed}× 回放中 · 第 ${ev.pt.phase + 1} 棒`;
          cursor += 1;
        }
        if (cursor >= events.length) {
          this.replaying = false;
          this.replayRaf = null;
          badge.textContent = `✅ 回放完成（共 ${this.strokes.length} 笔）`;
          this._sound("playCorrect");
          clearTimeout(this.badgeTimerId);
          this.badgeTimerId = setTimeout(() => badge.classList.add("hidden"), 1800);
          return;
        }
        this.replayRaf = requestAnimationFrame(step);
      };
      this.replayRaf = requestAnimationFrame(step);
    },

    _stopReplay() {
      this.replaying = false;
      if (this.replayRaf !== null) {
        cancelAnimationFrame(this.replayRaf);
        this.replayRaf = null;
      }
      clearTimeout(this.badgeTimerId);
      this.badgeTimerId = null;
      const badge = this.container?.querySelector("#dg-replay-badge");
      if (badge) badge.classList.add("hidden");
    },

    _startTimer() {
      this._stopTimer();
      if (!this.container || this.revealed || this.phaseLocked) return;
      this.container.querySelector("#dg-timer-btn").textContent = "暂停";
      this.timerId = setInterval(() => {
        if (!this.container) return;
        this.timerLeft = Math.max(0, this.timerLeft - 1);
        const tEl = this.container.querySelector("#dg-timer");
        tEl.textContent = `${this.timerLeft}s`;
        if (this.timerLeft <= 10 && this.timerLeft > 0) {
          tEl.style.color = "#ff6b5e";
          this._sound("playTick", 1 - this.timerLeft / 10);
        } else {
          tEl.style.color = "#fae09b";
        }
        if (this.timerLeft === 0) {
          this._stopTimer();
          this.timeUp = true;
          this.activePointers.clear();
          this._sound("playExplosion");
          const tBtn = this.container.querySelector("#dg-timer-btn");
          if (tBtn) tBtn.textContent = "本棒已停笔";
          if (this.mode === "relay" && !this.revealed) {
            this._openHandoff(true, false);
          } else {
            this.app.toast("时间到！停笔看大家猜得怎么样～", false);
          }
        }
      }, 1000);
    },

    _stopTimer() {
      if (this.timerId !== null) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["draw-guess"] = module;
})();
