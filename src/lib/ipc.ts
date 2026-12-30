import { invoke } from "@tauri-apps/api/core";

export interface ProbeEntry {
  id: string;
  title?: string | null;
  url?: string | null;
  duration?: number | null;
  thumbnail?: string | null;
}

export interface Probe {
  id: string;
  title?: string | null;
  uploader?: string | null;
  artist?: string | null;
  album?: string | null;
  duration?: number | null;
  thumbnail?: string | null;
  webpage_url?: string | null;
  entries?: ProbeEntry[] | null;
}

export interface Settings {
  download_dir: string;
  max_concurrent: number;
  default_preset: string;
  cookies_browser: string;
  filename_template: string;
  path_template: string;
  embed_thumbnail: boolean;
  embed_metadata: boolean;
  normalize_audio: boolean;
  watch_clipboard: boolean;
  telemetry_opt_in: boolean;
}

export interface Download {
  id: string;
  url: string;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  thumbnail?: string | null;
  preset: string;
  output_path?: string | null;
  size_bytes?: number;
  status: string;
  progress: number;
  error?: string | null;
  created_at: number;
  finished_at?: number | null;
}

export interface Progress {
  id: string;
  percent: number;
  speed: number;
  eta: number;
  downloaded_bytes: number;
  total_bytes: number;
}

export interface RuntimeStatus {
  installed: boolean;
  mode: string;
  device: string;
  version?: string | null;
  venv_path?: string | null;
  demucs_bin?: string | null;
  cuda_available: boolean;
  error?: string | null;
}

export interface StemDiskUsage {
  engine_bytes: number;
  models_bytes: number;
  cache_bytes: number;
  total_bytes: number;
}

export const api = {
  getSettings: () => invoke<Settings>("get_settings"),
  setSetting: (key: string, value: string) => invoke<void>("set_setting", { key, value }),
  probe: (url: string) => invoke<Probe>("probe_cmd", { url }),
  enqueue: (url: string, preset: string, title?: string, artist?: string, album?: string, thumbnail?: string, playlistItems?: string, section?: string, sponsorblock?: boolean, sponsorblockCategories?: string[]) =>
    invoke<string>("enqueue", { url, preset, title, artist, album, thumbnail, playlist_items: playlistItems, section, sponsorblock, sponsorblock_categories: sponsorblockCategories }),
  cancel: (id: string) => invoke<void>("cancel_download", { id }),
  deleteDownload: (id: string) => invoke<void>("delete_download", { id }),
  clearFinishedDownloads: () => invoke<void>("clear_finished_downloads"),
  resume: (id: string) => invoke<void>("resume_download", { id }),
  listDownloads: () => invoke<Download[]>("list_downloads"),
  updateYtdlp: () => invoke<string>("update_ytdlp"),
  checkFfmpeg: () => invoke<string>("check_ffmpeg"),
  writeTags: (path: string, metadata: { title: string; artist: string; album: string; genre: string; year: string }) =>
    invoke<void>("write_tags", { path, ...metadata }),
  getLicenseStatus: () => invoke<{ valid: boolean; edition: string; message: string }>("get_license_status"),
  activateLicense: (key: string) => invoke<{ valid: boolean; edition: string; message: string }>("activate_license", { key }),
  checkAppUpdate: () => invoke<{ version: string; url: string; notes: string; signature: string }>("check_app_update"),
  cloudSyncPush: (payload: string) => invoke<void>("cloud_sync_push", { payload }),
  telemetryTrack: (event: string) => invoke<void>("telemetry_track", { event }),
  listStemModels: () => invoke<{ schema_version: number; updated_at: string; models: Array<{ id: string; name: string; mode: string; provider: string; stems: string[]; size_bytes: number; min_ram_mb: number; tier: string; default: boolean; installed: boolean; model_path: string }> }>("list_stem_models"),
  installStemModel: (modelId: string, url: string, sha256?: string) =>
    invoke<string>("install_stem_model", { model_id: modelId, url, sha256 }),
  removeStemModel: (modelId: string) => invoke<void>("remove_stem_model", { model_id: modelId }),
  separateStems: (inputPath: string, modelId?: string, outputDir?: string) =>
    invoke<string[]>("separate_stems", { input_path: inputPath, model_id: modelId, output_dir: outputDir }),
  stemEngineStatus: () => invoke<RuntimeStatus>("stem_engine_status"),
  stemEngineDiskUsage: () => invoke<StemDiskUsage>("stem_engine_disk_usage"),
  stemEngineInstallVenv: () => invoke<RuntimeStatus>("stem_engine_install_venv"),
  stemEngineUninstall: () => invoke<void>("stem_engine_uninstall"),
  stemClearCache: () => invoke<void>("stem_clear_cache"),
};