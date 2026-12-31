use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use chrono::Local;
use fs2::FileExt;
use rand::Rng;
use serde::de::DeserializeOwned;
use serde::Serialize;

use crate::defaults;
use crate::models::*;

const LOCK_FILE: &str = ".party-config.lock";
const REVISION_FILE: &str = ".revision";
static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

struct Session {
    dir: PathBuf,
    pointer_path: Option<PathBuf>,
}

/// Serializes every config operation inside one process and keeps the active
/// config directory in one place. Each operation also holds an OS file lock.
pub struct ConfigLock {
    inner: Mutex<Session>,
}

impl ConfigLock {
    pub fn at(dir: impl Into<PathBuf>) -> Self {
        Self {
            inner: Mutex::new(Session {
                dir: absolutize(&dir.into()),
                pointer_path: None,
            }),
        }
    }

    pub fn new(default_dir: PathBuf, pointer_path: Option<PathBuf>) -> Self {
        let dir = resolve_startup_dir(&default_dir, pointer_path.as_deref());
        Self {
            inner: Mutex::new(Session { dir, pointer_path }),
        }
    }

    pub fn run<T>(&self, f: impl FnOnce(&Path) -> Result<T, String>) -> Result<T, String> {
        let session = self.lock_session()?;
        let _file_lock = acquire_file_lock(&session.dir)?;
        f(&session.dir)
    }

    pub fn current_dir(&self) -> Result<PathBuf, String> {
        Ok(self.lock_session()?.dir.clone())
    }

    pub fn set_dir(&self, raw: &str) -> Result<AppConfigPayload, String> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err("配置目录路径不能为空".into());
        }
        let mut session = self.lock_session()?;
        let candidate = absolutize(Path::new(trimmed));
        fs::create_dir_all(&candidate)
            .map_err(|e| format!("创建配置目录失败 ({}): {e}", candidate.display()))?;
        let candidate = fs::canonicalize(&candidate).unwrap_or(candidate);
        let _file_lock = acquire_file_lock(&candidate)?;
        ensure_config_files(&candidate)?;
        if let Some(pointer) = &session.pointer_path {
            if let Some(parent) = pointer.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("创建配置指针目录失败 ({}): {e}", parent.display()))?;
            }
            write_bytes_atomic(pointer, candidate.to_string_lossy().as_bytes())
                .map_err(|e| format!("保存配置目录指针失败: {e}"))?;
        }
        session.dir = candidate;
        let payload = load_config_in_dir(&session.dir)?;
        Ok(payload)
    }

    fn lock_session(&self) -> Result<std::sync::MutexGuard<'_, Session>, String> {
        self.inner
            .lock()
            .map_err(|_| "配置锁异常，请重启软件".to_string())
    }
}

pub fn absolutize(path: &Path) -> PathBuf {
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join(path))
            .unwrap_or_else(|_| path.to_path_buf())
    }
}

pub fn resolve_default_config_dir() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            return parent.join("config");
        }
    }
    std::env::current_dir()
        .map(|cwd| cwd.join("config"))
        .unwrap_or_else(|_| PathBuf::from("config"))
}

pub const PORTABLE_CONFIG_MARKER: &str = ".portable-config";

fn resolve_startup_dir(default_dir: &Path, pointer_path: Option<&Path>) -> PathBuf {
    if let Ok(env_dir) = std::env::var("NEWYEAR_PARTY_CONFIG_DIR") {
        let trimmed = env_dir.trim();
        if !trimmed.is_empty() {
            return absolutize(Path::new(trimmed));
        }
    }
    // Portable USB bundles carry a marker next to their config JSON files so a
    // config-tool pointer saved on another computer can never hijack the bundle.
    if default_dir.join(PORTABLE_CONFIG_MARKER).is_file() {
        return absolutize(default_dir);
    }
    if let Some(pointer) = pointer_path {
        if let Ok(raw) = fs::read_to_string(pointer) {
            let trimmed = raw.trim();
            if !trimmed.is_empty() {
                let pointed = absolutize(Path::new(trimmed));
                if pointed.is_dir() {
                    return pointed;
                }
            }
        }
    }
    absolutize(default_dir)
}

