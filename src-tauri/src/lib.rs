use std::path::PathBuf;

use party_core::backup::reset_history_in_dir;
use party_core::logging::{append_app_log, log_dir_for_config_dir};
use party_core::lottery::{draw_batch_in_dir, draw_single_in_dir};
use party_core::media::{party_root_for_config_dir, MediaServer};
use party_core::models::*;
use party_core::storage::{
    add_blessing_in_dir, config_signature as read_config_signature, ensure_config_files,
    load_config_in_dir, open_in_file_manager, pick_random_member_in_dir,
    resolve_default_config_dir, validate_config_in_dir, ConfigLock,
};
use tauri::{Manager, State};

type Lock<'a> = State<'a, ConfigLock>;

#[tauri::command]
fn load_config(lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| match load_config_in_dir(dir) {
        Ok(mut payload) => {
            // Never expose the admin PIN or LLM API key to the kiosk frontend JS.
            payload.settings.admin_pin.clear();
            payload.settings.llm.api_key.clear();
            payload.settings.llm.asr_key.clear();
            Ok(payload)
        }
        Err(err) => {
            append_app_log(dir, &format!("读取配置失败：{err}"));
            Err(err)
        }
    })
}

#[tauri::command]
fn validate_config(lock: Lock<'_>) -> Result<ValidationReport, String> {
    lock.run(|dir| Ok(validate_config_in_dir(dir)))
}

#[tauri::command]
fn get_config_dir(lock: Lock<'_>) -> Result<String, String> {
    lock.current_dir().map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn config_signature(lock: Lock<'_>) -> Result<String, String> {
    lock.run(read_config_signature)
}

#[tauri::command]
fn set_config_dir(path: String, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    let mut payload = lock.set_dir(&path)?;
    payload.settings.admin_pin.clear();
    payload.settings.llm.api_key.clear();
    payload.settings.llm.asr_key.clear();
    Ok(payload)
}

#[tauri::command]
fn get_media_base_url(
    lock: Lock<'_>,
    media: State<'_, MediaServer>,
) -> Result<String, String> {
    let dir = lock.current_dir()?;
    media.set_root(party_root_for_config_dir(&dir));
    Ok(media.base_url())
}

#[tauri::command]
fn open_log_dir(lock: Lock<'_>) -> Result<String, String> {
    lock.run(|dir| {
        let log_dir = log_dir_for_config_dir(dir);
        std::fs::create_dir_all(&log_dir)
            .map_err(|e| format!("创建日志目录失败 ({}): {e}", log_dir.display()))?;
        append_app_log(dir, "打开日志目录");
        open_in_file_manager(&log_dir)?;
        Ok(log_dir.to_string_lossy().into_owned())
    })
}

#[tauri::command]
fn draw_prize(
    mode: String,
    winner_name: Option<String>,
    lock: Lock<'_>,
) -> Result<DrawResult, String> {
    lock.run(|dir| {
        let result = draw_single_in_dir(dir, &mode, winner_name.as_deref());
        match &result {
            Ok(res) => append_app_log(
                dir,
                &format!(
                    "抽奖成功 mode={} 奖品={} 稀有度={} 中奖人={}",
                    mode,
                    res.prize.name,
                    res.prize.rarity,
                    winner_name.as_deref().unwrap_or("")
                ),
            ),
            Err(err) => append_app_log(dir, &format!("抽奖失败 mode={mode}：{err}")),
        }
        result
    })
}

#[tauri::command]
fn draw_prize_batch(
    mode: String,
    count: u32,
    winner_name: Option<String>,
    lock: Lock<'_>,
) -> Result<DrawBatchResult, String> {
    lock.run(|dir| {
        let result = draw_batch_in_dir(dir, &mode, count, winner_name.as_deref());
        match &result {
            Ok(res) => append_app_log(
                dir,
                &format!(
                    "连抽成功 mode={} 请求={} 实抽={} batch={} 中奖人={}",
                    mode,
                    res.requested,
                    res.drawn,
                    res.batch_id,
                    winner_name.as_deref().unwrap_or("")
                ),
            ),
            Err(err) => append_app_log(
                dir,
                &format!("连抽失败 mode={mode} count={count}：{err}"),
            ),
        }
        result
    })
}

#[tauri::command]
fn add_blessing(
    author: String,
    content: String,
    keyword: String,
    color: Option<String>,
    lock: Lock<'_>,
) -> Result<Vec<Blessing>, String> {
    lock.run(|dir| {
        let result =
            add_blessing_in_dir(dir, &author, &content, &keyword, color.as_deref(), false);
        match &result {
            Ok(list) => append_app_log(dir, &format!("提交祈愿成功，共 {} 条", list.len())),
            Err(err) => append_app_log(dir, &format!("提交祈愿失败：{err}")),
        }
        result
    })
}

#[tauri::command]
fn pick_random_member(
    group: Option<String>,
    exclude_won: bool,
    lock: Lock<'_>,
) -> Result<MemberDrawResult, String> {
    lock.run(|dir| pick_random_member_in_dir(dir, group.as_deref(), exclude_won))
}

#[tauri::command]
fn reset_history(restore_stock: bool, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| {
        append_app_log(
            dir,
            &format!("清空中奖记录（恢复库存与保底：{restore_stock}）"),
        );
        reset_history_in_dir(dir, restore_stock)
    })
}

