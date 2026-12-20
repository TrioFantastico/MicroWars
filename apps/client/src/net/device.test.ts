import { describe, expect, it } from 'vitest';
import { createDeviceId, deviceStorageKey, loadDeviceId } from './device';

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('device', () => {
  it('randomUUID varsa onu kullanır', () => {
    const id = createDeviceId({ randomUUID: () => 'uuid-1', getRandomValues: (a) => a });
    expect(id).toBe('uuid-1');
  });

  it('randomUUID yoksa (http) getRandomValues ile 32 haneli onaltılık kimlik üretir', () => {
    const id = createDeviceId({
      getRandomValues: <T extends ArrayBufferView | null>(a: T) => {
        (a as unknown as Uint8Array).fill(171);
        return a;
      },
    });
    expect(id).toBe('ab'.repeat(16));
  });

  it('kimlik bir kez üretilir ve saklanır', () => {
    const store = memory();
    let n = 0;
    const create = () => `id-${++n}`;
    expect(loadDeviceId(store, 'k', create)).toBe('id-1');
    expect(loadDeviceId(store, 'k', create)).toBe('id-1');
    expect(store.data.get('k')).toBe('id-1');
  });

  it('depolama hata verirse yine kimlik döner', () => {
    const broken = {
      getItem: () => {
        throw new Error('yok');
      },
      setItem: () => {
        throw new Error('yok');
      },
    };
    expect(loadDeviceId(broken, 'k', () => 'x')).toBe('x');
    expect(loadDeviceId(null, 'k', () => 'y')).toBe('y');
  });

  it('?device=2 yalnızca geliştirmede ayrı anahtar kullanır', () => {
    expect(deviceStorageKey('?device=2', true)).toBe('microwars.deviceId.2');
    expect(deviceStorageKey('?device=2', false)).toBe('microwars.deviceId');
    expect(deviceStorageKey('', true)).toBe('microwars.deviceId');
  });
});
