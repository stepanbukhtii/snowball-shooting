import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { PLAYER } from "@arena/shared";

/**
 * Модели персонажей: client/public/models/<id>.glb (собираются скриптом 3d/build_models.py).
 * В каждом файле скелет Mixamo и клипы idle, run, jump, throw, death.
 *
 * Анимация идёт в два слоя: ноги (Hips и ниже) и верх (Spine и всё, что выше).
 * Так бросок играет только на руках и корпусе, а ноги продолжают бежать.
 */

export type ClipName = "idle" | "run" | "jump" | "throw" | "death";
const CLIPS: ClipName[] = ["idle", "run", "jump", "throw", "death"];
const ONE_SHOT: ClipName[] = ["jump", "throw", "death"];

const FPS = 30; // частота кадров клипов из Mixamo
// В клипе прыжка (Jumping) берём только полёт: отрыв ~0.33 с, приземление ~0.83 с
const JUMP_FRAMES: [number, number] = [10, 25];
// Бросок: начинаем с конца замаха, чтобы рука выстрелила вскоре после появления снаряда
const THROW_START_FRAME = 7;
const THROW_SPEED = 1.5;
// Скорость, с которой клип бега выглядит естественно при timeScale 1
const RUN_ANIM_SPEED = PLAYER.speed / 1.4;
// Сколько секунд игрок должен быть в воздухе, чтобы включился прыжок (без дрожания на ступеньках)
const AIR_DELAY = 0.08;

interface PreparedModel {
  scene: THREE.Object3D;
  upper: Map<ClipName, THREE.AnimationClip>;
  lower: Map<ClipName, THREE.AnimationClip>;
}

const cache = new Map<string, Promise<PreparedModel | null>>();

export function loadCharacterModel(id: string): Promise<PreparedModel | null> {
  let p = cache.get(id);
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(`/models/${id}.glb`)
      .then(prepare)
      .catch((e) => {
        console.warn(`[models] не удалось загрузить /models/${id}.glb, будет модель из примитивов`, e);
        return null;
      });
    cache.set(id, p);
  }
  return p;
}

export function preloadCharacterModels(ids: readonly string[]): void {
  for (const id of ids) loadCharacterModel(id);
}

function trackNode(track: THREE.KeyframeTrack): string {
  return track.name.slice(0, track.name.lastIndexOf("."));
}

function prepare(gltf: GLTF): PreparedModel {
  const scene = gltf.scene;
  let hips: THREE.Object3D | undefined;
  let spine: THREE.Object3D | undefined;
  scene.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    if (!hips && /Hips$/.test(o.name)) hips = o;
    if (!spine && /Spine$/.test(o.name)) spine = o;
  });
  if (!hips || !spine) throw new Error("в модели нет костей Hips/Spine (ожидается скелет Mixamo)");
  const upperBones = new Set<string>();
  spine.traverse((o) => upperBones.add(o.name));
  const hipsPos = hips.position.toArray();
  const hipsName = hips.name;

  const upper = new Map<ClipName, THREE.AnimationClip>();
  const lower = new Map<ClipName, THREE.AnimationClip>();
  for (const name of CLIPS) {
    let clip = gltf.animations.find((a) => a.name === name);
    if (!clip) throw new Error(`в модели нет анимации ${name}`);
    if (name === "jump") {
      clip = THREE.AnimationUtils.subclip(clip, name, JUMP_FRAMES[0], JUMP_FRAMES[1], FPS);
      // Высоту прыжка считает игра: таз оставляем на месте, иначе тело подпрыгнет дважды
      clip.tracks = clip.tracks.map((t) =>
        trackNode(t) === hipsName && t.name.endsWith(".position")
          ? new THREE.VectorKeyframeTrack(t.name, [0], hipsPos)
          : t,
      );
    } else if (name === "throw") {
      clip = THREE.AnimationUtils.subclip(clip, name, THROW_START_FRAME, Math.round(clip.duration * FPS), FPS);
    }
    const up = clip.tracks.filter((t) => upperBones.has(trackNode(t)));
    const low = clip.tracks.filter((t) => !upperBones.has(trackNode(t)));
    upper.set(name, new THREE.AnimationClip(name, clip.duration, up));
    lower.set(name, new THREE.AnimationClip(name, clip.duration, low));
  }
  return { scene, upper, lower };
}

