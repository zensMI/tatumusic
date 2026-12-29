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
  status: string;
  progress: number;
  error?: string | null;
  created_at: number;
  finished_at?: number | null;
}

export interface Progress {
  id: string;
  percent: string;
  speed: string;
  eta: string;
}

export const api = {
  getSettings: () => invoke<Settings>("get_settings"),
  setSetting: (key: string, value: string) => invoke<void>("set_setting", { key, value }),
  probe: (url: string) => invoke<Probe>("probe_cmd", { url }),
  enqueue: (url: string, preset: string, title?: string, artist?: string, album?: string, thumbnail?: string, playlistItems?: string, section?: string, sponsorblock?: boolean) =>
    invoke<string>("enqueue", { url, preset, title, artist, album, thumbnail, playlist_items: playlistItems, section, sponsorblock }),
  cancel: (id: string) => invoke<void>("cancel_download", { id }),
  resume: (id: string) => invoke<void>("resume_download", { id }),
  listDownloads: () => invoke<Download[]>("list_downloads"),
  updateYtdlp: () => invoke<string>("update_ytdlp"),
  getLicenseStatus: () => invoke<{ valid: boolean; edition: string; message: string }>("get_license_status"),
  activateLicense: (key: string) => invoke<{ valid: boolean; edition: string; message: string }>("activate_license", { key }),
  checkAppUpdate: () => invoke<{ version: string; url: string; notes: string; signature: string }>("check_app_update"),
  cloudSyncPush: (payload: string) => invoke<void>("cloud_sync_push", { payload }),
  telemetryTrack: (event: string) => invoke<void>("telemetry_track", { event }),
};