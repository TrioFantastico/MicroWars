import { pitchRatio, SoundLimiter } from './limiter';
import { loadMuted, safeStorage, saveMuted } from './preference';
import { RECIPES, recipeDurationMs, type Layer, type SoundId } from './recipes';

/** Ana ses seviyesi. */
const MASTER_GAIN = 0.6;
/** Zarfın yükselişi ve sıfıra inişin alt sınırı (exponential ramp 0'a inemez). */
const ATTACK_S = 0.005;
const SILENT = 0.0001;
/** Gürültü tamponunun süresi (s); tüm gürültü katmanları bunu paylaşır. */
const NOISE_SECONDS = 1;
const MIN_FREQ = 20;
/** Tarayıcı kuralı: bağlam ancak bir kullanıcı hareketinde açılabilir. */
const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'keydown'] as const;

type AudioCtor = typeof AudioContext;

/**
 * Tek ses yöneticisi. Sesler WebAudio ile kodda üretilir. İlk dokunuşa kadar sessizdir;
 * WebAudio yoksa ya da hata verirse oyun sessizce devam eder (play hiçbir zaman atmaz).
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private disabled = false;
  private muted = false;
  private readonly limiter = new SoundLimiter<SoundId>((id) => RECIPES[id].limit);
  private readonly listeners = new Set<(muted: boolean) => void>();
  private readonly unlockHandler = () => this.unlock();

  init(): void {
    this.muted = loadMuted(safeStorage());
    if (typeof window === 'undefined') return;
    for (const type of UNLOCK_EVENTS)
      window.addEventListener(type, this.unlockHandler, { capture: true });
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Aç/kapa; tercih kaydedilir. Yeni durumu döner. */
  toggleMuted(): boolean {
    this.muted = !this.muted;
    saveMuted(safeStorage(), this.muted);
    if (this.master && this.ctx) this.master.gain.setValueAtTime(this.gain(), this.ctx.currentTime);
    for (const l of this.listeners) l(this.muted);
    return this.muted;
  }

  onMutedChange(listener: (muted: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  play(id: SoundId): void {
    const ctx = this.ctx;
    if (this.muted || this.disabled || !ctx || !this.master || ctx.state !== 'running') return;
    const recipe = RECIPES[id];
    if (!this.limiter.allow(id, performance.now(), recipeDurationMs(recipe))) return;
    try {
      const ratio = pitchRatio(Math.random(), recipe.pitchCents);
      for (const layer of recipe.layers) this.playLayer(ctx, this.master, layer, ratio);
    } catch (error) {
      console.warn('ses çalınamadı', error);
    }
  }

  private gain(): number {
    return this.muted ? 0 : MASTER_GAIN;
  }

  private unlock(): void {
    if (this.disabled) return;
    try {
      if (!this.ctx) {
        const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
        const Ctor: AudioCtor | undefined = w.AudioContext ?? w.webkitAudioContext;
        if (!Ctor) {
          this.disable();
          return;
        }
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.gain();
        this.master.connect(this.ctx.destination);
        this.noise = this.makeNoise(this.ctx);
      }
      const ctx = this.ctx;
      if (ctx.state === 'running') {
        this.removeUnlock();
        return;
      }
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') this.removeUnlock();
        })
        .catch(() => undefined);
    } catch (error) {
      console.warn('ses açılamadı', error);
      this.disable();
    }
  }

  private disable(): void {
    this.disabled = true;
    this.removeUnlock();
  }

  private removeUnlock(): void {
    for (const type of UNLOCK_EVENTS)
      window.removeEventListener(type, this.unlockHandler, { capture: true });
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private playLayer(ctx: AudioContext, out: AudioNode, layer: Layer, ratio: number): void {
    const start = ctx.currentTime + (layer.delayMs ?? 0) / 1000;
    const end = start + layer.ms / 1000;
    const from = Math.max(MIN_FREQ, layer.from * ratio);
    const to = Math.max(MIN_FREQ, layer.to * ratio);

    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENT, start);
    env.gain.exponentialRampToValueAtTime(layer.gain, start + ATTACK_S);
    env.gain.exponentialRampToValueAtTime(SILENT, end);
    env.connect(out);

    let source: AudioScheduledSourceNode;
    if (layer.kind === 'tone') {
      const osc = ctx.createOscillator();
      osc.type = layer.wave;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, end);
      osc.connect(env);
      source = osc;
    } else {
      if (!this.noise) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = layer.filter;
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, end);
      src.connect(filter);
      filter.connect(env);
      source = src;
    }
    source.onended = () => env.disconnect();
    source.start(start);
    source.stop(end + ATTACK_S);
  }
}

export const sound = new SoundManager();
