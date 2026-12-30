use rusqlite::params;
use std::process::Stdio;
use tatumusic_lib::commands;
use tatumusic_lib::db;
use tatumusic_lib::library;
use tatumusic_lib::resolve_bin;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 {
        eprintln!("Uso: tatu \"URL\" [preset]");
        std::process::exit(1);
    }
    let url = args[1].clone();
    let preset = args.get(2).cloned().unwrap_or_else(|| "mp3".to_string());

    let data_dir = dirs::data_dir().unwrap_or_default().join("tatumusic");
    std::fs::create_dir_all(&data_dir).ok();
    let db_path = data_dir.join("tatumusic.db");
    let conn = db::open(&db_path).expect("db");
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
    std::fs::create_dir_all(&download_dir).ok();
    let cookies = db::get_setting(&conn, "cookies_browser").unwrap_or_default();

    let id = uuid::Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO downloads (id,url,title,preset,status,created_at) VALUES (?1,?2,?3,?4,'queued',?5)",
        params![id, url, None::<String>, preset, chrono_now()],
    ).ok();

    // Prefer the bundled sidecars next to this executable, as the app does.
    let ytdlp = resolve_bin("yt-dlp");
    let ffmpeg = resolve_bin("ffmpeg");
    let qjs = resolve_bin("qjs");
    let mut args = commands::build_args(
        &preset,
        &url,
        &download_dir,
        &cookies,
        false,
        None,
        None,
        &commands::BuildPrefs::default(),
        &ffmpeg,
        &qjs,
    );

    // Capture final file path and metadata for the library database.
    let path_file = tatumusic_lib::runner::work_path(&format!("tatumusic_cli_{}.path", id));
    let meta_file = tatumusic_lib::runner::work_path(&format!("tatumusic_cli_{}.meta", id));
    let _ = std::fs::remove_file(&path_file);
    let _ = std::fs::remove_file(&meta_file);
    args.extend([
        "--print-to-file".into(),
        "after_move:filepath".into(),
        path_file.to_string_lossy().to_string(),
    ]);
    args.extend([
        "--print-to-file".into(),
        "after_move:%(title)s".into(),
        meta_file.to_string_lossy().to_string(),
    ]);
    args.extend([
        "--print-to-file".into(),
        "after_move:%(artist,uploader|)s".into(),
        meta_file.to_string_lossy().to_string(),
    ]);
    args.extend([
        "--print-to-file".into(),
        "after_move:%(album,playlist_title|Singles)s".into(),
        meta_file.to_string_lossy().to_string(),
    ]);

    let mut child = Command::new(&ytdlp)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap_or_else(|e| {
            eprintln!("Erro ao iniciar yt-dlp ({}): {}", ytdlp, e);
            std::process::exit(1);
        });

    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();

    // Drain stderr in parallel so the child never blocks on a full pipe.
    let stderr_task = tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();
        let mut buf = String::new();
        while let Ok(Some(line)) = reader.next_line().await {
            buf.push_str(&line);
            buf.push('\n');
        }
        buf
    });

    let mut lines = BufReader::new(stdout).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        if let Some(rest) = line.strip_prefix("TATU:") {
            let parts: Vec<&str> = rest.split('|').collect();
            if parts.len() == 3 {
                print!(
                    "\r{} {} ETA {}",
                    parts[0].trim(),
                    parts[1].trim(),
                    parts[2].trim()
                );
                use std::io::Write;
                std::io::stdout().flush().ok();
            }
        }
    }
    let status = child.wait().await.unwrap();
    let stderr_buf = stderr_task.await.unwrap_or_default();

    if status.success() {
        let output_path = std::fs::read_to_string(&path_file)
            .ok()
            .and_then(|s| {
                s.lines()
                    .filter(|l| !l.trim().is_empty())
                    .last()
                    .map(|l| l.trim().to_string())
            })
            .filter(|p| std::path::Path::new(p).exists());
        let meta = std::fs::read_to_string(&meta_file).unwrap_or_default();
        let meta_lines: Vec<&str> = meta.lines().collect();
        let title = meta_lines
            .first()
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        let artist = meta_lines
            .get(1)
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        let album = meta_lines
            .get(2)
            .map(|s| s.to_string())
            .filter(|s| !s.is_empty());
        conn.execute(
            "UPDATE downloads SET status='done', output_path=?1, title=?2, artist=?3, album=?4, finished_at=?5 WHERE id=?6",
            params![output_path, title, artist, album, chrono_now(), id],
        ).ok();
        let _ = std::fs::remove_file(&path_file);
        let _ = std::fs::remove_file(&meta_file);
        println!();
        match &output_path {
            Some(p) => println!("Guardado: {}", p),
            None => println!("Guardado na toca ({}).", download_dir),
        }
    } else {
        let _ = std::fs::remove_file(&path_file);
        let _ = std::fs::remove_file(&meta_file);
        eprintln!("\nErro no download.");
        if !stderr_buf.trim().is_empty() {
            eprintln!("{}", stderr_buf.trim());
        }
        conn.execute(
            "UPDATE downloads SET status='error', error=?1 WHERE id=?2",
            params![stderr_buf.trim(), id],
        )
        .ok();
        std::process::exit(1);
    }
}

fn chrono_now() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
}
