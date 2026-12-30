use crate::db;
use crate::library;
use crate::probe::{probe as probe_url, Probe};
use crate::AppState;
use rusqlite::params;
use tauri::{AppHandle, State};

#[derive(Clone, serde::Serialize)]
pub struct Settings {
    pub download_dir: String,
    pub max_concurrent: i64,
    pub default_preset: String,
    pub cookies_browser: String,
    pub filename_template: String,
    pub path_template: String,
    pub embed_thumbnail: bool,
    pub embed_metadata: bool,
    pub normalize_audio: bool,
    pub watch_clipboard: bool,
    pub telemetry_opt_in: bool,
}

fn read_settings(conn: &rusqlite::Connection) -> Settings {
    let get = |k: &str| db::get_setting(conn, k).unwrap_or_default();
    Settings {
        download_dir: {
            let v = get("download_dir");
            if v.is_empty() {
                library::default_download_dir()
                    .to_string_lossy()
                    .to_string()
            } else {
                v
            }
        },
        max_concurrent: get("max_concurrent")
            .parse::<i64>()
            .unwrap_or(3)
            .clamp(1, 6),
        default_preset: {
            let v = get("default_preset");
            if v.is_empty() {
                "mp3".into()
            } else {
                v
            }
        },
        cookies_browser: get("cookies_browser"),
        filename_template: {
            let v = get("filename_template");
            if v.is_empty() {
                "%(artist)s/%(album)s/%(track_number)02d - %(title)s.%(ext)s".into()
            } else {
                v
            }
        },
        path_template: {
            let v = get("path_template");
            match v.as_str() {
                "artist-title" | "flat-title" | "artist-album-title" => v,
                _ => "artist-album-title".into(),
            }
        },
        embed_thumbnail: get("embed_thumbnail") != "false",
        embed_metadata: get("embed_metadata") != "false",
        normalize_audio: get("normalize_audio") == "true",
        watch_clipboard: get("watch_clipboard") == "true",
        telemetry_opt_in: get("telemetry_opt_in") == "true",
    }
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let conn = state.db.lock().await;
    Ok(read_settings(&conn))
}

fn validate_http_url(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url.trim()).map_err(|_| "URL inválida.".to_string())?;
    match parsed.scheme() {
        "http" | "https" => Ok(()),
        _ => Err("Use um link iniciado por http:// ou https://.".to_string()),
    }
}

