import { ZoneState } from "../schema";

/** Облако дыма кальяна. */
export class Zone {
  constructor(
    readonly id: string,
    readonly ownerId: string,
    readonly x: number,
    readonly y: number,
    readonly z: number,
    readonly radius: number,
    readonly dps: number,
    public timeLeft: number,
    readonly state: ZoneState,
  ) {
    state.ownerId = ownerId;
    state.x = x;
    state.y = y;
    state.z = z;
    state.radius = radius;
    state.timeLeft = timeLeft;
  }

  get expired(): boolean {
    return this.timeLeft <= 0;
  }

  contains(px: number, py: number, pz: number): boolean {
    const dx = px - this.x;
    const dy = py - this.y;
    const dz = pz - this.z;
    return dx * dx + dy * dy + dz * dz <= this.radius * this.radius;
  }

  update(dt: number): void {
    this.timeLeft -= dt;
    this.state.timeLeft = Math.max(0, this.timeLeft);
  }
}
