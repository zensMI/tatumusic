use crate::stems::cache::StemCache;
use crate::stems::engine::EngineManager;
use crate::stems::provider::{
    StemSeparatorMetadata, StemSeparatorProvider, StemSeparatorResult, StemSeparatorStage,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub struct DemucsLocalProvider {
    pub cache: StemCache,
}

impl DemucsLocalProvider {
    pub fn new() -> Self {
        Self {
            cache: StemCache::new(),
        }
    }
}

impl StemSeparatorProvider for DemucsLocalProvider {
    fn name(&self) -> &'static str {
        "demucs-local"
    }

    fn separate(
        &self,
        input_path: &str,
        model_id: &str,
        requested_stems: Option<Vec<String>>,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<AtomicBool>,
    ) -> Result<StemSeparatorResult, String> {
        let start = Instant::now();
        let input = Path::new(input_path);
        if !input.exists() {
            return Err(format!("Arquivo de entrada não encontrado: {}", input_path));
        }

        let manager = EngineManager::new();
        let status = manager.status();
        let demucs_bin = status.demucs_bin.ok_or_else(|| {
            "Motor Demucs offline não está instalado. Use o gerenciador de motor para preparar o ambiente isolado."
                .to_string()
        })?;
        if !status.installed || !demucs_bin.exists() {
            return Err("Motor Demucs offline indisponível ou corrompido.".to_string());
        }

        let audio_hash = StemCache::audio_hash(input_path);
        let out_dir = self.cache.stems_cache_path(&audio_hash, model_id);
        fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

        let tmp_out = self
            .cache
            .tmp_dir
            .join(format!("demucs_{}_{}", audio_hash, model_id));
        let _ = fs::remove_dir_all(&tmp_out);
        fs::create_dir_all(&tmp_out).map_err(|e| e.to_string())?;

        on_progress(StemSeparatorStage {
            stage: "prepare".to_string(),
            percent: 5.0,
            message: format!("Iniciando Demucs ({}, {})...", model_id, status.device),
        });

        let mut cmd = Command::new(&demucs_bin);
        cmd.env("TORCH_HOME", &self.cache.models_dir)
            .args([
                "-n",
                model_id,
                "-d",
                &status.device,
                "-o",
                &tmp_out.to_string_lossy(),
                input_path,
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Falha ao iniciar demucs isolado: {}", e))?;

        loop {
            if cancel.load(Ordering::Relaxed) {
                let _ = child.kill();
                let _ = child.wait();
                let _ = fs::remove_dir_all(&tmp_out);
                return Err("Separação cancelada pelo usuário.".to_string());
            }
            match child.try_wait() {
                Ok(Some(exit)) => {
                    if !exit.success() {
                        let _ = fs::remove_dir_all(&tmp_out);
                        return Err(format!("demucs encerrou com erro ({}).", exit));
                    }
                    break;
                }
                Ok(None) => {
                    on_progress(StemSeparatorStage {
                        stage: "processing".to_string(),
                        percent: 50.0,
                        message: "Separando stems localmente...".to_string(),
                    });
                    std::thread::sleep(Duration::from_millis(250));
                }
                Err(e) => {
                    let _ = fs::remove_dir_all(&tmp_out);
                    return Err(format!("Erro aguardando demucs: {}", e));
                }
            }
        }

        // Demucs outputs to: <tmp_out>/<model_id>/<track_stem>/<stem>.wav
        let track_stem = input
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("track");
        let produced_dir = tmp_out.join(model_id).join(track_stem);

        let mut stems: HashMap<String, PathBuf> = HashMap::new();
        if let Ok(entries) = fs::read_dir(&produced_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("wav") {
                    if let Some(name) = p.file_stem().and_then(|s| s.to_str()) {
                        if let Some(ref req) = requested_stems {
                            if !req.iter().any(|r| r == name) {
                                continue;
                            }
                        }
                        let dest = out_dir.join(format!("{}.wav", name));
                        let _ = fs::copy(&p, &dest);
                        stems.insert(name.to_string(), dest);
                    }
                }
            }
        }

        let _ = fs::remove_dir_all(&tmp_out);

        if stems.is_empty() {
            return Err("Nenhum arquivo de stem foi produzido pelo Demucs.".to_string());
        }

        on_progress(StemSeparatorStage {
            stage: "done".to_string(),
            percent: 100.0,
            message: format!("{} stems prontos.", stems.len()),
        });

        Ok(StemSeparatorResult {
            stems,
            metadata: StemSeparatorMetadata {
                duration_sec: 0.0,
                sample_rate: 44100,
                processing_time_sec: start.elapsed().as_secs_f64(),
                provider_used: self.name().to_string(),
                device: Some(status.device),
            },
        })
    }
}
