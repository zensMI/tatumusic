import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types/tatu';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-[68px] right-5 z-50 flex w-full max-w-sm flex-col gap-2.5"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'danger'
              ? AlertTriangle
              : Info;
        const iconClass =
          toast.tone === 'success'
            ? 'text-emerald-400'
            : toast.tone === 'danger'
              ? 'text-red-400'
              : 'text-[color:var(--toca-accent)]';

        return (
          <div
            key={toast.id}
            className="toca-glass-elevated animate-toca-enter pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[color:var(--toca-ink)]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[color:var(--toca-muted)]">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Fechar notificação"
              className="rounded-lg p-1 text-[color:var(--toca-muted)] transition-colors hover:bg-[var(--toca-ink)]/10 hover:text-[color:var(--toca-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
