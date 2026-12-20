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
  onended: (() => void) | null = null;
  started = false;
  start(t: number) {
    if (!Number.isFinite(t)) throw new Error('başlangıç');
    this.started = true;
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
