import type {
  AppSettings,
  FormatId,
  FormatOption,
  LibraryItem,
  MediaMetadata,
  PathTemplateId,
  QueueItem,
  SponsorBlockCategory,
  SponsorBlockConfig,
  TrimConfig,
} from '../types/tatu';

export const FORMAT_OPTIONS: FormatOption[] = [
  {
    id: 'mp3-320',
    label: 'MP3 320 kbps',
    shortLabel: 'MP3 320',
    extension: 'mp3',
    kind: 'audio',
    bitrateKbps: 320,
    codecLabel: 'LAME CBR 320k',
    description: 'Compatibilidade universal com tags ID3v2.4',
  },
  {
    id: 'flac',
    label: 'FLAC Lossless',
    shortLabel: 'FLAC',
    extension: 'flac',
    kind: 'audio',
    bitrateKbps: 980,
    codecLabel: 'FLAC 16-bit/44.1kHz',
    description: 'Áudio sem perdas com Vorbis Comments',
  },
  {
    id: 'opus',
    label: 'OPUS 160 kbps',
    shortLabel: 'OPUS',
    extension: 'opus',
    kind: 'audio',
    bitrateKbps: 160,
    codecLabel: 'Opus VBR 160k',
    description: 'Alta eficiência mantendo transparência sonora',
  },
  {
    id: 'm4a',
    label: 'M4A AAC 256',
    shortLabel: 'M4A',
    extension: 'm4a',
    kind: 'audio',
    bitrateKbps: 256,
    codecLabel: 'AAC-LC 256k',
    description: 'Ideal para Apple Music, iOS e players portáteis',
  },
  {
    id: 'video-1080p',
    label: 'Vídeo 1080p',
    shortLabel: 'MP4 1080p',
    extension: 'mp4',
    kind: 'video',
    bitrateKbps: 4200,
    codecLabel: 'H.264 + AAC',
    description: 'Full HD equilibrado para reprodução offline',
  },
  {
    id: 'video-best',
    label: 'Melhor Vídeo (4K)',
    shortLabel: '4K Melhor',
    extension: 'mkv',
    kind: 'video',
    bitrateKbps: 11500,
    codecLabel: 'VP9/AV1 + Opus',
    description: 'Máxima resolução e áudio original via ffmpeg',
  },
];

export const SPONSORBLOCK_OPTIONS: Array<{
  id: SponsorBlockCategory;
  label: string;
  hint: string;
}> = [
  { id: 'sponsor', label: 'Patrocinador', hint: 'Segmentos pagos e anúncios internos' },
  { id: 'intro', label: 'Introdução', hint: 'Aberturas longas e vinhetas sem música' },
  { id: 'outro', label: 'Encerramento', hint: 'Créditos finais e telas de cards' },
  { id: 'selfpromo', label: 'Autopromoção', hint: 'Merchandising e canais secundários' },
  { id: 'interaction', label: 'Lembrete de inscrição', hint: 'Pedidos de like, sininho e inscrição' },
  { id: 'music_offtopic', label: 'Trecho não musical', hint: 'Falas e pausas fora da faixa em clipes' },
];

export function getFormatOption(formatId: FormatId): FormatOption {
  return FORMAT_OPTIONS.find((item) => item.id === formatId) ?? FORMAT_OPTIONS[0];
}

export interface ParsedUrlResult {
  valid: boolean;
  normalizedUrl: string;
  provider: 'YouTube' | 'YouTube Music' | 'SoundCloud' | 'Bandcamp' | 'Vimeo' | 'Web';
  isPlaylist: boolean;
  error?: string;
}

