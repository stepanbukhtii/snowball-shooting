/** Дебафф пивка: входящий урон от sourceId по targetId умножается на multiplier. */
export class StatusEffect {
  constructor(
    readonly kind: "pivko",
    readonly targetId: string,
    readonly sourceId: string,
    public timeLeft: number,
    readonly multiplier: number,
  ) {}

  get expired(): boolean {
    return this.timeLeft <= 0;
  }

  update(dt: number): void {
    this.timeLeft -= dt;
  }
}
