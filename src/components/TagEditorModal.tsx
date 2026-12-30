import { useEffect, useState } from 'react';
import { X, Save, Tag } from 'lucide-react';
import type { MediaMetadata } from '../types/tatu';
import { CoverArt } from './CoverArt';

interface TagEditorModalProps {
  open: boolean;
  coverUrl: string;
  initialMetadata: MediaMetadata;
  onClose: () => void;
  onSave: (updated: MediaMetadata) => void;
}

export function TagEditorModal({
  open,
  coverUrl,
  initialMetadata,
  onClose,
  onSave,
}: TagEditorModalProps) {
  const [draft, setDraft] = useState<MediaMetadata>(initialMetadata);

  useEffect(() => {
    setDraft(initialMetadata);
  }, [initialMetadata, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    onSave({
      ...draft,
      title: draft.title.trim(),
      artist: draft.artist.trim() || 'Artista desconhecido',
      album: draft.album.trim() || 'Singles',
      year: draft.year.trim() || '2026',
      genre: draft.genre.trim() || 'Música',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d0a08]/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tag-editor-heading"
        className="toca-glass-elevated animate-toca-enter w-full max-w-lg rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[color:var(--toca-border)] pb-4">
          <div className="flex items-center gap-2.5">
            <Tag className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
            <h2 id="tag-editor-heading" className="text-base font-semibold text-[color:var(--toca-ink)]">
              Editar Metadados e Tags Embutidas
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar editor de tags"
            className="rounded-lg p-1.5 text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="flex items-center gap-4">
            <CoverArt src={coverUrl} alt={draft.title} className="h-20 w-20 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[color:var(--toca-ink)]">Capa embutida (ID3v2 / Vorbis)</p>
              <p className="mt-1 text-xs text-[color:var(--toca-muted)]">
                As alterações abaixo serão gravadas diretamente nos metadados do arquivo via ffmpeg.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="tag-title" className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]">
                Título da faixa
              </label>
              <input
                id="tag-title"
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="toca-well w-full rounded-lg px-3.5 py-2.5 text-sm text-[color:var(--toca-ink)] outline-none"
              />
            </div>

            <div>
              <label htmlFor="tag-artist" className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]">
                Artista
              </label>
              <input
                id="tag-artist"
                type="text"
                value={draft.artist}
                onChange={(e) => setDraft({ ...draft, artist: e.target.value })}
                className="toca-well w-full rounded-lg px-3.5 py-2.5 text-sm text-[color:var(--toca-ink)] outline-none"
              />
            </div>

            <div>
              <label htmlFor="tag-album" className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]">
                Álbum
              </label>
              <input
                id="tag-album"
                type="text"
                value={draft.album}
                onChange={(e) => setDraft({ ...draft, album: e.target.value })}
                className="toca-well w-full rounded-lg px-3.5 py-2.5 text-sm text-[color:var(--toca-ink)] outline-none"
              />
            </div>

            <div>
              <label htmlFor="tag-genre" className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]">
                Gênero
              </label>
              <input
                id="tag-genre"
                type="text"
                value={draft.genre}
                onChange={(e) => setDraft({ ...draft, genre: e.target.value })}
                className="toca-well w-full rounded-lg px-3.5 py-2.5 text-sm text-[color:var(--toca-ink)] outline-none"
              />
            </div>

            <div>
              <label htmlFor="tag-year" className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]">
                Ano
              </label>
              <input
                id="tag-year"
                type="text"
                value={draft.year}
                onChange={(e) => setDraft({ ...draft, year: e.target.value })}
                className="toca-well w-full rounded-lg px-3.5 py-2.5 font-mono text-sm tabular-nums text-[color:var(--toca-ink)] outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[color:var(--toca-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="toca-glass-interactive rounded-lg px-4 py-2 text-sm font-medium text-[color:var(--toca-ink)] whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="toca-btn-amber inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              Salvar tags
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
