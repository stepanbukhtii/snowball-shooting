import RAPIER from "@dimforge/rapier3d-compat";
import { ProjectileKind, GrenadeKind, Vec3 } from "@arena/shared";
import { ProjectileState } from "../schema";

/**
 * Снаряд. Снежок летит прямо и считается вручную (raycast в Game),
 * граната — динамическое тело Rapier с отскоками, срабатывает по таймеру.
 */
export class Projectile {
  dead = false;
  pos: Vec3;
  vel: Vec3;

  constructor(
    readonly id: string,
    readonly kind: ProjectileKind,
    readonly ownerId: string,
    pos: Vec3,
    vel: Vec3,
    public timeLeft: number, // время жизни снежка или запал гранаты
    readonly state: ProjectileState,
    readonly body: RAPIER.RigidBody | null,
  ) {
    this.pos = [...pos];
    this.vel = [...vel];
    state.kind = kind;
    state.ownerId = ownerId;
    this.sync();
  }

  get isGrenade(): boolean {
    return this.kind !== "snowball";
  }

  get grenadeKind(): GrenadeKind {
    return this.kind as GrenadeKind;
  }

  /** Подтягивает позицию из физического тела (для гранат). */
  readBody(): void {
    if (!this.body) return;
    const t = this.body.translation();
    const v = this.body.linvel();
    this.pos = [t.x, t.y, t.z];
    this.vel = [v.x, v.y, v.z];
  }

  sync(): void {
    const s = this.state;
    s.x = this.pos[0];
    s.y = this.pos[1];
    s.z = this.pos[2];
    s.vx = this.vel[0];
    s.vy = this.vel[1];
    s.vz = this.vel[2];
  }
}