fn acquire_file_lock(dir: &Path) -> Result<File, String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("创建 config 目录失败 ({}): {e}", dir.display()))?;
    let lock_path = dir.join(LOCK_FILE);
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(&lock_path)
        .map_err(|e| format!("打开配置锁文件失败 ({}): {e}", lock_path.display()))?;
    let started = Instant::now();
    loop {
        match file.try_lock_exclusive() {
            Ok(()) => return Ok(file),
            Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                if started.elapsed() >= Duration::from_secs(4) {
                    return Err("配置目录正被另一个窗口写入，请稍后重试".into());
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(err) => return Err(format!("锁定配置目录失败: {err}")),
        }
    }
}

fn display_name(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.display().to_string())
}

/// Reads JSON after stripping a UTF-8 BOM, which Windows Notepad often adds.
pub fn read_json_file<T: DeserializeOwned>(path: &Path) -> Result<T, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("读取配置文件失败 ({}): {e}", display_name(path)))?;
    let trimmed = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
    serde_json::from_str(trimmed).map_err(|e| {
        format!(
            "JSON 格式有误 ({}): {e}，请检查逗号、引号或括号是否闭合",
            display_name(path)
        )
    })
}

pub fn serialize_pretty<T: Serialize>(value: &T) -> Result<Vec<u8>, String> {
    let mut json =
        serde_json::to_string_pretty(value).map_err(|e| format!("序列化配置失败: {e}"))?;
    json.push('\n');
    Ok(json.into_bytes())
}

fn temp_path_for(path: &Path) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let mut name = path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(format!(".{}.{}.{}.tmp", std::process::id(), nanos, seq));
    path.with_file_name(name)
}

fn stage_bytes(path: &Path, bytes: &[u8]) -> Result<PathBuf, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("创建目录失败 ({}): {e}", parent.display()))?;
    }
    let tmp = temp_path_for(path);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp)
        .map_err(|e| format!("创建临时文件失败 ({}): {e}", tmp.display()))?;
    if let Err(e) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("写入临时文件失败 ({}): {e}", tmp.display()));
    }
    Ok(tmp)
}

fn commit_staged(staged: Vec<(PathBuf, PathBuf, Vec<u8>)>) -> Result<(), String> {
    for (tmp, target, bytes) in staged {
        if fs::rename(&tmp, &target).is_err() {
            fs::write(&target, &bytes)
                .map_err(|e| format!("保存配置文件失败 ({}): {e}", target.display()))?;
            let _ = fs::remove_file(&tmp);
        }
    }
    Ok(())
}

/// Atomic write without touching the config revision (pointer, exports, etc.).
pub fn write_bytes_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = stage_bytes(path, bytes)?;
    let staged = vec![(tmp, path.to_path_buf(), bytes.to_vec())];
    commit_staged(staged)
}

pub fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let bytes = serialize_pretty(value)?;
    write_bytes_atomic(path, &bytes)
}

/// Stages every file first, then renames each into place, then bumps revision.
pub fn commit_files(dir: &Path, files: Vec<(&str, Vec<u8>)>) -> Result<(), String> {
    if files.is_empty() {
        return Ok(());
    }
    let mut staged = Vec::with_capacity(files.len());
    for (name, bytes) in files {
        let target = dir.join(name);
        match stage_bytes(&target, &bytes) {
            Ok(tmp) => staged.push((tmp, target, bytes)),
            Err(err) => {
                for (tmp, _, _) in &staged {
                    let _ = fs::remove_file(tmp);
                }
                return Err(err);
            }
        }
    }
    commit_staged(staged)?;
    touch_revision(dir)
}