/** Один слой анимации: плавно переключается между клипами. */
class Layer {
  current: ClipName | null = null;
  constructor(readonly actions: Map<ClipName, THREE.AnimationAction>) {}

  play(name: ClipName, fade: number, syncWith?: Layer): void {
    if (this.current === name) return;
    const next = this.actions.get(name)!;
    const prev = this.current ? this.actions.get(this.current)! : null;
    next.reset();
    // Возврат с броска на бег: попадаем в фазу шагов ног
    if (syncWith?.current === name) next.time = syncWith.actions.get(name)!.time;
    next.fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = name;
  }
}

export interface AnimState {
  /** Горизонтальная скорость, м/с */
  speed: number;
  /** Скорость вдоль взгляда (меньше нуля — пятится) */
  forwardSpeed: number;
  airborne: boolean;
  alive: boolean;
}

/** Экземпляр модели персонажа со своим скелетом и анимациями. */
export class CharacterModel {
  readonly object: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private upper: Layer;
  private lower: Layer;
  private throwLeft = 0;
  private airTime = 0;
  private readonly throwDuration: number;

  constructor(model: PreparedModel) {
    const clone = SkeletonUtils.clone(model.scene);
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        // Границы считаются по позе привязки: при падении модель уходила бы за них и пропадала
        o.frustumCulled = false;
      }
    });
    // Модели Mixamo смотрят в +Z, а аватары в игре — в -Z
    clone.rotation.y = Math.PI;
    this.object = new THREE.Group();
    this.object.add(clone);

    this.mixer = new THREE.AnimationMixer(clone);
    const makeLayer = (clips: Map<ClipName, THREE.AnimationClip>): Layer => {
      const actions = new Map<ClipName, THREE.AnimationAction>();
      for (const [name, clip] of clips) {
        const a = this.mixer.clipAction(clip);
        if (ONE_SHOT.includes(name)) {
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
        }
        if (name === "throw") a.timeScale = THROW_SPEED;
        actions.set(name, a);
      }
      return new Layer(actions);
    };
    this.upper = makeLayer(model.upper);
    this.lower = makeLayer(model.lower);
    this.throwDuration = model.upper.get("throw")!.duration / THROW_SPEED;
    this.lower.play("idle", 0);
    this.upper.play("idle", 0);
  }

  triggerThrow(): void {
    this.throwLeft = this.throwDuration;
    // Новый бросок во время предыдущего — с начала
    if (this.upper.current === "throw") this.upper.actions.get("throw")!.reset().play();
  }

  update(dt: number, s: AnimState): void {
    this.airTime = s.airborne ? this.airTime + dt : 0;
    const base: ClipName = !s.alive
      ? "death"
      : this.airTime > AIR_DELAY
        ? "jump"
        : s.speed > 0.6
          ? "run"
          : "idle";

    this.throwLeft = Math.max(0, this.throwLeft - dt);
    if (!s.alive) this.throwLeft = 0;

    this.lower.play(base, 0.15);
    if (this.throwLeft > 0) this.upper.play("throw", 0.08);
    else this.upper.play(base, 0.2, this.lower);

    // Бег: скорость клипа под скорость движения, задом — проигрываем в обратную сторону
    const backwards = s.forwardSpeed < -0.3 * s.speed;
    const runScale = (backwards ? -1 : 1) * THREE.MathUtils.clamp(s.speed / RUN_ANIM_SPEED, 0.6, 1.6);
    this.lower.actions.get("run")!.timeScale = runScale;
    this.upper.actions.get("run")!.timeScale = runScale;

    this.mixer.update(dt);
  }
}
