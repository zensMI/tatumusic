use std::path::PathBuf;

pub fn default_download_dir() -> PathBuf {
    dirs::audio_dir()
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join("Música"))
        .join("TatuMusic")
}

pub fn sanitize(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c => c,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sanitize_replaces_bad_chars() {
        assert_eq!(sanitize("a/b:c"), "a_b_c");
        assert_eq!(sanitize("clean"), "clean");
    }
    #[test]
    fn default_dir_ends_with_tatumusic() {
        assert!(default_download_dir().ends_with("TatuMusic"));
    }
}
