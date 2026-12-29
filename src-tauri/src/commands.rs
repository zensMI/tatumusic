use crate::AppState;
use crate::probe::{Probe, probe as probe_url};
use crate::db;
use crate::library;
use rusqlite::params;
use tauri::{AppHandle, State};

#[derive(Clone, serde::Serialize)]
pub struct Settings {
    pub download_dir: String,
    pub max_concurrent: i64,
    pub default_preset: String,
    pub cookies_browser: String,
    pub filename_template: String,
    pub watch_clipboard: bool,
    pub telemetry_opt_in: bool,
}

fn read_settings(conn: &rusqlite::Connection) -> Settings {
    let get = |k: &str| db::get_setting(conn, k).unwrap_or_default();
    Settings {
        download_dir: {
            let v = get("download_dir");
            if v.is_empty() {
                library::default_download_dir().to_string_lossy().to_string()
            } else {
                v
            }
        },
        max_concurrent: get("max_concurrent").parse().unwrap_or(3),
        default_preset: {
            let v = get("default_preset");
            if v.is_empty() { "mp3".into() } else { v }
        },
        cookies_browser: get("cookies_browser"),
        filename_template: {
            let v = get("filename_template");
            if v.is_empty() { "%(artist)s/%(album)s/%(track_number)02d - %(title)s.%(ext)s".into() } else { v }
        },
        watch_clipboard: get("watch_clipboard") == "true",
        telemetry_opt_in: get("telemetry_opt_in") == "true",
    }
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let conn = state.db.lock().await;
    Ok(read_settings(&conn))
}

#[tauri::command]
pub async fn set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    let conn = state.db.lock().await;
    db::set_setting(&conn, &key, &value).map_err(|e| e.to_string())?;
    // update in-memory download_dir
    if key == "download_dir" {
        *state.download_dir.lock().await = value;
    }
    Ok(())
}

