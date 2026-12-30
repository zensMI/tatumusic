use rusqlite::{params, Connection};
use std::path::Path;

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS downloads (
            id           TEXT PRIMARY KEY,
            url          TEXT NOT NULL,
            title        TEXT,
            artist       TEXT,
            album        TEXT,
            thumbnail    TEXT,
            preset       TEXT NOT NULL,
            output_path  TEXT,
            status       TEXT NOT NULL,
            progress     REAL DEFAULT 0,
            error        TEXT,
            playlist_id  TEXT,
            created_at   INTEGER NOT NULL,
            finished_at  INTEGER
        );
        CREATE TABLE IF NOT EXISTS playlists (
            id         TEXT PRIMARY KEY,
            url        TEXT NOT NULL,
            title      TEXT,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );",
    )?;
    // migrations for existing databases
    for stmt in [
        "ALTER TABLE downloads ADD COLUMN playlist_items TEXT",
        "ALTER TABLE downloads ADD COLUMN section TEXT",
        "ALTER TABLE downloads ADD COLUMN sponsorblock TEXT",
    ] {
        let _ = conn.execute(stmt, []);
    }
    // defaults
    let defaults = [
        ("download_dir", ""),
        ("max_concurrent", "3"),
        ("default_preset", "mp3"),
        ("cookies_browser", ""),
        ("filename_template", "%(artist,uploader|Desconhecido)s/%(album,playlist_title|Singles)s/%(track_number,playlist_index&%02d - |)s%(title)s.%(ext)s"),
        ("path_template", "artist-album-title"),
        ("embed_thumbnail", "true"),
        ("embed_metadata", "true"),
        ("normalize_audio", "false"),
        ("watch_clipboard", "false"),
        ("telemetry_opt_in", "false"),
    ];
    for (k, v) in defaults {
        conn.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
            params![k, v],
        )?;
    }
    Ok(conn)
}

pub fn get_setting(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |r| r.get(0),
    )
    .ok()
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![key, value],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    #[test]
    fn open_creates_defaults() {
        let dir = std::env::temp_dir().join(format!("tatumusic_db_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path: PathBuf = dir.join("t.db");
        let conn = open(&path).unwrap();
        assert_eq!(get_setting(&conn, "max_concurrent").as_deref(), Some("3"));
        assert_eq!(get_setting(&conn, "default_preset").as_deref(), Some("mp3"));
        assert_eq!(
            get_setting(&conn, "path_template").as_deref(),
            Some("artist-album-title")
        );
        assert_eq!(
            get_setting(&conn, "embed_thumbnail").as_deref(),
            Some("true")
        );
        assert_eq!(
            get_setting(&conn, "normalize_audio").as_deref(),
            Some("false")
        );
        for col in ["playlist_items", "section", "sponsorblock"] {
            let count: i64 = conn
                .query_row(
                    &format!(
                        "SELECT COUNT(*) FROM pragma_table_info('downloads') WHERE name='{}'",
                        col
                    ),
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(count, 1, "missing migration column {col}");
        }
        set_setting(&conn, "max_concurrent", "5").unwrap();
        assert_eq!(get_setting(&conn, "max_concurrent").as_deref(), Some("5"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
