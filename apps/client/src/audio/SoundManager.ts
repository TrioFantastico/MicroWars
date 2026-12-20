import {
  alignEnd,
  FILE_LEVEL,
  fileForSound,
  isAudioResponse,
  gainForRms,
  ONE_SHOT_FILES,
  type OneShotFile,
  leadingSilenceS,
  soundRms,
  pickVariant,
  SOUND_FILE_NAMES,
  variantUrls,
  type LoopFile,
  type SoundFileName,
} from './fileSounds';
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
/** Dosya seslerinde perde farkı en fazla bu kadar (cent; sentez tarifleri daha geniş). */
const FILE_PITCH_CENTS = 60;
/** Döngülerin açılış zaman sabiti, varsayılan kapanış süresi (s) ve hedef değişim eşiği. */
const LOOP_FADE = { inTc: 0.4, changeTc: 0.5, outS: 1.5 } as const;
const LOOP_EPS = 0.005;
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

/** Ses testi için: dosya mı, sentez mi (yükleniyor: istek sürüyor). */
export type FileStatus = 'loading' | 'file' | 'synth';

/** Ses testi: çözülmüş bir çeşidin numarası (1: <ad>, 2: <ad>_2 …) ve eşitleme bilgisi. */
export interface VariantInfo {
  variant: number;
  /** Sesli kısmın ham RMS'i (dBFS) ve uygulanan toplam kazanç. */
  rmsDb: number;
  gain: number;
  durationMs: number;
}

interface DecodedFile {
  variant: number;
  rmsDb: number;
  buffer: AudioBuffer;
  /** Baştaki sessizlik atlanır (s). */
  offsetS: number;
  /** Düzey eşitleme × rol düzeyi. */
  gain: number;
}

