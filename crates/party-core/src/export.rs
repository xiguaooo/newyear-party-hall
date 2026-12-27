use std::fs;
use std::path::{Path, PathBuf};

use chrono::Local;

use crate::storage::{ensure_config_files, read_stored, write_bytes_atomic};

pub const UTF8_BOM: [u8; 3] = [0xEF, 0xBB, 0xBF];

fn csv_cell(value: &str) -> String {
    let first = value.trim_start().chars().next();
    let is_formula = matches!(first, Some('=') | Some('+') | Some('-') | Some('@'));
    let owned;
    let text = if is_formula {
        owned = format!("'{value}");
        owned.as_str()
    } else {
        value
    };
    let must_quote = text.chars().any(|c| matches!(c, ',' | '"' | '\n' | '\r'));
    if must_quote {
        format!("\"{}\"", text.replace('"', "\"\""))
    } else {
        text.to_string()
    }
}

fn csv_bool(value: bool) -> &'static str {
    if value {
        "是"
    } else {
        "否"
    }
}

fn output_path(dir: &Path, stem: &str) -> Result<PathBuf, String> {
    let exports = dir.join("exports");
    fs::create_dir_all(&exports)
        .map_err(|e| format!("创建导出目录失败 ({}): {e}", exports.display()))?;
    let stamp = Local::now().format("%Y%m%d_%H%M%S").to_string();
    let mut candidate = exports.join(format!("{stem}_{stamp}.csv"));
    let mut seq = 2u32;
    while candidate.exists() {
        candidate = exports.join(format!("{stem}_{stamp}_{seq}.csv"));
        seq += 1;
    }
    Ok(candidate)
}

fn write_csv(path: &Path, rows: &[Vec<String>]) -> Result<String, String> {
    let mut body = String::new();
    for row in rows {
        let cells: Vec<String> = row.iter().map(|c| csv_cell(c)).collect();
        body.push_str(&cells.join(","));
        body.push_str("\r\n");
    }
    let mut bytes = Vec::with_capacity(body.len() + UTF8_BOM.len());
    bytes.extend_from_slice(&UTF8_BOM);
    bytes.extend_from_slice(body.as_bytes());
    write_bytes_atomic(path, &bytes)?;
    Ok(fs::canonicalize(path)
        .unwrap_or_else(|_| path.to_path_buf())
        .to_string_lossy()
        .into_owned())
}

pub fn export_history_csv_in_dir(dir: &Path) -> Result<String, String> {
    ensure_config_files(dir)?;
    let stored = read_stored(dir)?;
    let mut rows: Vec<Vec<String>> = vec![vec![
        "记录ID".into(),
        "批次ID".into(),
        "时间".into(),
        "奖品ID".into(),
        "奖品名称".into(),
        "稀有度".into(),
        "玩法".into(),
        "中奖人".into(),
        "触发保底".into(),
        "是否撤销".into(),
    ]];
    for h in &stored.history {
        rows.push(vec![
            h.record_id.clone(),
            h.batch_id.clone(),
            h.timestamp.clone(),
            h.prize_id.clone(),
            h.prize_name.clone(),
            h.rarity.to_string(),
            h.mode.clone(),
            h.winner_name.clone(),
            csv_bool(h.pity_triggered).into(),
            csv_bool(h.undone).into(),
        ]);
    }
    let path = output_path(dir, "history")?;
    write_csv(&path, &rows)
}

pub fn export_blessings_csv_in_dir(dir: &Path) -> Result<String, String> {
    ensure_config_files(dir)?;
    let stored = read_stored(dir)?;
    let mut rows: Vec<Vec<String>> = vec![vec![
        "ID".into(),
        "作者".into(),
        "祝福内容".into(),
        "关键词".into(),
        "卡片颜色".into(),
        "提交时间".into(),
        "是否展示".into(),
    ]];
    for b in &stored.blessings {
        rows.push(vec![
            b.id.clone(),
            b.author.clone(),
            b.content.clone(),
            b.keyword.clone(),
            b.color.clone(),
            b.timestamp.clone(),
            csv_bool(b.approved).into(),
        ]);
    }
    let path = output_path(dir, "blessings")?;
    write_csv(&path, &rows)
}