export function parseMediaUrl(rawUrl: string): ParsedUrlResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: '',
      provider: 'Web',
      isPlaylist: false,
      error: 'Cole um link de música, vídeo ou playlist para buscar.',
    };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(www\.)?(youtube\.com|youtu\.be|music\.youtube\.com|soundcloud\.com|vimeo\.com|bandcamp\.com)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return {
        valid: false,
        normalizedUrl: trimmed,
        provider: 'Web',
        isPlaylist: false,
        error: 'Formato de URL inválido. Use um endereço iniciado por https://.',
      };
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      valid: false,
      normalizedUrl: trimmed,
      provider: 'Web',
      isPlaylist: false,
      error: 'Não foi possível ler este link. Verifique se o endereço está completo.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  const hasList = parsed.searchParams.has('list') || path.includes('/playlist') || path.includes('/sets/') || path.includes('/album/');

  if (host.includes('music.youtube.com')) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      provider: 'YouTube Music',
      isPlaylist: hasList,
    };
  }
  if (host.includes('youtube.com') || host === 'youtu.be') {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      provider: 'YouTube',
      isPlaylist: hasList,
    };
  }
  if (host.includes('soundcloud.com')) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      provider: 'SoundCloud',
      isPlaylist: hasList,
    };
  }
  if (host.includes('bandcamp.com')) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      provider: 'Bandcamp',
      isPlaylist: hasList,
    };
  }
  if (host.includes('vimeo.com')) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      provider: 'Vimeo',
      isPlaylist: false,
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    provider: 'Web',
    isPlaylist: hasList,
  };
}

