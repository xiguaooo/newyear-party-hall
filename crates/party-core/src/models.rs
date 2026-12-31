use std::collections::{HashMap, HashSet};
use std::fmt;
use std::path::{Component, Path};

use serde::{Deserialize, Deserializer, Serialize};

use crate::defaults;

pub const CONFIG_FILES: [&str; 8] = [
    "settings.json",
    "state.json",
    "prizes.json",
    "words.json",
    "history.json",
    "blessings.json",
    "roster.json",
    "programs.json",
];

pub const MEDIA_TYPES: [&str; 3] = ["video", "audio", "none"];

pub const VALID_MODES: [&str; 7] = [
    "wheel", "redpack", "scratch", "blindbox", "reel", "bag", "meteor",
];

pub const MODE_LABELS: [(&str, &str); 7] = [
    ("wheel", "幸运大转盘"),
    ("redpack", "红包福气墙"),
    ("scratch", "金箔刮刮乐"),
    ("blindbox", "九宫格盲盒"),
    ("reel", "卷轴开箱"),
    ("bag", "撕开祈愿袋"),
    ("meteor", "星轨流星"),
];

pub const RARITIES: [Rarity; 4] = [Rarity::R, Rarity::SR, Rarity::SSR, Rarity::UR];

pub fn is_valid_mode(mode: &str) -> bool {
    VALID_MODES.contains(&mode)
}

pub fn mode_label(mode: &str) -> &str {
    MODE_LABELS
        .iter()
        .find(|(key, _)| *key == mode)
        .map(|(_, label)| *label)
        .unwrap_or(mode)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Rarity {
    #[serde(rename = "R")]
    R,
    #[serde(rename = "SR")]
    SR,
    #[serde(rename = "SSR")]
    SSR,
    #[serde(rename = "UR")]
    UR,
}

impl Default for Rarity {
    fn default() -> Self {
        Rarity::R
    }
}

impl Rarity {
    pub fn as_str(self) -> &'static str {
        match self {
            Rarity::R => "R",
            Rarity::SR => "SR",
            Rarity::SSR => "SSR",
            Rarity::UR => "UR",
        }
    }

    pub fn rank(self) -> u8 {
        match self {
            Rarity::R => 0,
            Rarity::SR => 1,
            Rarity::SSR => 2,
            Rarity::UR => 3,
        }
    }
}

