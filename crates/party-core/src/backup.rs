use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::{Local, NaiveDateTime};
use serde::{Deserialize, Serialize};

use crate::models::*;
use crate::storage::{
    commit_files, ensure_config_files, full_validation, load_config_in_dir, read_stored,
    serialize_pretty, write_bytes_atomic, write_json_atomic, StoredFiles,
};

const MANIFEST_FILE: &str = "_backup.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BackupManifest {
    tag: String,
    created_at: String,
}

fn backups_dir(dir: &Path) -> PathBuf {
    dir.join("backups")
}

pub fn sanitize_tag(tag: &str) -> String {
    let cleaned: String = tag
        .trim()
        .chars()
        .filter_map(|c| {
            if c.is_alphanumeric() || c == '_' || c == '-' {
                Some(c)
            } else if c.is_whitespace() {
                Some('_')
            } else {
                None
            }
        })
        .take(32)
        .collect();
    let cleaned = cleaned.trim_matches('_').to_string();
    if cleaned.is_empty() {
        "manual".into()
    } else {
        cleaned
    }
}

fn unique_snapshot_path(backups: &Path, stamp: &str, tag: &str) -> PathBuf {
    let base = format!("{stamp}_{tag}");
    let mut candidate = backups.join(&base);
    let mut seq = 2u32;
    while candidate.exists() {
        candidate = backups.join(format!("{base}_{seq}"));
        seq += 1;
    }
    candidate
}

fn parse_snapshot_meta(name: &str, dir: &Path) -> (String, String) {
    let manifest: Option<BackupManifest> = fs::read_to_string(dir.join(MANIFEST_FILE))
        .ok()
        .and_then(|raw| {
            let trimmed = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
            serde_json::from_str(trimmed).ok()
        });
    if let Some(m) = manifest {
        return (m.tag, m.created_at);
    }
    let mut tag = "manual".to_string();
    let mut created = name.to_string();
    if name.len() > 16 && name.is_char_boundary(15) {
        let (stamp, rest) = name.split_at(15);
        if rest.starts_with('_') {
            tag = rest.trim_start_matches('_').to_string();
            if let Ok(dt) = NaiveDateTime::parse_from_str(stamp, "%Y%m%d_%H%M%S") {
                created = dt.format("%Y-%m-%d %H:%M:%S").to_string();
            }
        }
    }
    (tag, created)
}

fn is_snapshot_dir(dir: &Path) -> bool {
    dir.join("settings.json").is_file() && dir.join("prizes.json").is_file()
}

fn snapshot_size(dir: &Path) -> (u64, u32) {
    let mut size = 0u64;
    let mut count = 0u32;
    for name in CONFIG_FILES {
        if let Ok(meta) = fs::metadata(dir.join(name)) {
            if meta.is_file() {
                size = size.saturating_add(meta.len());
                count += 1;
            }
        }
    }
    (size, count)
}

/// Must be called while ConfigLock holds both the process mutex and file lock.
fn create_backup_locked(dir: &Path, tag: &str) -> Result<BackupInfo, String> {
    ensure_config_files(dir)?;
    let backups = backups_dir(dir);
    fs::create_dir_all(&backups)
        .map_err(|e| format!("创建备份目录失败 ({}): {e}", backups.display()))?;
    let tag = sanitize_tag(tag);
    let now = Local::now();
    let stamp = now.format("%Y%m%d_%H%M%S").to_string();
    let created_at = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let target = unique_snapshot_path(&backups, &stamp, &tag);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = backups.join(format!(".tmp_{}_{}", std::process::id(), nanos));
    fs::create_dir_all(&tmp).map_err(|e| format!("创建临时备份目录失败: {e}"))?;

    let copy_result = (|| -> Result<(), String> {
        for name in CONFIG_FILES {
            let source = dir.join(name);
            let bytes = fs::read(&source)
                .map_err(|e| format!("读取待备份文件失败 ({}): {e}", source.display()))?;
            write_bytes_atomic(&tmp.join(name), &bytes)?;
        }
        write_json_atomic(
            &tmp.join(MANIFEST_FILE),
            &BackupManifest {
                tag: tag.clone(),
                created_at: created_at.clone(),
            },
        )
    })();
    if let Err(err) = copy_result {
        let _ = fs::remove_dir_all(&tmp);
        return Err(err);
    }
    if let Err(e) = fs::rename(&tmp, &target) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(format!("提交备份快照失败: {e}"));
    }

    let mut stored = read_stored(dir)?;
    stored.state.last_backup_at = created_at.clone();
    let state_bytes = serialize_pretty(&stored.state)?;
    commit_files(dir, vec![("state.json", state_bytes)])?;

    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let (size_bytes, file_count) = snapshot_size(&target);
    Ok(BackupInfo {
        name,
        tag,
        created_at,
        size_bytes,
        file_count,
    })
}