export function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimecode(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':').map((p) => p.trim());
  if (parts.length < 1 || parts.length > 3) return null;
  if (parts.some((p) => !/^\d+$/.test(p))) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.length === 1) {
    return nums[0];
  }
  if (nums.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

export function clampTrimRange(
  startSec: number,
  endSec: number,
  totalDurationSec: number
): { startSec: number; endSec: number } {
  const maxDur = Math.max(1, Math.floor(totalDurationSec));
  const minGap = Math.min(5, maxDur);
  const clampedStart = Math.max(0, Math.min(Math.floor(startSec), maxDur - minGap));
  const clampedEnd = Math.max(clampedStart + minGap, Math.min(Math.floor(endSec), maxDur));
  return { startSec: clampedStart, endSec: clampedEnd };
}

export function estimateFileSizeBytes(durationSec: number, formatId: FormatId): number {
  const fmt = getFormatOption(formatId);
  const safeDuration = Math.max(1, durationSec);
  // kbps -> bytes/sec = (kbps * 1000) / 8, plus small overhead for embedded cover/container
  const mediaBytes = Math.round((safeDuration * fmt.bitrateKbps * 1000) / 8);
  const overheadBytes = 240_000;
  return mediaBytes + overheadBytes;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 KB/s';
  const mbps = bytesPerSec / (1024 * 1024);
  if (mbps >= 1) {
    return `${mbps.toFixed(1)} MB/s`;
  }
  return `${Math.round(bytesPerSec / 1024)} KB/s`;
}

export function sanitizeSegment(value: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Sem título';
}

export function buildOutputPath(
  baseDir: string,
  pattern: PathTemplateId,
  meta: Pick<MediaMetadata, 'title' | 'artist' | 'album'>,
  formatId: FormatId
): string {
  const cleanBase = baseDir.replace(/\/+$/, '') || '~/Música/TatuMusic';
  const ext = getFormatOption(formatId).extension;
  const artist = sanitizeSegment(meta.artist);
  const album = sanitizeSegment(meta.album);
  const title = sanitizeSegment(meta.title);

  switch (pattern) {
    case 'artist-album-title':
      return `${cleanBase}/${artist}/${album}/${title}.${ext}`;
    case 'artist-title':
      return `${cleanBase}/${artist} - ${title}.${ext}`;
    case 'flat-title':
      return `${cleanBase}/${title}.${ext}`;
  }
}

export function buildYtDlpCommand(params: {
  url: string;
  formatId: FormatId;
  settings: Pick<
    AppSettings,
    'outputDir' | 'pathTemplate' | 'browserCookies' | 'embedThumbnail' | 'embedMetadata' | 'normalizeAudio'
  >;
  trim?: TrimConfig;
  sponsorBlock?: SponsorBlockConfig;
  playlistIndices?: number[];
}): string {
  const fmt = getFormatOption(params.formatId);
  const parts: string[] = ['yt-dlp'];

  if (fmt.kind === 'audio') {
    parts.push('-x');
    if (params.formatId === 'mp3-320') {
      parts.push('--audio-format mp3', '--audio-quality 320K');
    } else if (params.formatId === 'flac') {
      parts.push('--audio-format flac');
    } else if (params.formatId === 'opus') {
      parts.push('--audio-format opus', '--audio-quality 160K');
    } else if (params.formatId === 'm4a') {
      parts.push('--audio-format m4a', '--audio-quality 256K');
    }
  } else if (params.formatId === 'video-1080p') {
    parts.push('-f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]"', '--merge-output-format mp4');
  } else {
    parts.push('-f "bv*+ba/b"', '--merge-output-format mkv');
  }

  if (params.settings.embedThumbnail) {
    parts.push('--embed-thumbnail');
  }
  if (params.settings.embedMetadata) {
    parts.push('--add-metadata');
  }
  if (params.settings.normalizeAudio && fmt.kind === 'audio') {
    parts.push('--postprocessor-args "ffmpeg:-af loudnorm=I=-14:TP=-1.5:LRA=11"');
  }
  if (params.settings.browserCookies !== 'none') {
    parts.push(`--cookies-from-browser ${params.settings.browserCookies}`);
  }
  if (params.trim?.enabled) {
    parts.push(
      `--download-sections "*${formatSeconds(params.trim.startSec)}-${formatSeconds(params.trim.endSec)}"`
    );
  }
  if (fmt.kind === 'video' && params.sponsorBlock?.enabled && params.sponsorBlock.categories.length > 0) {
    parts.push(`--sponsorblock-remove ${params.sponsorBlock.categories.join(',')}`);
  }
  if (params.playlistIndices && params.playlistIndices.length > 0) {
    parts.push(`--playlist-items ${params.playlistIndices.join(',')}`);
  }

  const cleanBase = params.settings.outputDir.replace(/\/+$/, '') || '~/Música/TatuMusic';
  const tpl =
    params.settings.pathTemplate === 'artist-album-title'
      ? `${cleanBase}/%(artist,uploader)s/%(album,playlist_title)s/%(title)s.%(ext)s`
      : params.settings.pathTemplate === 'artist-title'
        ? `${cleanBase}/%(artist,uploader)s - %(title)s.%(ext)s`
        : `${cleanBase}/%(title)s.%(ext)s`;

  parts.push(`-o "${tpl}"`);
  parts.push(`"${params.url}"`);
  return parts.join(' ');
}

export function getNextRunnableQueueIds(queue: QueueItem[], maxConcurrency: number): string[] {
  const limit = Math.max(1, Math.min(6, Math.floor(maxConcurrency)));
  const activeCount = queue.filter(
    (item) =>
      item.status === 'downloading' ||
      item.status === 'converting' ||
      item.status === 'tagging'
  ).length;

  const freeSlots = Math.max(0, limit - activeCount);
  if (freeSlots === 0) return [];

  return queue
    .filter((item) => item.status === 'queued')
    .slice(0, freeSlots)
    .map((item) => item.id);
}

export type LibraryFilterType = 'all' | 'audio' | 'video' | 'flac' | 'mp3';
export type LibrarySortType = 'recent' | 'title' | 'artist' | 'size';

export function filterLibraryItems(
  items: LibraryItem[],
  query: string,
  filterType: LibraryFilterType,
  sortBy: LibrarySortType
): LibraryItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = items.filter((item) => {
    const fmt = getFormatOption(item.formatId);
    if (filterType === 'audio' && fmt.kind !== 'audio') return false;
    if (filterType === 'video' && fmt.kind !== 'video') return false;
    if (filterType === 'flac' && item.formatId !== 'flac') return false;
    if (filterType === 'mp3' && item.formatId !== 'mp3-320') return false;

    if (!normalizedQuery) return true;
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.artist.toLowerCase().includes(normalizedQuery) ||
      item.album.toLowerCase().includes(normalizedQuery) ||
      item.filePath.toLowerCase().includes(normalizedQuery)
    );
  });

  const sorted = [...filtered];
  if (sortBy === 'title') {
    sorted.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  } else if (sortBy === 'artist') {
    sorted.sort((a, b) => a.artist.localeCompare(b.artist, 'pt-BR'));
  } else if (sortBy === 'size') {
    sorted.sort((a, b) => b.sizeBytes - a.sizeBytes);
  }
  return sorted;
}
