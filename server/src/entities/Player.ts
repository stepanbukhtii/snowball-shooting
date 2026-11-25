import {
  CharacterDef,
  InputMsg,
  INPUT_DT,
  KinematicBody,
  PLAYER,
  stepBody,
  MoveParams,
} from "@arena/shared";
import { PlayerState } from "../schema";

export const PLAYER_MOVE: MoveParams = {
  speed: PLAYER.speed,
  jumpSpeed: PLAYER.jumpSpeed,
  gravity: PLAYER.gravity,
  radius: PLAYER.radius,
  height: PLAYER.height,
};

/** Нормальный темп — 3 шага ввода за тик; запас на джиттер сети. */
const MAX_INPUTS_PER_TICK = 8;
const MAX_QUEUED_INPUTS = 30;

export class Player {
  readonly body: KinematicBody = { x: 0, y: 0, z: 0, vy: 0, onGround: false };
  hp: number = PLAYER.maxHp;
  alive = true;
  respawnTimer = 0;
  snowCd = 0;
  grenadeCd = 0;
  yaw = 0;
  private inputs: InputMsg[] = [];

  constructor(
    readonly id: string,
    readonly name: string,
    readonly character: CharacterDef,
    readonly state: PlayerState,
  ) {}

  queueInputs(msgs: InputMsg[]): void {
    for (const m of msgs) {
      if (!m || typeof m.s !== "number" || m.s <= this.state.lastSeq) continue;
      this.inputs.push({
        s: m.s,
        f: Number(m.f) || 0,
        r: Number(m.r) || 0,
        j: !!m.j,
        yaw: Number.isFinite(m.yaw) ? m.yaw : this.yaw,
      });
    }
    if (this.inputs.length > MAX_QUEUED_INPUTS) {
      this.inputs.splice(0, this.inputs.length - MAX_QUEUED_INPUTS);
    }
  }

  /** Обрабатывает накопленный ввод. Возвращает true, если пора респавниться. */
  update(dt: number): boolean {
    this.snowCd = Math.max(0, this.snowCd - dt);
    this.grenadeCd = Math.max(0, this.grenadeCd - dt);

    const batch = this.inputs.splice(0, MAX_INPUTS_PER_TICK);
    for (const input of batch) {
      if (this.alive) {
        this.yaw = input.yaw;
        stepBody(this.body, { f: input.f, r: input.r, jump: input.j, yaw: input.yaw }, INPUT_DT, PLAYER_MOVE);
      }
      this.state.lastSeq = input.s;
    }

    if (!this.alive) {
      this.respawnTimer -= dt;
      return this.respawnTimer <= 0;
    }
    return false;
  }

  syncState(): void {
    const s = this.state;
    s.x = this.body.x;
    s.y = this.body.y;
    s.z = this.body.z;
    s.vy = this.body.vy;
    s.yaw = this.yaw;
    s.hp = this.hp;
    s.alive = this.alive;
    s.snowCd = this.snowCd;
    s.grenadeCd = this.grenadeCd;
    s.respawnIn = this.alive ? 0 : Math.max(0, this.respawnTimer);
  }
}
