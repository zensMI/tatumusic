import { useMemo, useState } from 'react';
import {
  Copy,
  FolderOpen,
  LayoutGrid,
  List,
  Pause,
  Play,
  Scissors,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import type { LibraryItem } from '../types/tatu';
import {
  filterLibraryItems,
  formatFileSize,
  formatSeconds,
  getFormatOption,
  type LibraryFilterType,
  type LibrarySortType,
} from '../utils/tatuLogic';
import { CoverArt } from './CoverArt';
import { TatuMascot } from './TatuMascot';

interface LibraryViewProps {
  items: LibraryItem[];
  outputDir: string;
  playingId: string | null;
  isPlaying: boolean;
  onPlayTrack: (item: LibraryItem) => void;
  onEditTags: (item: LibraryItem) => void;
  onCopyPath: (path: string) => void;
  onRevealInFolder: (item: LibraryItem) => void;
  onSeparateStems?: (item: LibraryItem) => void;
  onRemoveItem: (id: string) => void;
  onGoToDownload: () => void;
}

const FILTER_TABS: Array<{ id: LibraryFilterType; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'audio', label: 'Áudio' },
  { id: 'video', label: 'Vídeo' },
  { id: 'flac', label: 'FLAC' },
  { id: 'mp3', label: 'MP3 320' },
];

