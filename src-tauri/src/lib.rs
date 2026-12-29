pub mod commands;
pub mod db;
pub mod license;
#[cfg(feature = "pro")]
pub mod pro;
pub mod library;
pub mod probe;
pub mod queue;
pub mod runner;
pub mod updater;

use rusqlite::Connection;
use std::sync::Arc;
use tauri::Manager;
use tokio::sync::Mutex;

pub struct AppState {
    pub app: tauri::AppHandle,
    pub db: Arc<Mutex<Connection>>,
    pub queue: queue::Queue,
    pub pids: runner::PidMap,
    pub ytdlp: String,
    pub ffmpeg: String,
    pub qjs: String,
    pub download_dir: Arc<Mutex<String>>,
}

impl Clone for AppState {
    fn clone(&self) -> Self {
        Self {
            app: self.app.clone(),
            db: self.db.clone(),
            queue: queue::Queue { semaphore: self.queue.semaphore.clone() },
            pids: self.pids.clone(),
            ytdlp: self.ytdlp.clone(),
            ffmpeg: self.ffmpeg.clone(),
            qjs: self.qjs.clone(),
            download_dir: self.download_dir.clone(),
        }
    }
}

pub fn resolve_bin(name: &str) -> String {
    let target = format!("{}-x86_64-unknown-linux-gnu", name);
    // Bundled sidecars live next to the executable (plain or suffixed name).
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for cand in [name, target.as_str()] {
                let p = dir.join(cand);
                if p.exists() {
                    return p.to_string_lossy().to_string();
                }
            }
        }
    }
    // Fall back to PATH for an installed CLI (plain name only).
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            let p = dir.join(name);
            if p.exists() {
                return p.to_string_lossy().to_string();
            }
        }
    }
    name.to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = dirs::data_dir()
                .unwrap_or_else(|| std::path::PathBuf::from("."))
                .join("tatumusic");
            std::fs::create_dir_all(&data_dir).ok();
            let db_path = data_dir.join("tatumusic.db");
            let conn = db::open(&db_path).expect("db open");
            let download_dir = {
                let v = db::get_setting(&conn, "download_dir").unwrap_or_default();
                if v.is_empty() {
                    library::default_download_dir().to_string_lossy().to_string()
                } else {
                    v
                }
            };
            let maxc: usize = db::get_setting(&conn, "max_concurrent")
                .unwrap_or_else(|| "3".into())
                .parse()
                .unwrap_or(3);
            let state = AppState {
                app: handle.clone(),
                db: Arc::new(Mutex::new(conn)),
                queue: queue::Queue::new(maxc),
                pids: Arc::new(Mutex::new(std::collections::HashMap::new())),
                ytdlp: resolve_bin("yt-dlp"),
                ffmpeg: resolve_bin("ffmpeg"),
                qjs: resolve_bin("qjs"),
                download_dir: Arc::new(Mutex::new(download_dir)),
            };
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::set_setting,
            commands::probe_cmd,
            commands::enqueue,
            commands::cancel_download,
            commands::resume_download,
            commands::list_downloads,
            commands::update_ytdlp,
            license::get_license_status,
            license::activate_license,
            commands::check_app_update,
            commands::cloud_sync_push,
            commands::telemetry_track,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}