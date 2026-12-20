/** Ses tercihi localStorage'da; erişilemezse (gizli mod, izin) sessizce varsayılan. */
export const SOUND_PREF_KEY = 'microwars.soundMuted';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage'a erişim bile hata atabilir (SecurityError). */
export function safeStorage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadMuted(store: Store | null): boolean {
  try {
    return store?.getItem(SOUND_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(store: Store | null, muted: boolean): void {
  try {
    store?.setItem(SOUND_PREF_KEY, muted ? '1' : '0');
  } catch {
    // Kaydedilemezse yalnızca bu oturumda geçerli.
  }
}
