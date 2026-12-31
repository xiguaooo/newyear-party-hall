use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use party_core::backup::*;
use party_core::bundle::*;
use party_core::export::*;
use party_core::lottery::*;
use party_core::media::*;
use party_core::models::*;
use party_core::defaults;
use party_core::llm::{chat_completions_url, extract_chat_content, strip_code_fences};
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
        "idiom_chain": ["旧成语词库应被忽略"],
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

fn sample_program(id: &str, media_type: &str, media_path: &str) -> Program {
    Program {
        id: id.into(),
        order: 1,
        title: "开场大片".into(),
        author: "宣传委员 · 全班供稿".into(),
        category: "视频".into(),
        duration: "03:45".into(),
        description: "记录精彩瞬间".into(),
        media_type: media_type.into(),
        media_path: media_path.into(),
        cover_path: String::new(),
        enabled: true,
        ..Program::default()
    }
}

#[test]
fn programs_config_roundtrip_and_validation() {
    let tmp = TempDir::new("programs");
    let config = tmp.path().join("config");
    let payload = load_config_in_dir(&config).unwrap();
    assert_eq!(payload.programs.len(), defaults::programs().len());
    assert!(payload.programs.iter().any(|p| !p.slides.is_empty()));
    fs::write(config.join("programs.json"), "[]").unwrap();
    let payload = load_config_in_dir(&config).unwrap();
    assert!(payload.programs.is_empty());
    assert!(config.join("programs.json").is_file());

    let programs = vec![
        sample_program("prog_001", "video", "media/videos/prog_001.mp4"),
        Program {
            id: "prog_002".into(),
            order: 2,
            title: "诗朗诵".into(),
            media_type: "none".into(),
            ..Program::default()
        },
    ];
    let saved = save_programs_in_dir(&config, programs).unwrap();
    assert_eq!(saved.programs.len(), 2);
    assert_eq!(saved.programs[0].media_path, "media/videos/prog_001.mp4");
    assert_eq!(saved.programs[1].media_type, "none");
    assert!(validate_config_in_dir(&config).ok);

    let traversal = vec![sample_program("bad", "video", "../outside.mp4")];
    assert!(save_programs_in_dir(&config, traversal).is_err());
    let absolute = vec![sample_program("bad2", "video", "/etc/passwd")];
    assert!(save_programs_in_dir(&config, absolute).is_err());
    let wrong_root = vec![sample_program("bad3", "video", "videos/prog.mp4")];
    assert!(save_programs_in_dir(&config, wrong_root).is_err());
    let bad_type = vec![Program {
        id: "bad4".into(),
        title: "坏类型".into(),
        media_type: "gif".into(),
        ..Program::default()
    }];
    assert!(save_programs_in_dir(&config, bad_type).is_err());
    // Failed saves must not clobber the previously saved valid program list.
    assert_eq!(load_config_in_dir(&config).unwrap().programs.len(), 2);
}

