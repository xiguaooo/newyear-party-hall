use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use party_core::bundle::{export_deploy_bundle, BUNDLE_DIR_NAME};
use party_core::models::CONFIG_FILES;
use party_core::storage::ensure_config_files;

static DIR_SEQ: AtomicU64 = AtomicU64::new(0);

struct TempDir {
    path: PathBuf,
}

impl TempDir {
    fn new(tag: &str) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = DIR_SEQ.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "party_bundle_test_{tag}_{}_{}_{}",
            std::process::id(),
            nanos,
            seq
        ));
        fs::create_dir_all(&path).unwrap();
        Self { path }
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

struct AmbientSearchGuard(Option<std::ffi::OsString>);

impl AmbientSearchGuard {
    fn disable() -> Self {
        let prev = std::env::var_os("PARTY_BUNDLE_DISABLE_AMBIENT_EXE");
        std::env::set_var("PARTY_BUNDLE_DISABLE_AMBIENT_EXE", "1");
        Self(prev)
    }
}

impl Drop for AmbientSearchGuard {
    fn drop(&mut self) {
        match self.0.take() {
            Some(v) => std::env::set_var("PARTY_BUNDLE_DISABLE_AMBIENT_EXE", v),
            None => std::env::remove_var("PARTY_BUNDLE_DISABLE_AMBIENT_EXE"),
        }
    }
}

fn fake_pe_bytes() -> Vec<u8> {
    let mut v = b"MZ".to_vec();
    v.resize(8192, 0x5A);
    v
}

fn backup_dirs(bundle_dir: &Path) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = fs::read_dir(bundle_dir)
        .unwrap()
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.is_dir()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("config_backup_"))
                    .unwrap_or(false)
        })
        .collect();
    dirs.sort();
    dirs
}

#[test]
fn no_windows_exe_never_fakes_exe_from_mach_o() {
    let tmp = TempDir::new("no_win");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    ensure_config_files(&config).unwrap();
    // Non-PE binaries (Mach-O magic) with and without .exe suffix must be rejected.
    fs::write(deploy.join("newyear-party-hall"), b"\xcf\xfa\xed\xfe fake mach-o").unwrap();
    fs::write(deploy.join("newyear-party-hall.exe"), b"\xcf\xfa\xed\xfe renamed mach-o").unwrap();

    let guard = AmbientSearchGuard::disable();
    let out_root = tmp.path().join("out");
    let report = export_deploy_bundle(&config, &out_root).unwrap();
    drop(guard);

    let bundle = out_root.join(BUNDLE_DIR_NAME);
    // Source non-PE files are left untouched, and never copied/renamed into target .exe.
    assert_eq!(fs::read(deploy.join("newyear-party-hall.exe")).unwrap(), b"\xcf\xfa\xed\xfe renamed mach-o");
    assert!(deploy.join("newyear-party-hall").is_file());
    assert!(!bundle.join("newyear-party-hall.exe").exists());
    assert!(!report.windows_exe_bundled);
    assert!(!report.exe_bundled);
    assert!(report.windows_exe_file.is_empty());
    assert!(report
        .warnings
        .iter()
        .any(|w| w.contains("未找到 Windows 版 newyear-party-hall.exe")));
}

#[test]
fn valid_pe_exe_and_webview2_installer_are_bundled() {
    let tmp = TempDir::new("with_pe");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    ensure_config_files(&config).unwrap();
    fs::write(deploy.join("newyear-party-hall.exe"), fake_pe_bytes()).unwrap();
    fs::write(deploy.join("party-config-tool.exe"), fake_pe_bytes()).unwrap();
    let installer_src = deploy.join("windows-runtime/MicrosoftEdgeWebView2RuntimeInstallerX64.exe");
    fs::create_dir_all(installer_src.parent().unwrap()).unwrap();
    fs::write(&installer_src, vec![0x4Du8; 1024 * 1024 + 128]).unwrap();

    let out_root = tmp.path().join("out");
    let report = export_deploy_bundle(&config, &out_root).unwrap();
    let bundle = out_root.join(BUNDLE_DIR_NAME);
    assert!(report.windows_exe_bundled);
    assert!(report.exe_bundled);
    assert_eq!(report.windows_exe_file, "newyear-party-hall.exe");
    assert_eq!(fs::read(bundle.join("newyear-party-hall.exe")).unwrap(), fake_pe_bytes());
    assert!(bundle.join("party-config-tool.exe").is_file());
    assert!(report.webview2_installer_bundled);
    assert!(bundle.join("MicrosoftEdgeWebView2RuntimeInstallerX64.exe").is_file());
}

