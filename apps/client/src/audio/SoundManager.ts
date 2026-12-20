import { panForX, pitchRatio, SoundLimiter } from './limiter';
import { loadMuted, safeStorage, saveMuted } from './preference';
import {
  Priority,
  RECIPES,
  recipeDurationMs,
  echoTailMs,
  type Layer,
  type Recipe,
  type SoundId,
  type VoiceLayer,
} from './recipes';

/** Ana ses seviyesi. */
const MASTER_GAIN = 0.6;
/** Ana yoldaki sınırlayıcı (yüksek patlamalar diğerlerini bozmasın). */
const COMPRESSOR = { threshold: -14, knee: 8, ratio: 8, attack: 0.003, release: 0.25 } as const;
/** Zarfın yükselişi ve sıfıra inişin alt sınırı (exponential ramp 0'a inemez). */
const ATTACK_S = 0.005;
const VOICE_ATTACK_S = 0.04;
/** Nidanın son bu oranında sönüş. */
const VOICE_RELEASE_RATIO = 0.4;
/** Yükselen seste başlangıç kazancı oranı ve sondaki iniş. */
const SWELL = { startRatio: 0.06, releaseS: 0.03 } as const;
const BREATH_HIGHPASS = 900;
const SILENT = 0.0001;
/** Gürültü tamponunun süresi (s); tüm gürültü katmanları bunu paylaşır (döngülü). */
const NOISE_SECONDS = 1;
const MIN_FREQ = 20;
/** Kısma (duck) geçişlerinin zaman sabiti (s). */
const DUCK_TC = { down: 0.02, up: 0.08 } as const;
/** Sol-sağ dağılımın en fazlası (hafif). */
export const MAX_PAN = 0.6;
/** Tarayıcı kuralı: bağlam ancak bir kullanıcı hareketinde açılabilir. */
const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'keydown'] as const;

type AudioCtor = typeof AudioContext;

export interface PlayOptions {
  /** -1 (sol) … 1 (sağ). */
  pan?: number;
  /** Kazanç çarpanı (0-1; ör. bina boyutu). */
  intensity?: number;
  /** Süre bu değere esnetilir (ms; ör. meteor gecikmesi). */
  durationMs?: number;
}

/** Ekrandaki x'e göre sol-sağ dağılım (ekran genişliği verilir). */
export function panAt(x: number, width: number): number {
  return panForX(x, width, MAX_PAN);
}

interface Buses {
  /** Kısılabilen (duck) normal sesler. */
  normal: GainNode;
  /** Meteor, bina ve arayüz: kısılmaz. */
  major: GainNode;
}

