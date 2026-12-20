import { describe, expect, it } from 'vitest';
import {
  balance,
  secondsToTicks,
  type Balance,
  type ChampionId,
  type Command,
  type Level,
  type MatchInput,
  type PlayerSetup,
  type SimEvent,
  type SimFrame,
  type Team,
} from '@microwars/shared';
import { createRng } from '../rng.js';
import { createBattleEngine } from './engine.js';
import { runBattle } from './run.js';

type DamageEvent = Extract<SimEvent, { type: 'damage' }>;

/** Tek asker: her biri kendi slotunda, verilen konumda. */
interface Spawn {
  championId: ChampionId;
  x: number;
  y: number;
  level?: Level;
}

type BalancePatch = (b: Balance) => void;

/** Her slotta tek asker olsun diye kapasiteler 1; patch ile senaryoya özel değer verilir. */
function testBalance(patch?: BalancePatch): Balance {
  const b = JSON.parse(JSON.stringify(balance)) as Balance;
  for (const champion of Object.values(b.champions)) champion.capacity = 1;
  patch?.(b);
  return b;
}

/** Hareketin sonucu etkilememesi gereken senaryolar için (meteor, barbar). */
const frozen: BalancePatch = (b) => {
  for (const champion of Object.values(b.champions)) champion.speed = 1e-6;
};

const maxSeconds =
  (seconds: number): BalancePatch =>
  (b) => {
    b.timings.battleMaxSeconds = seconds;
  };

function team(spawns: Spawn[]): PlayerSetup {
  return {
    squad: spawns.map(({ championId, level }) => ({ championId, level })),
    placements: spawns.map(({ x, y }, slot) => ({ slot, x, y, count: 1 })),
  };
}

function match(team0: Spawn[], team1: Spawn[], seed = 1): MatchInput {
  return { seed, arenaId: 'acik_ova', players: [team(team0), team(team1)] };
}

/** Savaşı en fazla `ticks` adım oynatır; frames[i].tick === i + 1. */
function play(b: Balance, input: MatchInput, commands: Command[], ticks: number): SimFrame[] {
  const engine = createBattleEngine(b);
  engine.init(input);
  const frames: SimFrame[] = [];
  while (frames.length < ticks && !engine.isFinished()) {
    const tick = frames.length + 1;
    frames.push(engine.step(commands.filter((c) => c.tick === tick)));
  }
  return frames;
}

function damageEvents(frames: SimFrame[]): DamageEvent[] {
  return frames.flatMap((f) => f.events.filter((e): e is DamageEvent => e.type === 'damage'));
}

function meteor(tick: number, team: Team, x: number, y: number): Command {
  return { type: 'ability', tick, team, abilityId: 'meteor', x, y };
}

// Takım 0 alt yarıda (y büyük), takım 1 üst yarıda; ölçüler balance'tan.
// Yakın senaryolar arena merkezine (CX, CY) göre, uzak senaryolar yarıların ortasına (MID0, MID1) göre.
const ARENA = balance.arenas['acik_ova']!;
const H = ARENA.height;
const CX = ARENA.width / 2;
const CY = H / 2;
const MID0 = ((H + ARENA.neutralDepth) / 2 + H) / 2;
const MID1 = (H - ARENA.neutralDepth) / 4;

const meteorStats = balance.abilities['meteor']!;
const meteorDelay = secondsToTicks(meteorStats.delay);

describe('hedefleme', () => {
  // Okçu iki devden eşit uzaklıkta (dx = ±2, dy = -4) ve ikisi de menzilinde.
  it('eşit mesafede küçük id seçilir', () => {
    const okcu = { championId: 'okcu', x: CX, y: CY + 2 };
    const left = { championId: 'dev', x: CX - 2, y: CY - 2 };
    const right = { championId: 'dev', x: CX + 2, y: CY - 2 };
    for (const devs of [
      [left, right],
      [right, left],
    ]) {
      const frames = play(testBalance(), match([okcu], devs), [], 1);
      const first = damageEvents(frames).find((e) => e.sourceId === 1);
      expect(first?.targetId).toBe(2);
    }
  });

  it('daha yakın düşman id sırasından önce gelir', () => {
    const frames = play(
      testBalance(),
      match(
        [{ championId: 'okcu', x: CX, y: CY + 2 }],
        [
          { championId: 'dev', x: CX - 2, y: CY - 2 },
          { championId: 'dev', x: CX + 1, y: CY - 1.5 },
        ],
      ),
      [],
      1,
    );
    expect(damageEvents(frames).find((e) => e.sourceId === 1)?.targetId).toBe(3);
  });
});