#[test]
fn import_media_copies_into_media_and_blocks_traversal() {
    let tmp = TempDir::new("import_media");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    let source = tmp.path().join("开场素材.mp4");
    fs::write(&source, b"fake-video-content").unwrap();

    let imported = import_media_file(&config, source.to_str().unwrap(), "video", Some("prog_001")).unwrap();
    assert_eq!(imported.media_path, "media/videos/prog_001.mp4");
    assert!(deploy.join("media/videos/prog_001.mp4").is_file());
    assert_eq!(imported.size_bytes, 18);

    let second = import_media_file(&config, source.to_str().unwrap(), "video", Some("prog_001")).unwrap();
    assert_eq!(second.media_path, "media/videos/prog_001_2.mp4");

    let cover_src = tmp.path().join("cover.jpg");
    fs::write(&cover_src, b"cover-bytes").unwrap();
    let cover = import_media_file(&config, cover_src.to_str().unwrap(), "cover", Some("prog_001")).unwrap();
    assert_eq!(cover.media_path, "media/covers/prog_001.jpg");

    let bad_ext = tmp.path().join("evil.exe");
    fs::write(&bad_ext, b"nope").unwrap();
    assert!(import_media_file(&config, bad_ext.to_str().unwrap(), "video", None).is_err());
    assert!(import_media_file(&config, source.to_str().unwrap(), "unknown", None).is_err());

    assert!(resolve_media_path(&config, "media/../config/settings.json").is_err());
    assert!(resolve_media_path(&config, "/etc/passwd").is_err());
    assert!(resolve_media_path(&config, "config/settings.json").is_err());
    // Windows 风格反斜杠相对路径应归一化后放行，且解析结果仍落在 media/ 内。
    let backslash = resolve_media_path(&config, "media\\videos\\a.mp4").unwrap();
    assert!(backslash.ends_with("media/videos/a.mp4") || backslash.ends_with(r"media\videos\a.mp4"));
    // 反斜杠穿越必须继续拦截。
    assert!(resolve_media_path(&config, "media\\..\\config\\settings.json").is_err());
    assert!(resolve_media_path(&config, "..\\..\\etc\\passwd").is_err());
    assert!(resolve_media_path(&config, "media/videos/prog_001.mp4").is_ok());

    #[cfg(unix)]
    {
        let outside = tmp.path().join("outside.mp4");
        fs::write(&outside, b"secret").unwrap();
        std::os::unix::fs::symlink(&outside, deploy.join("media/videos/link.mp4")).unwrap();
        assert!(resolve_media_path(&config, "media/videos/link.mp4").is_err());
    }
}

#[test]
fn export_deploy_bundle_packages_config_media_scripts() {
    let tmp = TempDir::new("bundle");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    ensure_config_files(&config).unwrap();
    fs::create_dir_all(deploy.join("media/videos")).unwrap();
    fs::create_dir_all(deploy.join("media/covers")).unwrap();
    fs::write(deploy.join("media/videos/prog_001.mp4"), b"video-bytes").unwrap();
    fs::write(deploy.join("media/covers/prog_001.jpg"), b"cover-bytes").unwrap();
    fs::write(deploy.join("media/videos/unused.mp4"), b"unused").unwrap();
    fs::write(deploy.join("newyear-party-hall.exe"), b"MZ-fake-windows-pe-for-test").unwrap();

    let mut program = sample_program("prog_001", "video", "media/videos/prog_001.mp4");
    program.cover_path = "media/covers/prog_001.jpg".into();
    save_programs_in_dir(&config, vec![program]).unwrap();

    let preflight = check_program_media_in_dir(&config).unwrap();
    assert!(preflight.missing.is_empty(), "{:?}", preflight.missing);

    let out_root = tmp.path().join("out");
    let report = export_deploy_bundle(&config, &out_root).unwrap();
    let bundle = out_root.join("NewYearParty_2027_Bundle");
    assert_eq!(PathBuf::from(&report.bundle_dir), bundle);
    for name in CONFIG_FILES {
        assert!(bundle.join("config").join(name).is_file(), "missing bundle config {name}");
    }
    let bundle_programs: Vec<Program> = read_json_file(&bundle.join("config/programs.json")).unwrap();
    assert_eq!(bundle_programs.len(), 1);
    assert_eq!(bundle_programs[0].id, "prog_001");
    assert!(bundle.join("media/videos/prog_001.mp4").is_file());
    assert!(bundle.join("media/covers/prog_001.jpg").is_file());
    assert!(bundle.join("media/videos/unused.mp4").is_file());
    assert!(bundle.join("logs").is_dir());
    assert!(bundle.join("启动晚会大屏.bat").is_file());
    assert!(bundle.join("start-hall.ps1").is_file());
    assert!(bundle.join("start-hall.sh").is_file());
    assert!(bundle.join("使用说明.txt").is_file());
    assert!(bundle.join("newyear-party-hall.exe").is_file());
    assert!(bundle.join("config/.portable-config").is_file());
    assert_eq!(report.config_files, CONFIG_FILES.len() as u32);
    assert!(report.exe_bundled);
    assert_eq!(report.copied_media.len(), 3);

    // Missing enabled media must be surfaced by both preflight and export.
    let missing = vec![sample_program("prog_missing", "audio", "media/audio/nope.mp3")];
    save_programs_in_dir(&config, missing).unwrap();
    let preflight = check_program_media_in_dir(&config).unwrap();
    assert_eq!(preflight.missing.len(), 1);
    assert_eq!(preflight.missing[0].path, "media/audio/nope.mp3");
    let report2 = export_deploy_bundle(&config, &out_root).unwrap();
    assert_eq!(report2.missing_media.len(), 1);
    assert!(report2.warnings.iter().any(|w| w.contains("缺失")));
}

