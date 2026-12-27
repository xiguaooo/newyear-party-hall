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

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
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
        }
    }
}

pub fn normalize_loaded_programs(programs: &mut [Program]) {
    for (idx, program) in programs.iter_mut().enumerate() {
        if program.order == 0 {
            program.order = (idx + 1) as u32;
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
    if g.idiom_turn_sec == 0 {
        r.error(
            "settings",
            sfile,
            "games.idiom_turn_sec",
            "成语飞花令回合时长必须大于 0",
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
