use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use chrono::Local;
use serde::{Deserialize, Serialize};

use crate::media::{party_root_for_config_dir, resolve_media_path};
use crate::models::{is_safe_media_path, Program, CONFIG_FILES};
use crate::storage::{absolutize, ensure_config_files, read_stored};

pub const BUNDLE_DIR_NAME: &str = "NewYearParty_2027_Bundle";
const WINDOWS_EXE_NAME: &str = "newyear-party-hall.exe";
const CONFIG_TOOL_EXE_NAME: &str = "party-config-tool.exe";
const MAC_HALL_BIN_NAME: &str = "newyear-party-hall";
const MAC_ADMIN_BIN_NAME: &str = "party-config-tool";
const WEBVIEW2_INSTALLER_NAME: &str = "MicrosoftEdgeWebView2RuntimeInstallerX64.exe";
const MIN_WEBVIEW2_INSTALLER_BYTES: u64 = 1024 * 1024;

const LAUNCH_BAT: &str = include_str!("../../../scripts/启动晚会大屏.bat");
const LAUNCH_PS1: &str = include_str!("../../../scripts/start-hall.ps1");
const LAUNCH_SH: &str = include_str!("../../../scripts/start-hall.sh");
const LAUNCH_WIN_ADMIN_BAT: &str = include_str!("../../../scripts/启动Windows配置端.bat");
const LAUNCH_MAC_HALL_CMD: &str = include_str!("../../../scripts/启动Mac大屏.command");
const LAUNCH_MAC_ADMIN_CMD: &str = include_str!("../../../scripts/启动Mac配置端.command");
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
    #[serde(default)]
    pub windows_exe_bundled: bool,
    #[serde(default)]
    pub windows_exe_file: String,
    #[serde(default)]
    pub webview2_installer_bundled: bool,
    #[serde(default)]
    pub preserved_existing_files: bool,
    #[serde(default)]
    pub skipped_self_copies: u32,
    #[serde(default)]
    pub config_tool_exe_bundled: bool,
    #[serde(default)]
    pub mac_hall_bundled: bool,
    #[serde(default)]
    pub mac_admin_bundled: bool,
}

