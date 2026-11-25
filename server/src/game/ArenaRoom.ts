import { Client, Room } from "colyseus";
import { JoinOptions, MAX_CLIENTS, MSG, TICK_RATE, ThrowMsg } from "@arena/shared";
import { ArenaState } from "../schema";
import { Game } from "./Game";

/** Единственная постоянная комната арены. */
export class ArenaRoom extends Room<ArenaState> {
  maxClients = MAX_CLIENTS;

  private game!: Game;

  onCreate(): void {
    this.autoDispose = false;
    this.setState(new ArenaState());
    this.game = new Game(this.state, {
      fx: (msg) => this.broadcast(MSG.fx, msg),
      kill: (msg) => this.broadcast(MSG.kill, msg),
    });
    this.setPatchRate(1000 / TICK_RATE);
    this.setSimulationInterval((deltaMs) => {
      this.game.update(Math.min(deltaMs, 100) / 1000);
    }, 1000 / TICK_RATE);

    this.onMessage(MSG.input, (client, msg) => this.game.handleInput(client.sessionId, msg));
    this.onMessage(MSG.throw, (client, msg: ThrowMsg) => this.game.handleThrow(client.sessionId, msg));
  }

  onJoin(client: Client, options: JoinOptions): void {
    const p = this.game.addPlayer(client.sessionId, options);
    console.log(`+ ${p.name} (${p.character.name}) [${client.sessionId}]`);
  }

  onLeave(client: Client): void {
    const p = this.game.players.get(client.sessionId);
    this.game.removePlayer(client.sessionId);
    console.log(`- ${p?.name ?? client.sessionId}`);
  }
}
