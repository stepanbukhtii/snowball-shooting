import RAPIER from "@dimforge/rapier3d-compat";
import { Server, matchMaker } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, SERVER_PORT } from "@arena/shared";
import { ArenaRoom } from "./game/ArenaRoom";

async function main(): Promise<void> {
  await RAPIER.init();

  const gameServer = new Server({ transport: new WebSocketTransport() });
  gameServer.define(ROOM_NAME, ArenaRoom);
  await gameServer.listen(SERVER_PORT);
  await matchMaker.createRoom(ROOM_NAME, {});
  console.log(`Grenade Arena server: ws://localhost:${SERVER_PORT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
