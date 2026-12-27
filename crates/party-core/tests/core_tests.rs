use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};

use party_core::backup::*;
use party_core::export::*;
use party_core::lottery::*;
use party_core::models::*;
use party_core::storage::*;
use serde::Serialize;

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
            "party_core_{tag}_{}_{}_{}",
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

fn write_json<T: Serialize>(dir: &Path, name: &str, value: &T) {
    write_json_atomic(&dir.join(name), value).unwrap();
}

fn prize(id: &str, rarity: Rarity, stock: u32, weight: u32) -> Prize {
    Prize {
        id: id.into(),
        name: format!("奖品-{id}"),
        rarity,
        initial_stock: stock,
        stock,
        weight,
        enabled: true,
        group: "测试组".into(),
        description: String::new(),
        allow_in_batch: true,
        pity_eligible: true,
        sort_order: 1,
    }
}

fn set_prizes(dir: &Path, prizes: Vec<Prize>) {
    save_prizes_in_dir(dir, prizes).unwrap();
}

fn set_settings(dir: &Path, mutate: impl FnOnce(&mut Settings)) {
    let mut settings = load_config_in_dir(dir).unwrap().settings;
    mutate(&mut settings);
    save_settings_in_dir(dir, settings).unwrap();
}

fn set_state(dir: &Path, state: &State) {
    write_json(dir, "state.json", state);
}

#[test]
fn creates_all_defaults_and_reads_bom() {
    let tmp = TempDir::new("defaults");
    let lock = ConfigLock::at(tmp.path());
    let payload = lock.run(load_config_in_dir).unwrap();

    for name in CONFIG_FILES {
        assert!(tmp.path().join(name).is_file(), "missing {name}");
    }
    assert_eq!(payload.settings.schema_version, 2);
    assert_eq!(payload.settings.event_title, "2027 元旦联欢会");
    assert_eq!(payload.prizes.len(), 10);
    assert!(payload.prizes.iter().all(|p| p.initial_stock == p.stock));
    assert!(payload.words.draw_guess.len() >= 30);
    assert!(payload.words.bomb_pass.len() >= 24);
    assert!(payload.words.charades.len() >= 30);
    assert!(payload.words.quiz.len() >= 22);
    assert!(payload.words.idiom_chain.len() >= 24);
    assert!(payload.words.emoji_guess.len() >= 24);
    assert!(payload.words.would_you_rather.len() >= 20);
    assert!(payload.words.blessings_presets.len() >= 20);
    assert!(payload.history.is_empty());
    assert!(payload.blessings.is_empty());
    assert!(payload.roster.is_empty());
    assert!(payload.warnings.is_empty(), "{:?}", payload.warnings);

    let prizes_path = tmp.path().join("prizes.json");
    let original = fs::read_to_string(&prizes_path).unwrap();
    fs::write(&prizes_path, format!("\u{FEFF}{original}")).unwrap();
    let reloaded = lock.run(load_config_in_dir).unwrap();
    assert_eq!(reloaded.prizes.len(), 10);
}

#[test]
fn legacy_words_and_prizes_get_defaults() {
    let tmp = TempDir::new("legacy");
    ensure_config_files(tmp.path()).unwrap();
    let legacy_words = serde_json::json!({
        "draw_guess": ["旧画猜"],
        "bomb_pass": ["旧传福"],
        "charades": ["旧比划"],
        "quiz": [{ "question": "旧题", "answer": "旧答案" }]
    });
    write_json(tmp.path(), "words.json", &legacy_words);
    let legacy_prizes = serde_json::json!([
        { "id": "old", "name": "旧奖品", "rarity": "SR", "stock": 7, "weight": 9 }
    ]);
    write_json(tmp.path(), "prizes.json", &legacy_prizes);

    let payload = load_config_in_dir(tmp.path()).unwrap();
    assert_eq!(payload.words.draw_guess, vec!["旧画猜"]);
    assert_eq!(payload.words.quiz[0].category, "");
    assert!(payload.words.idiom_chain.len() >= 24);
    assert!(payload.words.emoji_guess.len() >= 24);
    assert!(payload.words.would_you_rather.len() >= 20);
    assert!(payload.words.blessings_presets.len() >= 20);

    let p = &payload.prizes[0];
    assert_eq!(p.initial_stock, 7);
    assert_eq!(p.stock, 7);
    assert!(p.enabled);
    assert!(p.allow_in_batch);
    assert!(p.pity_eligible);
    assert_eq!(p.sort_order, 1);
}

