import { KinematicBody, MoveParams, ROOSTER } from "@arena/shared";
import { NpcState } from "../schema";

export const ROOSTER_MOVE: MoveParams = {
  speed: ROOSTER.speed,
  jumpSpeed: ROOSTER.jumpSpeed,
  gravity: 22,
  radius: ROOSTER.radius,
  height: ROOSTER.height,
};

/** Петух Степана. Логика поиска цели и атаки — в Game.updateNpc. */
export class Npc {
  readonly body: KinematicBody;
  hp: number = ROOSTER.hp;
  attackCd = 0;
  yaw = 0;
  targetId = "";

  constructor(
    readonly id: string,
    readonly ownerId: string,
    x: number,
    y: number,
    z: number,
    readonly state: NpcState,
  ) {
    this.body = { x, y, z, vy: 0, onGround: false };
    state.kind = "rooster";
    state.ownerId = ownerId;
    state.maxHp = ROOSTER.hp;
    this.sync();
  }

  get dead(): boolean {
    return this.hp <= 0;
  }

  sync(): void {
    const s = this.state;
    s.x = this.body.x;
    s.y = this.body.y;
    s.z = this.body.z;
    s.yaw = this.yaw;
    s.hp = Math.max(0, this.hp);
  }
}