export function LibraryView({
  items,
  outputDir,
  playingId,
  isPlaying,
  onPlayTrack,
  onEditTags,
  onCopyPath,
  onRevealInFolder,
  onSeparateStems,
  onRemoveItem,
  onGoToDownload,
}: LibraryViewProps) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<LibraryFilterType>('all');
  const [sortBy, setSortBy] = useState<LibrarySortType>('recent');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const filtered = useMemo(
    () => filterLibraryItems(items, search, filterType, sortBy),
    [items, search, filterType, sortBy]
  );

  const totalBytes = useMemo(
    () => items.reduce((acc, item) => acc + item.sizeBytes, 0),
    [items]
  );

  return (
    <div className="animate-toca-enter space-y-6 pb-24">
      {/* Header & Toolbar */}
      <section className="toca-glass-elevated rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[color:var(--toca-ink)]">
              Biblioteca local
            </h2>
            <p className="mt-0.5 text-xs text-[color:var(--toca-muted)]">
              <span className="font-mono tabular-nums text-[color:var(--toca-ink)]">
                {items.length}
              </span>{' '}
              {items.length === 1 ? 'arquivo' : 'arquivos'}
              <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-[color:var(--toca-accent)]">
                {formatFileSize(totalBytes)}
              </span>
              <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono">{outputDir}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="toca-well flex items-center gap-1 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="Visualização em lista"
                aria-pressed={viewMode === 'list'}
                className={`rounded-lg p-1.5 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[var(--toca-accent)]/20 text-[color:var(--toca-accent)]'
                    : 'text-[color:var(--toca-muted)] hover:text-[color:var(--toca-ink)]'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Visualização em grade"
                aria-pressed={viewMode === 'grid'}
                className={`rounded-lg p-1.5 transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-[var(--toca-accent)]/20 text-[color:var(--toca-accent)]'
                    : 'text-[color:var(--toca-muted)] hover:text-[color:var(--toca-ink)]'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Search, Filter & Sort Controls */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="toca-well flex flex-1 items-center gap-2.5 rounded-xl px-3.5 py-2">
            <Search className="h-4 w-4 shrink-0 text-[color:var(--toca-muted)]" aria-hidden="true" />
            <label htmlFor="library-search" className="sr-only">
              Buscar na biblioteca por título, artista, álbum ou caminho
            </label>
            <input
              id="library-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título, artista, álbum ou caminho do arquivo..."
              className="w-full bg-transparent text-sm text-[color:var(--toca-ink)] placeholder:text-[color:var(--toca-subtle)] outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Filtrar biblioteca por formato"
              className="toca-well flex items-center gap-1 rounded-xl p-1"
            >
              {FILTER_TABS.map((tab) => {
                const active = filterType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterType(tab.id)}
                    aria-pressed={active}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--toca-accent)]/22 text-[color:var(--toca-ink)]'
                        : 'text-[color:var(--toca-muted)] hover:text-[color:var(--toca-ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <label htmlFor="library-sort" className="sr-only">
              Ordenar biblioteca
            </label>
            <select
              id="library-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as LibrarySortType)}
              className="toca-well rounded-xl px-3 py-2 text-xs font-medium text-[color:var(--toca-ink)] outline-none"
            >
              <option value="recent" className="bg-[var(--toca-header)]">
                Mais recentes
              </option>
              <option value="title" className="bg-[var(--toca-header)]">
                Título (A–Z)
              </option>
              <option value="artist" className="bg-[var(--toca-header)]">
                Artista (A–Z)
              </option>
              <option value="size" className="bg-[var(--toca-header)]">
                Maior tamanho
              </option>
            </select>
          </div>
        </div>
      </section>

      {/* Content List / Grid */}
      {filtered.length === 0 ? (
        <section className="toca-glass flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
          <TatuMascot mood="empty" size={82} title="Nenhum item encontrado" />
          <h3 className="mt-4 text-base font-semibold text-[color:var(--toca-ink)]">
            {items.length === 0
              ? 'Sua biblioteca ainda está vazia'
              : 'Nenhum arquivo corresponde ao filtro'}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-[color:var(--toca-muted)]">
            {items.length === 0
              ? 'Os downloads concluídos com capa e tags embutidas ficam salvos e organizados aqui.'
              : 'Tente limpar a busca ou selecionar outra categoria de formato.'}
          </p>
          {items.length === 0 ? (
            <button
              type="button"
              onClick={onGoToDownload}
              className="toca-btn-amber mt-5 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              Ir para Baixar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilterType('all');
              }}
              className="toca-glass-interactive mt-5 rounded-xl px-4 py-2 text-xs font-medium text-[color:var(--toca-accent)]"
            >
              Limpar filtros
            </button>
          )}
        </section>
      ) : viewMode === 'list' ? (
        <section aria-label="Lista de downloads concluídos" className="space-y-2.5" data-testid="library-list">
          {filtered.map((item) => {
            const fmt = getFormatOption(item.formatId);
            const isCurrentTrack = playingId === item.id;
            const isActivePlaying = isCurrentTrack && isPlaying;

            return (
              <article
                key={item.id}
                className={`rounded-xl p-4 transition-all ${
                  isCurrentTrack ? 'toca-glass-active' : 'toca-glass hover:border-[color:var(--toca-accent)]/25'
                }`}
              >
                <div className="flex flex-col gap-4 md:flex-row md:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <div className="relative shrink-0">
                      <CoverArt
                        src={item.coverUrl}
                        alt={item.title}
                        className="h-14 w-14"
                      />
                      <button
                        type="button"
                        onClick={() => onPlayTrack(item)}
                        aria-label={
                          isActivePlaying
                            ? `Pausar ${item.title}`
                            : `Ouvir ${item.title}`
                        }
                        className="absolute inset-0 flex items-center justify-center rounded-xl bg-[var(--toca-header)]/55 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
                      >
                        {isActivePlaying ? (
                          <Pause className="h-5 w-5 text-[color:var(--toca-accent)]" />
                        ) : (
                          <Play className="ml-0.5 h-5 w-5 text-[color:var(--toca-accent)]" />
                        )}
                      </button>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <h3
                          className={`truncate text-sm font-semibold ${
                            isCurrentTrack
                              ? 'text-[color:var(--toca-on-dark)]'
                              : 'text-[color:var(--toca-ink)]'
                          }`}
                        >
                          {item.title}
                        </h3>
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            isCurrentTrack
                              ? 'text-[color:var(--toca-gold-soft)]'
                              : 'text-[color:var(--toca-accent-2)]'
                          }`}
                        >
                          {fmt.shortLabel}
                        </span>
                      </div>

                      <p
                        className={`truncate text-xs ${
                          isCurrentTrack
                            ? 'text-[color:var(--toca-on-wine-muted)]'
                            : 'text-[color:var(--toca-muted)]'
                        }`}
                      >
                        <span>{item.artist}</span>
                        <span className="mx-1.5 opacity-60" aria-hidden="true">
                          ·
                        </span>
                        <span>{item.album}</span>
                        <span className="mx-1.5 opacity-60" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatSeconds(item.durationSec)}
                        </span>
                        <span className="mx-1.5 opacity-60" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatFileSize(item.sizeBytes)}
                        </span>
                      </p>

                      <p
                        className={`truncate font-mono text-[11px] ${
                          isCurrentTrack
                            ? 'text-[color:var(--toca-on-wine-muted)]'
                            : 'text-[color:var(--toca-muted-2)]'
                        }`}
                        title={item.filePath}
                      >
                        {item.filePath}
                      </p>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(item)}
                      aria-label={
                        isActivePlaying
                          ? `Pausar ${item.title}`
                          : `Ouvir ${item.title}`
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                        isActivePlaying
                          ? 'toca-btn-amber font-semibold'
                          : 'toca-glass-interactive text-[color:var(--toca-ink)]'
                      }`}
                    >
                      {isActivePlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          Tocando
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 text-[color:var(--toca-accent)]" />
                          Ouvir
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditTags(item)}
                      aria-label={`Editar tags de ${item.title}`}
                      className="toca-glass-interactive inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[color:var(--toca-ink)] whitespace-nowrap"
                    >
                      <Tag className="h-3.5 w-3.5 text-[color:var(--toca-accent)]" />
                      Tags
                    </button>

                    <button
                      type="button"
                      onClick={() => onCopyPath(item.filePath)}
                      aria-label={`Copiar caminho de ${item.title}`}
                      title="Copiar caminho do arquivo"
                      className="toca-glass-interactive rounded-lg p-2 text-[color:var(--toca-muted)] hover:text-[color:var(--toca-ink)]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onRevealInFolder(item)}
                      aria-label={`Abrir pasta de ${item.title}`}
                      title="Mostrar na pasta"
                      className="toca-glass-interactive rounded-lg p-2 text-[color:var(--toca-muted)] hover:text-[color:var(--toca-accent)]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>

                    {onSeparateStems && getFormatOption(item.formatId).kind === 'audio' && (
                      <button
                        type="button"
                        onClick={() => onSeparateStems(item)}
                        aria-label={`Separar stems de ${item.title}`}
                        title="Separar stems (Pro)"
                        className="toca-glass-interactive rounded-lg p-2 text-[color:var(--toca-muted)] hover:text-[color:var(--toca-accent)]"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remover ${item.title} da biblioteca`}
                      title="Remover da biblioteca"
                      className="toca-glass-interactive rounded-lg p-2 text-[color:var(--toca-muted)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section
          aria-label="Grade de downloads concluídos"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="library-grid"
        >
          {filtered.map((item) => {
            const fmt = getFormatOption(item.formatId);
            const isActivePlaying = playingId === item.id && isPlaying;

            return (
              <article
                key={item.id}
                className="toca-glass flex flex-col rounded-2xl p-4 transition-colors hover:border-[color:var(--toca-accent)]/30"
              >
                <div className="relative">
                  <CoverArt
                    src={item.coverUrl}
                    alt={item.title}
                    className="w-full"
                  />
                  <button
                    type="button"
                    onClick={() => onPlayTrack(item)}
                    aria-label={
                      isActivePlaying
                        ? `Pausar ${item.title}`
                        : `Ouvir ${item.title}`
                    }
                    className="toca-btn-amber absolute right-3 bottom-3 flex h-10 w-10 items-center justify-center rounded-full"
                  >
                    {isActivePlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4" />
                    )}
                  </button>
                </div>

                <div className="mt-3.5 flex-1 space-y-1">
                  <h3 className="truncate text-sm font-semibold text-[color:var(--toca-ink)]">
                    {item.title}
                  </h3>
                  <p className="truncate text-xs text-[color:var(--toca-muted)]">
                    {item.artist} · {item.album}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-[color:var(--toca-accent-2)]">
                    {fmt.shortLabel} · {formatSeconds(item.durationSec)} ·{' '}
                    {formatFileSize(item.sizeBytes)}
                  </p>
                  <p
                    className="truncate pt-1 font-mono text-[11px] text-[color:var(--toca-muted-2)]"
                    title={item.filePath}
                  >
                    {item.filePath}
                  </p>
                </div>

                <div className="mt-3.5 flex items-center justify-between border-t border-[color:var(--toca-border)] pt-3">
                  <button
                    type="button"
                    onClick={() => onEditTags(item)}
                    className="text-xs font-medium text-[color:var(--toca-accent)] hover:underline"
                  >
                    Editar tags
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onRevealInFolder(item)}
                      aria-label={`Abrir pasta de ${item.title}`}
                      className="rounded-lg p-1.5 text-[color:var(--toca-muted)] hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remover ${item.title} da biblioteca`}
                      className="rounded-lg p-1.5 text-[color:var(--toca-muted)] hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