fn http_request(port: u16, request: &str) -> Vec<u8> {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
    stream.write_all(request.as_bytes()).unwrap();
    let mut response = Vec::new();
    stream.read_to_end(&mut response).unwrap();
    response
}

#[test]
fn media_server_serves_range_206_and_blocks_traversal() {
    let tmp = TempDir::new("media_server");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    ensure_config_files(&config).unwrap();
    fs::create_dir_all(deploy.join("media/videos")).unwrap();
    let payload: Vec<u8> = (b'0'..=b'z').collect();
    fs::write(deploy.join("media/videos/clip.mp4"), &payload).unwrap();

    let server = MediaServer::start(deploy.clone()).unwrap();
    let base = server.base_url();
    assert!(base.starts_with("http://127.0.0.1:"));
    let port: u16 = base
        .trim_start_matches("http://127.0.0.1:")
        .trim_end_matches('/')
        .parse()
        .unwrap();

    let response = http_request(
        port,
        "GET /media/videos/clip.mp4 HTTP/1.1\r\nHost: localhost\r\nRange: bytes=5-9\r\nConnection: close\r\n\r\n",
    );
    let text = String::from_utf8_lossy(&response).to_string();
    let (head, body) = text.split_once("\r\n\r\n").unwrap();
    assert!(head.starts_with("HTTP/1.1 206 Partial Content"), "{head}");
    assert!(head.contains("Content-Range: bytes 5-9/"), "{head}");
    assert!(head.contains("Content-Type: video/mp4"), "{head}");
    assert!(head.contains("Accept-Ranges: bytes"), "{head}");
    assert!(head.contains("Access-Control-Allow-Origin: *"), "{head}");
    assert_eq!(body.as_bytes(), &payload[5..=9]);

    let full = http_request(
        port,
        "GET /media/videos/clip.mp4 HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    let full_text = String::from_utf8_lossy(&full).to_string();
    let (full_head, full_body) = full_text.split_once("\r\n\r\n").unwrap();
    assert!(full_head.starts_with("HTTP/1.1 200 OK"), "{full_head}");
    assert_eq!(full_body.as_bytes(), payload.as_slice());

    let forbidden = http_request(
        port,
        "GET /media/../config/settings.json HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    let forbidden_text = String::from_utf8_lossy(&forbidden);
    assert!(forbidden_text.starts_with("HTTP/1.1 403"), "{forbidden_text}");

    let wrong_dir = http_request(
        port,
        "GET /config/settings.json HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert!(String::from_utf8_lossy(&wrong_dir).starts_with("HTTP/1.1 403"));

    let missing = http_request(
        port,
        "GET /media/videos/none.mp4 HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );
    assert!(String::from_utf8_lossy(&missing).starts_with("HTTP/1.1 404"));
}

#[test]
fn reset_history_restore_stock_clears_pity_and_total_draws() {
    let tmp = TempDir::new("reset_pity");
    ensure_config_files(tmp.path()).unwrap();
    set_prizes(tmp.path(), vec![prize("p", Rarity::SSR, 3, 1)]);
    draw_batch_in_dir(tmp.path(), "测试", 2, None).unwrap();
    let before = load_config_in_dir(tmp.path()).unwrap();
    assert!(before.state.total_draws > 0);
    assert!(before.state.pity_since_ssr > 0 || before.state.pity_since_ur > 0);

    let payload = reset_history_in_dir(tmp.path(), true).unwrap();
    assert_eq!(payload.state.pity_since_ssr, 0);
    assert_eq!(payload.state.pity_since_ur, 0);
    assert_eq!(payload.state.total_draws, 0);

    let raw: State = read_json_file(&tmp.path().join("state.json")).unwrap();
    assert_eq!(raw.pity_since_ssr, 0);
    assert_eq!(raw.pity_since_ur, 0);
    assert_eq!(raw.total_draws, 0);

    // Without restore_stock, history is cleared but state/pity stays untouched.
    draw_single_in_dir(tmp.path(), "测试", None).unwrap();
    let kept = reset_history_in_dir(tmp.path(), false).unwrap();
    assert!(kept.history.is_empty());
    assert_eq!(kept.state.total_draws, 1);
}

#[test]
fn csv_exports_prefix_formula_injection() {
    let tmp = TempDir::new("csv_inject");
    ensure_config_files(tmp.path()).unwrap();
    let mut p = prize("p", Rarity::R, 1, 1);
    p.name = "-恶意奖品".into();
    set_prizes(tmp.path(), vec![p]);
    draw_single_in_dir(tmp.path(), "测试", Some("=1+1")).unwrap();
    add_blessing_in_dir(tmp.path(), "@作者", "=cmd|' /C calc'!A0", "加号", None, true).unwrap();

    let history_path = export_history_csv_in_dir(tmp.path()).unwrap();
    let text = fs::read_to_string(&history_path).unwrap();
    assert!(text.contains("'=1+1"), "{text}");
    assert!(text.contains("'-恶意奖品"), "{text}");

    let blessing_path = export_blessings_csv_in_dir(tmp.path()).unwrap();
    let blessing_text = fs::read_to_string(&blessing_path).unwrap();
    assert!(blessing_text.contains("'@作者"), "{blessing_text}");
    assert!(blessing_text.contains(",'=cmd|' /C calc'!A0,"), "{blessing_text}");
}

#[test]
fn slide_projects_validate_assets_and_bundle_slide_media() {
    let tmp = TempDir::new("slide_bundle");
    let deploy = tmp.path().join("deploy");
    let config = deploy.join("config");
    let mut p = Program {
        id: "deck_demo".into(),
        order: 1,
        title: "测试放映片".into(),
        slides: vec![Slide {
            id: "s1".into(),
            layout: "media-left".into(),
            theme: "jade".into(),
            bg_image: "media/covers/bg.png".into(),
            elements: vec![
                SlideElement { kind: "image".into(), src: "media/images/pic.png".into(), ..SlideElement::default() },
                SlideElement { kind: "video".into(), src: "https://example.com/a.mp4".into(), ..SlideElement::default() },
                SlideElement { kind: "audio".into(), src: "media/audios/bgm.mp3".into(), ..SlideElement::default() },
            ],
            ..Slide::default()
        }],
        ..Program::default()
    };
    assert!(save_programs_in_dir(&config, vec![p.clone()]).is_ok());
    assert_eq!(program_media_refs(&p).len(), 3);

    // Unsafe element src is rejected and does not clobber saved deck.
    p.slides[0].elements[0].src = "../escape.png".into();
    assert!(save_programs_in_dir(&config, vec![p]).is_err());
    assert_eq!(load_config_in_dir(&config).unwrap().programs[0].id, "deck_demo");
}

#[test]
fn llm_url_and_response_parsing_rules() {
    assert_eq!(chat_completions_url("https://api.openai.com/v1/").unwrap(), "https://api.openai.com/v1/chat/completions");
    assert_eq!(chat_completions_url("https://api.deepseek.com/v1/chat/completions").unwrap(), "https://api.deepseek.com/v1/chat/completions");
    assert!(chat_completions_url("http://evil.example.com/v1").is_err());
    assert_eq!(chat_completions_url("http://127.0.0.1:11434/v1").unwrap(), "http://127.0.0.1:11434/v1/chat/completions");

    let raw = serde_json::json!({"choices": [{"message": {"content": "```json\n{\"a\":1}\n```"}}]});
    let content = extract_chat_content(&raw).unwrap();
    assert_eq!(strip_code_fences(&content), "{\"a\":1}");
    let err = serde_json::json!({"error": {"message": "密钥无效"}});
    assert!(extract_chat_content(&err).unwrap_err().contains("密钥无效"));
}
