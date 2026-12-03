import * as THREE from "three";
import type { Room } from "colyseus.js";
import {
  CHARACTER_IDS,
  FxMsg,
  INPUT_DT,
  InputMsg,
  KillMsg,
  KinematicBody,
  MSG,
  MoveParams,
  PLAYER,
  ROOSTER,
  THROW,
  ThrowMsg,
  raycastMap,
  rayCapsule,
  stepBody,
  throwOrigin,
} from "@arena/shared";
import { World } from "./World";
import { Input } from "./Input";
import { PlayerAvatar, RoosterAvatar } from "./Avatar";
import { preloadCharacterModels } from "./CharacterModels";
import { Effects } from "./Effects";
import { ViewModel, VIEWMODEL_LAYER } from "./ViewModel";
import { Hud, HudPlayer } from "./Hud";

const PLAYER_MOVE: MoveParams = {
  speed: PLAYER.speed,
  jumpSpeed: PLAYER.jumpSpeed,
  gravity: PLAYER.gravity,
  radius: PLAYER.radius,
  height: PLAYER.height,
};

const AIM_DISTANCE = 120;

// Поля серверной схемы, которые читает клиент
interface PlayerSnap extends HudPlayer {
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  lastSeq: number;
}
interface NpcSnap {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  attacking: boolean;
}
interface ProjSnap {
  kind: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}
interface ArenaSnap {
  players: Map<string, PlayerSnap>;
  npcs: Map<string, NpcSnap>;
  projectiles: Map<string, ProjSnap>;
  zones: Map<string, { x: number; y: number; z: number; radius: number; timeLeft: number }>;
  pickups: Map<string, { x: number; y: number; z: number }>;
}

interface RemoteView {
  avatar: PlayerAvatar;
  pos: THREE.Vector3;
  yaw: number;
  /** Горизонтальная скорость по сглаженной позиции, м/с */
  vel: THREE.Vector2;
}

interface RoosterView {
  avatar: RoosterAvatar;
  pos: THREE.Vector3;
  yaw: number;
  speed: number;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(75, 1, 0.05, 300);
  private world = new World();
  private effects: Effects;
  private input: Input;
  private hud: Hud;
  private clock = new THREE.Clock();
  private running = false;
  private time = 0;

  // Предсказание собственного игрока
  private body: KinematicBody = { x: 0, y: 0, z: 0, vy: 0, onGround: false };
  private pending: InputMsg[] = [];
  private outgoing: InputMsg[] = [];
  private seq = 0;
  private accumulator = 0;
  private visualOffset = new THREE.Vector3();
  private viewModel: ViewModel;
  /** Горизонтальная скорость своего игрока по шагам симуляции (для покачивания руки), м/с */
  private stepSpeed = 0;
  private moveSpeed = 0;
  private initialized = false;

  private remotes = new Map<string, RemoteView>();
  private roosters = new Map<string, RoosterView>();
  private knownProjectiles = new Set<string>();
  private lastPatchTime = performance.now();

  private windupTime = -1; // < 0 — нет замаха
  private leaving = false;

