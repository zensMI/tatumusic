import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Clock,
  Download,
  FolderArchive,
  Minus,
  Moon,
  Settings,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type {
  AppSettings,
  FormatId,
  HistoryEntry,
  LibraryItem,
  MascotMood,
  MediaMetadata,
  MediaPreview,
  NavTab,
  QueueItem,
  SponsorBlockConfig,
  ToastMessage,
  TrimConfig,
} from './types/tatu';
import {
  buildYtDlpCommand,
  formatSeconds,
  getFormatOption,
  parseMediaUrl,
} from './utils/tatuLogic';
import { DEFAULT_SETTINGS } from './constants';
import { isPro } from './pro';
import { api } from './lib/ipc';
import { listen } from '@tauri-apps/api/event';
import { openPath, revealItemInDir } from '@tauri-apps/plugin-opener';
import type { Progress as DownloadProgress } from './lib/ipc';
import { tatuAudioEngine } from './utils/audioPreview';
import { TatuMascot } from './components/TatuMascot';
import { DownloadView } from './components/DownloadView';
import { LibraryView } from './components/LibraryView';
import { StemModelsModal } from './components/StemModelsModal';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';

import { TagEditorModal } from './components/TagEditorModal';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { ToastContainer } from './components/ToastContainer';
import { DropOverlay } from './components/DropOverlay';

const STORAGE_KEYS = {
  settings: 'tatumusic_settings_v1',
  library: 'tatumusic_library_v2',
  history: 'tatumusic_history_v2',
};

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveStored<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  title: string;
  icon: typeof Download;
}> = [
  { id: 'download', label: 'Baixar', title: 'Baixar música e vídeo', icon: Download },
  { id: 'library', label: 'Biblioteca', title: 'Biblioteca local', icon: FolderArchive },
  { id: 'history', label: 'Histórico', title: 'Histórico e logs CLI', icon: Clock },
  { id: 'settings', label: 'Config', title: 'Configurações do aplicativo', icon: Settings },
];

function presetToFormatId(preset: string): FormatId {
  switch (preset) {
    case 'mp3':
      return 'mp3-320';
    case 'flac':
      return 'flac';
    case 'opus':
      return 'opus';
    case 'm4a':
      return 'm4a';
    case 'video1080':
      return 'video-1080p';
    case 'videobest':
      return 'video-best';
    default:
      return 'mp3-320';
  }
}

