import * as THREE from "three";
import { CHARACTERS, CharacterId, PLAYER, ROOSTER } from "@arena/shared";
import { buildRoosterBody } from "./GrenadeModels";
import { CharacterModel, loadCharacterModel } from "./CharacterModels";

const photoCache = new Map<string, THREE.Texture | null>();

/** Фото персонажа (client/public/characters/<id>.jpg), если оно есть. */
function loadPhoto(id: string, onLoad: (t: THREE.Texture) => void): void {
  const cached = photoCache.get(id);
  if (cached) return onLoad(cached);
  if (cached === null) return;
  new THREE.TextureLoader().load(
    `/characters/${id}.jpg`,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      photoCache.set(id, tex);
      onLoad(tex);
    },
    undefined,
    () => photoCache.set(id, null),
  );
}

/** Табличка над головой: ник + полоска хп. */
class Label {
  readonly sprite: THREE.Sprite;
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private lastKey = "";

  constructor(private name: string, private color: string, scale = 1) {
    this.canvas.width = 256;
    this.canvas.height = 72;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, depthTest: false, transparent: true }));
    this.sprite.scale.set(1.6 * scale, 0.45 * scale, 1);
    this.sprite.renderOrder = 10;
  }

  draw(hp: number, maxHp: number, marked: boolean): void {
    const key = `${Math.ceil(hp)}|${marked}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const g = this.ctx;
    g.clearRect(0, 0, 256, 72);
    g.font = "bold 30px system-ui, sans-serif";
    g.textAlign = "center";
    g.lineWidth = 5;
    g.strokeStyle = "rgba(0,0,0,0.7)";
    const text = this.name ? (marked ? `🍺 ${this.name}` : this.name) : "";
    if (text) {
      g.strokeText(text, 128, 32);
      g.fillStyle = marked ? "#ffd479" : "#ffffff";
      g.fillText(text, 128, 32);
    }
    g.fillStyle = "rgba(0,0,0,0.6)";
    g.fillRect(48, 46, 160, 16);
    const k = Math.max(0, Math.min(1, hp / maxHp));
    g.fillStyle = k > 0.35 ? "#4cd964" : "#ff5b4c";
    g.fillRect(50, 48, 156 * k, 12);
    g.fillStyle = this.color;
    g.fillRect(48, 64, 160, 3);
    this.texture.needsUpdate = true;
  }
}

export interface PlayerAnimInput {
  /** Горизонтальная скорость (сглаженная), м/с */
  vx: number;
  vz: number;
  airborne: boolean;
  hp: number;
  marked: boolean;
  alive: boolean;
}

export class PlayerAvatar {
  readonly root = new THREE.Group();
  private body: THREE.Group;
  private arm: THREE.Mesh;
  private label: Label;
  private walkPhase = 0;
  private throwAnim = 0;
  /** Модель из client/public/models; пока не загрузилась (или её нет) — фигурка из примитивов */
  private model: CharacterModel | null = null;

  /** Модель другого игрока (себя от первого лица не видно). */
  constructor(name: string, characterId: string) {
    const def = CHARACTERS[characterId as CharacterId] ?? CHARACTERS.artem;
    loadCharacterModel(def.id).then((prepared) => {
      if (!prepared) return;
      this.model = new CharacterModel(prepared);
      this.root.remove(this.body);
      this.root.add(this.model.object);
    });
    const color = new THREE.Color(def.color);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: "#f1c9a5", roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: "#222" });

    this.body = new THREE.Group();
    this.root.add(this.body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 4, 12), mat);
    torso.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 16), skin);
    head.position.y = 1.55;
    // Фото — на лицевую сторону головы
    loadPhoto(def.id, (tex) => {
      head.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    });
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.3, 12), mat);
    hat.position.y = 1.83;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.07), new THREE.MeshStandardMaterial({ color: "#fff" }));
    pom.position.y = 2.0;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04), dark);
    eyeL.position.set(-0.09, 1.6, -0.23);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.09;
    const legGeo = new THREE.CapsuleGeometry(0.11, 0.35, 4, 8);
    const legL = new THREE.Mesh(legGeo, dark);
    legL.position.set(-0.14, 0.3, 0);
    legL.name = "legL";
    const legR = legL.clone();
    legR.position.x = 0.14;
    legR.name = "legR";
    this.arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.45, 4, 8), mat);
    this.arm.geometry.translate(0, -0.25, 0); // шарнир у плеча
    this.arm.position.set(0.4, 1.3, 0);
    const armL = new THREE.Mesh(this.arm.geometry, mat);
    armL.position.set(-0.4, 1.3, 0);

    for (const m of [torso, head, hat, pom, legL, legR, this.arm, armL]) {
      m.castShadow = true;
      this.body.add(m);
    }
    this.body.add(eyeL, eyeR);

    this.label = new Label(name, def.color);
    this.label.sprite.position.y = PLAYER.height + 0.55;
    this.root.add(this.label.sprite);
  }

  triggerThrow(): void {
    this.throwAnim = 1;
    this.model?.triggerThrow();
  }

  update(dt: number, s: PlayerAnimInput): void {
    this.label.draw(s.hp, PLAYER.maxHp, s.marked);
    const speed = Math.hypot(s.vx, s.vz);
    if (this.model) {
      // Мёртвый лежит (анимация смерти) до респауна, табличку прячем
      this.root.visible = true;
      this.label.sprite.visible = s.alive;
      // Вперёд для аватара — -Z, повёрнутый на root.rotation.y
      const yaw = this.root.rotation.y;
      const forwardSpeed = -(s.vx * Math.sin(yaw) + s.vz * Math.cos(yaw));
      this.model.update(dt, { speed, forwardSpeed, airborne: s.airborne, alive: s.alive });
      return;
    }
    this.root.visible = s.alive;
    // Ходьба
    if (speed > 0.5) this.walkPhase += dt * speed * 2.2;
    else this.walkPhase *= 0.85;
    const swing = Math.sin(this.walkPhase) * 0.6 * Math.min(1, speed / 4);
    this.body.getObjectByName("legL")!.rotation.x = swing;
    this.body.getObjectByName("legR")!.rotation.x = -swing;
    // Рука: замах назад-вверх, бросок вперёд
    this.throwAnim = Math.max(0, this.throwAnim - dt * 4);
    const target = 1.4 * this.throwAnim;
    this.arm.rotation.x += (target - this.arm.rotation.x) * Math.min(1, dt * 20);
  }
}

export class RoosterAvatar {
  readonly root = new THREE.Group();
  private label: Label;
  private body: THREE.Group;
  private t = Math.random() * 10;

  constructor() {
    this.body = buildRoosterBody();
    this.body.traverse((o) => (o.castShadow = true));
    this.root.add(this.body);
    this.label = new Label("Петух", "#d8261c", 0.6);
    this.label.sprite.position.y = ROOSTER.height + 0.3;
    this.root.add(this.label.sprite);
  }

  update(dt: number, speed: number, hp: number, maxHp: number, attacking: boolean): void {
    this.t += dt;
    this.label.draw(hp, maxHp, false);
    const run = Math.min(1, speed / 3);
    this.body.position.y = Math.abs(Math.sin(this.t * 14)) * 0.06 * run;
    this.body.getObjectByName("legL")!.rotation.x = Math.sin(this.t * 14) * 0.7 * run;
    this.body.getObjectByName("legR")!.rotation.x = -Math.sin(this.t * 14) * 0.7 * run;
    // Клевок
    this.body.rotation.x = attacking ? Math.max(0, Math.sin(this.t * 8)) * 0.6 : 0;
  }
}
