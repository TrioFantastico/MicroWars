// Fixture'daki maçı veya baskını çalıştırıp sonucu ve özet istatistiği yazar (yalnızca geliştirme aracı).
// Kullanım: pnpm --filter @microwars/sim run sim fixtures/<dosya>.json [--balance <dosya>]
// --balance verilirse varsayılan balance.json yerine o dosya (zod ile doğrulanarak) kullanılır.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  balance as defaultBalance,
  parseBalance,
  TICK_MS,
  type Balance,
  type Command,
  type MatchInput,
  type RaidInput,
  type Team,
} from '@microwars/shared';
import { runBattle, runRaid, stableHash } from '../src/index.js';

/** input içinde village varsa baskın, yoksa meydan savaşı. */
interface Fixture {
  name?: string;
  input: MatchInput | RaidInput;
  commands?: Command[];
}

const USAGE =
  'Kullanım: pnpm --filter @microwars/sim run sim fixtures/<dosya>.json [--balance <dosya>]';
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { balance: { type: 'string' } },
});
const file = positionals[0];
if (!file) {
  console.error(USAGE);
  process.exit(1);
}

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8'));

let balance: Balance = defaultBalance;
if (values.balance) {
  try {
    balance = parseBalance(readJson(values.balance));
  } catch (error) {
    console.error(`Geçersiz balance dosyası (${values.balance}):\n${String(error)}`);
    process.exit(1);
  }
}

const fixture = readJson(file) as Fixture;
const commands = fixture.commands ?? [];
const round = (n: number) => Math.round(n);
const secondsOf = (tick: number) => (tick * TICK_MS) / 1000;
const warnUnapplied = (endTick: number) => {
  const unapplied = commands.filter((c) => c.tick > endTick).length;
  if (unapplied > 0)
    console.log(`Uyarı: ${unapplied} komut uygulanmadı (tick ${endTick}'te bitti)`);
};

if ('village' in fixture.input) printRaid(fixture.input);
else printBattle(fixture.input);

function printRaid(input: RaidInput) {
  const { result, frames } = runRaid(balance, input, commands);
  console.log(`${fixture.name ?? file}  (sonuç hash ${stableHash(result)})`);
  if (values.balance) console.log(`Balance: ${values.balance}`);
  console.log(
    `Baskın: neden ${result.reason} | tick ${result.endTick} (${secondsOf(result.endTick)} sn)`,
  );
  warnUnapplied(result.endTick);
  const last = frames.at(-1);
  for (const st of last?.structures ?? []) {
    const damage = round(result.structureDamage[st.id] ?? 0);
    const status = st.destroyed ? 'yıkıldı' : `can ${round(st.hp)}/${round(st.maxHp)}`;
    console.log(`  ${st.id} (${st.type})  hasar ${damage}  ${status}`);
  }
  console.log(
    `Belediye düştü: ${result.townHallDestroyed ? 'evet' : 'hayır'} | ganimet altın ${result.loot.gold}, odun ${result.loot.wood}`,
  );
  for (const slot of input.attacker.slots) {
    const units = last?.units.filter((u) => u.slot === slot.slot) ?? [];
    const alive = units.filter((u) => u.state !== 'dead');
    const hp = alive.reduce((sum, u) => sum + u.hp, 0);
    const dropped =
      units.length > 0 ? `sağ ${alive.length}/${units.length}  can ${round(hp)}` : 'inmedi';
    console.log(`  slot ${slot.slot} ${slot.championId} L${slot.level}  ${dropped}`);
  }
}

function printBattle(input: MatchInput) {
  const { result, frames } = runBattle(balance, input, commands);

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

  const seconds = secondsOf(result.endTick);
  console.log(`${fixture.name ?? file}  (sonuç hash ${stableHash(result)})`);
  if (values.balance) console.log(`Balance: ${values.balance}`);
  console.log(
    `Kazanan: takım ${result.winner} | neden: ${result.reason} | tick ${result.endTick} (${seconds} sn)`,
  );
  warnUnapplied(result.endTick);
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
}
