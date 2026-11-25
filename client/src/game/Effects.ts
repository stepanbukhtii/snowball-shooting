import * as THREE from "three";
import { GrenadeKind, GRENADE_PHYSICS, KALYAN, ProjectileKind, Vec3 } from "@arena/shared";

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  grow: number;
}

interface ServerVec {
  x: number;
  y: number;
  z: number;
}

interface ProjectileView {
  mesh: THREE.Object3D;
  kind: ProjectileKind;
}

interface ZoneView {
  group: THREE.Group;
  puffs: { sprite: THREE.Sprite; base: THREE.Vector3; phase: number }[];
}

const KIND_COLOR: Record<GrenadeKind, string> = {
  kalyan: "#9b7fd1",
  pivko: "#f0b429",
  cabbage: "#7cc85a",
  rooster: "#f5f0e6",
};

/** Всё, что рисуется поверх мира: снаряды, дым, капуста, частицы взрывов. */
export class Effects {
  private particles: Particle[] = [];
  private projectiles = new Map<string, ProjectileView>();
  private zones = new Map<string, ZoneView>();
  private pickups = new Map<string, { mesh: THREE.Mesh; age: number }>();
  private particleGeo = new THREE.SphereGeometry(1, 6, 4);
  private smokeTexture = softCircleTexture();
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {}

  // ---------- Снаряды ----------

  syncProjectiles(
    projectiles: Map<string, ServerVec & { kind: string; vx: number; vy: number; vz: number }>,
    sincePatch: number,
  ): void {
    for (const [id, view] of this.projectiles) {
      if (!projectiles.has(id)) {
        this.scene.remove(view.mesh);
        this.projectiles.delete(id);
      }
    }
    const t = Math.min(sincePatch, 0.1);
    for (const [id, p] of projectiles) {
      let view = this.projectiles.get(id);
      if (!view) {
        view = { mesh: makeProjectileMesh(p.kind as ProjectileKind), kind: p.kind as ProjectileKind };
        this.projectiles.set(id, view);
        this.scene.add(view.mesh);
      }
      // Экстраполяция между патчами сервера
      let y = p.y + p.vy * t;
      if (view.kind !== "snowball" && Math.abs(p.vy) > 1) y -= 0.5 * GRENADE_PHYSICS.gravity * t * t;
      view.mesh.position.set(p.x + p.vx * t, y, p.z + p.vz * t);
      if (view.kind !== "snowball") {
        view.mesh.rotation.x += 0.15;
        view.mesh.rotation.z += 0.1;
      }
    }
  }

  // ---------- Дым кальяна ----------

  syncZones(zones: Map<string, ServerVec & { radius: number; timeLeft: number }>): void {
    for (const [id, view] of this.zones) {
      if (!zones.has(id)) {
        this.scene.remove(view.group);
        this.zones.delete(id);
      }
    }
    for (const [id, z] of zones) {
      let view = this.zones.get(id);
      if (!view) {
        view = this.makeSmoke(z.radius);
        view.group.position.set(z.x, z.y, z.z);
        this.zones.set(id, view);
        this.scene.add(view.group);
      }
      const fadeIn = Math.min(1, (KALYAN.smokeDuration - z.timeLeft) * 3);
      const fadeOut = Math.min(1, z.timeLeft);
      const alpha = 0.55 * Math.min(fadeIn, fadeOut);
      for (const puff of view.puffs) {
        const a = this.time * 0.4 + puff.phase;
        puff.sprite.position.set(
          puff.base.x * Math.cos(a * 0.3) - puff.base.z * Math.sin(a * 0.3),
          puff.base.y + Math.sin(a) * 0.2,
          puff.base.x * Math.sin(a * 0.3) + puff.base.z * Math.cos(a * 0.3),
        );
        (puff.sprite.material as THREE.SpriteMaterial).opacity = alpha;
      }
    }
  }

