// Denge raporu: sabit veya rastgele kadrolarla toplu meydan + meteor + baskın istatistiği.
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
  type Resources,
  type SimFrame,
  type SquadSlot,
  type TransitionResult,
  type VillageLayout,
} from '@microwars/shared';
import {
  createRng,
  runBattle,
  runRaid,
  transition,
  validateSquad,
  type RaidRun,
  type Rng,
} from '../src/index.js';

const METEOR_ID = 'meteor';

export interface ChampionStat {
  championId: ChampionId;
  /** Bu şampiyonu içeren kadro sayısı (maç × takım). */
  squads: number;
  wins: number;
  winRate: number;
}

interface Scenario {
  team0Squad?: readonly ChampionId[];
  team1Squad?: readonly ChampionId[];
  defenseLevel?: number;
}

export interface DengeOptions extends Scenario {
  matches: number;
  seed: number;
  /** Akıllı bırakma (smartDropCommands); yoksa tüm slotlar şerit ortasından tick 1'de. */
  smartDrop?: boolean;
}

export interface DengeReport extends Scenario {
  matches: number;
  seed: number;
  smartDrop: boolean;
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
    /** Atılan meteor başına isabet eden (hasar alan) ortalama birim sayısı. */
    avgHits: number;
  };
  raid: {
    avgLoot: { gold: number; wood: number };
    townHallRate: number;
    avgSeconds: number;
    reasons: Partial<Record<RaidEndReason, number>>;
    /** Savunma türü → baskın başına ortalama verilen hasar. */
    defenseDamage: Record<string, number>;
    topDefense: string | null;
    /** Şampiyon başına katkı, baskına inen slot başına ortalama; yapı hasarına göre azalan. */
    champions: RaidChampionStat[];
  };
}

