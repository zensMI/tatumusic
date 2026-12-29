import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Download,
  ListMusic,
  Loader2,
  Pause,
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
  onPauseQueueItem: (id: string) => void;
  onResumeQueueItem: (id: string) => void;
  onCancelQueueItem: (id: string) => void;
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
  onPauseQueueItem,
  onResumeQueueItem,
  onCancelQueueItem,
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
            <ClipboardPaste className="mt-0.5 h-4 w-4 shrink-0 text-[#E8A33D] sm:mt-0" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
              <span className="shrink-0 text-sm font-medium text-[#f5e6d3]">
                Link detectado na área de transferência
              </span>
              <span className="hidden text-[#b8a391] sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="block min-w-0 truncate font-mono text-xs text-[#b8a391]">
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
              className="rounded-lg p-1.5 text-[#b8a391] transition-colors hover:bg-[#f5e6d3]/10 hover:text-[#f5e6d3]"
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
              <Search className="h-4 w-4 shrink-0 text-[#b8a391]" aria-hidden="true" />
              <label htmlFor="tatu-url-input" className="sr-only">
                Endereço da música, vídeo ou playlist
              </label>
              <input
                id="tatu-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => onUrlInputChange(e.target.value)}
                placeholder="Cole ou arraste um link do YouTube, YouTube Music, SoundCloud ou playlist..."
                className="w-full bg-transparent text-sm text-[#f5e6d3] placeholder:text-[#8c7767] outline-none"
              />
              {urlInput && (
                <button
                  type="button"
                  onClick={() => {
                    onUrlInputChange('');
                    onClearPreview();
                  }}
                  aria-label="Limpar campo de link"
                  className="rounded-md p-1 text-[#b8a391] transition-colors hover:bg-[#f5e6d3]/10 hover:text-[#f5e6d3]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onPasteFromClipboard}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#3a2e26] bg-[#2a211c]/80 px-2.5 py-1.5 text-xs font-medium text-[#f5e6d3] transition-colors hover:border-[#E8A33D]/40 hover:text-[#E8A33D] whitespace-nowrap"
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
            <div className="h-32 w-32 shrink-0 animate-pulse rounded-xl bg-[#3a2e26]/65" />
            <div className="flex-1 space-y-3">
              <div className="h-5 w-2/3 animate-pulse rounded-md bg-[#3a2e26]/70" />
              <div className="h-4 w-1/2 animate-pulse rounded-md bg-[#3a2e26]/55" />
              <div className="h-3.5 w-1/3 animate-pulse rounded-md bg-[#3a2e26]/45" />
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
                  <p className="text-xs font-medium text-[#E8A33D]">
                    {preview.source}
                    <span className="mx-1.5 text-[#8c7767]" aria-hidden="true">
                      ·
                    </span>
                    {preview.isPlaylist
                      ? `Playlist com ${preview.tracks.length} faixas`
                      : 'Faixa individual'}
                  </p>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#f5e6d3]">
                    {preview.metadata.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenTagEditor(preview.metadata)}
                  className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[#f5e6d3] whitespace-nowrap"
                >
                  <Tag className="h-3.5 w-3.5 text-[#E8A33D]" />
                  Editar tags
                </button>
              </div>

              {/* Clean unboxed metadata row */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#c7b3a0]">
                <span className="font-medium text-[#f5e6d3]">{preview.metadata.artist}</span>
                <span aria-hidden="true" className="text-[#6B4226]">
                  ·
                </span>
                <span>{preview.metadata.album}</span>
                <span aria-hidden="true" className="text-[#6B4226]">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-[#d9c5b2]">
                  {formatSeconds(effectiveDuration)}
                </span>
                <span aria-hidden="true" className="text-[#6B4226]">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-[#E8A33D]">
                  ~{formatFileSize(estimatedTotalBytes)}
                </span>
              </div>

              <p className="truncate font-mono text-xs text-[#9c8675]" title={outputPreviewPath}>
                Destino: {outputPreviewPath}
              </p>
            </div>
          </div>

          {/* Format Selection Grid */}
          <div className="mt-6 border-t border-[#3a2e26] pt-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#c7b3a0]">
                Formato e qualidade
              </h3>
              <span className="font-mono text-xs tabular-nums text-[#9c8675]">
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
                        ? 'toca-glass-active text-[#f5e6d3]'
                        : 'toca-glass-interactive text-[#c7b3a0]'
                    }`}
                  >
                    <span className="text-sm font-semibold text-[#f5e6d3] whitespace-nowrap">
                      {fmt.shortLabel}
                    </span>
                    <span className="mt-0.5 font-mono text-[11px] tabular-nums text-[#b8a391]">
                      .{fmt.extension} · {formatFileSize(estBytes)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playlist Track Selector (when playlist) */}
          {preview.isPlaylist && (
            <div className="mt-6 border-t border-[#3a2e26] pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="h-4 w-4 text-[#E8A33D]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[#f5e6d3]">
                    Faixas da playlist
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-[#b8a391]">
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
                    className="toca-well rounded-lg px-3 py-1.5 text-xs text-[#f5e6d3] placeholder:text-[#8c7767] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onToggleAllTracks(true)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#E8A33D] transition-colors hover:bg-[#E8A33D]/10 whitespace-nowrap"
                  >
                    Todas
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAllTracks(false)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#b8a391] transition-colors hover:bg-[#f5e6d3]/10 hover:text-[#f5e6d3] whitespace-nowrap"
                  >
                    Nenhuma
                  </button>
                </div>
              </div>

              <div className="toca-well max-h-60 divide-y divide-[#3a2e26]/70 overflow-y-auto rounded-xl">
                {filteredTracks.map((track) => (
                  <label
                    key={track.id}
                    className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#f5e6d3]/[0.04]"
                  >
                    <input
                      type="checkbox"
                      checked={track.selected}
                      onChange={() => onToggleTrack(track.id)}
                      className="h-4 w-4 rounded border-[#6B4226] accent-[#E8A33D]"
                    />
                    <span className="w-6 font-mono text-xs tabular-nums text-[#8c7767]">
                      {String(track.index).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#f5e6d3]">
                        {track.title}
                      </p>
                      <p className="truncate text-xs text-[#b8a391]">{track.artist}</p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#b8a391]">
                      {formatSeconds(track.durationSec)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Trim Section (Single track/video) & SponsorBlock (Video) */}
          <div className="mt-6 grid grid-cols-1 gap-5 border-t border-[#3a2e26] pt-5 lg:grid-cols-2">
            {/* Corte de Trecho */}
            {!preview.isPlaylist && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Scissors className="h-4 w-4 text-[#E8A33D]" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[#f5e6d3]">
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
                        ? 'border-[#E8A33D]/70 bg-[#E8A33D]/30'
                        : 'border-[#3a2e26] bg-[#1A1512]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full transition-transform ${
                        trim.enabled
                          ? 'translate-x-5.5 bg-[#E8A33D]'
                          : 'translate-x-1 bg-[#9c8675]'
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
                              inRange ? 'bg-[#E8A33D]' : 'bg-[#6B4226]/35'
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
                          className="mb-1 block text-[11px] font-medium text-[#b8a391]"
                        >
                          Início (mm:ss)
                        </label>
                        <input
                          id="trim-start-input"
                          type="text"
                          value={startText}
                          onChange={(e) => setStartText(e.target.value)}
                          onBlur={handleStartBlur}
                          className="w-full rounded-lg border border-[#3a2e26] bg-[#1A1512] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f5e6d3] outline-none focus:border-[#E8A33D]"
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
                          className="mb-1 block text-[11px] font-medium text-[#b8a391]"
                        >
                          Fim (mm:ss)
                        </label>
                        <input
                          id="trim-end-input"
                          type="text"
                          value={endText}
                          onChange={(e) => setEndText(e.target.value)}
                          onBlur={handleEndBlur}
                          className="w-full rounded-lg border border-[#3a2e26] bg-[#1A1512] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f5e6d3] outline-none focus:border-[#E8A33D]"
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

                    <p className="font-mono text-[11px] tabular-nums text-[#b8a391]">
                      Trecho selecionado: {formatSeconds(trim.startSec)} →{' '}
                      {formatSeconds(trim.endSec)} ({formatSeconds(trim.endSec - trim.startSec)})
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#9c8675]">
                    Baixe apenas um intervalo específico da faixa ou vídeo usando cortes precisos via ffmpeg.
                  </p>
                )}
              </div>
            )}

            {/* SponsorBlock (Video) */}
            <div className={preview.isPlaylist ? 'lg:col-span-2 space-y-3' : 'space-y-3'}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#E8A33D]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-[#f5e6d3]">
                    SponsorBlock
                  </span>
                  <span className="text-xs text-[#9c8675]">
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
                      ? 'border-[#E8A33D]/70 bg-[#E8A33D]/30'
                      : 'border-[#3a2e26] bg-[#1A1512]'
                  }`}
                >
                  <span
                    className={`block h-4 w-4 rounded-full transition-transform ${
                      isVideoFormat && sponsorBlock.enabled
                        ? 'translate-x-5.5 bg-[#E8A33D]'
                        : 'translate-x-1 bg-[#9c8675]'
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
                            ? 'toca-glass-active text-[#f5e6d3]'
                            : 'toca-glass-interactive text-[#b8a391]'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3 text-[#E8A33D]" />}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#9c8675]">
                  {isVideoFormat
                    ? 'Ative o SponsorBlock para remover automaticamente patrocinadores, intros e outros trechos.'
                    : 'Selecione Vídeo 1080p ou Melhor Vídeo (4K) acima para configurar cortes do SponsorBlock.'}
                </p>
              )}
            </div>
          </div>

          {/* Primary Action Footer */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#3a2e26] pt-5">
            <div className="text-xs text-[#b8a391]">
              <span>
                {settings.embedThumbnail ? 'Capa embutida' : 'Sem capa'}
              </span>
              <span className="mx-1.5 text-[#6B4226]" aria-hidden="true">
                ·
              </span>
              <span>
                {settings.embedMetadata ? 'Tags ID3/Vorbis' : 'Sem tags'}
              </span>
              <span className="mx-1.5 text-[#6B4226]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[#d9c5b2]">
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
          <h2 className="mt-3 text-base font-semibold text-[#f5e6d3]">
            Pronto para guardar música na toca
          </h2>
          <p className="mt-1 max-w-md text-sm text-[#b8a391]">
            Cole um link acima, arraste direto do navegador ou escolha um dos exemplos rápidos para visualizar capa, formato e corte de trecho.
          </p>
        </section>
      )}

      {/* Download Queue */}
      <section aria-label="Fila de downloads" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#f5e6d3]">
              Fila de downloads
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#b8a391]">
              {activeQueueCount} {activeQueueCount === 1 ? 'ativo' : 'ativos'} · máx.{' '}
              {settings.maxConcurrency} simultâneos
            </span>
          </div>

          {finishedQueueCount > 0 && (
            <button
              type="button"
              onClick={onClearFinishedQueue}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#b8a391] transition-colors hover:bg-[#f5e6d3]/10 hover:text-[#f5e6d3] whitespace-nowrap"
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
              <p className="text-sm font-medium text-[#f5e6d3]">
                Nenhum download na fila no momento
              </p>
              <p className="mt-0.5 text-xs text-[#9c8675]">
                Os arquivos adicionados aparecerão aqui com progresso, velocidade e ETA em tempo real.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3" data-testid="queue-list">
            {queue.map((item) => {
              const fmt = getFormatOption(item.formatId);
              const isRunning =
                item.status === 'downloading' ||
                item.status === 'converting' ||
                item.status === 'tagging';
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
                          <h3 className="truncate text-sm font-semibold text-[#f5e6d3]">
                            {item.title}
                          </h3>
                          <p className="truncate text-xs text-[#b8a391]">
                            {item.artist}
                            <span className="mx-1.5 text-[#6B4226]" aria-hidden="true">
                              ·
                            </span>
                            {fmt.shortLabel}
                            {item.trimLabel && (
                              <>
                                <span className="mx-1.5 text-[#6B4226]" aria-hidden="true">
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
                                    ? 'text-[#b8a391]'
                                    : 'font-medium text-[#E8A33D]'
                            }
                          >
                            {STATUS_LABELS[item.status]}
                          </span>
                          {item.status === 'downloading' && (
                            <>
                              <span className="text-[#c7b3a0]">
                                {formatSpeed(item.speedBytesPerSec)}
                              </span>
                              <span className="text-[#9c8675]">
                                ETA {formatSeconds(item.etaSec)}
                              </span>
                            </>
                          )}
                          <span className="text-[#f5e6d3]">{Math.round(item.progress)}%</span>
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
                                  ? 'bg-[#6B4226]'
                                  : 'toca-liquid-bar'
                          }`}
                          style={{
                            width: '100%',
                            transformOrigin: 'left center',
                            transform: `scaleX(${Math.max(0.01, item.progress / 100)})`,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3 text-[11px] text-[#9c8675]">
                        <span className="min-w-0 flex-1 truncate font-mono">{item.outputPath}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatFileSize(item.downloadedBytes)} / {formatFileSize(item.totalBytes)}
                        </span>
                      </div>
                    </div>

                    {/* Row Controls */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isRunning && (
                        <button
                          type="button"
                          onClick={() => onPauseQueueItem(item.id)}
                          aria-label={`Pausar ${item.title}`}
                          className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#f5e6d3] whitespace-nowrap"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          Pausar
                        </button>
                      )}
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
                          className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#E8A33D] whitespace-nowrap"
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
                          className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#b8a391] hover:text-red-300 whitespace-nowrap"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancelar
                        </button>
                      )}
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
