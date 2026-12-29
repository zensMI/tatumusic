use std::process::Command;

#[test]
fn tatu_without_args_prints_usage_and_exits_nonzero() {
    let bin = env!("CARGO_BIN_EXE_tatu");
    let out = Command::new(bin).output().expect("run tatu binary");
    assert!(!out.status.success());
    let stderr = String::from_utf8_lossy(&out.stderr);
    assert!(
        stderr.contains("Uso: tatu"),
        "expected usage message in stderr, got: {stderr}"
    );
}

#[cfg(unix)]
#[test]
fn tatu_handles_download_success_and_records_db() {
    use std::os::unix::fs::PermissionsExt;

    let tmp = std::env::temp_dir().join(format!("tatumusic_cli_it_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);
    let data_dir = tmp.join("data");
    let bin_dir = tmp.join("bin");
    std::fs::create_dir_all(&data_dir).unwrap();
    std::fs::create_dir_all(&bin_dir).unwrap();

    // Fake yt-dlp writes a dummy audio file and satisfies --print-to-file arguments.
    let fake_file = tmp.join("sample.mp3");
    std::fs::write(&fake_file, b"ID3").unwrap();
    let fake_ytdlp = bin_dir.join("yt-dlp");
    let script = format!(
        r#"#!/bin/sh
echo "TATU: 50.0%| 1.0MiB/s|00:01"
echo "TATU:100.0%| 1.0MiB/s|00:00"
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--print-to-file" ]; then
    tmpl="$2"
    target="$3"
    shift 3
    case "$tmpl" in
      *filepath*) echo "{file}" >> "$target" ;;
      *title*) echo "Faixa Teste" >> "$target" ;;
      *artist*) echo "Artista Teste" >> "$target" ;;
      *album*) echo "Album Teste" >> "$target" ;;
    esac
  else
    shift
  fi
done
exit 0
"#,
        file = fake_file.display()
    );
    std::fs::write(&fake_ytdlp, script).unwrap();
    let mut perms = std::fs::metadata(&fake_ytdlp).unwrap().permissions();
    perms.set_mode(0o755);
    std::fs::set_permissions(&fake_ytdlp, perms).unwrap();

    // Copy tatu binary to an isolated temp dir so resolve_bin picks up our fake yt-dlp from PATH.
    let isolated_bin = bin_dir.join("tatu");
    std::fs::copy(env!("CARGO_BIN_EXE_tatu"), &isolated_bin).unwrap();

    let out = Command::new(&isolated_bin)
        .args(["https://example.com/audio", "mp3"])
        .env("XDG_DATA_HOME", &data_dir)
        .env("HOME", &tmp)
        .env("PATH", &bin_dir)
        .output()
        .expect("run isolated tatu");

    assert!(
        out.status.success(),
        "expected success, stdout={}, stderr={}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        stdout.contains("Guardado"),
        "expected 'Guardado' in stdout, got: {stdout}"
    );
    assert!(
        data_dir.join("tatumusic").join("tatumusic.db").exists(),
        "expected sqlite DB to be created"
    );

    let _ = std::fs::remove_dir_all(&tmp);
}
