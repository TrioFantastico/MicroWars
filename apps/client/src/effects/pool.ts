/**
 * Üst sınırlı nesne havuzu (saf). Boşta nesne varsa onu verir, yoksa sınıra kadar yenisini
 * üretir; sınır doluysa null döner (efekt atlanır, kalabalıkta kare düşmez).
 */
export class Pool<T> {
  private readonly free: T[] = [];
  private created = 0;

  constructor(
    private readonly create: () => T,
    readonly cap: number,
  ) {}

  acquire(): T | null {
    const item = this.free.pop();
    if (item !== undefined) return item;
    if (this.created >= this.cap) return null;
    this.created++;
    return this.create();
  }

  release(item: T): void {
    this.free.push(item);
  }

  /** Kullanımdaki nesne sayısı. */
  get active(): number {
    return this.created - this.free.length;
  }
}