#[tauri::command]
pub async fn probe_cmd(state: State<'_, AppState>, url: String) -> Result<Probe, String> {
    probe_url(&url, &state.ytdlp).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn enqueue(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    preset: String,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    thumbnail: Option<String>,
    playlist_items: Option<String>,
    section: Option<String>,
    sponsorblock: Option<bool>,
) -> Result<String, String> {
    let id = uuid::Uuid::new_v4().to_string();
    let download_dir = state.download_dir.lock().await.clone();
    // ensure dir
    let _ = std::fs::create_dir_all(&download_dir);

    // Album fallback only for audio singles (video presets keep album unset).
    let is_audio = matches!(preset.as_str(), "mp3" | "flac" | "opus" | "m4a" | "");
    let album = album.filter(|s| !s.trim().is_empty()).or_else(|| {
        if is_audio { Some("Singles".to_string()) } else { None }
    });

    // insert db
    {
        let conn = state.db.lock().await;
        conn.execute(
            "INSERT INTO downloads (id,url,title,artist,album,thumbnail,preset,status,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,'queued',?8)",
            params![id, url, title, artist, album, thumbnail, preset, chrono_now()],
        ).map_err(|e| e.to_string())?;
    }

    let state_clone = state.inner().clone();
    let app_clone = app.clone();
    let id_clone = id.clone();
    let url_clone = url.clone();
    let preset_clone = preset.clone();
    let dd = download_dir.clone();
    let sem = state.queue.semaphore.clone();
    let pids = state.pids.clone();
    let ytdlp = state.ytdlp.clone();
    let cookies = {
        let conn = state.db.lock().await;
        db::get_setting(&conn, "cookies_browser").unwrap_or_default()
    };

    let ffmpeg = state.ffmpeg.clone();
    let qjs = state.qjs.clone();

    tokio::spawn(async move {
        let _permit = sem.acquire().await.unwrap();
        // update status downloading
        {
            let conn = state_clone.db.lock().await;
            let _ = conn.execute("UPDATE downloads SET status='downloading' WHERE id=?1", params![id_clone]);
        }
        // build args
        let args = build_args(&preset_clone, &url_clone, &dd, &cookies, false, playlist_items.clone(), section.clone(), sponsorblock.unwrap_or(false), &ffmpeg, &qjs);
        // run
        match crate::runner::run(app_clone.clone(), id_clone.clone(), &ytdlp, args, pids.clone()).await {
            Ok(output_path) => {
                let conn = state_clone.db.lock().await;
                let _ = conn.execute(
                    "UPDATE downloads SET status='done', output_path=?1, finished_at=?2 WHERE id=?3",
                    params![output_path, chrono_now(), id_clone],
                );
                // notification
                use tauri_plugin_notification::NotificationExt;
                let _ = app_clone.notification().builder().title("TatuMusic").body(format!("Guardado na toca: {}", title.clone().unwrap_or_default())).show();
            }
            Err(e) => {
                let conn = state_clone.db.lock().await;
                let _ = conn.execute(
                    "UPDATE downloads SET status='error', error=?1 WHERE id=?2",
                    params![e.to_string(), id_clone],
                );
            }
        }
    });

    Ok(id)
}

pub fn build_args(preset: &str, url: &str, download_dir: &str, cookies: &str, resume: bool, playlist_items: Option<String>, section: Option<String>, _sponsorblock: bool, ffmpeg: &str, qjs: &str) -> Vec<String> {
    let mut args: Vec<String> = Vec::new();
    // bundled ffmpeg so post-processing works without system ffmpeg
    // Only pass a path that exists (or looks like one); plain names are skipped.
    if !ffmpeg.is_empty() && (ffmpeg.contains('/') || std::path::Path::new(ffmpeg).exists()) {
        args.extend(["--ffmpeg-location".into(), ffmpeg.into()]);
    }
    if !qjs.is_empty() && (qjs.contains('/') || std::path::Path::new(qjs).exists()) {
        args.extend(["--js-runtimes".into(), format!("quickjs:{}", qjs)]);
    }
    // preset
    match preset {
        "mp3" => {
            args.extend(["-x".into(), "--audio-format".into(), "mp3".into(), "--audio-quality".into(), "0".into()]);
        }
        "flac" => {
            args.extend(["-x".into(), "--audio-format".into(), "flac".into()]);
        }
        "opus" => {
            args.extend(["-x".into(), "--audio-format".into(), "opus".into()]);
        }
        "m4a" => {
            args.extend(["-x".into(), "--audio-format".into(), "m4a".into()]);
        }
        "video1080" => {
            args.extend(["-f".into(), "bv*[height<=1080]+ba/b".into(), "--merge-output-format".into(), "mp4".into()]);
        }
        "videobest" => {
            args.extend(["-f".into(), "bv*+ba/b".into(), "--merge-output-format".into(), "mkv".into()]);
        }
        "subs" => {
            args.extend(["--write-subs".into(), "--sub-langs".into(), "pt.*,en.*".into(), "--skip-download".into()]);
        }
        _ => {
            args.extend(["-x".into(), "--audio-format".into(), "mp3".into(), "--audio-quality".into(), "0".into()]);
        }
    }

    // audio metadata embedding for audio presets
    let is_audio = matches!(preset, "mp3" | "flac" | "opus" | "m4a" | "");
    if is_audio {
        args.extend(["--embed-thumbnail".into(), "--embed-metadata".into()]);
        args.extend(["--parse-metadata".into(), "%(artist,uploader|Desconhecido)s:%(meta_artist)s".into()]);
        args.extend(["--parse-metadata".into(), "%(album,playlist_title|Singles)s:%(meta_album)s".into()]);
    }

    // playlist items selection
    if let Some(items) = playlist_items {
        if !items.is_empty() {
            args.extend(["--playlist-items".into(), items]);
        }
    }
    // cut section
    if let Some(sec) = section {
        if !sec.is_empty() {
            args.extend(["--download-sections".into(), format!("*{}", sec)]);
        }
    }
    // sponsorblock: remove segments on every video preset
    if preset.starts_with("video") {
        args.extend(["--sponsorblock-remove".into(), "all".into()]);
    }

    // cookies
    if !cookies.is_empty() {
        args.extend(["--cookies-from-browser".into(), cookies.into()]);
    }

    // output template: uploader fallback, Singles fallback, track number only when known
    let template = format!("{}/%(artist,uploader|Desconhecido)s/%(album,playlist_title|Singles)s/%(track_number,playlist_index&%02d - |)s%(title)s.%(ext)s", download_dir);
    args.extend(["-o".into(), template]);

    if resume {
        args.push("--continue".into());
    }
    args.extend(["--newline".into()]);
    args.extend(["--progress-template".into(), "download:TATU:%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s".into()]);
    args.push(url.to_string());
    args
}

#[tauri::command]
pub async fn cancel_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    // kill process
    let pid = state.pids.lock().await.remove(&id);
    if let Some(pid) = pid {
        #[cfg(unix)]
        libc_kill(pid as i32, 9);
    }
    let conn = state.db.lock().await;
    let _ = conn.execute("UPDATE downloads SET status='paused' WHERE id=?1", params![id]);
    Ok(())
}

#[cfg(unix)]
fn libc_kill(pid: i32, _sig: i32) {
    // use std process kill via /proc? Simpler: spawn kill
    let _ = std::process::Command::new("kill").arg("-9").arg(pid.to_string()).status();
}

#[tauri::command]
pub async fn list_downloads(state: State<'_, AppState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.db.lock().await;
    let mut stmt = conn.prepare("SELECT id,url,title,artist,album,thumbnail,preset,output_path,status,progress,error,created_at,finished_at FROM downloads ORDER BY created_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| {
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "url": r.get::<_, String>(1)?,
            "title": r.get::<_, Option<String>>(2)?,
            "artist": r.get::<_, Option<String>>(3)?,
            "album": r.get::<_, Option<String>>(4)?,
            "thumbnail": r.get::<_, Option<String>>(5)?,
            "preset": r.get::<_, String>(6)?,
            "output_path": r.get::<_, Option<String>>(7)?,
            "status": r.get::<_, String>(8)?,
            "progress": r.get::<_, f64>(9)?,
            "error": r.get::<_, Option<String>>(10)?,
            "created_at": r.get::<_, i64>(11)?,
            "finished_at": r.get::<_, Option<i64>>(12)?,
        }))
    }).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows { if let Ok(v) = r { out.push(v); } }
    Ok(out)
}