describe('zafer', () => {
  const dev = (y: number) => ({ championId: 'dev', x: CX, y });
  const goblin = (y: number) => ({ championId: 'goblin', x: CX, y });

  it('yok etme: rakibi bitiren takım süre dolmadan kazanır (iki yönde)', () => {
    const b = testBalance();
    const maxTicks = secondsToTicks(b.timings.battleMaxSeconds);
    const r0 = runBattle(b, match([dev(CY + 2)], [goblin(CY - 2)])).result;
    expect(r0).toMatchObject({ winner: 0, reason: 'elimination' });
    expect(r0.endTick).toBeLessThan(maxTicks);
    const r1 = runBattle(b, match([goblin(CY + 2)], [dev(CY - 2)])).result;
    expect(r1).toMatchObject({ winner: 1, reason: 'elimination' });
  });

  // Okçu menzilde durup ateş eder; dev 4 saniyede ona ulaşamaz.
  it('süre dolunca can oranı yüksek olan kazanır', () => {
    const b = testBalance(maxSeconds(4));
    const { result } = runBattle(
      b,
      match([{ championId: 'okcu', x: CX, y: CY + 4 }], [{ championId: 'dev', x: CX, y: CY - 4 }]),
    );
    expect(result).toMatchObject({
      winner: 0,
      reason: 'timeoutHpRatio',
      endTick: secondsToTicks(4),
    });
    expect(result.slots[1][0]!.survivors[0]!.hp).toBeLessThan(b.champions['dev']!.hp);
    expect(result.slots[0][0]!.survivors[0]!.hp).toBe(b.champions['okcu']!.hp);
  });

  // Uzak iki dev birbirine ulaşamaz; tek hasar kaynağı meteor, iki meteor da eşit hasar verir.
  const farDevs = match([dev(MID0)], [dev(MID1)]);

  it('can oranı eşitse ilk hasarı veren kazanır', () => {
    const b = testBalance(maxSeconds(3));
    const team0First = runBattle(b, farDevs, [
      meteor(1, 0, CX, MID1),
      meteor(2, 1, CX, MID0),
    ]).result;
    expect(team0First).toMatchObject({ winner: 0, reason: 'firstDamage' });
    const team1First = runBattle(b, farDevs, [
      meteor(2, 0, CX, MID1),
      meteor(1, 1, CX, MID0),
    ]).result;
    expect(team1First).toMatchObject({ winner: 1, reason: 'firstDamage' });
  });

  describe('ilk hasar belirleyici değilse kazanan tohumlu RNG ile seçilir', () => {
    const seeds = Array.from({ length: 16 }, (_, i) => i + 1);
    const expected = (seed: number) => createRng(seed).int(0, 1);

    it('iki seçenek de tohumlara göre çıkar', () => {
      expect(new Set(seeds.map(expected))).toEqual(new Set([0, 1]));
    });

    it('hiç hasar verilmemişse', () => {
      const b = testBalance(maxSeconds(2));
      for (const seed of seeds) {
        const { result } = runBattle(b, { ...farDevs, seed });
        expect(result).toMatchObject({ winner: expected(seed), reason: 'tiebreak' });
      }
    });

    it('iki takım ilk hasarı aynı tick verdiyse', () => {
      const b = testBalance(maxSeconds(3));
      const commands = [meteor(1, 0, CX, MID1), meteor(1, 1, CX, MID0)];
      for (const seed of seeds) {
        const { result } = runBattle(b, { ...farDevs, seed }, commands);
        expect(result).toMatchObject({ winner: expected(seed), reason: 'tiebreak' });
      }
    });
  });
});

