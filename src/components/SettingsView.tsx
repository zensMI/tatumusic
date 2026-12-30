import { useState } from 'react';
import {
  CheckCircle2,
  Cookie,
  FolderOpen,
  Layers,
  RefreshCw,
  Sliders,
  Sparkles,
} from 'lucide-react';
import type {
  AppSettings,
  BrowserCookieSource,
  PathTemplateId,
} from '../types/tatu';
import { FORMAT_OPTIONS, buildOutputPath } from '../utils/tatuLogic';
import { TatuMascot } from './TatuMascot';
import { isPro } from '../pro';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateYtDlp: () => void;
  isUpdatingYtDlp: boolean;
  updateProgress: number;
  onVerifyFfmpeg: () => void;
  licenseStatus: { valid: boolean; edition: string; message: string } | null;
  onActivateLicense: (key: string) => Promise<void>;
  appUpdate: { version: string; url: string; notes: string; signature: string } | null;
  onCheckAppUpdate: () => Promise<void>;
}

const FOLDER_PRESETS = [
  '~/Música/TatuMusic',
  '~/Downloads/TatuMusic',
  '~/Audio/Biblioteca',
];

const PATH_TEMPLATES: Array<{ id: PathTemplateId; label: string; sample: string }> = [
  {
    id: 'artist-album-title',
    label: 'Artista / Álbum / Título',
    sample: 'Organização clássica por pastas de artista e disco',
  },
  {
    id: 'artist-title',
    label: 'Artista - Título',
    sample: 'Todos os arquivos juntos na pasta principal',
  },
  {
    id: 'flat-title',
    label: 'Somente Título',
    sample: 'Nomes curtos direto na pasta de destino',
  },
];

const BROWSER_OPTIONS: Array<{ id: BrowserCookieSource; label: string }> = [
  { id: 'none', label: 'Nenhum' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'chrome', label: 'Google Chrome' },
  { id: 'brave', label: 'Brave' },
  { id: 'edge', label: 'Microsoft Edge' },
  { id: 'safari', label: 'Safari' },
];