#[tauri::command]
fn open_config_dir(lock: Lock<'_>) -> Result<String, String> {
    lock.run(|dir| {
        open_in_file_manager(dir)?;
        Ok(dir.to_string_lossy().into_owned())
    })
}

static FULLSCREEN_LAST_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn fullscreen_cooldown_passed() -> bool {
    use std::sync::atomic::Ordering;
    use std::time::{SystemTime, UNIX_EPOCH};
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let last = FULLSCREEN_LAST_MS.load(Ordering::Relaxed);
    if last > 0 && now.saturating_sub(last) < 650 {
        return false;
    }
    FULLSCREEN_LAST_MS.store(now, Ordering::Relaxed);
    true
}


#[tauri::command]
async fn asr_transcribe(
    audio_base64: String,
    mime_type: Option<String>,
    lock: State<'_, ConfigLock>,
) -> Result<party_core::llm::AsrTranscribeResponse, String> {
    let dir = lock.current_dir()?;
    tauri::async_runtime::spawn_blocking(move || {
        party_core::llm::asr_transcribe(&dir, &audio_base64, mime_type.as_deref())
    })
    .await
    .map_err(|e| format!("ASR 后台任务异常：{e}"))?
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let current = window.is_fullscreen().map_err(|e| format!("查询全屏状态失败: {e}"))?;
    if !fullscreen_cooldown_passed() {
        return Ok(current);
    }
    let next = !current;
    // 窗口创建时即 decorations=false；macOS 全屏过渡期间调用 set_decorations 会触发 AppKit 崩溃。
    window.set_fullscreen(next).map_err(|e| format!("切换全屏失败: {e}"))?;
    Ok(next)
}

#[tauri::command]
fn set_window_fullscreen(fullscreen: bool, window: tauri::WebviewWindow) -> Result<bool, String> {
    let current = window.is_fullscreen().map_err(|e| format!("查询全屏状态失败: {e}"))?;
    if current == fullscreen {
        return Ok(fullscreen);
    }
    window.set_fullscreen(fullscreen).map_err(|e| format!("设置全屏失败: {e}"))?;
    Ok(fullscreen)
}

#[tauri::command]
async fn llm_chat(
    system_prompt: Option<String>,
    prompt: String,
    json_mode: Option<bool>,
    lock: State<'_, ConfigLock>,
) -> Result<party_core::llm::LlmChatResponse, String> {
    let dir = lock.current_dir()?;
    tauri::async_runtime::spawn_blocking(move || {
        party_core::llm::llm_complete(&dir, system_prompt.as_deref(), &prompt, json_mode.unwrap_or(false))
    })
    .await
    .map_err(|e| format!("LLM 任务异常：{e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let lock = ConfigLock::new(resolve_default_config_dir(), None);
    if let Err(err) = lock.run(|dir| ensure_config_files(dir)) {
        eprintln!("[NewYearPartyHall] 初始化 config/ 失败: {err}");
    }
    let _ = lock.run(|dir| {
        append_app_log(dir, "大屏端启动，加载配置引擎");
        Ok::<(), String>(())
    });
    let media_root = lock
        .current_dir()
        .map(|dir| party_root_for_config_dir(&dir))
        .unwrap_or_else(|_| {
            std::env::current_dir()
                .map(|cwd| cwd.join("config"))
                .map(|c| party_root_for_config_dir(&c))
                .unwrap_or_else(|_| PathBuf::from("."))
        });
    let media = MediaServer::start(media_root).expect("启动本地媒体服务失败");

    tauri::Builder::default()
        .manage(lock)
        .manage(media)
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_config,
            validate_config,
            get_config_dir,
            config_signature,
            set_config_dir,
            get_media_base_url,
            open_log_dir,
            draw_prize,
            draw_prize_batch,
            add_blessing,
            pick_random_member,
            reset_history,
            open_config_dir,
            toggle_fullscreen,
            set_window_fullscreen,
            llm_chat,
            asr_transcribe
        ])
        .run(tauri::generate_context!())
        .expect("启动元旦晚会互动游戏大厅失败");
}
