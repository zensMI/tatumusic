use super::provider::{StemSeparatorMetadata, StemSeparatorResult, StemSeparatorStage};
use crate::stems::cache::StemCache;
use crate::stems::download::ModelDownloader;
use ort::session::Session;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub struct OnnxLocalProvider {
    pub cache: StemCache,
    pub downloader: ModelDownloader,
}

impl OnnxLocalProvider {
    pub fn new() -> Self {
        let cache = StemCache::new();
        let downloader = ModelDownloader {
            cache: cache.clone(),
        };
        Self { cache, downloader }
    }

    pub async fn ensure_model(
        &self,
        model_id: &str,
        url: &str,
        sha256: Option<&str>,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<AtomicBool>,
    ) -> Result<String, String> {
        self.downloader
            .ensure_model(model_id, url, sha256, on_progress, cancel)
            .await
    }

    pub fn separate(
        &self,
        input_path: &str,
        model_path: &str,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<AtomicBool>,
    ) -> Result<StemSeparatorResult, String> {
        let start = std::time::Instant::now();
        on_progress(StemSeparatorStage {
            stage: "loading".to_string(),
            percent: 0.0,
            message: "Carregando modelo...".to_string(),
        });

        // Decode audio to WAV (mono/stereo) using ffmpeg into tmp.
        let wav_path = self.cache.tmp_dir.join("input.wav");
        let ffmpeg = crate::resolve_bin("ffmpeg");
        let status = std::process::Command::new(&ffmpeg)
            .args([
                "-y",
                "-i",
                input_path,
                "-ar",
                "44100",
                "-ac",
                "2",
                wav_path.to_str().unwrap(),
            ])
            .status()
            .map_err(|e| format!("ffmpeg não encontrado: {}", e))?;
        if !status.success() {
            return Err("Falha ao decodificar áudio.".to_string());
        }

        // Read samples
        let mut reader = hound::WavReader::open(&wav_path).map_err(|e| e.to_string())?;
        let spec = reader.spec();
        let sr = spec.sample_rate;
        let channels = spec.channels as usize;
        let mut samples: Vec<f32> = Vec::new();
        for s in reader.samples::<f32>() {
            samples.push(s.unwrap_or(0.0));
        }
        let total_frames = samples.len() / channels;

        // Build session
        let env = ort::init().build().map_err(|e| e.to_string())?;
        let mut session = Session::builder(&env)
            .map_err(|e| e.to_string())?
            .commit_from_file(model_path)
            .map_err(|e| e.to_string())?;

        on_progress(StemSeparatorStage {
            stage: "processing".to_string(),
            percent: 0.0,
            message: "Processando...".to_string(),
        });

        // Chunked inference. Assume model input name "mix" shape [1, channels, samples].
        // We'll use a fixed chunk of ~6 seconds.
        let chunk_frames = (sr as usize) * 6;
        let hop = chunk_frames; // no overlap for simplicity
        let mut stem_accum: HashMap<String, Vec<f32>> = HashMap::new();
        let num_chunks = (total_frames + chunk_frames - 1) / chunk_frames.max(1);

        for (ci, chunk_start) in (0..total_frames).step_by(hop).enumerate() {
            if cancel.load(Ordering::Relaxed) {
                return Err("Cancelado".to_string());
            }
            let end = (chunk_start + chunk_frames).min(total_frames);
            let n = end - chunk_start;
            // Build input tensor [1, channels, n]
            let mut input_data: Vec<f32> = vec![0.0; channels * n];
            for f in 0..n {
                for c in 0..channels {
                    let idx = (chunk_start + f) * channels + c;
                    if idx < samples.len() {
                        input_data[c * n + f] = samples[idx];
                    }
                }
            }
            let input_shape = vec![1i64, channels as i64, n as i64];
            let input_tensor = ort::value::Tensor::from_array((input_shape, input_data))
                .map_err(|e| e.to_string())?;
            let input_name = session
                .inputs()
                .first()
                .map(|i| i.name().to_string())
                .unwrap_or_else(|| "mix".to_string());
            let outputs = session
                .run(ort::inputs![input_name.as_str() => input_tensor])
                .map_err(|e| e.to_string())?;

            // Collect outputs: each output is a stem [1, channels, n]
            for (name, val) in outputs.iter() {
                let arr = val.try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
                let data = arr.1;
                let acc = stem_accum
                    .entry(name.to_string())
                    .or_insert_with(|| vec![0.0; total_frames * channels]);
                for f in 0..n {
                    for c in 0..channels {
                        let src_idx = c * n + f;
                        let dst_idx = (chunk_start + f) * channels + c;
                        if src_idx < data.len() && dst_idx < acc.len() {
                            acc[dst_idx] += data[src_idx];
                        }
                    }
                }
            }

            let pct = ((ci + 1) as f64 / num_chunks as f64) * 100.0;
            on_progress(StemSeparatorStage {
                stage: "processing".to_string(),
                percent: pct,
                message: format!("Processando bloco {}/{}", ci + 1, num_chunks),
            });
        }

        // Write stems
        let out_dir = PathBuf::from(input_path)
            .parent()
            .unwrap_or(std::path::Path::new("."))
            .join("stems");
        std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
        let mut stems: HashMap<String, PathBuf> = HashMap::new();
        for (name, data) in &stem_accum {
            let path = out_dir.join(format!("{}.wav", name));
            let spec = hound::WavSpec {
                channels: channels as u16,
                sample_rate: sr,
                bits_per_sample: 32,
                sample_format: hound::SampleFormat::Float,
            };
            let mut writer = hound::WavWriter::create(&path, spec).map_err(|e| e.to_string())?;
            for s in data {
                writer.write_sample(*s).map_err(|e| e.to_string())?;
            }
            writer.finalize().map_err(|e| e.to_string())?;
            stems.insert(name.clone(), path);
        }

        on_progress(StemSeparatorStage {
            stage: "done".to_string(),
            percent: 100.0,
            message: "Concluído.".to_string(),
        });

        Ok(StemSeparatorResult {
            stems,
            metadata: StemSeparatorMetadata {
                duration_sec: total_frames as f64 / sr as f64,
                sample_rate: sr,
                processing_time_sec: start.elapsed().as_secs_f64(),
                provider_used: "onnx".to_string(),
                device: Some("cpu".to_string()),
            },
        })
    }
}
