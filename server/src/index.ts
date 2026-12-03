import http from "node:http";
import RAPIER from "@dimforge/rapier3d-compat";
import { Server, matchMaker } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, SERVER_PORT } from "@arena/shared";
import { ArenaRoom } from "./game/ArenaRoom";
import { serveClient } from "./static";

// Хостинги (Render и т.п.) задают порт через переменную окружения PORT
const PORT = Number(process.env.PORT) || SERVER_PORT;

async function main(): Promise<void> {
  await RAPIER.init();

  // Один HTTP-сервер на всё: собранный клиент, матчмейкинг Colyseus и WebSocket
  const httpServer = http.createServer(serveClient);
  const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
  gameServer.define(ROOM_NAME, ArenaRoom);
  await gameServer.listen(PORT);
  await matchMaker.createRoom(ROOM_NAME, {});
  console.log(`Grenade Arena server: http://localhost:${PORT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
