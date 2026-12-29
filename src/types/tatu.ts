export type NavTab = 'download' | 'library' | 'history' | 'settings' | 'design-system';

export type FormatId =
  | 'mp3-320'
  | 'flac'
  | 'opus'
  | 'm4a'
  | 'video-1080p'
  | 'video-best';

export type MediaKind = 'audio' | 'video';

export type MascotMood = 'idle' | 'downloading' | 'listening' | 'empty' | 'updating';

export type BrowserCookieSource =
  | 'none'
  | 'chrome'
  | 'firefox'
  | 'edge'
  | 'brave'
  | 'safari';

export type PathTemplateId =
  | 'artist-album-title'
  | 'artist-title'
  | 'flat-title';

export type SponsorBlockCategory =
  | 'sponsor'
  | 'intro'
  | 'outro'
  | 'selfpromo'
  | 'interaction'
  | 'music_offtopic';

export interface FormatOption {
  id: FormatId;
  label: string;
  shortLabel: string;
  extension: string;
  kind: MediaKind;
  bitrateKbps: number;
  codecLabel: string;
  description: string;
}

export interface PlaylistTrack {
  id: string;
  index: number;
  title: string;
  artist: string;
  durationSec: number;
  selected: boolean;
}

export interface MediaMetadata {
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  trackNumber?: number;
}

export interface MediaPreview {
  id: string;
  url: string;
  source: string;
  coverUrl: string;
  isVideoSource: boolean;
  isPlaylist: boolean;
  durationSec: number;
  metadata: MediaMetadata;
  tracks: PlaylistTrack[];
  waveform: number[];
}

export interface TrimConfig {
  enabled: boolean;
  startSec: number;
  endSec: number;
}

export interface SponsorBlockConfig {
  enabled: boolean;
  categories: SponsorBlockCategory[];
}

export type QueueStatus =
  | 'queued'
  | 'downloading'
  | 'converting'
  | 'tagging'
  | 'paused'
  | 'completed'
  | 'canceled'
  | 'error';

export interface QueueItem {
  id: string;
  url: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  coverUrl: string;
  formatId: FormatId;
  durationSec: number;
  totalBytes: number;
  downloadedBytes: number;
  progress: number; // 0..100
  speedBytesPerSec: number;
  etaSec: number;
  status: QueueStatus;
  outputPath: string;
  cliCommand: string;
  trimLabel?: string;
  sponsorBlockCount?: number;
  errorMessage?: string;
  addedAt: number;
}

export interface LibraryItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  coverUrl: string;
  formatId: FormatId;
  durationSec: number;
  sizeBytes: number;
  filePath: string;
  sourceUrl: string;
  downloadedAt: string;
  embeddedCover: boolean;
  embeddedTags: boolean;
  seedPitch: number;
}

export interface HistoryEntry {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  url: string;
  formatId: FormatId;
  status: 'completed' | 'error' | 'canceled';
  filePath: string;
  timestamp: string;
  durationLabel: string;
  sizeBytes: number;
  cliCommand: string;
  errorReason?: string;
}

export interface AppSettings {
  outputDir: string;
  pathTemplate: PathTemplateId;
  maxConcurrency: number;
  browserCookies: BrowserCookieSource;
  defaultFormat: FormatId;
  embedThumbnail: boolean;
  embedMetadata: boolean;
  normalizeAudio: boolean;
  watchClipboard: boolean;
  telemetryOptIn: boolean;
  notifyOnComplete: boolean;
  ytDlpVersion: string;
  ytDlpLatestVersion: string;
  ffmpegVersion: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'amber' | 'success' | 'danger' | 'neutral';
}