  constructor(
    private readonly room: Room,
    character: string,
    /** Выход из игры: byUser — сам ушёл в меню (Esc), иначе потеряно соединение. */
    private readonly onExit: (byUser: boolean) => void,
  ) {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.effects = new Effects(this.world.scene);
    this.input = new Input(canvas, () => this.leave());
    preloadCharacterModels(CHARACTER_IDS);

    // Персонаж берётся из выбора в меню: при создании Game состояние комнаты
    // ещё не пришло с сервера, и своего игрока в нём нет
    // Вид от первого лица: себя не рисуем, только руку, прикреплённую к камере
    this.viewModel = new ViewModel(character);
    this.camera.add(this.viewModel.root);
    // Свет должен освещать и руку, которая рисуется во втором проходе
    this.world.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) o.layers.enable(VIEWMODEL_LAYER);
    });
    this.world.scene.add(this.camera);
    this.hud = new Hud(character);

    room.onStateChange(() => this.onPatch());
    room.onMessage(MSG.fx, (msg: FxMsg) => this.onFx(msg));
    room.onMessage(MSG.kill, (msg: KillMsg) => this.hud.kill(msg, room.sessionId));
    room.onLeave(() => {
      this.dispose();
      this.onExit(this.leaving);
    });

    window.addEventListener("resize", this.onResize);
    this.onResize();
    canvas.requestPointerLock();
  }

  private get state(): ArenaSnap {
    return this.room.state as unknown as ArenaSnap;
  }

  start(): void {
    this.running = true;
    this.clock.start();
    this.onPatch();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- Сеть ----------

  private onPatch(): void {
    this.lastPatchTime = performance.now();
    const me = this.state.players.get(this.room.sessionId);
    if (!me) return;

    const before = new THREE.Vector3(this.body.x, this.body.y, this.body.z);
    this.body.x = me.x;
    this.body.y = me.y;
    this.body.z = me.z;
    this.body.vy = me.vy;
    this.body.onGround = me.vy === 0;

    if (!me.alive) {
      this.pending = [];
    } else {
      // Reconciliation: выкидываем подтверждённые шаги, переигрываем остальные
      this.pending = this.pending.filter((i) => i.s > me.lastSeq);
      for (const i of this.pending) stepBody(this.body, { f: i.f, r: i.r, jump: i.j, yaw: i.yaw }, INPUT_DT, PLAYER_MOVE);
    }

    const after = new THREE.Vector3(this.body.x, this.body.y, this.body.z);
    if (!this.initialized) {
      this.initialized = true;
      this.input.yaw = me.yaw;
      return;
    }
    // Респаун: разворачиваем камеру как на точке спавна
    if (me.alive && !this.wasAlive) {
      this.input.yaw = me.yaw;
      this.visualOffset.set(0, 0, 0);
    }
    this.wasAlive = me.alive;
    const error = before.sub(after);
    if (error.length() > 2.5) this.visualOffset.set(0, 0, 0);
    else this.visualOffset.add(error);
  }

  private wasAlive = true;

  private onFx(msg: FxMsg): void {
    switch (msg.type) {
      case "explode":
        this.effects.explosion(msg.kind, msg.pos);
        break;
      case "splat":
        this.effects.splat(msg.pos);
        break;
      case "npcDied":
        this.effects.feathers(msg.pos);
        break;
      case "hit":
        this.hud.floatingNumber(new THREE.Vector3(...msg.pos), this.camera, `-${msg.amount}`);
        if (msg.targetId === this.room.sessionId) this.hud.damageFlash();
        break;
      case "heal": {
        const p = this.state.players.get(msg.targetId);
        if (p) this.hud.floatingNumber(new THREE.Vector3(p.x, p.y + PLAYER.height, p.z), this.camera, `+${msg.amount}`, true);
        break;
      }
    }
  }

  // ---------- Кадр ----------

  private frame(): void {
    if (!this.running) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.time += dt;
    const me = this.state.players.get(this.room.sessionId);
    if (!me) return;

    this.simulateLocal(dt, me);
    this.updateThrow(dt, me);
    this.updateViewModel(dt, me);
    this.updateCamera();
    this.syncRemotes(dt);
    this.syncRoosters(dt);

    const sincePatch = (performance.now() - this.lastPatchTime) / 1000;
    this.effects.syncProjectiles(this.state.projectiles, sincePatch);
    this.trackNewProjectiles();
    this.effects.syncZones(this.state.zones);
    this.effects.syncPickups(this.state.pickups);
    this.effects.update(dt);
    this.world.update(dt, this.time);

    const windup = this.windupTime >= 0 ? this.windupTime / THROW.windup : 0;
    this.hud.update(
      me,
      this.input.slot,
      windup,
      this.input.locked,
      this.input.showScores,
      this.state.players,
      this.room.sessionId,
      (id) => this.state.players.get(id)?.name ?? "?",
    );

    this.render();
  }

  /** Сначала мир, затем поверх (с очищенной глубиной) рука от первого лица. */
  private render(): void {
    const scene = this.world.scene;
    this.camera.layers.set(0);
    this.renderer.render(scene, this.camera);

    const bg = scene.background;
    scene.background = null;
    this.renderer.autoClear = false;
    this.renderer.shadowMap.autoUpdate = false; // тени уже посчитаны в первом проходе
    this.renderer.clearDepth();
    this.camera.layers.set(VIEWMODEL_LAYER);
    this.renderer.render(scene, this.camera);
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.autoClear = true;
    scene.background = bg;
  }

  private simulateLocal(dt: number, me: PlayerSnap): void {
    this.accumulator += dt;
    const move = this.input.move;
    while (this.accumulator >= INPUT_DT) {
      this.accumulator -= INPUT_DT;
      const msg: InputMsg = { s: ++this.seq, f: move.f, r: move.r, j: move.jump, yaw: this.input.yaw };
      if (me.alive) {
        const x = this.body.x;
        const z = this.body.z;
        stepBody(this.body, { f: msg.f, r: msg.r, jump: msg.j, yaw: msg.yaw }, INPUT_DT, PLAYER_MOVE);
        this.stepSpeed = Math.hypot(this.body.x - x, this.body.z - z) / INPUT_DT;
        this.pending.push(msg);
      } else {
        this.stepSpeed = 0;
      }
      this.outgoing.push(msg);
    }
    if (this.outgoing.length) {
      this.room.send(MSG.input, this.outgoing);
      this.outgoing = [];
    }
    this.visualOffset.multiplyScalar(Math.exp(-12 * dt));
  }

  private get renderPos(): THREE.Vector3 {
    return new THREE.Vector3(this.body.x, this.body.y, this.body.z).add(this.visualOffset);
  }

  private cooldownReady(me: PlayerSnap): boolean {
    return this.input.slot === 1 ? me.snowCd <= 0 : me.grenadeCd <= 0;
  }

  private updateThrow(dt: number, me: PlayerSnap): void {
    if (!me.alive) {
      this.windupTime = -1;
      return;
    }
    if (this.windupTime < 0) {
      if (this.input.mouseDown && this.input.locked && this.cooldownReady(me)) this.windupTime = 0;
    } else {
      this.windupTime += dt;
      // Бросок — когда замах закончен и кнопка отпущена
      if (this.windupTime >= THROW.windup && !this.input.mouseDown) {
        this.windupTime = -1;
        if (this.cooldownReady(me)) this.fire();
      }
    }
  }

  private fire(): void {
    const camPos = this.camera.position;
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);

    // Точка прицела: ближайшее препятствие/цель под перекрестием
    let t = raycastMap(camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, AIM_DISTANCE) ?? AIM_DISTANCE;
    for (const [id, p] of this.state.players) {
      if (id === this.room.sessionId || !p.alive) continue;
      const v = this.remotes.get(id)?.pos ?? new THREE.Vector3(p.x, p.y, p.z);
      const h = rayCapsule(camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, t, v.x, v.y, v.z, PLAYER.height, PLAYER.hitRadius);
      if (h !== null) t = Math.min(t, h);
    }
    for (const r of this.roosters.values()) {
      const h = rayCapsule(camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, t, r.pos.x, r.pos.y, r.pos.z, ROOSTER.height, ROOSTER.hitRadius);
      if (h !== null) t = Math.min(t, h);
    }
    if (t < 1) t = 1; // не целимся в упор — снаряд вылетает чуть ниже глаз
    const aim = camPos.clone().addScaledVector(fwd, t);

    const o = throwOrigin(this.body.x, this.body.y, this.body.z, this.input.yaw, PLAYER.throwHeight, PLAYER.throwForward);
    const dir = aim.sub(new THREE.Vector3(...o)).normalize();
    const msg: ThrowMsg = { slot: this.input.slot, dir: [dir.x, dir.y, dir.z] };
    this.room.send(MSG.throw, msg);
    this.viewModel.triggerThrow();
    // Граната на перезарядке — сразу берём в руку снежок
    if (this.input.slot === 2) this.input.slot = 1;
  }

  private updateViewModel(dt: number, me: PlayerSnap): void {
    // Скорость берём из шагов симуляции (60 Гц), а не из сдвига за кадр: кадров больше,
    // чем шагов, и сдвиг за кадр скачет между нулём и двойной скоростью — рука тряслась.
    // Сглаживаем, чтобы покачивание плавно затухало при остановке.
    this.moveSpeed += (this.stepSpeed - this.moveSpeed) * (1 - Math.exp(-12 * dt));
    const windup = this.windupTime >= 0 ? this.windupTime / THROW.windup : 0;
    this.viewModel.update(dt, this.input.slot, windup, this.cooldownReady(me), this.moveSpeed, me.alive);
  }

  private updateCamera(): void {
    const eye = this.renderPos;
    eye.y += PLAYER.eyeHeight;
    this.camera.position.copy(eye);
    this.camera.rotation.set(this.input.pitch, this.input.yaw, 0, "YXZ");
  }

  private syncRemotes(dt: number): void {
    const k = 1 - Math.exp(-15 * dt);
    for (const [id, view] of this.remotes) {
      if (!this.state.players.has(id)) {
        this.world.scene.remove(view.avatar.root);
        this.remotes.delete(id);
      }
    }
    for (const [id, p] of this.state.players) {
      if (id === this.room.sessionId) continue;
      let view = this.remotes.get(id);
      if (!view) {
        view = { avatar: new PlayerAvatar(p.name, p.character), pos: new THREE.Vector3(p.x, p.y, p.z), yaw: p.yaw, vel: new THREE.Vector2() };
        this.remotes.set(id, view);
        this.world.scene.add(view.avatar.root);
      }
      const target = new THREE.Vector3(p.x, p.y, p.z);
      if (target.distanceTo(view.pos) > 4) view.pos.copy(target);
      const prev = view.pos.clone();
      view.pos.lerp(target, k);
      if (dt > 0) view.vel.set((view.pos.x - prev.x) / dt, (view.pos.z - prev.z) / dt);
      view.yaw = lerpAngle(view.yaw, p.yaw, k);
      view.avatar.root.position.copy(view.pos);
      view.avatar.root.rotation.y = view.yaw;
      view.avatar.update(dt, {
        vx: view.vel.x,
        vz: view.vel.y,
        airborne: p.vy !== 0, // на земле сервер обнуляет vy
        hp: p.hp,
        marked: p.markedBy !== "",
        alive: p.alive,
      });
    }
  }

  private syncRoosters(dt: number): void {
    const k = 1 - Math.exp(-12 * dt);
    for (const [id, view] of this.roosters) {
      if (!this.state.npcs.has(id)) {
        this.world.scene.remove(view.avatar.root);
        this.roosters.delete(id);
      }
    }
    for (const [id, n] of this.state.npcs) {
      let view = this.roosters.get(id);
      if (!view) {
        view = { avatar: new RoosterAvatar(), pos: new THREE.Vector3(n.x, n.y, n.z), yaw: n.yaw, speed: 0 };
        this.roosters.set(id, view);
        this.world.scene.add(view.avatar.root);
      }
      const prev = view.pos.clone();
      view.pos.lerp(new THREE.Vector3(n.x, n.y, n.z), k);
      view.speed = dt > 0 ? Math.hypot(view.pos.x - prev.x, view.pos.z - prev.z) / dt : 0;
      view.yaw = lerpAngle(view.yaw, n.yaw, k);
      view.avatar.root.position.copy(view.pos);
      view.avatar.root.rotation.y = view.yaw;
      view.avatar.update(dt, view.speed, n.hp, n.maxHp, n.attacking);
    }
  }

  /** Анимация броска у других игроков — по появлению их снаряда. */
  private trackNewProjectiles(): void {
    for (const [id, p] of this.state.projectiles) {
      if (this.knownProjectiles.has(id)) continue;
      this.knownProjectiles.add(id);
      this.remotes.get(p.ownerId)?.avatar.triggerThrow();
    }
    if (this.knownProjectiles.size > 200) {
      for (const id of this.knownProjectiles) if (!this.state.projectiles.has(id)) this.knownProjectiles.delete(id);
    }
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  /** Выйти в главное меню: покидаем комнату, дальше — как в room.onLeave. */
  leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.room.leave();
  }

  dispose(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.input.dispose();
    this.hud.dispose();
    window.removeEventListener("resize", this.onResize);
  }
}

function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}
