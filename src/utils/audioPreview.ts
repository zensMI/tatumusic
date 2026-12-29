// Lightweight Web Audio API warm acoustic chord previewer for Library playback
class TatuAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stepTimer: number | null = null;
  private isPlaying = false;
  private baseFreq = 220;
  private step = 0;
  private volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.22;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playWarmChord(rootHz: number) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    // Warm maj7 / add9 acoustic progression
    const ratios = [1, 1.25, 1.5, 1.875];
    ratios.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(rootHz * ratio, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1150, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.18 / (idx + 1), now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);

      osc.start(now + idx * 0.035);
      osc.stop(now + 1.55);
    });
  }

  start(seedPitch = 220) {
    this.stop();
    this.baseFreq = seedPitch;
    this.isPlaying = true;
    this.step = 0;

    const progression = [1, 0.8909, 1.1225, 0.7492];
    const trigger = () => {
      if (!this.isPlaying) return;
      const mult = progression[this.step % progression.length];
      this.playWarmChord(this.baseFreq * mult);
      this.step += 1;
    };

    trigger();
    this.stepTimer = window.setInterval(trigger, 1600);
  }

  pause() {
    this.isPlaying = false;
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  stop() {
    this.pause();
    this.step = 0;
  }

  setVolume(nextVol: number) {
    this.volume = Math.max(0, Math.min(1, nextVol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.22, this.ctx.currentTime, 0.05);
    }
  }
}

export const tatuAudioEngine = new TatuAudioEngine();