function formatIdToPreset(formatId: FormatId): string {
  switch (formatId) {
    case 'mp3-320':
      return 'mp3';
    case 'video-1080p':
      return 'video1080';
    case 'video-best':
      return 'videobest';
    default:
      return formatId;
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const stored = localStorage.getItem('tatumusic_theme');
      if (stored === 'dark' || stored === 'light') return stored;
    } catch {
      // ignore storage errors
    }
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('tatumusic_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);
  const [activeTab, setActiveTab] = useState<NavTab>('download');
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadStored(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [licenseStatus, setLicenseStatus] = useState<{ valid: boolean; edition: string; message: string } | null>(null);
  const [appUpdate, setAppUpdate] = useState<{ version: string; url: string; notes: string; signature: string } | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>(() => {
    const stored = loadStored<LibraryItem[]>(STORAGE_KEYS.library, []);
    // Drop duplicate entries (same id) so React keys stay unique.
    const seen = new Set<string>();
    return stored.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  });
  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    const stored = loadStored<HistoryEntry[]>(STORAGE_KEYS.history, []);
    const seen = new Set<string>();
    return stored.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  });
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const historyClearedAtRef = useRef<number>(
    Number((typeof localStorage !== 'undefined' && localStorage.getItem('tatumusic_history_cleared_at')) || 0)
  );
  const removedLibraryIdsRef = useRef<Set<string>>(
    new Set(
      loadStored<string[]>('tatumusic_library_removed', [])
    )
  );
  const clearedQueueIdsRef = useRef<Set<string>>(
    new Set(loadStored<string[]>('tatumusic_queue_cleared', []))
  );

  // Download tab state — preload first sample preview so the screen is immediately rich & interactive
  const [urlInput, setUrlInput] = useState<string>('');
  const [preview, setPreview] = useState<MediaPreview | null>(null);
  const [isFetchingPreview, setIsFetchingPreview] = useState<boolean>(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<FormatId>(
    () => loadStored(STORAGE_KEYS.settings, DEFAULT_SETTINGS).defaultFormat
  );
  const [clipboardCandidate, setClipboardCandidate] = useState<string | null>(null);

  // Drag & Drop overlay
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const dragDepthRef = useRef<number>(0);

  // Stem separation modal target
  const [stemTarget, setStemTarget] = useState<LibraryItem | null>(null);

  // Tag editor modal
  const [tagModalTarget, setTagModalTarget] = useState<
    | { mode: 'preview'; coverUrl: string; metadata: MediaMetadata }
    | { mode: 'library'; itemId: string; coverUrl: string; metadata: MediaMetadata }
    | null
  >(null);

  // Mini player state
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.45);

  // yt-dlp updater simulation
  const [isUpdatingYtDlp, setIsUpdatingYtDlp] = useState<boolean>(false);
  const [updateProgress, setUpdateProgress] = useState<number>(0);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'amber') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Load settings from backend on mount
  useEffect(() => {
    (async () => {
      try {
        const s = await api.getSettings();
        setSettings((prev) => ({
          ...prev,
          outputDir: s.download_dir || prev.outputDir,
          maxConcurrency: s.max_concurrent || prev.maxConcurrency,
          defaultFormat: presetToFormatId(s.default_preset) || prev.defaultFormat,
          browserCookies: (s.cookies_browser as AppSettings['browserCookies']) || prev.browserCookies,
          pathTemplate: (s.path_template as AppSettings['pathTemplate']) || prev.pathTemplate,
          embedThumbnail: s.embed_thumbnail,
          embedMetadata: s.embed_metadata,
          normalizeAudio: s.normalize_audio,
          watchClipboard: s.watch_clipboard,
          telemetryOptIn: s.telemetry_opt_in,
        }));
        const lic = await api.getLicenseStatus();
        setLicenseStatus(lic);
      } catch {
        // Backend unavailable; keep local state
      }
    })();
  }, []);

  // Persist settings, library, history
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.library, JSON.stringify(library));
    } catch {
      // ignore
    }
  }, [library]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // ignore
    }
  }, [history]);

  // Poll real download queue from backend
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const rows = await api.listDownloads();
        if (cancelled) return;
        const mapped: QueueItem[] = rows
          .filter((r) => !clearedQueueIdsRef.current.has(r.id))
          .map((r) => ({
          id: r.id,
          url: r.url,
          title: r.title ?? 'Download',
          artist: r.artist ?? '',
          album: r.album ?? '',
          year: '2026',
          genre: '',
          coverUrl: r.thumbnail ?? '',
          formatId: presetToFormatId(r.preset),
          durationSec: 0,
          totalBytes: r.size_bytes ?? 0,
          downloadedBytes: r.status === 'done' ? (r.size_bytes ?? 0) : 0,
          progress: r.status === 'done' ? 100 : (r.progress ?? 0),
          speedBytesPerSec: 0,
          etaSec: 0,
          status: (r.status === 'done' ? 'completed' : r.status === 'error' ? 'error' : r.status === 'canceled' ? 'canceled' : r.status === 'paused' ? 'paused' : r.status === 'queued' ? 'queued' : 'downloading') as QueueItem['status'],
          outputPath: r.output_path ?? '',
          cliCommand: '',
          addedAt: r.created_at * 1000,
          errorMessage: r.error ?? undefined,
        }));
        setQueue((prev) => {
          const prevMap = new Map(prev.map((i) => [i.id, i]));
          return mapped.map((item) => {
            const old = prevMap.get(item.id);
            if (!old) return item;
            // Preserve live progress for in-flight items so polling doesn't reset to 0.
            if (item.status === 'downloading' && (old.status === 'downloading' || old.status === 'queued')) {
              return {
                ...item,
                progress: old.progress,
                speedBytesPerSec: old.speedBytesPerSec,
                etaSec: old.etaSec,
                downloadedBytes: old.downloadedBytes,
                totalBytes: old.totalBytes || item.totalBytes,
              };
            }
            if (item.status === 'completed') {
              return { ...item, progress: 100, speedBytesPerSec: 0, etaSec: 0 };
            }
            return item;
          });
        });
        // Completed downloads belong in the local library.
        const doneItems: LibraryItem[] = rows
          .filter((r) => r.status === 'done' && r.output_path)
          .map((r) => ({
            id: r.id,
            title: r.title ?? 'Download',
            artist: r.artist ?? '',
            album: r.album ?? '',
            year: '2026',
            genre: '',
            coverUrl: r.thumbnail ?? '',
            formatId: presetToFormatId(r.preset),
            durationSec: 0,
            sizeBytes: r.size_bytes ?? 0,
            filePath: r.output_path ?? '',
            sourceUrl: r.url,
            downloadedAt: new Date((r.finished_at ?? r.created_at) * 1000).toISOString(),
            embeddedCover: true,
            embeddedTags: true,
            seedPitch: 220,
          }));
        if (doneItems.length > 0) {
          setLibrary((prev) => {
            const map = new Map(prev.map((item) => [item.id, item]));
            let changed = false;
            for (const d of doneItems) {
              if (removedLibraryIdsRef.current.has(d.id)) continue;
              const old = map.get(d.id);
              if (!old) {
                map.set(d.id, d);
                changed = true;
              } else if (old.filePath !== d.filePath || old.sizeBytes !== d.sizeBytes) {
                map.set(d.id, { ...old, filePath: d.filePath, sizeBytes: d.sizeBytes });
                changed = true;
              }
            }
            return changed ? Array.from(map.values()) : prev;
          });
        }
        // Completed, failed and canceled downloads feed the history log.
        const historyEntries: HistoryEntry[] = rows
          .filter((r) => {
            if (r.status !== 'done' && r.status !== 'error' && r.status !== 'canceled') return false;
            const ts = (r.finished_at ?? r.created_at) * 1000;
            return ts > historyClearedAtRef.current;
          })
          .map((r) => {
            const formatId = presetToFormatId(r.preset);
            const status = r.status === 'done' ? 'completed' : r.status === 'canceled' ? 'canceled' : 'error';
            const ts = (r.finished_at ?? r.created_at) * 1000;
            return {
              id: r.id,
              title: r.title ?? 'Download',
              artist: r.artist ?? '',
              album: r.album ?? '',
              coverUrl: r.thumbnail ?? '',
              url: r.url,
              formatId,
              status,
              filePath: r.output_path ?? '',
              timestamp: new Date(ts).toLocaleString('pt-BR'),
              durationLabel: '',
              sizeBytes: r.size_bytes ?? 0,
              cliCommand: buildYtDlpCommand({ url: r.url, formatId, settings: settingsRef.current }),
              errorReason: r.error ?? undefined,
            };
          });
        if (historyEntries.length > 0) {
          setHistory((prev) => {
            const map = new Map(prev.map((entry) => [entry.id, entry]));
            let changed = false;
            for (const entry of historyEntries) {
              const old = map.get(entry.id);
              if (
                !old ||
                old.status !== entry.status ||
                old.filePath !== entry.filePath ||
                old.timestamp !== entry.timestamp
              ) {
                map.set(entry.id, entry);
                changed = true;
              }
            }
            return changed ? Array.from(map.values()) : prev;
          });
        }
      } catch {
        // Backend unavailable; keep current
      }
    };
    load();
    const interval = window.setInterval(load, 2000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, []);

  // Live progress from backend events
  useEffect(() => {
    let unsubs: Array<() => void> = [];
    let cancelled = false;
    (async () => {
      try {
        const u1 = await listen<DownloadProgress>('download://progress', (e) => {
          const p = e.payload;
          setQueue((prev) =>
            prev.map((item) =>
              item.id === p.id
                ? {
                    ...item,
                    progress: Number.isFinite(p.percent) ? p.percent : item.progress,
                    speedBytesPerSec: Number.isFinite(p.speed) ? p.speed : item.speedBytesPerSec,
                    etaSec: Number.isFinite(p.eta) ? p.eta : item.etaSec,
                    downloadedBytes: Number.isFinite(p.downloaded_bytes) ? p.downloaded_bytes : item.downloadedBytes,
                    totalBytes: p.total_bytes > 0 ? p.total_bytes : item.totalBytes,
                    status: item.status === 'queued' ? 'downloading' : item.status,
                  }
                : item
            )
          );
        });
        if (cancelled) { u1(); return; }
        unsubs.push(u1);
        const u2 = await listen<{ id: string; output_path?: string | null }>('download://done', (e) => {
          setQueue((prev) =>
            prev.map((item) =>
              item.id === e.payload.id
                ? {
                    ...item,
                    status: 'completed',
                    progress: 100,
                    outputPath: e.payload.output_path ?? item.outputPath,
                  }
                : item
            )
          );
        });
        if (cancelled) { u2(); return; }
        unsubs.push(u2);
        const u3 = await listen<{ id: string; error: string }>('download://error', (e) => {
          setQueue((prev) =>
            prev.map((item) => {
              if (item.id !== e.payload.id) return item;
              // Ignore late error events for items the user canceled/paused.
              if (item.status === 'canceled' || item.status === 'paused') return item;
              return { ...item, status: 'error', errorMessage: e.payload.error };
            })
          );
        });
        if (cancelled) { u3(); return; }
        unsubs.push(u3);
      } catch {
        // Backend unavailable; polling still works
      }
    })();
    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, []);

  // Mini-player elapsed ticker
  const playingTrack = useMemo(
    () => library.find((item) => item.id === playingTrackId) ?? null,
    [library, playingTrackId]
  );

  useEffect(() => {
    if (!isPlaying || !playingTrack) return;
    const timer = window.setInterval(() => {
      setElapsedSec(tatuAudioEngine.getCurrentTime());
      const dur = tatuAudioEngine.getDuration();
      if (dur > 0) setAudioDurationSec(dur);
    }, 250);
    return () => window.clearInterval(timer);
  }, [isPlaying, playingTrack]);

  useEffect(() => {
    tatuAudioEngine.onEnded(() => {
      setIsPlaying(false);
      setElapsedSec(0);
    });
    return () => {
      tatuAudioEngine.onEnded(null);
      tatuAudioEngine.stop();
    };
  }, []);

  // Fetch URL preview handler
  const handleFetchUrl = useCallback(
    async (rawUrl?: string) => {
      const target = (rawUrl ?? urlInput).trim();
      const parsed = parseMediaUrl(target);
      if (!parsed.valid) {
        setUrlError(parsed.error ?? 'Link inválido.');
        return;
      }

      setUrlError(null);
      setIsFetchingPreview(true);
      try {
        const p = await api.probe(target);
        const tracks = (p.entries ?? []).map((e, idx) => ({
          id: e.id ?? `t-${idx}`,
          index: idx + 1,
          title: e.title ?? p.title ?? 'Faixa',
          artist: p.uploader ?? p.artist ?? 'Artista',
          durationSec: e.duration ?? p.duration ?? 0,
          selected: true,
        }));
        const preview: MediaPreview = {
          id: p.id ?? target,
          url: p.webpage_url ?? target,
          source: 'yt-dlp',
          coverUrl: p.thumbnail ?? '',
          isVideoSource: true,
          isPlaylist: tracks.length > 0,
          durationSec: p.duration ?? 0,
          metadata: {
            title: p.title ?? 'Mídia',
            artist: p.uploader ?? p.artist ?? 'Artista',
            album: p.album ?? 'Singles',
            year: '2026',
            genre: '',
            trackNumber: 1,
          },
          tracks,
          waveform: [],
        };
        setPreview(preview);
      } catch (e) {
        setUrlError(String(e));
        setPreview(null);
      } finally {
        setIsFetchingPreview(false);
      }
    },
    [urlInput, selectedFormat]
  );

  // Global window Drag & Drop link support
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingOver(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingOver(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingOver(false);
      const dropped =
        e.dataTransfer?.getData('text/uri-list') ||
        e.dataTransfer?.getData('text/plain') ||
        '';
      const cleaned = dropped.trim();
      if (cleaned) {
        setActiveTab('download');
        setUrlInput(cleaned);
        handleFetchUrl(cleaned);
        addToast('Link recebido por arrastar e soltar', cleaned);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleFetchUrl, addToast]);

  const handlePasteFromClipboard = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) {
          setUrlInput(text);
          handleFetchUrl(text);
          return;
        }
      }
    } catch {
      // Clipboard API may be blocked by the webview; leave input unchanged
    }
    addToast('Área de transferência', 'Cole o link manualmente no campo.');
  };

  const handleStartDownload = (params: {
    preview: MediaPreview;
    formatId: FormatId;
    trim: TrimConfig;
    sponsorBlock: SponsorBlockConfig;
  }) => {
    const { preview: media, formatId, trim, sponsorBlock } = params;
    const presetMap: Record<FormatId, string> = {
      'mp3-320': 'mp3',
      'flac': 'flac',
      'opus': 'opus',
      'm4a': 'm4a',
      'video-1080p': 'video1080',
      'video-best': 'videobest',
    };
    const preset = presetMap[formatId] ?? 'mp3';
    const section = trim.enabled
      ? `${formatSeconds(trim.startSec)}-${formatSeconds(trim.endSec)}`
      : undefined;

    if (media.isPlaylist) {
      const selected = media.tracks.filter((t) => t.selected);
      selected.forEach((track) => {
        void api.enqueue(
          media.url,
          preset,
          track.title,
          track.artist,
          media.metadata.album,
          media.coverUrl,
          String(track.index),
          section,
          sponsorBlock.enabled,
          sponsorBlock.categories
        );
      });
      addToast(
        `${selected.length} faixas adicionadas à fila`,
        `Formato ${getFormatOption(formatId).label}`
      );
    } else {
      void api.enqueue(
        media.url,
        preset,
        media.metadata.title,
        media.metadata.artist,
        media.metadata.album,
        media.coverUrl,
        undefined,
        section,
        sponsorBlock.enabled,
        sponsorBlock.categories
      );
      addToast(
        `Adicionado à fila: ${media.metadata.title}`,
        `Formato ${getFormatOption(formatId).label}`
      );
    }
  };

  const handlePlayTrack = (item: LibraryItem) => {
    if (!item.filePath) {
      addToast('Arquivo indisponível', 'O caminho do arquivo não foi encontrado.', 'danger');
      return;
    }
    const kind = getFormatOption(item.formatId).kind;
    const ext = item.filePath.toLowerCase().split('.').pop() ?? '';
    const isVideoFile = kind === 'video' || ['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(ext);
    if (isVideoFile) {
      void openPath(item.filePath)
        .then(() => addToast('Abrindo vídeo', 'Reprodução no player padrão do sistema.', 'neutral'))
        .catch(() => addToast('Não foi possível abrir', item.filePath, 'danger'));
      return;
    }
    if (playingTrackId === item.id) {
      if (isPlaying) {
        tatuAudioEngine.pause();
        setIsPlaying(false);
      } else {
        void tatuAudioEngine.resume().then((ok) => {
          if (ok) setIsPlaying(true);
        });
      }
      return;
    }

    setPlayingTrackId(item.id);
    setElapsedSec(0);
    setAudioDurationSec(item.durationSec > 0 ? item.durationSec : 0);
    setIsPlaying(true);
    tatuAudioEngine.setVolume(volume);
    void tatuAudioEngine.playFile(item.filePath, 0).then((ok) => {
      if (!ok) {
        setIsPlaying(false);
        addToast('Não foi possível tocar', item.filePath, 'danger');
      }
    });
  };

  const handleUpdateYtDlp = async () => {
    if (isUpdatingYtDlp) return;
    setIsUpdatingYtDlp(true);
    setUpdateProgress(15);
    try {
      const msg = await api.updateYtdlp();
      setUpdateProgress(100);
      setSettings((prev) => ({
        ...prev,
        ytDlpVersion: prev.ytDlpLatestVersion,
      }));
      addToast(
        'yt-dlp atualizado',
        msg.split('\n').find((l) => l.trim())?.trim() || 'Binário atualizado.',
        'success'
      );
    } catch (e) {
      addToast('Falha ao atualizar yt-dlp', String(e), 'danger');
    } finally {
      setIsUpdatingYtDlp(false);
      setUpdateProgress(0);
    }
  };

  // Mascot mood reflects real live app state
  const activeDownloadingCount = queue.filter(
    (q) =>
      q.status === 'downloading' ||
      q.status === 'converting' ||
      q.status === 'tagging'
  ).length;

  const sidebarMascotMood: MascotMood = isUpdatingYtDlp
    ? 'updating'
    : activeDownloadingCount > 0
      ? 'downloading'
      : isPlaying
        ? 'listening'
        : 'idle';

  const currentNavInfo = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="toca-canvas-bg flex min-h-screen w-full flex-col text-[color:var(--toca-ink)] md:flex-row">
      {/* Desktop Sidebar (Tauri Navigation Rail) */}
      <aside className="toca-glass-sidebar hidden w-[252px] shrink-0 flex-col justify-between p-4 md:sticky md:top-0 md:flex md:h-screen">
        <div className="space-y-6">
          {/* Brand Lockup with SVG Tatu Mascot */}
          <div className="flex items-center gap-3 px-2 pt-1" data-tauri-drag-region>
            <TatuMascot
              mood={sidebarMascotMood}
              size={48}
              title="TatuMusic"
            />
            <div className="min-w-0">
              <span className="block text-base font-bold tracking-tight text-white whitespace-nowrap">
                TatuMusic
              </span>
              <span className="block font-mono text-[11px] text-white/75 whitespace-nowrap">
                yt-dlp · ffmpeg
              </span>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Navegação principal" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const count =
                item.id === 'download' && activeDownloadingCount > 0
                  ? activeDownloadingCount
                  : item.id === 'library'
                    ? library.length
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'toca-glass-active text-white'
                      : 'text-white/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 ${active ? 'text-[color:var(--toca-gold-soft)]' : 'text-white/75'}`}
                      aria-hidden="true"
                    />
                    {item.label}
                  </span>
                  {count !== null && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                        active
                          ? 'bg-[var(--toca-gold-soft)]/20 text-[color:var(--toca-gold-soft)]'
                          : 'bg-white/15 text-white'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Burrow Destination Summary */}
        <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm">
          <p className="text-[11px] font-medium text-white/75">Pasta da toca</p>
          <p
            className="mt-0.5 truncate font-mono text-xs font-medium text-[color:var(--toca-gold-soft)]"
            title={settings.outputDir}
          >
            {settings.outputDir}
          </p>
          <p className="mt-1.5 font-mono text-[11px] tabular-nums text-white/70">
            Preset: {getFormatOption(settings.defaultFormat).shortLabel}
          </p>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Top Header Bar with custom window controls */}
        <header
          data-tauri-drag-region
          className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[color:var(--toca-ink)]/12 bg-[var(--toca-header)]/95 px-5 py-3 backdrop-blur-md md:px-8"
        >
          <div className="flex min-w-0 items-center gap-3" data-tauri-drag-region>
            <div className="md:hidden">
              <TatuMascot mood={sidebarMascotMood} size={34} title="TatuMusic" />
            </div>
            <h1 className="truncate text-base font-semibold tracking-tight text-[color:var(--toca-ink)]">
              {currentNavInfo.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              aria-pressed={theme === 'dark'}
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
              className="toca-glass-interactive inline-flex h-9 w-9 items-center justify-center rounded-xl text-[color:var(--toca-ink)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[color:var(--toca-gold)]" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('download');
                void handlePasteFromClipboard();
              }}
              className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[color:var(--toca-ink)] whitespace-nowrap"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[color:var(--toca-wine-accent)]" />
              Colar link
            </button>

            <div className="ml-2 flex items-center gap-1 border-l border-[color:var(--toca-ink)]/12 pl-3">
              <button
                type="button"
                aria-label="Minimizar janela"
                onClick={() => {
                  try {
                    void getCurrentWindow().minimize();
                  } catch {
                    // ignore outside Tauri
                  }
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[color:var(--toca-ink)]/70 transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Maximizar janela"
                onClick={() => {
                  try {
                    void getCurrentWindow().toggleMaximize();
                  } catch {
                    // ignore outside Tauri
                  }
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[color:var(--toca-ink)]/70 transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Fechar janela"
                onClick={() => {
                  try {
                    void getCurrentWindow().close();
                  } catch {
                    // ignore outside Tauri
                  }
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[color:var(--toca-ink)]/70 transition-colors hover:bg-[var(--toca-wine)] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Bottom-Compact Nav Bar (<= 15% viewport height) */}
        <nav
          aria-label="Navegação móvel"
          className="flex items-center gap-1 overflow-x-auto border-b border-[color:var(--toca-ink)]/12 bg-[var(--toca-sidebar-start)] px-3 py-2 md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  active
                    ? 'toca-glass-active text-white'
                    : 'text-white/80'
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-[color:var(--toca-gold-soft)]" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Active Screen Viewport */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8">
          {activeTab === 'download' && (
            <DownloadView
              urlInput={urlInput}
              onUrlInputChange={setUrlInput}
              preview={preview}
              isFetchingPreview={isFetchingPreview}
              urlError={urlError}
              selectedFormat={selectedFormat}
              onSelectFormat={setSelectedFormat}
              settings={settings}
              clipboardCandidate={clipboardCandidate}
              onUseClipboardCandidate={() => {
                if (!clipboardCandidate) return;
                setUrlInput(clipboardCandidate);
                handleFetchUrl(clipboardCandidate);
                setClipboardCandidate(null);
              }}
              onDismissClipboardCandidate={() => setClipboardCandidate(null)}
              onPasteFromClipboard={handlePasteFromClipboard}
              onFetchUrl={handleFetchUrl}
              onClearPreview={() => {
                setPreview(null);
                setUrlError(null);
              }}
              onToggleTrack={(trackId) =>
                setPreview((prev) =>
                  prev
                    ? {
                        ...prev,
                        tracks: prev.tracks.map((t) =>
                          t.id === trackId ? { ...t, selected: !t.selected } : t
                        ),
                      }
                    : null
                )
              }
              onToggleAllTracks={(selected) =>
                setPreview((prev) =>
                  prev
                    ? {
                        ...prev,
                        tracks: prev.tracks.map((t) => ({ ...t, selected })),
                      }
                    : null
                )
              }
              onOpenTagEditor={(meta) => {
                if (!preview) return;
                setTagModalTarget({
                  mode: 'preview',
                  coverUrl: preview.coverUrl,
                  metadata: meta,
                });
              }}
              onStartDownload={handleStartDownload}
              queue={queue}
              onResumeQueueItem={(id) => void api.resume(id)}
              onCancelQueueItem={(id) => void api.cancel(id)}
              onRetryQueueItem={(id) => void api.resume(id)}
              onClearFinishedQueue={() => {
                setQueue((prev) => {
                  const finished = prev.filter(
                    (item) =>
                      item.status === 'completed' ||
                      item.status === 'canceled' ||
                      item.status === 'error'
                  );
                  finished.forEach((item) => clearedQueueIdsRef.current.add(item.id));
                  saveStored('tatumusic_queue_cleared', [...clearedQueueIdsRef.current]);
                  return prev.filter(
                    (item) =>
                      item.status !== 'completed' &&
                      item.status !== 'canceled' &&
                      item.status !== 'error'
                  );
                });
              }}
              onDeleteQueueItem={(id) => {
                const item = queue.find((q) => q.id === id);
                if (
                  item &&
                  (item.status === 'downloading' ||
                    item.status === 'queued' ||
                    item.status === 'paused')
                ) {
                  void api.cancel(id).catch(() => {});
                }
                clearedQueueIdsRef.current.add(id);
                saveStored('tatumusic_queue_cleared', [...clearedQueueIdsRef.current]);
                setQueue((prev) => prev.filter((q) => q.id !== id));
              }}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              items={library}
              outputDir={settings.outputDir}
              playingId={playingTrackId}
              isPlaying={isPlaying}
              onPlayTrack={handlePlayTrack}
              onEditTags={(item) =>
                setTagModalTarget({
                  mode: 'library',
                  itemId: item.id,
                  coverUrl: item.coverUrl,
                  metadata: {
                    title: item.title,
                    artist: item.artist,
                    album: item.album,
                    year: item.year,
                    genre: item.genre,
                  },
                })
              }
              onCopyPath={(filePath) => {
                if (navigator.clipboard) {
                  void navigator.clipboard.writeText(filePath);
                }
                addToast('Caminho copiado', filePath);
              }}
              onRevealInFolder={(item) => {
                void revealItemInDir(item.filePath)
                  .catch(() => addToast('Não foi possível abrir a pasta', item.filePath, 'danger'));
              }}
              {...(isPro
                ? { onSeparateStems: (item: LibraryItem) => setStemTarget(item) }
                : {})}
              onRemoveItem={(id) => {
                if (playingTrackId === id) {
                  tatuAudioEngine.stop();
                  setPlayingTrackId(null);
                  setIsPlaying(false);
                }
                removedLibraryIdsRef.current.add(id);
                try {
                  localStorage.setItem(
                    'tatumusic_library_removed',
                    JSON.stringify(Array.from(removedLibraryIdsRef.current))
                  );
                } catch {
                  // ignore
                }
                setLibrary((prev) => prev.filter((item) => item.id !== id));
                addToast('Item removido da biblioteca', undefined, 'neutral');
              }}
              onGoToDownload={() => setActiveTab('download')}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              entries={history}
              onRedownload={(url) => {
                setActiveTab('download');
                setUrlInput(url);
                handleFetchUrl(url);
                addToast('Link carregado do histórico', 'Pronto para baixar novamente.');
              }}
              onCopyCommand={(cmd) => {
                if (navigator.clipboard) {
                  void navigator.clipboard.writeText(cmd);
                }
                addToast('Comando yt-dlp copiado', 'Pronto para executar no terminal.');
              }}
              onClearHistory={() => {
                const now = Date.now();
                historyClearedAtRef.current = now;
                try {
                  localStorage.setItem('tatumusic_history_cleared_at', String(now));
                } catch {
                  // ignore
                }
                setHistory([]);
                addToast('Histórico limpo', undefined, 'neutral');
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={(patch) => {
                setSettings((prev) => ({ ...prev, ...patch }));
                if (patch.defaultFormat) {
                  setSelectedFormat(patch.defaultFormat);
                }
                // Sync to backend
                if (patch.outputDir !== undefined) void api.setSetting('download_dir', patch.outputDir);
                if (patch.maxConcurrency !== undefined) void api.setSetting('max_concurrent', String(patch.maxConcurrency));
                if (patch.defaultFormat !== undefined) void api.setSetting('default_preset', formatIdToPreset(patch.defaultFormat));
                if (patch.browserCookies !== undefined) void api.setSetting('cookies_browser', patch.browserCookies);
                if (patch.pathTemplate !== undefined) void api.setSetting('path_template', patch.pathTemplate);
                if (patch.embedThumbnail !== undefined) void api.setSetting('embed_thumbnail', String(patch.embedThumbnail));
                if (patch.embedMetadata !== undefined) void api.setSetting('embed_metadata', String(patch.embedMetadata));
                if (patch.normalizeAudio !== undefined) void api.setSetting('normalize_audio', String(patch.normalizeAudio));
                if (patch.watchClipboard !== undefined) void api.setSetting('watch_clipboard', String(patch.watchClipboard));
                if (patch.telemetryOptIn !== undefined) void api.setSetting('telemetry_opt_in', String(patch.telemetryOptIn));
              }}
              onUpdateYtDlp={handleUpdateYtDlp}
              isUpdatingYtDlp={isUpdatingYtDlp}
              updateProgress={updateProgress}
              onVerifyFfmpeg={() => {
                void api
                  .checkFfmpeg()
                  .then((version) => addToast('ffmpeg verificado', version, 'success'))
                  .catch((err) => addToast('ffmpeg indisponível', String(err), 'danger'));
              }}
              licenseStatus={licenseStatus}
              onActivateLicense={async (key) => {
                try {
                  const s = await api.activateLicense(key);
                  setLicenseStatus(s);
                  addToast('Licença', s.message, s.valid ? 'success' : 'neutral');
                } catch (e) {
                  addToast('Erro na licença', String(e), 'neutral');
                }
              }}
              appUpdate={appUpdate}
              onCheckAppUpdate={async () => {
                try {
                  const u = await api.checkAppUpdate();
                  setAppUpdate(u);
                  addToast('Atualização', `Versão ${u.version} disponível.`);
                } catch (e) {
                  addToast('Atualização', String(e), 'neutral');
                }
              }}
            />
          )}

        </main>
      </div>

      {/* Overlays & Persistent Docks */}
      <DropOverlay visible={isDraggingOver} />

      <TagEditorModal
        open={tagModalTarget !== null}
        coverUrl={tagModalTarget?.coverUrl ?? ''}
        initialMetadata={
          tagModalTarget?.metadata ?? {
            title: '',
            artist: '',
            album: '',
            year: '2026',
            genre: '',
          }
        }
        onClose={() => setTagModalTarget(null)}
        onSave={(updated) => {
          if (!tagModalTarget) return;
          if (tagModalTarget.mode === 'preview') {
            setPreview((prev) => (prev ? { ...prev, metadata: updated } : null));
            addToast('Metadados da prévia atualizados', updated.title, 'success');
          } else {
            const target = tagModalTarget;
            const item = library.find((it) => it.id === target.itemId);
            setLibrary((prev) =>
              prev.map((it) =>
                it.id === target.itemId
                  ? {
                      ...it,
                      title: updated.title,
                      artist: updated.artist,
                      album: updated.album,
                      year: updated.year,
                      genre: updated.genre,
                    }
                  : it
              )
            );
            if (item?.filePath) {
              void api
                .writeTags(item.filePath, {
                  title: updated.title,
                  artist: updated.artist,
                  album: updated.album,
                  genre: updated.genre,
                  year: updated.year,
                })
                .then(() => addToast('Tags embutidas salvas', `${updated.title} — ${updated.album}`, 'success'))
                .catch((err) => addToast('Falha ao gravar tags no arquivo', String(err), 'danger'));
            }
          }
          setTagModalTarget(null);
        }}
      />

      {stemTarget && (
        <StemModelsModal
          itemTitle={stemTarget.title}
          onClose={() => setStemTarget(null)}
          onSeparate={async (modelId) => {
            const stems = await api.separateStems(stemTarget.filePath, modelId);
            addToast(
              'Stems separados',
              stems.length > 0 ? `${stems.length} arquivo(s) em stems/` : 'Concluído',
              'success'
            );
          }}
          addToast={addToast}
        />
      )}

      <MiniPlayerBar
        track={playingTrack}
        isPlaying={isPlaying}
        elapsedSec={elapsedSec}
        durationSec={audioDurationSec}
        volume={volume}
        onTogglePlay={() => {
          if (!playingTrack) return;
          handlePlayTrack(playingTrack);
        }}
        onSeek={(sec) => {
          tatuAudioEngine.seek(sec);
          setElapsedSec(sec);
        }}
        onVolumeChange={(v) => {
          setVolume(v);
          tatuAudioEngine.setVolume(v);
        }}
        onClose={() => {
          tatuAudioEngine.stop();
          setIsPlaying(false);
          setPlayingTrackId(null);
          setElapsedSec(0);
          setAudioDurationSec(0);
        }}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
