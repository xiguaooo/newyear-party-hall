/* llm-helper.js — LLM 调用辅助、JSON 清洗与离线兜底草稿生成（两端共享） */
(function () {
  "use strict";

  function stripFences(text) {
    let s = String(text || "").trim();
    s = s.replace(/^```(?:json|JSON)?\s*/i, "").replace(/\s*```$/i, "");
    return s.trim();
  }

  function parseJsonLoose(text) {
    const s = stripFences(text);
    try { return JSON.parse(s); } catch (_e) {}
    const firstObj = s.indexOf("{");
    const lastObj = s.lastIndexOf("}");
    if (firstObj !== -1 && lastObj > firstObj) {
      try { return JSON.parse(s.slice(firstObj, lastObj + 1)); } catch (_e) {}
    }
    const firstArr = s.indexOf("[");
    const lastArr = s.lastIndexOf("]");
    if (firstArr !== -1 && lastArr > firstArr) {
      try { return JSON.parse(s.slice(firstArr, lastArr + 1)); } catch (_e) {}
    }
    throw new Error("AI 返回内容不是有效的 JSON，可换种表述重试或先微调提示词");
  }

  function settingsFrom(src) {
    if (!src) return {};
    if (src.getSettings) return src.getSettings() || {};
    if (src.settings) return src.settings || {};
    return src;
  }

  function isEnabled(src) {
    const s = settingsFrom(src);
    return !!(s.llm && s.llm.enabled);
  }

  async function chat(invokeFn, opts) {
    const system = opts.system || "你是班级元旦晚会的金牌导演、戏曲导赏员与幽默主持人，回答简洁生动、适合课堂大屏展示。";
    try {
      const res = await invokeFn("llm_chat", {
        systemPrompt: system,
        prompt: String(opts.prompt || ""),
        jsonMode: !!opts.json,
      });
      const content = res && typeof res.content === "string" ? res.content : String(res || "");
      if (!content.trim()) throw new Error("模型返回为空");
      return { content, offline: false, model: res && res.model || "" };
    } catch (err) {
      if (opts.fallback !== undefined) {
        return { content: opts.fallback, offline: true, error: String(err && err.message || err) };
      }
      throw err;
    }
  }

  function buildDeckPrompt(topic, pageCount, themeId) {
    return `请为主题「${topic}」设计一份 ${pageCount} 页的中文大屏放映片（16:9）。
只返回 JSON 对象，格式如下（不要输出任何解释文字）：
{"title":"放映片总标题","description":"一句话简介","theme":"${themeId || "cinnabar"}","slides":[
  {"layout":"cover|title-body|split|three-cards|quote|opera|timeline|closing|blank 之一",
   "title":"本页标题","subtitle":"副标题","notes":"主持人报幕词（2-3句，生动）",
   "duration_sec":12,
   "elements":[
     {"kind":"text|quote|badge|shape","x":6,"y":8,"w":88,"h":11,"text":"文字","font_size":44,"color":"#ffe8a3","bg_color":"transparent","align":"left","bold":true}
   ]}
]}
硬性要求：
1. x/y/w/h 为百分比坐标（画布 1280x720），元素不得超出 0..100 范围（装饰线除外），文字不要互相重叠；
2. 首页 layout 用 cover，最后一页用 closing，中间根据内容用 title-body / three-cards / split / quote / timeline 穿插；
3. 文字字号建议：主标题 44-60，正文 22-30，标签 18-22；单行/多行文字高度要留够（h 建议 6-40）；
4. color 用十六进制浅色（如 #fff3d6、#ffe8a3、#f3d7a4），shape 背景用深红 #5c1216 或 #240c12；
5. 不要生成 image/video/audio 元素（除非用户明确要求占位框），内容要具体、有梗、有文化感，拒绝空话套话。`;
  }

  function normalizeAiSlides(rawSlides, fallbackTheme) {
    const DR = window.DeckRenderer;
    const LAYOUTS = DR ? DR.LAYOUTS : ["cover", "title-body", "split", "three-cards", "quote", "blank"];
    const KINDS = ["text", "image", "video", "audio", "shape", "badge", "quote"];
    if (!Array.isArray(rawSlides)) return [];
    return rawSlides.slice(0, 80).map((s, idx) => {
      const layout = LAYOUTS.includes(s.layout) ? s.layout : "title-body";
      const base = DR ? DR.defaultSlide(layout, fallbackTheme, fallbackTheme) : { elements: [] };
      const els = Array.isArray(s.elements) && s.elements.length ? s.elements : base.elements;
      return {
        id: `sl_ai_${Date.now().toString(36)}_${idx}`,
        title: String(s.title || `第 ${idx + 1} 页`).slice(0, 80),
        subtitle: String(s.subtitle || "").slice(0, 120),
        notes: String(s.notes || "").slice(0, 1000),
        layout,
        theme: s.theme || fallbackTheme || "cinnabar",
        bg_color: "",
        bg_image: "",
        duration_sec: Math.max(0, Math.min(3600, Number(s.duration_sec) || 15)),
        transition: DR.TRANSITIONS.includes(s.transition) ? s.transition : "fade",
        elements: els.slice(0, 40).map((it, eidx) => {
          const kind = KINDS.includes(it.kind) ? it.kind : "text";
          const clamp = (v, lo, hi, def) => {
            const n = Number(v);
            return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
          };
          return {
            id: `el_ai_${idx}_${eidx}_${Math.random().toString(36).slice(2, 5)}`,
            kind,
            x: clamp(it.x, -20, 140, 10),
            y: clamp(it.y, -20, 140, 10),
            w: clamp(it.w, 3, 120, 60),
            h: clamp(it.h, 2, 120, 12),
            text: String(it.text || ""),
            src: "",
            font_size: clamp(it.font_size, 10, 160, kind === "text" ? 28 : 24),
            color: String(it.color || "#fff3d6"),
            bg_color: String(it.bg_color || (kind === "shape" ? "#4a151c" : "transparent")),
            align: ["left", "center", "right"].includes(it.align) ? it.align : "left",
            bold: !!it.bold,
            opacity: clamp(it.opacity, 0.05, 1, 1),
            rotation: 0,
            radius: clamp(it.radius, 0, 999, 14),
            fit: "cover",
            line_height: 1.3,
          };
        }),
      };
    });
  }

  function fallbackDeckDraft(topic, count, themeId) {
    const DR = window.DeckRenderer;
    const t = themeId || "cinnabar";
    const n = Math.max(3, Math.min(16, Number(count) || 6));
    const slides = [];
    slides.push(DR.defaultSlide("cover", t, t));
    slides[0].title = topic;
    slides[0].elements.forEach((e) => { if (e.text === "新岁序章") e.text = topic; });

    const isOpera = /戏|曲|剧|京剧|越剧|黄梅|昆曲|豫剧|川剧|梨园|脸谱/.test(topic);
    const opList = (window.OperaData && window.OperaData.operas) || [];
    if (isOpera && opList.length) {
      for (let i = 0; i < n - 2; i++) {
        const pick = opList[i % opList.length];
        slides.push(DR.operaSlide(pick, ["opera", "cinnabar", "ink", "jade"][i % 4]));
      }
    } else {
      const headings = ["序章 · 缘何而起", "群像 · 闪光名字", "名场面 · 高光时刻", "金句 · 声声入心", "热梗 · 欢乐源泉", "幕后 · 默默付出", "展望 · 下一程山海", "祝福 · 致每一个你"];
      const bodies = [
        `关于「${topic}」，我们总有太多话想说。今晚把这些闪光碎片拼在一起，就是属于我们的独家记忆。`,
        `那些一起排练到很晚的夜晚、一起笑到停不下来的瞬间，都是「${topic}」里最珍贵的注脚。`,
        `有人负责在台前发光，有人负责在幕后托底。每一份认真都值得被看见。`,
        `把掌声送给每一个勇敢站上舞台的人，也把好运送给即将到来的新一年。`,
      ];
      for (let i = 1; i <= n - 2; i++) {
        let s;
        if (i % 4 === 2) {
          s = DR.defaultSlide("three-cards", t, t);
          s.title = headings[(i - 1) % headings.length];
          const cs = s.elements.filter((e) => e.font_size === 28);
          cs.forEach((el, ci) => { el.text = ["热爱", "坚持", "同行"][ci % 3]; });
        } else if (i % 4 === 3) {
          s = DR.defaultSlide("quote", t, t);
          s.elements.forEach((e) => {
            if (e.kind === "quote") e.text = bodies[i % bodies.length].slice(0, 26) + "……";
            if (e.text && e.text.startsWith("——")) e.text = `—— 致 ${topic}`;
          });
          s.notes = `报幕：关于「${topic}」，有一句话想和大家分享。`;
        } else {
          s = DR.defaultSlide("title-body", t, t);
          s.title = headings[(i - 1) % headings.length];
          s.elements.forEach((e) => {
            if (e.font_size === 46) e.text = s.title;
            if (e.font_size === 30) e.text = `• ${bodies[i % bodies.length]}\n• 现场互动话题：你心中的「${topic}」第一名场面是什么？\n• 下一页还有更多精彩，敬请期待。`;
          });
        }
        s.notes = s.notes || `本页讲解「${s.title}」，可适当与台下观众互动提问。`;
        slides.push(s);
      }
    }
    const end = DR.defaultSlide("closing", t, t);
    end.elements.forEach((e) => { if (e.text === "感谢聆听 · 新年快乐") e.text = `${topic} · 圆满落幕`; });
    slides.push(end);
    return slides;
  }

  async function generateDeckDraft(invokeFn, opts) {
    const topic = String(opts.topic || "").trim() || "我们的新年故事";
    const count = Math.max(3, Math.min(16, Number(opts.pages) || 8));
    const themeId = opts.theme || "cinnabar";
    if (opts.online && isEnabled({ getSettings: () => ({ llm: opts.llm || {} }) })) {
      const res = await chat(invokeFn, {
        system: "你是顶级 PPT 视觉设计师与晚会总导演。严格按用户要求输出合法 JSON，排版坐标不重叠、字号层次清晰。",
        prompt: buildDeckPrompt(topic, count, themeId),
        json: true,
        fallback: "",
      });
      if (!res.offline && res.content) {
        const parsed = parseJsonLoose(res.content);
        const list = Array.isArray(parsed) ? parsed : parsed.slides;
        const slides = normalizeAiSlides(list, themeId);
        if (slides.length) {
          return { slides, title: (parsed && parsed.title) || topic, description: (parsed && parsed.description) || "", offline: false };
        }
      }
    }
    return { slides: fallbackDeckDraft(topic, count, themeId), title: topic, description: `「${topic}」主题放映片草稿`, offline: true };
  }

  // ---------------------------------------------------------------------------
  // 标准 16-bit PCM 单声道 WAV 录音器（兼容 DeepSeek /v1/tools/asr 与 OpenAI/硅基流动）
  // 使用 Web Audio 直接采集 PCM，不依赖 MediaRecorder 的 WebM/mp4 容器格式
  // ---------------------------------------------------------------------------
  function encodeWavPcm16(chunks, inSampleRate, targetSampleRate) {
    let total = 0;
    for (const c of chunks) total += c.length;
    if (!total) throw new Error("没有采集到声音数据");
    const merged = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) { merged.set(c, offset); offset += c.length; }

    const ratio = inSampleRate / targetSampleRate;
    const outLen = Math.max(1, Math.round(merged.length / ratio));
    const pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i += 1) {
      const pos = i * ratio;
      const i0 = Math.min(merged.length - 1, Math.floor(pos));
      const i1 = Math.min(merged.length - 1, i0 + 1);
      const frac = pos - i0;
      const sample = merged[i0] * (1 - frac) + merged[i1] * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }

    const dataBytes = pcm.length * 2;
    const buf = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buf);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i += 1) view.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);          // PCM chunk size
    view.setUint16(20, 1, true);           // format = 1 (PCM)
    view.setUint16(22, 1, true);           // mono
    view.setUint32(24, targetSampleRate, true);
    view.setUint32(28, targetSampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);          // 16-bit
    writeStr(36, "data");
    view.setUint32(40, dataBytes, true);
    new Int16Array(buf, 44).set(pcm);
    return buf;
  }

  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }

  async function startWavRecording(opts) {
    const o = opts || {};
    const maxDurationMs = Math.max(1000, Number(o.maxDurationMs) || 8000);
    const silenceAutoStopMs = Number(o.silenceAutoStopMs) || 0; // 0 = 不按静音自动停
    const targetSampleRate = Number(o.targetSampleRate) || 16000;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      throw new Error("当前环境不支持麦克风接口");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    try { if (ctx.state === "suspended") await ctx.resume(); } catch (_e) {}
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    const chunks = [];
    const startAt = performance.now();
    let lastVoiceAt = 0;
    let heardVoice = false;

    processor.onaudioprocess = (ev) => {
      const data = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(data));
      let peak = 0;
      for (let i = 0; i < data.length; i += 1) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
      }
      if (peak > 0.02) { heardVoice = true; lastVoiceAt = performance.now(); }
    };
    source.connect(processor);
    processor.connect(sink);
    sink.connect(ctx.destination);

    let settled = false;
    let resolveDone;
    const done = new Promise((res) => { resolveDone = res; });

    const cleanupAudio = () => {
      try { processor.disconnect(); } catch (_e) {}
      try { source.disconnect(); } catch (_e) {}
      try { sink.disconnect(); } catch (_e) {}
      stream.getTracks().forEach((t) => { try { t.stop(); } catch (_e) {} });
      try { ctx.close(); } catch (_e) {}
    };

    const finish = (reason) => {
      if (settled) return;
      settled = true;
      clearInterval(ticker);
      cleanupAudio();
      const durationMs = Math.round(performance.now() - startAt);
      if (!chunks.length) {
        resolveDone({ empty: true, reason, durationMs, sampleRate: targetSampleRate, mimeType: "audio/wav" });
        return;
      }
      const inRate = ctx.sampleRate || targetSampleRate;
      const wavBuf = encodeWavPcm16(chunks, inRate, targetSampleRate);
      resolveDone({
        base64: arrayBufferToBase64(wavBuf),
        mimeType: "audio/wav",
        durationMs,
        size: wavBuf.byteLength,
        reason: reason || "manual",
        sampleRate: targetSampleRate,
      });
    };

    const ticker = setInterval(() => {
      const now = performance.now();
      if (now - startAt >= maxDurationMs) { finish("max"); return; }
      if (silenceAutoStopMs > 0 && heardVoice && now - startAt > 650 && now - lastVoiceAt >= silenceAutoStopMs) {
        finish("silence");
      }
    }, 80);

    return {
      done,
      stop: () => finish("manual"),
      cancel: () => {
        if (settled) return;
        settled = true;
        clearInterval(ticker);
        cleanupAudio();
      },
    };
  }

  window.LLMHelper = {
    startWavRecording,
    stripFences,
    parseJsonLoose,
    isEnabled,
    chat,
    generateDeckDraft,
    normalizeAiSlides,
    fallbackDeckDraft,
  };
})();
