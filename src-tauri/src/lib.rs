use party_core::backup::reset_history_in_dir;
use party_core::lottery::{draw_batch_in_dir, draw_single_in_dir};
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
    lock.run(load_config_in_dir)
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
    lock.set_dir(&path)
}

#[tauri::command]
fn draw_prize(
    mode: String,
    winner_name: Option<String>,
    lock: Lock<'_>,
) -> Result<DrawResult, String> {
    lock.run(|dir| draw_single_in_dir(dir, &mode, winner_name.as_deref()))
}

#[tauri::command]
fn draw_prize_batch(
    mode: String,
    count: u32,
    winner_name: Option<String>,
    lock: Lock<'_>,
) -> Result<DrawBatchResult, String> {
    lock.run(|dir| draw_batch_in_dir(dir, &mode, count, winner_name.as_deref()))
}

#[tauri::command]
fn add_blessing(
    author: String,
    content: String,
    keyword: String,
    color: Option<String>,
    lock: Lock<'_>,
) -> Result<Vec<Blessing>, String> {
    lock.run(|dir| add_blessing_in_dir(dir, &author, &content, &keyword, color.as_deref(), false))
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
    lock.run(|dir| reset_history_in_dir(dir, restore_stock))
}

#[tauri::command]
fn open_config_dir(lock: Lock<'_>) -> Result<String, String> {
    lock.run(|dir| {
        open_in_file_manager(dir)?;
        Ok(dir.to_string_lossy().into_owned())
    })
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let current = window
        .is_fullscreen()
        .map_err(|e| format!("查询全屏状态失败: {e}"))?;
    let next = !current;
    window
        .set_fullscreen(next)
        .map_err(|e| format!("切换全屏失败: {e}"))?;
    window
        .set_decorations(!next)
        .map_err(|e| format!("切换边框失败: {e}"))?;
    Ok(next)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let lock = ConfigLock::new(resolve_default_config_dir(), None);
    if let Err(err) = lock.run(|dir| ensure_config_files(dir)) {
        eprintln!("[NewYearPartyHall] 初始化 config/ 失败: {err}");
    }

    tauri::Builder::default()
        .manage(lock)
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_decorations(false);
                let _ = window.set_fullscreen(true);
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
            draw_prize,
            draw_prize_batch,
            add_blessing,
            pick_random_member,
            reset_history,
            open_config_dir,
            toggle_fullscreen
        ])
        .run(tauri::generate_context!())
        .expect("启动元旦晚会互动游戏大厅失败");
}
