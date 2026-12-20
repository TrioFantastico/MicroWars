// Denge raporu: tohumlu rastgele kadrolarla toplu meydan + meteor + baskın istatistiği.
// Saf hesap (dosya/konsol yok); CLI'ı cli/denge.ts, testi cli/denge-report.test.ts.
import {
  createDefaultVillage,
  secondsToTicks,
  TICK_MS,
  type Balance,
  type BattleEndReason,
  type ChampionId,
  type Command,
  type MatchInput,
  type RaidEndReason,
  type SimFrame,
  type SquadSlot,
} from '@microwars/shared';
import { createRng, runBattle, runRaid, transition, type Rng } from '../src/index.js';

const METEOR_ID = 'meteor';

export interface ChampionStat {
  championId: ChampionId;
  /** Bu şampiyonu içeren kadro sayısı (maç × takım). */
  squads: number;
  wins: number;
  winRate: number;
}

export interface DengeReport {
  matches: number;
  seed: number;
  battle: {
    /** Meteorsuz maçlar; kazanma oranına göre azalan. */
    champions: ChampionStat[];
    avgSeconds: number;
    reasons: Partial<Record<BattleEndReason, number>>;
    /** Süre dolarak biten maç oranı. */
    timeoutRate: number;
  };
  meteor: {
    /** Takım 0'ın meteor attığı maç sayısı (hiç temas olmayan maçta atılmaz). */
    cast: number;
    team0WinRateWithout: number;
    team0WinRateWith: number;
    /** Meteorla sonucu takım 0 lehine / aleyhine dönen maçlar. */
    flippedToTeam0: number;
    flippedToTeam1: number;
  };
  raid: {
    avgLoot: { gold: number; wood: number };
    townHallRate: number;
    avgSeconds: number;
    reasons: Partial<Record<RaidEndReason, number>>;
    /** Savunma türü → baskın başına ortalama verilen hasar. */
    defenseDamage: Record<string, number>;
    topDefense: string | null;
  };
}

const secondsOf = (tick: number) => (tick * TICK_MS) / 1000;
const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

/** Kadro kurallarına uyan (slotCount slot, aynı şampiyon en fazla maxSameChampion) rastgele kadro. */
export function randomSquad(rng: Rng, balance: Balance): SquadSlot[] {
  const { slotCount, maxSameChampion } = balance.squad;
  const counts = new Map<ChampionId, number>();
  const squad: SquadSlot[] = [];
  for (let i = 0; i < slotCount; i++) {
    const available = Object.keys(balance.champions).filter(
      (id) => (counts.get(id) ?? 0) < maxSameChampion,
    );
    if (available.length === 0) throw new Error('Kadro kurallarına uyan şampiyon kalmadı');
    const championId = available[rng.int(0, available.length - 1)]!;
    counts.set(championId, (counts.get(championId) ?? 0) + 1);
    squad.push({ championId });
  }
  return squad;
}

/**
 * Takım 0'ın meteoru: ilk temas (ilk hasar) frame'inde, meteor yarıçapında en çok rakip toplayan
 * takım 1 biriminin komşularının merkezi; komut temasın sonraki tick'inde uygulanır.
 */
function meteorCommand(frames: SimFrame[], balance: Balance): Command | null {
  const contact = frames.find((f) => f.events.some((e) => e.type === 'damage'));
  if (!contact) return null;
  const enemies = contact.units.filter((u) => u.team === 1 && u.state !== 'dead');
  const r = balance.abilities[METEOR_ID]!.radius;
  const r2 = r * r;
  let best: typeof enemies = [];
  for (const u of enemies) {
    const near = enemies.filter((v) => (v.x - u.x) * (v.x - u.x) + (v.y - u.y) * (v.y - u.y) <= r2);
    if (near.length > best.length) best = near;
  }
  if (best.length === 0) return null;
  const x = best.reduce((s, u) => s + u.x, 0) / best.length;
  const y = best.reduce((s, u) => s + u.y, 0) / best.length;
  return { type: 'ability', tick: contact.tick + 1, team: 0, abilityId: METEOR_ID, x, y };
}