pub fn revision(dir: &Path) -> String {
    fs::read_to_string(dir.join(REVISION_FILE))
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

pub fn touch_revision(dir: &Path) -> Result<(), String> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let value = format!("{nanos}-{}-{seq}", std::process::id());
    write_bytes_atomic(&dir.join(REVISION_FILE), value.as_bytes())
}

pub fn config_signature(dir: &Path) -> Result<String, String> {
    let mut parts = Vec::with_capacity(CONFIG_FILES.len() + 1);
    parts.push(format!("rev={}", revision(dir)));
    for name in CONFIG_FILES {
        let path = dir.join(name);
        match fs::metadata(&path) {
            Ok(meta) => {
                let modified = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_nanos())
                    .unwrap_or(0);
                parts.push(format!("{name}:{}:{modified}", meta.len()));
            }
            Err(_) => parts.push(format!("{name}:missing")),
        }
    }
    Ok(parts.join("|"))
}

pub fn ensure_config_files(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("创建 config 目录失败 ({}): {e}", dir.display()))?;
    let mut missing: Vec<(&str, Vec<u8>)> = Vec::new();
    if !dir.join("settings.json").exists() {
        missing.push(("settings.json", serialize_pretty(&defaults::settings())?));
    }
    if !dir.join("state.json").exists() {
        missing.push(("state.json", serialize_pretty(&defaults::state())?));
    }
    if !dir.join("prizes.json").exists() {
        missing.push(("prizes.json", serialize_pretty(&defaults::prizes())?));
    }
    if !dir.join("words.json").exists() {
        missing.push(("words.json", serialize_pretty(&defaults::words())?));
    }
    if !dir.join("history.json").exists() {
        missing.push((
            "history.json",
            serialize_pretty(&Vec::<HistoryEntry>::new())?,
        ));
    }
    if !dir.join("blessings.json").exists() {
        missing.push(("blessings.json", serialize_pretty(&Vec::<Blessing>::new())?));
    }
    if !dir.join("roster.json").exists() {
        missing.push((
            "roster.json",
            serialize_pretty(&Vec::<RosterMember>::new())?,
        ));
    }
    if !dir.join("programs.json").exists() {
        missing.push(("programs.json", serialize_pretty(&defaults::programs())?));
    }
    commit_files(dir, missing)
}

#[derive(Debug, Clone)]
pub struct StoredFiles {
    pub settings: Settings,
    pub state: State,
    pub prizes: Vec<Prize>,
    pub words: WordsConfig,
    pub history: Vec<HistoryEntry>,
    pub blessings: Vec<Blessing>,
    pub roster: Vec<RosterMember>,
    pub programs: Vec<Program>,
}

fn read_programs_file(dir: &Path) -> Result<Vec<Program>, String> {
    let path = dir.join("programs.json");
    if !path.exists() {
        return Ok(Vec::new());
    }
    let mut programs: Vec<Program> = read_json_file(&path)?;
    normalize_loaded_programs(&mut programs);
    Ok(programs)
}

pub fn read_stored(dir: &Path) -> Result<StoredFiles, String> {
    let mut prizes: Vec<Prize> = read_json_file(&dir.join("prizes.json"))?;
    normalize_loaded_prizes(&mut prizes);
    Ok(StoredFiles {
        settings: read_json_file(&dir.join("settings.json"))?,
        state: read_json_file(&dir.join("state.json"))?,
        prizes,
        words: read_json_file(&dir.join("words.json"))?,
        history: read_json_file(&dir.join("history.json"))?,
        blessings: read_json_file(&dir.join("blessings.json"))?,
        roster: read_json_file(&dir.join("roster.json"))?,
        programs: read_programs_file(dir)?,
    })
}

pub fn full_validation(stored: &StoredFiles) -> ValidationReport {
    let base = validate_all(
        &stored.settings,
        &stored.prizes,
        &stored.words,
        &stored.roster,
        &stored.history,
        &stored.blessings,
    );
    merge_validation(base, validate_programs(&stored.programs))
}