#[test]
fn validation_rejects_bad_settings_without_writing() {
    let tmp = TempDir::new("validate");
    ensure_config_files(tmp.path()).unwrap();
    let before = fs::read(tmp.path().join("settings.json")).unwrap();
    let mut bad = Settings::default();
    bad.default_volume = 1.8;
    bad.lottery.ssr_pity_threshold = 0;
    bad.lottery.ur_pity_threshold = 0;
    bad.lottery.enabled_modes.clear();
    bad.lottery.default_batch_size = 3;
    bad.games.bomb_pass_min_sec = 50;
    bad.games.bomb_pass_max_sec = 10;
    let err = save_settings_in_dir(tmp.path(), bad).unwrap_err();
    assert!(err.contains("配置校验失败"));
    assert_eq!(fs::read(tmp.path().join("settings.json")).unwrap(), before);

    let mut bad_prizes = vec![prize("dup", Rarity::R, 1, 1), prize("dup", Rarity::R, 1, 1)];
    bad_prizes[1].name.clear();
    assert!(save_prizes_in_dir(tmp.path(), bad_prizes).is_err());

    let report = validate_config_in_dir(tmp.path());
    assert!(report.ok);
}

#[test]
fn batch_draws_atomically_and_reports_partial() {
    let tmp = TempDir::new("batch");
    ensure_config_files(tmp.path()).unwrap();
    set_prizes(
        tmp.path(),
        vec![prize("a", Rarity::R, 3, 10), prize("b", Rarity::SR, 2, 20)],
    );

    let batch = draw_batch_in_dir(tmp.path(), "幸运大转盘", 5, Some("第一组")).unwrap();
    assert_eq!(batch.drawn, 5);
    assert_eq!(batch.results.len(), 5);
    assert!(!batch.partial);
    assert!(batch
        .results
        .iter()
        .all(|r| r.entry.winner_name == "第一组"));
    assert!(batch.prizes.iter().all(|p| p.stock == 0));
    assert_eq!(batch.history.len(), 5);
    assert_eq!(batch.state.total_draws, 5);
    assert!(batch
        .results
        .iter()
        .all(|r| r.entry.batch_id == batch.batch_id));

    let before = fs::read(tmp.path().join("history.json")).unwrap();
    assert!(draw_batch_in_dir(tmp.path(), "红包福气墙", 1, None).is_err());
    assert_eq!(fs::read(tmp.path().join("history.json")).unwrap(), before);

    set_prizes(tmp.path(), vec![prize("c", Rarity::SSR, 3, 5)]);
    let partial = draw_batch_in_dir(tmp.path(), "九宫格盲盒", 10, None).unwrap();
    assert_eq!(partial.drawn, 3);
    assert!(partial.partial);
    assert!(partial.message.as_deref().unwrap().contains("实抽 3/10"));
    assert_eq!(partial.prizes[0].stock, 0);
    assert_eq!(partial.history.len(), 8);

    assert!(draw_batch_in_dir(tmp.path(), "x", 0, None).is_err());
    assert!(draw_batch_in_dir(tmp.path(), "x", 21, None).is_err());
}

#[test]
fn batch_no_repeat_falls_back_with_notice() {
    let tmp = TempDir::new("norepeat");
    ensure_config_files(tmp.path()).unwrap();
    set_settings(tmp.path(), |s| s.lottery.allow_repeat_in_batch = false);
    set_prizes(tmp.path(), vec![prize("only", Rarity::R, 5, 1)]);
    let batch = draw_batch_in_dir(tmp.path(), "卷轴开箱", 3, None).unwrap();
    assert_eq!(batch.drawn, 3);
    assert!(batch.message.as_deref().unwrap_or("").contains("允许重复"));
    assert_eq!(batch.prizes[0].stock, 2);
}

