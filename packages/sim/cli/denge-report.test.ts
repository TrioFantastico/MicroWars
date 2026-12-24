import { balance, createDefaultVillage, secondsToTicks } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { createRng, stableHash, validateSquad } from '../src/index.js';
import { buildDengeReport, dropCommands, randomSquad } from './denge-report.js';

describe('denge raporu', () => {
  const options = { matches: 4, seed: 42 };
  const report = buildDengeReport(balance, options);
  const team0Squad = ['barbar', 'barbar', 'dev', 'dev', 'goblin'];
  const team1Squad = ['okcu', 'okcu', 'buyucu', 'buyucu', 'goblin'];

  it('seçenek verilmezse önceki raporun özeti değişmez', () => {
    expect(stableHash(report)).toBe('91069763');
  });

  it('iki sabit kadroyu her maçta kullanır ve aynı raporu üretir', () => {
    const scenario = { ...options, team0Squad, team1Squad, defenseLevel: 2 };
    const fixed = buildDengeReport(balance, scenario);
    expect(fixed).toMatchObject(scenario);
    expect(stableHash(buildDengeReport(balance, scenario))).toBe(stableHash(fixed));
    for (const c of fixed.battle.champions) {
      if (![...team0Squad, ...team1Squad].includes(c.championId)) {
        expect(c).toMatchObject({ squads: 0, winRate: 0 });
        continue;
      }
      const shared = c.championId === 'goblin';
      expect(c.squads).toBe(options.matches * (shared ? 2 : 1));
      const rate = fixed.meteor.team0WinRateWithout;
      if (!shared) expect(c.winRate).toBe(team0Squad.includes(c.championId) ? rate : 1 - rate);
    }
  });

  it('tek sabit kadro diğer takımın rastgele seçiminden önce tohum tüketmez', () => {
    const single = { ...options, matches: 1 };
    const random = randomSquad(createRng(single.seed), balance).map((s) => s.championId);
    for (const scenario of [{ team0Squad }, { team1Squad }]) {
      const actual = buildDengeReport(balance, { ...single, ...scenario });
      const expected = buildDengeReport(balance, {
        ...single,
        team0Squad: random,
        team1Squad: random,
        ...scenario,
      });
      expect(actual.battle).toEqual(expected.battle);
      expect(actual.meteor).toEqual(expected.meteor);
    }
  });

  it('savunma seviyesi yalnızca baskın sonucunu değiştirir', () => {
    const defenseLevel = balance.upgrades.maxLevel;
    const upgraded = buildDengeReport(balance, { ...options, defenseLevel });
    expect(upgraded.defenseLevel).toBe(defenseLevel);
    expect(upgraded.battle).toEqual(report.battle);
    expect(upgraded.raid).not.toEqual(report.raid);
  });

  it('geçersiz kadroları seçenek adıyla reddeder', () => {
    expect(() => buildDengeReport(balance, { ...options, team0Squad: [] })).toThrow(
      /--kadro.*slot/,
    );
    const unknown = [...team1Squad.slice(1), 'yok'];
    expect(() => buildDengeReport(balance, { ...options, team1Squad: unknown })).toThrow(
      /--rakip.*bilinmeyen şampiyon: yok/,
    );
    const repeated = [...team0Squad.slice(0, -1), 'dev'];
    expect(() => buildDengeReport(balance, { ...options, team0Squad: repeated })).toThrow(
      /--kadro.*en fazla/,
    );
  });

  it('geçersiz savunma seviyelerini reddeder', () => {
    for (const defenseLevel of [0, 1.5, balance.upgrades.maxLevel + 1, NaN]) {
      expect(() => buildDengeReport(balance, { ...options, defenseLevel })).toThrow(
        /--kule-seviye/,
      );
    }
  });

  it('aynı tohum aynı raporu verir', () => {
    expect(stableHash(buildDengeReport(balance, options))).toBe(stableHash(report));
  });

  it('farklı tohum farklı rapor verir', () => {
    expect(stableHash(buildDengeReport(balance, { ...options, seed: 43 }))).not.toBe(
      stableHash(report),
    );
  });

  it('rastgele kadrolar kadro kurallarına uyar', () => {
    const rng = createRng(7);
    for (let i = 0; i < 200; i++) {
      const squad = randomSquad(rng, balance).map((s) => s.championId);
      expect(validateSquad(squad, balance).ok).toBe(true);
    }
  });

  it('sayımlar tutarlıdır', () => {
    const champions = report.battle.champions;
    expect(champions.map((c) => c.championId).sort()).toEqual(
      Object.keys(balance.champions).sort(),
    );
    for (const c of champions) expect(c.wins).toBeLessThanOrEqual(c.squads);

    const reasons = Object.values(report.battle.reasons).reduce((s, v) => s + (v ?? 0), 0);
    const raidReasons = Object.values(report.raid.reasons).reduce((s, v) => s + (v ?? 0), 0);
    expect(reasons).toBe(options.matches);
    expect(raidReasons).toBe(options.matches);
    expect(report.meteor.cast).toBeLessThanOrEqual(options.matches);
    expect(report.raid.avgSeconds).toBeGreaterThan(0);
  });

  it('şampiyon ganimet payları toplamı baskın ganimetine eşittir', () => {
    const total = { gold: 0, wood: 0 };
    for (const c of report.raid.champions) {
      total.gold += c.loot.gold * c.slots;
      total.wood += c.loot.wood * c.slots;
    }
    expect(total.gold).toBeCloseTo(report.raid.avgLoot.gold * options.matches, 6);
    expect(total.wood).toBeCloseTo(report.raid.avgLoot.wood * options.matches, 6);
    expect(report.raid.avgLoot.gold + report.raid.avgLoot.wood).toBeGreaterThan(0);
  });

  it('akıllı bırakma da deterministiktir ve varsayılandan farklı rapor verir', () => {
    const smart = { ...options, smartDrop: true };
    const smartReport = buildDengeReport(balance, smart);
    expect(stableHash(buildDengeReport(balance, smart))).toBe(stableHash(smartReport));
    expect(stableHash(smartReport)).not.toBe(stableHash(report));
  });

  describe('bırakma komutları', () => {
    const village = createDefaultVillage(balance);
    const lane = balance.village.entryLane;
    const laneX = (lane.minX + lane.maxX) / 2;
    const unit = { hp: 1, maxHp: 1 };
    const attacker = {
      team: 0 as const,
      slots: ['dev', 'barbar', 'okcu', 'buyucu', 'goblin'].map((championId, slot) => ({
        slot,
        championId,
        level: 1,
        units: [unit],
        revived: 0,
      })),
    };
    attacker.slots.push({ slot: 5, championId: 'okcu', level: 1, units: [], revived: 0 });

    it('varsayılan: birimi olan tüm slotlar şerit ortasından tick 1', () => {
      expect(dropCommands(attacker, village, balance, false)).toEqual(
        [0, 1, 2, 3, 4].map((slot) => ({
          type: 'raidDrop',
          tick: 1,
          slot,
          x: laneX,
          y: village.height / 2,
        })),
      );
    });

    it('akıllı: tank hemen, melee/ranged/aoe 2 sn, raider 4 sn sonra kaynak hizasından', () => {
      const resource = village.structures.find(
        (s) => balance.buildings[s.type]?.role === 'resource',
      )!;
      const drops = dropCommands(attacker, village, balance, true);
      expect(drops.map((d) => (d.type === 'raidDrop' ? [d.slot, d.tick, d.x, d.y] : null))).toEqual(
        [
          [0, 1, laneX, village.height / 2],
          [1, 1 + secondsToTicks(2), laneX, village.height / 2],
          [2, 1 + secondsToTicks(2), laneX, village.height / 2],
          [3, 1 + secondsToTicks(2), laneX, village.height / 2],
          [4, 1 + secondsToTicks(4), laneX, resource.y],
        ],
      );
    });
  });
});
