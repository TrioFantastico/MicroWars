import './checkEnv.js'; // İlk import: ortam eksikse hiçbir şey başlamadan durur.
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { balance, ROOM_NAME } from '@microwars/shared';
import { config } from './config.js';
import { restrictOrigins } from './cors.js';
import { createDb } from './db/client.js';
import { createMatchStore } from './db/matches.js';
import { createPlayerStore } from './db/players.js';
import { createRaidStore } from './db/raids.js';
import { registerHttpRoutes } from './http.js';
import { createMatchRoom } from './rooms/MatchRoom.js';

if (!config.sessionSecret) {
  throw new Error(
    'SESSION_SECRET tanımlı değil: .env.example dosyasındaki satırı .env dosyana ekle',
  );
}

const db = createDb();
const players = createPlayerStore(db, balance);
const matches = createMatchStore(db);
const raids = createRaidStore(db, balance);

// Geliştirmede her adres kabul edilir. Yayında liste boş olamaz: checkEnv denetler.
const [firstOrigin, ...otherOrigins] = config.isProduction ? config.clientOrigins : [];
const beforeUpgrade = firstOrigin ? restrictOrigins([firstOrigin, ...otherOrigins]) : undefined;

const server = new Server({
  transport: new WebSocketTransport({ beforeUpgrade }),
  express: (app) => registerHttpRoutes(app, players),
});

// mode: hızlı maç odaları yalnız birbirine eşleşir. Kodlu odalar zaten listelenmez.
server.define(ROOM_NAME, createMatchRoom({ players, matches, raids, balance })).filterBy(['mode']);

await server.listen(config.port);
console.log(`MicroWars sunucusu: http://localhost:${config.port}/health`);
