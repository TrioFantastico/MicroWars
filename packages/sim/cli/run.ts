// Fixture'daki maçı çalıştırıp sonucu ve özet istatistiği yazar (yalnızca geliştirme aracı).
// Kullanım: pnpm --filter @microwars/sim run sim fixtures/<dosya>.json
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { balance, TICK_MS, type Command, type MatchInput, type Team } from '@microwars/shared';
import { runBattle, stableHash } from '../src/index.js';

interface Fixture {
  name?: string;
  input: MatchInput;
  commands?: Command[];
}

const file = process.argv[2];
if (!file) {
  console.error('Kullanım: pnpm --filter @microwars/sim run sim fixtures/<dosya>.json');
  process.exit(1);
}

const fixture = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8')) as Fixture;
const { result, frames } = runBattle(balance, fixture.input, fixture.commands ?? []);

// Verilen hasar: birim kaynaklıysa birimin takımına, meteor ise hedefin rakibine yazılır.
const teamById = new Map<number, Team>(frames[0]?.units.map((u) => [u.id, u.team]) ?? []);
const damageDealt: [number, number] = [0, 0];
for (const event of frames.flatMap((f) => f.events)) {
  if (event.type !== 'damage') continue;
  const sourceTeam =
    typeof event.sourceId === 'number'
      ? teamById.get(event.sourceId)
      : teamById.get(Number(event.targetId)) === 0
        ? 1
        : 0;
  if (sourceTeam !== undefined) damageDealt[sourceTeam] += event.amount;
}

const seconds = (result.endTick * TICK_MS) / 1000;
const round = (n: number) => Math.round(n);
console.log(`${fixture.name ?? file}  (sonuç hash ${stableHash(result)})`);
console.log(
  `Kazanan: takım ${result.winner} | neden: ${result.reason} | tick ${result.endTick} (${seconds} sn)`,
);
const unapplied = (fixture.commands ?? []).filter((c) => c.tick > result.endTick).length;
if (unapplied > 0) {
  console.log(`Uyarı: ${unapplied} komut uygulanmadı (savaş tick ${result.endTick}'te bitti)`);
}
result.slots.forEach((slots, team) => {
  console.log(`Takım ${team}  verilen hasar ${round(damageDealt[team] ?? 0)}`);
  for (const s of slots) {
    const hp = s.survivors.reduce((sum, u) => sum + u.hp, 0);
    const maxHp = s.startCount === 0 ? 0 : (s.survivors[0]?.maxHp ?? 0) * s.startCount;
    const hpText = s.survivors.length > 0 ? `can ${round(hp)}/${round(maxHp)}` : 'can 0';
    console.log(
      `  slot ${s.slot} ${s.championId} L${s.level}  sağ ${s.startCount - s.dead}/${s.startCount}  ${hpText}`,
    );
  }
});
