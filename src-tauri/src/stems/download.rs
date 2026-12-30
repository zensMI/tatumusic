use crate::stems::cache::StemCache;
use crate::stems::provider::StemSeparatorStage;
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub struct ModelDownloader {
    pub cache: StemCache,
}

impl ModelDownloader {
    pub fn new() -> Self {
        Self {
            cache: StemCache::new(),
        }
    }

    /// Download a .onnx model to tmp/, validate sha256, then move to models/.
    pub async fn ensure_model(
        &self,
        model_id: &str,
        url: &str,
        expected_sha256: Option<&str>,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<AtomicBool>,
    ) -> Result<String, String> {
        let parsed = reqwest::Url::parse(url).map_err(|_| "URL de modelo inválida.".to_string())?;
        if !matches!(parsed.scheme(), "http" | "https") {
            return Err("URL de modelo deve usar http:// ou https://.".into());
        }
        let final_path = self.cache.model_path(model_id);
        if final_path.exists() {
            return Ok(final_path.to_string_lossy().to_string());
        }

        let tmp_path = self
            .cache
            .tmp_dir
            .join(format!("{}.part", StemCache::safe_id(model_id)));
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(600))
            .build()
            .map_err(|e| e.to_string())?;
        let resp = client.get(url).send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("Falha ao baixar modelo: HTTP {}", resp.status()));
        }
        let total = resp.content_length().unwrap_or(0);
        let mut file = std::fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        let mut downloaded: u64 = 0;
        let mut stream = resp.bytes_stream();

        while let Some(chunk) = stream.next().await {
            if cancel.load(Ordering::Relaxed) {
                drop(file);
                let _ = std::fs::remove_file(&tmp_path);
                return Err("Download cancelado".to_string());
            }
            let chunk = chunk.map_err(|e| e.to_string())?;
            file.write_all(&chunk).map_err(|e| e.to_string())?;
            hasher.update(&chunk);
            downloaded += chunk.len() as u64;
            let percent = if total > 0 {
                (downloaded as f64 / total as f64) * 100.0
            } else {
                0.0
            };
            on_progress(StemSeparatorStage {
                stage: "download".to_string(),
                percent,
                message: format!("Baixando modelo {:.0}%", percent),
            });
        }
        file.flush().map_err(|e| e.to_string())?;
        drop(file);

        let actual = format!("{:x}", hasher.finalize());
        if expected_sha256.is_none() || expected_sha256.map(|s| s.trim().is_empty()).unwrap_or(true)
        {
            let _ = std::fs::remove_file(&tmp_path);
            return Err("Checksum SHA-256 ausente para o modelo.".into());
        }
        if let Some(expected) = expected_sha256 {
            if actual != expected.trim().to_ascii_lowercase() {
                let _ = std::fs::remove_file(&tmp_path);
                return Err(format!(
                    "Integridade do modelo inválida (esperado {}, obtido {}).",
                    expected, actual
                ));
            }
        }
        std::fs::rename(&tmp_path, &final_path).map_err(|e| e.to_string())?;
        on_progress(StemSeparatorStage {
            stage: "download".to_string(),
            percent: 100.0,
            message: "Modelo instalado.".to_string(),
        });
        Ok(final_path.to_string_lossy().to_string())
    }

    pub fn remove_model(&self, model_id: &str) -> Result<(), String> {
        let p = self.cache.model_path(model_id);
        if p.exists() {
            std::fs::remove_file(p).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

pub fn path_exists(p: &str) -> bool {
    Path::new(p).exists()
}
