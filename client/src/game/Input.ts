import type { ThrowSlot } from "@arena/shared";

const MOUSE_SENSITIVITY = 0.0022;
const MAX_PITCH = 1.5;

/** Клавиатура, мышь и захват указателя. */
export class Input {
  yaw = 0;
  pitch = -0.1;
  slot: ThrowSlot = 1;
  mouseDown = false;
  showScores = false;
  private keys = new Set<string>();
  private listeners: [EventTarget, string, EventListener][] = [];
  /** Когда указатель последний раз отпустили: то же нажатие Esc не должно сразу выкинуть в меню. */
  private unlockedAt = 0;

  /**
   * onEscape — Esc при свободной мыши. Пока мышь захвачена, Esc забирает браузер
   * (снимает захват), поэтому выход в меню — вторым нажатием.
   */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    onEscape: () => void,
  ) {
    this.on(document, "keydown", (e) => {
      const ke = e as KeyboardEvent;
      if (ke.code === "Escape") {
        if (!this.locked && !ke.repeat && performance.now() - this.unlockedAt > 250) onEscape();
        return;
      }
      if (ke.code === "Tab") {
        ke.preventDefault();
        this.showScores = true;
      }
      if (ke.code === "Digit1") this.slot = 1;
      if (ke.code === "Digit2") this.slot = 2;
      this.keys.add(ke.code);
    });
    this.on(document, "keyup", (e) => {
      const ke = e as KeyboardEvent;
      if (ke.code === "Tab") this.showScores = false;
      this.keys.delete(ke.code);
    });
    this.on(window, "blur", () => {
      this.keys.clear();
      this.mouseDown = false;
      this.showScores = false;
    });
    this.on(canvas, "mousedown", (e) => {
      const me = e as MouseEvent;
      if (!this.locked) {
        canvas.requestPointerLock();
        return;
      }
      if (me.button === 0) this.mouseDown = true;
    });
    this.on(document, "mouseup", (e) => {
      if ((e as MouseEvent).button === 0) this.mouseDown = false;
    });
    this.on(document, "mousemove", (e) => {
      if (!this.locked) return;
      const me = e as MouseEvent;
      this.yaw -= me.movementX * MOUSE_SENSITIVITY;
      this.pitch -= me.movementY * MOUSE_SENSITIVITY;
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch));
    });
    this.on(document, "pointerlockchange", () => {
      if (!this.locked) {
        this.mouseDown = false;
        this.unlockedAt = performance.now();
      }
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Вектор движения: f — вперёд, r — вправо. */
  get move(): { f: number; r: number; jump: boolean } {
    if (!this.locked) return { f: 0, r: 0, jump: false };
    const k = this.keys;
    const f = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const r = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    return { f, r, jump: k.has("Space") };
  }

  private on(target: EventTarget, type: string, fn: EventListener): void {
    target.addEventListener(type, fn);
    this.listeners.push([target, type, fn]);
  }

  dispose(): void {
    for (const [t, type, fn] of this.listeners) t.removeEventListener(type, fn);
    this.listeners = [];
    if (this.locked) document.exitPointerLock();
  }
}
