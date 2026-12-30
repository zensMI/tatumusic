import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Download,
  ListMusic,
  Loader2,
  Play,
  RotateCcw,
  Scissors,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  FormatId,
  MediaMetadata,
  MediaPreview,
  QueueItem,
  SponsorBlockCategory,
  SponsorBlockConfig,
  TrimConfig,
} from '../types/tatu';
import {
  FORMAT_OPTIONS,
  SPONSORBLOCK_OPTIONS,
  buildOutputPath,
  clampTrimRange,
  estimateFileSizeBytes,
  formatFileSize,
  formatSeconds,
  formatSpeed,
  getFormatOption,
  parseTimecode,
} from '../utils/tatuLogic';
import { CoverArt } from './CoverArt';
import { TatuMascot } from './TatuMascot';

interface DownloadViewProps {
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  preview: MediaPreview | null;
  isFetchingPreview: boolean;
  urlError: string | null;
  selectedFormat: FormatId;
  onSelectFormat: (fmt: FormatId) => void;
  settings: AppSettings;
  clipboardCandidate: string | null;
  onUseClipboardCandidate: () => void;
  onDismissClipboardCandidate: () => void;
  onPasteFromClipboard: () => void;
  onFetchUrl: (rawUrl?: string) => void;
  onClearPreview: () => void;
  onToggleTrack: (trackId: string) => void;
  onToggleAllTracks: (selected: boolean) => void;
  onOpenTagEditor: (meta: MediaMetadata) => void;
  onStartDownload: (params: {
    preview: MediaPreview;
    formatId: FormatId;
    trim: TrimConfig;
    sponsorBlock: SponsorBlockConfig;
  }) => void;
  queue: QueueItem[];
  onResumeQueueItem: (id: string) => void;
  onCancelQueueItem: (id: string) => void;
  onDeleteQueueItem: (id: string) => void;
  onRetryQueueItem: (id: string) => void;
  onClearFinishedQueue: () => void;
}

const STATUS_LABELS: Record<QueueItem['status'], string> = {
  queued: 'Na fila',
  downloading: 'Baixando',
  converting: 'Convertendo (ffmpeg)',
  tagging: 'Embutindo capa e tags',
  paused: 'Pausado',
  completed: 'Concluído',
  canceled: 'Cancelado',
  error: 'Erro no download',
};

