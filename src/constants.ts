import type { AppSettings } from './types/tatu';

export const DEFAULT_SETTINGS: AppSettings = {
  outputDir: '~/Música/TatuMusic',
  pathTemplate: 'artist-album-title',
  maxConcurrency: 3,
  browserCookies: 'firefox',
  defaultFormat: 'mp3-320',
  embedThumbnail: true,
  embedMetadata: true,
  normalizeAudio: false,
  watchClipboard: true,
  telemetryOptIn: false,
  notifyOnComplete: true,
  ytDlpVersion: '2026.11.18',
  ytDlpLatestVersion: '2026.12.24',
  ffmpegVersion: '7.1.1 (libmp3lame, flac, libopus)',
};
