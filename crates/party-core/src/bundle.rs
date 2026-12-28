use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::media::{party_root_for_config_dir, resolve_media_path};
use crate::models::*;
use crate::storage::{ensure_config_files, read_stored};

pub const BUNDLE_DIR_NAME: &str = "NewYearParty_2027_Bundle";

const LAUNCH_BAT: &str = include_str!("../../../scripts/启动晚会大屏.bat");
const LAUNCH_PS1: &str = include_str!("../../../scripts/start-hall.ps1");
const LAUNCH_SH: &str = include_str!("../../../scripts/start-hall.sh");
const README_TXT: &str = include_str!("../../../scripts/使用说明.txt");

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MissingMediaItem {
    pub program_id: String,
    pub title: String,
    pub kind: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ProgramsMediaReport {
    pub missing: Vec<MissingMediaItem>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct BundleReport {
    pub bundle_dir: String,
    pub copied_media: Vec<String>,
    pub missing_media: Vec<MissingMediaItem>,
    pub warnings: Vec<String>,
    pub exe_bundled: bool,
    pub config_files: u32,
}

fn media_file_exists(config_dir: &Path, relative: &str) -> bool {
    match resolve_media_path(config_dir, relative) {
        Ok(path) => path.is_file() && fs::metadata(&path).map(|m| m.len() > 0).unwrap_or(false),
        Err(_) => false,
    }
}

/// Preflight check for enabled programs: every referenced media and cover file
/// must exist inside `media/` and be non-empty.
pub fn check_program_media_in_dir(config_dir: &Path) -> Result<ProgramsMediaReport, String> {
    ensure_config_files(config_dir)?;
    let stored = read_stored(config_dir)?;
    let mut report = ProgramsMediaReport::default();
    for program in &stored.programs {
        if !program.enabled {
            continue;
        }
        let mtype = program.media_type.trim();
        if mtype == "video" || mtype == "audio" {
            let rel = program.media_path.trim();
            if rel.is_empty() || !media_file_exists(config_dir, rel) {
                report.missing.push(MissingMediaItem {
                    program_id: program.id.clone(),
                    title: program.title.clone(),
                    kind: mtype.to_string(),
                    path: rel.to_string(),
                });
            }
        }
        let cover = program.cover_path.trim();
        if !cover.is_empty() && !media_file_exists(config_dir, cover) {
            report.missing.push(MissingMediaItem {
                program_id: program.id.clone(),
                title: program.title.clone(),
                kind: "cover".into(),
                path: cover.to_string(),
            });
        }
    }
    if !report.missing.is_empty() {
        report.warnings.push(format!(
            "有 {} 个已启用节目的媒体文件缺失或为空，请检查 media/ 目录",
            report.missing.len()
        ));
    }
    Ok(report)
}

fn bundle_root_path(output_dir: &Path) -> PathBuf {
    if output_dir.file_name().and_then(|n| n.to_str()) == Some(BUNDLE_DIR_NAME) {
        output_dir.to_path_buf()
    } else {
        output_dir.join(BUNDLE_DIR_NAME)
    }
}

fn find_bundle_exe(config_dir: &Path) -> Option<PathBuf> {
    let party_root = party_root_for_config_dir(config_dir);
    let names = ["newyear-party-hall.exe", "newyear-party-hall"];
    let mut candidates: Vec<PathBuf> = Vec::new();
    for name in names {
        candidates.push(party_root.join(name));
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                candidates.push(dir.join(name));
            }
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

/// Produces a portable USB deployment package at
/// `output_dir/NewYearParty_2027_Bundle` (or directly in `output_dir` if it
/// already ends with the bundle folder name).
pub fn export_deploy_bundle(
    config_dir: &Path,
    output_dir: &Path,
) -> Result<BundleReport, String> {
    ensure_config_files(config_dir)?;
    let stored = read_stored(config_dir)?;
    let preflight = check_program_media_in_dir(config_dir)?;
    let bundle_dir = bundle_root_path(output_dir);
    // Preserve existing logs/ and manually placed executables when updating a USB bundle.
    let stale_config = bundle_dir.join("config");
    if stale_config.exists() {
        fs::remove_dir_all(&stale_config)
            .map_err(|e| format!("更新部署包 config 目录失败 ({}): {e}", stale_config.display()))?;
    }
    let config_out = bundle_dir.join("config");
    fs::create_dir_all(&config_out)
        .map_err(|e| format!("创建部署包 config 目录失败: {e}"))?;
    fs::create_dir_all(bundle_dir.join("media"))
        .map_err(|e| format!("创建部署包 media 目录失败: {e}"))?;
    fs::create_dir_all(bundle_dir.join("logs"))
        .map_err(|e| format!("创建部署包 logs 目录失败: {e}"))?;

    let mut config_files = 0u32;
    for name in CONFIG_FILES {
        let src = config_dir.join(name);
        let dst = config_out.join(name);
        fs::copy(&src, &dst)
            .map_err(|e| format!("复制配置文件失败 ({}): {e}", src.display()))?;
        config_files += 1;
    }

    let mut copied_media: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut warnings: Vec<String> = Vec::new();
    for program in &stored.programs {
        let mtype = program.media_type.trim();
        let mut refs: Vec<&str> = vec![program.cover_path.trim()];
        if mtype == "video" || mtype == "audio" {
            refs.push(program.media_path.trim());
        }
        for rel in refs {
            if rel.is_empty() || !seen.insert(rel.to_string()) {
                continue;
            }
            match resolve_media_path(config_dir, rel) {
                Ok(src) if src.is_file() && fs::metadata(&src).map(|m| m.len() > 0).unwrap_or(false) => {
                    let dest = bundle_dir.join(Path::new(rel));
                    if let Some(parent) = dest.parent() {
                        fs::create_dir_all(parent)
                            .map_err(|e| format!("创建部署包媒体目录失败: {e}"))?;
                    }
                    fs::copy(&src, &dest)
                        .map_err(|e| format!("复制媒体文件失败 ({}): {e}", src.display()))?;
                    copied_media.push(rel.to_string());
                }
                _ => {
                    if program.enabled {
                        let already = preflight
                            .missing
                            .iter()
                            .any(|m| m.path == rel);
                        if !already {
                            warnings.push(format!(
                                "节目《{}》引用的媒体缺失或为空：{}",
                                program.title, rel
                            ));
                        }
                    }
                }
            }
        }
    }

    let script_files: [(&str, &str, bool); 4] = [
        ("启动晚会大屏.bat", LAUNCH_BAT, false),
        ("start-hall.ps1", LAUNCH_PS1, false),
        ("start-hall.sh", LAUNCH_SH, true),
        ("使用说明.txt", README_TXT, false),
    ];
    for (name, content, executable) in script_files {
        let path = bundle_dir.join(name);
        fs::write(&path, content.as_bytes())
            .map_err(|e| format!("写入启动脚本失败 ({}): {e}", path.display()))?;
        if executable {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(meta) = fs::metadata(&path) {
                    let mut perms = meta.permissions();
                    perms.set_mode(0o755);
                    let _ = fs::set_permissions(&path, perms);
                }
            }
        }
    }

    let mut exe_bundled = false;
    if let Some(exe) = find_bundle_exe(config_dir) {
        let file_name = exe
            .file_name()
            .map(|n| n.to_os_string())
            .unwrap_or_else(|| "newyear-party-hall.exe".into());
        let dest = bundle_dir.join(file_name);
        fs::copy(&exe, &dest)
            .map_err(|e| format!("复制大屏端可执行文件失败 ({}): {e}", exe.display()))?;
        exe_bundled = true;
    } else {
        warnings.push(
            "未在配置目录同级找到 newyear-party-hall.exe，请手动将大屏端程序复制到 U 盘包根目录"
                .into(),
        );
    }
    if !preflight.missing.is_empty() {
        warnings.push(format!(
            "节目媒体预检发现 {} 处缺失，请对照 missing_media 列表补齐后再拷去教室",
            preflight.missing.len()
        ));
    }

    Ok(BundleReport {
        bundle_dir: bundle_dir.to_string_lossy().into_owned(),
        copied_media,
        missing_media: preflight.missing,
        warnings,
        exe_bundled,
        config_files,
    })
}
