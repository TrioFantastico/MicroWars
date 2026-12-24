import { describe, expect, it } from 'vitest';
import {
  balance,
  secondsToTicks,
  type Balance,
  type SimEvent,
  type SimFrame,
} from '@microwars/shared';
import { stableHash } from '../hash.js';
import { createBattleEngine } from './engine.js';
import { TRAIT_SKILLS, type SkillContext, type SkillTable } from './skills.js';
import { damageEvents, frozen, match, play, testBalance } from './testing.js';

type SkillEvent = Extract<SimEvent, { type: 'skill' }>;

const ARENA = balance.arenas['acik_ova']!;
const CX = ARENA.width / 2;
const CY = ARENA.height / 2;

/** Okçu (id 1) iki devi de menzilinde görür; yakın olan id 2, uzak olan id 3. */
const okcu = { championId: 'okcu', x: CX, y: CY + 2 };
const devs = [
  { championId: 'dev', x: CX + 1, y: CY - 1.5 },
  { championId: 'dev', x: CX - 2, y: CY - 2 },
];
const NEAR = 2;
const FAR = 3;
const duel = match([okcu], devs);

/** Sahte özellikler meydanda etkisiz iki baskın trait'ine bağlanır; yalnız okçu taşır. */
function skillBalance(): Balance {
  return testBalance((b) => {
    frozen(b);
    for (const champion of Object.values(b.champions)) champion.traits = [];
    b.champions['okcu']!.traits = [
      { kind: 'prioritizeDefenses' },
      { kind: 'resourceDamage', multiplier: 2.5 },
    ];
  });
}

function skillEvents(frames: SimFrame[]): SkillEvent[] {
  return frames.flatMap((f) => f.events.filter((e): e is SkillEvent => e.type === 'skill'));
}

function okcuTarget(skills: SkillTable): number | string | undefined {
  const frames = play(skillBalance(), duel, [], 1, skills);
  return damageEvents(frames).find((e) => e.sourceId === 1)?.targetId;
}

describe('chooseTarget', () => {
  it('özelliğin seçtiği hedef en yakın düşmanın önüne geçer', () => {
    expect(okcuTarget({})).toBe(NEAR);
    expect(okcuTarget({ prioritizeDefenses: { chooseTarget: () => FAR } })).toBe(FAR);
  });

  it.each([
    ['null', null],
    ['bilinmeyen id', 999],
    ['kendi takımı (kendisi)', 1],
  ])('geçersiz hedefte en yakına dönülür: %s', (_, id) => {
    expect(okcuTarget({ prioritizeDefenses: { chooseTarget: () => id } })).toBe(NEAR);
  });

  it('ölü hedefte en yakına dönülür', () => {
    const b = skillBalance();
    b.champions['goblin']!.hp = 1;
    const input = match([okcu], [devs[0]!, { ...devs[1]!, championId: 'goblin' }]);
    const frames = play(b, input, [], secondsToTicks(3), {
      prioritizeDefenses: { chooseTarget: () => FAR },
    });
    const targets = damageEvents(frames)
      .filter((e) => e.sourceId === 1)
      .map((e) => e.targetId);
    expect(targets.slice(0, 2)).toEqual([FAR, NEAR]);
  });

  it('trait sırasındaki ilk geçerli hedef kullanılır', () => {
    const far = { chooseTarget: () => FAR };
    const near = { chooseTarget: () => NEAR };
    const invalid = { chooseTarget: () => null };
    expect(okcuTarget({ resourceDamage: near, prioritizeDefenses: far })).toBe(FAR);
    expect(okcuTarget({ resourceDamage: far, prioritizeDefenses: invalid })).toBe(FAR);
  });
});

