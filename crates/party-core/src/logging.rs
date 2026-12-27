use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::Local;

use crate::media::party_root_for_config_dir;

pub fn log_dir_for_config_dir(config_dir: &Path) -> PathBuf {
    party_root_for_config_dir(config_dir).join("logs")
}

/// Appends a line to `logs/app_YYYYMMDD.log` beside the active config directory.
pub fn append_app_log(config_dir: &Path, message: &str) {
    let dir = log_dir_for_config_dir(config_dir);
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let now = Local::now();
    let path = dir.join(format!("app_{}.log", now.format("%Y%m%d")));
    let line = format!(
        "[{}] {}\n",
        now.format("%Y-%m-%d %H:%M:%S"),
        message.replace(['\r', '\n'], " ")
    );
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = file.write_all(line.as_bytes());
    }
}
