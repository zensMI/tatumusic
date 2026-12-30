use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256};
use std::time::Duration;

const YTDLP_RELEASE_BASE: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

fn update_pubkey_b64() -> Option<&'static str> {
    option_env!("TATUMUSIC_UPDATE_PUBKEY").filter(|s| !s.trim().is_empty())
}

fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn ytdlp_asset_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "yt-dlp.exe"
    } else if cfg!(target_os = "macos") {
        "yt-dlp_macos"
    } else if cfg!(target_arch = "aarch64") {
        "yt-dlp_linux_aarch64"
    } else {
        "yt-dlp_linux"
    }
}

/// Read the expected SHA-256 for `asset` from yt-dlp's `SHA2-256SUMS` file.
pub fn parse_checksum_line(sums: &str, asset: &str) -> Option<String> {
    for line in sums.lines() {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?.trim_start_matches('*');
        if name == asset && hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()) {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

/// Download the latest yt-dlp binary and replace `ytdlp` only after checking its SHA-256.
pub async fn update_ytdlp(ytdlp: &str) -> anyhow::Result<String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .build()?;
    let asset = ytdlp_asset_name();

    let sums_resp = client
        .get(format!("{}/SHA2-256SUMS", YTDLP_RELEASE_BASE))
        .send()
        .await?;
    if !sums_resp.status().is_success() {
        anyhow::bail!("Falha ao obter SHA2-256SUMS: HTTP {}", sums_resp.status());
    }
    let sums = sums_resp.text().await?;
    let expected = parse_checksum_line(&sums, asset)
        .ok_or_else(|| anyhow::anyhow!("Checksum de {} não encontrado no release.", asset))?;

    let bin_resp = client
        .get(format!("{}/{}", YTDLP_RELEASE_BASE, asset))
        .send()
        .await?;
    if !bin_resp.status().is_success() {
        anyhow::bail!("Falha ao baixar {}: HTTP {}", asset, bin_resp.status());
    }
    let bytes = bin_resp.bytes().await?;
    let actual = sha256_hex(&bytes);
    if actual != expected {
        anyhow::bail!(
            "Checksum inválido para {} (esperado {}, obtido {}).",
            asset,
            expected,
            actual
        );
    }

    let target = std::path::Path::new(ytdlp);
    let dir = target.parent().unwrap_or_else(|| std::path::Path::new("."));
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("yt-dlp");
    let tmp = dir.join(format!(".{}.update.{}", file_name, std::process::id()));
    std::fs::write(&tmp, &bytes)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755))?;
    }
    if let Err(e) = std::fs::rename(&tmp, target) {
        let _ = std::fs::remove_file(&tmp);
        return Err(anyhow::anyhow!(
            "Não foi possível substituir {}: {}",
            ytdlp,
            e
        ));
    }
    Ok(format!(
        "yt-dlp atualizado ({}) com SHA-256 verificado.",
        asset
    ))
}

pub struct AppUpdate {
    pub version: String,
    pub url: String,
    pub notes: String,
    pub signature: String,
}

/// Canonical bytes covered by the update manifest signature.
pub fn manifest_signing_payload(version: &str, url: &str) -> String {
    format!("{}\n{}", version.trim(), url.trim())
}

pub fn verify_ed25519_signature(
    bytes: &[u8],
    signature_b64: &str,
    pubkey_b64: &str,
) -> Result<(), String> {
    if signature_b64.trim().is_empty() {
        return Err("Assinatura de atualização ausente.".into());
    }
    let pubkey_bytes = B64
        .decode(pubkey_b64.trim())
        .map_err(|e| format!("Chave pública de atualização inválida (base64): {e}"))?;
    let pubkey_arr: [u8; 32] = pubkey_bytes
        .try_into()
        .map_err(|_| "Chave pública Ed25519 deve ter exatamente 32 bytes.".to_string())?;
    let verifying_key = VerifyingKey::from_bytes(&pubkey_arr)
        .map_err(|e| format!("Chave pública Ed25519 inválida: {e}"))?;
    let sig_bytes = B64
        .decode(signature_b64.trim())
        .map_err(|e| format!("Assinatura inválida (base64): {e}"))?;
    let sig_arr: [u8; 64] = sig_bytes
        .try_into()
        .map_err(|_| "Assinatura Ed25519 deve ter exatamente 64 bytes.".to_string())?;
    let signature = Signature::from_bytes(&sig_arr);
    verifying_key
        .verify_strict(bytes, &signature)
        .map_err(|_| "Falha na verificação da assinatura Ed25519 da atualização.".to_string())
}

