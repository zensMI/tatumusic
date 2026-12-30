pub mod commands;
pub mod db;
pub mod library;
pub mod license;
#[cfg(feature = "pro")]
pub mod pro;
pub mod probe;
pub mod queue;
pub mod runner;
pub mod stems;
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
    pub separator: String,
    pub download_dir: Arc<Mutex<String>>,
}

impl Clone for AppState {
    fn clone(&self) -> Self {
        Self {
            app: self.app.clone(),
            db: self.db.clone(),
            queue: self.queue.clone(),
            pids: self.pids.clone(),
            ytdlp: self.ytdlp.clone(),
            ffmpeg: self.ffmpeg.clone(),
            qjs: self.qjs.clone(),
            separator: self.separator.clone(),
            download_dir: self.download_dir.clone(),
        }
    }
}

fn is_trusted_binary(path: &std::path::Path) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = meta.permissions().mode();
        // Reject group/other writable binaries and require execute permission.
        if mode & 0o022 != 0 || mode & 0o111 == 0 {
            return false;
        }
    }
    true
}

pub fn resolve_bin(name: &str) -> String {
    let target = format!("{}-x86_64-unknown-linux-gnu", name);
    // Bundled sidecars live next to the executable (plain or suffixed name).
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for cand in [name, target.as_str()] {
                let p = dir.join(cand);
                if is_trusted_binary(&p) {
                    return p.to_string_lossy().to_string();
                }
            }
        }
    }
    // Fall back to trusted executables from PATH (installed CLI case).
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            let p = dir.join(name);
            if is_trusted_binary(&p) {
                return p.to_string_lossy().to_string();
            }
        }
    }
    // Never return a bare name that could resolve through an untrusted PATH entry.
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return dir.join(name).to_string_lossy().to_string();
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
                    library::default_download_dir()
                        .to_string_lossy()
                        .to_string()
                } else {
                    v
                }
            };
            let maxc: usize = db::get_setting(&conn, "max_concurrent")
                .unwrap_or_else(|| "3".into())
                .parse()
                .unwrap_or(3);
            let ffmpeg_path = resolve_bin("ffmpeg");
            let ffprobe_path = resolve_bin("ffprobe");
            // yt-dlp needs ffprobe next to ffmpeg. If the sidecars lack it, build a
            // small tools dir that links both so the bundled ffmpeg still works.
            let ffmpeg = {
                let fdir = std::path::Path::new(&ffmpeg_path).parent();
                let has_ffprobe = fdir
                    .map(|d| {
                        d.join("ffprobe").exists()
                            || d.join("ffprobe-x86_64-unknown-linux-gnu").exists()
                    })
                    .unwrap_or(false);
                if has_ffprobe {
                    ffmpeg_path
                } else if std::path::Path::new(&ffprobe_path).is_file()
                    && std::path::Path::new(&ffmpeg_path).is_file()
                {
                    let tools_dir = data_dir.join("tools");
                    std::fs::create_dir_all(&tools_dir).ok();
                    let dst_ffmpeg = tools_dir.join("ffmpeg");
                    let dst_ffprobe = tools_dir.join("ffprobe");
                    let _ = std::fs::remove_file(&dst_ffmpeg);
                    let _ = std::fs::remove_file(&dst_ffprobe);
                    #[cfg(unix)]
                    {
                        let _ = std::os::unix::fs::symlink(&ffmpeg_path, &dst_ffmpeg);
                        let _ = std::os::unix::fs::symlink(&ffprobe_path, &dst_ffprobe);
                    }
                    #[cfg(not(unix))]
                    {
                        let _ = std::fs::copy(&ffmpeg_path, &dst_ffmpeg);
                        let _ = std::fs::copy(&ffprobe_path, &dst_ffprobe);
                    }
                    tools_dir.to_string_lossy().to_string()
                } else {
                    ffmpeg_path
                }
            };
            let state = AppState {
                app: handle.clone(),
                db: Arc::new(Mutex::new(conn)),
                queue: queue::Queue::new(maxc),
                pids: Arc::new(Mutex::new(std::collections::HashMap::new())),
                ytdlp: resolve_bin("yt-dlp"),
                ffmpeg,
                qjs: resolve_bin("qjs"),
                separator: {
                    let d = resolve_bin("demucs");
                    if std::path::Path::new(&d).exists() {
                        d
                    } else {
                        resolve_bin("spleeter")
                    }
                },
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
            commands::delete_download,
            commands::clear_finished_downloads,
            commands::resume_download,
            commands::list_downloads,
            commands::update_ytdlp,
            commands::check_ffmpeg,
            commands::write_tags,
            license::get_license_status,
            license::activate_license,
            commands::check_app_update,
            commands::cloud_sync_push,
            commands::telemetry_track,
            commands::list_stem_models,
            commands::install_stem_model,
            commands::remove_stem_model,
            commands::separate_stems,
            commands::stem_engine_status,
            commands::stem_engine_disk_usage,
            commands::stem_engine_install_venv,
            commands::stem_engine_uninstall,
            commands::stem_clear_cache,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
