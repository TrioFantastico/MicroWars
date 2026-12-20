import type { Behavior, SimEvent } from '@microwars/shared';
import type { SoundId } from './recipes';

/**
 * Can düşüşü izleyici (saf). Her çağrıda verilen varlıkların canını bir öncekiyle karşılaştırır;
 * düşenlerin kimliğini döner. İlk görülen varlık vuruş sayılmaz. Hasar olayı online'da
 * gelmediği için vuruş buradan tetiklenir (kare canından; istemci hasar hesaplamaz).
 */
export class HpDropWatcher<K> {
  private readonly last = new Map<K, number>();

  update(entries: Iterable<{ id: K; hp: number }>): K[] {
    const dropped: K[] = [];
    for (const { id, hp } of entries) {
      const prev = this.last.get(id);
      if (prev !== undefined && hp < prev) dropped.push(id);
      this.last.set(id, hp);
    }
    return dropped;
  }
}

export interface AttackCue {
  kind: 'arrow' | 'spell';
  sourceId: number;
  /** Merminin gittiği hedef (olay sırasında ilk). */
  targetId: number | string;
  /** Bu atıştan hasar alan herkes (alan hasarında birden çok). */
  targetIds: (number | string)[];
}

/**
 * Güvenilir atış verisi: yalnızca kaynağı ve hedefi belli 'damage' olayları (yerel sim ve
 * online savaş: sunucu menzilli birimlerin hasarını battleEvents ile yollar, #80). Okçu
 * (ranged) ok, büyücü (aoe) büyü; bir kaynak bir tick'te bir kez (alan hasarı her hedef için
 * olay üretir).
 */
export function attackCues(
  events: readonly SimEvent[],
  behaviorOf: (unitId: number) => Behavior | undefined,
): AttackCue[] {
  const cues: AttackCue[] = [];
  const seen = new Map<string, AttackCue>();
  for (const e of events) {
    if (e.type !== 'damage' || typeof e.sourceId !== 'number') continue;
    const behavior = behaviorOf(e.sourceId);
    const kind = behavior === 'ranged' ? 'arrow' : behavior === 'aoe' ? 'spell' : null;
    if (!kind) continue;
    const key = `${e.tick}:${e.sourceId}`;
    const known = seen.get(key);
    if (known) {
      known.targetIds.push(e.targetId);
      continue;
    }
    const cue: AttackCue = {
      kind,
      sourceId: e.sourceId,
      targetId: e.targetId,
      targetIds: [e.targetId],
    };
    seen.set(key, cue);
    cues.push(cue);
  }
  return cues;
}

/** Olay → ses (vuruş ve atış hariç; onlar yukarıdaki izleyicilerden). */
export function eventSound(e: SimEvent): SoundId | null {
  switch (e.type) {
    case 'death':
      return 'death';
    case 'meteor':
      return e.phase === 'cast' ? 'meteorFall' : 'meteorImpact';
    case 'buildingDestroyed':
      return 'buildingCollapse';
    case 'loot':
      return 'loot';
    default:
      return null;
  }
}