/// Verify the update manifest fields (`version` and `url`) against a base64 signature.
pub fn verify_update_manifest(
    version: &str,
    url: &str,
    signature: &str,
    pubkey_b64: &str,
) -> Result<(), String> {
    let payload = manifest_signing_payload(version, url);
    verify_ed25519_signature(payload.as_bytes(), signature, pubkey_b64)
}

pub async fn check_app_update() -> anyhow::Result<AppUpdate> {
    let url = option_env!("TATUMUSIC_UPDATE_URL")
        .unwrap_or("https://downloads.enscure.dev/tatumusic/latest.json");
    let parsed_feed = reqwest::Url::parse(url)?;
    if !matches!(parsed_feed.scheme(), "http" | "https") {
        anyhow::bail!("URL do manifesto de atualização inválida.");
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()?;
    let out = client.get(parsed_feed).send().await?;
    if !out.status().is_success() {
        anyhow::bail!("network error: HTTP {}", out.status());
    }
    let text = out.text().await?;
    let v: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| anyhow::anyhow!("parse error: {}", e))?;
    let version = v
        .get("version")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if version.is_empty() || version.len() > 64 {
        anyhow::bail!("Versão inválida no manifesto de atualização.");
    }
    let download_url = v.get("url").and_then(|x| x.as_str()).unwrap_or("");
    let safe_url = reqwest::Url::parse(download_url)
        .ok()
        .filter(|u| matches!(u.scheme(), "http" | "https"))
        .map(|u| u.to_string())
        .unwrap_or_default();
    if safe_url.is_empty() {
        anyhow::bail!("URL de download inválida no manifesto de atualização.");
    }
    let notes = v
        .get("notes")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .chars()
        .take(4000)
        .collect::<String>();
    let signature = v
        .get("signature")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let pubkey = update_pubkey_b64()
        .ok_or_else(|| anyhow::anyhow!("TATUMUSIC_UPDATE_PUBKEY não configurada neste build."))?;
    verify_update_manifest(&version, &safe_url, &signature, pubkey)
        .map_err(|e| anyhow::anyhow!(e))?;
    Ok(AppUpdate {
        version,
        url: safe_url,
        notes,
        signature,
    })
}

/// Verify raw update bytes with the Ed25519 public key embedded at build time.
pub fn verify_update_signature(bytes: &[u8], signature: &str) -> Result<(), String> {
    let pubkey = update_pubkey_b64()
        .ok_or_else(|| "TATUMUSIC_UPDATE_PUBKEY não configurada neste build.".to_string())?;
    verify_ed25519_signature(bytes, signature, pubkey)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    fn keypair() -> (SigningKey, String) {
        let sk = SigningKey::from_bytes(&[7u8; 32]);
        let pk = B64.encode(sk.verifying_key().to_bytes());
        (sk, pk)
    }

    #[test]
    fn manifest_signature_accepts_valid_and_rejects_tampered() {
        let (sk, pk) = keypair();
        let version = "0.2.0";
        let url = "https://downloads.enscure.dev/tatumusic/TatuMusic-0.2.0.AppImage";
        let sig = B64.encode(
            sk.sign(manifest_signing_payload(version, url).as_bytes())
                .to_bytes(),
        );
        assert!(verify_update_manifest(version, url, &sig, &pk).is_ok());
        assert!(verify_update_manifest("0.2.1", url, &sig, &pk).is_err());
        assert!(verify_update_manifest(version, "https://evil.example/x", &sig, &pk).is_err());
        assert!(verify_update_manifest(version, url, "", &pk).is_err());
    }

    #[test]
    fn checksum_line_is_parsed_for_the_requested_asset() {
        let sums =
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  yt-dlp_linux\n\
bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb *yt-dlp_macos\n";
        assert_eq!(
            parse_checksum_line(sums, "yt-dlp_linux").as_deref(),
            Some("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
        );
        assert_eq!(
            parse_checksum_line(sums, "yt-dlp_macos").as_deref(),
            Some("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")
        );
        assert!(parse_checksum_line(sums, "other").is_none());
        assert!(parse_checksum_line("not-a-hash yt-dlp_linux", "yt-dlp_linux").is_none());
    }

    #[test]
    fn sha256_hex_matches_known_value() {
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
