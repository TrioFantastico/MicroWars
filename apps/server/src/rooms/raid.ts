import type {
  Command,
  RaidEngine,
  RaidInput,
  RaidOrderTarget,
  RaidResult,
  Tick,
} from '@microwars/shared';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function readTarget(value: unknown): RaidOrderTarget | null {
  if (!isObject(value)) return null;
  const { kind, x, y, structureId } = value;
  if (kind === 'position' && Number.isFinite(x) && Number.isFinite(y)) {
    return { kind, x: x as number, y: y as number };
  }
  if (kind === 'structure' && typeof structureId === 'string') return { kind, structureId };
  return null;
}

function readCommand(value: unknown): Command | null {
  if (!isObject(value)) return null;
  const { type, tick, slot, x, y } = value;
  if (typeof tick !== 'number' || !Number.isInteger(tick) || tick < 1) return null;
  if (type === 'raidRetreat') return { type, tick };
  if (typeof slot !== 'number' || !Number.isInteger(slot)) return null;
  if (type === 'raidDrop') {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { type, tick, slot, x: x as number, y: y as number };
  }
  if (type === 'raidOrder') {
    const target = readTarget(value.target);
    return target && { type, tick, slot, target };
  }
  return null;
}

/**
 * raidSubmit komutları; biri bile biçimsizse null. Yalnızca biçimi denetler: bırakma noktası, slot
 * ve emir hakkı motorun kuralıdır, kurala uymayan komutu motor yok sayar.
 */
export function readRaidCommands(value: unknown): Command[] | null {
  if (!Array.isArray(value)) return null;
  const commands = value.map(readCommand);
  return commands.every((command) => command !== null) ? commands : null;
}

/** Baskını baştan sona çalıştırır; her komut kendi tick'inde, geliş sırasıyla uygulanır. */
export function simulateRaid(
  engine: RaidEngine,
  input: RaidInput,
  commands: readonly Command[],
): RaidResult {
  const byTick = new Map<Tick, Command[]>();
  for (const command of commands) {
    const sameTick = byTick.get(command.tick);
    if (sameTick) sameTick.push(command);
    else byTick.set(command.tick, [command]);
  }
  engine.init(input);
  for (let tick = 1; !engine.isFinished(); tick++) engine.step(byTick.get(tick) ?? []);
  return engine.result();
}
