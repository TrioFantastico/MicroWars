import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { balance, ROOM_NAME } from '@microwars/shared';
import { config } from './config.js';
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

const server = new Server({
  transport: new WebSocketTransport(),
  express: (app) => registerHttpRoutes(app, players),
});

server.define(ROOM_NAME, createMatchRoom({ players, matches, raids, balance }));

await server.listen(config.port);
console.log(`MicroWars sunucusu: http://localhost:${config.port}/health`);