export function SettingsView({
  settings,
  onUpdateSettings,
  onUpdateYtDlp,
  isUpdatingYtDlp,
  updateProgress,
  onVerifyFfmpeg,
  licenseStatus,
  onActivateLicense,
  appUpdate,
  onCheckAppUpdate,
}: SettingsViewProps) {
  const [dirInput, setDirInput] = useState(settings.outputDir);
  const [licenseKey, setLicenseKey] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

  const previewPath = buildOutputPath(
    dirInput || '~/Música/TatuMusic',
    settings.pathTemplate,
    {
      title: 'Título da Música',
      artist: 'Artista',
      album: 'Álbum',
    },
    settings.defaultFormat
  );

  const isUpToDate = settings.ytDlpVersion === settings.ytDlpLatestVersion;

  return (
    <div className="animate-toca-enter space-y-6 pb-20">
      {/* Pasta de destino */}
      <section className="toca-glass-elevated rounded-2xl p-6">
        <div className="flex items-center gap-2.5">
          <FolderOpen className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">
            Pasta de destino e organização
          </h2>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="settings-output-dir"
              className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]"
            >
              Diretório padrão de downloads
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="settings-output-dir"
                type="text"
                value={dirInput}
                onChange={(e) => {
                  setDirInput(e.target.value);
                  onUpdateSettings({ outputDir: e.target.value || '~/Música/TatuMusic' });
                }}
                className="toca-well flex-1 rounded-xl px-3.5 py-2.5 font-mono text-sm text-[color:var(--toca-ink)] outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {FOLDER_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDirInput(preset);
                      onUpdateSettings({ outputDir: preset });
                    }}
                    className={`rounded-lg px-3 py-2 font-mono text-xs transition-colors whitespace-nowrap ${
                      settings.outputDir === preset
                        ? 'toca-glass-active text-[color:var(--toca-on-dark)]'
                        : 'toca-glass-interactive text-[color:var(--toca-muted)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-[color:var(--toca-muted)]">
              Estrutura de subpastas e nomes
            </span>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {PATH_TEMPLATES.map((tpl) => {
                const active = settings.pathTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onUpdateSettings({ pathTemplate: tpl.id })}
                    aria-pressed={active}
                    className={`rounded-xl p-3.5 text-left transition-all ${
                      active ? 'toca-glass-active' : 'toca-glass-interactive'
                    }`}
                  >
                    <p
                      className={`text-sm font-semibold ${
                        active ? 'text-[color:var(--toca-on-dark)]' : 'text-[color:var(--toca-ink-strong)]'
                      }`}
                    >
                      {tpl.label}
                    </p>
                    <p
                      className={`mt-1 text-xs ${
                        active ? 'text-[color:var(--toca-on-dark)]/82' : 'text-[color:var(--toca-muted)]'
                      }`}
                    >
                      {tpl.sample}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="toca-well rounded-xl px-3.5 py-2.5">
            <span className="text-[11px] font-medium text-[color:var(--toca-muted-2)]">
              Prévia do caminho salvo:
            </span>
            <p className="mt-0.5 truncate font-mono text-xs text-[color:var(--toca-accent)]">
              {previewPath}
            </p>
          </div>
        </div>
      </section>

      {/* Concorrência, Cookies e Preset Padrão */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="toca-glass rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Layers className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">
              Concorrência e formato padrão
            </h2>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="settings-concurrency"
                className="text-xs font-medium text-[color:var(--toca-muted)]"
              >
                Concorrência máxima na fila
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--toca-accent)]">
                {settings.maxConcurrency}{' '}
                {settings.maxConcurrency === 1 ? 'download' : 'downloads'}
              </span>
            </div>

            <input
              id="settings-concurrency"
              type="range"
              min={1}
              max={6}
              step={1}
              value={settings.maxConcurrency}
              onChange={(e) =>
                onUpdateSettings({ maxConcurrency: Number(e.target.value) })
              }
              className="toca-range w-full"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[11px] tabular-nums text-[color:var(--toca-subtle)]">
              <span>1 (Suave)</span>
              <span>3 (Equilibrado)</span>
              <span>6 (Máximo)</span>
            </div>
          </div>

          <div className="border-t border-[color:var(--toca-border)] pt-4">
            <label
              htmlFor="settings-default-format"
              className="mb-1.5 block text-xs font-medium text-[color:var(--toca-muted)]"
            >
              Preset padrão ao abrir a aba Baixar
            </label>
            <select
              id="settings-default-format"
              value={settings.defaultFormat}
              onChange={(e) =>
                onUpdateSettings({
                  defaultFormat: e.target.value as AppSettings['defaultFormat'],
                })
              }
              className="toca-well w-full rounded-xl px-3.5 py-2.5 text-sm text-[color:var(--toca-ink)] outline-none"
            >
              {FORMAT_OPTIONS.map((fmt) => (
                <option key={fmt.id} value={fmt.id} className="bg-[var(--toca-header)]">
                  {fmt.label} — {fmt.codecLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Cookies do Navegador & Pós-processamento */}
        <div className="toca-glass rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Cookie className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">
              Cookies do navegador
            </h2>
          </div>

          <div>
            <p className="mb-3 text-xs text-[color:var(--toca-muted)]">
              Importe cookies locais (<span className="font-mono">--cookies-from-browser</span>) para acessar playlists privadas, qualidade Premium ou vídeos com restrição de idade.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BROWSER_OPTIONS.map((browser) => {
                const active = settings.browserCookies === browser.id;
                return (
                  <button
                    key={browser.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ browserCookies: browser.id })}
                    className={`rounded-xl px-3 py-2 text-xs font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'toca-glass-active text-[color:var(--toca-on-dark)]'
                        : 'toca-glass-interactive text-[color:var(--toca-muted)]'
                    }`}
                  >
                    {browser.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[color:var(--toca-border)] pt-4 space-y-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[color:var(--toca-accent)]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[color:var(--toca-ink)]">
                Pós-processamento e área de transferência
              </h3>
            </div>

            {(
              [
                {
                  key: 'embedThumbnail',
                  label: 'Embutir capa quadrada automaticamente',
                  desc: 'Recorta e insere a miniatura no arquivo de áudio/vídeo',
                },
                {
                  key: 'embedMetadata',
                  label: 'Embutir metadados (título, artista, álbum)',
                  desc: 'Grava tags ID3v2.4, Vorbis Comments ou átomos MP4',
                },
                {
                  key: 'normalizeAudio',
                  label: 'Normalizar volume (EBU R128 / -14 LUFS)',
                  desc: 'Aplica filtro loudnorm via ffmpeg ao converter áudio',
                },
                {
                  key: 'watchClipboard',
                  label: 'Detectar links copiados na área de transferência',
                  desc: 'Exibe sugestão rápida ao copiar URLs de música ou vídeo',
                },
              ] as const
            ).map((opt) => {
              const checked = settings[opt.key];
              return (
                <div
                  key={opt.key}
                  className="flex items-center justify-between gap-4 py-1"
                >
                  <div>
                    <p className="text-sm font-medium text-[color:var(--toca-ink)]">{opt.label}</p>
                    <p className="text-xs text-[color:var(--toca-muted-2)]">{opt.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={opt.label}
                    onClick={() => onUpdateSettings({ [opt.key]: !checked })}
                    className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                      checked
                        ? 'border-[color:var(--toca-accent)]/70 bg-[var(--toca-accent)]/30'
                        : 'border-[color:var(--toca-border)] bg-[var(--toca-header)]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full transition-transform ${
                        checked
                          ? 'translate-x-5.5 bg-[var(--toca-accent)]'
                          : 'translate-x-1 bg-[var(--toca-muted-2)]'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Motor yt-dlp & ffmpeg */}
      <section className="toca-glass-elevated rounded-2xl p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <TatuMascot
              mood={isUpdatingYtDlp ? 'updating' : 'idle'}
              size={64}
              title="Status do motor yt-dlp"
            />
            <div>
              <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">
                Motor yt-dlp e ffmpeg
              </h2>
              <p className="mt-1 font-mono text-xs tabular-nums text-[color:var(--toca-muted)]">
                yt-dlp {settings.ytDlpVersion}
                <span className="mx-1.5 text-[color:var(--toca-subtle)]" aria-hidden="true">
                  ·
                </span>
                ffmpeg {settings.ffmpegVersion}
              </p>
              <p className="mt-1 text-xs text-[color:var(--toca-muted-2)]">
                {isUpToDate
                  ? 'Seu binário yt-dlp está atualizado com os extratores mais recentes.'
                  : `Nova versão ${settings.ytDlpLatestVersion} disponível com correções de extração do YouTube.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onVerifyFfmpeg}
              className="toca-glass-interactive inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium text-[color:var(--toca-ink)] whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Verificar ffmpeg
            </button>

            <button
              type="button"
              disabled={isUpdatingYtDlp}
              onClick={onUpdateYtDlp}
              className="toca-btn-amber inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap"
            >
              <RefreshCw
                className={`h-4 w-4 ${isUpdatingYtDlp ? 'animate-spin' : ''}`}
              />
              {isUpdatingYtDlp
                ? 'Atualizando yt-dlp...'
                : isUpToDate
                  ? 'Reverificar yt-dlp'
                  : 'Atualizar yt-dlp'}
            </button>
          </div>
        </div>

        {isUpdatingYtDlp && (
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[color:var(--toca-accent)]">
              <span>Baixando pacote yt-dlp {settings.ytDlpLatestVersion}...</span>
              <span>{updateProgress}%</span>
            </div>
            <div className="toca-well h-2 overflow-hidden rounded-full">
              <div
                className="toca-liquid-bar h-full rounded-full transition-transform duration-200"
                style={{
                  width: '100%',
                  transformOrigin: 'left center',
                  transform: `scaleX(${Math.max(0.04, updateProgress / 100)})`,
                }}
              />
            </div>
          </div>
        )}

        {isUpToDate && !isUpdatingYtDlp && (
          <div className="mt-4 flex items-center gap-2 text-xs text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Binário verificado e pronto para extração em alta velocidade.
            </span>
          </div>
        )}
      </section>

      {/* Telemetria (Pro) */}
      {isPro && (
        <section className="toca-glass-elevated rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">Telemetria (Pro)</h2>
          <p className="text-xs text-[color:var(--toca-muted)]">
            Opt-in, anônima, desligada por padrão. Ajuda a melhorar o produto.
          </p>
          <div className="flex items-center justify-between gap-4 py-1">
            <p className="text-sm font-medium text-[color:var(--toca-ink)]">Enviar métricas de uso</p>
            <button
              type="button"
              role="switch"
              aria-checked={settings.telemetryOptIn}
              aria-label="Enviar métricas de uso"
              onClick={() => onUpdateSettings({ telemetryOptIn: !settings.telemetryOptIn })}
              className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                settings.telemetryOptIn
                  ? 'border-[color:var(--toca-accent)]/70 bg-[var(--toca-accent)]/30'
                  : 'border-[color:var(--toca-border)] bg-[var(--toca-header)]'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full transition-transform ${
                  settings.telemetryOptIn
                    ? 'translate-x-5.5 bg-[var(--toca-accent)]'
                    : 'translate-x-1 bg-[var(--toca-muted-2)]'
                }`}
              />
            </button>
          </div>
        </section>
      )}

      {/* Licença Pro */}
      <section className="toca-glass-elevated rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">Licença Pro</h2>
        <p className="text-xs text-[color:var(--toca-muted)]">
          {licenseStatus?.message ?? 'Edição Core.'}
        </p>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={licenseKey}
            onChange={(e) => setLicenseKey(e.target.value)}
            placeholder="TM-XXXX-XXXX-XXXX"
            className="toca-well flex-1 rounded-xl px-3.5 py-2.5 font-mono text-sm text-[color:var(--toca-ink)] outline-none"
          />
          <button
            type="button"
            disabled={isActivating || !licenseKey.trim()}
            onClick={async () => {
              setIsActivating(true);
              try {
                await onActivateLicense(licenseKey.trim());
                setLicenseKey('');
              } finally {
                setIsActivating(false);
              }
            }}
            className="toca-btn-amber inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap"
          >
            {isActivating ? 'Ativando...' : 'Ativar licença'}
          </button>
        </div>
        {licenseStatus?.valid && (
          <p className="text-xs text-emerald-400">Edição Pro ativa.</p>
        )}
      </section>

      {/* Atualização do app */}
      <section className="toca-glass-elevated rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[color:var(--toca-ink)]">Atualização do aplicativo</h2>
        <button
          type="button"
          disabled={isCheckingUpdate}
          onClick={async () => {
            setIsCheckingUpdate(true);
            try {
              await onCheckAppUpdate();
            } finally {
              setIsCheckingUpdate(false);
            }
          }}
          className="toca-glass-interactive inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium text-[color:var(--toca-ink)] whitespace-nowrap"
        >
          {isCheckingUpdate ? 'Verificando...' : 'Verificar atualização'}
        </button>
        {appUpdate && (
          <div className="text-xs text-[color:var(--toca-muted)] space-y-1">
            <p>Versão disponível: {appUpdate.version}</p>
            {appUpdate.url && /^https?:\/\//i.test(appUpdate.url) && (
              <a href={appUpdate.url} target="_blank" rel="noreferrer" className="text-[color:var(--toca-accent)] underline">
                Baixar atualização
              </a>
            )}
            {appUpdate.notes && <p>{appUpdate.notes}</p>}
          </div>
        )}
      </section>
    </div>
  );
}
