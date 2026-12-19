import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '@microwars/shared';
import { config } from './config.js';
import { registerHttpRoutes } from './http.js';
import { MatchRoom } from './rooms/MatchRoom.js';

const server = new Server({
  transport: new WebSocketTransport(),
  express: registerHttpRoutes,
});

server.define(ROOM_NAME, MatchRoom);

await server.listen(config.port);
console.log(`MicroWars sunucusu: http://localhost:${config.port}/health`);
