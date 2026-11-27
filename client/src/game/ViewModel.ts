import * as THREE from "three";
import { CHARACTERS, CharacterId, ProjectileKind, ThrowSlot } from "@arena/shared";
import { makeProjectileMesh } from "./Effects";

// Положение руки в пространстве камеры (вправо, вниз, вперёд)
const REST = new THREE.Vector3(0.32, -0.3, -0.55);
const WINDUP = new THREE.Vector3(0.38, -0.12, -0.35);
const THRUST = new THREE.Vector3(0.12, -0.18, -0.9);
const LOWERED = new THREE.Vector3(0.32, -0.75, -0.5);

/** Слой, в котором рисуется рука: отдельным проходом поверх мира (см. Game.render). */
export const VIEWMODEL_LAYER = 1;

// Масштаб и высота предмета над ладонью: гранаты крупнее снежка
const HOLD: Record<ProjectileKind, { scale: number; y: number }> = {
  snowball: { scale: 1, y: 0.04 },
  kalyan: { scale: 0.6, y: 0.1 },
  pivko: { scale: 0.9, y: 0.12 },
  cabbage: { scale: 0.75, y: 0.1 },
  rooster: { scale: 0.75, y: 0.1 },
};

/** Рука от первого лица с выбранным снежком/гранатой. Крепится к камере. */
export class ViewModel {
  readonly root = new THREE.Group();
  private hand = new THREE.Group();
  private items: Record<ThrowSlot, THREE.Object3D>;
  private bobPhase = 0;
  private throwAnim = 0;
  private pos = REST.clone();

  constructor(characterId: string) {
    const def = CHARACTERS[characterId as CharacterId] ?? CHARACTERS.artem;
    const sleeve = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: "#f1c9a5", roughness: 0.8 });

    // Предплечье тянется от кисти назад-вниз к краю экрана
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.45, 4, 10), sleeve);
    arm.rotation.x = Math.PI / 2 - 0.35;
    arm.position.set(0.04, -0.12, 0.25);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), skin);
    palm.scale.set(1, 0.8, 1.1);
    palm.position.set(0, -0.05, 0.02);
    this.hand.add(arm, palm);

    const kinds: Record<ThrowSlot, ProjectileKind> = { 1: "snowball", 2: def.grenade as ProjectileKind };
    this.items = { 1: makeProjectileMesh(kinds[1]), 2: makeProjectileMesh(kinds[2]) };
    for (const slot of [1, 2] as ThrowSlot[]) {
      const item = this.items[slot];
      const hold = HOLD[kinds[slot]];
      item.position.set(0, hold.y, -0.02);
      item.scale.setScalar(hold.scale);
      if (slot === 2) item.rotation.y = -0.6; // граната чуть развёрнута к камере
      item.traverse((o) => (o.castShadow = false));
      this.hand.add(item);
    }

    this.root.add(this.hand);
    // Рука рисуется отдельным проходом поверх мира, чтобы не проваливаться в стены
    this.root.traverse((o) => o.layers.set(VIEWMODEL_LAYER));
  }

  triggerThrow(): void {
    this.throwAnim = 1;
  }

  /**
   * windup — 0..1 замах; ready — перезарядка выбранного слота закончена.
   */
  update(dt: number, slot: ThrowSlot, windup: number, ready: boolean, speed: number, alive: boolean): void {
    this.root.visible = alive;
    this.throwAnim = Math.max(0, this.throwAnim - dt * 4);

    this.items[1].visible = slot === 1;
    this.items[2].visible = slot === 2;
    // Предмет в руке — только если его можно бросить (снаряд «улетел» и ещё не перезарядился)
    const holding = ready && this.throwAnim === 0;
    this.items[slot].visible = holding || windup > 0;

    let target: THREE.Vector3;
    if (this.throwAnim > 0) target = THRUST.clone().lerp(LOWERED, 1 - this.throwAnim);
    else if (windup > 0) target = REST.clone().lerp(WINDUP, Math.min(1, windup));
    else if (!ready) target = LOWERED;
    else target = REST;

    // Покачивание при ходьбе
    if (speed > 0.5) this.bobPhase += dt * speed * 1.6;
    const bob = Math.min(1, speed / 6);
    const k = Math.min(1, dt * (this.throwAnim > 0 ? 30 : 14));
    this.pos.lerp(target, k);
    this.hand.position.set(
      this.pos.x + Math.cos(this.bobPhase) * 0.02 * bob,
      this.pos.y + Math.abs(Math.sin(this.bobPhase)) * 0.025 * bob,
      this.pos.z,
    );
    this.hand.rotation.x = windup > 0 ? Math.min(1, windup) * 0.5 : this.throwAnim * -0.6;
    if (slot === 1) this.items[1].rotation.y += dt * 0.5;
  }
}
