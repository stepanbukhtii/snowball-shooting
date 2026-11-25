import * as THREE from "three";
import { CHARACTERS, CharacterId, PLAYER, ROOSTER } from "@arena/shared";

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

export class PlayerAvatar {
  readonly root = new THREE.Group();
  private body: THREE.Group;
  private arm: THREE.Mesh;
  private label: Label;
  private walkPhase = 0;
  windup = 0; // 0..1, поднятая рука
  private throwAnim = 0;

  /** Модель другого игрока (себя от первого лица не видно). */
  constructor(name: string, characterId: string) {
    const def = CHARACTERS[characterId as CharacterId] ?? CHARACTERS.artem;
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
  }

  update(dt: number, speed: number, hp: number, marked: boolean, alive: boolean): void {
    this.label.draw(hp, PLAYER.maxHp, marked);
    this.root.visible = alive;
    // Ходьба
    if (speed > 0.5) this.walkPhase += dt * speed * 2.2;
    else this.walkPhase *= 0.85;
    const swing = Math.sin(this.walkPhase) * 0.6 * Math.min(1, speed / 4);
    this.body.getObjectByName("legL")!.rotation.x = swing;
    this.body.getObjectByName("legR")!.rotation.x = -swing;
    // Рука: замах назад-вверх, бросок вперёд
    this.throwAnim = Math.max(0, this.throwAnim - dt * 4);
    const target = this.throwAnim > 0 ? 1.4 * this.throwAnim : -this.windup * 2.6;
    this.arm.rotation.x += (target - this.arm.rotation.x) * Math.min(1, dt * 20);
  }
}

export class RoosterAvatar {
  readonly root = new THREE.Group();
  private label: Label;
  private body: THREE.Group;
  private t = Math.random() * 10;

  constructor() {
    const white = new THREE.MeshStandardMaterial({ color: "#f5f0e6", roughness: 0.8 });
    const red = new THREE.MeshStandardMaterial({ color: "#d8261c" });
    const orange = new THREE.MeshStandardMaterial({ color: "#f39c12" });
    const black = new THREE.MeshStandardMaterial({ color: "#111" });
    const tailMat = new THREE.MeshStandardMaterial({ color: "#2b5e3b" });
    this.body = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10), white);
    torso.scale.set(1, 0.9, 1.3);
    torso.position.y = 0.38;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), white);
    head.position.set(0, 0.62, -0.22);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.16), red);
    comb.position.set(0, 0.78, -0.22);
    const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.04), red);
    wattle.position.set(0, 0.52, -0.32);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 6), orange);
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 0.6, -0.38);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02), black);
    eye.position.set(0.09, 0.66, -0.3);
    const eye2 = eye.clone();
    eye2.position.x = -0.09;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 8), tailMat);
    tail.rotation.x = -0.9;
    tail.position.set(0, 0.55, 0.3);
    const legGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.2);
    const legL = new THREE.Mesh(legGeo, orange);
    legL.position.set(-0.08, 0.1, 0);
    legL.name = "legL";
    const legR = legL.clone();
    legR.position.x = 0.08;
    legR.name = "legR";
    for (const m of [torso, head, comb, wattle, beak, eye, eye2, tail, legL, legR]) {
      m.castShadow = true;
      this.body.add(m);
    }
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
