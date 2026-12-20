import type { FrameUnit, SimFrame, UnitStateShape } from '@microwars/shared';

/**
 * Oda durumundaki birimler → SimFrame. Sim'in sırası korunur (id artan); olaylar ayrı
 * `battleEvents` mesajıyla gelir, baskın yapıları meydan savaşında yok.
 */
export function stateToFrame(battleTick: number, units: Iterable<UnitStateShape>): SimFrame {
  const list: FrameUnit[] = [];
  for (const u of units) {
    list.push({
      id: u.id,
      team: u.team,
      slot: u.slot,
      championId: u.championId,
      x: u.x,
      y: u.y,
      hp: u.hp,
      maxHp: u.maxHp,
      state: u.state,
    });
  }
  list.sort((a, b) => a.id - b.id);
  return { tick: battleTick, units: list, structures: [], events: [] };
}