/**
 * Tek ses yöneticisi. Sesler WebAudio ile kodda üretilir. İlk dokunuşa kadar sessizdir;
 * WebAudio yoksa ya da hata verirse oyun sessizce devam eder (play hiçbir zaman atmaz).
 * Yol: katmanlar → (yankı, sol-sağ) → normal/major yolu → sınırlayıcı → ana kazanç.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buses: Buses | null = null;
  private noise: AudioBuffer | null = null;
  private disabled = false;
  private muted = false;
  private readonly limiter = new SoundLimiter<SoundId>((id) => ({
    ...RECIPES[id].limit,
    priority: RECIPES[id].priority,
  }));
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

  play(id: SoundId, options: PlayOptions = {}): void {
    const ctx = this.ctx;
    const buses = this.buses;
    if (this.muted || this.disabled || !ctx || !buses || ctx.state !== 'running') return;
    const recipe = RECIPES[id];
    const dry = recipeDurationMs({ ...recipe, echo: undefined });
    const stretch = options.durationMs && dry > 0 ? options.durationMs / dry : 1;
    const total = dry * stretch + echoTailMs(recipe.echo);
    if (!this.limiter.allow(id, performance.now(), total)) return;
    try {
      this.playRecipe(ctx, buses, recipe, options, stretch, total);
    } catch (error) {
      console.warn('ses çalınamadı', error);
    }
  }

  /** Normal sesleri ms boyunca gain'e kısar (meteor patlaması öne çıksın). */
  duck(ms: number, gain: number): void {
    const ctx = this.ctx;
    const bus = this.buses?.normal;
    if (!ctx || !bus) return;
    try {
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(gain, now, DUCK_TC.down);
      bus.gain.setTargetAtTime(1, now + ms / 1000, DUCK_TC.up);
    } catch (error) {
      console.warn('ses kısılamadı', error);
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
        this.buildGraph(this.ctx);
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

  private buildGraph(ctx: AudioContext): void {
    this.master = ctx.createGain();
    this.master.gain.value = this.gain();
    this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = COMPRESSOR.threshold;
    comp.knee.value = COMPRESSOR.knee;
    comp.ratio.value = COMPRESSOR.ratio;
    comp.attack.value = COMPRESSOR.attack;
    comp.release.value = COMPRESSOR.release;
    comp.connect(this.master);
    const normal = ctx.createGain();
    const major = ctx.createGain();
    normal.connect(comp);
    major.connect(comp);
    this.buses = { normal, major };
    this.noise = this.makeNoise(ctx);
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

  private playRecipe(
    ctx: AudioContext,
    buses: Buses,
    recipe: Recipe,
    options: PlayOptions,
    stretch: number,
    totalMs: number,
  ): void {
    const out = recipe.priority === Priority.major ? buses.major : buses.normal;
    const sum = ctx.createGain();
    const nodes: AudioNode[] = [sum];
    let tail: AudioNode = sum;
    if (options.pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, options.pan));
      sum.connect(panner);
      tail = panner;
      nodes.push(panner);
    }
    tail.connect(out);
    if (recipe.echo) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = recipe.echo.delayMs / 1000;
      const feedback = ctx.createGain();
      feedback.gain.value = recipe.echo.feedback;
      const wet = ctx.createGain();
      wet.gain.value = recipe.echo.mix;
      sum.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(tail === sum ? out : tail);
      nodes.push(delay, feedback, wet);
    }
    const ratio = pitchRatio(Math.random(), recipe.pitchCents);
    const intensity = options.intensity ?? 1;
    for (const layer of recipe.layers) this.playLayer(ctx, sum, layer, ratio, stretch, intensity);
    // Paylaşılan düğümler ses (ve yankı kuyruğu) bitince ayrılır.
    setTimeout(() => nodes.forEach((n) => n.disconnect()), totalMs + 100);
  }

  private envelope(
    ctx: AudioContext,
    layer: Layer,
    start: number,
    end: number,
    peak: number,
  ): GainNode {
    const env = ctx.createGain();
    const g = env.gain;
    g.setValueAtTime(SILENT, start);
    if (layer.swell) {
      g.exponentialRampToValueAtTime(peak * SWELL.startRatio, start + ATTACK_S);
      g.exponentialRampToValueAtTime(peak, Math.max(start + ATTACK_S, end - SWELL.releaseS));
    } else if (layer.kind === 'voice') {
      const hold = start + (end - start) * (1 - VOICE_RELEASE_RATIO);
      g.exponentialRampToValueAtTime(peak, start + VOICE_ATTACK_S);
      g.setValueAtTime(peak, Math.max(start + VOICE_ATTACK_S, hold));
    } else {
      g.exponentialRampToValueAtTime(peak, start + ATTACK_S);
    }
    g.exponentialRampToValueAtTime(SILENT, end);
    return env;
  }

  private playLayer(
    ctx: AudioContext,
    out: AudioNode,
    layer: Layer,
    ratio: number,
    stretch: number,
    intensity: number,
  ): void {
    const start = ctx.currentTime + ((layer.delayMs ?? 0) * stretch) / 1000;
    const end = start + (layer.ms * stretch) / 1000;
    const peak = Math.max(SILENT * 2, layer.gain * intensity);
    const env = this.envelope(ctx, layer, start, end, peak);
    env.connect(out);

    if (layer.kind === 'voice') {
      this.playVoice(ctx, env, layer, ratio, start, end);
      return;
    }
    const from = Math.max(MIN_FREQ, layer.from * ratio);
    const to = Math.max(MIN_FREQ, layer.to * ratio);
    let source: AudioScheduledSourceNode;
    if (layer.kind === 'tone') {
      const osc = ctx.createOscillator();
      osc.type = layer.wave;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, end);
      osc.connect(env);
      source = osc;
    } else {
      const src = this.noiseSource(ctx);
      if (!src) return;
      const filter = ctx.createBiquadFilter();
      filter.type = layer.filter;
      if (layer.q !== undefined) filter.Q.value = layer.q;
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, end);
      src.connect(filter);
      filter.connect(env);
      source = src;
    }
    source.onended = () => env.disconnect();
    this.startSource(source, start, end);
  }

  /** Nida: birkaç testere sesi (perde ve başlangıç farkıyla) + nefes → formant bankası. */
  private playVoice(
    ctx: AudioContext,
    env: GainNode,
    layer: VoiceLayer,
    ratio: number,
    start: number,
    end: number,
  ): void {
    const input = ctx.createGain();
    for (const f of layer.formants) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = f.freq;
      band.Q.value = f.q;
      const g = ctx.createGain();
      g.gain.value = f.gain;
      input.connect(band);
      band.connect(g);
      g.connect(env);
    }
    const voiceGain = 1 / Math.max(1, layer.voices);
    let remaining = layer.voices;
    const release = () => {
      remaining -= 1;
      if (remaining <= 0) {
        input.disconnect();
        env.disconnect();
      }
    };
    for (let i = 0; i < layer.voices; i++) {
      const offset = (Math.random() * layer.spreadMs) / 1000;
      const detune = pitchRatio(Math.random(), layer.detuneCents);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(Math.max(MIN_FREQ, layer.f0 * ratio * detune), start + offset);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(MIN_FREQ, layer.f0End * ratio * detune),
        end,
      );
      const g = ctx.createGain();
      g.gain.value = voiceGain;
      osc.connect(g);
      g.connect(input);
      osc.onended = release;
      this.startSource(osc, start + offset, end);
    }
    const breath = this.noiseSource(ctx);
    if (breath && layer.breath > 0) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = BREATH_HIGHPASS;
      const g = ctx.createGain();
      g.gain.value = layer.breath / Math.max(SILENT, layer.gain);
      breath.connect(hp);
      hp.connect(g);
      g.connect(input);
      this.startSource(breath, start, end);
    }
  }

  private noiseSource(ctx: AudioContext): AudioBufferSourceNode | null {
    if (!this.noise) return null;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }

  private startSource(source: AudioScheduledSourceNode, start: number, end: number): void {
    if (source instanceof AudioBufferSourceNode) {
      // Her gürültü tamponun farklı yerinden başlar (aynı tını tekrarlanmasın).
      source.start(start, Math.random() * NOISE_SECONDS);
    } else {
      source.start(start);
    }
    source.stop(end + ATTACK_S);
  }
}

export const sound = new SoundManager();