  private makeSmoke(radius: number): ZoneView {
    const group = new THREE.Group();
    const puffs: ZoneView["puffs"] = [];
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTexture,
        color: i % 3 === 0 ? "#b59be0" : "#d9d3e6",
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      const s = radius * (0.6 + Math.random() * 0.5);
      sprite.scale.set(s, s, 1);
      const dir = new THREE.Vector3().randomDirection();
      dir.y = Math.abs(dir.y) * 0.6 - 0.1;
      const base = dir.multiplyScalar(radius * 0.7 * Math.cbrt(Math.random()));
      group.add(sprite);
      puffs.push({ sprite, base, phase: Math.random() * 10 });
    }
    return { group, puffs };
  }

  // ---------- Капуста ----------

  syncPickups(pickups: Map<string, ServerVec>): void {
    for (const [id, view] of this.pickups) {
      if (!pickups.has(id)) {
        this.scene.remove(view.mesh);
        this.pickups.delete(id);
      }
    }
    for (const [id, p] of pickups) {
      let view = this.pickups.get(id);
      if (!view) {
        const mesh = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.16, 0),
          new THREE.MeshStandardMaterial({ color: "#a8d86a", emissive: "#3c6b1c", emissiveIntensity: 0.4, flatShading: true }),
        );
        mesh.scale.set(1.3, 0.6, 1);
        mesh.castShadow = true;
        view = { mesh, age: 0 };
        this.pickups.set(id, view);
        this.scene.add(mesh);
      }
      const k = Math.min(1, view.age * 4);
      view.mesh.position.set(p.x, p.y + 0.15 + Math.sin(this.time * 3 + p.x) * 0.05 + (1 - k) * 0.8, p.z);
      view.mesh.rotation.y = this.time + p.z;
    }
  }

  // ---------- Разовые эффекты ----------

  explosion(kind: GrenadeKind, pos: Vec3): void {
    const color = KIND_COLOR[kind];
    this.flash(pos, color, kind === "pivko" ? 4 : 2);
    const count = kind === "kalyan" ? 10 : 30;
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 5);
      v.y = Math.abs(v.y) + 2;
      const c = kind === "pivko" && i % 2 ? "#ffffff" : color;
      this.spawnParticle(pos, v, c, 0.08 + Math.random() * 0.08, 0.6 + Math.random() * 0.6, 12);
    }
  }

  splat(pos: Vec3): void {
    for (let i = 0; i < 10; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(2 + Math.random() * 3);
      this.spawnParticle(pos, v, "#ffffff", 0.05 + Math.random() * 0.05, 0.4, 12);
    }
  }

  feathers(pos: Vec3): void {
    for (let i = 0; i < 25; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(1.5 + Math.random() * 2);
      v.y = Math.abs(v.y) + 1;
      const c = i % 5 === 0 ? "#d8261c" : "#f5f0e6";
      this.spawnParticle([pos[0], pos[1] + 0.4, pos[2]], v, c, 0.05, 1.2 + Math.random(), 2);
    }
  }

  private flash(pos: Vec3, color: string, radius: number): void {
    const mesh = new THREE.Mesh(
      this.particleGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }),
    );
    mesh.position.set(...pos);
    mesh.scale.setScalar(0.3);
    this.scene.add(mesh);
    this.particles.push({ mesh, vel: new THREE.Vector3(), life: 0.35, maxLife: 0.35, gravity: 0, grow: radius });
  }

  private spawnParticle(pos: Vec3, vel: THREE.Vector3, color: string, size: number, life: number, gravity: number): void {
    const mesh = new THREE.Mesh(this.particleGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    mesh.position.set(...pos);
    mesh.scale.setScalar(size);
    this.scene.add(mesh);
    this.particles.push({ mesh, vel, life, maxLife: life, gravity, grow: 0 });
  }

  update(dt: number): void {
    this.time += dt;
    for (const v of this.pickups.values()) v.age += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const k = p.life / p.maxLife;
      if (p.grow > 0) {
        p.mesh.scale.setScalar(p.grow * (1 - k * k) + 0.3);
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < 0.02) {
          p.mesh.position.y = 0.02;
          p.vel.multiplyScalar(0.5);
        }
      }
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 2) * (p.grow > 0 ? 0.6 : 1);
    }
  }
}

export function makeProjectileMesh(kind: ProjectileKind): THREE.Object3D {
  const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });
  let obj: THREE.Object3D;
  switch (kind) {
    case "snowball":
      obj = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), std("#ffffff", { roughness: 1 }));
      break;
    case "kalyan": {
      const g = new THREE.Group();
      const flask = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), std("#6f4fb3", { transparent: true, opacity: 0.85 }));
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3), std("#c0c0c0", { metalness: 0.8 }));
      stem.position.y = 0.2;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.04, 0.07), std("#8b4a2b"));
      bowl.position.y = 0.36;
      g.add(flask, stem, bowl);
      obj = g;
      break;
    }
    case "pivko": {
      const g = new THREE.Group();
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.26, 10), std("#7a4a12", { transparent: true, opacity: 0.9 }));
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.12, 8), std("#7a4a12"));
      neck.position.y = 0.19;
      const label = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.1, 10), std("#f0d36a"));
      g.add(bottle, neck, label);
      obj = g;
      break;
    }
    case "cabbage":
      obj = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), std("#8fcf5e", { flatShading: true }));
      break;
    case "rooster": {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), std("#f5f0e6"));
      const comb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.1), std("#d8261c"));
      comb.position.y = 0.16;
      g.add(body, comb);
      obj = g;
      break;
    }
  }
  obj.traverse((o) => (o.castShadow = true));
  return obj;
}

function softCircleTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.5)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
