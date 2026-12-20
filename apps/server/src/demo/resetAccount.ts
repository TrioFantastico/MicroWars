import { pathToFileURL } from 'node:url';
import { balance as gameBalance, createDefaultVillage, type Balance } from '@microwars/shared';
import { createDb, type Db } from '../db/client.js';
import type { PlayerProfile } from '../db/players.js';
import { splitVillage } from '../village.js';

const DEMO_GOLD = 2000;
const DEMO_WOOD = 5000;

interface AccountState extends PlayerProfile {
  village: { buildings: unknown; defenses: unknown } | null;
}

interface ResetPlan {
  before: AccountState;
  after: AccountState;
}

export async function resetDemoAccount(
  db: Db,
  balance: Balance,
  playerId: string,
  options: { write: boolean; preview?: (plan: ResetPlan) => void },
): Promise<ResetPlan | null> {
  return db.$transaction(async (tx) => {
    // Savunma yükseltmesiyle aynı sıra: önce köy, sonra oyuncu.
    await tx.$queryRaw`SELECT 1 FROM "Village" WHERE "playerId" = ${playerId} FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM "Player" WHERE "id" = ${playerId} FOR UPDATE`;
    const where = { id: playerId };
    const before = await tx.player.findUnique({
      where,
      select: {
        id: true,
        name: true,
        gold: true,
        wood: true,
        champions: { select: { championId: true, level: true }, orderBy: { championId: 'asc' } },
        village: { select: { buildings: true, defenses: true } },
      },
    });
    if (!before) return null;

    const champions = Object.keys(balance.champions)
      .filter((id) => balance.champions[id]?.unlockCost === 0)
      .sort()
      .map((championId) => ({ championId, level: 1 }));
    const village = splitVillage(createDefaultVillage(balance).structures, balance);
    const resources = { gold: DEMO_GOLD, wood: DEMO_WOOD };
    const plan = { before, after: { ...before, ...resources, champions, village } };
    options.preview?.(plan);
    if (options.write) {
      await tx.player.update({ where, data: resources });
      await tx.ownedChampion.deleteMany({ where: { playerId } });
      await tx.ownedChampion.createMany({ data: champions.map((c) => ({ playerId, ...c })) });
      await tx.village.upsert({
        where: { playerId },
        create: { playerId, ...village },
        update: village,
      });
    }
    return plan;
  });
}

export function parseArgs(argv: string[]) {
  let playerId: string | undefined;
  let write = false;
  for (const arg of argv) {
    if (arg === '--yes') {
      if (write) throw new Error('--yes yalnızca bir kez verilebilir.');
      write = true;
    } else if (arg.startsWith('-')) {
      throw new Error('Bilinmeyen bayrak. Yalnızca --yes kullanılabilir.');
    } else {
      if (playerId) throw new Error('Yalnızca bir oyuncu kimliği verin.');
      if (!arg.trim()) throw new Error('Oyuncu kimliği boş olamaz.');
      playerId = arg;
    }
  }
  if (!playerId) throw new Error('Oyuncu kimliği gerekli.');
  return { playerId, write };
}

function printState(title: string, state: AccountState) {
  const defenses = state.village?.defenses;
  const levels = Array.isArray(defenses)
    ? defenses.map((d) => `${d?.id ?? '?'} (seviye ${d?.level ?? 1})`).join(', ')
    : state.village
      ? 'okunamadı'
      : 'köy yok';
  console.log(title);
  console.log(
    `Kimlik: ${state.id}, ad: ${JSON.stringify(state.name)}, altın: ${state.gold}, odun: ${state.wood}`,
  );
  console.log(
    'Şampiyonlar:',
    state.champions.map((c) => `${c.championId} (seviye ${c.level})`).join(', ') || 'yok',
  );
  console.log('Savunmalar:', levels || 'yok');
}

export async function main(argv: string[]) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error((error as Error).message);
    console.error('Kullanım: node dist/demo/resetAccount.js <oyuncu-id> [--yes]');
    process.exitCode = 1;
    return;
  }

  try {
    const db = createDb();
    try {
      const plan = await resetDemoAccount(db, gameBalance, args.playerId, {
        write: args.write,
        preview({ before, after }) {
          printState('Mevcut durum', before);
          printState('Hedef', after);
        },
      });
      if (!plan) {
        console.error('Oyuncu bulunamadı.');
        process.exitCode = 1;
        return;
      }
      console.log(args.write ? 'Hesap sıfırlandı.' : 'Önizleme: yazılmadı, --yes ekle.');
    } finally {
      await db.$disconnect();
    }
  } catch {
    // Bağlantı hataları gizli bilgiler içerebilir.
    console.error('İşlem başarısız. Veritabanı ayarlarını ve bağlantıyı kontrol edin.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
