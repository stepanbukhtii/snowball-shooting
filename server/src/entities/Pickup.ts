import { PickupState } from "../schema";

/** Кусочек квашеной капусты. */
export class Pickup {
  consumed = false;

  constructor(
    readonly id: string,
    readonly ownerId: string,
    readonly x: number,
    readonly y: number,
    readonly z: number,
    public timeLeft: number,
    readonly state: PickupState,
  ) {
    state.ownerId = ownerId;
    state.x = x;
    state.y = y;
    state.z = z;
  }

  get expired(): boolean {
    return this.consumed || this.timeLeft <= 0;
  }

  update(dt: number): void {
    this.timeLeft -= dt;
  }
}