#[test]
fn pity_state_machine_handles_ssr_ur_and_normal() {
    let tmp = TempDir::new("pity");
    ensure_config_files(tmp.path()).unwrap();
    set_settings(tmp.path(), |s| {
        s.lottery.enable_pity = true;
        s.lottery.ssr_pity_threshold = 2;
        s.lottery.ur_pity_threshold = 4;
    });

    let mut ur = prize("ur", Rarity::UR, 5, 1);
    ur.pity_eligible = false;
    let ssr = prize("ssr", Rarity::SSR, 5, 1);
    let r = prize("r", Rarity::R, 20, 100);
    set_prizes(tmp.path(), vec![ur.clone(), ssr.clone(), r.clone()]);
    set_state(
        tmp.path(),
        &State {
            pity_since_ssr: 1,
            pity_since_ur: 0,
            total_draws: 0,
            last_backup_at: String::new(),
        },
    );
    let res = draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    assert_eq!(res.prize.rarity, Rarity::SSR);
    assert!(res.entry.pity_triggered);
    assert_eq!(res.state.pity_since_ssr, 0);
    assert_eq!(res.state.pity_since_ur, 1);

    ur.pity_eligible = true;
    set_prizes(tmp.path(), vec![ur, ssr, r]);
    set_state(
        tmp.path(),
        &State {
            pity_since_ssr: 0,
            pity_since_ur: 3,
            total_draws: 1,
            last_backup_at: String::new(),
        },
    );
    let res = draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    assert_eq!(res.prize.rarity, Rarity::UR);
    assert!(res.entry.pity_triggered);
    assert_eq!(res.state.pity_since_ssr, 0);
    assert_eq!(res.state.pity_since_ur, 0);

    set_prizes(tmp.path(), vec![prize("r", Rarity::R, 10, 10)]);
    set_state(tmp.path(), &State::default());
    let res = draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    assert_eq!(res.prize.rarity, Rarity::R);
    assert!(!res.entry.pity_triggered);
    assert_eq!(res.state.pity_since_ssr, 1);
    assert_eq!(res.state.pity_since_ur, 1);

    set_state(
        tmp.path(),
        &State {
            pity_since_ssr: 0,
            pity_since_ur: 3,
            total_draws: 2,
            last_backup_at: String::new(),
        },
    );
    let res = draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    assert_eq!(res.prize.rarity, Rarity::R);
    assert!(!res.entry.pity_triggered);
    assert_eq!(res.state.pity_since_ur, 4);
}

#[test]
fn undo_restores_stock_once_and_supports_legacy_last() {
    let tmp = TempDir::new("undo");
    ensure_config_files(tmp.path()).unwrap();
    set_prizes(tmp.path(), vec![prize("p", Rarity::R, 2, 1)]);
    let first = draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    let second = draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    assert_eq!(first.prizes[0].stock, 1);

    let undone = undo_draw_by_id_in_dir(tmp.path(), &first.entry.record_id).unwrap();
    assert!(undone.record.undone);
    assert!(undone.stock_restored);
    assert_eq!(undone.prizes[0].stock, 1);
    assert!(undo_draw_by_id_in_dir(tmp.path(), &first.entry.record_id).is_err());

    let last = undo_last_draw_in_dir(tmp.path()).unwrap();
    assert_eq!(last.record.record_id, second.entry.record_id);
    assert_eq!(last.prizes[0].stock, 2);
    assert!(undo_last_draw_in_dir(tmp.path()).is_err());

    let legacy = vec![HistoryEntry {
        record_id: String::new(),
        batch_id: String::new(),
        timestamp: "2025-01-01 00:00:00".into(),
        prize_id: "p".into(),
        prize_name: "奖品-p".into(),
        rarity: Rarity::R,
        mode: "旧版".into(),
        winner_name: String::new(),
        pity_triggered: false,
        undone: false,
    }];
    write_json(tmp.path(), "history.json", &legacy);
    let undone = undo_last_draw_in_dir(tmp.path()).unwrap();
    assert!(undone.record.undone);
    assert_eq!(undone.prizes[0].stock, 3);
}

