import { convertFileSrc } from '@tauri-apps/api/core';

// Real offline playback for downloaded files via an HTMLAudioElement.
class TatuAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private currentUrl = '';
  private volume = 0.45;
  private endedHandler: (() => void) | null = null;

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      this.audio.addEventListener('ended', () => {
        if (this.endedHandler) this.endedHandler();
      });
    }
    return this.audio;
  }

  private toUrl(path: string): string {
    if (!path) return '';
    if (/^(https?:|asset:|data:|blob:)/i.test(path)) return path;
    try {
      return convertFileSrc(path);
    } catch {
      return path;
    }
  }

  private async playCurrent(): Promise<boolean> {
    const a = this.ensureAudio();
    try {
      await a.play();
      return true;
    } catch {
      return false;
    }
  }

  /** Load a local file (or URL) and play from the given second. */
  async playFile(path: string, startSec = 0): Promise<boolean> {
    const a = this.ensureAudio();
    const url = this.toUrl(path);
    if (this.currentUrl !== url) {
      this.currentUrl = url;
      a.src = url;
      a.load();
    }
    a.volume = this.volume;
    if (startSec > 0 && Number.isFinite(startSec)) {
      try {
        a.currentTime = startSec;
      } catch {
        // metadata may not be ready yet
      }
    }
    return this.playCurrent();
  }

  async resume(): Promise<boolean> {
    return this.playCurrent();
  }

  pause() {
    this.audio?.pause();
  }

  stop() {
    if (this.audio) {
      this.audio.pause();
      try {
        this.audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  seek(sec: number) {
    if (!this.audio) return;
    try {
      this.audio.currentTime = Math.max(0, sec);
    } catch {
      // ignore
    }
  }

  setVolume(nextVol: number) {
    this.volume = Math.max(0, Math.min(1, nextVol));
    if (this.audio) this.audio.volume = this.volume;
  }

  getCurrentTime(): number {
    return this.audio?.currentTime ?? 0;
  }

  getDuration(): number {
    const d = this.audio?.duration ?? 0;
    return Number.isFinite(d) && d > 0 ? d : 0;
  }

  isPlaying(): boolean {
    return this.audio ? !this.audio.paused && !this.audio.ended : false;
  }

  onEnded(handler: (() => void) | null) {
    this.endedHandler = handler;
  }
}

export const tatuAudioEngine = new TatuAudioEngine();
