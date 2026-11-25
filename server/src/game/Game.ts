import RAPIER from "@dimforge/rapier3d-compat";
import {
  CABBAGE,
  CHARACTERS,
  CHARACTER_IDS,
  CharacterId,
  FxMsg,
  GRENADE_COOLDOWN,
  GRENADE_FUSE,
  GRENADE_PHYSICS,
  GrenadeKind,
  InputMsg,
  JoinOptions,
  KALYAN,
  KillMsg,
  MAP,
  MAX_NAME_LENGTH,
  PIVKO,
  PLAYER,
  ROOSTER,
  SNOWBALL,
  ThrowMsg,
  Vec3,
  forwardFromYaw,
  groundHeightAt,
  raycastMap,
  rayCapsule,
  stepBody,
  throwOrigin,
} from "@arena/shared";
import { ArenaState, NpcState, PickupState, PlayerState, ProjectileState, ZoneState } from "../schema";
import { Player } from "../entities/Player";
import { Projectile } from "../entities/Projectile";
import { Zone } from "../entities/Zone";
import { Pickup } from "../entities/Pickup";
import { Npc, ROOSTER_MOVE } from "../entities/Npc";
import { StatusEffect } from "../entities/StatusEffect";

export interface GameEvents {
  fx(msg: FxMsg): void;
  kill(msg: KillMsg): void;
}

type Weapon = KillMsg["weapon"];

const PHYSICS_SUBSTEPS = 3;

export class Game {
  readonly world: RAPIER.World;
  readonly players = new Map<string, Player>();
  readonly projectiles = new Map<string, Projectile>();
  readonly zones = new Map<string, Zone>();
  readonly pickups = new Map<string, Pickup>();
  readonly npcs = new Map<string, Npc>();
  private effects: StatusEffect[] = [];
  private nextId = 1;

