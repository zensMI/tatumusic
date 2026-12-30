use super::provider::{StemSeparatorMetadata, StemSeparatorResult, StemSeparatorStage};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

const CLOUD_API_BASE: &str = "https://api.tatumusic.com/stems";

pub struct CloudApiProvider {
    pub api_base: String,
    pub license_key: String,
}

impl CloudApiProvider {
    pub fn new(license_key: String) -> Self {
        Self {
            api_base: std::env::var("TATUMUSIC_STEMS_URL")
                .unwrap_or_else(|_| CLOUD_API_BASE.to_string()),
            license_key,
        }
    }

    pub async fn separate(
        &self,
        input_path: &str,
        model_id: &str,
        requested_stems: Option<Vec<String>>,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<AtomicBool>,
    ) -> Result<StemSeparatorResult, String> {
        on_progress(StemSeparatorStage {
            stage: "upload".to_string(),
            percent: 0.0,
            message: "Enviando áudio para a nuvem...".to_string(),
        });
        let bytes = std::fs::read(input_path).map_err(|e| format!("Falha ao ler áudio: {}", e))?;
        let filename = std::path::Path::new(input_path)
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(filename)
            .mime_str("application/octet-stream")
            .map_err(|e| e.to_string())?;
        let mut form = reqwest::multipart::Form::new()
            .part("audio", part)
            .text("model_id", model_id.to_string());
        if let Some(stems) = requested_stems {
            form = form.text("stems", stems.join(","));
        }
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(600))
            .build()
            .map_err(|e| e.to_string())?;
        let resp = client
            .post(&self.api_base)
            .header("Authorization", format!("Bearer {}", self.license_key))
            .multipart(form)
            .send()
            .await
            .map_err(|e| format!("Falha ao enviar áudio: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("API de stems retornou HTTP {}", resp.status()));
        }
        let job: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let job_id = job
            .get("job_id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Resposta da API sem job_id".to_string())?
            .to_string();

        // Poll until done
        let mut attempts = 0;
        loop {
            if cancel.load(Ordering::Relaxed) {
                let _ = client
                    .delete(format!("{}/{}", self.api_base, job_id))
                    .header("Authorization", format!("Bearer {}", self.license_key))
                    .send()
                    .await;
                return Err("Cancelado".to_string());
            }
            attempts += 1;
            let status_resp = client
                .get(format!("{}/{}", self.api_base, job_id))
                .header("Authorization", format!("Bearer {}", self.license_key))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            let status: serde_json::Value = status_resp.json().await.map_err(|e| e.to_string())?;
            let state = status
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("processing");
            let pct = status
                .get("progress")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0);
            on_progress(StemSeparatorStage {
                stage: state.to_string(),
                percent: pct,
                message: format!("Processando na nuvem ({})", state),
            });
            match state {
                "done" => {
                    let stems = status
                        .get("stems")
                        .and_then(|v| v.as_object())
                        .ok_or_else(|| "Resposta sem stems".to_string())?;
                    let out_dir = PathBuf::from(input_path)
                        .parent()
                        .map(|p| p.join("stems"))
                        .unwrap_or_else(|| PathBuf::from("./stems"));
                    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
                    let mut result: HashMap<String, PathBuf> = HashMap::new();
                    for (name, url_val) in stems {
                        let url = url_val.as_str().ok_or("URL de stem inválida")?;
                        let parsed_url =
                            reqwest::Url::parse(url).map_err(|_| "URL de stem inválida")?;
                        if !matches!(parsed_url.scheme(), "http" | "https") {
                            return Err("URL de stem deve usar http:// ou https://.".into());
                        }
                        let safe_name: String = name
                            .chars()
                            .map(|c| {
                                if c.is_ascii_alphanumeric() || matches!(c, '_' | '-') {
                                    c
                                } else {
                                    '_'
                                }
                            })
                            .collect();
                        if safe_name.is_empty() {
                            return Err("Nome de stem inválido.".into());
                        }
                        let file_resp = client.get(url).send().await.map_err(|e| e.to_string())?;
                        if let Some(len) = file_resp.content_length() {
                            if len > 512 * 1024 * 1024 {
                                return Err("Arquivo de stem muito grande.".into());
                            }
                        }
                        let data = file_resp.bytes().await.map_err(|e| e.to_string())?;
                        if data.len() > 512 * 1024 * 1024 {
                            return Err("Arquivo de stem muito grande.".into());
                        }
                        let path = out_dir.join(format!("{}.wav", safe_name));
                        std::fs::write(&path, &data).map_err(|e| e.to_string())?;
                        result.insert(safe_name, path);
                    }
                    on_progress(StemSeparatorStage {
                        stage: "done".to_string(),
                        percent: 100.0,
                        message: "Concluído.".to_string(),
                    });
                    return Ok(StemSeparatorResult {
                        stems: result,
                        metadata: StemSeparatorMetadata {
                            duration_sec: status
                                .get("duration")
                                .and_then(|v| v.as_f64())
                                .unwrap_or(0.0),
                            sample_rate: 44100,
                            processing_time_sec: status
                                .get("processing_time")
                                .and_then(|v| v.as_f64())
                                .unwrap_or(0.0),
                            provider_used: "cloud".to_string(),
                            device: None,
                        },
                    });
                }
                "error" => {
                    let msg = status
                        .get("error")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Erro desconhecido");
                    return Err(format!("Falha na nuvem: {}", msg));
                }
                _ => {}
            }
            if attempts > 300 {
                return Err("Tempo esgotado aguardando a nuvem.".to_string());
            }
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        }
    }
}
