use std::path::Path;

use party_core::backup::{
    create_backup_in_dir, list_backups_in_dir, reset_history_in_dir, restore_backup_in_dir,
};
use party_core::bundle::{
    check_program_media_in_dir, export_deploy_bundle as export_bundle_in_dir, BundleReport,
    ProgramsMediaReport,
};
use party_core::export::{export_blessings_csv_in_dir, export_history_csv_in_dir};
use party_core::logging::append_app_log;
use party_core::lottery::{undo_draw_by_id_in_dir, undo_last_draw_in_dir};
use party_core::media::{
    import_media_file as import_media_in_dir, party_root_for_config_dir, ImportedMedia,
    MediaServer,
};
use party_core::models::*;
use party_core::storage::{
    add_blessing_in_dir, clear_blessings_in_dir, config_signature as read_config_signature,
    delete_blessing_in_dir, ensure_config_files, load_config_in_dir, open_in_file_manager,
    pick_random_member_in_dir, reset_pity_state_in_dir, resolve_default_config_dir,
    restock_prizes_in_dir, save_prizes_in_dir, save_programs_in_dir, save_roster_in_dir,
    save_settings_in_dir, save_words_in_dir, toggle_blessing_approved_in_dir,
    validate_config_in_dir, ConfigLock,
};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, State};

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
fn save_settings(settings: Settings, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| save_settings_in_dir(dir, settings))
}

#[tauri::command]
fn save_prizes(prizes: Vec<Prize>, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| save_prizes_in_dir(dir, prizes))
}

#[tauri::command]
fn save_words(words: WordsConfig, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| save_words_in_dir(dir, words))
}

#[tauri::command]
fn save_roster(roster: Vec<RosterMember>, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| save_roster_in_dir(dir, roster))
}

#[tauri::command]
fn save_programs(programs: Vec<Program>, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| save_programs_in_dir(dir, programs))
}

#[tauri::command]
fn import_media(
    source_path: String,
    kind: String,
    stem: Option<String>,
    lock: Lock<'_>,
) -> Result<ImportedMedia, String> {
    lock.run(|dir| import_media_in_dir(dir, &source_path, &kind, stem.as_deref()))
}

#[tauri::command]
fn check_program_media(lock: Lock<'_>) -> Result<ProgramsMediaReport, String> {
    lock.run(check_program_media_in_dir)
}

#[tauri::command]
fn export_deploy_bundle(output_dir: String, lock: Lock<'_>) -> Result<BundleReport, String> {
    let trimmed = output_dir.trim();
    if trimmed.is_empty() {
        return Err("请先选择输出文件夹".into());
    }
    lock.run(|dir| {
        let report = export_bundle_in_dir(dir, Path::new(trimmed));
        match &report {
            Ok(info) => append_app_log(
                dir,
                &format!(
                    "导出 U 盘部署包：{}（媒体 {} 个，缺失 {} 个）",
                    info.bundle_dir,
                    info.copied_media.len(),
                    info.missing_media.len()
                ),
            ),
            Err(err) => append_app_log(dir, &format!("导出 U 盘部署包失败：{err}")),
        }
        report
    })
}

#[tauri::command]
async fn pick_folder() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("选择 U 盘部署包输出文件夹")
            .pick_folder()
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("打开文件夹选择框失败: {e}"))
}

#[tauri::command]
async fn pick_media_file(kind: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = rfd::FileDialog::new().set_title("选择要导入的媒体文件");
        let dialog = match kind.as_str() {
            "video" => dialog.add_filter("视频文件", &["mp4", "webm", "mov", "mkv", "m4v", "avi"]),
            "audio" => dialog.add_filter("音频文件", &["mp3", "wav", "m4a", "aac", "ogg", "oga", "flac"]),
            "cover" | "image" => dialog.add_filter("图片素材", &["jpg", "jpeg", "png", "webp", "gif", "svg", "bmp"]),
            _ => dialog,
        };
        dialog
            .pick_file()
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("打开文件选择框失败: {e}"))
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
fn restock_prizes(lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(restock_prizes_in_dir)
}

#[tauri::command]
fn reset_pity_state(lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(reset_pity_state_in_dir)
}

#[tauri::command]
fn undo_last_draw(lock: Lock<'_>) -> Result<UndoResult, String> {
    lock.run(undo_last_draw_in_dir)
}

#[tauri::command]
fn undo_draw_by_id(record_id: String, lock: Lock<'_>) -> Result<UndoResult, String> {
    lock.run(|dir| undo_draw_by_id_in_dir(dir, &record_id))
}

#[tauri::command]
fn add_blessing(
    author: String,
    content: String,
    keyword: String,
    color: Option<String>,
    approved: Option<bool>,
    lock: Lock<'_>,
) -> Result<Vec<Blessing>, String> {
    lock.run(|dir| {
        add_blessing_in_dir(
            dir,
            &author,
            &content,
            &keyword,
            color.as_deref(),
            approved.unwrap_or(false),
        )
    })
}

