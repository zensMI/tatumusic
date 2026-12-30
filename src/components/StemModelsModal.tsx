import { useEffect, useState } from 'react';
import { Download, HardDrive, Scissors, Trash2, X } from 'lucide-react';
import { api, RuntimeStatus, StemDiskUsage } from '../lib/ipc';
import { formatFileSize } from '../utils/tatuLogic';

interface StemModel {
  id: string;
  name: string;
  mode: string;
  provider: string;
  stems: string[];
  size_bytes: number;
  min_ram_mb: number;
  tier: string;
  default: boolean;
  installed: boolean;
  model_path: string;
}

interface StemModelsModalProps {
  itemTitle: string;
  onClose: () => void;
  onSeparate: (modelId: string) => Promise<void>;
  addToast: (title: string, description?: string, tone?: 'amber' | 'success' | 'danger' | 'neutral') => void;
}

export function StemModelsModal({ itemTitle, onClose, onSeparate, addToast }: StemModelsModalProps) {
  const [models, setModels] = useState<StemModel[]>([]);
  const [engine, setEngine] = useState<RuntimeStatus | null>(null);
  const [usage, setUsage] = useState<StemDiskUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [engineBusy, setEngineBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [res, st, du] = await Promise.all([
        api.listStemModels(),
        api.stemEngineStatus().catch(() => null),
        api.stemEngineDiskUsage().catch(() => null),
      ]);
      setModels(res.models);
      setEngine(st);
      setUsage(du);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleInstallEngine = async () => {
    setEngineBusy(true);
    try {
      await api.stemEngineInstallVenv();
      addToast('Motor pronto', 'Ambiente isolado Demucs configurado.', 'success');
      await load();
    } catch (e) {
      addToast('Falha ao preparar motor', String(e), 'danger');
    } finally {
      setEngineBusy(false);
    }
  };

  const handleUninstallEngine = async () => {
    setEngineBusy(true);
    try {
      await api.stemEngineUninstall();
      addToast('Motor removido', 'Ambiente isolado desinstalado.', 'neutral');
      await load();
    } catch (e) {
      addToast('Falha ao remover motor', String(e), 'danger');
    } finally {
      setEngineBusy(false);
    }
  };

  const handleClearCache = async () => {
    setEngineBusy(true);
    try {
      await api.stemClearCache();
      addToast('Cache limpo', 'Saídas de stems removidas.', 'neutral');
      await load();
    } catch (e) {
      addToast('Falha ao limpar cache', String(e), 'danger');
    } finally {
      setEngineBusy(false);
    }
  };

  const handleDownload = async (model: StemModel) => {
    setBusyId(model.id);
    try {
      await api.installStemModel(model.id, '', undefined);
      addToast('Modelo instalado', model.name, 'success');
      await load();
    } catch (e) {
      addToast('Falha ao baixar modelo', String(e), 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeparate = async (model: StemModel) => {
    setBusyId(model.id);
    try {
      await onSeparate(model.id);
      onClose();
    } catch (e) {
      addToast('Separar stems', String(e), 'danger');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--toca-ink)]/55 p-4 backdrop-blur-[2px]">
      <div className="paper-card-white w-full max-w-lg rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Scissors className="h-4 w-4 text-[color:var(--toca-wine-accent)]" />
            <h2 className="text-sm font-semibold text-[color:var(--toca-ink)]">Separar stems</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-[color:var(--toca-ink)]/70 hover:text-[color:var(--toca-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 truncate text-xs text-[color:var(--toca-ink)]/70">{itemTitle}</p>

        {engine && (
          <div className="paper-card-blue mt-4 rounded-xl p-3 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-white">
                  Motor offline (Demucs): {engine.installed ? `Pronto (${engine.device})` : 'Não instalado'}
                </p>
                {usage && (
                  <p className="text-[11px] text-white/75">
                    Disco: {formatFileSize(usage.total_bytes)} (motor {formatFileSize(usage.engine_bytes)} · modelos {formatFileSize(usage.models_bytes)} · cache {formatFileSize(usage.cache_bytes)})
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!engine.installed ? (
                  <button
                    type="button"
                    disabled={engineBusy}
                    onClick={() => void handleInstallEngine()}
                    className="toca-btn-amber inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {engineBusy ? 'Instalando...' : 'Preparar Motor'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={engineBusy}
                      onClick={() => void handleClearCache()}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-[11px] text-white hover:bg-white/20 disabled:opacity-40"
                    >
                      Limpar cache
                    </button>
                    <button
                      type="button"
                      disabled={engineBusy}
                      onClick={() => void handleUninstallEngine()}
                      aria-label="Desinstalar motor"
                      className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-[11px] text-[color:var(--toca-gold-soft)] hover:bg-white/20 disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <p className="mt-4 text-xs text-[color:var(--toca-ink)]/70">Carregando modelos...</p>
        ) : error ? (
          <p className="mt-4 text-xs text-[color:var(--toca-wine-accent)]">{error}</p>
        ) : (
          <div className="mt-4 space-y-2">
            {models.map((m) => (
              <div
                key={m.id}
                className="toca-well flex items-center justify-between gap-3 rounded-xl p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[color:var(--toca-ink)]">{m.name}</p>
                  <p className="text-[11px] text-[color:var(--toca-ink)]/65">
                    {m.stems.join(', ')}
                    {m.mode === 'cloud' ? ' · Online' : ` · ${formatFileSize(m.size_bytes)}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {m.mode === 'local' && m.provider === 'onnx' && !m.installed && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void handleDownload(m)}
                      className="toca-glass-interactive inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[color:var(--toca-ink)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[color:var(--toca-wine-accent)]" />
                      Baixar
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      busyId !== null ||
                      (m.mode === 'local' && m.provider === 'onnx' && !m.installed) ||
                      (m.provider === 'demucs-local' && !engine?.installed)
                    }
                    onClick={() => void handleSeparate(m)}
                    className="toca-btn-amber inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    {busyId === m.id ? '...' : 'Separar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
