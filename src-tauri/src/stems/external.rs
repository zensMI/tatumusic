use super::provider::{StemSeparatorMetadata, StemSeparatorResult, StemSeparatorStage};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub struct ExternalBinaryProvider {
    pub binary: String,
}

impl ExternalBinaryProvider {
    pub fn new(binary: String) -> Self {
        Self { binary }
    }

    pub fn separate(
        &self,
        input_path: &str,
        _model_id: &str,
        _requested_stems: Option<Vec<String>>,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<AtomicBool>,
    ) -> Result<StemSeparatorResult, String> {
        on_progress(StemSeparatorStage {
            stage: "processing".to_string(),
            percent: 0.0,
            message: "Iniciando separação...".to_string(),
        });
        if cancel.load(Ordering::Relaxed) {
            return Err("Cancelado".to_string());
        }
        let out_dir = std::path::Path::new(input_path)
            .parent()
            .map(|p| p.join("stems").to_string_lossy().to_string())
            .unwrap_or_else(|| "./stems".to_string());
        let _ = std::fs::create_dir_all(&out_dir);
        let is_spleeter = self.binary.to_lowercase().contains("spleeter");
        let mut cmd = std::process::Command::new(&self.binary);
        if is_spleeter {
            cmd.args([
                "separate",
                "-p",
                "spleeter:4stems",
                "-o",
                &out_dir,
                input_path,
            ]);
        } else {
            cmd.args(["-o", &out_dir, input_path]);
        }
        let output = cmd.output().map_err(|e| e.to_string())?;
        if !output.status.success() {
            let msg = String::from_utf8_lossy(&output.stderr);
            return Err(if msg.trim().is_empty() {
                format!("Separador saiu com código {:?}", output.status.code())
            } else {
                msg.to_string()
            });
        }
        let mut stems: HashMap<String, PathBuf> = HashMap::new();
        let base = std::path::Path::new(&out_dir);
        if let Ok(entries) = std::fs::read_dir(base) {
            for e in entries.flatten() {
                let p = e.path();
                if p.is_dir() {
                    if let Ok(inner) = std::fs::read_dir(&p) {
                        for f in inner.flatten() {
                            let fp = f.path();
                            if let Some(ext) = fp.extension() {
                                let e = ext.to_string_lossy().to_lowercase();
                                if e == "wav" || e == "mp3" || e == "flac" {
                                    let name = fp
                                        .file_stem()
                                        .unwrap_or_default()
                                        .to_string_lossy()
                                        .to_string();
                                    stems.insert(name, fp);
                                }
                            }
                        }
                    }
                } else if let Some(ext) = p.extension() {
                    let e = ext.to_string_lossy().to_lowercase();
                    if e == "wav" || e == "mp3" || e == "flac" {
                        let name = p
                            .file_stem()
                            .unwrap_or_default()
                            .to_string_lossy()
                            .to_string();
                        stems.insert(name, p);
                    }
                }
            }
        }
        on_progress(StemSeparatorStage {
            stage: "done".to_string(),
            percent: 100.0,
            message: "Concluído.".to_string(),
        });
        Ok(StemSeparatorResult {
            stems,
            metadata: StemSeparatorMetadata {
                duration_sec: 0.0,
                sample_rate: 44100,
                processing_time_sec: 0.0,
                provider_used: "external".to_string(),
                device: Some("cpu".to_string()),
            },
        })
    }
}