#[test]
fn existing_target_pe_exe_is_kept_when_no_source_exe() {
    let tmp = TempDir::new("keep_dst_exe");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    ensure_config_files(&config).unwrap();
    let out_root = tmp.path().join("out");
    let bundle = out_root.join(BUNDLE_DIR_NAME);
    fs::create_dir_all(&bundle).unwrap();
    fs::write(bundle.join("newyear-party-hall.exe"), fake_pe_bytes()).unwrap();

    let guard = AmbientSearchGuard::disable();
    let report = export_deploy_bundle(&config, &out_root).unwrap();
    drop(guard);
    assert!(report.windows_exe_bundled);
    assert!(report.warnings.iter().any(|w| w.contains("沿用")));
    assert_eq!(fs::read(bundle.join("newyear-party-hall.exe")).unwrap(), fake_pe_bytes());
}

#[test]
fn existing_target_files_preserved_and_overwritten_json_backed_up() {
    let tmp = TempDir::new("preserve");
    let src_deploy = tmp.path().join("src_deploy");
    let src_config = src_deploy.join("config");
    ensure_config_files(&src_config).unwrap();

    let out_root = tmp.path().join("usb");
    let bundle = out_root.join(BUNDLE_DIR_NAME);
    fs::create_dir_all(bundle.join("config")).unwrap();
    fs::create_dir_all(bundle.join("logs")).unwrap();
    fs::create_dir_all(bundle.join("media")).unwrap();

    fs::write(bundle.join("config/extra_custom.json"), br#"{"keep":true}"#).unwrap();
    fs::write(bundle.join("logs/keep.log"), b"keep this log").unwrap();
    fs::write(bundle.join("media/manual_keep.mp4"), b"manual media").unwrap();

    let default_words = fs::read(src_config.join("words.json")).unwrap();
    let mut old_words = default_words.clone();
    old_words.extend_from_slice(b"\n");
    fs::write(bundle.join("config/words.json"), &old_words).unwrap();

    let report = export_deploy_bundle(&src_config, &bundle).unwrap();
    assert!(report.preserved_existing_files);
    assert_eq!(fs::read(bundle.join("config/extra_custom.json")).unwrap(), br#"{"keep":true}"#);
    assert_eq!(fs::read(bundle.join("logs/keep.log")).unwrap(), b"keep this log");
    assert_eq!(fs::read(bundle.join("media/manual_keep.mp4")).unwrap(), b"manual media");
    assert_eq!(fs::read(bundle.join("config/words.json")).unwrap(), default_words);

    let backups = backup_dirs(&bundle);
    assert_eq!(backups.len(), 1, "expected one config backup dir: {backups:?}");
    assert_eq!(fs::read(backups[0].join("words.json")).unwrap(), old_words);

    // Unchanged re-export must not create another backup dir.
    let report2 = export_deploy_bundle(&src_config, &bundle).unwrap();
    assert_eq!(report2.config_files, CONFIG_FILES.len() as u32);
    assert_eq!(backup_dirs(&bundle).len(), 1);
}

#[test]
fn in_place_export_skips_self_copies_without_data_loss() {
    let tmp = TempDir::new("in_place");
    let bundle = tmp.path().join(BUNDLE_DIR_NAME);
    let config = bundle.join("config");
    ensure_config_files(&config).unwrap();
    fs::write(config.join("extra_custom.json"), br#"{"local":1}"#).unwrap();
    fs::create_dir_all(bundle.join("media/music")).unwrap();
    fs::write(bundle.join("media/music/local_bgm.mp3"), b"local bgm bytes").unwrap();

    let report = export_deploy_bundle(&config, &bundle).unwrap();
    assert_eq!(PathBuf::from(&report.bundle_dir), bundle);
    assert!(report.skipped_self_copies >= CONFIG_FILES.len() as u32);
    for name in CONFIG_FILES {
        assert!(config.join(name).is_file(), "missing config after in-place export: {name}");
    }
    assert_eq!(fs::read(config.join("extra_custom.json")).unwrap(), br#"{"local":1}"#);
    assert_eq!(fs::read(bundle.join("media/music/local_bgm.mp3")).unwrap(), b"local bgm bytes");
    assert!(backup_dirs(&bundle).is_empty());
}

#[test]
fn full_media_tree_copied_including_unreferenced_bgm_and_excluding_junk() {
    let tmp = TempDir::new("media_tree");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    ensure_config_files(&config).unwrap();
    fs::create_dir_all(deploy.join("media/music")).unwrap();
    fs::write(deploy.join("media/music/extra_bgm.mp3"), b"unreferenced bgm").unwrap();
    fs::write(deploy.join("media/music/bayouzi_bgm.mp3"), b"bayouzi bgm").unwrap();
    fs::write(deploy.join("media/.DS_Store"), b"junk").unwrap();

    #[cfg(unix)]
    {
        let outside = tmp.path().join("outside_secret.mp3");
        fs::write(&outside, b"outside").unwrap();
        std::os::unix::fs::symlink(&outside, deploy.join("media/music/linked.mp3")).unwrap();
    }

    let out_root = tmp.path().join("out");
    let report = export_deploy_bundle(&config, &out_root).unwrap();
    let bundle = out_root.join(BUNDLE_DIR_NAME);
    assert_eq!(fs::read(bundle.join("media/music/extra_bgm.mp3")).unwrap(), b"unreferenced bgm");
    assert_eq!(fs::read(bundle.join("media/music/bayouzi_bgm.mp3")).unwrap(), b"bayouzi bgm");
    assert!(report.copied_media.iter().any(|r| r == "media/music/extra_bgm.mp3"));
    assert!(!bundle.join("media/.DS_Store").exists());
    #[cfg(unix)]
    {
        assert!(!bundle.join("media/music/linked.mp3").exists());
        assert!(report.warnings.iter().any(|w| w.contains("符号链接")));
    }
}

#[test]
fn launch_scripts_have_strict_crlf_and_expected_bom() {
    let scripts_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts");
    let bat = fs::read(scripts_dir.join("启动晚会大屏.bat")).unwrap();
    assert!(!bat.starts_with(b"\xef\xbb\xbf"), "bat must have no BOM");
    assert!(!bat.windows(2).any(|w| w == b"\r\r"), "bat CRCR");
    assert!(!bat.windows(3).any(|w| w == b"\r\r\n"), "bat CRCRLF");
    assert!(!bat.iter().enumerate().any(|(i, &b)| b == b'\n' && (i == 0 || bat[i - 1] != b'\r')), "bat lone LF");
    assert!(bat.windows(b"newyear-party-hall.exe".len()).any(|w| w == b"newyear-party-hall.exe"));

    let ps1 = fs::read(scripts_dir.join("start-hall.ps1")).unwrap();
    assert!(ps1.starts_with(b"\xef\xbb\xbf"), "ps1 must have UTF-8 BOM");
    assert!(!ps1.windows(3).any(|w| w == b"\r\r\n"), "ps1 CRCRLF");
    assert!(!ps1.iter().enumerate().any(|(i, &b)| b == b'\n' && (i == 0 || ps1[i - 1] != b'\r')), "ps1 lone LF");

    let txt = fs::read(scripts_dir.join("使用说明.txt")).unwrap();
    assert!(!txt.iter().enumerate().any(|(i, &b)| b == b'\n' && (i == 0 || txt[i - 1] != b'\r')), "txt lone LF");
}
