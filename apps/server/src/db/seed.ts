import { balance } from '@microwars/shared';
import { createDb } from './client.js';
import { newPlayerData } from './newPlayer.js';

// Geliştirme verisi. Tekrar çalıştırılabilir: var olan oyuncuya dokunmaz.
const SEED_PLAYERS = [
  { deviceId: 'seed-device-1', name: 'Oyuncu 1' },
  { deviceId: 'seed-device-2', name: 'Oyuncu 2' },
  { deviceId: 'seed-device-3', name: 'Oyuncu 3' },
];

const db = createDb();
try {
  for (const player of SEED_PLAYERS) {
    await db.player.upsert({
      where: { deviceId: player.deviceId },
      create: newPlayerData(player, balance),
      update: {},
    });
  }
  console.log(`Seed tamam: ${SEED_PLAYERS.length} oyuncu`);
} finally {
  await db.$disconnect();
}
