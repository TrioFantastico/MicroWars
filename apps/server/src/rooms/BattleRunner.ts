import type {
  AbilityId,
  BattleEngine,
  BattleEvent,
  BattleResult,
  Command,
  MatchInput,
  SimEvent,
  SimFrame,
  Team,
} from '@microwars/shared';

/** İstemciye iletilen olay türleri; BattleEvent değişirse derleme hatası verir. */
const BATTLE_EVENT_TYPES: Record<BattleEvent['type'], true> = {
  meteor: true,
  death: true,
  buildingDestroyed: true,
};

function isBattleEvent(event: SimEvent): event is BattleEvent {
  return Object.hasOwn(BATTLE_EVENT_TYPES, event.type);
}

/** Motoru tick tick sürer: gelen komutları tick'ler, iletilecek olayları yayına kadar biriktirir. */
export class BattleRunner {
  /** Son işlenen tick; ilk step tick 1'i işler. */
  private tick = 0;
  private commands: Command[] = [];
  private events: BattleEvent[] = [];

  constructor(
    private readonly engine: BattleEngine,
    input: MatchInput,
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
    this.events.push(...frame.events.filter(isBattleEvent));
    return frame;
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
