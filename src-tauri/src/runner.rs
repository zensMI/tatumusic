use std::collections::HashMap;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;
use tauri::{AppHandle, Emitter};

#[derive(Clone, serde::Serialize)]
pub struct Progress {
    pub id: String,
    pub percent: String,
    pub speed: String,
    pub eta: String,
}

pub type PidMap = Arc<Mutex<HashMap<String, u32>>>;

pub async fn run(
    app: AppHandle,
    id: String,
    ytdlp: &str,
    mut args: Vec<String>,
    pids: PidMap,
) -> anyhow::Result<Option<String>> {
    // capture final file path
    let print_file = std::env::temp_dir().join(format!("tatumusic_{}.path", id));
    let _ = std::fs::remove_file(&print_file);
    args.push("--print-to-file".into());
    args.push("after_move:filepath".into());
    args.push(print_file.to_string_lossy().to_string());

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
    let stderr_task = tokio::spawn(async move {
        let mut buf = String::new();
        while let Ok(Some(line)) = stderr_reader.next_line().await {
            buf.push_str(&line);
            buf.push('\n');
        }
        buf
    });

    while let Some(line) = lines.next_line().await? {
        if let Some(rest) = line.strip_prefix("TATU:") {
            let parts: Vec<&str> = rest.split('|').collect();
            if parts.len() == 3 {
                let _ = app.emit(
                    "download://progress",
                    Progress {
                        id: id.clone(),
                        percent: parts[0].trim().into(),
                        speed: parts[1].trim().into(),
                        eta: parts[2].trim().into(),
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
        let _ = app.emit("download://error", serde_json::json!({"id": id, "error": msg}));
        anyhow::bail!("{}", msg);
    }
    let output_path = std::fs::read_to_string(&print_file).ok().and_then(|s| s.lines().filter(|l| !l.trim().is_empty()).last().map(|l| l.trim().to_string()));
    let _ = std::fs::remove_file(&print_file);
    let _ = app.emit("download://done", serde_json::json!({"id": id, "output_path": output_path}));
    Ok(output_path)
}