import type {
  AbilityId,
  Balance,
  BattleEngine,
  BattleEvent,
  BattleResult,
  Behavior,
  Command,
  MatchInput,
  SimEvent,
  SimFrame,
  Team,
} from '@microwars/shared';

/** İstemciye iletilen olay türleri; BattleEvent değişirse derleme hatası verir. */
const BATTLE_EVENT_TYPES: Record<BattleEvent['type'], true> = {
  damage: true,
  meteor: true,
  death: true,
  buildingDestroyed: true,
  skill: true,
};

function isBattleEvent(event: SimEvent): event is BattleEvent {
  return Object.hasOwn(BATTLE_EVENT_TYPES, event.type);
}

/** Hasarı iletilen davranışlar: yalnız menzilliler (bant genişliği). */
const RANGED_BEHAVIORS: ReadonlySet<Behavior> = new Set(['ranged', 'aoe']);

/** Motoru tick tick sürer: gelen komutları tick'ler, iletilecek olayları yayına kadar biriktirir. */
export class BattleRunner {
  /** Son işlenen tick; ilk step tick 1'i işler. */
  private tick = 0;
  private commands: Command[] = [];
  private events: BattleEvent[] = [];
  /** Menzilli birimlerin id'leri; birim listesi savaş boyunca aynıdır, ilk karede doldurulur. */
  private rangedIds: ReadonlySet<number | string> | undefined;

  constructor(
    private readonly engine: BattleEngine,
    input: MatchInput,
    private readonly champions: Balance['champions'],
  ) {
    engine.init(input);
  }

  /** Komut bir sonraki step'te uygulanır; tick'i o adımın frame.tick'idir. */
  queueAbility(team: Team, ability: { abilityId: AbilityId; x: number; y: number }): void {
    const { abilityId, x, y } = ability;
    this.commands.push({ type: 'ability', tick: this.tick + 1, team, abilityId, x, y });
  }

  step(): SimFrame {
    const commands = this.commands;
    this.commands = [];
    const frame = this.engine.step(commands);
    this.tick = frame.tick;
    this.rangedIds ??= this.findRangedIds(frame);
    for (const event of frame.events) {
      if (isBattleEvent(event) && this.isRelayed(event)) this.events.push(event);
    }
    return frame;
  }

  private findRangedIds({ units }: SimFrame): ReadonlySet<number | string> {
    const isRanged = (championId: string) => {
      const champion = this.champions[championId];
      return champion !== undefined && RANGED_BEHAVIORS.has(champion.behavior);
    };
    return new Set(units.filter((u) => isRanged(u.championId)).map((u) => u.id));
  }

  /** Hasarda vurana bakılır: yakın dövüş ve meteor hasarı iletilmez. */
  private isRelayed(event: BattleEvent): boolean {
    return event.type !== 'damage' || this.rangedIds!.has(event.sourceId);
  }

  /** Motor bittiyse sonuç, sürüyorsa null. */
  result(): BattleResult | null {
    return this.engine.isFinished() ? this.engine.result() : null;
  }

  /** Son çağrıdan beri biriken olaylar, tick sırasıyla. */
  takeEvents(): BattleEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }
}