#[tauri::command]
pub async fn set_setting(
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<(), String> {
    const ALLOWED: [&str; 11] = [
        "download_dir",
        "max_concurrent",
        "default_preset",
        "cookies_browser",
        "filename_template",
        "path_template",
        "embed_thumbnail",
        "embed_metadata",
        "normalize_audio",
        "watch_clipboard",
        "telemetry_opt_in",
    ];
    if !ALLOWED.contains(&key.as_str()) {
        return Err(format!("Configuração desconhecida: {}", key));
    }
    let mut new_limit: Option<usize> = None;
    let value = if key == "download_dir" && value.trim().is_empty() {
        library::default_download_dir()
            .to_string_lossy()
            .to_string()
    } else if key == "max_concurrent" {
        let n = value
            .trim()
            .parse::<i64>()
            .map(|n| n.clamp(1, 6))
            .unwrap_or(3);
        new_limit = Some(n as usize);
        n.to_string()
    } else if key == "path_template" {
        match value.as_str() {
            "artist-album-title" | "artist-title" | "flat-title" => value,
            _ => return Err("Template de pastas inválido.".to_string()),
        }
    } else if matches!(
        key.as_str(),
        "embed_thumbnail"
            | "embed_metadata"
            | "normalize_audio"
            | "watch_clipboard"
            | "telemetry_opt_in"
    ) {
        if value == "true" {
            "true".to_string()
        } else {
            "false".to_string()
        }
    } else {
        value
    };
    let conn = state.db.lock().await;
    db::set_setting(&conn, &key, &value).map_err(|e| e.to_string())?;
    drop(conn);
    // update in-memory state
    if key == "download_dir" {
        *state.download_dir.lock().await = value;
    }
    if let Some(limit) = new_limit {
        state.queue.set_limit(limit);
    }
    Ok(())
}

#[tauri::command]
pub async fn probe_cmd(state: State<'_, AppState>, url: String) -> Result<Probe, String> {
    validate_http_url(&url)?;
    probe_url(&url, &state.ytdlp)
        .await
        .map_err(|e| e.to_string())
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
    sponsorblock_categories: Option<Vec<String>>,
) -> Result<String, String> {
    validate_http_url(&url)?;
    let id = uuid::Uuid::new_v4().to_string();
    let download_dir = state.download_dir.lock().await.clone();
    // ensure dir
    let _ = std::fs::create_dir_all(&download_dir);

    // Album fallback only for audio singles (video presets keep album unset).
    let is_audio = matches!(preset.as_str(), "mp3" | "flac" | "opus" | "m4a" | "");
    let album = album.filter(|s| !s.trim().is_empty()).or_else(|| {
        if is_audio {
            Some("Singles".to_string())
        } else {
            None
        }
    });
    let sp_categories =
        normalize_sponsorblock(sponsorblock.unwrap_or(false), sponsorblock_categories);
    let sp_json = serde_json::to_string(&sp_categories).unwrap_or_else(|_| "[]".into());
    let (cookies, prefs) = {
        let conn = state.db.lock().await;
        let s = read_settings(&conn);
        (
            s.cookies_browser.clone(),
            BuildPrefs {
                path_template: s.path_template.clone(),
                embed_thumbnail: s.embed_thumbnail,
                embed_metadata: s.embed_metadata,
                normalize_audio: s.normalize_audio,
                sponsorblock_categories: sp_categories.clone(),
            },
        )
    };

    // insert db
    {
        let conn = state.db.lock().await;
        conn.execute(
            "INSERT INTO downloads (id,url,title,artist,album,thumbnail,preset,status,created_at,playlist_items,section,sponsorblock) VALUES (?1,?2,?3,?4,?5,?6,?7,'queued',?8,?9,?10,?11)",
            params![id, url, title, artist, album, thumbnail, preset, chrono_now(), playlist_items, section, sp_json],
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
    let ffmpeg = state.ffmpeg.clone();
    let qjs = state.qjs.clone();
    let started_at = chrono_now();

    tokio::spawn(async move {
        let _permit = sem.acquire().await.unwrap();
        // update status downloading
        {
            let conn = state_clone.db.lock().await;
            let _ = conn.execute(
                "UPDATE downloads SET status='downloading' WHERE id=?1",
                params![id_clone],
            );
        }
        // build args
        let args = build_args(
            &preset_clone,
            &url_clone,
            &dd,
            &cookies,
            false,
            playlist_items.clone(),
            section.clone(),
            &prefs,
            &ffmpeg,
            &qjs,
        );
        // run
        match crate::runner::run(
            app_clone.clone(),
            id_clone.clone(),
            &ytdlp,
            args,
            pids.clone(),
        )
        .await
        {
            Ok(output_path) => {
                let conn = state_clone.db.lock().await;
                let _ = conn.execute(
                    "UPDATE downloads SET status='done', output_path=?1, finished_at=?2 WHERE id=?3",
                    params![output_path, chrono_now(), id_clone],
                );
                // notification
                use tauri_plugin_notification::NotificationExt;
                let _ = app_clone
                    .notification()
                    .builder()
                    .title("TatuMusic")
                    .body(format!(
                        "Guardado na toca: {}",
                        title.clone().unwrap_or_default()
                    ))
                    .show();
            }
            Err(e) => {
                let conn = state_clone.db.lock().await;
                // Don't clobber a user-initiated cancel/pause with an error status.
                let current: String = conn
                    .query_row(
                        "SELECT status FROM downloads WHERE id=?1",
                        params![id_clone],
                        |r| r.get(0),
                    )
                    .unwrap_or_default();
                drop(conn);
                if current == "canceled" {
                    crate::runner::cleanup_partial(&id_clone, started_at);
                } else {
                    crate::runner::clear_plan(&id_clone);
                }
                if current != "canceled" && current != "paused" {
                    let conn = state_clone.db.lock().await;
                    let _ = conn.execute(
                        "UPDATE downloads SET status='error', error=?1 WHERE id=?2",
                        params![e.to_string(), id_clone],
                    );
                }
            }
        }
    });

    Ok(id)
}

#[derive(Clone, Debug)]
pub struct BuildPrefs {
    pub path_template: String,
    pub embed_thumbnail: bool,
    pub embed_metadata: bool,
    pub normalize_audio: bool,
    pub sponsorblock_categories: Vec<String>,
}

impl Default for BuildPrefs {
    fn default() -> Self {
        Self {
            path_template: "artist-album-title".into(),
            embed_thumbnail: true,
            embed_metadata: true,
            normalize_audio: false,
            sponsorblock_categories: Vec::new(),
        }
    }
}

/// Keep only known SponsorBlock categories, in stable order and without duplicates.
pub fn normalize_sponsorblock(enabled: bool, categories: Option<Vec<String>>) -> Vec<String> {
    if !enabled {
        return Vec::new();
    }
    let allowed = [
        "sponsor",
        "intro",
        "outro",
        "selfpromo",
        "interaction",
        "music_offtopic",
    ];
    let source: Vec<String> = categories
        .unwrap_or_else(|| {
            vec![
                "sponsor".to_string(),
                "intro".to_string(),
                "outro".to_string(),
            ]
        })
        .into_iter()
        .map(|c| c.trim().to_ascii_lowercase())
        .collect();
    allowed
        .iter()
        .filter(|c| source.iter().any(|s| s == *c))
        .map(|c| c.to_string())
        .collect()
}

fn output_template(download_dir: &str, path_template: &str) -> String {
    let base = if download_dir.trim().is_empty() {
        "."
    } else {
        download_dir.trim_end_matches('/')
    };
    match path_template {
        "artist-title" => format!("{}/%(artist,uploader|Desconhecido)s - %(title)s.%(ext)s", base),
        "flat-title" => format!("{}/%(title)s.%(ext)s", base),
        _ => format!("{}/%(artist,uploader|Desconhecido)s/%(album,playlist_title|Singles)s/%(track_number,playlist_index&%02d - |)s%(title)s.%(ext)s", base),
    }
}

pub fn build_args(
    preset: &str,
    url: &str,
    download_dir: &str,
    cookies: &str,
    resume: bool,
    playlist_items: Option<String>,
    section: Option<String>,
    prefs: &BuildPrefs,
    ffmpeg: &str,
    qjs: &str,
) -> Vec<String> {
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
            args.extend([
                "-x".into(),
                "--audio-format".into(),
                "mp3".into(),
                "--audio-quality".into(),
                "0".into(),
            ]);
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
            args.extend([
                "-f".into(),
                "bv*[height<=1080]+ba/b".into(),
                "--merge-output-format".into(),
                "mp4".into(),
            ]);
        }
        "videobest" => {
            args.extend([
                "-f".into(),
                "bv*+ba/b".into(),
                "--merge-output-format".into(),
                "mkv".into(),
            ]);
        }
        "subs" => {
            args.extend([
                "--write-subs".into(),
                "--sub-langs".into(),
                "pt.*,en.*".into(),
                "--skip-download".into(),
            ]);
        }
        _ => {
            args.extend([
                "-x".into(),
                "--audio-format".into(),
                "mp3".into(),
                "--audio-quality".into(),
                "0".into(),
            ]);
        }
    }

    // audio metadata embedding for audio presets / post-processing options
    let is_audio = matches!(preset, "mp3" | "flac" | "opus" | "m4a" | "");
    if prefs.embed_thumbnail {
        args.push("--embed-thumbnail".into());
    }
    if prefs.embed_metadata {
        args.push("--embed-metadata".into());
        if is_audio {
            args.extend([
                "--parse-metadata".into(),
                "%(artist,uploader|Desconhecido)s:%(meta_artist)s".into(),
            ]);
            args.extend([
                "--parse-metadata".into(),
                "%(album,playlist_title|Singles)s:%(meta_album)s".into(),
            ]);
        }
    }
    if is_audio && prefs.normalize_audio {
        args.extend([
            "--postprocessor-args".into(),
            "ffmpeg:-af loudnorm=I=-14:TP=-1.5:LRA=11".into(),
        ]);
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
    // sponsorblock: remove only the selected categories on video presets
    if preset.starts_with("video") && !prefs.sponsorblock_categories.is_empty() {
        let categories = normalize_sponsorblock(true, Some(prefs.sponsorblock_categories.clone()));
        if !categories.is_empty() {
            args.extend(["--sponsorblock-remove".into(), categories.join(",")]);
        }
    }

    // cookies ("none" means disabled in the UI)
    if !cookies.is_empty() && cookies != "none" {
        args.extend(["--cookies-from-browser".into(), cookies.into()]);
    }

    // output template respects the path template chosen in Settings
    args.extend([
        "-o".into(),
        output_template(download_dir, &prefs.path_template),
    ]);

    if resume {
        args.push("--continue".into());
    }
    args.extend(["--newline".into()]);
    args.extend(["--progress-template".into(), "download:TATU:%(progress._percent_str)s|%(progress.speed)s|%(progress.eta)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s".into()]);
    args.push("--".into());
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
    let _ = conn.execute(
        "UPDATE downloads SET status='canceled' WHERE id=?1",
        params![id],
    );
    Ok(())
}

#[cfg(unix)]
fn libc_kill(pid: i32, _sig: i32) {
    // use std process kill via /proc? Simpler: spawn kill
    let _ = std::process::Command::new("kill")
        .arg("-9")
        .arg(pid.to_string())
        .status();
}

#[tauri::command]
pub async fn delete_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().await;
    let _ = conn.execute("DELETE FROM downloads WHERE id=?1", params![id]);
    Ok(())
}

#[tauri::command]
pub async fn clear_finished_downloads(state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.db.lock().await;
    let _ = conn.execute(
        "DELETE FROM downloads WHERE status IN ('done','error','canceled','paused')",
        params![],
    );
    Ok(())
}

#[tauri::command]
pub async fn list_downloads(state: State<'_, AppState>) -> Result<Vec<serde_json::Value>, String> {
    let conn = state.db.lock().await;
    let mut stmt = conn.prepare("SELECT id,url,title,artist,album,thumbnail,preset,output_path,status,progress,error,created_at,finished_at FROM downloads ORDER BY created_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let output_path: Option<String> = r.get(7)?;
            let size_bytes = output_path
                .as_ref()
                .and_then(|p| std::fs::metadata(p).ok())
                .map(|m| m.len())
                .unwrap_or(0);
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "url": r.get::<_, String>(1)?,
                "title": r.get::<_, Option<String>>(2)?,
                "artist": r.get::<_, Option<String>>(3)?,
                "album": r.get::<_, Option<String>>(4)?,
                "thumbnail": r.get::<_, Option<String>>(5)?,
                "preset": r.get::<_, String>(6)?,
                "output_path": output_path,
                "size_bytes": size_bytes,
                "status": r.get::<_, String>(8)?,
                "progress": r.get::<_, f64>(9)?,
                "error": r.get::<_, Option<String>>(10)?,
                "created_at": r.get::<_, i64>(11)?,
                "finished_at": r.get::<_, Option<i64>>(12)?,
            }))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(v) = r {
            out.push(v);
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn check_ffmpeg() -> Result<String, String> {
    let output = std::process::Command::new(crate::resolve_bin("ffmpeg"))
        .arg("-version")
        .output()
        .map_err(|e| format!("ffmpeg indisponível: {}", e))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    let first = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()
        .unwrap_or("ffmpeg")
        .to_string();
    Ok(first)
}

#[tauri::command]
pub async fn update_ytdlp(state: State<'_, AppState>) -> Result<String, String> {
    crate::updater::update_ytdlp(&state.ytdlp)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn write_tags(
    path: String,
    title: String,
    artist: String,
    album: String,
    genre: String,
    year: String,
) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if !p.exists() {
        return Err(format!("Arquivo não encontrado: {}", path));
    }
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("mp3");
    let tmp = format!("{}.{}.tagtmp.{}", path, std::process::id(), ext);
    let output = std::process::Command::new(crate::resolve_bin("ffmpeg"))
        .args([
            "-y",
            "-v",
            "error",
            "-i",
            &path,
            "-map",
            "0",
            "-c",
            "copy",
            "-metadata",
            &format!("title={}", title),
            "-metadata",
            &format!("artist={}", artist),
            "-metadata",
            &format!("album={}", album),
            "-metadata",
            &format!("genre={}", genre),
            "-metadata",
            &format!("date={}", year),
            &tmp,
        ])
        .output()
        .map_err(|e| format!("ffmpeg indisponível: {}", e))?;
    if !output.status.success() {
        let _ = std::fs::remove_file(&tmp);
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    if let Err(e) = std::fs::rename(&tmp, &path) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("Falha ao substituir arquivo: {}", e));
    }
    Ok(())
}