interface LoopVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode | null;
  file: DecodedFile;
  target: number;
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
  /** İndirilen (henüz çözülmemiş) dosyalar; null: istek sürüyor. */
  private raw: Map<SoundFileName, RawFile[]> | null = null;
  private fetched: Promise<void> = Promise.resolve();
  private readonly files = new Map<SoundFileName, DecodedFile[]>();
  private readonly loops = new Map<string, LoopVoice>();
  private decoding = false;
  private readonly unlockHandler = () => this.unlock();

  init(): void {
    this.muted = loadMuted(safeStorage());
    if (typeof window === 'undefined') return;
    for (const type of UNLOCK_EVENTS)
      window.addEventListener(type, this.unlockHandler, { capture: true });
    this.fetched = this.fetchFiles();
  }

  /** Dosya istekleri bitince (ses testi listeyi buna göre kurar). */
  whenFilesFetched(): Promise<void> {
    return this.fetched;
  }

  /** İndirilen çeşit numaraları (1: <ad>, 2: <ad>_2 …); çözülmeden de belli. */
  fetchedVariants(name: SoundFileName): number[] {
    return (this.raw?.get(name) ?? []).map((r) => r.variant);
  }

  /** Çözülmüş çeşitler (ses testi); ilk dokunuştan önce boş. */
  variants(name: SoundFileName): VariantInfo[] {
    return (this.files.get(name) ?? []).map((f) => ({
      variant: f.variant,
      rmsDb: f.rmsDb,
      gain: f.gain,
      durationMs: (f.buffer.duration - f.offsetS) * 1000,
    }));
  }

  /** Ses testi: belirli bir çeşidi çalar (sınırlayıcıdan geçmez). Yoksa false. */
  playVariant(name: OneShotFile, variant: number, options: PlayOptions = {}): boolean {
    const file = this.files.get(name)?.find((f) => f.variant === variant);
    const ctx = this.ctx;
    const buses = this.buses;
    if (!file || this.muted || !ctx || !buses || ctx.state !== 'running') return false;
    try {
      this.playFile(ctx, buses, RECIPES[ONE_SHOT_FILES[name]], file, options);
      return true;
    } catch (error) {
      console.warn('ses dosyası çalınamadı', error);
      return false;
    }
  }

  /** Ses testi: adın dosyası var mı (indirildiyse 'file'). */
  fileStatus(name: SoundFileName): FileStatus {
    if (!this.raw) return 'loading';
    return this.raw.get(name)?.length ? 'file' : 'synth';
  }

  /** Dosya çözülmüş ve çalmaya hazır mı (döngünün sentez yedeğine dönüp dönmeyeceği). */
  hasFile(name: SoundFileName): boolean {
    return (this.files.get(name)?.length ?? 0) > 0;
  }

  /** Sesin süresi (ms): dosya varsa en uzun çeşit, yoksa tarif. */
  durationOf(id: SoundId): number {
    const name = fileForSound(id);
    const variants = name ? this.files.get(name) : undefined;
    if (variants?.length)
      return Math.max(...variants.map((f) => (f.buffer.duration - f.offsetS) * 1000));
    return recipeDurationMs(RECIPES[id]);
  }

  /**
   * Döngü sesi: her karede istenen düzeyle çağrılır. Yoksa açılır (yumuşak), varsa düzeye
   * kayar; gain 0 yumuşakça kapatır. Dosya yoksa false döner (çağıran yedeğe döner). Ses sınırı
   * doluysa açılmaz, yer açılınca sonraki karede açılır.
   */
  setLoop(key: string, name: LoopFile, gain: number, pan = 0): boolean {
    const variants = this.files.get(name);
    if (!variants?.length) return false;
    const ctx = this.ctx;
    const buses = this.buses;
    const live = this.loops.get(key);
    if (!ctx || !buses || ctx.state !== 'running') return true;
    try {
      if (gain <= 0) {
        if (live) this.fadeOutLoop(key, live, LOOP_FADE.outS);
        return true;
      }
      if (!live) {
        if (!this.limiter.hasRoom(Priority.combat, performance.now(), this.loops.size)) return true;
        this.startLoop(ctx, buses, key, variants, gain, pan);
        return true;
      }
      const now = ctx.currentTime;
      if (Math.abs(live.target - gain) > LOOP_EPS) {
        live.gain.gain.setTargetAtTime(gain * live.file.gain, now, LOOP_FADE.changeTc);
        live.target = gain;
      }
      if (live.panner) live.panner.pan.setTargetAtTime(clampPan(pan), now, LOOP_FADE.changeTc);
    } catch (error) {
      console.warn('döngü sesi çalınamadı', error);
    }
    return true;
  }

  /** Anahtarı önekle başlayan (önek yoksa tüm) döngüleri fadeS içinde susturur. */
  stopLoops(prefix = '', fadeS: number = LOOP_FADE.outS): void {
    for (const [key, live] of this.loops) {
      if (key.startsWith(prefix)) this.fadeOutLoop(key, live, fadeS);
    }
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
    const name = fileForSound(id);
    const file = name ? pickVariant(this.files.get(name) ?? [], Math.random()) : undefined;
    if (file && name) {
      const ms = (file.buffer.duration - file.offsetS) * 1000;
      const length = options.durationMs ?? ms;
      if (!this.limiter.allow(id, performance.now(), length, this.loops.size)) return;
      try {
        this.playFile(ctx, buses, recipe, file, options);
      } catch (error) {
        console.warn('ses dosyası çalınamadı', error);
      }
      return;
    }
    if (!this.limiter.allow(id, performance.now(), total, this.loops.size)) return;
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
    void this.decodeFiles(ctx);
  }

  /** Tüm adların çeşitlerini indirir; olmayan dosya (404 ya da HTML) yok sayılır. */
  private async fetchFiles(): Promise<void> {
    const found = new Map<SoundFileName, RawFile[]>();
    if (typeof fetch !== 'function') {
      this.raw = found;
      return;
    }
    const base = import.meta.env?.BASE_URL ?? '/';
    await Promise.all(
      SOUND_FILE_NAMES.map(async (name) => {
        const buffers = await Promise.all(variantUrls(name, base).map(fetchAudio));
        const ok = buffers.flatMap((data, i) => (data ? [{ variant: i + 1, data }] : []));
        if (ok.length) found.set(name, ok);
      }),
    );
    this.raw = found;
    if (this.ctx) void this.decodeFiles(this.ctx);
  }

  /** İndirilenleri çözer; sessiz başlangıcı ve düzeyi bir kez hesaplar. */
  private async decodeFiles(ctx: AudioContext): Promise<void> {
    const raw = this.raw;
    if (!raw || this.decoding) return;
    this.decoding = true;
    await Promise.all(
      [...raw].map(async ([name, buffers]) => {
        const decoded: DecodedFile[] = [];
        for (const { variant, data } of buffers) {
          try {
            const buffer = await ctx.decodeAudioData(data);
            const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
              buffer.getChannelData(i),
            );
            const offsetS = leadingSilenceS(channels, buffer.sampleRate);
            const rms = soundRms(channels, buffer.sampleRate, offsetS);
            const gain = gainForRms(rms) * (FILE_LEVEL[name] ?? 1);
            const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
            decoded.push({ variant, rmsDb, buffer, offsetS, gain });
          } catch (error) {
            console.warn(`ses dosyası çözülemedi: ${name} (${variant})`, error);
          }
        }
        if (decoded.length) this.files.set(name, decoded);
        else this.raw?.delete(name);
      }),
    );
  }

  private playFile(
    ctx: AudioContext,
    buses: Buses,
    recipe: Recipe,
    file: DecodedFile,
    options: PlayOptions,
  ): void {
    const out = recipe.priority === Priority.major ? buses.major : buses.normal;
    const src = ctx.createBufferSource();
    src.buffer = file.buffer;
    src.playbackRate.value = pitchRatio(
      Math.random(),
      Math.min(recipe.pitchCents, FILE_PITCH_CENTS),
    );
    const g = ctx.createGain();
    g.gain.value = file.gain * (options.intensity ?? 1);
    src.connect(g);
    const nodes: AudioNode[] = [g];
    let tail: AudioNode = g;
    if (options.pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clampPan(options.pan);
      g.connect(panner);
      tail = panner;
      nodes.push(panner);
    }
    tail.connect(out);
    const timing = options.durationMs
      ? alignEnd(file.offsetS, file.buffer.duration, options.durationMs / 1000)
      : { delayS: 0, offsetS: file.offsetS };
    src.onended = () => nodes.forEach((n) => n.disconnect());
    src.start(ctx.currentTime + timing.delayS, timing.offsetS);
  }

  private startLoop(
    ctx: AudioContext,
    buses: Buses,
    key: string,
    variants: readonly DecodedFile[],
    gain: number,
    pan: number,
  ): void {
    const file = pickVariant(variants, Math.random())!;
    const src = ctx.createBufferSource();
    src.buffer = file.buffer;
    src.loop = true;
    src.loopStart = file.offsetS;
    src.loopEnd = file.buffer.duration;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(SILENT, now);
    g.gain.setTargetAtTime(gain * file.gain, now, LOOP_FADE.inTc);
    src.connect(g);
    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = clampPan(pan);
      g.connect(panner);
      panner.connect(buses.normal);
    } else g.connect(buses.normal);
    // Aynı döngüler aynı yerden başlamasın.
    const length = file.buffer.duration - file.offsetS;
    src.start(now, file.offsetS + Math.random() * Math.max(0, length));
    this.loops.set(key, { src, gain: g, panner, file, target: gain });
  }

  private fadeOutLoop(key: string, live: LoopVoice, fadeS: number): void {
    this.loops.delete(key);
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      live.gain.gain.cancelScheduledValues(now);
      live.gain.gain.setTargetAtTime(0, now, Math.max(0.01, fadeS / 4));
      live.src.onended = () => {
        live.gain.disconnect();
        live.panner?.disconnect();
      };
      live.src.stop(now + fadeS);
    } catch (error) {
      console.warn('döngü sesi durdurulamadı', error);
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
      panner.pan.value = clampPan(options.pan);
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

interface RawFile {
  variant: number;
  data: ArrayBuffer;
}

const clampPan = (pan: number): number => Math.max(-1, Math.min(1, pan));

async function fetchAudio(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url);
    if (!isAudioResponse(res.ok, res.headers.get('content-type'))) return null;
    const data = await res.arrayBuffer();
    return data.byteLength > 0 ? data : null;
  } catch {
    return null;
  }
}

export const sound = new SoundManager();