describe('meteor', () => {
  // Takım 0'ın tek devi uzakta; hedefler (CX, MID1) çevresinde, hepsi yarıçap içinde.
  const caster = { championId: 'dev', x: CX, y: MID0 };
  const impactFrame = (frames: SimFrame[]) => frames[meteorDelay]!;
  const unit = (frame: SimFrame, id: number) => frame.units.find((u) => u.id === id)!;

  it(`${meteorStats.damage} hasar: seviye 1 okçu ve seviye 1-2 goblin ölür, seviye 2+ okçu ve seviye 3 goblin yaşar`, () => {
    const b = testBalance(frozen);
    const targets: Spawn[] = [
      { championId: 'okcu', x: CX - 1.5, y: MID1, level: 1 },
      { championId: 'okcu', x: CX - 0.5, y: MID1, level: 2 },
      { championId: 'goblin', x: CX + 0.5, y: MID1, level: 1 },
      { championId: 'goblin', x: CX + 1.5, y: MID1, level: 2 },
      { championId: 'goblin', x: CX, y: MID1 + 1, level: 3 },
      { championId: 'dev', x: CX + 4, y: MID1 }, // yarıçap dışında
    ];
    const frames = play(b, match([caster], targets), [meteor(1, 0, CX, MID1)], meteorDelay + 1);
    const frame = impactFrame(frames);
    expect(frame.tick).toBe(1 + meteorDelay);
    const dead = [2, 3, 4, 5, 6].map((id) => unit(frame, id).state === 'dead');
    expect(dead).toEqual([true, false, true, true, false]);
    expect(unit(frame, 3).hp).toBeCloseTo(b.champions['okcu']!.hp * 1.1 - meteorStats.damage);
    expect(unit(frame, 6).hp).toBeCloseTo(b.champions['goblin']!.hp * 1.2 - meteorStats.damage);
    expect(unit(frame, 7).hp).toBe(b.champions['dev']!.hp);
  });

  it('dost ateşi yok: kendi birimlerine hasar vermez', () => {
    const b = testBalance(frozen);
    const own = [caster, { championId: 'okcu', x: CX + 0.8, y: MID0 }];
    const frames = play(
      b,
      match(own, [{ championId: 'dev', x: CX, y: MID1 }]),
      [meteor(1, 0, CX, MID0)],
      meteorDelay + 1,
    );
    const frame = impactFrame(frames);
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'meteor', phase: 'impact' }),
    );
    expect(damageEvents(frames)).toEqual([]);
  });

  const target = { championId: 'dev', x: CX, y: MID1 };
  const casts = (frames: SimFrame[], t: Team) =>
    frames
      .flatMap((f) => f.events)
      .filter((e) => e.type === 'meteor' && e.phase === 'cast' && e.team === t);
  const meteorDamage = (frames: SimFrame[]) =>
    damageEvents(frames)
      .filter((e) => e.sourceId === 'meteor')
      .reduce((sum, e) => sum + e.amount, 0);

  it(`takım başına ${meteorStats.charges} hak; fazla komut yok sayılır, rakibin hakkı ayrıdır`, () => {
    const b = testBalance(frozen);
    const commands = [meteor(1, 0, CX, MID1), meteor(5, 0, CX, MID1), meteor(1, 1, CX, MID0)];
    const frames = play(b, match([caster], [target]), commands, 5 + meteorDelay + 1);
    expect(casts(frames, 0)).toHaveLength(meteorStats.charges);
    expect(casts(frames, 1)).toHaveLength(1);
    const toTarget = damageEvents(frames).filter((e) => e.targetId === 2);
    expect(toTarget.reduce((sum, e) => sum + e.amount, 0)).toBe(meteorStats.damage);
  });

  it('arena dışı komut yok sayılır ve hak tüketmez', () => {
    const b = testBalance(frozen);
    const arena = b.arenas['acik_ova']!;
    const outside = [
      meteor(1, 0, -1, MID1),
      meteor(2, 0, arena.width + 1, MID1),
      meteor(3, 0, CX, -1),
      meteor(4, 0, CX, arena.height + 1),
    ];
    const frames = play(
      b,
      match([caster], [target]),
      [...outside, meteor(5, 0, CX, MID1)],
      6 + meteorDelay,
    );
    const cast = casts(frames, 0);
    expect(cast).toHaveLength(1);
    expect(cast[0]!.tick).toBe(5);
    expect(meteorDamage(frames)).toBe(meteorStats.damage);
  });
});