export function buildDengeReport(
  balance: Balance,
  options: { matches: number; seed: number },
): DengeReport {
  const rng = createRng(options.seed);
  const arenaId = Object.keys(balance.arenas)[0]!;
  const battleMaxTicks = secondsToTicks(balance.timings.battleMaxSeconds);
  const village = createDefaultVillage(balance);
  const typeById = new Map(village.structures.map((s) => [s.id, s.type]));
  const lane = balance.village.entryLane;
  const dropX = (lane.minX + lane.maxX) / 2;
  const dropY = village.height / 2;

  const champ = new Map<ChampionId, { squads: number; wins: number }>(
    Object.keys(balance.champions).map((id) => [id, { squads: 0, wins: 0 }]),
  );
  const battleReasons: Partial<Record<BattleEndReason, number>> = {};
  const raidReasons: Partial<Record<RaidEndReason, number>> = {};
  const defenseTotals: Record<string, number> = {};
  let battleTicks = 0;
  let timeouts = 0;
  let cast = 0;
  let team0Without = 0;
  let team0With = 0;
  let flippedToTeam0 = 0;
  let flippedToTeam1 = 0;
  let raidTicks = 0;
  let townHalls = 0;
  const loot = { gold: 0, wood: 0 };

  for (let m = 0; m < options.matches; m++) {
    const squads = [randomSquad(rng, balance), randomSquad(rng, balance)] as const;
    const input: MatchInput = {
      seed: rng.int(0, 0x7fffffff),
      arenaId,
      players: [
        { squad: squads[0], placements: [] },
        { squad: squads[1], placements: [] },
      ],
    };

    // Meydan (meteorsuz).
    const base = runBattle(balance, input);
    const { winner } = base.result;
    battleTicks += base.result.endTick;
    if (base.result.endTick >= battleMaxTicks) timeouts++;
    battleReasons[base.result.reason] = (battleReasons[base.result.reason] ?? 0) + 1;
    squads.forEach((squad, team) => {
      for (const id of new Set(squad.map((s) => s.championId))) {
        const stat = champ.get(id)!;
        stat.squads++;
        if (team === winner) stat.wins++;
      }
    });

    // Aynı maç, takım 0 meteorlu.
    const meteor = meteorCommand(base.frames, balance);
    const withWinner = meteor ? runBattle(balance, input, [meteor]).result.winner : winner;
    if (meteor) cast++;
    if (winner === 0) team0Without++;
    if (withWinner === 0) team0With++;
    if (winner === 1 && withWinner === 0) flippedToTeam0++;
    if (winner === 0 && withWinner === 1) flippedToTeam1++;

    // Baskın: kazananın geçiş sonrası kadrosu, tüm slotlar şerit ortasından ilk tick'te.
    const attacker = transition(base.result, balance);
    const drops: Command[] = attacker.slots
      .filter((s) => s.units.length > 0)
      .map((s) => ({ type: 'raidDrop', tick: 1, slot: s.slot, x: dropX, y: dropY }));
    const raid = runRaid(balance, { seed: input.seed, attacker, village }, drops);
    raidTicks += raid.result.endTick;
    raidReasons[raid.result.reason] = (raidReasons[raid.result.reason] ?? 0) + 1;
    if (raid.result.townHallDestroyed) townHalls++;
    loot.gold += raid.result.loot.gold;
    loot.wood += raid.result.loot.wood;
    for (const event of raid.frames.flatMap((f) => f.events)) {
      if (event.type !== 'damage' || typeof event.sourceId !== 'string') continue;
      const type = typeById.get(event.sourceId) ?? event.sourceId;
      defenseTotals[type] = (defenseTotals[type] ?? 0) + event.amount;
    }
  }

  const n = options.matches;
  const champions = [...champ].map(([championId, s]) => ({
    championId,
    ...s,
    winRate: ratio(s.wins, s.squads),
  }));
  champions.sort((a, b) => b.winRate - a.winRate);
  const defenseDamage = Object.fromEntries(
    Object.entries(defenseTotals).map(([type, total]) => [type, ratio(total, n)]),
  );
  const topDefense =
    Object.entries(defenseDamage).reduce<[string, number] | null>(
      (best, entry) => (best === null || entry[1] > best[1] ? entry : best),
      null,
    )?.[0] ?? null;

  return {
    matches: n,
    seed: options.seed,
    battle: {
      champions,
      avgSeconds: ratio(secondsOf(battleTicks), n),
      reasons: battleReasons,
      timeoutRate: ratio(timeouts, n),
    },
    meteor: {
      cast,
      team0WinRateWithout: ratio(team0Without, n),
      team0WinRateWith: ratio(team0With, n),
      flippedToTeam0,
      flippedToTeam1,
    },
    raid: {
      avgLoot: { gold: ratio(loot.gold, n), wood: ratio(loot.wood, n) },
      townHallRate: ratio(townHalls, n),
      avgSeconds: ratio(secondsOf(raidTicks), n),
      reasons: raidReasons,
      defenseDamage,
      topDefense,
    },
  };
}
