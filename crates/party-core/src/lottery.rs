use std::collections::HashSet;
use std::path::Path;

use chrono::Local;
use rand::Rng;

use crate::models::*;
use crate::storage::{
    commit_files, ensure_config_files, load_config_in_dir, read_stored, serialize_pretty,
};

fn weighted_pick(candidates: &[usize], prizes: &[Prize], rng: &mut impl Rng) -> Option<usize> {
    let total: u64 = candidates
        .iter()
        .map(|idx| prizes[*idx].weight as u64)
        .sum();
    if total == 0 {
        return None;
    }
    let mut roll = rng.gen_range(0..total);
    for idx in candidates {
        let weight = prizes[*idx].weight as u64;
        if roll < weight {
            return Some(*idx);
        }
        roll -= weight;
    }
    candidates.last().copied()
}

fn base_candidates(
    prizes: &[Prize],
    batch: bool,
    allow_repeat: bool,
    selected_ids: &HashSet<String>,
) -> (Vec<usize>, Vec<usize>) {
    let all: Vec<usize> = prizes
        .iter()
        .enumerate()
        .filter(|(_, p)| p.is_drawable() && (!batch || p.allow_in_batch))
        .map(|(idx, _)| idx)
        .collect();
    if batch && !allow_repeat {
        let filtered = all
            .iter()
            .copied()
            .filter(|idx| !selected_ids.contains(&prizes[*idx].id))
            .collect();
        (filtered, all)
    } else {
        (all.clone(), all)
    }
}

fn apply_rarity_to_state(state: &mut State, rarity: Rarity) {
    match rarity {
        Rarity::UR => {
            state.pity_since_ssr = 0;
            state.pity_since_ur = 0;
        }
        Rarity::SSR => {
            state.pity_since_ssr = 0;
            state.pity_since_ur = state.pity_since_ur.saturating_add(1);
        }
        Rarity::R | Rarity::SR => {
            state.pity_since_ssr = state.pity_since_ssr.saturating_add(1);
            state.pity_since_ur = state.pity_since_ur.saturating_add(1);
        }
    }
}

fn next_sequences(history: &[HistoryEntry], compact: &str) -> (u32, u32) {
    let rec_prefix = format!("rec_{compact}_");
    let batch_prefix = format!("batch_{compact}_");
    let rec_max = history
        .iter()
        .filter_map(|h| h.record_id.strip_prefix(&rec_prefix)?.parse::<u32>().ok())
        .max()
        .unwrap_or(0);
    let batch_max = history
        .iter()
        .filter_map(|h| h.batch_id.strip_prefix(&batch_prefix)?.parse::<u32>().ok())
        .max()
        .unwrap_or(0);
    (rec_max + 1, batch_max + 1)
}

