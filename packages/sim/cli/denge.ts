// Denge aracı: sabit veya rastgele kadrolarla N maç oynatıp kısa rapor yazar.
// --akilli: baskında akıllı bırakma (tank tick 1, melee/ranged/aoe 2 sn, raider 4 sn sonra kaynak hizasından).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { balance as defaultBalance, parseBalance, type Balance } from '@microwars/shared';
import { buildDengeReport, type DengeReport } from './denge-report.js';

const USAGE =
  'Kullanım: pnpm --filter @microwars/sim run denge -- --matches N --seed S [--balance dosya] [--json dosya] [--akilli] [--kadro a,b,c,d,e] [--rakip a,b,c,d,e] [--kule-seviye N]';
// pnpm `run denge -- ...` ayırıcıyı da geçirir; baştaki `--` atlanır.
const argv = process.argv.slice(2);
const { values } = parseArgs({
  args: argv[0] === '--' ? argv.slice(1) : argv,
  options: {
    matches: { type: 'string' },
    seed: { type: 'string' },
    balance: { type: 'string' },
    json: { type: 'string' },
    akilli: { type: 'boolean' },
    kadro: { type: 'string' },
    rakip: { type: 'string' },
    'kule-seviye': { type: 'string' },
  },
});

const toInt = (text: string | undefined, min: number) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= min ? n : null;
};
const matches = toInt(values.matches, 1);
const seed = toInt(values.seed, 0);
if (matches === null || seed === null) {
  console.error(USAGE);
  process.exit(1);
}

let balance: Balance = defaultBalance;
if (values.balance) {
  try {
    balance = parseBalance(
      JSON.parse(readFileSync(resolve(process.cwd(), values.balance), 'utf8')),
    );
  } catch (error) {
    console.error(`Geçersiz balance dosyası (${values.balance}):\n${String(error)}`);
    process.exit(1);
  }
}

const parseSquad = (text?: string) => text?.split(',').map((id) => id.trim());
const level = values['kule-seviye'];
let report: DengeReport;
try {
  report = buildDengeReport(balance, {
    matches,
    seed,
    smartDrop: values.akilli ?? false,
    team0Squad: parseSquad(values.kadro),
    team1Squad: parseSquad(values.rakip),
    defenseLevel: level === undefined ? undefined : Number(level),
  });
} catch (error) {
  console.error(String(error));
  process.exit(1);
}
print(report);
if (values.json) {
  writeFileSync(resolve(process.cwd(), values.json), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`JSON: ${values.json}`);
}

function print(r: DengeReport) {
  const pct = (x: number) => `%${(x * 100).toFixed(1)}`;
  const sec = (x: number) => `${x.toFixed(1)} sn`;
  const dist = (counts: Partial<Record<string, number>>) =>
    Object.entries(counts)
      .map(([k, v]) => `${k} ${pct((v ?? 0) / r.matches)}`)
      .join(', ');

  console.log(
    `Denge raporu: ${r.matches} maç, tohum ${r.seed}${values.balance ? `, balance ${values.balance}` : ''}`,
  );
  if (r.team0Squad) console.log(`Takım 0 kadrosu: ${r.team0Squad.join(',')}`);
  if (r.team1Squad) console.log(`Takım 1 kadrosu: ${r.team1Squad.join(',')}`);
  if (r.defenseLevel !== undefined) console.log(`Savunma seviyesi: ${r.defenseLevel}`);
  console.log('\nMeydan (meteorsuz)');
  if (r.team0Squad || r.team1Squad) {
    console.log(`  takım 0 zafer: ${pct(r.meteor.team0WinRateWithout)}`);
  }
  console.log('  şampiyon   kadro  zafer  oran');
  for (const c of r.battle.champions) {
    console.log(
      `  ${c.championId.padEnd(9)} ${String(c.squads).padStart(6)} ${String(c.wins).padStart(6)}  ${pct(c.winRate)}`,
    );
  }
  console.log(`  ort. süre ${sec(r.battle.avgSeconds)} | süre dolan ${pct(r.battle.timeoutRate)}`);
  console.log(`  neden: ${dist(r.battle.reasons)}`);

  const m = r.meteor;
  console.log('\nMeteor (takım 0, ilk temasta rakip kalabalığına)');
  console.log(
    `  takım 0 zafer: meteorsuz ${pct(m.team0WinRateWithout)} → meteorlu ${pct(m.team0WinRateWith)} (fark ${((m.team0WinRateWith - m.team0WinRateWithout) * 100).toFixed(1)} puan)`,
  );
  console.log(
    `  atılan ${m.cast}/${r.matches} | isabet başına birim ${m.avgHits.toFixed(2)} | dönen: takım 0 lehine ${m.flippedToTeam0}, aleyhine ${m.flippedToTeam1}`,
  );

  const d = r.raid;
  console.log(
    `\nBaskın (kazanan, varsayılan köy, ${r.smartDrop ? 'akıllı bırakma' : 'tüm slotlar şerit ortasından ilk tick'}, sancaksız)`,
  );
  console.log(
    `  ort. ganimet altın ${Math.round(d.avgLoot.gold)}, odun ${Math.round(d.avgLoot.wood)} | belediye düşme ${pct(d.townHallRate)} | ort. süre ${sec(d.avgSeconds)}`,
  );
  console.log(`  neden: ${dist(d.reasons)}`);
  const defenses = Object.entries(d.defenseDamage)
    .sort((a, b) => b[1] - a[1])
    .map(([type, avg]) => `${type} ${Math.round(avg)}`)
    .join(', ');
  console.log(
    `  savunma hasarı (baskın başına): ${defenses || 'yok'} | en çok: ${d.topDefense ?? '-'}`,
  );
  console.log('  şampiyon   slot  yapı hasarı  ganimet altın/odun (slot başına)');
  for (const c of d.champions) {
    console.log(
      `  ${c.championId.padEnd(9)} ${String(c.slots).padStart(5)} ${String(Math.round(c.structureDamage)).padStart(12)}  ${Math.round(c.loot.gold)}/${Math.round(c.loot.wood)}`,
    );
  }
}