#[tauri::command]
pub async fn update_ytdlp(state: State<'_, AppState>) -> Result<String, String> {
    crate::updater::update_ytdlp(&state.ytdlp).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn check_app_update() -> Result<serde_json::Value, String> {
    let u = crate::updater::check_app_update().await.map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "version": u.version,
        "url": u.url,
        "notes": u.notes,
        "signature": u.signature,
    }))
}

#[tauri::command]
pub async fn resume_download(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    // fetch row
    let (url, preset, title): (String, String, Option<String>) = {
        let conn = state.db.lock().await;
        conn.query_row(
            "SELECT url, preset, title FROM downloads WHERE id = ?1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        ).map_err(|e| e.to_string())?
    };
    let download_dir = state.download_dir.lock().await.clone();
    let state_clone = state.inner().clone();
    let app_clone = app.clone();
    let id_clone = id.clone();
    let url_clone = url.clone();
    let preset_clone = preset.clone();
    let sem = state.queue.semaphore.clone();
    let pids = state.pids.clone();
    let ytdlp = state.ytdlp.clone();
    let ffmpeg = state.ffmpeg.clone();
    let qjs = state.qjs.clone();
    let cookies = {
        let conn = state.db.lock().await;
        db::get_setting(&conn, "cookies_browser").unwrap_or_default()
    };

    {
        let conn = state.db.lock().await;
        let _ = conn.execute("UPDATE downloads SET status='queued', error=NULL WHERE id=?1", params![id]);
    }

    tokio::spawn(async move {
        let _permit = sem.acquire().await.unwrap();
        {
            let conn = state_clone.db.lock().await;
            let _ = conn.execute("UPDATE downloads SET status='downloading' WHERE id=?1", params![id_clone]);
        }
        let args = build_args(&preset_clone, &url_clone, &download_dir, &cookies, true, None, None, false, &ffmpeg, &qjs);
        match crate::runner::run(app_clone.clone(), id_clone.clone(), &ytdlp, args, pids.clone()).await {
            Ok(output_path) => {
                let conn = state_clone.db.lock().await;
                let _ = conn.execute("UPDATE downloads SET status='done', output_path=?1, finished_at=?2 WHERE id=?3", params![output_path, chrono_now(), id_clone]);
                use tauri_plugin_notification::NotificationExt;
                let _ = app_clone.notification().builder().title("TatuMusic").body(format!("Guardado na toca: {}", title.clone().unwrap_or_default())).show();
            }
            Err(e) => {
                let conn = state_clone.db.lock().await;
                let _ = conn.execute("UPDATE downloads SET status='error', error=?1 WHERE id=?2", params![e.to_string(), id_clone]);
            }
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_args_includes_sidecars_and_template() {
        let args = build_args("mp3", "https://example.com/v", "/tmp/out", "", false, None, None, false, "/bin/ffmpeg", "/bin/qjs");
        assert!(args.windows(2).any(|w| w == ["--ffmpeg-location", "/bin/ffmpeg"]));
        assert!(args.windows(2).any(|w| w == ["--js-runtimes", "quickjs:/bin/qjs"]));
        assert!(args.iter().any(|a| a.contains("TATU:")));
        assert!(args.windows(2).any(|w| w[0] == "-o" && w[1].starts_with("/tmp/out/")));
        assert!(args.iter().any(|a| a == "--embed-metadata"));
        assert!(args.iter().any(|a| a == "--embed-thumbnail"));
    }

    #[test]
    fn build_args_video_no_audio_meta() {
        let args = build_args("video1080", "https://example.com/v", "/tmp/out", "", false, Some("1-3".into()), Some("00:10-00:20".into()), true, "/bin/ffmpeg", "");
        assert!(args.windows(2).any(|w| w == ["--playlist-items", "1-3"]));
        assert!(args.windows(2).any(|w| w == ["--download-sections", "*00:10-00:20"]));
        assert!(args.windows(2).any(|w| w == ["--sponsorblock-remove", "all"]));
        assert!(!args.iter().any(|a| a == "--embed-metadata"));
    }
}

#[tauri::command]
#[allow(unreachable_code)]
pub async fn cloud_sync_push(payload: String) -> Result<(), String> {
    #[cfg(feature = "pro")]
    {
        crate::pro::cloud_sync_push(&payload).await.map_err(|e| e)?;
        return Ok(());
    }
    #[cfg(not(feature = "pro"))]
    {
        let _ = payload;
        return Err("Recurso Pro não disponível na edição Core.".into());
    }
    #[allow(unreachable_code)]
    Ok(())
}

#[tauri::command]
pub async fn telemetry_track(event: String) -> Result<(), String> {
    #[cfg(feature = "pro")]
    {
        crate::pro::telemetry_track(&event);
    }
    let _ = event;
    Ok(())
}

fn chrono_now() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() as i64
}