describe('barbar pasifi', () => {
  const barbarStats = balance.champions['barbar']!;
  const trait = barbarStats.traits.find((t) => t.kind === 'lowHpAttackSpeed')!;
  const normalGap = secondsToTicks(barbarStats.attackInterval);
  const fastGap = secondsToTicks(barbarStats.attackInterval / (1 + trait.attackSpeedBonus));

  // Barbar, hasarı 0 olan bir deve bitişik; canını yalnız takım 1'in meteoru düşürür.
  function attackTicks(meteorDamage: number): number[] {
    const b = testBalance((d) => {
      frozen(d);
      d.champions['dev']!.damage = 0;
      d.abilities['meteor']!.damage = meteorDamage;
    });
    const frames = play(
      b,
      match(
        [{ championId: 'barbar', x: CX, y: CY + 0.5 }],
        [{ championId: 'dev', x: CX, y: CY - 0.5 }],
      ),
      [meteor(1, 1, CX, CY + 0.5)],
      100,
    );
    return damageEvents(frames)
      .filter((e) => e.sourceId === 1)
      .map((e) => e.tick);
  }

  const gaps = (ticks: number[]) => ticks.slice(1).map((t, i) => t - ticks[i]!);

  it(`can %${trait.hpBelowRatio * 100} altına inince saldırı aralığı kısalır`, () => {
    expect(fastGap).toBeLessThan(normalGap);
    // Barbar canını sınırın altına indirecek kadar hasar.
    const ticks = attackTicks(barbarStats.hp * (1 - trait.hpBelowRatio) + 1);
    const impactTick = 1 + meteorDelay;
    const afterLow = ticks.filter((t) => t > impactTick);
    // İsabetten sonraki ilk saldırı eski beklemeyle gelir, ondan sonrakiler kısa aralıkla.
    expect(gaps(ticks.filter((t) => t <= impactTick))).toEqual(
      Array(ticks.filter((t) => t <= impactTick).length - 1).fill(normalGap),
    );
    expect(gaps(afterLow)).toEqual(Array(afterLow.length - 1).fill(fastGap));
    expect(afterLow.length).toBeGreaterThan(2);
  });

  it('can sınırın üstündeyken aralık değişmez', () => {
    const ticks = attackTicks(meteorStats.damage);
    expect(gaps(ticks)).toEqual(Array(ticks.length - 1).fill(normalGap));
  });
});

describe('aoe yan hedef hasar oranı', () => {
  const buyucu = balance.champions['buyucu']!;

  // Büyücü iki deve menzil içinden vurur; ana hedef yakın olan, öteki alan içinde.
  function firstVolley(patch?: BalancePatch): DamageEvent[] {
    const b = testBalance((d) => {
      frozen(d);
      d.champions['dev']!.damage = 0;
      patch?.(d);
    });
    const near = { championId: 'dev', x: CX, y: CY - 1 };
    const side = { championId: 'dev', x: CX + buyucu.splashRadius! / 2, y: CY - 1 };
    const frames = play(
      b,
      match([{ championId: 'buyucu', x: CX, y: CY + 1 }], [near, side]),
      [],
      5,
    );
    const events = damageEvents(frames).filter((e) => e.sourceId === 1);
    return events.filter((e) => e.tick === events[0]!.tick);
  }

  it('oran 0.5 iken ana hedef tam, yan hedef yarı hasar alır', () => {
    const volley = firstVolley((d) => {
      d.champions['buyucu']!.splashDamageRatio = 0.5;
    });
    expect(volley.map((e) => [e.targetId, e.amount])).toEqual([
      [2, buyucu.damage],
      [3, buyucu.damage * 0.5],
    ]);
  });

  it('oran verilmezse yan hedef de tam hasar alır', () => {
    expect(buyucu.splashDamageRatio).toBeUndefined();
    expect(firstVolley().map((e) => [e.targetId, e.amount])).toEqual([
      [2, buyucu.damage],
      [3, buyucu.damage],
    ]);
  });
});
