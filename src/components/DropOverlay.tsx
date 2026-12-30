import { Link2 } from 'lucide-react';
import { TatuMascot } from './TatuMascot';

interface DropOverlayProps {
  visible: boolean;
}

export function DropOverlay({ visible }: DropOverlayProps) {
  if (!visible) return null;

  return (
    <div
      aria-live="assertive"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--toca-header)]/78 backdrop-blur-xl"
    >
      <div className="toca-glass-elevated animate-toca-enter flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-[color:var(--toca-accent)]/65 px-10 py-10 text-center">
        <TatuMascot mood="downloading" size={92} title="Tatu pronto para receber link" />
        <div className="mt-4 flex items-center gap-2 text-[color:var(--toca-accent)]">
          <Link2 className="h-5 w-5" />
          <span className="text-sm font-semibold">Solte o link na toca</span>
        </div>
        <p className="mt-2 text-sm text-[color:var(--toca-muted)]">
          YouTube, YouTube Music, SoundCloud ou playlist serão carregados automaticamente para prévia.
        </p>
      </div>
    </div>
  );
}
