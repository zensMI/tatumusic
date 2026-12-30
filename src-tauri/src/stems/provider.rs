use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemSeparatorStage {
    pub stage: String,
    pub percent: f64,
    pub message: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemSeparatorMetadata {
    pub duration_sec: f64,
    pub sample_rate: u32,
    pub processing_time_sec: f64,
    pub provider_used: String,
    #[serde(default)]
    pub device: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemSeparatorResult {
    pub stems: std::collections::HashMap<String, PathBuf>,
    pub metadata: StemSeparatorMetadata,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemEngine {
    pub id: String,
    pub platform: String,
    pub device: String,
    pub version: String,
    pub download_url: String,
    pub size_bytes: u64,
    pub sha256: Option<String>,
    pub entrypoint: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemModel {
    pub id: String,
    pub name: String,
    pub mode: String,
    pub provider: String,
    pub stems: Vec<String>,
    pub download_url: Option<String>,
    pub size_bytes: u64,
    pub sha256: Option<String>,
    pub min_ram_mb: u64,
    pub tier: String,
    pub default: bool,
    #[serde(default)]
    pub engine_required: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemCatalog {
    pub schema_version: u32,
    pub updated_at: String,
    #[serde(default)]
    pub engines: Vec<StemEngine>,
    pub models: Vec<StemModel>,
}

pub trait StemSeparatorProvider: Send + Sync {
    fn name(&self) -> &'static str;
    fn separate(
        &self,
        input_path: &str,
        model_id: &str,
        requested_stems: Option<Vec<String>>,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
        cancel: Arc<std::sync::atomic::AtomicBool>,
    ) -> Result<StemSeparatorResult, String>;
}
