use std::collections::HashMap;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;

#[derive(Clone, serde::Serialize)]
pub struct Progress {
    pub id: String,
    pub percent: f64,
    pub speed: f64,
    pub eta: f64,
    pub downloaded_bytes: f64,
    pub total_bytes: f64,
}

pub type PidMap = Arc<Mutex<HashMap<String, u32>>>;

/// Private work directory for temporary plan/path files (0700 on Unix).
pub fn work_path(name: &str) -> std::path::PathBuf {
    let dir = dirs::data_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("tatumusic")
        .join("tmp");
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
    }
    dir.join(name)
}

pub async fn run(
    app: AppHandle,
    id: String,
    ytdlp: &str,
    mut args: Vec<String>,
    pids: PidMap,
) -> anyhow::Result<Option<String>> {
    // capture final file path and the planned output path (used to clean partial files on cancel)
    let print_file = work_path(&format!("tatumusic_{}.path", id));
    let plan_file = work_path(&format!("tatumusic_{}.plan", id));
    let _ = std::fs::remove_file(&print_file);
    let _ = std::fs::remove_file(&plan_file);
    args.push("--print-to-file".into());
    args.push("after_move:filepath".into());
    args.push(print_file.to_string_lossy().to_string());
    args.push("--print-to-file".into());
    args.push("before_dl:filename".into());
    args.push(plan_file.to_string_lossy().to_string());

    eprintln!("[tatumusic] {} yt-dlp {:?}", id, args);
    let mut child = Command::new(ytdlp)
        .args(&args)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()?;

    if let Some(pid) = child.id() {
        pids.lock().await.insert(id.clone(), pid);
    }

    let stdout = child.stdout.take().unwrap();
    let mut lines = BufReader::new(stdout).lines();
    let mut stderr_buf = String::new();

    // read stderr in background
    let stderr = child.stderr.take().unwrap();
    let mut stderr_reader = BufReader::new(stderr).lines();
    let log_id = id.clone();
    let stderr_task = tokio::spawn(async move {
        let mut buf = String::new();
        while let Ok(Some(line)) = stderr_reader.next_line().await {
            eprintln!("[tatumusic:{}] {}", log_id, line);
            buf.push_str(&line);
            buf.push('\n');
        }
        buf
    });

    while let Some(line) = lines.next_line().await? {
        if let Some(rest) = line.strip_prefix("TATU:") {
            let parts: Vec<&str> = rest.split('|').collect();
            if parts.len() >= 3 {
                let percent = parts[0]
                    .trim()
                    .trim_end_matches('%')
                    .trim()
                    .parse::<f64>()
                    .unwrap_or(0.0);
                let speed = parts
                    .get(1)
                    .and_then(|s| s.trim().parse::<f64>().ok())
                    .unwrap_or(0.0);
                let eta = parts
                    .get(2)
                    .and_then(|s| s.trim().parse::<f64>().ok())
                    .unwrap_or(0.0);
                let downloaded = parts
                    .get(3)
                    .and_then(|s| s.trim().parse::<f64>().ok())
                    .unwrap_or(0.0);
                let total = parts
                    .get(4)
                    .and_then(|s| s.trim().parse::<f64>().ok())
                    .unwrap_or(0.0);
                let _ = app.emit(
                    "download://progress",
                    Progress {
                        id: id.clone(),
                        percent,
                        speed,
                        eta,
                        downloaded_bytes: downloaded,
                        total_bytes: total,
                    },
                );
            }
        }
    }

    let status = child.wait().await?;
    let _ = stderr_task.await.map(|s| stderr_buf = s);
    pids.lock().await.remove(&id);

    if !status.success() {
        let msg = if stderr_buf.trim().is_empty() {
            format!("yt-dlp saiu com código {:?}", status.code())
        } else {
            stderr_buf
        };
        eprintln!("[tatumusic] {} FAILED: {}", id, msg);
        let _ = app.emit(
            "download://error",
            serde_json::json!({"id": id, "error": msg}),
        );
        anyhow::bail!("{}", msg);
    }
    let output_path = std::fs::read_to_string(&print_file).ok().and_then(|s| {
        s.lines()
            .filter(|l| !l.trim().is_empty())
            .last()
            .map(|l| l.trim().to_string())
    });
    let _ = std::fs::remove_file(&print_file);
    let _ = std::fs::remove_file(&plan_file);
    let _ = app.emit(
        "download://done",
        serde_json::json!({"id": id, "output_path": output_path}),
    );
    Ok(output_path)
}

pub fn clear_plan(id: &str) {
    let plan_file = work_path(&format!("tatumusic_{}.plan", id));
    let _ = std::fs::remove_file(plan_file);
}

/// Remove files that this download created after `started_at` (seconds).
/// Uses the planned output path from yt-dlp to find `.part`, fragment and final files.
pub fn cleanup_partial(id: &str, started_at: i64) {
    use std::time::UNIX_EPOCH;
    let plan_file = work_path(&format!("tatumusic_{}.plan", id));
    let content = std::fs::read_to_string(&plan_file).unwrap_or_default();
    let _ = std::fs::remove_file(&plan_file);
    let cutoff = started_at - 5;
    for line in content.lines() {
        let target = line.trim();
        if target.is_empty() || target == "NA" {
            continue;
        }
        let path = std::path::Path::new(target);
        let (Some(dir), Some(name)) = (path.parent(), path.file_name().and_then(|n| n.to_str()))
        else {
            continue;
        };
        let Some(stem) = std::path::Path::new(name)
            .file_stem()
            .and_then(|s| s.to_str())
        else {
            continue;
        };
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let entry_name = entry.file_name().to_string_lossy().to_string();
            let is_related = entry_name == name || entry_name.starts_with(&format!("{}.", stem));
            if !is_related {
                continue;
            }
            let modified = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            if modified >= cutoff {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
}