#[tauri::command]
pub async fn check_app_update() -> Result<serde_json::Value, String> {
    let u = crate::updater::check_app_update()
        .await
        .map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "version": u.version,
        "url": u.url,
        "notes": u.notes,
        "signature": u.signature,
    }))
}

#[tauri::command]
pub async fn resume_download(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    // fetch row (including stored filters so resume keeps the same download)
    let (url, preset, title, playlist_items, section, sponsorblock_json): (
        String,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
    ) = {
        let conn = state.db.lock().await;
        conn.query_row(
            "SELECT url, preset, title, playlist_items, section, sponsorblock FROM downloads WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .map_err(|e| e.to_string())?
    };
    validate_http_url(&url)?;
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
    let (cookies, mut prefs) = {
        let conn = state.db.lock().await;
        let s = read_settings(&conn);
        (
            s.cookies_browser.clone(),
            BuildPrefs {
                path_template: s.path_template.clone(),
                embed_thumbnail: s.embed_thumbnail,
                embed_metadata: s.embed_metadata,
                normalize_audio: s.normalize_audio,
                sponsorblock_categories: Vec::new(),
            },
        )
    };
    let stored_sp: Vec<String> = sponsorblock_json
        .as_deref()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(raw).ok())
        .unwrap_or_default();
    prefs.sponsorblock_categories = normalize_sponsorblock(true, Some(stored_sp));
    let started_at = chrono_now();

    {
        let conn = state.db.lock().await;
        let _ = conn.execute(
            "UPDATE downloads SET status='queued', error=NULL WHERE id=?1",
            params![id],
        );
    }

    tokio::spawn(async move {
        let _permit = sem.acquire().await.unwrap();
        {
            let conn = state_clone.db.lock().await;
            let _ = conn.execute(
                "UPDATE downloads SET status='downloading' WHERE id=?1",
                params![id_clone],
            );
        }
        let args = build_args(
            &preset_clone,
            &url_clone,
            &download_dir,
            &cookies,
            true,
            playlist_items,
            section,
            &prefs,
            &ffmpeg,
            &qjs,
        );
        match crate::runner::run(
            app_clone.clone(),
            id_clone.clone(),
            &ytdlp,
            args,
            pids.clone(),
        )
        .await
        {
            Ok(output_path) => {
                let conn = state_clone.db.lock().await;
                let _ = conn.execute("UPDATE downloads SET status='done', output_path=?1, finished_at=?2 WHERE id=?3", params![output_path, chrono_now(), id_clone]);
                use tauri_plugin_notification::NotificationExt;
                let _ = app_clone
                    .notification()
                    .builder()
                    .title("TatuMusic")
                    .body(format!(
                        "Guardado na toca: {}",
                        title.clone().unwrap_or_default()
                    ))
                    .show();
            }
            Err(e) => {
                let conn = state_clone.db.lock().await;
                let current: String = conn
                    .query_row(
                        "SELECT status FROM downloads WHERE id=?1",
                        params![id_clone],
                        |r| r.get(0),
                    )
                    .unwrap_or_default();
                drop(conn);
                if current == "canceled" {
                    crate::runner::cleanup_partial(&id_clone, started_at);
                } else {
                    crate::runner::clear_plan(&id_clone);
                }
                if current != "canceled" && current != "paused" {
                    let conn = state_clone.db.lock().await;
                    let _ = conn.execute(
                        "UPDATE downloads SET status='error', error=?1 WHERE id=?2",
                        params![e.to_string(), id_clone],
                    );
                }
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
        let args = build_args(
            "mp3",
            "https://example.com/v",
            "/tmp/out",
            "",
            false,
            None,
            None,
            &BuildPrefs::default(),
            "/bin/ffmpeg",
            "/bin/qjs",
        );
        assert!(args
            .windows(2)
            .any(|w| w == ["--ffmpeg-location", "/bin/ffmpeg"]));
        assert!(args
            .windows(2)
            .any(|w| w == ["--js-runtimes", "quickjs:/bin/qjs"]));
        assert!(args.iter().any(|a| a.contains("TATU:")));
        assert!(args
            .windows(2)
            .any(|w| w[0] == "-o" && w[1].starts_with("/tmp/out/")));
        assert!(args.iter().any(|a| a == "--embed-metadata"));
        assert!(args.iter().any(|a| a == "--embed-thumbnail"));
    }

    #[test]
    fn build_args_video_respects_postprocessing_and_sponsorblock_categories() {
        let prefs = BuildPrefs {
            embed_thumbnail: false,
            embed_metadata: false,
            sponsorblock_categories: vec![
                "intro".into(),
                "sponsor".into(),
                "invalida".into(),
                "intro".into(),
            ],
            ..BuildPrefs::default()
        };
        let args = build_args(
            "video1080",
            "https://example.com/v",
            "/tmp/out",
            "",
            false,
            Some("1-3".into()),
            Some("00:10-00:20".into()),
            &prefs,
            "/bin/ffmpeg",
            "",
        );
        assert!(args.windows(2).any(|w| w == ["--playlist-items", "1-3"]));
        assert!(args
            .windows(2)
            .any(|w| w == ["--download-sections", "*00:10-00:20"]));
        assert!(args
            .windows(2)
            .any(|w| w == ["--sponsorblock-remove", "sponsor,intro"]));
        assert!(!args.iter().any(|a| a == "--embed-metadata"));
        assert!(!args.iter().any(|a| a == "--embed-thumbnail"));
        assert!(!args.iter().any(|a| a == "all"));
    }

    #[test]
    fn build_args_applies_path_template_and_normalize() {
        let prefs = BuildPrefs {
            path_template: "artist-title".into(),
            normalize_audio: true,
            ..BuildPrefs::default()
        };
        let args = build_args(
            "mp3",
            "https://example.com/v",
            "/tmp/out",
            "",
            false,
            None,
            None,
            &prefs,
            "",
            "",
        );
        let template = args
            .windows(2)
            .find(|w| w[0] == "-o")
            .map(|w| w[1].clone())
            .unwrap();
        assert_eq!(
            template,
            "/tmp/out/%(artist,uploader|Desconhecido)s - %(title)s.%(ext)s"
        );
        assert!(args.windows(2).any(|w| {
            w[0] == "--postprocessor-args" && w[1] == "ffmpeg:-af loudnorm=I=-14:TP=-1.5:LRA=11"
        }));
        let flat = build_args(
            "mp3",
            "https://example.com/v",
            "/tmp/out/",
            "",
            false,
            None,
            None,
            &BuildPrefs {
                path_template: "flat-title".into(),
                ..BuildPrefs::default()
            },
            "",
            "",
        );
        assert!(flat
            .windows(2)
            .any(|w| w[0] == "-o" && w[1] == "/tmp/out/%(title)s.%(ext)s"));
    }

    #[test]
    fn sponsorblock_normalization_respects_enabled_and_allowlist() {
        assert!(normalize_sponsorblock(false, Some(vec!["sponsor".into()])).is_empty());
        assert_eq!(
            normalize_sponsorblock(true, None),
            vec!["sponsor", "intro", "outro"]
        );
        assert_eq!(
            normalize_sponsorblock(true, Some(vec!["outro".into(), "x".into(), "outro".into()])),
            vec!["outro"]
        );
    }

    #[test]
    fn build_args_ends_options_before_url() {
        let args = build_args(
            "mp3",
            "--exec=touch /tmp/x",
            "/tmp/out",
            "",
            false,
            None,
            None,
            &BuildPrefs::default(),
            "",
            "",
        );
        let idx = args
            .iter()
            .position(|a| a == "--")
            .expect("end-of-options marker");
        assert_eq!(
            args.get(idx + 1).map(String::as_str),
            Some("--exec=touch /tmp/x")
        );
    }

    #[test]
    fn validate_http_url_rejects_local_and_option_like_values() {
        assert!(validate_http_url("https://example.com/v").is_ok());
        assert!(validate_http_url("http://127.0.0.1:8080/a").is_ok());
        assert!(validate_http_url("--exec=touch /tmp/x").is_err());
        assert!(validate_http_url("file:///etc/passwd").is_err());
        assert!(validate_http_url("javascript:alert(1)").is_err());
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
pub async fn list_stem_models() -> Result<serde_json::Value, String> {
    let cat = crate::stems::StemModelCatalog::new();
    let catalog = cat.load();
    let cache = crate::stems::StemCache::new();
    let mut models: Vec<serde_json::Value> = Vec::new();
    for m in catalog.models {
        models.push(serde_json::json!({
            "id": m.id,
            "name": m.name,
            "mode": m.mode,
            "provider": m.provider,
            "stems": m.stems,
            "size_bytes": m.size_bytes,
            "min_ram_mb": m.min_ram_mb,
            "tier": m.tier,
            "default": m.default,
            "installed": cache.is_model_installed(&m.id),
            "model_path": cache.model_path(&m.id).to_string_lossy().to_string(),
        }));
    }
    Ok(
        serde_json::json!({ "schema_version": catalog.schema_version, "updated_at": catalog.updated_at, "models": models }),
    )
}

#[tauri::command]
pub async fn install_stem_model(
    model_id: String,
    _url: String,
    _sha256: Option<String>,
) -> Result<String, String> {
    // Never accept a URL or checksum from the caller: both must come from the signed catalog entry.
    let cat = crate::stems::StemModelCatalog::new().load();
    let model = cat
        .models
        .iter()
        .find(|m| m.id == model_id)
        .ok_or_else(|| format!("Modelo '{}' não encontrado.", model_id))?;
    let resolved_url = model.download_url.clone().unwrap_or_default();
    if resolved_url.is_empty() {
        return Err("Modelo não possui URL de download.".into());
    }
    validate_http_url(&resolved_url)?;
    let resolved_sha = model.sha256.clone().unwrap_or_default();
    if resolved_sha.trim().is_empty() || resolved_sha.starts_with("substituir") {
        return Err("Modelo sem checksum SHA-256 válido no catálogo.".into());
    }
    let cache = crate::stems::StemCache::new();
    let downloader = crate::stems::ModelDownloader {
        cache: cache.clone(),
    };
    let progress_cb: std::sync::Arc<dyn Fn(crate::stems::StemSeparatorStage) + Send + Sync> =
        std::sync::Arc::new(|p| {
            let _ = p;
        });
    let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    downloader
        .ensure_model(
            &model_id,
            &resolved_url,
            Some(&resolved_sha),
            progress_cb,
            cancel,
        )
        .await
}

#[tauri::command]
pub async fn remove_stem_model(model_id: String) -> Result<(), String> {
    if model_id.is_empty()
        || model_id.len() > 64
        || model_id.contains("..")
        || !model_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
    {
        return Err("Identificador de modelo inválido.".into());
    }
    let cache = crate::stems::StemCache::new();
    let downloader = crate::stems::ModelDownloader { cache };
    downloader.remove_model(&model_id)
}

#[tauri::command]
pub async fn separate_stems(
    state: State<'_, AppState>,
    input_path: String,
    model_id: Option<String>,
    output_dir: Option<String>,
) -> Result<Vec<String>, String> {
    #[cfg(not(feature = "pro"))]
    {
        let _ = (state, input_path, model_id, output_dir);
        return Err("Recurso Pro não disponível na edição Core.".into());
    }
    #[cfg(feature = "pro")]
    {
        use crate::stems::{StemCache, StemModelCatalog};
        let mid = model_id.clone().unwrap_or_else(|| {
            // Prefer an installed ONNX model; otherwise fall back to external binary if present.
            let cache = crate::stems::StemCache::new();
            let cat = crate::stems::StemModelCatalog::new().load();
            if let Some(m) = cat
                .models
                .iter()
                .find(|m| m.provider == "onnx" && cache.is_model_installed(&m.id))
            {
                return m.id.clone();
            }
            if std::path::Path::new(&state.separator).exists() {
                return "external-4stems".to_string();
            }
            "mdx-vocal-fast".to_string()
        });
        let catalog = StemModelCatalog::new().load();
        let model = catalog
            .models
            .iter()
            .find(|m| m.id == mid)
            .ok_or_else(|| format!("Modelo '{}' não encontrado no catálogo.", mid))?;
        let cache = StemCache::new();
        let out_dir = output_dir.unwrap_or_else(|| {
            std::path::Path::new(&input_path)
                .parent()
                .map(|p| p.join("stems").to_string_lossy().to_string())
                .unwrap_or_else(|| "./stems".to_string())
        });
        let _ = std::fs::create_dir_all(&out_dir);

        match model.provider.as_str() {
            "demucs-local" => {
                use crate::stems::StemSeparatorProvider;
                let provider = crate::stems::DemucsLocalProvider::new();
                let progress: std::sync::Arc<
                    dyn Fn(crate::stems::StemSeparatorStage) + Send + Sync,
                > = std::sync::Arc::new(|_| {});
                let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let res = provider.separate(&input_path, &mid, None, progress, cancel)?;
                let stems: Vec<String> = res
                    .stems
                    .values()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                return Ok(stems);
            }
            "external" => {
                let sep = state.separator.clone();
                if !std::path::Path::new(&sep).exists() {
                    return Err("Separador de stems não encontrado. Instale o Demucs (pip install demucs) ou o Spleeter.".into());
                }
                let ext = crate::stems::ExternalBinaryProvider::new(sep);
                let progress: std::sync::Arc<
                    dyn Fn(crate::stems::StemSeparatorStage) + Send + Sync,
                > = std::sync::Arc::new(|_| {});
                let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let res = ext.separate(&input_path, &mid, None, progress, cancel)?;
                let mut stems: Vec<String> = res
                    .stems
                    .values()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                if stems.is_empty() {
                    // fallback collect
                    if let Ok(entries) = std::fs::read_dir(&out_dir) {
                        for e in entries.flatten() {
                            let fp = e.path();
                            if let Some(ext) = fp.extension() {
                                let e = ext.to_string_lossy().to_lowercase();
                                if e == "wav" || e == "mp3" || e == "flac" {
                                    stems.push(fp.to_string_lossy().to_string());
                                }
                            }
                        }
                    }
                }
                return Ok(stems);
            }
            "onnx" => {
                if !cache.is_model_installed(&mid) {
                    return Err(format!("Modelo '{}' não instalado. Baixe-o primeiro.", mid));
                }
                let model_path = cache.model_path(&mid).to_string_lossy().to_string();
                let provider = crate::stems::OnnxLocalProvider::new();
                let progress: std::sync::Arc<
                    dyn Fn(crate::stems::StemSeparatorStage) + Send + Sync,
                > = std::sync::Arc::new(|_| {});
                let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let res = provider.separate(&input_path, &model_path, progress, cancel)?;
                let stems: Vec<String> = res
                    .stems
                    .values()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                return Ok(stems);
            }
            "cloud-api" => {
                let key = crate::license::load_license_key().unwrap_or_default();
                let provider = crate::stems::CloudApiProvider::new(key);
                let progress: std::sync::Arc<
                    dyn Fn(crate::stems::StemSeparatorStage) + Send + Sync,
                > = std::sync::Arc::new(|_| {});
                let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let res = provider
                    .separate(&input_path, &mid, None, progress, cancel)
                    .await?;
                let stems: Vec<String> = res
                    .stems
                    .values()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                return Ok(stems);
            }
            _ => return Err(format!("Provider desconhecido: {}", model.provider)),
        }
    }
    #[allow(unreachable_code)]
    Ok(vec![])
}

#[tauri::command]
pub async fn stem_engine_status() -> Result<crate::stems::RuntimeStatus, String> {
    Ok(crate::stems::EngineManager::new().status())
}

#[tauri::command]
pub async fn stem_engine_disk_usage() -> Result<crate::stems::StemDiskUsage, String> {
    Ok(crate::stems::EngineManager::new().disk_usage())
}

#[tauri::command]
pub async fn stem_engine_install_venv(
    app: tauri::AppHandle,
) -> Result<crate::stems::RuntimeStatus, String> {
    use tauri::Emitter;
    let progress: std::sync::Arc<dyn Fn(crate::stems::StemSeparatorStage) + Send + Sync> =
        std::sync::Arc::new(move |stage| {
            let _ = app.emit("stem-engine-progress", &stage);
        });
    tauri::async_runtime::spawn_blocking(move || {
        crate::stems::EngineManager::new().install_venv(progress)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn stem_engine_uninstall() -> Result<(), String> {
    crate::stems::EngineManager::new().uninstall()
}

#[tauri::command]
pub async fn stem_clear_cache() -> Result<(), String> {
    crate::stems::EngineManager::new().clear_stems_cache()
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
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
}