#[test]
fn reset_history_backs_up_and_restores_initial_stock() {
    let tmp = TempDir::new("reset");
    ensure_config_files(tmp.path()).unwrap();
    set_prizes(tmp.path(), vec![prize("p", Rarity::SSR, 3, 1)]);
    draw_batch_in_dir(tmp.path(), "测试", 2, None).unwrap();
    assert_eq!(load_config_in_dir(tmp.path()).unwrap().prizes[0].stock, 1);

    let payload = reset_history_in_dir(tmp.path(), true).unwrap();
    assert!(payload.history.is_empty());
    assert_eq!(payload.prizes[0].stock, 3);
    let backups = list_backups_in_dir(tmp.path()).unwrap();
    assert_eq!(backups.len(), 1);
    assert_eq!(backups[0].tag, "auto_reset");
    let snapshot_history: Vec<HistoryEntry> = read_json_file(
        &tmp.path()
            .join("backups")
            .join(&backups[0].name)
            .join("history.json"),
    )
    .unwrap();
    assert_eq!(snapshot_history.len(), 2);
    assert!(!payload.state.last_backup_at.is_empty());
}

#[test]
fn backup_restore_creates_protection_snapshot_and_rejects_bad_names() {
    let tmp = TempDir::new("backup");
    ensure_config_files(tmp.path()).unwrap();
    set_prizes(tmp.path(), vec![prize("p", Rarity::R, 2, 1)]);
    draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    let snap = create_backup_in_dir(tmp.path(), "before change").unwrap();
    assert_eq!(snap.tag, "before_change");

    set_prizes(tmp.path(), vec![prize("other", Rarity::UR, 9, 1)]);
    let restored = restore_backup_in_dir(tmp.path(), &snap.name).unwrap();
    assert_eq!(restored.prizes[0].id, "p");
    assert_eq!(restored.history.len(), 1);
    let backups = list_backups_in_dir(tmp.path()).unwrap();
    assert!(backups.iter().any(|b| b.tag == "pre_restore"));
    assert!(backups.iter().any(|b| b.name == snap.name));

    assert!(restore_backup_in_dir(tmp.path(), "../evil").is_err());
    assert!(restore_backup_in_dir(tmp.path(), "nope").is_err());
}

#[test]
fn csv_exports_have_bom_headers_and_escaping() {
    let tmp = TempDir::new("csv");
    ensure_config_files(tmp.path()).unwrap();
    let mut special = prize("p", Rarity::UR, 1, 1);
    special.name = "礼,物\"盒\n特别版".into();
    set_prizes(tmp.path(), vec![special]);
    draw_single_in_dir(tmp.path(), "测试,玩法", Some("小明")).unwrap();
    add_blessing_in_dir(
        tmp.path(),
        "三班",
        "新年快乐, \"万事\"如意\n冲呀",
        "上岸",
        Some("#c82828"),
        true,
    )
    .unwrap();

    let history_path = export_history_csv_in_dir(tmp.path()).unwrap();
    let bytes = fs::read(&history_path).unwrap();
    assert_eq!(&bytes[..3], &[0xEF, 0xBB, 0xBF]);
    let text = String::from_utf8(bytes[3..].to_vec()).unwrap();
    assert!(
        text.contains("记录ID,批次ID,时间,奖品ID,奖品名称,稀有度,玩法,中奖人,触发保底,是否撤销")
    );
    assert!(text.contains("\"礼,物\"\"盒\n特别版\""));
    assert!(text.contains("\"测试,玩法\""));

    let blessing_path = export_blessings_csv_in_dir(tmp.path()).unwrap();
    let bytes = fs::read(&blessing_path).unwrap();
    assert_eq!(&bytes[..3], &[0xEF, 0xBB, 0xBF]);
    let text = String::from_utf8(bytes[3..].to_vec()).unwrap();
    assert!(text.contains("ID,作者,祝福内容,关键词,卡片颜色,提交时间,是否展示"));
    assert!(text.contains("\"新年快乐, \"\"万事\"\"如意\n冲呀\""));
}

