import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCcw,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { HistoryEntry } from '../types/tatu';
import { formatFileSize, getFormatOption } from '../utils/tatuLogic';
import { CoverArt } from './CoverArt';
import { TatuMascot } from './TatuMascot';

interface HistoryViewProps {
  entries: HistoryEntry[];
  onRedownload: (url: string) => void;
  onCopyCommand: (cmd: string) => void;
  onClearHistory: () => void;
}

export function HistoryView({
  entries,
  onRedownload,
  onCopyCommand,
  onClearHistory,
}: HistoryViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'error'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(entries[0]?.id ?? null);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return entries;
    return entries.filter((e) =>
      statusFilter === 'completed' ? e.status === 'completed' : e.status !== 'completed'
    );
  }, [entries, statusFilter]);

  return (
    <div className="animate-toca-enter space-y-6 pb-20">
      <section className="toca-glass-elevated flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h2 className="text-lg font-semibold text-[color:var(--toca-ink)]">
            Histórico e console yt-dlp
          </h2>
          <p className="mt-0.5 text-xs text-[color:var(--toca-muted)]">
            Registros de execuções recentes, diagnósticos de erro e comandos CLI equivalentes do yt-dlp + ffmpeg.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="toca-well flex items-center gap-1 rounded-xl p-1">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'completed', label: 'Concluídos' },
                { id: 'error', label: 'Falhas / Cancelados' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                aria-pressed={statusFilter === tab.id}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-[var(--toca-accent)]/22 text-[color:var(--toca-ink)]'
                    : 'text-[color:var(--toca-muted)] hover:text-[color:var(--toca-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[color:var(--toca-muted)] hover:text-red-300 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar histórico
            </button>
          )}
        </div>
      </section>

      {filtered.length === 0 ? (
        <section className="toca-glass flex flex-col items-center rounded-2xl px-6 py-12 text-center">
          <TatuMascot mood="empty" size={76} title="Histórico vazio" />
          <p className="mt-3 text-sm font-semibold text-[color:var(--toca-ink)]">
            Nenhum registro encontrado
          </p>
          <p className="mt-1 text-xs text-[color:var(--toca-muted-2)]">
            Downloads concluídos e falhas aparecerão aqui com o comando completo executado.
          </p>
        </section>
      ) : (
        <section className="space-y-3" aria-label="Registros do histórico">
          {filtered.map((entry) => {
            const fmt = getFormatOption(entry.formatId);
            const isExpanded = expandedId === entry.id;
            const isOk = entry.status === 'completed';

            return (
              <article key={entry.id} className="toca-glass rounded-xl p-4">
                <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center">
                  <CoverArt
                    src={entry.coverUrl}
                    alt={entry.title}
                    className="h-12 w-12 shrink-0"
                  />

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isOk ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                      )}
                      <h3 className="truncate text-sm font-semibold text-[color:var(--toca-ink)]">
                        {entry.title}
                      </h3>
                    </div>

                    <p className="truncate text-xs text-[color:var(--toca-muted)]">
                      <span>{entry.artist}</span>
                      <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-[color:var(--toca-accent-2)]">{fmt.shortLabel}</span>
                      <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">{entry.timestamp}</span>
                      {entry.sizeBytes > 0 && (
                        <>
                          <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatFileSize(entry.sizeBytes)}
                          </span>
                        </>
                      )}
                    </p>

                    {entry.errorReason ? (
                      <p className="text-xs text-red-300">{entry.errorReason}</p>
                    ) : (
                      <p className="truncate font-mono text-[11px] text-[color:var(--toca-muted-2)]">
                        {entry.filePath}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onRedownload(entry.url)}
                      className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[color:var(--toca-accent)] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Rebaixar
                    </button>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className="toca-glass-interactive inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[color:var(--toca-muted)] whitespace-nowrap"
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      CLI
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="toca-cli-box mt-3.5 rounded-xl p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-300">
                        Comando executado (yt-dlp + ffmpeg)
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopyCommand(entry.cliCommand)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[color:var(--toca-gold)] hover:underline"
                      >
                        <Copy className="h-3 w-3" />
                        Copiar comando
                      </button>
                    </div>
                    <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[#e2e8f0]">
                      <code>{entry.cliCommand}</code>
                    </pre>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
