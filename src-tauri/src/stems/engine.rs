use crate::stems::cache::StemCache;
use crate::stems::provider::StemSeparatorStage;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RuntimeStatus {
    pub installed: bool,
    pub mode: String,   // "venv" | "portable" | "none"
    pub device: String, // "cpu" | "cuda" | "mps"
    pub version: Option<String>,
    pub venv_path: Option<PathBuf>,
    pub demucs_bin: Option<PathBuf>,
    pub cuda_available: bool,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StemDiskUsage {
    pub engine_bytes: u64,
    pub models_bytes: u64,
    pub cache_bytes: u64,
    pub total_bytes: u64,
}

pub struct EngineManager {
    pub cache: StemCache,
}

impl EngineManager {
    pub fn new() -> Self {
        Self {
            cache: StemCache::new(),
        }
    }

    pub fn demucs_bin_in_venv(venv_dir: &Path) -> PathBuf {
        if cfg!(windows) {
            venv_dir.join("Scripts").join("demucs.exe")
        } else {
            venv_dir.join("bin").join("demucs")
        }
    }

    pub fn python_bin_in_venv(venv_dir: &Path) -> PathBuf {
        if cfg!(windows) {
            venv_dir.join("Scripts").join("python.exe")
        } else {
            venv_dir.join("bin").join("python3")
        }
    }

    pub fn detect_cuda() -> bool {
        Command::new("nvidia-smi")
            .arg("--query-gpu=name")
            .arg("--format=csv,noheader")
            .output()
            .map(|o| o.status.success() && !o.stdout.is_empty())
            .unwrap_or(false)
    }

    pub fn status(&self) -> RuntimeStatus {
        let status_path = self.cache.runtime_status_path();
        if let Ok(raw) = fs::read_to_string(&status_path) {
            if let Ok(mut st) = serde_json::from_str::<RuntimeStatus>(&raw) {
                if let Some(ref bin) = st.demucs_bin {
                    if bin.exists() {
                        return st;
                    }
                }
                st.installed = false;
                st.error = Some("Binário do motor não encontrado no caminho salvo.".to_string());
                return st;
            }
        }

        let venv = self.cache.venv_dir();
        let bin = Self::demucs_bin_in_venv(&venv);
        if bin.exists() {
            let cuda = Self::detect_cuda();
            return RuntimeStatus {
                installed: true,
                mode: "venv".to_string(),
                device: if cuda {
                    "cuda".to_string()
                } else {
                    "cpu".to_string()
                },
                version: None,
                venv_path: Some(venv),
                demucs_bin: Some(bin),
                cuda_available: cuda,
                error: None,
            };
        }

        RuntimeStatus {
            installed: false,
            mode: "none".to_string(),
            device: if Self::detect_cuda() {
                "cuda".to_string()
            } else {
                "cpu".to_string()
            },
            version: None,
            venv_path: None,
            demucs_bin: None,
            cuda_available: Self::detect_cuda(),
            error: None,
        }
    }

    /// Creates an isolated Python venv inside `<data_dir>/tatumusic/engine/venv`
    /// and installs `demucs` only inside that private environment.
    pub fn install_venv(
        &self,
        on_progress: Arc<dyn Fn(StemSeparatorStage) + Send + Sync>,
    ) -> Result<RuntimeStatus, String> {
        let venv_dir = self.cache.venv_dir();
        fs::create_dir_all(&self.cache.engine_dir).map_err(|e| e.to_string())?;

        on_progress(StemSeparatorStage {
            stage: "venv".to_string(),
            percent: 10.0,
            message: "Criando ambiente virtual isolado...".to_string(),
        });

        let python_cmd = if cfg!(windows) { "python" } else { "python3" };
        let status = Command::new(python_cmd)
            .args(["-m", "venv", &venv_dir.to_string_lossy()])
            .status()
            .map_err(|e| format!("Falha ao executar {} -m venv: {}", python_cmd, e))?;
        if !status.success() {
            return Err("Falha ao criar ambiente virtual isolado (.venv).".to_string());
        }

        on_progress(StemSeparatorStage {
            stage: "install".to_string(),
            percent: 45.0,
            message: "Instalando demucs no ambiente isolado...".to_string(),
        });

        let venv_python = Self::python_bin_in_venv(&venv_dir);
        // Pin demucs to avoid pulling an unreviewed version from PyPI.
        let pip_status = Command::new(&venv_python)
            .args([
                "-m",
                "pip",
                "install",
                "--quiet",
                "--no-input",
                "--disable-pip-version-check",
                "demucs==4.0.1",
            ])
            .status()
            .map_err(|e| format!("Falha ao instalar demucs no .venv: {}", e))?;
        if !pip_status.success() {
            return Err("pip install demucs falhou dentro do .venv isolado.".to_string());
        }

        on_progress(StemSeparatorStage {
            stage: "healthcheck".to_string(),
            percent: 85.0,
            message: "Validando instalação do motor...".to_string(),
        });

        let demucs_bin = Self::demucs_bin_in_venv(&venv_dir);
        let hc = Command::new(&demucs_bin)
            .arg("--help")
            .output()
            .map_err(|e| format!("Healthcheck falhou: {}", e))?;
        if !hc.status.success() {
            return Err("Healthcheck do demucs retornou código de erro.".to_string());
        }

        let cuda_out = Command::new(&venv_python)
            .args([
                "-c",
                "import torch; print('cuda' if torch.cuda.is_available() else 'cpu')",
            ])
            .output()
            .ok()
            .and_then(|o| String::from_utf8(o.stdout).ok())
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|| "cpu".to_string());
        let cuda_available = cuda_out == "cuda";

        let runtime_status = RuntimeStatus {
            installed: true,
            mode: "venv".to_string(),
            device: if cuda_available {
                "cuda".to_string()
            } else {
                "cpu".to_string()
            },
            version: Some("1.0.0".to_string()),
            venv_path: Some(venv_dir),
            demucs_bin: Some(demucs_bin),
            cuda_available,
            error: None,
        };

        let json = serde_json::to_string_pretty(&runtime_status).map_err(|e| e.to_string())?;
        fs::write(self.cache.runtime_status_path(), json).map_err(|e| e.to_string())?;

        on_progress(StemSeparatorStage {
            stage: "done".to_string(),
            percent: 100.0,
            message: format!("Motor pronto ({}).", runtime_status.device),
        });

        Ok(runtime_status)
    }

    pub fn uninstall(&self) -> Result<(), String> {
        let venv = self.cache.venv_dir();
        if venv.exists() {
            fs::remove_dir_all(&venv).map_err(|e| e.to_string())?;
        }
        let status = self.cache.runtime_status_path();
        if status.exists() {
            fs::remove_file(&status).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn clear_stems_cache(&self) -> Result<(), String> {
        if self.cache.stems_cache_dir.exists() {
            fs::remove_dir_all(&self.cache.stems_cache_dir).map_err(|e| e.to_string())?;
            fs::create_dir_all(&self.cache.stems_cache_dir).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn disk_usage(&self) -> StemDiskUsage {
        let engine_bytes = dir_size(&self.cache.engine_dir);
        let models_bytes = dir_size(&self.cache.models_dir);
        let cache_bytes = dir_size(&self.cache.stems_cache_dir);
        StemDiskUsage {
            engine_bytes,
            models_bytes,
            cache_bytes,
            total_bytes: engine_bytes + models_bytes + cache_bytes,
        }
    }
}

fn dir_size(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total += dir_size(&p);
            } else if let Ok(meta) = entry.metadata() {
                total += meta.len();
            }
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disk_usage_returns_consistent_total() {
        let mgr = EngineManager::new();
        let usage = mgr.disk_usage();
        assert_eq!(
            usage.total_bytes,
            usage.engine_bytes + usage.models_bytes + usage.cache_bytes
        );
    }

    #[test]
    fn runtime_status_reports_mode_and_device() {
        let mgr = EngineManager::new();
        let st = mgr.status();
        assert!(st.device == "cpu" || st.device == "cuda");
        assert!(st.mode == "none" || st.mode == "venv" || st.mode == "portable");
    }
}