#[tauri::command]
fn toggle_blessing_approved(
    id: String,
    approved: bool,
    lock: Lock<'_>,
) -> Result<Vec<Blessing>, String> {
    lock.run(|dir| toggle_blessing_approved_in_dir(dir, &id, approved))
}

#[tauri::command]
fn delete_blessing(id: String, lock: Lock<'_>) -> Result<Vec<Blessing>, String> {
    lock.run(|dir| delete_blessing_in_dir(dir, &id))
}

#[tauri::command]
fn clear_blessings(lock: Lock<'_>) -> Result<Vec<Blessing>, String> {
    lock.run(clear_blessings_in_dir)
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
fn list_backups(lock: Lock<'_>) -> Result<Vec<BackupInfo>, String> {
    lock.run(list_backups_in_dir)
}

#[tauri::command]
fn create_backup(tag: Option<String>, lock: Lock<'_>) -> Result<BackupInfo, String> {
    lock.run(|dir| {
        let tag = tag.as_deref().unwrap_or("manual");
        create_backup_in_dir(dir, tag)
    })
}

#[tauri::command]
fn restore_backup(name: String, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| restore_backup_in_dir(dir, &name))
}

#[tauri::command]
fn reset_history(restore_stock: bool, lock: Lock<'_>) -> Result<AppConfigPayload, String> {
    lock.run(|dir| reset_history_in_dir(dir, restore_stock))
}

#[tauri::command]
fn export_history_csv(lock: Lock<'_>) -> Result<String, String> {
    lock.run(export_history_csv_in_dir)
}

#[tauri::command]
fn export_blessings_csv(lock: Lock<'_>) -> Result<String, String> {
    lock.run(export_blessings_csv_in_dir)
}

#[tauri::command]
fn open_config_dir(lock: Lock<'_>) -> Result<String, String> {
    lock.run(|dir| {
        open_in_file_manager(dir)?;
        Ok(dir.to_string_lossy().into_owned())
    })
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let pointer = app
                .path()
                .app_config_dir()
                .ok()
                .map(|dir| dir.join("target.json"));
            let lock = ConfigLock::new(resolve_default_config_dir(), pointer);
            if let Err(err) = lock.run(|dir| ensure_config_files(dir)) {
                eprintln!("[PartyConfigTool] 初始化 config/ 失败: {err}");
            }
            let media_root = lock
                .current_dir()
                .map(|dir| party_root_for_config_dir(&dir))
                .unwrap_or_else(|_| {
                    std::env::current_dir()
                        .map(|cwd| cwd.join("config"))
                        .map(|c| party_root_for_config_dir(&c))
                        .unwrap_or_else(|_| std::path::PathBuf::from("."))
                });
            let media = MediaServer::start(media_root).expect("启动配置端本地媒体服务失败");
            app.manage(lock);
            app.manage(media);

            let open_item =
                MenuItem::with_id(app, "open-config-dir", "打开配置目录", true, None::<&str>)?;
            let backup_item =
                MenuItem::with_id(app, "create-backup", "立即备份", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let validate_item = MenuItem::with_id(app, "validate", "校验配置", true, None::<&str>)?;
            let refresh_item = MenuItem::with_id(app, "refresh", "刷新配置", true, None::<&str>)?;
            let file_menu = Submenu::with_items(
                app,
                "文件",
                true,
                &[
                    &open_item,
                    &backup_item,
                    &PredefinedMenuItem::separator(app)?,
                    &quit_item,
                ],
            )?;
            let view_menu =
                Submenu::with_items(app, "查看", true, &[&validate_item, &refresh_item])?;
            let menu = Menu::with_items(app, &[&file_menu, &view_menu])?;
            app.set_menu(menu)?;
            app.on_menu_event(|app, event| {
                let id = event.id().as_ref();
                if id == "quit" {
                    app.exit(0);
                } else {
                    let _ = app.emit("admin-menu", id.to_string());
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_config,
            validate_config,
            get_config_dir,
            config_signature,
            set_config_dir,
            save_settings,
            save_prizes,
            save_words,
            save_roster,
            save_programs,
            import_media,
            check_program_media,
            export_deploy_bundle,
            pick_folder,
            pick_media_file,
            get_media_base_url,
            restock_prizes,
            reset_pity_state,
            undo_last_draw,
            undo_draw_by_id,
            add_blessing,
            toggle_blessing_approved,
            delete_blessing,
            clear_blessings,
            pick_random_member,
            list_backups,
            create_backup,
            restore_backup,
            reset_history,
            export_history_csv,
            export_blessings_csv,
            open_config_dir,
            llm_chat,
            asr_transcribe
        ])
        .run(tauri::generate_context!())
        .expect("启动元旦联欢会配置管理工具失败");
}