pub fn program_media_refs(program: &Program) -> Vec<(String, String)> {
    let mut refs = Vec::new();
    let mtype = program.media_type.trim();
    if mtype == "video" || mtype == "audio" {
        refs.push((mtype.to_string(), program.media_path.trim().to_string()));
    }
    let cover = program.cover_path.trim();
    if !cover.is_empty() {
        refs.push(("cover".into(), cover.to_string()));
    }
    for slide in &program.slides {
        let bg = slide.bg_image.trim();
        if !bg.is_empty() && is_safe_media_path(bg) {
            refs.push(("background".into(), bg.to_string()));
        }
        for el in &slide.elements {
            if matches!(el.kind.as_str(), "image" | "video" | "audio") {
                let src = el.src.trim();
                if is_safe_media_path(src) {
                    refs.push((el.kind.clone(), src.to_string()));
                }
            }
        }
    }
    refs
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
        for (kind, rel) in program_media_refs(program) {
            if rel.is_empty() || !is_safe_media_path(&rel) || !media_file_exists(config_dir, &rel) {
                report.missing.push(MissingMediaItem {
                    program_id: program.id.clone(),
                    title: program.title.clone(),
                    kind,
                    path: rel,
                });
            }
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

fn normalized_path(path: &Path) -> PathBuf {
    if let Ok(canon) = fs::canonicalize(path) {
        return canon;
    }
    let abs = absolutize(path);
    if let Ok(canon) = fs::canonicalize(&abs) {
        return canon;
    }
    let mut out = PathBuf::new();
    for comp in abs.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                let _ = out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn same_path(a: &Path, b: &Path) -> bool {
    let na = normalized_path(a);
    let nb = normalized_path(b);
    if cfg!(windows) {
        na.to_string_lossy().eq_ignore_ascii_case(&nb.to_string_lossy())
    } else {
        na == nb
    }
}

fn is_symlink(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
}

/// Returns true only for a real Windows PE executable (MZ header), never a
/// renamed Mach-O / ELF binary.
pub fn is_windows_pe_exe(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() < 2 {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut head = [0u8; 2];
    match file.read_exact(&mut head) {
        Ok(()) => &head == b"MZ",
        Err(_) => false,
    }
}

fn ambient_exe_search_disabled() -> bool {
    // Test/isolation switch: skips current_exe / Desktop fallback probes while
    // keeping explicit party_root and PARTY_WINDOWS_EXE candidates active.
    std::env::var_os("PARTY_BUNDLE_DISABLE_AMBIENT_EXE")
        .map(|v| v != "0")
        .unwrap_or(false)
}

fn push_desktop_candidates_at(dir: &Path, depth: u32, out: &mut Vec<PathBuf>) {
    out.push(dir.join(WINDOWS_EXE_NAME));
    out.push(dir.join("windows-runtime").join(WINDOWS_EXE_NAME));
    out.push(dir.join("target/windows-runtime").join(WINDOWS_EXE_NAME));
    if depth >= 3 {
        return;
    }
    if let Ok(entries) = fs::read_dir(dir) {
        let mut subs: Vec<PathBuf> = entries
            .flatten()
            .filter_map(|e| {
                let ft = e.file_type().ok()?;
                if ft.is_dir() && !ft.is_symlink() {
                    Some(e.path())
                } else {
                    None
                }
            })
            .collect();
        subs.sort();
        for sub in subs {
            push_desktop_candidates_at(&sub, depth + 1, out);
        }
    }
}

fn collect_desktop_exe_candidates(out: &mut Vec<PathBuf>) {
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
    let Some(home) = home else {
        return;
    };
    let desktop = PathBuf::from(home).join("Desktop");
    if !desktop.is_dir() {
        return;
    }
    for fixed in [
        format!("NewYearParty_2027_Bundle/{WINDOWS_EXE_NAME}"),
        format!("NewYearParty_2027_Bundle/windows-runtime/{WINDOWS_EXE_NAME}"),
        format!("windows-runtime/{WINDOWS_EXE_NAME}"),
    ] {
        out.push(desktop.join(fixed));
    }
    if let Ok(entries) = fs::read_dir(&desktop) {
        let mut dirs: Vec<PathBuf> = entries
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_ascii_lowercase();
                if !(name.contains("newyear") || name.contains("bundle") || name.contains("windows")) {
                    return None;
                }
                let ft = e.file_type().ok()?;
                if ft.is_dir() && !ft.is_symlink() {
                    Some(e.path())
                } else {
                    None
                }
            })
            .collect();
        dirs.sort();
        for dir in dirs {
            push_desktop_candidates_at(&dir, 1, out);
        }
    }
}

fn windows_exe_candidates(config_dir: &Path) -> Vec<PathBuf> {
    let party_root = party_root_for_config_dir(config_dir);
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(env_exe) = std::env::var_os("PARTY_WINDOWS_EXE").filter(|s| !s.is_empty()) {
        candidates.push(PathBuf::from(env_exe));
    }
    candidates.push(party_root.join("windows-runtime").join(WINDOWS_EXE_NAME));
    candidates.push(party_root.join("dist/windows").join(WINDOWS_EXE_NAME));
    candidates.push(party_root.join("target/windows-runtime").join(WINDOWS_EXE_NAME));

    let current_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf));
    let allow_ambient = !ambient_exe_search_disabled();
    if allow_ambient {
        if let Some(dir) = &current_dir {
            for anc in dir.ancestors().take(6) {
                candidates.push(anc.join("target/windows-runtime").join(WINDOWS_EXE_NAME));
                candidates.push(
                    anc.join("target/x86_64-pc-windows-msvc/release")
                        .join(WINDOWS_EXE_NAME),
                );
                candidates.push(anc.join("target/release").join(WINDOWS_EXE_NAME));
            }
        }
    }
    candidates.push(party_root.join(WINDOWS_EXE_NAME));
    if allow_ambient {
        if let Some(dir) = &current_dir {
            candidates.push(dir.join(WINDOWS_EXE_NAME));
        }
        collect_desktop_exe_candidates(&mut candidates);
    }
    candidates
}

fn find_windows_exe(config_dir: &Path) -> Option<PathBuf> {
    windows_exe_candidates(config_dir)
        .into_iter()
        .find(|p| is_windows_pe_exe(p))
}

