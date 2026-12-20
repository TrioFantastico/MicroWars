/** "120 altın", "-3 odun", "+10 altın" gibi kaynak sayıları (işaret korunur). */
const RESOURCE_NUMBER = /([+-]?)(\d+)(?= (?:altın|odun))/g;

export function hasResourceNumbers(text: string): boolean {
  return new RegExp(RESOURCE_NUMBER.source).test(text);
}

/**
 * Yazıdaki altın/odun sayılarını progress (0-1) oranında gösterir (sıfırdan sayarak artış).
 * Diğer sayılara dokunmaz; progress 1'de yazı aynen döner.
 */
export function countUpText(text: string, progress: number): string {
  const p = Math.min(1, Math.max(0, progress));
  if (p === 1) return text;
  return text.replace(
    RESOURCE_NUMBER,
    (_m, sign: string, digits: string) => `${sign}${Math.floor(Number(digits) * p)}`,
  );
}
