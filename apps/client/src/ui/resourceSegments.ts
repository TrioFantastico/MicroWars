/** Kaynak ikonu olan sözcükler. */
export type ResourceIcon = 'gold' | 'wood';

export type Segment = { kind: 'text'; text: string } | { kind: 'icon'; icon: ResourceIcon };

/**
 * "120 altın" (sayıdan sonra) ve "Altın 12" / "Altın: 12" (sayıdan önce) içindeki sözcük
 * ikonla değişir. Sayıya bitişik olmayan sözcük ("Altın yetmiyor") yazı kalır.
 */
const RESOURCE_WORD = /([+-]?\d+)\s(altın|odun)(?!\p{L})|(?<!\p{L})(altın|odun):?\s(?=[+-]?\d)/giu;

const iconOf = (word: string): ResourceIcon =>
  word.toLocaleLowerCase('tr') === 'altın' ? 'gold' : 'wood';

/** Yazıyı yazı ve ikon parçalarına böler (saf). hasIcon false olan ikon yazı kalır. */
export function resourceSegments(
  text: string,
  hasIcon: (icon: ResourceIcon) => boolean = () => true,
): Segment[] {
  const out: Segment[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.kind === 'text') last.text += t;
    else out.push({ kind: 'text', text: t });
  };
  let at = 0;
  for (const m of text.matchAll(RESOURCE_WORD)) {
    const word = m[2] ?? m[3]!;
    const icon = iconOf(word);
    pushText(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (!hasIcon(icon)) {
      pushText(m[0]);
      continue;
    }
    if (m[1] !== undefined) {
      pushText(m[1]);
      out.push({ kind: 'icon', icon });
    } else {
      out.push({ kind: 'icon', icon });
    }
  }
  pushText(text.slice(at));
  return out;
}
