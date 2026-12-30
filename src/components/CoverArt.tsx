import { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface CoverArtProps {
  src: string;
  alt: string;
  aspect?: 'square' | 'video';
  className?: string;
}

export function CoverArt({
  src,
  alt,
  aspect = 'square',
  className = '',
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-[color:var(--toca-ink)]/12 bg-[var(--toca-well-bg)] ${
        aspect === 'video' ? 'aspect-video' : 'aspect-square'
      } ${className}`}
    >
      {!failed && src ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#3b291e] via-[#2a211c] to-[var(--toca-header)] p-3 text-center">
          <Disc3 className="h-8 w-8 text-[color:var(--toca-accent)]/70" />
          <span className="mt-1.5 line-clamp-1 text-[11px] text-[color:var(--toca-muted)]">{alt}</span>
        </div>
      )}
      {/* Subtle Liquid Glass Top Specular Rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_1px_0_rgba(245,230,211,0.25)]"
      />
    </div>
  );
}
