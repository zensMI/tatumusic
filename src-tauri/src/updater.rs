use tokio::process::Command;

pub async fn update_ytdlp(ytdlp: &str) -> anyhow::Result<String> {
    let out = Command::new(ytdlp).arg("--update").output().await?;
    let mut msg = String::from_utf8_lossy(&out.stdout).to_string();
    msg.push_str(&String::from_utf8_lossy(&out.stderr));
    if !out.status.success() {
        anyhow::bail!("{}", msg);
    }
    Ok(msg)
}

pub struct AppUpdate {
    pub version: String,
    pub url: String,
    pub notes: String,
    pub signature: String,
}

pub async fn check_app_update() -> anyhow::Result<AppUpdate> {
    let url =
        option_env!("TATUMUSIC_UPDATE_URL").unwrap_or("https://updates.tatumusic.app/latest.json");
    let out = Command::new("curl")
        .args(["-s", "-m", "10", url])
        .output()
        .await?;
    if !out.status.success() {
        anyhow::bail!("network error");
    }
    let v: serde_json::Value = serde_json::from_str(&String::from_utf8_lossy(&out.stdout))
        .map_err(|e| anyhow::anyhow!("parse error: {}", e))?;
    let download_url = v.get("url").and_then(|x| x.as_str()).unwrap_or("");
    let safe_url = reqwest::Url::parse(download_url)
        .ok()
        .filter(|u| matches!(u.scheme(), "http" | "https"))
        .map(|u| u.to_string())
        .unwrap_or_default();
    Ok(AppUpdate {
        version: v
            .get("version")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string(),
        url: safe_url,
        notes: v
            .get("notes")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string(),
        signature: v
            .get("signature")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string(),
    })
}

/// Verify an update payload signature (Pro). In Core this is a no-op success.
pub fn verify_update_signature(bytes: &[u8], signature: &str) -> Result<(), String> {
    #[cfg(feature = "pro")]
    {
        crate::pro::verify_update_signature(bytes, signature).map_err(|e| e)?;
    }
    #[cfg(not(feature = "pro"))]
    {
        let _ = (bytes, signature);
    }
    Ok(())
}