fn payload_from(dir: &Path, stored: StoredFiles) -> AppConfigPayload {
    let report = full_validation(&stored);
    let mut warnings = Vec::new();
    warnings.extend(report.errors.iter().cloned());
    warnings.extend(report.warnings.iter().cloned());
    AppConfigPayload {
        settings: stored.settings,
        state: stored.state,
        prizes: stored.prizes,
        words: stored.words,
        history: stored.history,
        blessings: stored.blessings,
        roster: stored.roster,
        programs: stored.programs,
        config_dir: fs::canonicalize(dir)
            .unwrap_or_else(|_| dir.to_path_buf())
            .to_string_lossy()
            .into_owned(),
        revision: revision(dir),
        warnings,
    }
}

pub fn load_config_in_dir(dir: &Path) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    let stored = read_stored(dir)?;
    Ok(payload_from(dir, stored))
}

pub fn validate_config_in_dir(dir: &Path) -> ValidationReport {
    if let Err(err) = ensure_config_files(dir) {
        return ValidationReport {
            ok: false,
            errors: vec![err.clone()],
            warnings: Vec::new(),
            details: vec![ValidationIssue {
                severity: "error".into(),
                page: "overview".into(),
                file: "config".into(),
                field: "directory".into(),
                message: err,
            }],
        };
    }
    match read_stored(dir) {
        Ok(stored) => full_validation(&stored),
        Err(err) => ValidationReport {
            ok: false,
            errors: vec![err.clone()],
            warnings: Vec::new(),
            details: vec![ValidationIssue {
                severity: "error".into(),
                page: "overview".into(),
                file: "config".into(),
                field: "json".into(),
                message: err,
            }],
        },
    }
}

fn errors_for(report: &ValidationReport, pages: &[&str]) -> Vec<String> {
    let mut errors: Vec<String> = report
        .details
        .iter()
        .filter(|i| i.severity == "error" && pages.contains(&i.page.as_str()))
        .map(|i| i.message.clone())
        .collect();
    errors.dedup();
    errors
}

fn reject_errors(errors: Vec<String>) -> Result<(), String> {
    if errors.is_empty() {
        Ok(())
    } else {
        Err(format!("配置校验失败：\n- {}", errors.join("\n- ")))
    }
}

