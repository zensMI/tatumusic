use serde::Deserialize;
use tokio::process::Command;

#[derive(Debug, Clone, serde::Serialize, Deserialize)]
pub struct ProbeEntry {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub duration: Option<f64>,
    #[serde(default)]
    pub thumbnail: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, Deserialize)]
pub struct Probe {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub uploader: Option<String>,
    #[serde(default)]
    pub artist: Option<String>,
    #[serde(default)]
    pub album: Option<String>,
    #[serde(default)]
    pub duration: Option<f64>,
    #[serde(default)]
    pub thumbnail: Option<String>,
    #[serde(default)]
    pub webpage_url: Option<String>,
    #[serde(default)]
    pub entries: Option<Vec<ProbeEntry>>,
}

pub async fn probe(url: &str, ytdlp: &str) -> anyhow::Result<Probe> {
    let out = Command::new(ytdlp)
        .args(["-J", "--flat-playlist", "--", url])
        .output()
        .await?;
    if !out.status.success() {
        anyhow::bail!("{}", String::from_utf8_lossy(&out.stderr));
    }
    let mut p: Probe = serde_json::from_slice(&out.stdout)?;
    if p.webpage_url.is_none() {
        p.webpage_url = Some(url.to_string());
    }
    Ok(p)
}