/// Runs the whole batch inside one lock-held, in-memory transaction and only
/// commits prizes/history/state once at least one prize was actually drawn.
pub fn draw_batch_in_dir(
    dir: &Path,
    mode: &str,
    count: u32,
    winner_name: Option<&str>,
) -> Result<DrawBatchResult, String> {
    if !(1..=20).contains(&count) {
        return Err("连抽数量必须在 1 到 20 之间".into());
    }
    ensure_config_files(dir)?;
    let stored = read_stored(dir)?;
    let settings = stored.settings.runtime_safe();
    let mut prizes = stored.prizes;
    let mut history = stored.history;
    let mut state = stored.state;
    let batch = count > 1;
    let mode_label = {
        let trimmed = mode.trim();
        if trimmed.is_empty() {
            "未知模式".to_string()
        } else {
            trimmed.to_string()
        }
    };
    let winner = winner_name.unwrap_or("").trim().to_string();
    let now = Local::now();
    let compact = now.format("%Y%m%d%H%M%S").to_string();
    let timestamp = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let (rec_start, batch_seq) = next_sequences(&history, &compact);
    let batch_id = format!("batch_{compact}_{batch_seq:02}");
    let mut record_seq = rec_start;
    let mut selected_ids: HashSet<String> = HashSet::new();
    let mut repeat_notice_sent = false;
    let mut notices: Vec<String> = Vec::new();
    let mut results: Vec<DrawOutcome> = Vec::new();
    let mut rng = rand::thread_rng();

    for _ in 0..count {
        let (mut candidates, all_candidates) = base_candidates(
            &prizes,
            batch,
            settings.lottery.allow_repeat_in_batch,
            &selected_ids,
        );
        if candidates.is_empty() {
            if batch && !settings.lottery.allow_repeat_in_batch && !all_candidates.is_empty() {
                candidates = all_candidates;
                if !repeat_notice_sent {
                    notices.push("同批不重复候选已用尽，剩余抽取已自动允许重复".into());
                    repeat_notice_sent = true;
                }
            } else {
                break;
            }
        }

        let mut forced: Option<&str> = None;
        if settings.lottery.enable_pity {
            if state.pity_since_ur.saturating_add(1) >= settings.lottery.ur_pity_threshold {
                let ur_pool: Vec<usize> = candidates
                    .iter()
                    .copied()
                    .filter(|idx| {
                        let p = &prizes[*idx];
                        p.rarity == Rarity::UR && p.pity_eligible
                    })
                    .collect();
                if !ur_pool.is_empty() {
                    candidates = ur_pool;
                    forced = Some("UR");
                }
            }
            if forced.is_none()
                && state.pity_since_ssr.saturating_add(1) >= settings.lottery.ssr_pity_threshold
            {
                let high_pool: Vec<usize> = candidates
                    .iter()
                    .copied()
                    .filter(|idx| {
                        let p = &prizes[*idx];
                        p.rarity.rank() >= Rarity::SSR.rank() && p.pity_eligible
                    })
                    .collect();
                if !high_pool.is_empty() {
                    candidates = high_pool;
                    forced = Some("SSR+");
                }
            }
        }

        let Some(chosen_idx) = weighted_pick(&candidates, &prizes, &mut rng) else {
            break;
        };
        let rarity = prizes[chosen_idx].rarity;
        prizes[chosen_idx].stock = prizes[chosen_idx].stock.saturating_sub(1);
        let mut prize = prizes[chosen_idx].clone();
        prize.initial_stock = prizes[chosen_idx].initial_stock;
        apply_rarity_to_state(&mut state, rarity);
        state.total_draws = state.total_draws.saturating_add(1);
        selected_ids.insert(prize.id.clone());

        let record_id = format!("rec_{compact}_{record_seq:03}");
        record_seq += 1;
        let entry = HistoryEntry {
            record_id,
            batch_id: batch_id.clone(),
            timestamp: timestamp.clone(),
            prize_id: prize.id.clone(),
            prize_name: prize.name.clone(),
            rarity,
            mode: mode_label.clone(),
            winner_name: winner.clone(),
            pity_triggered: forced.is_some(),
            undone: false,
        };
        history.push(entry.clone());
        results.push(DrawOutcome { prize, entry });
    }

    if results.is_empty() {
        return Err("奖池库存已全部抽空！请在配置端补充库存后再试。".into());
    }

    let drawn = results.len() as u32;
    let partial = drawn < count;
    if partial {
        notices.push(format!("奖池已抽空，本次实抽 {drawn}/{count} 份"));
    }
    let message = if notices.is_empty() {
        None
    } else {
        Some(notices.join("；"))
    };

    let files = vec![
        ("prizes.json", serialize_pretty(&prizes)?),
        ("history.json", serialize_pretty(&history)?),
        ("state.json", serialize_pretty(&state)?),
    ];
    commit_files(dir, files)?;

    Ok(DrawBatchResult {
        batch_id,
        results,
        requested: count,
        drawn,
        partial,
        message,
        notices,
        prizes,
        history,
        state,
    })
}

pub fn draw_single_in_dir(
    dir: &Path,
    mode: &str,
    winner_name: Option<&str>,
) -> Result<DrawResult, String> {
    let batch = draw_batch_in_dir(dir, mode, 1, winner_name)?;
    let outcome = batch
        .results
        .into_iter()
        .next()
        .ok_or_else(|| "抽奖未返回结果".to_string())?;
    Ok(DrawResult {
        prize: outcome.prize,
        entry: outcome.entry,
        prizes: batch.prizes,
        history: batch.history,
        state: batch.state,
    })
}

fn undo_where(dir: &Path, record_id: Option<&str>) -> Result<UndoResult, String> {
    ensure_config_files(dir)?;
    let mut stored = read_stored(dir)?;
    let position = match record_id {
        Some(id) => {
            if id.trim().is_empty() {
                return Err("中奖记录 ID 不能为空".into());
            }
            stored
                .history
                .iter()
                .rposition(|h| h.record_id == id && !h.undone)
                .ok_or_else(|| "未找到可撤销的中奖记录（可能已被撤销）".to_string())?
        }
        None => stored
            .history
            .iter()
            .rposition(|h| !h.undone)
            .ok_or_else(|| "没有可撤销的中奖记录".to_string())?,
    };

    stored.history[position].undone = true;
    let record = stored.history[position].clone();
    let stock_restored =
        if let Some(prize) = stored.prizes.iter_mut().find(|p| p.id == record.prize_id) {
            prize.stock = prize.stock.saturating_add(1);
            true
        } else {
            false
        };
    let message = if stock_restored {
        None
    } else {
        Some("奖品已从奖池删除，仅撤销了中奖记录，未补回库存".into())
    };

    let mut files = vec![("history.json", serialize_pretty(&stored.history)?)];
    if stock_restored {
        files.push(("prizes.json", serialize_pretty(&stored.prizes)?));
    }
    commit_files(dir, files)?;

    Ok(UndoResult {
        record,
        prizes: stored.prizes,
        history: stored.history,
        state: stored.state,
        stock_restored,
        message,
    })
}

pub fn undo_draw_by_id_in_dir(dir: &Path, record_id: &str) -> Result<UndoResult, String> {
    undo_where(dir, Some(record_id))
}

pub fn undo_last_draw_in_dir(dir: &Path) -> Result<UndoResult, String> {
    undo_where(dir, None)
}

pub fn list_payload(dir: &Path) -> Result<AppConfigPayload, String> {
    load_config_in_dir(dir)
}
