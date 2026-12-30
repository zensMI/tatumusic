use std::fs;
use std::path::PathBuf;

#[derive(Clone)]
pub struct StemCache {
    pub base_dir: PathBuf,
    pub catalog_dir: PathBuf,
    pub engine_dir: PathBuf,
    pub models_dir: PathBuf,
    pub tmp_dir: PathBuf,
    pub stems_cache_dir: PathBuf,
}

impl StemCache {
    pub fn new() -> Self {
        let base = dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("tatumusic");
        let base_dir = base.clone();
        let catalog_dir = base.join("catalog");
        let engine_dir = base.join("engine");
        let models_dir = base.join("models");
        let tmp_dir = base.join("tmp");
        let stems_cache_dir = base.join("stems_cache");
        for d in [
            &catalog_dir,
            &engine_dir,
            &models_dir,
            &tmp_dir,
            &stems_cache_dir,
        ] {
            let _ = fs::create_dir_all(d);
        }
        Self {
            base_dir,
            catalog_dir,
            engine_dir,
            models_dir,
            tmp_dir,
            stems_cache_dir,
        }
    }

    pub fn venv_dir(&self) -> PathBuf {
        self.engine_dir.join("venv")
    }

    pub fn runtime_status_path(&self) -> PathBuf {
        self.engine_dir.join("runtime-status.json")
    }

    pub fn safe_id(value: &str) -> String {
        let cleaned: String = value
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.') {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        if cleaned.is_empty() || cleaned.trim_matches('.').is_empty() {
            "invalid".to_string()
        } else {
            cleaned
        }
    }

    pub fn model_path(&self, model_id: &str) -> PathBuf {
        self.models_dir
            .join(format!("{}.onnx", Self::safe_id(model_id)))
    }

    pub fn is_model_installed(&self, model_id: &str) -> bool {
        self.model_path(model_id).exists()
    }

    pub fn stems_cache_path(&self, audio_hash: &str, model_id: &str) -> PathBuf {
        self.stems_cache_dir.join(format!(
            "{}_{}",
            Self::safe_id(audio_hash),
            Self::safe_id(model_id)
        ))
    }

    pub fn catalog_cache_path(&self) -> PathBuf {
        self.catalog_dir.join("manifest.cache.json")
    }

    pub fn read_cached_catalog(&self) -> Option<String> {
        std::fs::read_to_string(self.catalog_cache_path())
            .or_else(|_| std::fs::read_to_string(self.catalog_dir.join("models.cache.json")))
            .ok()
    }

    pub fn write_cached_catalog(&self, content: &str) -> Result<(), String> {
        std::fs::write(self.catalog_cache_path(), content).map_err(|e| e.to_string())
    }

    pub fn audio_hash(input_path: &str) -> String {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(input_path.as_bytes());
        if let Ok(meta) = std::fs::metadata(input_path) {
            hasher.update(meta.len().to_string().as_bytes());
        }
        format!("{:x}", hasher.finalize())[..16].to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn audio_hash_is_stable() {
        let a = StemCache::audio_hash("/tmp/foo.wav");
        let b = StemCache::audio_hash("/tmp/foo.wav");
        assert_eq!(a, b);
        assert_eq!(a.len(), 16);
    }
    #[test]
    fn cache_dirs_created() {
        let c = StemCache::new();
        assert!(c.engine_dir.ends_with("engine"));
        assert!(c.models_dir.ends_with("models"));
        assert!(c.stems_cache_dir.ends_with("stems_cache"));
    }
    #[test]
    fn model_path_never_escapes_models_dir() {
        let c = StemCache::new();
        let p = c.model_path("../../etc/passwd");
        assert_eq!(p.parent(), Some(c.models_dir.as_path()));
        assert!(p.starts_with(&c.models_dir));
    }
}