  constructor(
    readonly state: ArenaState,
    private readonly events: GameEvents,
  ) {
    this.world = new RAPIER.World({ x: 0, y: -GRENADE_PHYSICS.gravity, z: 0 });
    for (const b of MAP.boxes) {
      const desc = RAPIER.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2)
        .setTranslation(b.pos[0], b.pos[1], b.pos[2])
        .setFriction(GRENADE_PHYSICS.friction)
        .setRestitution(GRENADE_PHYSICS.restitution);
      this.world.createCollider(desc);
    }
  }

  private newId(prefix: string): string {
    return `${prefix}${this.nextId++}`;
  }

  // ---------- Игроки ----------

  addPlayer(id: string, options: Partial<JoinOptions> | undefined): Player {
    const rawName = typeof options?.name === "string" ? options.name.trim() : "";
    const name = (rawName || "Игрок").slice(0, MAX_NAME_LENGTH);
    const charId: CharacterId = CHARACTER_IDS.includes(options?.character as CharacterId)
      ? (options!.character as CharacterId)
      : "artem";
    const state = new PlayerState();
    state.name = name;
    state.character = charId;
    const player = new Player(id, name, CHARACTERS[charId], state);
    this.players.set(id, player);
    this.state.players.set(id, state);
    this.respawn(player);
    return player;
  }

  removePlayer(id: string): void {
    this.players.delete(id);
    this.state.players.delete(id);
    this.effects = this.effects.filter((e) => e.targetId !== id && e.sourceId !== id);
    this.killNpcsOf(id);
    for (const z of this.zones.values()) if (z.ownerId === id) z.timeLeft = 0;
  }

  handleInput(id: string, msgs: unknown): void {
    const p = this.players.get(id);
    if (!p || !Array.isArray(msgs)) return;
    p.queueInputs(msgs as InputMsg[]);
  }

  private respawn(p: Player): void {
    const spawn = this.pickSpawn(p.id);
    p.body.x = spawn.pos[0];
    p.body.y = spawn.pos[1];
    p.body.z = spawn.pos[2];
    p.body.vy = 0;
    p.body.onGround = false;
    p.yaw = spawn.yaw;
    p.hp = PLAYER.maxHp;
    p.alive = true;
    p.snowCd = 0;
    p.grenadeCd = 0;
    p.syncState();
  }

  /** Спавн, максимально удалённый от живых соперников (с небольшой случайностью). */
  private pickSpawn(selfId: string) {
    const others = [...this.players.values()].filter((o) => o.id !== selfId && o.alive);
    let best = MAP.spawns[0];
    let bestScore = -Infinity;
    for (const s of MAP.spawns) {
      let minDist = 1000;
      for (const o of others) {
        minDist = Math.min(minDist, Math.hypot(o.body.x - s.pos[0], o.body.z - s.pos[2]));
      }
      const score = minDist + Math.random() * 6;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  // ---------- Бросок ----------

  handleThrow(id: string, msg: ThrowMsg): void {
    const p = this.players.get(id);
    if (!p || !p.alive || !msg || !Array.isArray(msg.dir)) return;
    const [dx, dy, dz] = msg.dir.map(Number);
    const len = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(len) || len < 1e-3) return;
    const dir: Vec3 = [dx / len, dy / len, dz / len];

    // Точка броска; если она за стеной (игрок уткнулся в стену) — бросаем от головы.
    const head: Vec3 = [p.body.x, p.body.y + PLAYER.throwHeight, p.body.z];
    let origin = throwOrigin(p.body.x, p.body.y, p.body.z, p.yaw, PLAYER.throwHeight, PLAYER.throwForward);
    const [fx, fz] = forwardFromYaw(p.yaw);
    if (raycastMap(head[0], head[1], head[2], fx, 0, fz, PLAYER.throwForward + 0.2) !== null) origin = head;

    if (msg.slot === 1) {
      if (p.snowCd > 0) return;
      p.snowCd = SNOWBALL.cooldown;
      const vel: Vec3 = [dir[0] * SNOWBALL.speed, dir[1] * SNOWBALL.speed, dir[2] * SNOWBALL.speed];
      this.spawnProjectile("snowball", p.id, origin, vel, SNOWBALL.lifetime, null);
    } else if (msg.slot === 2) {
      if (p.grenadeCd > 0) return;
      p.grenadeCd = GRENADE_COOLDOWN;
      const kind = p.character.grenade;
      const s = GRENADE_PHYSICS.speed;
      const vel: Vec3 = [dir[0] * s, dir[1] * s + GRENADE_PHYSICS.upBoost, dir[2] * s];
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(origin[0], origin[1], origin[2])
          .setLinvel(vel[0], vel[1], vel[2])
          .setLinearDamping(0.1)
          .setAngularDamping(1.5)
          .setCcdEnabled(true),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.ball(GRENADE_PHYSICS.radius)
          .setRestitution(GRENADE_PHYSICS.restitution)
          .setFriction(GRENADE_PHYSICS.friction)
          .setDensity(2),
        body,
      );
      this.spawnProjectile(kind, p.id, origin, vel, GRENADE_FUSE[kind], body);
    }
  }

  private spawnProjectile(
    kind: Projectile["kind"],
    ownerId: string,
    pos: Vec3,
    vel: Vec3,
    timeLeft: number,
    body: RAPIER.RigidBody | null,
  ): void {
    const id = this.newId("p");
    const state = new ProjectileState();
    const proj = new Projectile(id, kind, ownerId, pos, vel, timeLeft, state, body);
    this.projectiles.set(id, proj);
    this.state.projectiles.set(id, state);
  }

  // ---------- Урон ----------

  private damageMultiplier(targetId: string, attackerId: string): number {
    let m = 1;
    for (const e of this.effects) {
      if (e.targetId === targetId && e.sourceId === attackerId && !e.expired) m *= e.multiplier;
    }
    return m;
  }

  damagePlayer(target: Player, amount: number, attackerId: string, weapon: Weapon, showHit = true): void {
    if (!target.alive || target.id === attackerId) return;
    const dmg = amount * this.damageMultiplier(target.id, attackerId);
    target.hp -= dmg;
    if (showHit) {
      this.events.fx({
        type: "hit",
        targetId: target.id,
        amount: Math.round(dmg),
        pos: [target.body.x, target.body.y + PLAYER.height, target.body.z],
      });
    }
    if (target.hp <= 0) this.killPlayer(target, attackerId, weapon);
  }

  private healPlayer(target: Player, amount: number): void {
    if (!target.alive) return;
    const before = target.hp;
    target.hp = Math.min(PLAYER.maxHp, target.hp + amount);
    if (target.hp > before) this.events.fx({ type: "heal", targetId: target.id, amount: Math.round(target.hp - before) });
  }

  private killPlayer(target: Player, attackerId: string, weapon: Weapon): void {
    target.hp = 0;
    target.alive = false;
    target.respawnTimer = PLAYER.respawnTime;
    target.state.deaths++;
    const killer = this.players.get(attackerId);
    if (killer && killer !== target) killer.state.kills++;
    this.effects = this.effects.filter((e) => e.targetId !== target.id);
    this.killNpcsOf(target.id);
    this.events.kill({
      killerId: attackerId,
      killerName: killer?.name ?? "?",
      victimId: target.id,
      victimName: target.name,
      weapon,
    });
  }

  private damageNpc(npc: Npc, amount: number, attackerId: string): void {
    if (npc.dead || npc.ownerId === attackerId) return;
    npc.hp -= amount;
    if (npc.dead) this.removeNpc(npc);
  }

  private killNpcsOf(ownerId: string): void {
    for (const npc of [...this.npcs.values()]) if (npc.ownerId === ownerId) this.removeNpc(npc);
  }

  private removeNpc(npc: Npc): void {
    npc.hp = 0;
    if (!this.npcs.delete(npc.id)) return;
    this.state.npcs.delete(npc.id);
    this.events.fx({ type: "npcDied", pos: [npc.body.x, npc.body.y, npc.body.z] });
  }

  // ---------- Тик ----------

  update(dt: number): void {
    // 1. Игроки: ввод и респаун
    for (const p of this.players.values()) {
      if (p.update(dt)) this.respawn(p);
    }

    // 2. Физика гранат
    this.world.timestep = dt / PHYSICS_SUBSTEPS;
    for (let i = 0; i < PHYSICS_SUBSTEPS; i++) this.world.step();

    // 3. Снаряды
    for (const proj of [...this.projectiles.values()]) this.updateProjectile(proj, dt);

    // 4. Зоны дыма
    for (const zone of [...this.zones.values()]) this.updateZone(zone, dt);

    // 5. Капуста
    for (const pickup of [...this.pickups.values()]) this.updatePickup(pickup, dt);

    // 6. Петухи
    for (const npc of [...this.npcs.values()]) this.updateNpc(npc, dt);

    // 7. Статус-эффекты
    for (const e of this.effects) e.update(dt);
    this.effects = this.effects.filter((e) => !e.expired);

    // 8. Синхронизация состояния
    for (const p of this.players.values()) {
      const mark = this.effects.find((e) => e.targetId === p.id);
      p.state.markedBy = mark ? mark.sourceId : "";
      p.state.markedTime = mark ? mark.timeLeft : 0;
      p.syncState();
    }
  }

  private removeProjectile(proj: Projectile): void {
    proj.dead = true;
    if (proj.body) this.world.removeRigidBody(proj.body);
    this.projectiles.delete(proj.id);
    this.state.projectiles.delete(proj.id);
  }

  private updateProjectile(proj: Projectile, dt: number): void {
    proj.timeLeft -= dt;
    if (proj.isGrenade) {
      proj.readBody();
      proj.sync();
      if (proj.timeLeft <= 0) {
        this.explode(proj);
        this.removeProjectile(proj);
      }
      return;
    }
    this.updateSnowball(proj, dt);
  }

  private updateSnowball(proj: Projectile, dt: number): void {
    const [ox, oy, oz] = proj.pos;
    const speed = Math.hypot(...proj.vel);
    const dist = speed * dt;
    const dx = proj.vel[0] / speed;
    const dy = proj.vel[1] / speed;
    const dz = proj.vel[2] / speed;

    let bestT = raycastMap(ox, oy, oz, dx, dy, dz, dist, SNOWBALL.radius);
    let hitPlayer: Player | null = null;
    let hitNpc: Npc | null = null;

    for (const p of this.players.values()) {
      if (!p.alive || p.id === proj.ownerId) continue;
      const t = rayCapsule(ox, oy, oz, dx, dy, dz, dist, p.body.x, p.body.y, p.body.z, PLAYER.height, PLAYER.hitRadius);
      if (t !== null && (bestT === null || t < bestT)) {
        bestT = t;
        hitPlayer = p;
        hitNpc = null;
      }
    }
    for (const npc of this.npcs.values()) {
      if (npc.ownerId === proj.ownerId) continue;
      const t = rayCapsule(ox, oy, oz, dx, dy, dz, dist, npc.body.x, npc.body.y, npc.body.z, ROOSTER.height, ROOSTER.hitRadius);
      if (t !== null && (bestT === null || t < bestT)) {
        bestT = t;
        hitNpc = npc;
        hitPlayer = null;
      }
    }

    if (bestT !== null) {
      const pos: Vec3 = [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT];
      if (hitPlayer) this.damagePlayer(hitPlayer, SNOWBALL.damage, proj.ownerId, "snowball");
      else if (hitNpc) this.damageNpc(hitNpc, SNOWBALL.damage, proj.ownerId);
      this.events.fx({ type: "splat", pos });
      this.removeProjectile(proj);
      return;
    }

    proj.pos = [ox + dx * dist, oy + dy * dist, oz + dz * dist];
    proj.sync();
    if (proj.timeLeft <= 0) this.removeProjectile(proj);
  }

  private explode(proj: Projectile): void {
    const kind: GrenadeKind = proj.grenadeKind;
    const [x, y, z] = proj.pos;
    const owner = proj.ownerId;
    this.events.fx({ type: "explode", kind, pos: [x, y, z] });

    switch (kind) {
      case "kalyan": {
        const id = this.newId("z");
        const state = new ZoneState();
        const zone = new Zone(id, owner, x, y + 0.5, z, KALYAN.smokeRadius, KALYAN.dps, KALYAN.smokeDuration, state);
        this.zones.set(id, zone);
        this.state.zones.set(id, state);
        break;
      }
      case "pivko": {
        const r2 = PIVKO.radius * PIVKO.radius;
        for (const p of this.players.values()) {
          if (!p.alive || p.id === owner) continue;
          const d2 = dist2(p.body.x, p.body.y + PLAYER.height / 2, p.body.z, x, y, z);
          if (d2 > r2) continue;
          this.damagePlayer(p, PIVKO.damage, owner, "pivko");
          if (!p.alive) continue;
          const existing = this.effects.find((e) => e.targetId === p.id && e.sourceId === owner);
          if (existing) existing.timeLeft = PIVKO.debuffDuration;
          else this.effects.push(new StatusEffect("pivko", p.id, owner, PIVKO.debuffDuration, PIVKO.debuffMultiplier));
        }
        for (const npc of [...this.npcs.values()]) {
          if (dist2(npc.body.x, npc.body.y, npc.body.z, x, y, z) <= r2) this.damageNpc(npc, PIVKO.damage, owner);
        }
        break;
      }
      case "cabbage": {
        const { x: bx, z: bz } = MAP.bounds;
        for (let i = 0; i < CABBAGE.pieces; i++) {
          const a = (i / CABBAGE.pieces) * Math.PI * 2 + Math.random() * 0.5;
          const d = CABBAGE.scatterRadius * (0.3 + 0.7 * Math.sqrt(Math.random()));
          const px = clamp(x + Math.cos(a) * d, -bx + 0.5, bx - 0.5);
          const pz = clamp(z + Math.sin(a) * d, -bz + 0.5, bz - 0.5);
          const py = groundHeightAt(px, pz, y + 1.5);
          const id = this.newId("c");
          const state = new PickupState();
          const pickup = new Pickup(id, owner, px, py, pz, CABBAGE.lifetime, state);
          this.pickups.set(id, pickup);
          this.state.pickups.set(id, state);
        }
        break;
      }
      case "rooster": {
        this.killNpcsOf(owner);
        const ownerPlayer = this.players.get(owner);
        if (!ownerPlayer || !ownerPlayer.alive) break;
        const id = this.newId("n");
        const state = new NpcState();
        const npc = new Npc(id, owner, x, groundHeightAt(x, z, y + 0.5), z, state);
        npc.yaw = ownerPlayer.yaw;
        this.npcs.set(id, npc);
        this.state.npcs.set(id, state);
        break;
      }
    }
  }

  private updateZone(zone: Zone, dt: number): void {
    zone.update(dt);
    if (zone.expired) {
      this.zones.delete(zone.id);
      this.state.zones.delete(zone.id);
      return;
    }
    const dmg = zone.dps * dt;
    for (const p of this.players.values()) {
      if (!p.alive || p.id === zone.ownerId) continue;
      if (zone.contains(p.body.x, p.body.y + PLAYER.height / 2, p.body.z)) {
        this.damagePlayer(p, dmg, zone.ownerId, "smoke", false);
      }
    }
    for (const npc of [...this.npcs.values()]) {
      if (zone.contains(npc.body.x, npc.body.y, npc.body.z)) this.damageNpc(npc, dmg, zone.ownerId);
    }
  }

  private updatePickup(pickup: Pickup, dt: number): void {
    pickup.update(dt);
    if (!pickup.expired) {
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const dx = p.body.x - pickup.x;
        const dz = p.body.z - pickup.z;
        const dy = p.body.y - pickup.y;
        if (dx * dx + dz * dz > CABBAGE.pickupRadius * CABBAGE.pickupRadius || Math.abs(dy) > 1.2) continue;
        if (p.id === pickup.ownerId) {
          if (p.hp >= PLAYER.maxHp) continue; // при полном хп хозяин не подбирает
          this.healPlayer(p, CABBAGE.value);
        } else {
          this.damagePlayer(p, CABBAGE.value, pickup.ownerId, "cabbagePiece");
        }
        pickup.consumed = true;
        break;
      }
    }
    if (pickup.expired) {
      this.pickups.delete(pickup.id);
      this.state.pickups.delete(pickup.id);
    }
  }

  private updateNpc(npc: Npc, dt: number): void {
    if (npc.dead) return;
    npc.attackCd = Math.max(0, npc.attackCd - dt);

    // Ближайший живой враг (не хозяин)
    let target: Player | null = null;
    let bestD = Infinity;
    for (const p of this.players.values()) {
      if (!p.alive || p.id === npc.ownerId) continue;
      const d = Math.hypot(p.body.x - npc.body.x, p.body.z - npc.body.z);
      if (d < bestD) {
        bestD = d;
        target = p;
      }
    }

    let f = 0;
    let jump = false;
    npc.state.attacking = false;
    if (target) {
      npc.targetId = target.id;
      const dx = target.body.x - npc.body.x;
      const dz = target.body.z - npc.body.z;
      npc.yaw = Math.atan2(-dx, -dz);
      const dy = Math.abs(target.body.y - npc.body.y);
      if (bestD <= ROOSTER.attackRange && dy < 1.5) {
        npc.state.attacking = true;
        if (npc.attackCd <= 0) {
          npc.attackCd = ROOSTER.attackInterval;
          this.damagePlayer(target, ROOSTER.damage, npc.ownerId, "peck");
        }
      } else {
        f = 1;
      }
    }

    const blocked = stepBody(npc.body, { f, r: 0, jump: false, yaw: npc.yaw }, dt, ROOSTER_MOVE);
    if (blocked && npc.body.onGround) jump = true;
    if (jump) npc.body.vy = ROOSTER.jumpSpeed;
    if (!npc.dead) npc.sync();
  }
}

function dist2(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  return dx * dx + dy * dy + dz * dz;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
