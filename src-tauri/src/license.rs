use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize)]
pub struct LicenseStatus {
    pub valid: bool,
    pub edition: String,
    pub message: String,
}

#[cfg(feature = "pro")]
fn server_url() -> String {
    option_env!("TATUMUSIC_LICENSE_SERVER")
        .unwrap_or("https://license.tatumusic.app")
        .to_string()
}

#[cfg(feature = "pro")]
fn license_path() -> std::path::PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("tatumusic")
        .join("license.json")
}

#[cfg(feature = "pro")]
pub fn load_status() -> LicenseStatus {
    let path = license_path();
    if !path.exists() {
        return LicenseStatus {
            valid: false,
            edition: "core".into(),
            message: "Nenhuma licença ativada. Modo Core.".into(),
        };
    }
    let raw = std::fs::read_to_string(&path).unwrap_or_default();
    let key: String = serde_json::from_str::<serde_json::Value>(&raw)
        .ok()
        .and_then(|v| v.get("key").and_then(|k| k.as_str()).map(String::from))
        .unwrap_or_default();
    if key.is_empty() {
        return LicenseStatus {
            valid: false,
            edition: "core".into(),
            message: "Licença inválida. Modo Core.".into(),
        };
    }
    // Re-validate against server (best effort).
    validate_key(&key)
}

#[cfg(feature = "pro")]
pub async fn activate(key: String) -> LicenseStatus {
    let status = validate_key(&key);
    if status.valid {
        let path = license_path();
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&path, serde_json::json!({ "key": key }).to_string());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
    }
    status
}

#[cfg(feature = "pro")]
fn validate_key(key: &str) -> LicenseStatus {
    let url = format!("{}/validate?key={}", server_url(), urlencoding_simple(key));
    let out = std::process::Command::new("curl")
        .args(["-s", "-m", "10", &url])
        .output();
    match out {
        Ok(o) if o.status.success() => {
            let text = String::from_utf8_lossy(&o.stdout);
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
                if v.get("valid").and_then(|b| b.as_bool()).unwrap_or(false) {
                    return LicenseStatus {
                        valid: true,
                        edition: "pro".into(),
                        message: "Licença Pro ativa.".into(),
                    };
                }
            }
            LicenseStatus {
                valid: false,
                edition: "core".into(),
                message: "Licença rejeitada pelo servidor. Modo Core.".into(),
            }
        }
        _ => LicenseStatus {
            valid: false,
            edition: "core".into(),
            message: "Servidor de licença indisponível. Modo Core.".into(),
        },
    }
}

#[cfg(feature = "pro")]
fn urlencoding_simple(s: &str) -> String {
    s.bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.' || b == b'~' {
                (b as char).to_string()
            } else {
                format!("%{:02X}", b)
            }
        })
        .collect()
}

#[cfg(not(feature = "pro"))]
pub fn load_status() -> LicenseStatus {
    LicenseStatus {
        valid: false,
        edition: "core".into(),
        message: "Edição Core.".into(),
    }
}

#[cfg(not(feature = "pro"))]
pub async fn activate(_key: String) -> LicenseStatus {
    load_status()
}

#[cfg(feature = "pro")]
pub fn load_license_key() -> Option<String> {
    let path = license_path();
    if !path.exists() {
        return None;
    }
    let raw = std::fs::read_to_string(&path).ok()?;
    serde_json::from_str::<serde_json::Value>(&raw)
        .ok()
        .and_then(|v| v.get("key").and_then(|k| k.as_str()).map(String::from))
}

#[cfg(not(feature = "pro"))]
pub fn load_license_key() -> Option<String> {
    None
}

#[tauri::command]
pub async fn get_license_status() -> LicenseStatus {
    load_status()
}

#[tauri::command]
pub async fn activate_license(key: String) -> LicenseStatus {
    activate(key).await
}