fn find_webview2_installer(config_dir: &Path, bundle_dir: &Path, win_exe: Option<&Path>) -> Option<PathBuf> {
    let party_root = party_root_for_config_dir(config_dir);
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = win_exe.and_then(Path::parent) {
        dirs.push(parent.to_path_buf());
    }
    dirs.push(party_root.join("target/windows-runtime"));
    dirs.push(party_root.join("windows-runtime"));
    dirs.push(party_root.join("dist/windows"));
    dirs.push(party_root.clone());
    if !ambient_exe_search_disabled() {
        if let Some(cur_dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) {
            for anc in cur_dir.ancestors().take(6) {
                dirs.push(anc.join("target/windows-runtime"));
            }
        }
    }
    dirs.push(bundle_dir.to_path_buf());
    for dir in dirs {
        let candidate = dir.join(WEBVIEW2_INSTALLER_NAME);
        if fs::metadata(&candidate)
            .map(|m| m.is_file() && m.len() >= MIN_WEBVIEW2_INSTALLER_BYTES)
            .unwrap_or(false)
        {
            return Some(candidate);
        }
    }
    None
}

fn find_config_tool_exe(config_dir: &Path, bundle_dir: &Path, win_exe: Option<&Path>) -> Option<PathBuf> {
    let party_root = party_root_for_config_dir(config_dir);
    let mut candidates = Vec::new();
    if let Some(env_tool) = std::env::var_os("PARTY_WINDOWS_CONFIG_TOOL").filter(|s| !s.is_empty()) {
        candidates.push(PathBuf::from(env_tool));
    }
    if let Some(parent) = win_exe.and_then(Path::parent) {
        candidates.push(parent.join(CONFIG_TOOL_EXE_NAME));
    }
    candidates.push(party_root.join("target/windows-runtime").join(CONFIG_TOOL_EXE_NAME));
    candidates.push(party_root.join("windows-runtime").join(CONFIG_TOOL_EXE_NAME));
    candidates.push(bundle_dir.join(CONFIG_TOOL_EXE_NAME));
    if !ambient_exe_search_disabled() {
        if let Some(cur_dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) {
            for anc in cur_dir.ancestors().take(6) {
                candidates.push(anc.join("target/windows-runtime").join(CONFIG_TOOL_EXE_NAME));
            }
        }
    }
    candidates
        .into_iter()
        .find(|p| is_windows_pe_exe(p))
}

