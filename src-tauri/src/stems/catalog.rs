use super::provider::{StemCatalog, StemEngine, StemModel};
use crate::stems::cache::StemCache;

const CATALOG_URL: &str = "https://downloads.enscure.dev/tatumusic/manifest.json";

pub struct StemModelCatalog {
    pub cache: StemCache,
}

impl StemModelCatalog {
    pub fn new() -> Self {
        Self {
            cache: StemCache::new(),
        }
    }

    pub fn load(&self) -> StemCatalog {
        if let Ok(cat) = self.fetch_remote() {
            let _ = self
                .cache
                .write_cached_catalog(&serde_json::to_string_pretty(&cat).unwrap_or_default());
            return cat;
        }
        if let Some(cached) = self.cache.read_cached_catalog() {
            if let Ok(cat) = serde_json::from_str::<StemCatalog>(&cached) {
                return cat;
            }
        }
        self.default_catalog()
    }

    fn fetch_remote(&self) -> Result<StemCatalog, String> {
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .map_err(|e| e.to_string())?;
        let resp = client.get(CATALOG_URL).send().map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}", resp.status()));
        }
        let text = resp.text().map_err(|e| e.to_string())?;
        serde_json::from_str::<StemCatalog>(&text).map_err(|e| e.to_string())
    }

    pub fn default_catalog(&self) -> StemCatalog {
        StemCatalog {
            schema_version: 2,
            updated_at: "2026-12-29T00:00:00Z".to_string(),
            engines: vec![
                StemEngine {
                    id: "demucs-cpu-v1".to_string(),
                    platform: "linux-x64".to_string(),
                    device: "cpu".to_string(),
                    version: "1.0.0".to_string(),
                    download_url: "https://downloads.enscure.dev/tatumusic/engines/demucs-cpu-linux-x64-v1.tar.zst".to_string(),
                    size_bytes: 420_000_000,
                    sha256: None,
                    entrypoint: "bin/demucs".to_string(),
                },
                StemEngine {
                    id: "demucs-cuda-v1".to_string(),
                    platform: "linux-x64".to_string(),
                    device: "cuda".to_string(),
                    version: "1.0.0".to_string(),
                    download_url: "https://downloads.enscure.dev/tatumusic/engines/demucs-cuda-linux-x64-v1.tar.zst".to_string(),
                    size_bytes: 1_600_000_000,
                    sha256: None,
                    entrypoint: "bin/demucs".to_string(),
                },
            ],
            models: vec![
                StemModel {
                    id: "htdemucs".to_string(),
                    name: "HTDemucs (4 Stems - Padrão)".to_string(),
                    mode: "local".to_string(),
                    provider: "demucs-local".to_string(),
                    stems: vec![
                        "vocals".to_string(),
                        "drums".to_string(),
                        "bass".to_string(),
                        "other".to_string(),
                    ],
                    download_url: None,
                    size_bytes: 88_080_384,
                    sha256: None,
                    min_ram_mb: 4096,
                    tier: "free".to_string(),
                    default: true,
                    engine_required: Some("demucs".to_string()),
                },
                StemModel {
                    id: "htdemucs_6s".to_string(),
                    name: "HTDemucs 6 Stems (Guitarra + Piano)".to_string(),
                    mode: "local".to_string(),
                    provider: "demucs-local".to_string(),
                    stems: vec![
                        "vocals".to_string(),
                        "drums".to_string(),
                        "bass".to_string(),
                        "guitar".to_string(),
                        "piano".to_string(),
                        "other".to_string(),
                    ],
                    download_url: None,
                    size_bytes: 88_080_384,
                    sha256: None,
                    min_ram_mb: 4096,
                    tier: "pro".to_string(),
                    default: false,
                    engine_required: Some("demucs".to_string()),
                },
                StemModel {
                    id: "cloud-hq-6stems".to_string(),
                    name: "6 Stems Alta Qualidade (Nuvem)".to_string(),
                    mode: "cloud".to_string(),
                    provider: "cloud-api".to_string(),
                    stems: vec![
                        "vocals".to_string(),
                        "drums".to_string(),
                        "bass".to_string(),
                        "guitar".to_string(),
                        "piano".to_string(),
                        "other".to_string(),
                    ],
                    download_url: None,
                    size_bytes: 0,
                    sha256: None,
                    min_ram_mb: 512,
                    tier: "pro".to_string(),
                    default: false,
                    engine_required: None,
                },
            ],
        }
    }
}