pub fn create_backup_in_dir(dir: &Path, tag: &str) -> Result<BackupInfo, String> {
    create_backup_locked(dir, tag)
}

pub fn list_backups_in_dir(dir: &Path) -> Result<Vec<BackupInfo>, String> {
    let backups = backups_dir(dir);
    if !backups.exists() {
        return Ok(Vec::new());
    }
    let mut infos = Vec::new();
    let entries = fs::read_dir(&backups)
        .map_err(|e| format!("读取备份目录失败 ({}): {e}", backups.display()))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        if !path.is_dir() || !is_snapshot_dir(&path) {
            continue;
        }
        let (tag, created_at) = parse_snapshot_meta(&name, &path);
        let (size_bytes, file_count) = snapshot_size(&path);
        infos.push(BackupInfo {
            name,
            tag,
            created_at,
            size_bytes,
            file_count,
        });
    }
    infos.sort_by(|a, b| b.name.cmp(&a.name));
    Ok(infos)
}

fn validate_backup_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty()
        || name == "."
        || name == ".."
        || name.contains("..")
        || name.contains('/')
        || name.contains('\\')
        || Path::new(name).file_name().and_then(|n| n.to_str()) != Some(name)
    {
        return Err("备份名称不合法".into());
    }
    Ok(())
}

fn read_snapshot(dir: &Path) -> Result<StoredFiles, String> {
    read_stored(dir)
}

pub fn restore_backup_in_dir(dir: &Path, name: &str) -> Result<AppConfigPayload, String> {
    validate_backup_name(name)?;
    ensure_config_files(dir)?;
    let backups = backups_dir(dir);
    let snapshot = backups.join(name);
    if !snapshot.is_dir() {
        return Err(format!("未找到备份快照：{name}"));
    }
    let meta = fs::symlink_metadata(&snapshot).map_err(|e| format!("读取备份快照失败: {e}"))?;
    if meta.file_type().is_symlink() {
        return Err("备份快照不能是符号链接".into());
    }
    let mut restored = read_snapshot(&snapshot)?;
    let report = full_validation(&restored);
    if !report.ok {
        return Err(format!("备份内容校验未通过：{}", report.errors.join("；")));
    }

    // Keep a safety copy of the current state before replacing anything.
    create_backup_locked(dir, "pre_restore")?;
    let live = read_stored(dir)?;
    restored.state.last_backup_at = live.state.last_backup_at;

    let files = vec![
        ("settings.json", serialize_pretty(&restored.settings)?),
        ("state.json", serialize_pretty(&restored.state)?),
        ("prizes.json", serialize_pretty(&restored.prizes)?),
        ("words.json", serialize_pretty(&restored.words)?),
        ("history.json", serialize_pretty(&restored.history)?),
        ("blessings.json", serialize_pretty(&restored.blessings)?),
        ("roster.json", serialize_pretty(&restored.roster)?),
        ("programs.json", serialize_pretty(&restored.programs)?),
    ];
    commit_files(dir, files)?;
    load_config_in_dir(dir)
}

pub fn reset_history_in_dir(dir: &Path, restore_stock: bool) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    create_backup_locked(dir, "auto_reset")?;
    let mut stored = read_stored(dir)?;
    stored.history.clear();
    if restore_stock {
        for prize in &mut stored.prizes {
            prize.stock = prize.initial_stock;
        }
        // Restoring stock starts a fresh event: clear pity progress and total draws too.
        stored.state.pity_since_ssr = 0;
        stored.state.pity_since_ur = 0;
        stored.state.total_draws = 0;
    }
    let mut files = vec![("history.json", serialize_pretty(&stored.history)?)];
    if restore_stock {
        files.push(("prizes.json", serialize_pretty(&stored.prizes)?));
        files.push(("state.json", serialize_pretty(&stored.state)?));
    }
    commit_files(dir, files)?;
    load_config_in_dir(dir)
}