export function DownloadView({
  urlInput,
  onUrlInputChange,
  preview,
  isFetchingPreview,
  urlError,
  selectedFormat,
  onSelectFormat,
  settings,
  clipboardCandidate,
  onUseClipboardCandidate,
  onDismissClipboardCandidate,
  onPasteFromClipboard,
  onFetchUrl,
  onClearPreview,
  onToggleTrack,
  onToggleAllTracks,
  onOpenTagEditor,
  onStartDownload,
  queue,
  onResumeQueueItem,
  onCancelQueueItem,
  onDeleteQueueItem,
  onRetryQueueItem,
  onClearFinishedQueue,
}: DownloadViewProps) {
  const [trackFilter, setTrackFilter] = useState('');
  const [trim, setTrim] = useState<TrimConfig>({
    enabled: false,
    startSec: 0,
    endSec: 180,
  });
  const [startText, setStartText] = useState('00:00');
  const [endText, setEndText] = useState('03:00');
  const [sponsorBlock, setSponsorBlock] = useState<SponsorBlockConfig>({
    enabled: true,
    categories: ['sponsor', 'intro', 'outro'],
  });

  useEffect(() => {
    if (!preview) return;
    const endSec = Math.max(5, preview.durationSec);
    setTrim({ enabled: false, startSec: 0, endSec });
    setStartText('00:00');
    setEndText(formatSeconds(endSec));
    setTrackFilter('');
  }, [preview?.id]);

  const activeFormat = getFormatOption(selectedFormat);
  const isVideoFormat = activeFormat.kind === 'video';

  const selectedTracks = useMemo(() => {
    if (!preview?.isPlaylist) return [];
    return preview.tracks.filter((t) => t.selected);
  }, [preview]);

  const filteredTracks = useMemo(() => {
    if (!preview?.isPlaylist) return [];
    const q = trackFilter.trim().toLowerCase();
    if (!q) return preview.tracks;
    return preview.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
    );
  }, [preview, trackFilter]);

  const effectiveDuration = useMemo(() => {
    if (!preview) return 0;
    if (preview.isPlaylist) {
      return selectedTracks.reduce((acc, t) => acc + t.durationSec, 0);
    }
    if (trim.enabled) {
      return Math.max(1, trim.endSec - trim.startSec);
    }
    return preview.durationSec;
  }, [preview, selectedTracks, trim]);

  const estimatedTotalBytes = useMemo(() => {
    if (!preview) return 0;
    if (preview.isPlaylist) {
      return selectedTracks.reduce(
        (acc, t) => acc + estimateFileSizeBytes(t.durationSec, selectedFormat),
        0
      );
    }
    return estimateFileSizeBytes(effectiveDuration, selectedFormat);
  }, [preview, selectedTracks, effectiveDuration, selectedFormat]);

  const outputPreviewPath = useMemo(() => {
    if (!preview) return '';
    return buildOutputPath(
      settings.outputDir,
      settings.pathTemplate,
      preview.metadata,
      selectedFormat
    );
  }, [preview, settings.outputDir, settings.pathTemplate, selectedFormat]);

  const handleTrimRangeChange = (nextStart: number, nextEnd: number) => {
    if (!preview) return;
    const clamped = clampTrimRange(nextStart, nextEnd, preview.durationSec);
    setTrim((prev) => ({ ...prev, ...clamped }));
    setStartText(formatSeconds(clamped.startSec));
    setEndText(formatSeconds(clamped.endSec));
  };

  const handleStartBlur = () => {
    if (!preview) return;
    const parsed = parseTimecode(startText);
    if (parsed === null) {
      setStartText(formatSeconds(trim.startSec));
      return;
    }
    handleTrimRangeChange(parsed, trim.endSec);
  };

  const handleEndBlur = () => {
    if (!preview) return;
    const parsed = parseTimecode(endText);
    if (parsed === null) {
      setEndText(formatSeconds(trim.endSec));
      return;
    }
    handleTrimRangeChange(trim.startSec, parsed);
  };

  const toggleSponsorCategory = (cat: SponsorBlockCategory) => {
    setSponsorBlock((prev) => {
      const exists = prev.categories.includes(cat);
      const nextCategories = exists
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat];
      return { ...prev, categories: nextCategories };
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onFetchUrl(urlInput);
  };

  const canDownload =
    Boolean(preview) && (!preview?.isPlaylist || selectedTracks.length > 0);

  const activeQueueCount = queue.filter(
    (q) =>
      q.status === 'downloading' ||
      q.status === 'converting' ||
      q.status === 'tagging' ||
      q.status === 'queued'
  ).length;
  const finishedQueueCount = queue.filter(
    (q) => q.status === 'completed' || q.status === 'canceled'
  ).length;

  return (
    <div className="animate-toca-enter space-y-6 pb-20">
      {/* Clipboard detection banner */}
      {settings.watchClipboard && clipboardCandidate && (
        <div
          role="region"
          aria-label="Link detectado na área de transferência"
          className="toca-glass flex flex-col gap-3 overflow-hidden rounded-xl px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
            <ClipboardPaste className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--toca-accent)] sm:mt-0" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
              <span className="shrink-0 text-sm font-medium text-[color:var(--toca-ink)]">
                Link detectado na área de transferência
              </span>
              <span className="hidden text-[color:var(--toca-muted)] sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="block min-w-0 truncate font-mono text-xs text-[color:var(--toca-muted)]">
                {clipboardCandidate}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onUseClipboardCandidate}
              className="toca-btn-amber rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              Carregar link
            </button>
            <button
              type="button"
              onClick={onDismissClipboardCandidate}
              aria-label="Dispensar link da área de transferência"
              className="rounded-lg p-1.5 text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* URL Input Bar */}
      <section aria-label="Buscar link para download" className="toca-glass-elevated rounded-2xl p-5">
        <form onSubmit={handleFormSubmit} className="space-y-3.5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="toca-well flex flex-1 items-center gap-2.5 rounded-xl px-3.5 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[color:var(--toca-muted)]" aria-hidden="true" />
              <label htmlFor="tatu-url-input" className="sr-only">
                Endereço da música, vídeo ou playlist
              </label>
              <input
                id="tatu-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => onUrlInputChange(e.target.value)}
                placeholder="Cole ou arraste um link do YouTube, YouTube Music, SoundCloud ou playlist..."
                className="w-full bg-transparent text-sm text-[color:var(--toca-ink)] placeholder:text-[color:var(--toca-subtle)] outline-none"
              />
              {urlInput && (
                <button
                  type="button"
                  onClick={() => {
                    onUrlInputChange('');
                    onClearPreview();
                  }}
                  aria-label="Limpar campo de link"
                  className="rounded-md p-1 text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onPasteFromClipboard}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[color:var(--toca-ink-strong)]/12 bg-[var(--toca-well-bg)] px-2.5 py-1.5 text-xs font-medium text-[color:var(--toca-ink-strong)] transition-colors hover:border-[color:var(--toca-ink-strong)]/20 hover:bg-[var(--toca-well-bg)] whitespace-nowrap"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Colar
              </button>
            </div>

            <button
              type="submit"
              disabled={isFetchingPreview}
              className="toca-btn-amber inline-flex h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold whitespace-nowrap"
            >
              {isFetchingPreview ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Buscando...
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Buscar
                </>
              )}
            </button>
          </div>

          {urlError && (
            <p role="alert" className="text-xs font-medium text-red-400">
              {urlError}
            </p>
          )}

        </form>
      </section>

      {/* Media Preview & Configuration Card */}
      {isFetchingPreview ? (
        <section
          aria-label="Carregando prévia da mídia"
          className="toca-glass rounded-2xl p-6"
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="h-32 w-32 shrink-0 animate-pulse rounded-xl bg-[var(--toca-border)]/65" />
            <div className="flex-1 space-y-3">
              <div className="h-5 w-2/3 animate-pulse rounded-md bg-[var(--toca-border)]/70" />
              <div className="h-4 w-1/2 animate-pulse rounded-md bg-[var(--toca-border)]/55" />
              <div className="h-3.5 w-1/3 animate-pulse rounded-md bg-[var(--toca-border)]/45" />
            </div>
          </div>
        </section>
      ) : preview ? (
        <section
          aria-label="Prévia da mídia e opções de download"
          className="toca-glass-elevated animate-toca-enter rounded-2xl p-6"
        >
          {/* Top Preview Row */}
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <CoverArt
              src={preview.coverUrl}
              alt={preview.metadata.title}
              aspect={isVideoFormat ? 'video' : 'square'}
              className={
                isVideoFormat
                  ? 'w-full max-w-[260px] shrink-0'
                  : 'h-36 w-36 shrink-0'
              }
            />

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[color:var(--toca-accent)]">
                    {preview.source}
                    <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                      ·
                    </span>
                    {preview.isPlaylist
                      ? `Playlist com ${preview.tracks.length} faixas`
                      : 'Faixa individual'}
                  </p>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-[color:var(--toca-ink)]">
                    {preview.metadata.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenTagEditor(preview.metadata)}
                  className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[color:var(--toca-ink)] whitespace-nowrap"
                >
                  <Tag className="h-3.5 w-3.5 text-[color:var(--toca-accent)]" />
                  Editar tags
                </button>
              </div>

              {/* Clean unboxed metadata row */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[color:var(--toca-muted)]">
                <span className="font-medium text-[color:var(--toca-ink)]">{preview.metadata.artist}</span>
                <span aria-hidden="true" className="text-[color:var(--toca-subtle)]">
                  ·
                </span>
                <span>{preview.metadata.album}</span>
                <span aria-hidden="true" className="text-[color:var(--toca-subtle)]">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted-2)]">
                  {formatSeconds(effectiveDuration)}
                </span>
                <span aria-hidden="true" className="text-[color:var(--toca-subtle)]">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-[color:var(--toca-accent)]">
                  ~{formatFileSize(estimatedTotalBytes)}
                </span>
              </div>

              <p className="truncate font-mono text-xs text-[color:var(--toca-muted-2)]" title={outputPreviewPath}>
                Destino: {outputPreviewPath}
              </p>
            </div>
          </div>

          {/* Format Selection Grid */}
          <div className="mt-6 border-t border-[color:var(--toca-border)] pt-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[color:var(--toca-muted)]">
                Formato e qualidade
              </h3>
              <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted-2)]">
                {activeFormat.codecLabel}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Escolha o formato de saída"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
            >
              {FORMAT_OPTIONS.map((fmt) => {
                const active = selectedFormat === fmt.id;
                const estBytes = estimateFileSizeBytes(
                  preview.isPlaylist ? Math.max(180, effectiveDuration) : effectiveDuration,
                  fmt.id
                );
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectFormat(fmt.id)}
                    className={`flex flex-col items-start rounded-xl px-3.5 py-2.5 text-left transition-all ${
                      active
                        ? 'toca-glass-active text-[color:var(--toca-on-dark)]'
                        : 'toca-glass-interactive text-[color:var(--toca-muted)]'
                    }`}
                  >
                    <span
                      className={`text-sm font-semibold whitespace-nowrap ${
                        active
                          ? 'text-[color:var(--toca-on-dark)]'
                          : 'text-[color:var(--toca-ink)]'
                      }`}
                    >
                      {fmt.shortLabel}
                    </span>
                    <span
                      className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                        active
                          ? 'text-[color:var(--toca-on-wine-muted)]'
                          : 'text-[color:var(--toca-muted)]'
                      }`}
                    >
                      .{fmt.extension} · {formatFileSize(estBytes)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playlist Track Selector (when playlist) */}
          {preview.isPlaylist && (
            <div className="mt-6 border-t border-[color:var(--toca-border)] pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[color:var(--toca-ink)]">
                    Faixas da playlist
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted)]">
                    ({selectedTracks.length}/{preview.tracks.length} selecionadas)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={trackFilter}
                    onChange={(e) => setTrackFilter(e.target.value)}
                    placeholder="Filtrar faixas..."
                    aria-label="Filtrar faixas da playlist"
                    className="toca-well rounded-lg px-3 py-1.5 text-xs text-[color:var(--toca-ink)] placeholder:text-[color:var(--toca-subtle)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onToggleAllTracks(true)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[color:var(--toca-accent)] transition-colors hover:bg-[var(--toca-accent)]/10 whitespace-nowrap"
                  >
                    Todas
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAllTracks(false)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)] whitespace-nowrap"
                  >
                    Nenhuma
                  </button>
                </div>
              </div>

              <div className="toca-well max-h-60 divide-y divide-[var(--toca-border)]/70 overflow-y-auto rounded-xl">
                {filteredTracks.map((track) => (
                  <label
                    key={track.id}
                    className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-[var(--toca-ink)]/[0.04]"
                  >
                    <input
                      type="checkbox"
                      checked={track.selected}
                      onChange={() => onToggleTrack(track.id)}
                      className="h-4 w-4 rounded border-[color:var(--toca-subtle)] accent-[var(--toca-accent)]"
                    />
                    <span className="w-6 font-mono text-xs tabular-nums text-[color:var(--toca-subtle)]">
                      {String(track.index).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[color:var(--toca-ink)]">
                        {track.title}
                      </p>
                      <p className="truncate text-xs text-[color:var(--toca-muted)]">{track.artist}</p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted)]">
                      {formatSeconds(track.durationSec)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Trim Section (Single track/video) & SponsorBlock (Video) */}
          <div className="mt-6 grid grid-cols-1 gap-5 border-t border-[color:var(--toca-border)] pt-5 lg:grid-cols-2">
            {/* Corte de Trecho */}
            {!preview.isPlaylist && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Scissors className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[color:var(--toca-ink)]">
                      Corte de trecho
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={trim.enabled}
                    aria-label="Ativar corte de trecho"
                    onClick={() =>
                      setTrim((prev) => ({ ...prev, enabled: !prev.enabled }))
                    }
                    className={`relative h-6 w-11 rounded-full border transition-colors ${
                      trim.enabled
                        ? 'border-[color:var(--toca-accent)]/70 bg-[var(--toca-accent)]/30'
                        : 'border-[color:var(--toca-border)] bg-[var(--toca-header)]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full transition-transform ${
                        trim.enabled
                          ? 'translate-x-5.5 bg-[var(--toca-accent)]'
                          : 'translate-x-1 bg-[var(--toca-muted-2)]'
                      }`}
                    />
                  </button>
                </div>

                {trim.enabled ? (
                  <div className="toca-well space-y-3 rounded-xl p-3.5">
                    {/* Interactive Waveform visual */}
                    <div
                      aria-hidden="true"
                      className="flex h-12 items-end gap-[3px] px-1"
                    >
                      {preview.waveform.map((amp, idx) => {
                        const posSec =
                          (idx / Math.max(1, preview.waveform.length - 1)) *
                          preview.durationSec;
                        const inRange =
                          posSec >= trim.startSec && posSec <= trim.endSec;
                        return (
                          <div
                            key={idx}
                            className={`flex-1 rounded-full transition-opacity ${
                              inRange ? 'bg-[var(--toca-accent)]' : 'bg-[var(--toca-subtle)]/35'
                            }`}
                            style={{ height: `${Math.round(amp * 100)}%` }}
                          />
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="trim-start-input"
                          className="mb-1 block text-[11px] font-medium text-[color:var(--toca-muted)]"
                        >
                          Início (mm:ss)
                        </label>
                        <input
                          id="trim-start-input"
                          type="text"
                          value={startText}
                          onChange={(e) => setStartText(e.target.value)}
                          onBlur={handleStartBlur}
                          className="w-full rounded-lg border border-[color:var(--toca-border)] bg-[var(--toca-header)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[color:var(--toca-ink)] outline-none focus:border-[color:var(--toca-accent)]"
                        />
                        <input
                          type="range"
                          aria-label="Ajustar segundo inicial do corte"
                          min={0}
                          max={Math.max(1, preview.durationSec - 5)}
                          value={trim.startSec}
                          onChange={(e) =>
                            handleTrimRangeChange(Number(e.target.value), trim.endSec)
                          }
                          className="toca-range mt-2 w-full"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="trim-end-input"
                          className="mb-1 block text-[11px] font-medium text-[color:var(--toca-muted)]"
                        >
                          Fim (mm:ss)
                        </label>
                        <input
                          id="trim-end-input"
                          type="text"
                          value={endText}
                          onChange={(e) => setEndText(e.target.value)}
                          onBlur={handleEndBlur}
                          className="w-full rounded-lg border border-[color:var(--toca-border)] bg-[var(--toca-header)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[color:var(--toca-ink)] outline-none focus:border-[color:var(--toca-accent)]"
                        />
                        <input
                          type="range"
                          aria-label="Ajustar segundo final do corte"
                          min={5}
                          max={preview.durationSec}
                          value={trim.endSec}
                          onChange={(e) =>
                            handleTrimRangeChange(trim.startSec, Number(e.target.value))
                          }
                          className="toca-range mt-2 w-full"
                        />
                      </div>
                    </div>

                    <p className="font-mono text-[11px] tabular-nums text-[color:var(--toca-muted)]">
                      Trecho selecionado: {formatSeconds(trim.startSec)} →{' '}
                      {formatSeconds(trim.endSec)} ({formatSeconds(trim.endSec - trim.startSec)})
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[color:var(--toca-muted-2)]">
                    Baixe apenas um intervalo específico da faixa ou vídeo usando cortes precisos via ffmpeg.
                  </p>
                )}
              </div>
            )}

            {/* SponsorBlock (Video) */}
            <div className={preview.isPlaylist ? 'lg:col-span-2 space-y-3' : 'space-y-3'}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-[color:var(--toca-ink)]">
                    SponsorBlock
                  </span>
                  <span className="text-xs text-[color:var(--toca-muted-2)]">
                    {isVideoFormat ? 'Ativo para vídeo' : 'Disponível em formatos de vídeo'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isVideoFormat && sponsorBlock.enabled}
                  disabled={!isVideoFormat}
                  aria-label="Ativar SponsorBlock para remover segmentos"
                  onClick={() =>
                    setSponsorBlock((prev) => ({ ...prev, enabled: !prev.enabled }))
                  }
                  className={`relative h-6 w-11 rounded-full border transition-colors disabled:opacity-40 ${
                    isVideoFormat && sponsorBlock.enabled
                      ? 'border-[color:var(--toca-accent)]/70 bg-[var(--toca-accent)]/30'
                      : 'border-[color:var(--toca-border)] bg-[var(--toca-header)]'
                  }`}
                >
                  <span
                    className={`block h-4 w-4 rounded-full transition-transform ${
                      isVideoFormat && sponsorBlock.enabled
                        ? 'translate-x-5.5 bg-[var(--toca-accent)]'
                        : 'translate-x-1 bg-[var(--toca-muted-2)]'
                    }`}
                  />
                </button>
              </div>

              {isVideoFormat && sponsorBlock.enabled ? (
                <div className="flex flex-wrap gap-2">
                  {SPONSORBLOCK_OPTIONS.map((opt) => {
                    const selected = sponsorBlock.categories.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleSponsorCategory(opt.id)}
                        title={opt.hint}
                        aria-pressed={selected}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                          selected
                            ? 'toca-glass-active text-[color:var(--toca-on-dark)]'
                            : 'toca-glass-interactive text-[color:var(--toca-muted)]'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3 text-[color:var(--toca-gold-soft)]" />}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[color:var(--toca-muted-2)]">
                  {isVideoFormat
                    ? 'Ative o SponsorBlock para remover automaticamente patrocinadores, intros e outros trechos.'
                    : 'Selecione Vídeo 1080p ou Melhor Vídeo (4K) acima para configurar cortes do SponsorBlock.'}
                </p>
              )}
            </div>
          </div>

          {/* Primary Action Footer */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[color:var(--toca-border)] pt-5">
            <div className="text-xs text-[color:var(--toca-muted)]">
              <span>
                {settings.embedThumbnail ? 'Capa embutida' : 'Sem capa'}
              </span>
              <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                ·
              </span>
              <span>
                {settings.embedMetadata ? 'Tags ID3/Vorbis' : 'Sem tags'}
              </span>
              <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[color:var(--toca-muted-2)]">
                {settings.outputDir}
              </span>
            </div>

            <button
              type="button"
              disabled={!canDownload}
              onClick={() =>
                onStartDownload({
                  preview,
                  formatId: selectedFormat,
                  trim: preview.isPlaylist ? { enabled: false, startSec: 0, endSec: 0 } : trim,
                  sponsorBlock,
                })
              }
              className="toca-btn-amber inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              {preview.isPlaylist
                ? `Baixar ${selectedTracks.length} ${selectedTracks.length === 1 ? 'faixa' : 'faixas'}`
                : `Baixar em ${activeFormat.shortLabel}`}
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-label="Aguardando link"
          className="toca-glass flex flex-col items-center justify-center rounded-2xl px-6 py-10 text-center"
        >
          <TatuMascot mood="idle" size={76} title="Tatu aguardando link" />
          <h2 className="mt-3 text-base font-semibold text-[color:var(--toca-ink)]">
            Pronto para guardar música na toca
          </h2>
          <p className="mt-1 max-w-md text-sm text-[color:var(--toca-muted)]">
            Cole um link acima, arraste direto do navegador ou escolha um dos exemplos rápidos para visualizar capa, formato e corte de trecho.
          </p>
        </section>
      )}

      {/* Download Queue */}
      <section aria-label="Fila de downloads" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">
              Fila de downloads
            </h2>
            <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted)]">
              {activeQueueCount} {activeQueueCount === 1 ? 'ativo' : 'ativos'} · máx.{' '}
              {settings.maxConcurrency} simultâneos
            </span>
          </div>

          {finishedQueueCount > 0 && (
            <button
              type="button"
              onClick={onClearFinishedQueue}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)] whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar concluídos
            </button>
          )}
        </div>

        {queue.length === 0 ? (
          <div className="toca-glass flex items-center gap-4 rounded-2xl px-5 py-6">
            <TatuMascot mood="empty" size={54} title="Fila vazia" />
            <div>
              <p className="text-sm font-medium text-[color:var(--toca-ink)]">
                Nenhum download na fila no momento
              </p>
              <p className="mt-0.5 text-xs text-[color:var(--toca-muted-2)]">
                Os arquivos adicionados aparecerão aqui com progresso, velocidade e ETA em tempo real.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3" data-testid="queue-list">
            {queue.map((item) => {
              const fmt = getFormatOption(item.formatId);
              const isPaused = item.status === 'paused';
              const isDone = item.status === 'completed';
              const isStopped = item.status === 'canceled' || item.status === 'error';

              return (
                <article
                  key={item.id}
                  className="toca-glass rounded-xl p-4 transition-colors"
                >
                  <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center">
                    <CoverArt
                      src={item.coverUrl}
                      alt={item.title}
                      className="h-12 w-12 shrink-0"
                    />

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-[color:var(--toca-ink)]">
                            {item.title}
                          </h3>
                          <p className="truncate text-xs text-[color:var(--toca-muted)]">
                            {item.artist}
                            <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                              ·
                            </span>
                            {fmt.shortLabel}
                            {item.trimLabel && (
                              <>
                                <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-mono text-[11px]">
                                  Corte {item.trimLabel}
                                </span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                          <span
                            className={
                              isDone
                                ? 'font-medium text-emerald-400'
                                : isStopped
                                  ? 'font-medium text-red-400'
                                  : isPaused
                                    ? 'text-[color:var(--toca-muted)]'
                                    : 'font-medium text-[color:var(--toca-accent)]'
                            }
                          >
                            {STATUS_LABELS[item.status]}
                          </span>
                          {item.status === 'downloading' && (
                            <>
                              <span className="text-[color:var(--toca-muted)]">
                                {formatSpeed(item.speedBytesPerSec)}
                              </span>
                              <span className="text-[color:var(--toca-muted-2)]">
                                ETA {formatSeconds(item.etaSec)}
                              </span>
                            </>
                          )}
                          <span className="text-[color:var(--toca-ink)]">{Math.round(item.progress)}%</span>
                        </div>
                      </div>

                      {/* Liquid Progress Bar */}
                      <div
                        role="progressbar"
                        aria-valuenow={Math.round(item.progress)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Progresso de ${item.title}`}
                        className="toca-well h-2 w-full overflow-hidden rounded-full"
                      >
                        <div
                          className={`h-full rounded-full transition-transform duration-300 ${
                            isDone
                              ? 'bg-emerald-500/85'
                              : isStopped
                                ? 'bg-red-500/70'
                                : isPaused
                                  ? 'bg-[var(--toca-subtle)]'
                                  : 'toca-liquid-bar'
                          }`}
                          style={{
                            width: '100%',
                            transformOrigin: 'left center',
                            transform: `scaleX(${Math.max(0.01, item.progress / 100)})`,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3 text-[11px] text-[color:var(--toca-muted-2)]">
                        <span className="min-w-0 flex-1 truncate font-mono">{item.outputPath}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatFileSize(item.downloadedBytes)} / {formatFileSize(item.totalBytes)}
                        </span>
                      </div>

                      {item.errorMessage && (
                        <p
                          role="alert"
                          className="break-words rounded-lg bg-red-500/10 px-2.5 py-1.5 font-mono text-[11px] text-red-400"
                        >
                          {item.errorMessage}
                        </p>
                      )}
                    </div>

                    {/* Row Controls */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isPaused && (
                        <button
                          type="button"
                          onClick={() => onResumeQueueItem(item.id)}
                          aria-label={`Retomar ${item.title}`}
                          className="toca-btn-amber inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Retomar
                        </button>
                      )}
                      {isStopped && (
                        <button
                          type="button"
                          onClick={() => onRetryQueueItem(item.id)}
                          aria-label={`Tentar novamente ${item.title}`}
                          className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[color:var(--toca-accent)] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Retomar
                        </button>
                      )}
                      {!isDone && !isStopped && (
                        <button
                          type="button"
                          onClick={() => onCancelQueueItem(item.id)}
                          aria-label={`Cancelar ${item.title}`}
                          className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[color:var(--toca-muted)] hover:text-red-300 whitespace-nowrap"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancelar
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeleteQueueItem(item.id)}
                        aria-label={`Excluir ${item.title} da fila`}
                        title="Excluir da fila"
                        className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[color:var(--toca-muted)] hover:text-red-400 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
