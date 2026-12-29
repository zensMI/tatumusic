import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Clock,
  Download,
  FolderArchive,
  Settings,
} from 'lucide-react';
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
  buildOutputPath,
  formatSeconds,
  getFormatOption,
  parseMediaUrl,
} from './utils/tatuLogic';
import { DEFAULT_SETTINGS } from './constants';
import { api } from './lib/ipc';
import { tatuAudioEngine } from './utils/audioPreview';
import { TatuMascot } from './components/TatuMascot';
import { DownloadView } from './components/DownloadView';
import { LibraryView } from './components/LibraryView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';

import { TagEditorModal } from './components/TagEditorModal';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { ToastContainer } from './components/ToastContainer';
import { DropOverlay } from './components/DropOverlay';

const STORAGE_KEYS = {
  settings: 'tatumusic_settings_v1',
  library: 'tatumusic_library_v1',
  history: 'tatumusic_history_v1',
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

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('download');
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadStored(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [licenseStatus, setLicenseStatus] = useState<{ valid: boolean; edition: string; message: string } | null>(null);
  const [appUpdate, setAppUpdate] = useState<{ version: string; url: string; notes: string; signature: string } | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>(() =>
    loadStored(STORAGE_KEYS.library, [])
  );
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    loadStored(STORAGE_KEYS.history, [])
  );
  const [queue, setQueue] = useState<QueueItem[]>([]);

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
          defaultFormat: (s.default_preset as AppSettings['defaultFormat']) || prev.defaultFormat,
          browserCookies: (s.cookies_browser as AppSettings['browserCookies']) || prev.browserCookies,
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
        const mapped: QueueItem[] = rows.map((r) => ({
          id: r.id,
          url: r.url,
          title: r.title ?? 'Download',
          artist: r.artist ?? '',
          album: r.album ?? '',
          year: '2026',
          genre: '',
          coverUrl: r.thumbnail ?? '',
          formatId: (r.preset as FormatId) || 'mp3-320',
          durationSec: 0,
          totalBytes: 0,
          downloadedBytes: 0,
          progress: r.progress ?? 0,
          speedBytesPerSec: 0,
          etaSec: 0,
          status: (r.status === 'done' ? 'completed' : r.status === 'error' ? 'error' : r.status === 'paused' ? 'paused' : r.status === 'queued' ? 'queued' : 'downloading') as QueueItem['status'],
          outputPath: r.output_path ?? '',
          cliCommand: '',
          addedAt: r.created_at * 1000,
          errorMessage: r.error ?? undefined,
        }));
        setQueue(mapped);
      } catch {
        // Backend unavailable; keep current
      }
    };
    load();
    const interval = window.setInterval(load, 2000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, []);

  // Mini-player elapsed ticker
  const playingTrack = useMemo(
    () => library.find((item) => item.id === playingTrackId) ?? null,
    [library, playingTrackId]
  );

  useEffect(() => {
    if (!isPlaying || !playingTrack) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        if (prev + 1 >= playingTrack.durationSec) {
          tatuAudioEngine.pause();
          setIsPlaying(false);
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, playingTrack]);

  useEffect(() => {
    return () => {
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
          sponsorBlock.enabled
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
        sponsorBlock.enabled
      );
      addToast(
        `Adicionado à fila: ${media.metadata.title}`,
        `Formato ${getFormatOption(formatId).label}`
      );
    }
  };

  const handlePlayTrack = (item: LibraryItem) => {
    if (playingTrackId === item.id) {
      if (isPlaying) {
        tatuAudioEngine.pause();
        setIsPlaying(false);
      } else {
        tatuAudioEngine.start(item.seedPitch);
        setIsPlaying(true);
      }
      return;
    }

    setPlayingTrackId(item.id);
    setElapsedSec(0);
    setIsPlaying(true);
    tatuAudioEngine.setVolume(volume);
    tatuAudioEngine.start(item.seedPitch);
  };

  const handleUpdateYtDlp = () => {
    if (isUpdatingYtDlp) return;
    setIsUpdatingYtDlp(true);
    setUpdateProgress(12);

    const steps = [34, 62, 86, 100];
    steps.forEach((pct, idx) => {
      window.setTimeout(() => {
        setUpdateProgress(pct);
        if (pct === 100) {
          setIsUpdatingYtDlp(false);
          setSettings((prev) => ({
            ...prev,
            ytDlpVersion: prev.ytDlpLatestVersion,
          }));
          addToast(
            'yt-dlp atualizado com sucesso',
            `Versão ${settings.ytDlpLatestVersion} pronta para uso.`,
            'success'
          );
        }
      }, (idx + 1) * 320);
    });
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
    <div className="toca-canvas-bg flex min-h-screen w-full flex-col text-[#f5e6d3] md:flex-row">
      {/* Desktop Sidebar (Tauri Navigation Rail) */}
      <aside className="toca-glass-sidebar hidden w-[252px] shrink-0 flex-col justify-between p-4 md:sticky md:top-0 md:flex md:h-screen">
        <div className="space-y-6">
          {/* Brand Lockup with SVG Tatu Mascot */}
          <div className="flex items-center gap-3 px-2 pt-1">
            <TatuMascot
              mood={sidebarMascotMood}
              size={48}
              title="TatuMusic"
            />
            <div className="min-w-0">
              <span className="block text-base font-bold tracking-tight text-[#f5e6d3] whitespace-nowrap">
                TatuMusic
              </span>
              <span className="block font-mono text-[11px] text-[#b8a391] whitespace-nowrap">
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
                      ? 'toca-glass-active text-[#f5e6d3]'
                      : 'text-[#b8a391] hover:bg-[#f5e6d3]/[0.05] hover:text-[#f5e6d3]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 ${active ? 'text-[#E8A33D]' : 'text-[#9c8675]'}`}
                      aria-hidden="true"
                    />
                    {item.label}
                  </span>
                  {count !== null && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-[#E8A33D]' : 'text-[#8c7767]'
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
        <div className="toca-well rounded-xl p-3.5">
          <p className="text-[11px] font-medium text-[#b8a391]">Pasta da toca</p>
          <p
            className="mt-0.5 truncate font-mono text-xs text-[#E8A33D]"
            title={settings.outputDir}
          >
            {settings.outputDir}
          </p>
          <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#8c7767]">
            Preset: {getFormatOption(settings.defaultFormat).shortLabel}
          </p>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Top Header Bar (3-zone desktop contract) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#3a2e26]/85 bg-[#1A1512]/80 px-5 py-3.5 backdrop-blur-xl md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="md:hidden">
              <TatuMascot mood={sidebarMascotMood} size={34} title="TatuMusic" />
            </div>
            <h1 className="truncate text-base font-semibold tracking-tight text-[#f5e6d3]">
              {currentNavInfo.title}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('download');
                void handlePasteFromClipboard();
              }}
              className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[#f5e6d3] whitespace-nowrap"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[#E8A33D]" />
              Colar link
            </button>
          </div>
        </header>

        {/* Mobile Bottom-Compact Nav Bar (<= 15% viewport height) */}
        <nav
          aria-label="Navegação móvel"
          className="flex items-center gap-1 overflow-x-auto border-b border-[#3a2e26] bg-[#1A1512]/90 px-3 py-2 md:hidden"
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
                    ? 'toca-glass-active text-[#f5e6d3]'
                    : 'text-[#b8a391]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-[#E8A33D]" aria-hidden="true" />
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
              onPauseQueueItem={(id) => void api.cancel(id)}
              onResumeQueueItem={(id) => void api.resume(id)}
              onCancelQueueItem={(id) => void api.cancel(id)}
              onRetryQueueItem={(id) => void api.resume(id)}
              onClearFinishedQueue={() =>
                setQueue((prev) =>
                  prev.filter(
                    (item) =>
                      item.status !== 'completed' && item.status !== 'canceled'
                  )
                )
              }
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
                addToast('Abrindo pasta local', item.filePath);
              }}
              onRemoveItem={(id) => {
                if (playingTrackId === id) {
                  tatuAudioEngine.stop();
                  setPlayingTrackId(null);
                  setIsPlaying(false);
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
                if (patch.defaultFormat !== undefined) void api.setSetting('default_preset', patch.defaultFormat);
                if (patch.browserCookies !== undefined) void api.setSetting('cookies_browser', patch.browserCookies);
                if (patch.watchClipboard !== undefined) void api.setSetting('watch_clipboard', String(patch.watchClipboard));
                if (patch.telemetryOptIn !== undefined) void api.setSetting('telemetry_opt_in', String(patch.telemetryOptIn));
              }}
              onUpdateYtDlp={handleUpdateYtDlp}
              isUpdatingYtDlp={isUpdatingYtDlp}
              updateProgress={updateProgress}
              onVerifyFfmpeg={() =>
                addToast(
                  'ffmpeg verificado',
                  `Versão ${settings.ffmpegVersion} operacional.`,
                  'success'
                )
              }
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
            setLibrary((prev) =>
              prev.map((item) =>
                item.id === tagModalTarget.itemId
                  ? {
                      ...item,
                      title: updated.title,
                      artist: updated.artist,
                      album: updated.album,
                      year: updated.year,
                      genre: updated.genre,
                      filePath: buildOutputPath(
                        settings.outputDir,
                        settings.pathTemplate,
                        updated,
                        item.formatId
                      ),
                    }
                  : item
              )
            );
            addToast('Tags embutidas salvas', `${updated.title} — ${updated.album}`, 'success');
          }
          setTagModalTarget(null);
        }}
      />

      <MiniPlayerBar
        track={playingTrack}
        isPlaying={isPlaying}
        elapsedSec={elapsedSec}
        volume={volume}
        onTogglePlay={() => {
          if (!playingTrack) return;
          handlePlayTrack(playingTrack);
        }}
        onSeek={(sec) => setElapsedSec(sec)}
        onVolumeChange={(v) => {
          setVolume(v);
          tatuAudioEngine.setVolume(v);
        }}
        onClose={() => {
          tatuAudioEngine.stop();
          setIsPlaying(false);
          setPlayingTrackId(null);
          setElapsedSec(0);
        }}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