describe('onTick', () => {
  it('canlı birimler için id sırasıyla, meteor isabetinden sonra ve saldırılardan önce çalışır', () => {
    const b = skillBalance();
    b.abilities['meteor']!.delay = 0.05;
    const input = match([okcu, { ...okcu, x: CX + 3 }], devs);
    const frames = play(
      b,
      input,
      [{ type: 'ability', tick: 1, team: 0, abilityId: 'meteor', x: CX, y: CY - 2 }],
      2,
      { prioritizeDefenses: { onTick: (ctx) => ctx.emit({ skill: 'sahte', phase: 'start' }) } },
    );
    const order = frames[1]!.events.map((e) => (e.type === 'skill' ? `skill:${e.unitId}` : e.type));
    expect(order.slice(0, 3)).toEqual(['meteor', 'skill:1', 'skill:2']);
    expect(order.slice(3)).toContain('damage');
    expect(order.slice(3)).not.toContain('skill:1');
  });

  it('ölü birim için çalışmaz', () => {
    const b = skillBalance();
    b.champions['okcu']!.hp = 1;
    // Birim 1 ve 3 tick 1'de birbirini öldürür; birim 2 ve dev uzakta kalır.
    const input = match(
      [okcu, { ...okcu, y: ARENA.height - 1 }],
      [
        { championId: 'okcu', x: CX, y: CY - 2 },
        { championId: 'dev', x: CX, y: 1 },
      ],
    );
    const events = skillEvents(
      play(b, input, [], 3, {
        prioritizeDefenses: { onTick: (ctx) => ctx.emit({ skill: 'sahte', phase: 'start' }) },
      }),
    );
    expect(events.map((e) => [e.tick, e.unitId])).toEqual([
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 2],
      [3, 2],
    ]);
  });

  it('trait değerlerini ve tick başı görüntüsünü görür', () => {
    const seen: unknown[] = [];
    play(skillBalance(), duel, [], 1, {
      resourceDamage: {
        onTick: ({ tick, trait, self, units }) => {
          seen.push({ tick, multiplier: trait.multiplier, self, ids: units.map((u) => u.id) });
        },
      },
    });
    const hp = balance.champions['okcu']!.hp;
    expect(seen).toEqual([
      {
        tick: 1,
        multiplier: 2.5,
        self: { id: 1, team: 0, x: okcu.x, y: okcu.y, hp, alive: true },
        ids: [1, NEAR, FAR],
      },
    ]);
  });

  it('bağlam yazmaya tiplerle kapalıdır', () => {
    // Yalnız `pnpm typecheck` denetler; fonksiyon çağrılmaz.
    const mutate = (ctx: SkillContext) => {
      // @ts-expect-error görüntü salt okunur
      ctx.units[0]!.hp = 0;
      // @ts-expect-error kendi görüntüsü de salt okunur
      ctx.self.x = 0;
      // @ts-expect-error başka birimin hafızası görünmez
      void ctx.units[0]!.memory;
      // @ts-expect-error tick ve unitId'yi motor doldurur
      ctx.emit({ skill: 'sahte', phase: 'start', unitId: 2 });
    };
    expect(mutate).toBeTypeOf('function');
  });
});

/** Her birim kendi sayacını artırır; süre dolunca biter ve yeniden başlar. */
const CYCLE_SECONDS = 0.2;
const cycling: SkillTable = {
  prioritizeDefenses: {
    onTick({ tick, self, memory, emit }) {
      const count = (memory.counters.get('tick') ?? 0) + self.id;
      memory.counters.set('tick', count);
      const endTick = memory.timers.get('döngü');
      if (endTick !== undefined && tick < endTick) return;
      if (endTick !== undefined) emit({ skill: 'sahte', phase: 'end', value: count });
      const next = tick + secondsToTicks(CYCLE_SECONDS) * self.id;
      memory.timers.set('döngü', next);
      emit({ skill: 'sahte', phase: 'start', endTick: next, targetIds: [FAR] });
    },
    chooseTarget: ({ memory }) => ((memory.counters.get('tick') ?? 0) % 2 === 1 ? FAR : null),
  },
};

describe('birim hafızası', () => {
  const pair = match([okcu, { ...okcu, x: CX + 3 }], devs);
  const cycle = secondsToTicks(CYCLE_SECONDS);

  it('sayaç ve süre birim başına ayrıdır; olay doğru tick ve unitId ile gelir', () => {
    const frames = play(skillBalance(), pair, [], cycle + 1, cycling);
    for (const f of frames) expect(skillEvents([f]).every((e) => e.tick === f.tick)).toBe(true);
    const base = { type: 'skill', skill: 'sahte' };
    expect(skillEvents(frames)).toEqual([
      { ...base, tick: 1, unitId: 1, phase: 'start', endTick: 1 + cycle, targetIds: [FAR] },
      { ...base, tick: 1, unitId: 2, phase: 'start', endTick: 1 + 2 * cycle, targetIds: [FAR] },
      { ...base, tick: 1 + cycle, unitId: 1, phase: 'end', value: 1 + cycle },
      {
        ...base,
        tick: 1 + cycle,
        unitId: 1,
        phase: 'start',
        endTick: 1 + 2 * cycle,
        targetIds: [FAR],
      },
    ]);
  });

  it("yeni init'te sıfırdan başlar", () => {
    const engine = createBattleEngine(skillBalance(), cycling);
    const run = () => {
      engine.init(pair);
      return Array.from({ length: cycle + 1 }, () => engine.step([]));
    };
    const first = run();
    expect(skillEvents(first).length).toBeGreaterThan(0);
    expect(run()).toEqual(first);
  });
});

describe('özellik determinizmi', () => {
  it("sahte özellikle aynı girdi iki kez aynı hash'i verir", () => {
    const run = (skills: SkillTable) =>
      stableHash(play(skillBalance(), duel, [], secondsToTicks(90), skills));
    expect(run(cycling)).toBe(run(cycling));
    expect(run(cycling)).not.toBe(run({}));
  });

  it('üretim tablosu boştur', () => {
    expect(TRAIT_SKILLS).toEqual({});
  });
});