impl fmt::Display for Rarity {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct LotterySettings {
    pub enable_pity: bool,
    pub ssr_pity_threshold: u32,
    pub ur_pity_threshold: u32,
    pub allow_repeat_in_batch: bool,
    pub enabled_modes: Vec<String>,
    pub default_batch_size: u32,
}

impl Default for LotterySettings {
    fn default() -> Self {
        Self {
            enable_pity: true,
            ssr_pity_threshold: 8,
            ur_pity_threshold: 20,
            allow_repeat_in_batch: true,
            enabled_modes: VALID_MODES.iter().map(|m| (*m).to_string()).collect(),
            default_batch_size: 1,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct GameSettings {
    pub number_bomb_min: u32,
    pub number_bomb_max: u32,
    pub bomb_pass_min_sec: u32,
    pub bomb_pass_max_sec: u32,
    pub idiom_turn_sec: u32,
    pub charades_round_sec: u32,
    pub draw_guess_round_sec: u32,
}

impl Default for GameSettings {
    fn default() -> Self {
        Self {
            number_bomb_min: 1,
            number_bomb_max: 100,
            bomb_pass_min_sec: 15,
            bomb_pass_max_sec: 45,
            idiom_turn_sec: 30,
            charades_round_sec: 60,
            draw_guess_round_sec: 90,
        }
    }
}

fn default_llm_base_url() -> String {
    "https://api.deepseek.com/v1".into()
}
fn default_llm_model() -> String {
    "deepseek-chat".into()
}
fn default_llm_timeout() -> u32 {
    25
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct LlmSettings {
    pub enabled: bool,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub timeout_sec: u32,
    pub temperature: f64,
    pub asr_url: String,
    pub asr_model: String,
    pub asr_key: String,
}

impl Default for LlmSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            base_url: default_llm_base_url(),
            api_key: String::new(),
            model: default_llm_model(),
            timeout_sec: default_llm_timeout(),
            temperature: 0.75,
            asr_url: "https://api.deepseek.com/v1/tools/asr".into(),
            asr_model: String::new(),
            asr_key: String::new(),
        }
    }
}


#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct LyricTurnTrigger {
    pub word: String,
    pub time_sec: f64,
}

impl Default for LyricTurnTrigger {
    fn default() -> Self {
        Self {
            word: String::new(),
            time_sec: -1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct LyricTurnSong {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub audio_path: String,
    pub enabled: bool,
    pub triggers: Vec<LyricTurnTrigger>,
    pub notes: String,
}

impl Default for LyricTurnSong {
    fn default() -> Self {
        Self {
            id: String::new(),
            title: String::new(),
            artist: String::new(),
            audio_path: String::new(),
            enabled: true,
            triggers: Vec::new(),
            notes: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Settings {
    pub schema_version: u32,
    pub event_title: String,
    pub event_subtitle: String,
    pub theme: String,
    pub default_volume: f64,
    pub default_muted: bool,
    pub admin_pin: String,
    pub lottery: LotterySettings,
    pub games: GameSettings,
    pub llm: LlmSettings,
    pub lyric_turn_songs: Vec<LyricTurnSong>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            schema_version: defaults::schema_version(),
            event_title: defaults::event_title(),
            event_subtitle: defaults::event_subtitle(),
            theme: defaults::theme(),
            default_volume: defaults::default_volume(),
            default_muted: false,
            admin_pin: String::new(),
            lottery: LotterySettings::default(),
            games: GameSettings::default(),
            llm: LlmSettings::default(),
            lyric_turn_songs: defaults::lyric_turn_songs(),
        }
    }
}

impl Settings {
    /// Values used by runtime engines. Validation still reports the original
    /// problems on disk; this only keeps a hand-edited file from bricking play.
    pub fn runtime_safe(&self) -> Settings {
        let mut s = self.clone();
        if !s.default_volume.is_finite() {
            s.default_volume = defaults::default_volume();
        }
        s.default_volume = s.default_volume.clamp(0.0, 1.0);
        s.lottery.ssr_pity_threshold = s.lottery.ssr_pity_threshold.max(1);
        s.lottery.ur_pity_threshold = s
            .lottery
            .ur_pity_threshold
            .max(s.lottery.ssr_pity_threshold);
        let mut seen = HashSet::new();
        s.lottery.enabled_modes = s
            .lottery
            .enabled_modes
            .iter()
            .filter(|m| is_valid_mode(m) && seen.insert((*m).clone()))
            .cloned()
            .collect();
        if s.lottery.enabled_modes.is_empty() {
            s.lottery.enabled_modes = VALID_MODES.iter().map(|m| (*m).to_string()).collect();
        }
        if !matches!(s.lottery.default_batch_size, 1 | 5 | 10) {
            s.lottery.default_batch_size = 1;
        }
        if s.games.number_bomb_min >= s.games.number_bomb_max {
            s.games.number_bomb_min = 1;
            s.games.number_bomb_max = 100;
        }
        if s.games.bomb_pass_min_sec < 5 || s.games.bomb_pass_min_sec >= s.games.bomb_pass_max_sec {
            s.games.bomb_pass_min_sec = 15;
            s.games.bomb_pass_max_sec = 45;
        }
        if s.games.idiom_turn_sec == 0 {
            s.games.idiom_turn_sec = 30;
        }
        s.llm.timeout_sec = s.llm.timeout_sec.clamp(5, 120);
        if !s.llm.temperature.is_finite() {
            s.llm.temperature = 0.75;
        }
        s.llm.temperature = s.llm.temperature.clamp(0.0, 2.0);
        if s.llm.asr_url.trim().is_empty() {
            s.llm.asr_url = "https://api.siliconflow.cn/v1/audio/transcriptions".into();
        }

        if s.games.charades_round_sec == 0 {
            s.games.charades_round_sec = 60;
        }
        if s.games.draw_guess_round_sec == 0 {
            s.games.draw_guess_round_sec = 90;
        }
        s
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct State {
    pub pity_since_ssr: u32,
    pub pity_since_ur: u32,
    pub total_draws: u64,
    pub last_backup_at: String,
}

impl Default for State {
    fn default() -> Self {
        Self {
            pity_since_ssr: 0,
            pity_since_ur: 0,
            total_draws: 0,
            last_backup_at: String::new(),
        }
    }
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Prize {
    pub id: String,
    pub name: String,
    pub rarity: Rarity,
    pub initial_stock: u32,
    pub stock: u32,
    pub weight: u32,
    pub enabled: bool,
    pub group: String,
    pub description: String,
    pub allow_in_batch: bool,
    pub pity_eligible: bool,
    pub sort_order: u32,
}

#[derive(Deserialize)]
struct PrizeRaw {
    id: String,
    name: String,
    rarity: Rarity,
    stock: u32,
    weight: u32,
    #[serde(default)]
    initial_stock: Option<u32>,
    #[serde(default = "default_true")]
    enabled: bool,
    #[serde(default)]
    group: String,
    #[serde(default)]
    description: String,
    #[serde(default = "default_true")]
    allow_in_batch: bool,
    #[serde(default = "default_true")]
    pity_eligible: bool,
    #[serde(default)]
    sort_order: Option<u32>,
}

impl<'de> Deserialize<'de> for Prize {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let raw = PrizeRaw::deserialize(deserializer)?;
        Ok(Prize {
            id: raw.id,
            name: raw.name,
            rarity: raw.rarity,
            initial_stock: raw.initial_stock.unwrap_or(raw.stock),
            stock: raw.stock,
            weight: raw.weight,
            enabled: raw.enabled,
            group: raw.group,
            description: raw.description,
            allow_in_batch: raw.allow_in_batch,
            pity_eligible: raw.pity_eligible,
            sort_order: raw.sort_order.unwrap_or(0),
        })
    }
}

impl Prize {
    pub fn is_drawable(&self) -> bool {
        self.enabled && self.stock > 0 && self.weight > 0
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct QuizItem {
    pub question: String,
    pub answer: String,
    #[serde(default)]
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct EmojiGuessItem {
    pub clue: String,
    pub answer: String,
    #[serde(default)]
    pub hint: String,
    #[serde(default)]
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct WouldYouRatherItem {
    pub option_a: String,
    pub option_b: String,
    #[serde(default)]
    pub tag: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WordsConfig {
    #[serde(default = "defaults::draw_guess")]
    pub draw_guess: Vec<String>,
    #[serde(default = "defaults::bomb_pass")]
    pub bomb_pass: Vec<String>,
    #[serde(default = "defaults::charades")]
    pub charades: Vec<String>,
    #[serde(default = "defaults::idiom_chain")]
    pub idiom_chain: Vec<String>,
    #[serde(default = "defaults::quiz")]
    pub quiz: Vec<QuizItem>,
    #[serde(default = "defaults::emoji_guess")]
    pub emoji_guess: Vec<EmojiGuessItem>,
    #[serde(default = "defaults::would_you_rather")]
    pub would_you_rather: Vec<WouldYouRatherItem>,
    #[serde(default = "defaults::blessings_presets")]
    pub blessings_presets: Vec<String>,
}

impl Default for WordsConfig {
    fn default() -> Self {
        defaults::words()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HistoryEntry {
    #[serde(default)]
    pub record_id: String,
    #[serde(default)]
    pub batch_id: String,
    pub timestamp: String,
    pub prize_id: String,
    pub prize_name: String,
    pub rarity: Rarity,
    pub mode: String,
    #[serde(default)]
    pub winner_name: String,
    #[serde(default)]
    pub pity_triggered: bool,
    #[serde(default)]
    pub undone: bool,
}

pub fn default_blessing_color() -> String {
    "#c82828".into()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Blessing {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub keyword: String,
    #[serde(default = "default_blessing_color")]
    pub color: String,
    #[serde(default)]
    pub timestamp: String,
    #[serde(default)]
    pub approved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RosterMember {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub seat_no: String,
    #[serde(default)]
    pub won_count: u32,
    #[serde(default)]
    pub excluded: bool,
}

pub fn is_valid_media_type(media_type: &str) -> bool {
    MEDIA_TYPES.contains(&media_type)
}

/// Ensures a media path is relative and rooted at the bundle's `media/` folder,
/// rejecting absolute paths, parent traversal, and Windows separators.
pub fn is_safe_media_path(path: &str) -> bool {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.contains('\\') || trimmed.contains('\0') {
        return false;
    }
    if trimmed.starts_with('/') || Path::new(trimmed).is_absolute() {
        return false;
    }
    let mut saw_media = false;
    let mut saw_component = false;
    for (idx, component) in Path::new(trimmed).components().enumerate() {
        match component {
            Component::Normal(name) => {
                if idx == 0 {
                    if name.to_str() != Some("media") {
                        return false;
                    }
                    saw_media = true;
                }
                saw_component = true;
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return false,
        }
    }
    saw_media && saw_component
}

pub const SLIDE_LAYOUTS: [&str; 12] = [
    "cover", "title-body", "split", "three-cards", "quote", "media-left",
    "full-media", "grid", "opera", "timeline", "closing", "blank",
];
pub const SLIDE_TRANSITIONS: [&str; 5] = ["fade", "slide", "zoom", "curtain", "none"];
pub const SLIDE_THEMES: [&str; 7] = ["cinnabar", "ink", "gold", "jade", "indigo", "paper", "opera"];
pub const ELEMENT_KINDS: [&str; 7] = ["text", "image", "video", "audio", "shape", "badge", "quote"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct SlideElement {
    pub id: String,
    pub kind: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub text: String,
    pub src: String,
    pub font_size: f64,
    pub color: String,
    pub bg_color: String,
    pub align: String,
    pub bold: bool,
    pub opacity: f64,
    pub rotation: f64,
    pub radius: f64,
    pub fit: String,
    pub line_height: f64,
}

impl Default for SlideElement {
    fn default() -> Self {
        Self {
            id: String::new(),
            kind: "text".into(),
            x: 10.0,
            y: 10.0,
            w: 80.0,
            h: 15.0,
            text: String::new(),
            src: String::new(),
            font_size: 32.0,
            color: "#fff3d6".into(),
            bg_color: "transparent".into(),
            align: "left".into(),
            bold: false,
            opacity: 1.0,
            rotation: 0.0,
            radius: 12.0,
            fit: "cover".into(),
            line_height: 1.25,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Slide {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub notes: String,
    pub layout: String,
    pub theme: String,
    pub bg_color: String,
    pub bg_image: String,
    pub duration_sec: u32,
    pub transition: String,
    pub elements: Vec<SlideElement>,
}

impl Default for Slide {
    fn default() -> Self {
        Self {
            id: String::new(),
            title: String::new(),
            subtitle: String::new(),
            notes: String::new(),
            layout: "title-body".into(),
            theme: "cinnabar".into(),
            bg_color: String::new(),
            bg_image: String::new(),
            duration_sec: 0,
            transition: "fade".into(),
            elements: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Program {
    pub id: String,
    pub order: u32,
    pub title: String,
    pub author: String,
    pub category: String,
    pub duration: String,
    pub description: String,
    pub media_type: String,
    pub media_path: String,
    pub cover_path: String,
    pub enabled: bool,
    pub project_kind: String,
    pub theme: String,
    pub loop_play: bool,
    pub updated_at: String,
    pub slides: Vec<Slide>,
}

impl Default for Program {
    fn default() -> Self {
        Self {
            id: String::new(),
            order: 0,
            title: String::new(),
            author: String::new(),
            category: String::new(),
            duration: String::new(),
            description: String::new(),
            media_type: "none".into(),
            media_path: String::new(),
            cover_path: String::new(),
            enabled: true,
            project_kind: "deck".into(),
            theme: "cinnabar".into(),
            loop_play: false,
            updated_at: String::new(),
            slides: Vec::new(),
        }
    }
}

pub fn is_valid_asset_src(src: &str) -> bool {
    let s = src.trim();
    if s.is_empty() || is_safe_media_path(s) {
        return true;
    }
    if s.starts_with("https://") || s.starts_with("http://127.0.0.1:") || s.starts_with("http://localhost:") {
        return true;
    }
    s.starts_with("data:image/") && s.len() <= 4_000_000
}

pub fn normalize_loaded_programs(programs: &mut [Program]) {
    for (idx, program) in programs.iter_mut().enumerate() {
        if program.order == 0 {
            program.order = (idx + 1) as u32;
        }
        if program.project_kind.trim().is_empty() {
            program.project_kind = if !program.slides.is_empty() { "deck" } else { "media" }.into();
        }
        if program.theme.trim().is_empty() {
            program.theme = "cinnabar".into();
        }
        for (sidx, slide) in program.slides.iter_mut().enumerate() {
            if slide.id.trim().is_empty() {
                slide.id = format!("sl_{}_{}", idx + 1, sidx + 1);
            }
            if slide.layout.is_empty() { slide.layout = "title-body".into(); }
            if slide.theme.is_empty() { slide.theme = program.theme.clone(); }
            if slide.transition.is_empty() { slide.transition = "fade".into(); }
            for (eidx, el) in slide.elements.iter_mut().enumerate() {
                if el.id.is_empty() { el.id = format!("el_{sidx}_{eidx}"); }
                if !el.opacity.is_finite() || el.opacity <= 0.0 { el.opacity = 1.0; }
                if !el.font_size.is_finite() || el.font_size <= 0.0 { el.font_size = 32.0; }
                if !el.line_height.is_finite() || el.line_height < 0.9 { el.line_height = 1.25; }
            }
        }
    }
}

pub fn validate_programs(programs: &[Program]) -> ValidationReport {
    let mut r = ReportBuilder::new();
    let pfile = "programs.json";
    let mut ids = HashMap::new();
    let mut orders: HashMap<u32, usize> = HashMap::new();
    for (idx, p) in programs.iter().enumerate() {
        let prefix = format!("programs[{idx}]");
        if p.id.trim().is_empty() {
            r.error(
                "programs",
                pfile,
                &format!("{prefix}.id"),
                "节目 id 不能为空",
            );
        } else if let Some(first) = ids.insert(p.id.clone(), idx) {
            r.error(
                "programs",
                pfile,
                &format!("{prefix}.id"),
                format!("节目 id 重复：{}（首次出现在第 {} 项）", p.id, first + 1),
            );
        }
        if p.title.trim().is_empty() {
            r.error(
                "programs",
                pfile,
                &format!("{prefix}.title"),
                format!("第 {} 个节目缺少标题", idx + 1),
            );
        }
        if !is_valid_media_type(p.media_type.trim()) {
            r.error(
                "programs",
                pfile,
                &format!("{prefix}.media_type"),
                format!(
                    "第 {} 个节目的 media_type 只能是 video / audio / none",
                    idx + 1
                ),
            );
        }
        let needs_media = p.media_type.trim() == "video" || p.media_type.trim() == "audio";
        if needs_media {
            if p.media_path.trim().is_empty() {
                r.error(
                    "programs",
                    pfile,
                    &format!("{prefix}.media_path"),
                    format!("第 {} 个节目缺少媒体文件路径", idx + 1),
                );
            } else if !is_safe_media_path(&p.media_path) {
                r.error(
                    "programs",
                    pfile,
                    &format!("{prefix}.media_path"),
                    format!(
                        "第 {} 个节目的媒体路径必须是相对部署根目录的 media/... 路径，禁止绝对路径或 ..",
                        idx + 1
                    ),
                );
            }
        } else if !p.media_path.trim().is_empty() && !is_safe_media_path(&p.media_path) {
            r.error(
                "programs",
                pfile,
                &format!("{prefix}.media_path"),
                format!(
                    "第 {} 个节目的媒体路径必须是相对部署根目录的 media/... 路径",
                    idx + 1
                ),
            );
        }
        if !p.cover_path.trim().is_empty() && !is_safe_media_path(&p.cover_path) {
            r.error(
                "programs",
                pfile,
                &format!("{prefix}.cover_path"),
                format!(
                    "第 {} 个节目的封面路径必须是相对部署根目录的 media/... 路径，禁止绝对路径或 ..",
                    idx + 1
                ),
            );
        }
        if p.slides.len() > 200 {
            r.error("programs", pfile, &format!("{prefix}.slides"), "单个放映项目的页数不能超过 200");
        }
        for (sidx, slide) in p.slides.iter().enumerate() {
            let sp = format!("{prefix}.slides[{sidx}]");
            if !SLIDE_LAYOUTS.contains(&slide.layout.as_str()) {
                r.error("programs", pfile, &format!("{sp}.layout"), format!("不支持的幻灯片版式：{}", slide.layout));
            }
            if !SLIDE_TRANSITIONS.contains(&slide.transition.as_str()) {
                r.error("programs", pfile, &format!("{sp}.transition"), format!("不支持的转场方式：{}", slide.transition));
            }
            if !slide.theme.is_empty() && !SLIDE_THEMES.contains(&slide.theme.as_str()) {
                r.warn("programs", pfile, &format!("{sp}.theme"), format!("未知主题 {}，将使用项目主题", slide.theme));
            }
            if slide.duration_sec > 3600 {
                r.error("programs", pfile, &format!("{sp}.duration_sec"), "单页自动换页时长不能超过 3600 秒");
            }
            if !is_valid_asset_src(&slide.bg_image) {
                r.error("programs", pfile, &format!("{sp}.bg_image"), "幻灯片背景图必须是 media/ 相对路径、https 地址或图片 Data URL");
            }
            if slide.elements.len() > 100 {
                r.error("programs", pfile, &format!("{sp}.elements"), "单页元素数量不能超过 100");
            }
            for (eidx, el) in slide.elements.iter().enumerate() {
                let ep = format!("{sp}.elements[{eidx}]");
                if !ELEMENT_KINDS.contains(&el.kind.as_str()) {
                    r.error("programs", pfile, &format!("{ep}.kind"), format!("不支持的元素类型：{}", el.kind));
                }
                for (name, val) in [("x", el.x), ("y", el.y), ("w", el.w), ("h", el.h)] {
                    if !val.is_finite() || !(if name == "w" || name == "h" { val > 0.0 && val <= 200.0 } else { val >= -60.0 && val <= 160.0 }) {
                        r.error("programs", pfile, &format!("{ep}.{name}"), format!("元素 {name} 坐标或尺寸超出范围：{val}"));
                    }
                }
                if !el.font_size.is_finite() || el.font_size < 8.0 || el.font_size > 300.0 {
                    r.error("programs", pfile, &format!("{ep}.font_size"), "字号必须在 8 到 300 之间");
                }
                if el.kind == "image" || el.kind == "video" || el.kind == "audio" {
                    if el.src.trim().is_empty() {
                        r.error("programs", pfile, &format!("{ep}.src"), format!("{} 元素缺少素材路径", el.kind));
                    } else if !is_valid_asset_src(&el.src) {
                        r.error("programs", pfile, &format!("{ep}.src"), "素材路径必须位于 media/ 内，或为允许的 URL / 图片 Data URL");
                    }
                } else if !el.src.trim().is_empty() && !is_valid_asset_src(&el.src) {
                    r.error("programs", pfile, &format!("{ep}.src"), "背景或装饰素材路径不安全");
                }
            }
        }
        if p.order > 0 {
            if let Some(first) = orders.insert(p.order, idx) {
                r.warn(
                    "programs",
                    pfile,
                    &format!("{prefix}.order"),
                    format!("节目排序值 {} 与第 {} 项重复", p.order, first + 1),
                );
            }
        }
    }
    r.finish()
}

pub fn merge_validation(mut a: ValidationReport, b: ValidationReport) -> ValidationReport {
    a.ok = a.ok && b.ok;
    a.errors.extend(b.errors);
    a.warnings.extend(b.warnings);
    a.details.extend(b.details);
    a
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfigPayload {
    pub settings: Settings,
    pub state: State,
    pub prizes: Vec<Prize>,
    pub words: WordsConfig,
    pub history: Vec<HistoryEntry>,
    pub blessings: Vec<Blessing>,
    pub roster: Vec<RosterMember>,
    #[serde(default)]
    pub programs: Vec<Program>,
    pub config_dir: String,
    #[serde(default)]
    pub revision: String,
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawResult {
    pub prize: Prize,
    pub entry: HistoryEntry,
    pub prizes: Vec<Prize>,
    pub history: Vec<HistoryEntry>,
    pub state: State,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawOutcome {
    pub prize: Prize,
    pub entry: HistoryEntry,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawBatchResult {
    pub batch_id: String,
    pub results: Vec<DrawOutcome>,
    pub requested: u32,
    pub drawn: u32,
    pub partial: bool,
    #[serde(default)]
    pub message: Option<String>,
    #[serde(default)]
    pub notices: Vec<String>,
    pub prizes: Vec<Prize>,
    pub history: Vec<HistoryEntry>,
    pub state: State,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UndoResult {
    pub record: HistoryEntry,
    pub prizes: Vec<Prize>,
    pub history: Vec<HistoryEntry>,
    pub state: State,
    pub stock_restored: bool,
    #[serde(default)]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemberDrawResult {
    pub member: RosterMember,
    pub roster: Vec<RosterMember>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupInfo {
    pub name: String,
    pub tag: String,
    pub created_at: String,
    pub size_bytes: u64,
    pub file_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ValidationIssue {
    pub severity: String,
    pub page: String,
    pub file: String,
    pub field: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ValidationReport {
    pub ok: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    #[serde(default)]
    pub details: Vec<ValidationIssue>,
}

struct ReportBuilder {
    errors: Vec<String>,
    warnings: Vec<String>,
    details: Vec<ValidationIssue>,
}

impl ReportBuilder {
    fn new() -> Self {
        Self {
            errors: Vec::new(),
            warnings: Vec::new(),
            details: Vec::new(),
        }
    }

    fn error(&mut self, page: &str, file: &str, field: &str, message: impl Into<String>) {
        let message = message.into();
        self.errors.push(message.clone());
        self.details.push(ValidationIssue {
            severity: "error".into(),
            page: page.into(),
            file: file.into(),
            field: field.into(),
            message,
        });
    }

    fn warn(&mut self, page: &str, file: &str, field: &str, message: impl Into<String>) {
        let message = message.into();
        self.warnings.push(message.clone());
        self.details.push(ValidationIssue {
            severity: "warning".into(),
            page: page.into(),
            file: file.into(),
            field: field.into(),
            message,
        });
    }

    fn finish(self) -> ValidationReport {
        ValidationReport {
            ok: self.errors.is_empty(),
            errors: self.errors,
            warnings: self.warnings,
            details: self.details,
        }
    }
}

pub fn normalize_loaded_prizes(prizes: &mut [Prize]) {
    for (idx, prize) in prizes.iter_mut().enumerate() {
        if prize.sort_order == 0 {
            prize.sort_order = (idx + 1) as u32;
        }
    }
}

pub fn is_valid_hex_color(color: &str) -> bool {
    let bytes = color.as_bytes();
    bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(|b| b.is_ascii_hexdigit())
}

pub fn normalize_color(color: Option<&str>) -> String {
    match color {
        Some(c) if is_valid_hex_color(c.trim()) => c.trim().to_ascii_lowercase(),
        _ => default_blessing_color(),
    }
}

pub fn validate_all(
    settings: &Settings,
    prizes: &[Prize],
    words: &WordsConfig,
    roster: &[RosterMember],
    history: &[HistoryEntry],
    blessings: &[Blessing],
) -> ValidationReport {
    let mut r = ReportBuilder::new();
    let sfile = "settings.json";

    if settings.schema_version != 2 {
        r.warn(
            "settings",
            sfile,
            "schema_version",
            "配置版本不是 2，已按兼容模式读取",
        );
    }
    if settings.event_title.trim().is_empty() {
        r.error("settings", sfile, "event_title", "活动标题不能为空");
    }
    if !settings.default_volume.is_finite() || !(0.0..=1.0).contains(&settings.default_volume) {
        r.error(
            "settings",
            sfile,
            "default_volume",
            "默认音量必须在 0 到 1 之间",
        );
    }
    if settings.admin_pin.chars().count() > 32 {
        r.warn(
            "settings",
            sfile,
            "admin_pin",
            "管理 PIN 超过 32 位，建议保持简短",
        );
    }

    let l = &settings.lottery;
    if l.ssr_pity_threshold < 1 {
        r.error(
            "lottery",
            sfile,
            "lottery.ssr_pity_threshold",
            "SSR 保底阈值必须大于等于 1",
        );
    }
    if l.ur_pity_threshold < l.ssr_pity_threshold {
        r.error(
            "lottery",
            sfile,
            "lottery.ur_pity_threshold",
            "UR 保底阈值必须大于等于 SSR 保底阈值",
        );
    }
    if !matches!(l.default_batch_size, 1 | 5 | 10) {
        r.error(
            "lottery",
            sfile,
            "lottery.default_batch_size",
            "默认连抽档位只能是 1、5 或 10",
        );
    }
    let mut seen_modes = HashSet::new();
    let mut valid_modes = 0usize;
    for (idx, mode) in l.enabled_modes.iter().enumerate() {
        if !is_valid_mode(mode) {
            r.error(
                "lottery",
                sfile,
                &format!("lottery.enabled_modes[{idx}]"),
                format!("未知抽奖玩法：{mode}"),
            );
        } else if !seen_modes.insert(mode.as_str()) {
            r.warn(
                "lottery",
                sfile,
                &format!("lottery.enabled_modes[{idx}]"),
                format!("抽奖玩法重复启用：{mode}"),
            );
        } else {
            valid_modes += 1;
        }
    }
    if valid_modes == 0 {
        r.error(
            "lottery",
            sfile,
            "lottery.enabled_modes",
            "至少需要启用 1 个抽奖玩法",
        );
    }
    if !l.enable_pity {
        r.warn(
            "lottery",
            sfile,
            "lottery.enable_pity",
            "保底机制当前已关闭",
        );
    }

    let g = &settings.games;
    if g.number_bomb_min >= g.number_bomb_max {
        r.error(
            "settings",
            sfile,
            "games.number_bomb_min",
            "数字雷最小值必须小于最大值",
        );
    }
    if g.bomb_pass_min_sec < 5 {
        r.error(
            "settings",
            sfile,
            "games.bomb_pass_min_sec",
            "击鼓传福最短时间不能少于 5 秒",
        );
    }
    if g.bomb_pass_min_sec >= g.bomb_pass_max_sec {
        r.error(
            "settings",
            sfile,
            "games.bomb_pass_max_sec",
            "击鼓传福最长时间必须大于最短时间",
        );
    }
    if g.charades_round_sec == 0 {
        r.error(
            "settings",
            sfile,
            "games.charades_round_sec",
            "你比我猜回合时长必须大于 0",
        );
    }
    if g.draw_guess_round_sec == 0 {
        r.error(
            "settings",
            sfile,
            "games.draw_guess_round_sec",
            "画笔接力时长必须大于 0",
        );
    }
    if g.idiom_turn_sec == 0 {
        r.error(
            "settings",
            sfile,
            "games.idiom_turn_sec",
            "成语飞花令回合时长必须大于 0",
        );
    }
    let llm = &settings.llm;
    if llm.enabled {
        if !llm.base_url.trim().starts_with("https://") && !llm.base_url.trim().starts_with("http://") {
            r.error("settings", sfile, "llm.base_url", "LLM 接口地址必须以 http:// 或 https:// 开头");
        }
        if llm.api_key.trim().is_empty() {
            r.error("settings", sfile, "llm.api_key", "启用 LLM 后请填写 API Key");
        }
        if llm.model.trim().is_empty() {
            r.error("settings", sfile, "llm.model", "启用 LLM 后请填写模型名称");
        }
    }
    if llm.enabled {
        if !(llm.asr_url.trim().starts_with("https://") || llm.asr_url.trim().starts_with("http://")) {
            r.error("settings", sfile, "llm.asr_url", "ASR 语音识别接口地址必须以 http:// 或 https:// 开头");
        }
        if llm.asr_model.trim().len() > 128 {
            r.error("settings", sfile, "llm.asr_model", "ASR 模型名称过长");
        }
        if llm.asr_key.trim().is_empty() && llm.api_key.trim().is_empty() {
            r.error("settings", sfile, "llm.asr_key", "请填写 ASR 密钥（或填写上方 API Key 供其复用）");
        }
    }
    if !(5..=120).contains(&llm.timeout_sec) {
        r.error("settings", sfile, "llm.timeout_sec", "LLM 超时时间必须在 5 到 120 秒之间");
    }
    if !llm.temperature.is_finite() || !(0.0..=2.0).contains(&llm.temperature) {
        r.error("settings", sfile, "llm.temperature", "LLM temperature 必须在 0 到 2 之间");
    }
    for (idx, song) in settings.lyric_turn_songs.iter().enumerate() {
        let sp = format!("lyric_turn_songs[{idx}]");
        if song.title.trim().is_empty() {
            r.error("settings", sfile, &format!("{sp}.title"), "歌词转身歌曲名称不能为空");
        }
        let audio = song.audio_path.trim();
        if !audio.is_empty() && !is_safe_media_path(audio) && !audio.starts_with("https://") && !audio.starts_with("data:audio/") && !audio.starts_with("blob:") {
            r.error("settings", sfile, &format!("{sp}.audio_path"), "歌曲音频路径必须是 media/... 相对路径或 https:// 链接");
        }
        if song.triggers.is_empty() {
            r.warn("settings", sfile, &format!("{sp}.triggers"), format!("歌曲《{}》尚未添加触发字眼", song.title));
        }
        let mut words_seen = HashSet::new();
        for (tidx, tr) in song.triggers.iter().enumerate() {
            let tp = format!("{sp}.triggers[{tidx}]");
            if tr.word.trim().is_empty() {
                r.error("settings", sfile, &format!("{tp}.word"), "触发字眼不能为空");
            } else if !words_seen.insert(tr.word.trim().to_string()) {
                r.warn("settings", sfile, &format!("{tp}.word"), format!("触发字眼重复：{}", tr.word));
            }
            if !tr.time_sec.is_finite() || tr.time_sec < -1.0 || tr.time_sec > 86400.0 {
                r.error("settings", sfile, &format!("{tp}.time_sec"), "触发时间点须为 -1（不定时）或 0~86400 秒");
            }
        }
    }

    let pfile = "prizes.json";
    if prizes.is_empty() {
        r.warn("prizes", pfile, "prizes", "奖品池为空，抽奖暂时无法进行");
    }
    let mut ids = HashMap::new();
    let mut orders: HashMap<u32, usize> = HashMap::new();
    let mut drawable = 0usize;
    for (idx, p) in prizes.iter().enumerate() {
        let prefix = format!("prizes[{idx}]");
        if p.id.trim().is_empty() {
            r.error("prizes", pfile, &format!("{prefix}.id"), "奖品 id 不能为空");
        } else if let Some(first) = ids.insert(p.id.clone(), idx) {
            r.error(
                "prizes",
                pfile,
                &format!("{prefix}.id"),
                format!("奖品 id 重复：{}（首次出现在第 {} 项）", p.id, first + 1),
            );
        }
        if p.name.trim().is_empty() {
            r.error(
                "prizes",
                pfile,
                &format!("{prefix}.name"),
                "奖品名称不能为空",
            );
        }
        if p.is_drawable() {
            drawable += 1;
        }
        if p.sort_order > 0 {
            if let Some(first) = orders.insert(p.sort_order, idx) {
                r.warn(
                    "prizes",
                    pfile,
                    &format!("{prefix}.sort_order"),
                    format!("排序值 {} 与第 {} 项重复", p.sort_order, first + 1),
                );
            }
        }
    }
    if !prizes.is_empty() && drawable == 0 {
        r.warn(
            "prizes",
            pfile,
            "prizes",
            "当前没有“启用 + 有库存 + 权重大于 0”的奖品，抽奖会提示奖池已抽空",
        );
    }

    let wfile = "words.json";
    let plain_fields: [(&str, &Vec<String>, usize); 5] = [
        ("draw_guess", &words.draw_guess, 12),
        ("bomb_pass", &words.bomb_pass, 10),
        ("charades", &words.charades, 12),
        ("idiom_chain", &words.idiom_chain, 24),
        ("blessings_presets", &words.blessings_presets, 20),
    ];
    for (field, items, warn_under) in plain_fields {
        for (idx, item) in items.iter().enumerate() {
            if item.trim().is_empty() {
                r.error(
                    "words",
                    wfile,
                    &format!("{field}[{idx}]"),
                    format!("{field} 第 {} 条为空", idx + 1),
                );
            }
        }
        if items.len() < warn_under {
            r.warn(
                "words",
                wfile,
                field,
                format!(
                    "{field} 当前 {} 条，建议至少准备 {warn_under} 条",
                    items.len()
                ),
            );
        }
    }
    if words.quiz.len() < 10 {
        r.warn(
            "words",
            wfile,
            "quiz",
            format!("quiz 当前 {} 条，建议至少准备 10 条", words.quiz.len()),
        );
    }
    for (idx, item) in words.quiz.iter().enumerate() {
        if item.question.trim().is_empty() || item.answer.trim().is_empty() {
            r.error(
                "words",
                wfile,
                &format!("quiz[{idx}]"),
                format!("quiz 第 {} 条缺题目或答案", idx + 1),
            );
        }
    }
    if words.emoji_guess.len() < 12 {
        r.warn(
            "words",
            wfile,
            "emoji_guess",
            format!(
                "emoji_guess 当前 {} 条，建议至少准备 12 条",
                words.emoji_guess.len()
            ),
        );
    }
    for (idx, item) in words.emoji_guess.iter().enumerate() {
        if item.clue.trim().is_empty() || item.answer.trim().is_empty() {
            r.error(
                "words",
                wfile,
                &format!("emoji_guess[{idx}]"),
                format!("emoji_guess 第 {} 条缺线索或答案", idx + 1),
            );
        }
    }
    if words.would_you_rather.len() < 10 {
        r.warn(
            "words",
            wfile,
            "would_you_rather",
            format!(
                "would_you_rather 当前 {} 条，建议至少准备 10 条",
                words.would_you_rather.len()
            ),
        );
    }
    for (idx, item) in words.would_you_rather.iter().enumerate() {
        if item.option_a.trim().is_empty() || item.option_b.trim().is_empty() {
            r.error(
                "words",
                wfile,
                &format!("would_you_rather[{idx}]"),
                format!("would_you_rather 第 {} 条缺 A 或 B 选项", idx + 1),
            );
        }
    }

    let rfile = "roster.json";
    let mut roster_ids = HashSet::new();
    let mut names: HashMap<&str, usize> = HashMap::new();
    for (idx, m) in roster.iter().enumerate() {
        if m.id.trim().is_empty() {
            r.error(
                "roster",
                rfile,
                &format!("roster[{idx}].id"),
                format!("名单第 {} 项 id 为空", idx + 1),
            );
        } else if !roster_ids.insert(m.id.as_str()) {
            r.error(
                "roster",
                rfile,
                &format!("roster[{idx}].id"),
                format!("名单 id 重复：{}", m.id),
            );
        }
        if m.name.trim().is_empty() {
            r.error(
                "roster",
                rfile,
                &format!("roster[{idx}].name"),
                format!("名单第 {} 项姓名为空", idx + 1),
            );
        } else {
            let trimmed = m.name.trim();
            if let Some(first) = names.insert(trimmed, idx) {
                r.warn(
                    "roster",
                    rfile,
                    &format!("roster[{idx}].name"),
                    format!(
                        "姓名“{trimmed}”与第 {} 项重复，请确认是否为同名同学",
                        first + 1
                    ),
                );
            }
        }
    }

    let hfile = "history.json";
    let mut record_ids = HashSet::new();
    for (idx, h) in history.iter().enumerate() {
        if !h.record_id.is_empty() && !record_ids.insert(h.record_id.as_str()) {
            r.warn(
                "history",
                hfile,
                &format!("history[{idx}].record_id"),
                "中奖记录 ID 重复",
            );
        }
    }

    let bfile = "blessings.json";
    for (idx, b) in blessings.iter().enumerate() {
        if b.author.trim().is_empty() {
            r.warn(
                "blessings",
                bfile,
                &format!("blessings[{idx}].author"),
                format!("祈愿第 {} 条缺作者", idx + 1),
            );
        }
        if b.content.trim().is_empty() {
            r.error(
                "blessings",
                bfile,
                &format!("blessings[{idx}].content"),
                format!("祈愿第 {} 条内容为空", idx + 1),
            );
        }
        if !is_valid_hex_color(&b.color) {
            r.warn(
                "blessings",
                bfile,
                &format!("blessings[{idx}].color"),
                format!("祈愿第 {} 条颜色不是 #RRGGBB，将回退红色", idx + 1),
            );
        }
    }

    r.finish()
}
