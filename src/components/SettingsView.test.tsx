import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsView } from './SettingsView';
import type { AppSettings } from '../types/tatu';

// Enable React act() environment warnings handling.
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const baseSettings: AppSettings = {
  outputDir: '~/Música/TatuMusic',
  pathTemplate: 'artist-album-title',
  maxConcurrency: 3,
  browserCookies: 'none',
  defaultFormat: 'mp3-320',
  embedThumbnail: true,
  embedMetadata: true,
  normalizeAudio: false,
  watchClipboard: false,
  telemetryOptIn: false,
  notifyOnComplete: true,
  ytDlpVersion: '2026.01.01',
  ytDlpLatestVersion: '2026.01.01',
  ffmpegVersion: '7.0',
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

function renderSettings(overrides: Partial<Parameters<typeof SettingsView>[0]> = {}) {
  const props = {
    settings: baseSettings,
    onUpdateSettings: vi.fn(),
    onUpdateYtDlp: vi.fn(),
    isUpdatingYtDlp: false,
    updateProgress: 0,
    onVerifyFfmpeg: vi.fn(),
    licenseStatus: { valid: false, edition: 'core', message: 'Edição Core.' },
    onActivateLicense: vi.fn().mockResolvedValue(undefined),
    appUpdate: null,
    onCheckAppUpdate: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  act(() => {
    root.render(<SettingsView {...props} />);
  });
  return props;
}

describe('SettingsView', () => {
  it('renders core sections and license status', () => {
    renderSettings();
    expect(container.textContent).toContain('Pasta de destino e organização');
    expect(container.textContent).toContain('Licença Pro');
    expect(container.textContent).toContain('Edição Core.');
    expect(container.textContent).toContain('Atualização do aplicativo');
  });

  it('activates a license key when submitted', async () => {
    const props = renderSettings();
    const input = container.querySelector('input[placeholder="TM-XXXX-XXXX-XXXX"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'TM-TEST-1234');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const btn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ativar licença')
    )!;
    expect(btn.disabled).toBe(false);

    await act(async () => {
      btn.click();
    });

    expect(props.onActivateLicense).toHaveBeenCalledWith('TM-TEST-1234');
  });

  it('sends path template and post-processing changes to the backend handler', async () => {
    const props = renderSettings();
    const templateBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Artista - Título')
    )!;
    await act(async () => {
      templateBtn.click();
    });
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ pathTemplate: 'artist-title' });

    const normalizeSwitch = container.querySelector('button[aria-label="Normalizar volume (EBU R128 / -14 LUFS)"]') as HTMLButtonElement;
    expect(normalizeSwitch).not.toBeNull();
    await act(async () => {
      normalizeSwitch.click();
    });
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ normalizeAudio: true });
  });

  it('shows available app update and triggers check button', async () => {
    const props = renderSettings({
      appUpdate: {
        version: '0.2.0',
        url: 'https://updates.tatumusic.app/0.2.0',
        notes: 'Melhorias de velocidade',
        signature: 'sig',
      },
    });

    expect(container.textContent).toContain('Versão disponível: 0.2.0');
    expect(container.textContent).toContain('Melhorias de velocidade');
    const link = container.querySelector('a[href="https://updates.tatumusic.app/0.2.0"]');
    expect(link).not.toBeNull();

    const checkBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Verificar atualização')
    )!;
    await act(async () => {
      checkBtn.click();
    });
    expect(props.onCheckAppUpdate).toHaveBeenCalledTimes(1);
  });
});