/// Returns true for a Mach-O 64/32-bit or universal macOS executable (not a PE file).
pub fn is_mac_macho(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() < 1024 {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut head = [0u8; 4];
    if file.read_exact(&mut head).is_err() {
        return false;
    }
    matches!(
        &head,
        [0xfe, 0xed, 0xfa, 0xce]
            | [0xce, 0xfa, 0xed, 0xfe]
            | [0xfe, 0xed, 0xfa, 0xcf]
            | [0xcf, 0xfa, 0xed, 0xfe]
            | [0xca, 0xfe, 0xba, 0xbe]
            | [0xbe, 0xba, 0xfe, 0xca]
    )
}

fn find_mac_binary(config_dir: &Path, bundle_dir: &Path, name: &str, env_var: &str) -> Option<PathBuf> {
    let party_root = party_root_for_config_dir(config_dir);
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = std::env::var_os(env_var).filter(|s| !s.is_empty()) {
        candidates.push(PathBuf::from(p));
    }
    if let Some(bin_dir) = std::env::var_os("PARTY_MAC_BIN_DIR").filter(|s| !s.is_empty()) {
        candidates.push(PathBuf::from(bin_dir).join(name));
    }
    candidates.push(party_root.join(name));
    candidates.push(party_root.join("target/debug").join(name));
    candidates.push(party_root.join("target/release").join(name));
    if let Some(cur_dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) {
        candidates.push(cur_dir.join(name));
        for anc in cur_dir.ancestors().take(6) {
            candidates.push(anc.join("target/debug").join(name));
            candidates.push(anc.join("target/release").join(name));
        }
    }
    candidates.push(bundle_dir.join(name));
    candidates.into_iter().find(|p| is_mac_macho(p))
}

fn copy_executable_non_destructive(src: &Path, dst: &Path, warnings: &mut Vec<String>) -> bool {
    if !same_path(src, dst) {
        if let Err(e) = fs::copy(src, dst) {
            warnings.push(format!("复制可执行文件失败 ({} -> {}): {e}", src.display(), dst.display()));
            return false;
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(dst) {
            let mut perms = meta.permissions();
            perms.set_mode(0o755);
            let _ = fs::set_permissions(dst, perms);
        }
    }
    true
}

struct ConfigCopyStats {
    config_files: u32,
    skipped_self_copies: u32,
}

fn copy_config_files_non_destructive(
    config_dir: &Path,
    bundle_dir: &Path,
) -> Result<ConfigCopyStats, String> {
    let config_out = bundle_dir.join("config");
    fs::create_dir_all(&config_out)
        .map_err(|e| format!("创建部署包 config 目录失败: {e}"))?;
    let mut config_files = 0u32;
    let mut skipped_self_copies = 0u32;
    let mut backup_dir: Option<PathBuf> = None;

    for name in CONFIG_FILES {
        let src = config_dir.join(name);
        let dst = config_out.join(name);
        config_files += 1;
        if same_path(&src, &dst) {
            skipped_self_copies += 1;
            continue;
        }
        if !src.is_file() {
            continue;
        }
        if dst.exists() {
            if is_symlink(&dst) {
                return Err(format!("目标配置是符号链接，拒绝覆盖: {}", dst.display()));
            }
            let src_bytes = fs::read(&src)
                .map_err(|e| format!("读取配置文件失败 ({}): {e}", src.display()))?;
            let dst_bytes = fs::read(&dst)
                .map_err(|e| format!("读取目标已有配置失败 ({}): {e}", dst.display()))?;
            if src_bytes == dst_bytes {
                continue;
            }
            if backup_dir.is_none() {
                let stamp = Local::now().format("%Y%m%d_%H%M%S").to_string();
                let base = bundle_dir.join(format!("config_backup_{stamp}"));
                let mut candidate = base.clone();
                let mut seq = 1u32;
                while candidate.exists() {
                    candidate = bundle_dir.join(format!("config_backup_{stamp}_{seq}"));
                    seq += 1;
                }
                fs::create_dir_all(&candidate).map_err(|e| {
                    format!("创建配置备份目录失败 ({}): {e}", candidate.display())
                })?;
                backup_dir = Some(candidate);
            }
            let dir = backup_dir.as_ref().expect("backup dir initialized");
            let backup_path = dir.join(name);
            fs::copy(&dst, &backup_path).map_err(|e| {
                format!("备份旧配置失败 ({} -> {}): {e}", dst.display(), backup_path.display())
            })?;
        }
        fs::copy(&src, &dst)
            .map_err(|e| format!("复制配置文件失败 ({} -> {}): {e}", src.display(), dst.display()))?;
    }

    Ok(ConfigCopyStats {
        config_files,
        skipped_self_copies,
    })
}

struct MediaCopyStats {
    copied_media: Vec<String>,
    skipped_self_copies: u32,
    warnings: Vec<String>,
}

fn copy_media_tree(
    src_dir: &Path,
    dst_dir: &Path,
    rel_dir: &str,
    stats: &mut MediaCopyStats,
) -> Result<(), String> {
    fs::create_dir_all(dst_dir)
        .map_err(|e| format!("创建部署包媒体目录失败 ({}): {e}", dst_dir.display()))?;
    let entries = fs::read_dir(src_dir)
        .map_err(|e| format!("读取源媒体目录失败 ({}): {e}", src_dir.display()))?;
    let mut items: Vec<fs::DirEntry> = entries.filter_map(Result::ok).collect();
    items.sort_by_key(|e| e.file_name());

    for entry in items {
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".DS_Store" {
            continue;
        }
        let rel = format!("{rel_dir}/{name}");
        let src_path = entry.path();
        let dst_path = dst_dir.join(&name);
        let ft = match entry.file_type() {
            Ok(ft) => ft,
            Err(e) => {
                stats.warnings.push(format!("读取媒体文件类型失败，已跳过 {rel}: {e}"));
                continue;
            }
        };
        if ft.is_symlink() {
            stats.warnings.push(format!("已跳过媒体目录中的符号链接（不跟随越界）: {rel}"));
            continue;
        }
        if !is_safe_media_path(&rel) {
            stats.warnings.push(format!("媒体相对路径不合法，已跳过: {rel}"));
            continue;
        }
        if is_symlink(&dst_path) {
            stats.warnings.push(format!("目标媒体路径是符号链接，已跳过以保证安全: {rel}"));
            continue;
        }
        if ft.is_dir() {
            copy_media_tree(&src_path, &dst_path, &rel, stats)?;
        } else if ft.is_file() {
            let src_len = match fs::metadata(&src_path) {
                Ok(m) => m.len(),
                Err(e) => {
                    stats.warnings.push(format!("读取媒体文件大小失败，已跳过 {rel}: {e}"));
                    continue;
                }
            };
            if same_path(&src_path, &dst_path) {
                stats.skipped_self_copies += 1;
                stats.copied_media.push(rel);
                continue;
            }
            if let Ok(dst_meta) = fs::metadata(&dst_path) {
                if dst_meta.is_file() && dst_meta.len() == src_len {
                    stats.copied_media.push(rel);
                    continue;
                }
            }
            fs::copy(&src_path, &dst_path)
                .map_err(|e| format!("复制媒体文件失败 ({} -> {}): {e}", src_path.display(), dst_path.display()))?;
            stats.copied_media.push(rel);
        }
    }
    Ok(())
}

/// Produces a portable USB deployment package at
/// `output_dir/NewYearParty_2027_Bundle` (or directly in `output_dir` if it
/// already ends with the bundle folder name). Existing target data is never
/// deleted; overwritten config JSON files are backed up first.
pub fn export_deploy_bundle(
    config_dir: &Path,
    output_dir: &Path,
) -> Result<BundleReport, String> {
    ensure_config_files(config_dir)?;
    let stored = read_stored(config_dir)?;
    let preflight = check_program_media_in_dir(config_dir)?;
    let bundle_dir = bundle_root_path(output_dir);
    let party_root = party_root_for_config_dir(config_dir);

    fs::create_dir_all(&bundle_dir)
        .map_err(|e| format!("创建部署包根目录失败 ({}): {e}", bundle_dir.display()))?;
    fs::create_dir_all(bundle_dir.join("logs"))
        .map_err(|e| format!("创建部署包 logs 目录失败: {e}"))?;
    fs::create_dir_all(bundle_dir.join("media"))
        .map_err(|e| format!("创建部署包 media 目录失败: {e}"))?;

    let mut warnings: Vec<String> = Vec::new();
    let config_stats = copy_config_files_non_destructive(config_dir, &bundle_dir)?;
    if !same_path(config_dir, &bundle_dir.join("config")) {
        fs::write(
            bundle_dir.join("config").join(crate::storage::PORTABLE_CONFIG_MARKER),
            b"portable usb config\n",
        )
        .map_err(|e| format!("写入便携配置标记失败: {e}"))?;
    }
    let mut skipped_self_copies = config_stats.skipped_self_copies;

    let src_media_root = party_root.join("media");
    let mut media_stats = MediaCopyStats {
        copied_media: Vec::new(),
        skipped_self_copies: 0,
        warnings: Vec::new(),
    };
    if is_symlink(&src_media_root) {
        media_stats.warnings.push("源 media/ 目录是符号链接，已跳过递归复制".into());
    } else if src_media_root.is_dir() {
        copy_media_tree(&src_media_root, &bundle_dir.join("media"), "media", &mut media_stats)?;
    }
    skipped_self_copies += media_stats.skipped_self_copies;
    warnings.extend(media_stats.warnings);

    for song in &stored.settings.lyric_turn_songs {
        if !song.enabled {
            continue;
        }
        let rel = song.audio_path.trim();
        if rel.is_empty() || !is_safe_media_path(rel) || !media_file_exists(config_dir, rel) {
            warnings.push(format!(
                "歌词转身曲库《{}》引用的音频缺失或为空：{}",
                song.title, rel
            ));
        }
    }

    let script_files: [(&str, &str, bool); 7] = [
        ("启动晚会大屏.bat", LAUNCH_BAT, false),
        ("start-hall.ps1", LAUNCH_PS1, false),
        ("start-hall.sh", LAUNCH_SH, true),
        ("启动Windows配置端.bat", LAUNCH_WIN_ADMIN_BAT, false),
        ("启动Mac大屏.command", LAUNCH_MAC_HALL_CMD, true),
        ("启动Mac配置端.command", LAUNCH_MAC_ADMIN_CMD, true),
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

    let dst_exe = bundle_dir.join(WINDOWS_EXE_NAME);
    let found_win_exe = find_windows_exe(config_dir);
    let mut windows_exe_bundled = false;
    let mut windows_exe_file = String::new();
    match &found_win_exe {
        Some(exe) => {
            if !same_path(exe, &dst_exe) {
                fs::copy(exe, &dst_exe).map_err(|e| {
                    format!("复制 Windows 大屏主程序失败 ({} -> {}): {e}", exe.display(), dst_exe.display())
                })?;
            } else {
                skipped_self_copies += 1;
            }
            windows_exe_bundled = true;
            windows_exe_file = WINDOWS_EXE_NAME.to_string();
        }
        None if is_windows_pe_exe(&dst_exe) => {
            windows_exe_bundled = true;
            windows_exe_file = WINDOWS_EXE_NAME.to_string();
            warnings.push(
                "本次未找到新的 Windows 主程序来源，沿用了目标目录已有的 newyear-party-hall.exe（已通过 PE 校验）。"
                    .into(),
            );
        }
        None => {
            if dst_exe.exists() && !is_windows_pe_exe(&dst_exe) {
                warnings.push(
                    "目标目录已有的 newyear-party-hall.exe 不是有效的 Windows PE 程序（可能是改名后的 macOS 二进制），请替换。"
                        .into(),
                );
            }
            warnings.push(
                "未找到 Windows 版 newyear-party-hall.exe（当前仅 macOS 程序无法直接在 Windows 大屏启动）。请先在 Windows 机器构建，或把 CI 编译的 newyear-party-hall.exe 放到 target/windows-runtime/ 后重新导出。"
                    .into(),
            );
        }
    }

    let config_tool_exe_bundled = match find_config_tool_exe(config_dir, &bundle_dir, found_win_exe.as_deref()) {
        Some(cfg_tool) => {
            copy_executable_non_destructive(&cfg_tool, &bundle_dir.join(CONFIG_TOOL_EXE_NAME), &mut warnings)
        }
        None => is_windows_pe_exe(&bundle_dir.join(CONFIG_TOOL_EXE_NAME)),
    };

    let mac_hall_bundled =
        match find_mac_binary(config_dir, &bundle_dir, MAC_HALL_BIN_NAME, "PARTY_MAC_HALL_BIN") {
            Some(src) => copy_executable_non_destructive(&src, &bundle_dir.join(MAC_HALL_BIN_NAME), &mut warnings),
            None => is_mac_macho(&bundle_dir.join(MAC_HALL_BIN_NAME)),
        };
    let mac_admin_bundled =
        match find_mac_binary(config_dir, &bundle_dir, MAC_ADMIN_BIN_NAME, "PARTY_MAC_ADMIN_BIN") {
            Some(src) => copy_executable_non_destructive(&src, &bundle_dir.join(MAC_ADMIN_BIN_NAME), &mut warnings),
            None => is_mac_macho(&bundle_dir.join(MAC_ADMIN_BIN_NAME)),
        };
    if !mac_hall_bundled || !mac_admin_bundled {
        warnings.push(
            "部分 macOS 可执行文件未找到（不影响 Windows 使用）；如需 Mac 端，可在仓库执行 cargo build --bins 后重新导出。"
                .into(),
        );
    }

    let webview2_installer_bundled = match find_webview2_installer(config_dir, &bundle_dir, found_win_exe.as_deref()) {
        Some(installer) => {
            let dst_installer = bundle_dir.join(WEBVIEW2_INSTALLER_NAME);
            if same_path(&installer, &dst_installer) {
                true
            } else {
                match fs::copy(&installer, &dst_installer) {
                    Ok(_) => true,
                    Err(e) => {
                        warnings.push(format!("复制 WebView2 离线安装器失败（不影响主程序复制）: {e}"));
                        false
                    }
                }
            }
        }
        None => false,
    };
    if !webview2_installer_bundled {
        warnings.push("建议附带微软 WebView2 离线安装器以防老电脑白屏（未找到 MicrosoftEdgeWebView2RuntimeInstallerX64.exe）".into());
    }

    if !preflight.missing.is_empty() {
        warnings.push(format!(
            "节目媒体预检发现 {} 处缺失，请对照 missing_media 列表补齐后再拷去教室",
            preflight.missing.len()
        ));
    }

    Ok(BundleReport {
        bundle_dir: bundle_dir.to_string_lossy().into_owned(),
        copied_media: media_stats.copied_media,
        missing_media: preflight.missing,
        warnings,
        exe_bundled: windows_exe_bundled,
        config_files: config_stats.config_files,
        windows_exe_bundled,
        windows_exe_file,
        webview2_installer_bundled,
        preserved_existing_files: true,
        skipped_self_copies,
        config_tool_exe_bundled,
        mac_hall_bundled,
        mac_admin_bundled,
    })
}
