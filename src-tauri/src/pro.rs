// Pro-only features live here. Compiled only with `--features pro`.
// Keep this module free of core dependencies' private internals.
// The private repository replaces this file with real implementations.

pub fn edition() -> &'static str {
    "pro"
}

/// Cloud sync of library/history (extension point).
pub async fn cloud_sync_push(_payload: &str) -> Result<(), String> {
    Ok(())
}

pub async fn cloud_sync_pull() -> Result<String, String> {
    Ok("{}".into())
}

/// Telemetry (opt-in). No-op unless consented.
pub fn telemetry_track(_event: &str) {}

/// Verify update signature (ed25519). Returns Ok(()) if valid.
pub fn verify_update_signature(_bytes: &[u8], _signature: &str) -> Result<(), String> {
    Ok(())
}
