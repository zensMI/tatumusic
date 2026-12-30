import { Pause, Play, Volume2, X } from 'lucide-react';
import type { LibraryItem } from '../types/tatu';
import { formatSeconds, getFormatOption } from '../utils/tatuLogic';
import { CoverArt } from './CoverArt';

interface MiniPlayerBarProps {
  track: LibraryItem | null;
  isPlaying: boolean;
  elapsedSec: number;
  durationSec?: number;
  volume: number;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onClose: () => void;
}

export function MiniPlayerBar({
  track,
  isPlaying,
  elapsedSec,
  durationSec,
  volume,
  onTogglePlay,
  onSeek,
  onVolumeChange,
  onClose,
}: MiniPlayerBarProps) {
  if (!track) return null;

  const fmt = getFormatOption(track.formatId);
  const totalDuration = durationSec && durationSec > 0 ? durationSec : track.durationSec;
  const pct = totalDuration > 0 ? Math.min(100, (elapsedSec / totalDuration) * 100) : 0;

  return (
    <div
      role="region"
      aria-label="Reprodutor de prévia"
      className="toca-glass-elevated animate-toca-enter fixed right-3 bottom-3 left-3 z-40 mx-auto flex max-w-4xl flex-col gap-2.5 rounded-2xl px-4 py-3 sm:flex-row sm:items-center sm:gap-4 md:right-4 md:bottom-4 md:left-[268px]"
    >
      {/* Row 1: Track info + Play/Close on mobile */}
      <div className="flex min-w-0 items-center justify-between gap-3 sm:flex-1">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <CoverArt src={track.coverUrl} alt={track.title} className="h-10 w-10 shrink-0 sm:h-11 sm:w-11" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[color:var(--toca-ink)]">{track.title}</p>
            <p className="truncate text-xs text-[color:var(--toca-muted)]">
              {track.artist} <span aria-hidden="true">·</span> {fmt.shortLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:hidden">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? `Pausar ${track.title}` : `Reproduzir ${track.title}`}
            className="toca-btn-amber flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar reprodutor"
            className="rounded-lg p-1.5 text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Row 2 (stacked on mobile, inline on sm+): Controls + Seek */}
      <div className="flex flex-1 items-center gap-2.5 sm:min-w-[240px]">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? `Pausar ${track.title}` : `Reproduzir ${track.title}`}
          className="toca-btn-amber hidden h-9 w-9 shrink-0 items-center justify-center rounded-full sm:flex"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </button>

        <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted)]">
          {formatSeconds(elapsedSec)}
        </span>

        <div className="relative flex flex-1 items-center">
          <input
            type="range"
            aria-label="Posição da reprodução"
            min={0}
            max={totalDuration || 0}
            value={Math.min(elapsedSec, totalDuration || 0)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="toca-range w-full"
            style={{
              background: `linear-gradient(to right, rgba(232,163,61,0.5) ${pct}%, transparent ${pct}%)`,
              borderRadius: '999px',
            }}
          />
        </div>

        <span className="font-mono text-xs tabular-nums text-[color:var(--toca-muted)]">
          {formatSeconds(totalDuration)}
        </span>
      </div>

      {/* Volume + Desktop Close */}
      <div className="hidden items-center gap-2 lg:flex">
        <Volume2 className="h-4 w-4 text-[color:var(--toca-muted)]" aria-hidden="true" />
        <input
          type="range"
          aria-label="Volume do reprodutor"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          className="toca-range w-20"
        />
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar reprodutor"
        className="hidden rounded-lg p-1.5 text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)] sm:inline-flex"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