#[test]
fn signature_changes_on_save_and_manual_edit() {
    let tmp = TempDir::new("signature");
    ensure_config_files(tmp.path()).unwrap();
    let first = config_signature(tmp.path()).unwrap();
    set_settings(tmp.path(), |s| s.event_title = "新标题".into());
    let second = config_signature(tmp.path()).unwrap();
    assert_ne!(first, second);

    let settings_path = tmp.path().join("settings.json");
    let mut raw = fs::read_to_string(&settings_path).unwrap();
    raw.push_str("\n");
    fs::write(&settings_path, raw).unwrap();
    let third = config_signature(tmp.path()).unwrap();
    assert_ne!(second, third);
}

#[test]
fn blessings_and_roster_operations_work() {
    let tmp = TempDir::new("bless");
    ensure_config_files(tmp.path()).unwrap();
    let list = add_blessing_in_dir(tmp.path(), "", "  新年加油  ", "", Some("bad"), false).unwrap();
    assert_eq!(list.len(), 1);
    assert!(!list[0].approved);
    assert_eq!(list[0].author, "匿名同学");
    assert_eq!(list[0].color, "#c82828");
    let id = list[0].id.clone();
    let list = toggle_blessing_approved_in_dir(tmp.path(), &id, true).unwrap();
    assert!(list[0].approved);
    assert!(toggle_blessing_approved_in_dir(tmp.path(), "missing", true).is_err());
    assert!(delete_blessing_in_dir(tmp.path(), &id).unwrap().is_empty());
    assert!(delete_blessing_in_dir(tmp.path(), &id).is_err());
    add_blessing_in_dir(tmp.path(), "a", "b", "c", None, false).unwrap();
    assert!(clear_blessings_in_dir(tmp.path()).unwrap().is_empty());

    let roster = vec![
        RosterMember {
            id: "s1".into(),
            name: "甲".into(),
            group: "第一组".into(),
            seat_no: "01".into(),
            won_count: 0,
            excluded: false,
        },
        RosterMember {
            id: "s2".into(),
            name: "乙".into(),
            group: "第二组".into(),
            seat_no: "02".into(),
            won_count: 0,
            excluded: false,
        },
    ];
    save_roster_in_dir(tmp.path(), roster).unwrap();
    let picked = pick_random_member_in_dir(tmp.path(), Some("第一组"), false).unwrap();
    assert_eq!(picked.member.id, "s1");
    assert_eq!(picked.member.won_count, 1);
    assert!(pick_random_member_in_dir(tmp.path(), Some("第一组"), true).is_err());
    assert!(pick_random_member_in_dir(tmp.path(), Some("不存在"), false).is_err());
}

#[test]
fn concurrent_draws_never_oversell() {
    let tmp = TempDir::new("concurrent");
    ensure_config_files(tmp.path()).unwrap();
    set_prizes(tmp.path(), vec![prize("p", Rarity::R, 5, 1)]);
    let lock = Arc::new(ConfigLock::at(tmp.path()));
    let mut handles = Vec::new();
    for _ in 0..12 {
        let lock = Arc::clone(&lock);
        handles.push(thread::spawn(move || {
            lock.run(|dir| draw_single_in_dir(dir, "并发", None))
                .is_ok()
        }));
    }
    let ok_count = handles
        .into_iter()
        .map(|h| h.join().unwrap())
        .filter(|ok| *ok)
        .count();
    assert_eq!(ok_count, 5);
    let payload = load_config_in_dir(tmp.path()).unwrap();
    assert_eq!(payload.prizes[0].stock, 0);
    assert_eq!(payload.history.len(), 5);
    assert_eq!(payload.state.total_draws, 5);
}