export interface RaidChampionStat {
  championId: ChampionId;
  /** Baskına inen (en az bir birimi olan) slot sayısı. */
  slots: number;
  /** Slot başına ortalama verilen yapı hasarı (tüm yapılar). */
  structureDamage: number;
  /**
   * Slot başına ortalama ganimet payı: her kaynak tesisinin ganimeti, o tesise verilen hasar
   * oranında hasarı veren şampiyonlara bölünür.
   */
  loot: Resources;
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

/** Bir baskında şampiyon başına yapı hasarı ve ganimet payı (toplam, slot başına değil). */
function raidContribution(
  raid: RaidRun,
): Map<ChampionId, { structureDamage: number; loot: Resources }> {
  const championOf = new Map(raid.frames.at(-1)?.units.map((u) => [u.id, u.championId]) ?? []);
  const out = new Map<ChampionId, { structureDamage: number; loot: Resources }>();
  // Tesis id -> şampiyon -> verilen hasar; tesis id -> ganimet.
  const byStructure = new Map<string, Map<ChampionId, number>>();
  const lootOf = new Map<string, Resources>();
  for (const event of raid.frames.flatMap((f) => f.events)) {
    if (event.type === 'loot') {
      const sum = lootOf.get(event.structureId) ?? { gold: 0, wood: 0 };
      lootOf.set(event.structureId, {
        gold: sum.gold + event.amount.gold,
        wood: sum.wood + event.amount.wood,
      });
    }
    if (event.type !== 'damage' || typeof event.sourceId !== 'number') continue;
    if (typeof event.targetId !== 'string') continue;
    const championId = championOf.get(event.sourceId)!;
    const stat = out.get(championId) ?? { structureDamage: 0, loot: { gold: 0, wood: 0 } };
    stat.structureDamage += event.amount;
    out.set(championId, stat);
    const perChampion = byStructure.get(event.targetId) ?? new Map<ChampionId, number>();
    perChampion.set(championId, (perChampion.get(championId) ?? 0) + event.amount);
    byStructure.set(event.targetId, perChampion);
  }
  for (const [structureId, amount] of lootOf) {
    const perChampion = byStructure.get(structureId)!;
    const total = [...perChampion.values()].reduce((a, b) => a + b, 0);
    for (const [championId, damage] of perChampion) {
      const stat = out.get(championId)!;
      stat.loot.gold += (amount.gold * damage) / total;
      stat.loot.wood += (amount.wood * damage) / total;
    }
  }
  return out;
}

/** Akıllı bırakmada davranışa göre bekleme (saniye); araç ayarıdır, oyun değeri değildir. */
const SMART_DROP_DELAY_SECONDS = { tank: 0, melee: 2, ranged: 2, aoe: 2, raider: 4 } as const;

/**
 * Baskın bırakma komutları (birimi olan slotlar, tick 1'den sayılır).
 * Varsayılan: hepsi şerit ortasından (x şerit ortası, y köy yarısı) tick 1'de.
 * Akıllı: davranışa göre SMART_DROP_DELAY_SECONDS sonra; raider şeritte, şerit ortasına en yakın
 * kaynak tesisinin y hizasından (eşitlikte köy sırasıyla ilk).
 */
export function dropCommands(
  attacker: TransitionResult,
  village: VillageLayout,
  balance: Balance,
  smart: boolean,
): Command[] {
  const lane = balance.village.entryLane;
  const x = (lane.minX + lane.maxX) / 2;
  const y = village.height / 2;
  let resourceY = y;
  let best = Infinity;
  for (const s of village.structures) {
    if (balance.buildings[s.type]?.role !== 'resource') continue;
    const dist = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (dist < best) {
      best = dist;
      resourceY = s.y;
    }
  }
  return attacker.slots
    .filter((s) => s.units.length > 0)
    .map((s) => {
      if (!smart) return { type: 'raidDrop', tick: 1, slot: s.slot, x, y };
      const behavior = balance.champions[s.championId]!.behavior;
      const delay = SMART_DROP_DELAY_SECONDS[behavior];
      return {
        type: 'raidDrop',
        // secondsToTicks en az 1 verir; bekleme 0 ise ilk tick.
        tick: delay === 0 ? 1 : 1 + secondsToTicks(delay),
        slot: s.slot,
        x,
        y: behavior === 'raider' ? resourceY : y,
      };
    });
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

function fixedSquad(ids: readonly ChampionId[] | undefined, balance: Balance, flag: string) {
  if (ids === undefined) return;
  const result = validateSquad(ids, balance);
  if (!result.ok) throw new Error(`${flag}: ${result.error}`);
  return result.value.map((championId) => ({ championId }));
}

export function buildDengeReport(balance: Balance, options: DengeOptions): DengeReport {
  const { team0Squad, team1Squad, defenseLevel } = options;
  const team0 = fixedSquad(team0Squad, balance, '--kadro');
  const team1 = fixedSquad(team1Squad, balance, '--rakip');
  const smartDrop = options.smartDrop ?? false;
  const rng = createRng(options.seed);
  const arenaId = Object.keys(balance.arenas)[0]!;
  const battleMaxTicks = secondsToTicks(balance.timings.battleMaxSeconds);
  const village = createDefaultVillage(balance);
  if (defenseLevel !== undefined) {
    const { maxLevel } = balance.upgrades;
    if (!Number.isInteger(defenseLevel) || defenseLevel < 1 || defenseLevel > maxLevel) {
      throw new Error(`--kule-seviye: 1 ile ${maxLevel} arasında bir tam sayı olmalı`);
    }
    for (const structure of village.structures) {
      if ('level' in structure) structure.level = defenseLevel;
    }
  }
  const typeById = new Map(village.structures.map((s) => [s.id, s.type]));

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
  let meteorHits = 0;
  let raidTicks = 0;
  let townHalls = 0;
  const loot = { gold: 0, wood: 0 };
  const raidChamp = new Map<
    ChampionId,
    { slots: number; structureDamage: number; loot: Resources }
  >(
    Object.keys(balance.champions).map((id) => [
      id,
      { slots: 0, structureDamage: 0, loot: { gold: 0, wood: 0 } },
    ]),
  );

  for (let m = 0; m < options.matches; m++) {
    const squads = [
      team0 ?? randomSquad(rng, balance),
      team1 ?? randomSquad(rng, balance),
    ] as const;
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
    let withWinner = winner;
    if (meteor) {
      const run = runBattle(balance, input, [meteor]);
      withWinner = run.result.winner;
      cast++;
      for (const f of run.frames) {
        meteorHits += f.events.filter(
          (e) => e.type === 'damage' && e.sourceId === METEOR_ID,
        ).length;
      }
    }
    if (winner === 0) team0Without++;
    if (withWinner === 0) team0With++;
    if (winner === 1 && withWinner === 0) flippedToTeam0++;
    if (winner === 0 && withWinner === 1) flippedToTeam1++;

    // Baskın: kazananın geçiş sonrası kadrosu, varsayılan köy (bırakma: dropCommands).
    const attacker = transition(base.result, balance);
    const dropped = attacker.slots.filter((s) => s.units.length > 0);
    const drops = dropCommands(attacker, village, balance, smartDrop);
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
    for (const s of dropped) raidChamp.get(s.championId)!.slots++;
    for (const [championId, c] of raidContribution(raid)) {
      const stat = raidChamp.get(championId)!;
      stat.structureDamage += c.structureDamage;
      stat.loot.gold += c.loot.gold;
      stat.loot.wood += c.loot.wood;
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
    smartDrop,
    ...(team0Squad && { team0Squad }),
    ...(team1Squad && { team1Squad }),
    ...(defenseLevel !== undefined && { defenseLevel }),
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
      avgHits: ratio(meteorHits, cast),
    },
    raid: {
      avgLoot: { gold: ratio(loot.gold, n), wood: ratio(loot.wood, n) },
      townHallRate: ratio(townHalls, n),
      avgSeconds: ratio(secondsOf(raidTicks), n),
      reasons: raidReasons,
      defenseDamage,
      topDefense,
      champions: [...raidChamp]
        .map(([championId, s]) => ({
          championId,
          slots: s.slots,
          structureDamage: ratio(s.structureDamage, s.slots),
          loot: { gold: ratio(s.loot.gold, s.slots), wood: ratio(s.loot.wood, s.slots) },
        }))
        .sort((a, b) => b.structureDamage - a.structureDamage),
    },
  };
}
