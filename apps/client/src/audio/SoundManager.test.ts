import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPES, type SoundId } from './recipes';

/** WebAudio'nun sahte, kuralları denetleyen küçük kopyası (üstel rampa > 0, sıralı zaman). */
class FakeParam {
  value = 1;
  private last = -Infinity;
  private at(t: number) {
    if (!Number.isFinite(t) || t < this.last - 1e-9) throw new Error(`zaman geri gitti: ${t}`);
    this.last = t;
  }
  setValueAtTime(v: number, t: number) {
    if (!Number.isFinite(v)) throw new Error('geçersiz değer');
    this.at(t);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    if (!(v > 0)) throw new Error(`üstel rampa ${v}`);
    this.at(t);
  }
  setTargetAtTime(v: number, t: number) {
    if (!Number.isFinite(v)) throw new Error('geçersiz değer');
    this.at(t);
  }
  cancelScheduledValues() {
    this.last = -Infinity;
  }
}

class FakeNode {
  connections = 0;
  connect() {
    this.connections++;
  }
  disconnect() {}
}

class FakeSource extends FakeNode {
  frequency = new FakeParam();
  type = '';
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  playbackRate = new FakeParam();
  offset = 0;
  onended: (() => void) | null = null;
  started = false;
  start(t: number, offset = 0) {
    if (!Number.isFinite(t)) throw new Error('başlangıç');
    this.started = true;
    this.offset = offset;
  }
  stop(t: number) {
    if (!Number.isFinite(t)) throw new Error('bitiş');
  }
}

let sources: FakeSource[] = [];

class FakeContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode();
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeParam() });
  }
  createOscillator() {
    const s = new FakeSource();
    sources.push(s);
    return s;
  }
  createBufferSource() {
    const s = new FakeSource();
    sources.push(s);
    return s;
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), {
      type: '',
      frequency: new FakeParam(),
      Q: new FakeParam(),
    });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(), { pan: new FakeParam() });
  }
  createDelay() {
    return Object.assign(new FakeNode(), { delayTime: new FakeParam() });
  }
  createDynamicsCompressor() {
    const p = () => new FakeParam();
    return Object.assign(new FakeNode(), {
      threshold: p(),
      knee: p(),
      ratio: p(),
      attack: p(),
      release: p(),
    });
  }
  createBuffer(_c: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume() {
    return Promise.resolve();
  }
  /** 1 sn, ilk 0.25 sn sessiz. */
  decodeAudioData() {
    const data = new Float32Array(this.sampleRate);
    for (let i = this.sampleRate / 4; i < data.length; i++) data[i] = 0.3;
    return Promise.resolve({
      duration: 1,
      sampleRate: this.sampleRate,
      numberOfChannels: 1,
      getChannelData: () => data,
    });
  }
}

describe('SoundManager (sahte WebAudio)', () => {
  const listeners = new Map<string, () => void>();

  beforeEach(() => {
    sources = [];
    vi.stubGlobal('window', {
      AudioContext: FakeContext,
      addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
      removeEventListener: () => undefined,
    });
    vi.stubGlobal('AudioBufferSourceNode', FakeSource);
    vi.stubGlobal('localStorage', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function unlocked() {
    const { SoundManager } = await import('./SoundManager');
    const m = new SoundManager();
    m.init();
    listeners.get('pointerdown')!();
    return m;
  }

  it('ilk dokunuştan önce sessiz, sonra her tarif hatasız çalar', async () => {
    const { SoundManager } = await import('./SoundManager');
    const before = new SoundManager();
    before.init();
    before.play('hit');
    expect(sources).toHaveLength(0);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const id of Object.keys(RECIPES) as SoundId[]) {
      // Her ses ayrı yöneticide: sınırlayıcı karışmasın.
      const m = await unlocked();
      m.play(id, { pan: 0.4, intensity: 0.7 });
      m.play(id, { durationMs: 1500 });
    }
    expect(warn).not.toHaveBeenCalled();
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((s) => s.started)).toBe(true);
  });

  it('kısma ve aç/kapa hata vermez; kapalıyken çalmaz', async () => {
    const m = await unlocked();
    m.duck(400, 0.3);
    m.toggleMuted();
    const n = sources.length;
    m.play('meteorImpact');
    expect(sources.length).toBe(n);
  });

  it('dosya varsa onu çalar (sessiz baş atlanır), yoksa sentez; döngü aç/kapa', async () => {
    const present = ['war_horn.mp3', 'battle_loop.mp3', 'battle_loop_2.mp3'];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const hit = present.some((p) => url.endsWith(`/${p}`));
        return Promise.resolve({
          ok: true,
          headers: { get: () => (hit ? 'audio/mpeg' : 'text/html') },
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
        });
      }),
    );
    const m = await unlocked();
    await vi.waitFor(() => expect(m.hasFile('battle_loop')).toBe(true));
    expect(m.fileStatus('war_horn')).toBe('file');
    expect(m.fileStatus('arrow_shot')).toBe('synth');
    expect(m.hasFile('goblin_run')).toBe(false);
    expect(m.durationOf('battleStart')).toBeCloseTo(755, 0); // 0.25 sn sessizlik - 5 ms pay

    sources = [];
    m.play('battleStart');
    expect(sources).toHaveLength(1);
    expect(sources[0]!.buffer).not.toBeNull();
    expect(sources[0]!.offset).toBeGreaterThan(0.2);

    sources = [];
    m.play('arrowShot');
    expect(sources.length).toBeGreaterThan(1); // sentez katmanları

    sources = [];
    expect(m.setLoop('amb', 'battle_loop', 0.3)).toBe(true);
    m.setLoop('amb', 'battle_loop', 0.2);
    expect(sources).toHaveLength(1);
    expect(sources[0]!.loop).toBe(true);
    m.stopLoops();
    expect(m.setLoop('run', 'goblin_run', 0.5)).toBe(false);
  });

  it('çeşitler numarasıyla tutulur (eksik _2 numarayı kaydırmaz), ayrı ayrı çalınır', async () => {
    const present = ['dev_step.mp3', 'dev_step_3.mp3'];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve({
          ok: true,
          headers: {
            get: () => (present.some((p) => url.endsWith(`/${p}`)) ? 'audio/mpeg' : 'text/html'),
          },
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
        }),
      ),
    );
    const m = await unlocked();
    await m.whenFilesFetched();
    expect(m.fetchedVariants('dev_step')).toEqual([1, 3]);
    await vi.waitFor(() => expect(m.variants('dev_step')).toHaveLength(2));
    const [first, third] = m.variants('dev_step');
    expect(third!.variant).toBe(3);
    // Sahte dosyanın sesli kısmı 0.3 sabit: RMS ≈ -10.5 dBFS, iki çeşit aynı düzeye eşitlenir.
    expect(first!.rmsDb).toBeCloseTo(20 * Math.log10(0.3), 0);
    expect(third!.gain).toBeCloseTo(first!.gain);
    sources = [];
    expect(m.playVariant('dev_step', 3)).toBe(true);
    expect(m.playVariant('dev_step', 2)).toBe(false);
    expect(sources).toHaveLength(1);
  });

  it('WebAudio yoksa sessizce devam eder', async () => {
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
      removeEventListener: () => undefined,
    });
    const { SoundManager } = await import('./SoundManager');
    const m = new SoundManager();
    m.init();
    expect(() => listeners.get('pointerdown')!()).not.toThrow();
    expect(() => m.play('hit')).not.toThrow();
  });
});