pub fn save_settings_in_dir(
    dir: &Path,
    mut settings: Settings,
) -> Result<AppConfigPayload, String> {
    settings.schema_version = 2;
    let stored = {
        ensure_config_files(dir)?;
        read_stored(dir)?
    };
    let report = validate_all(
        &settings,
        &stored.prizes,
        &stored.words,
        &stored.roster,
        &stored.history,
        &stored.blessings,
    );
    reject_errors(errors_for(&report, &["settings", "lottery"]))?;
    let bytes = serialize_pretty(&settings)?;
    commit_files(dir, vec![("settings.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn save_prizes_in_dir(dir: &Path, mut prizes: Vec<Prize>) -> Result<AppConfigPayload, String> {
    normalize_loaded_prizes(&mut prizes);
    let stored = {
        ensure_config_files(dir)?;
        read_stored(dir)?
    };
    let report = validate_all(
        &stored.settings,
        &prizes,
        &stored.words,
        &stored.roster,
        &stored.history,
        &stored.blessings,
    );
    reject_errors(errors_for(&report, &["prizes"]))?;
    let bytes = serialize_pretty(&prizes)?;
    commit_files(dir, vec![("prizes.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn save_words_in_dir(dir: &Path, words: WordsConfig) -> Result<AppConfigPayload, String> {
    let stored = {
        ensure_config_files(dir)?;
        read_stored(dir)?
    };
    let report = validate_all(
        &stored.settings,
        &stored.prizes,
        &words,
        &stored.roster,
        &stored.history,
        &stored.blessings,
    );
    reject_errors(errors_for(&report, &["words"]))?;
    let bytes = serialize_pretty(&words)?;
    commit_files(dir, vec![("words.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn save_roster_in_dir(
    dir: &Path,
    roster: Vec<RosterMember>,
) -> Result<AppConfigPayload, String> {
    let stored = {
        ensure_config_files(dir)?;
        read_stored(dir)?
    };
    let report = validate_all(
        &stored.settings,
        &stored.prizes,
        &stored.words,
        &roster,
        &stored.history,
        &stored.blessings,
    );
    reject_errors(errors_for(&report, &["roster"]))?;
    let bytes = serialize_pretty(&roster)?;
    commit_files(dir, vec![("roster.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn save_programs_in_dir(dir: &Path, mut programs: Vec<Program>) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    normalize_loaded_programs(&mut programs);
    let report = validate_programs(&programs);
    reject_errors(errors_for(&report, &["programs"]))?;
    let bytes = serialize_pretty(&programs)?;
    commit_files(dir, vec![("programs.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn restock_prizes_in_dir(dir: &Path) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    let mut stored = read_stored(dir)?;
    for prize in &mut stored.prizes {
        prize.stock = prize.initial_stock;
    }
    let bytes = serialize_pretty(&stored.prizes)?;
    commit_files(dir, vec![("prizes.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn reset_pity_state_in_dir(dir: &Path) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    let mut stored = read_stored(dir)?;
    stored.state.pity_since_ssr = 0;
    stored.state.pity_since_ur = 0;
    let bytes = serialize_pretty(&stored.state)?;
    commit_files(dir, vec![("state.json", bytes)])?;
    load_config_in_dir(dir)
}

pub fn now_timestamp() -> String {
    Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

fn next_prefixed_id(existing: &[String], prefix: &str) -> String {
    let mut max = 0u32;
    for id in existing {
        if let Some(rest) = id.strip_prefix(prefix) {
            if let Ok(n) = rest.parse::<u32>() {
                max = max.max(n);
            }
        }
    }
    format!("{prefix}{:03}", max + 1)
}

pub fn add_blessing_in_dir(
    dir: &Path,
    author: &str,
    content: &str,
    keyword: &str,
    color: Option<&str>,
    approved: bool,
) -> Result<Vec<Blessing>, String> {
    ensure_config_files(dir)?;
    let content = content.trim();
    if content.is_empty() {
        return Err("祝福内容不能为空".into());
    }
    let mut stored = read_stored(dir)?;
    let stamp = Local::now().format("%Y%m%d%H%M%S").to_string();
    let existing_ids: Vec<String> = stored.blessings.iter().map(|b| b.id.clone()).collect();
    let id = next_prefixed_id(&existing_ids, &format!("bl_{stamp}_"));
    let author = if author.trim().is_empty() {
        "匿名同学"
    } else {
        author.trim()
    };
    let keyword = if keyword.trim().is_empty() {
        "如愿"
    } else {
        keyword.trim()
    };
    stored.blessings.push(Blessing {
        id,
        author: author.to_string(),
        content: content.to_string(),
        keyword: keyword.to_string(),
        color: normalize_color(color),
        timestamp: now_timestamp(),
        approved,
    });
    let bytes = serialize_pretty(&stored.blessings)?;
    commit_files(dir, vec![("blessings.json", bytes)])?;
    Ok(stored.blessings)
}

pub fn toggle_blessing_approved_in_dir(
    dir: &Path,
    id: &str,
    approved: bool,
) -> Result<Vec<Blessing>, String> {
    ensure_config_files(dir)?;
    let mut stored = read_stored(dir)?;
    let item = stored
        .blessings
        .iter_mut()
        .find(|b| b.id == id)
        .ok_or_else(|| format!("未找到祈愿：{id}"))?;
    item.approved = approved;
    let bytes = serialize_pretty(&stored.blessings)?;
    commit_files(dir, vec![("blessings.json", bytes)])?;
    Ok(stored.blessings)
}

pub fn delete_blessing_in_dir(dir: &Path, id: &str) -> Result<Vec<Blessing>, String> {
    ensure_config_files(dir)?;
    let mut stored = read_stored(dir)?;
    let before = stored.blessings.len();
    stored.blessings.retain(|b| b.id != id);
    if stored.blessings.len() == before {
        return Err(format!("未找到祈愿：{id}"));
    }
    let bytes = serialize_pretty(&stored.blessings)?;
    commit_files(dir, vec![("blessings.json", bytes)])?;
    Ok(stored.blessings)
}

pub fn clear_blessings_in_dir(dir: &Path) -> Result<Vec<Blessing>, String> {
    ensure_config_files(dir)?;
    let empty: Vec<Blessing> = Vec::new();
    let bytes = serialize_pretty(&empty)?;
    commit_files(dir, vec![("blessings.json", bytes)])?;
    Ok(empty)
}

pub fn open_in_file_manager(dir: &Path) -> Result<(), String> {
    let path = fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    let mut command = if cfg!(target_os = "windows") {
        let mut c = Command::new("explorer");
        c.arg(&path);
        c
    } else if cfg!(target_os = "macos") {
        let mut c = Command::new("open");
        c.arg(&path);
        c
    } else {
        let mut c = Command::new("xdg-open");
        c.arg(&path);
        c
    };
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("打开配置目录失败 ({}): {e}", path.display()))
}

pub fn pick_random_member_in_dir(
    dir: &Path,
    group: Option<&str>,
    exclude_won: bool,
) -> Result<MemberDrawResult, String> {
    ensure_config_files(dir)?;
    let mut stored = read_stored(dir)?;
    let group_filter = group.map(str::trim).filter(|g| !g.is_empty());
    let candidates: Vec<usize> = stored
        .roster
        .iter()
        .enumerate()
        .filter(|(_, m)| {
            !m.excluded
                && group_filter.map(|g| m.group == g).unwrap_or(true)
                && (!exclude_won || m.won_count == 0)
        })
        .map(|(idx, _)| idx)
        .collect();
    if candidates.is_empty() {
        return Err(if exclude_won {
            "当前筛选条件下没有尚未中奖且未排除的同学".into()
        } else {
            "当前筛选条件下没有可抽取的同学，请先在配置端导入名单".into()
        });
    }
    let chosen = candidates[rand::thread_rng().gen_range(0..candidates.len())];
    stored.roster[chosen].won_count = stored.roster[chosen].won_count.saturating_add(1);
    let member = stored.roster[chosen].clone();
    let bytes = serialize_pretty(&stored.roster)?;
    commit_files(dir, vec![("roster.json", bytes)])?;
    Ok(MemberDrawResult {
        member,
        roster: stored.roster,
    })
}

#[cfg(test)]
mod portable_pointer_tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_root(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("party-{tag}-{}-{stamp}", std::process::id()))
    }

    #[test]
    fn portable_marker_beats_saved_pointer_and_stale_pointer_is_ignored() {
        let root = temp_root("portable");
        let bundle_cfg = root.join("usb").join("config");
        let other_cfg = root.join("other-config");
        fs::create_dir_all(&bundle_cfg).unwrap();
        fs::create_dir_all(&other_cfg).unwrap();
        let pointer = root.join("target.json");
        fs::write(&pointer, other_cfg.to_string_lossy().as_bytes()).unwrap();

        assert_eq!(resolve_startup_dir(&bundle_cfg, Some(&pointer)), absolutize(&other_cfg));

        fs::write(bundle_cfg.join(PORTABLE_CONFIG_MARKER), b"portable").unwrap();
        assert_eq!(resolve_startup_dir(&bundle_cfg, Some(&pointer)), absolutize(&bundle_cfg));

        fs::remove_file(bundle_cfg.join(PORTABLE_CONFIG_MARKER)).unwrap();
        fs::write(&pointer, root.join("missing-drive").to_string_lossy().as_bytes()).unwrap();
        assert_eq!(resolve_startup_dir(&bundle_cfg, Some(&pointer)), absolutize(&bundle_cfg));

        let _ = fs::remove_dir_all(&root);
    }
}
