import { balance } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { createRng, stableHash, validateSquad } from '../src/index.js';
import { buildDengeReport, randomSquad } from './denge-report.js';

describe('denge raporu', () => {
  const options = { matches: 4, seed: 42 };
  const report = buildDengeReport(balance, options);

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
});
