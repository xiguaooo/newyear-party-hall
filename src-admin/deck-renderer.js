/* deck-renderer.js — 幻灯片共享渲染器与版式模板工厂（大屏与配置端编辑器共用，保证所见即所得） */
(function () {
  "use strict";

  const LAYOUTS = [
    "cover", "title-body", "split", "three-cards", "quote", "media-left",
    "full-media", "grid", "opera", "timeline", "closing", "blank",
  ];
  const LAYOUT_LABELS = {
    cover: "封面海报",
    "title-body": "标题正文",
    split: "左右分栏",
    "three-cards": "三栏卡片",
    quote: "金句引言",
    "media-left": "左图右文",
    "full-media": "全幅大图",
    grid: "双图网格",
    opera: "戏曲剧目卡",
    timeline: "时间轴",
    closing: "谢幕致谢",
    blank: "空白自由排版",
  };
  const TRANSITIONS = ["fade", "slide", "zoom", "curtain", "none"];
  const TRANSITION_LABELS = { fade: "淡入", slide: "推入", zoom: "缩放", curtain: "幕布展开", none: "无转场" };
  const THEMES_LIST = ["cinnabar", "ink", "gold", "jade", "indigo", "paper", "opera"];

  const THEMES = {
    cinnabar: {
      label: "朱砂宫墙", bg: "linear-gradient(140deg, #5c1216 0%, #340b10 58%, #1c0609 100%)",
      accent: "#e5b85c", text: "#fff3d6", sub: "#f0d5b5", card: "rgba(24, 6, 10, 0.38)", isLight: false,
    },
    ink: {
      label: "徽墨山水", bg: "linear-gradient(145deg, #1c222b 0%, #10151c 60%, #080b10 100%)",
      accent: "#d8b46e", text: "#f6efe2", sub: "#c7cdd6", card: "rgba(255, 255, 255, 0.06)", isLight: false,
    },
    gold: {
      label: "鎏金岁月", bg: "linear-gradient(135deg, #6b4214 0%, #3d2209 52%, #221205 100%)",
      accent: "#ffe39b", text: "#fff6df", sub: "#f3d7a4", card: "rgba(28, 15, 3, 0.4)", isLight: false,
    },
    jade: {
      label: "青玉青瓷", bg: "linear-gradient(140deg, #134742 0%, #0c2e2c 58%, #071d1c 100%)",
      accent: "#9be3c8", text: "#effff8", sub: "#c2eadb", card: "rgba(6, 32, 29, 0.42)", isLight: false,
    },
    indigo: {
      label: "靛蓝星夜", bg: "linear-gradient(140deg, #1b2b59 0%, #101a3a 58%, #080e22 100%)",
      accent: "#a9c4ff", text: "#eef3ff", sub: "#c5d3f5", card: "rgba(14, 24, 56, 0.45)", isLight: false,
    },
    paper: {
      label: "宣纸墨韵", bg: "linear-gradient(145deg, #fffaf0 0%, #f6ecd6 100%)",
      accent: "#b82924", text: "#3c1912", sub: "#6d4233", card: "rgba(184, 41, 36, 0.07)", isLight: true,
    },
    opera: {
      label: "粉墨登场", bg: "linear-gradient(135deg, #3b0d2a 0%, #230a24 52%, #100717 100%)",
      accent: "#f2b56b", text: "#fff0f5", sub: "#efc7d9", card: "rgba(24, 5, 28, 0.42)", isLight: false,
    },
  };

  function uid(prefix) {
    return `${prefix || "el"}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function el(kind, props) {
    return Object.assign({
      id: uid("el"), kind, x: 8, y: 10, w: 84, h: 12, text: "", src: "",
      font_size: 32, color: "", bg_color: "transparent", align: "left", bold: false,
      opacity: 1, rotation: 0, radius: 14, fit: "cover", line_height: 1.25,
    }, props || {});
  }

  function defaultSlide(layout, themeId, deckTheme) {
    const theme = themeId || deckTheme || "cinnabar";
    const t = THEMES[theme] || THEMES.cinnabar;
    const tx = t.text, sub = t.sub, ac = t.accent, card = t.card;
    const base = { id: uid("sl"), title: "", subtitle: "", notes: "", layout, theme, bg_color: "", bg_image: "", duration_sec: 0, transition: "fade", elements: [] };
    const s = base;
    switch (layout) {
      case "cover":
        s.title = "新岁序章"; s.subtitle = "副标题 · 点击修改文字";
        s.notes = "报幕参考：今夜星光璀璨，让我们共同开启这一段精彩旅程！";
        s.duration_sec = 8; s.transition = "curtain";
        s.elements = [
          el("shape", { x: 6, y: 18, w: 88, h: 0.35, bg_color: ac, opacity: 0.6 }),
          el("badge", { x: 38, y: 12, w: 24, h: 7, text: "2027 · NEW YEAR", font_size: 20, color: "#2b0e12", bg_color: ac, align: "center", bold: true }),
          el("text", { x: 6, y: 28, w: 88, h: 20, text: "新岁序章", font_size: 72, color: tx, bold: true, align: "center" }),
          el("text", { x: 10, y: 51, w: 80, h: 10, text: "副标题 · 在这里写下放映主题", font_size: 30, color: sub, align: "center" }),
          el("text", { x: 12, y: 74, w: 76, h: 7, text: "演出单位 / 班级 / 导演组", font_size: 20, color: sub, align: "center" }),
          el("shape", { x: 6, y: 66, w: 88, h: 0.25, bg_color: ac, opacity: 0.45 }),
        ];
        break;
      case "title-body":
        s.title = "页面标题";
        s.elements = [
          el("text", { x: 6, y: 7, w: 88, h: 12, text: "页面标题（双击修改）", font_size: 46, color: tx, bold: true }),
          el("shape", { x: 6, y: 21, w: 20, h: 0.6, bg_color: ac }),
          el("box", { kind: "shape" }),
          el("text", { x: 7, y: 28, w: 86, h: 56, text: "在这里输入正文内容：\n• 支持多行文字、换行与项目符号\n• 支持调整字号、颜色、行距与对齐方式\n• 也可以在右侧「属性」面板精确调整位置与尺寸", font_size: 30, color: sub, line_height: 1.45 }),
          el("text", { x: 6, y: 90, w: 88, h: 5, text: "页脚说明 · 来源或署名", font_size: 18, color: sub, align: "right" }),
        ].filter((x) => x.kind !== "box");
        break;
      case "split":
        s.title = "双栏对比";
        s.elements = [
          el("text", { x: 6, y: 7, w: 88, h: 11, text: "双栏标题", font_size: 44, color: tx, bold: true }),
          el("shape", { x: 6, y: 23, w: 42.5, h: 64, bg_color: card, radius: 18, opacity: 0.9 }),
          el("shape", { x: 51.5, y: 23, w: 42.5, h: 64, bg_color: card, radius: 18, opacity: 0.9 }),
          el("text", { x: 9, y: 27, w: 36.5, h: 10, text: "左栏标题", font_size: 30, color: ac, bold: true }),
          el("text", { x: 9, y: 40, w: 36.5, h: 40, text: "左栏正文内容\n要点一\n要点二", font_size: 26, color: sub, line_height: 1.4 }),
          el("text", { x: 54.5, y: 27, w: 36.5, h: 10, text: "右栏标题", font_size: 30, color: ac, bold: true }),
          el("text", { x: 54.5, y: 40, w: 36.5, h: 40, text: "右栏正文内容\n亮点一\n亮点二", font_size: 26, color: sub, line_height: 1.4 }),
        ];
        break;
      case "three-cards":
        s.title = "三大亮点";
        s.elements = [
          el("text", { x: 6, y: 7, w: 88, h: 11, text: "三大亮点", font_size: 44, color: tx, bold: true }),
          el("text", { x: 6, y: 18, w: 88, h: 7, text: "一句话副标题说明", font_size: 22, color: sub }),
        ];
        [0, 1, 2].forEach((i) => {
          const x = 6 + i * 30;
          s.elements.push(el("shape", { x, y: 30, w: 28, h: 56, bg_color: card, radius: 20 }));
          s.elements.push(el("shape", { x, y: 30, w: 28, h: 1, bg_color: ac }));
          s.elements.push(el("text", { x: x + 2.5, y: 34, w: 23, h: 6, text: `0${i + 1} · 标签`, font_size: 19, color: ac, bold: true }));
          s.elements.push(el("text", { x: x + 2.5, y: 42, w: 23, h: 12, text: `卡片标题 ${i + 1}`, font_size: 28, color: tx, bold: true }));
          s.elements.push(el("text", { x: x + 2.5, y: 56, w: 23, h: 26, text: "在这里填写这一栏的说明文字，双击即可修改。", font_size: 22, color: sub, line_height: 1.35 }));
        });
        break;
      case "quote":
        s.title = "经典名句"; s.layout = "quote"; s.duration_sec = 12;
        s.elements = [
          el("text", { x: 7, y: 12, w: 14, h: 22, text: "「", font_size: 110, color: ac, bold: true }),
          el("quote", { x: 14, y: 28, w: 72, h: 34, text: "原来姹紫嫣红开遍，似这般都付与断井颓垣。", font_size: 44, color: tx, align: "center", line_height: 1.35 }),
          el("text", { x: 20, y: 67, w: 60, h: 8, text: "—— 《牡丹亭》", font_size: 26, color: ac, bold: true, align: "center" }),
        ];
        break;
      case "media-left":
        s.title = "左图右文";
        s.elements = [
          el("text", { x: 51, y: 10, w: 43, h: 11, text: "标题写在这里", font_size: 40, color: tx, bold: true }),
          el("image", { x: 6.5, y: 10.5, w: 41, h: 79, src: "", fit: "cover" }),
          el("text", { x: 51, y: 24, w: 43, h: 62, text: "选中左侧灰色相框后，点击上方「导入图片」即可替换为你的照片。\n\n图片支持裁剪方式切换（铺满 / 完整显示），也能直接填 https 图片地址。", font_size: 26, color: sub, line_height: 1.45 }),
        ];
        // Give media-left an immediately valid sample visual or keep placeholder in editor; presenter skips empty image
        break;
      case "full-media":
        s.title = "全幅视觉";
        s.elements = [
          el("image", { x: 0, y: 0, w: 100, h: 100, src: "", fit: "cover", radius: 0 }),
          el("shape", { x: 0, y: 68, w: 100, h: 32, bg_color: "#0b0406", opacity: 0.72, radius: 0 }),
          el("text", { x: 6, y: 74, w: 88, h: 12, text: "全幅大图标题（先导入图片或设置背景图）", font_size: 38, color: "#fff3d6", bold: true }),
          el("text", { x: 6, y: 87, w: 88, h: 7, text: "图注说明文字", font_size: 22, color: "#ead7b7" }),
        ];
        break;
      case "grid":
        s.title = "影像四格";
        s.elements = [
          el("text", { x: 6, y: 5, w: 88, h: 10, text: "影像与瞬间", font_size: 42, color: tx, bold: true }),
          el("image", { x: 6, y: 18, w: 42.5, h: 35, src: "", fit: "cover" }),
          el("image", { x: 51.5, y: 18, w: 42.5, h: 35, src: "", fit: "cover" }),
          el("image", { x: 6, y: 56, w: 42.5, h: 35, src: "", fit: "cover" }),
          el("image", { x: 51.5, y: 56, w: 42.5, h: 35, src: "", fit: "cover" }),
        ];
        break;
      case "opera": {
        const op = window.OperaData && window.OperaData.operas && window.OperaData.operas[0];
        const o = op || { name: "霸王别姬", genre: "京剧", role: "旦 / 老生", aria: "名段", lyric: "劝君王饮酒听虞歌", story: "剧情简介", highlight: "看点" };
        s.title = o.name; s.subtitle = o.genre; s.layout = "opera"; s.theme = "opera"; s.duration_sec = 35; s.transition = "curtain";
        const t2 = THEMES.opera;
        s.elements = [
          el("shape", { x: 5.5, y: 9, w: 25, h: 82, bg_color: "rgba(16,4,10,0.45)", radius: 24 }),
          el("text", { x: 7, y: 18, w: 22, h: 38, text: o.name, font_size: 44, color: "#f2c96b", bold: true, align: "center" }),
          el("badge", { x: 7, y: 62, w: 22, h: 7, text: o.genre, font_size: 20, color: "#fff0c2", bg_color: "#b82924", align: "center", bold: true }),
          el("text", { x: 7, y: 74, w: 22, h: 12, text: `行当：${o.role}`, font_size: 18, color: "#f3d6e6", align: "center" }),
          el("text", { x: 34, y: 8, w: 61, h: 12, text: o.name, font_size: 56, color: t2.text, bold: true }),
          el("text", { x: 34, y: 21, w: 61, h: 6, text: `代表名段：${o.aria}`, font_size: 21, color: "#f2b56b", bold: true }),
          el("shape", { x: 34, y: 29, w: 61, h: 18, bg_color: "#7e1717", opacity: 0.5, radius: 18 }),
          el("text", { x: 36, y: 31, w: 57, h: 14, text: `“${o.lyric}”`, font_size: 25, color: "#fff5df", bold: true, align: "center" }),
          el("text", { x: 34, y: 50, w: 18, h: 6, text: "剧情导赏", font_size: 21, color: "#f2b56b", bold: true }),
          el("text", { x: 34, y: 56.5, w: 61, h: 18, text: o.story, font_size: 21, color: t2.text, line_height: 1.35 }),
          el("text", { x: 34, y: 76, w: 14, h: 6, text: "一眼看点", font_size: 20, color: "#f2b56b", bold: true }),
          el("text", { x: 47, y: 75.5, w: 48, h: 12, text: o.highlight, font_size: 19, color: "#f8e2ec" }),
        ];
        s.notes = `报幕导赏：接下来为您介绍${o.genre}经典剧目《${o.name}》。${o.story}`;
        break;
      }
      case "timeline":
        s.title = "时间轴";
        s.elements = [
          el("text", { x: 6, y: 7, w: 88, h: 11, text: "我们的高光时间线", font_size: 44, color: tx, bold: true }),
          el("shape", { x: 8, y: 45, w: 84, h: 0.5, bg_color: ac, opacity: 0.8 }),
        ];
        [0, 1, 2, 3].forEach((i) => {
          const x = 8 + i * 21.5;
          s.elements.push(el("shape", { x: x + 6, y: 42.5, w: 4, h: 5, bg_color: ac, radius: 999 }));
          s.elements.push(el("text", { x, y: 28, w: 19, h: 10, text: ["九月 · 初见", "十月 · 并肩", "十二月 · 冲刺", "一月 · 绽放"][i], font_size: 24, color: ac, bold: true, align: "center" }));
          s.elements.push(el("text", { x, y: 53, w: 19, h: 22, text: "在这里填写这一站的故事与回忆", font_size: 20, color: sub, align: "center", line_height: 1.35 }));
        });
        break;
      case "closing":
        s.title = "谢幕"; s.duration_sec = 15; s.transition = "curtain";
        s.elements = [
          el("badge", { x: 38, y: 20, w: 24, h: 7, text: "THANK YOU", font_size: 20, color: "#2b0e12", bg_color: ac, align: "center", bold: true }),
          el("text", { x: 6, y: 33, w: 88, h: 22, text: "感谢聆听 · 新年快乐", font_size: 68, color: tx, bold: true, align: "center" }),
          el("text", { x: 10, y: 60, w: 80, h: 10, text: "愿新岁胜旧岁，万事皆可期。", font_size: 30, color: sub, align: "center" }),
        ];
        break;
      default:
        s.layout = "blank";
        s.elements = [];
    }
    return s;
  }

  function defaultSrcResolver(src) {
    const raw = String(src || "").trim();
    if (!raw) return "";
    if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
    try {
      if (window.App && typeof window.App.resolveMediaUrl === "function") return window.App.resolveMediaUrl(raw);
      if (window.Admin && typeof window.Admin.resolveMediaUrl === "function") return window.Admin.resolveMediaUrl(raw);
    } catch (_e) {}
    const encoded = raw.split("/").filter(Boolean).map((seg) => encodeURIComponent(seg)).join("/");
    return `../${encoded}`;
  }


  function operaSlide(op, themeId) {
    const DR = window.DeckRenderer;
    const theme = themeId || "opera";
    const t = THEMES[theme] || THEMES.opera;
    return {
      id: uid("sl"),
      title: op.name,
      subtitle: op.genre,
      layout: "opera",
      theme,
      bg_color: "",
      bg_image: "",
      duration_sec: 35,
      transition: "curtain",
      notes: `报幕导赏：接下来为您介绍${op.genre}经典剧目《${op.name}》。代表行当：${op.role}。剧情讲的是：${op.story} 最值得看的看点是：${op.highlight}`,
      elements: [
        el("shape", { x: 5.5, y: 9, w: 25, h: 82, bg_color: "rgba(16,4,10,0.45)", radius: 24 }),
        el("text", { x: 7, y: 18, w: 22, h: 38, text: op.name, font_size: 44, color: "#f2c96b", bold: true, align: "center" }),
        el("badge", { x: 7, y: 62, w: 22, h: 7, text: op.genre, font_size: 20, color: "#fff3d6", bg_color: "#b82924", align: "center", bold: true }),
        el("text", { x: 6.5, y: 74, w: 23, h: 13, text: `行当：${op.role}`, font_size: 17, color: t.text, align: "center" }),
        el("text", { x: 34, y: 8, w: 61, h: 12, text: op.name, font_size: 56, color: t.text, bold: true }),
        el("text", { x: 34, y: 21, w: 61, h: 6, text: `代表名段：${op.aria}`, font_size: 21, color: "#e9b949", bold: true }),
        el("shape", { x: 34, y: 29, w: 61, h: 18, bg_color: "#7e1717", opacity: 0.5, radius: 18 }),
        el("text", { x: 36, y: 31, w: 57, h: 14, text: `“${op.lyric}”`, font_size: 25, color: "#fff5df", bold: true, align: "center" }),
        el("text", { x: 34, y: 50, w: 18, h: 6, text: "剧情导赏", font_size: 21, color: "#e9b949", bold: true }),
        el("text", { x: 34, y: 56.5, w: 61, h: 18, text: op.story, font_size: 21, color: t.text, line_height: 1.35 }),
        el("text", { x: 34, y: 76, w: 14, h: 6, text: "一眼看点", font_size: 20, color: "#e9b949", bold: true }),
        el("text", { x: 47, y: 75.5, w: 48, h: 12, text: op.highlight, font_size: 19, color: t.sub, line_height: 1.3 }),
      ],
    };
  }

  function renderSlide(slide, program, opts) {
    opts = opts || {};
    const themeId = THEMES[slide.theme] ? slide.theme : (THEMES[program && program.theme] ? program.theme : "cinnabar");
    const t = THEMES[themeId];
    const resolveSrc = opts.resolveSrc || defaultSrcResolver;
    const root = document.createElement("div");
    root.className = "deck-slide" + (t.isLight ? " is-light" : "");
    root.dataset.layout = slide.layout || "title-body";
    root.dataset.theme = themeId;
    root.style.background = slide.bg_color && slide.bg_color.trim() ? slide.bg_color : t.bg;

    if (slide.bg_image) {
      const bgUrl = resolveSrc(slide.bg_image);
      if (bgUrl) {
        const bg = document.createElement("div");
        bg.className = "deck-slide-bg";
        bg.style.backgroundImage = `linear-gradient(${t.isLight ? "rgba(255,250,240,0.84), rgba(246,236,214,0.86)" : "rgba(18,6,10,0.72), rgba(18,6,10,0.78)"}), url("${bgUrl.replace(/"/g, "%22")}")`;
        root.appendChild(bg);
      }
    }
    const vig = document.createElement("div");
    vig.className = "deck-slide-vignette";
    root.appendChild(vig);

    const list = Array.isArray(slide.elements) ? slide.elements : [];
    list.forEach((item) => {
      if (!item) return;
      const node = renderElement(item, t, opts);
      if (node) root.appendChild(node);
    });
    return root;
  }

  function renderElement(item, t, opts) {
    const editable = !!opts.editable;
    const src = String(item.src || "").trim();
    if ((item.kind === "image" || item.kind === "video" || item.kind === "audio") && !src && !editable) {
      // 放映时跳过未填充素材的占位元素（文字提示除外）
      if (!item.text || !item.text.includes("＋")) return null;
    }
    const box = document.createElement("div");
    box.className = `deck-el deck-el-align-${["left", "center", "right"].includes(item.align) ? item.align : "left"}`;
    if (item.kind === "badge") box.classList.add("deck-el-badge");
    if (item.kind === "quote") box.classList.add("deck-el-quote");
    if (editable) {
      box.dataset.elId = item.id;
      box.classList.add("dk-editable");
      if (opts.selectedId && opts.selectedId === item.id) box.classList.add("is-selected");
    }
    const fs = Number(item.font_size) > 0 ? Number(item.font_size) : 32;
    const radius = Number(item.radius) || 0;
    const lh = Number(item.line_height) > 0 ? Number(item.line_height) : 1.25;
    const opacity = item.opacity === undefined || item.opacity === null ? 1 : Math.max(0.02, Math.min(1, Number(item.opacity)));
    box.style.left = `${Number(item.x ?? 0)}%`;
    box.style.top = `${Number(item.y ?? 0)}%`;
    box.style.width = `${Number(item.w ?? 50)}%`;
    box.style.height = `${Number(item.h ?? 10)}%`;
    box.style.opacity = String(opacity);
    box.style.fontSize = `${fs / 12.8}cqw`;
    box.style.color = item.color || (item.kind === "shape" ? "transparent" : t.text);
    box.style.fontWeight = item.bold || item.kind === "badge" ? "800" : "500";
    box.style.lineHeight = String(lh);
    if (item.rotation) box.style.transform = `rotate(${Number(item.rotation)}deg)`;

    const bg = item.bg_color || "";
    if (bg && bg !== "transparent" && item.kind !== "image" && item.kind !== "video") {
      box.style.background = bg;
    }
    box.style.borderRadius = radius >= 999 || item.kind === "badge" ? "999px" : `${radius / 12.8}cqw`;

    switch (item.kind) {
      case "shape":
        if (!bg || bg === "transparent") box.style.background = item.color || t.accent;
        break;
      case "badge":
        box.style.background = bg && bg !== "transparent" ? bg : "#b82924";
        box.style.boxShadow = "inset 0 0 0 0.12cqw rgba(255,224,150,0.45)";
        box.textContent = item.text || "标签";
        break;
      case "quote":
        box.style.borderLeft = `0.5cqw solid ${t.accent}`;
        box.style.paddingLeft = "2.2cqw";
        box.textContent = item.text || "「金句」";
        break;
      case "image": {
        if (src) {
          const img = document.createElement("img");
          img.src = resolveSrc(src);
          img.alt = item.text || "";
          img.style.objectFit = item.fit === "contain" ? "contain" : "cover";
          img.draggable = false;
          box.style.padding = "0";
          box.appendChild(img);
        } else {
          box.style.border = `0.22cqw dashed ${t.accent}`;
          box.style.background = "rgba(255,255,255,0.06)";
          box.style.color = t.accent;
          box.style.fontSize = `${Math.max(14, Math.min(fs, 28)) / 12.8}cqw`;
          box.style.alignItems = "center";
          box.textContent = item.text && item.text.includes("＋") ? item.text : "🖼 图片占位框\n选中后点「导入图片」";
        }
        break;
      }
      case "video": {
        if (src) {
          const video = document.createElement("video");
          video.src = resolveSrc(src);
          video.playsInline = true;
          video.preload = editable ? "metadata" : "auto";
          video.muted = !opts.soundOn;
          video.loop = !!opts.mediaLoop;
          if (!editable) video.controls = true;
          video.style.objectFit = item.fit === "contain" ? "contain" : "cover";
          video.style.width = "100%";
          video.style.height = "100%";
          box.style.padding = "0";
          box.style.background = "#000";
          box.appendChild(video);
        } else {
          box.style.border = `0.22cqw dashed ${t.accent}`;
          box.style.color = t.accent;
          box.textContent = "🎬 视频占位框\n选中后点「导入视频」";
        }
        break;
      }
      case "audio": {
        box.style.background = bg && bg !== "transparent" ? bg : t.card;
        box.style.padding = "1cqw 1.5cqw";
        const label = document.createElement("div");
        label.style.fontSize = "max(1.6cqw, 12px)";
        label.style.marginBottom = "0.6cqw";
        label.style.color = item.color || t.accent;
        label.textContent = `🎵 ${item.text || "音频素材（点击播放）"}`;
        box.appendChild(label);
        if (src) {
          const audio = document.createElement("audio");
          audio.src = resolveSrc(src);
          audio.controls = !editable;
          audio.preload = "metadata";
          audio.style.width = "100%";
          audio.style.pointerEvents = editable ? "none" : "auto";
          box.appendChild(audio);
        } else {
          const tip = document.createElement("div");
          tip.style.fontSize = "1.5cqw";
          tip.style.color = t.sub;
          tip.textContent = "选中后点「导入音频」";
          box.appendChild(tip);
        }
        break;
      }
      default:
        box.textContent = item.text !== undefined && item.text !== null ? String(item.text) : "";
    }

    if (editable && opts.onElementPointerDown) {
      box.addEventListener("pointerdown", (e) => opts.onElementPointerDown(e, item, box));
    }
    if (editable && opts.onElementDblClick) {
      box.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        opts.onElementDblClick(e, item, box);
      });
    }
    return box;
  }

  window.DeckRenderer = {
    LAYOUTS,
    LAYOUT_LABELS,
    TRANSITIONS,
    TRANSITION_LABELS,
    THEMES_LIST,
    THEMES,
    uid,
    makeEl: el,
    defaultSlide,
    operaSlide,
    renderSlide,
    renderElement,
    resolveSrc: defaultSrcResolver,
  };
})();
