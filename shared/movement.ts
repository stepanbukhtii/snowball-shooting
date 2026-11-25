import { MAP_AABBS, AABB, forwardFromYaw, rightFromYaw } from "./geometry";

/** Детерминированный кинематический контроллер: AABB тела против AABB карты. */

export interface KinematicBody {
  x: number; // центр по X
  y: number; // ноги
  z: number;
  vy: number;
  onGround: boolean;
}

export interface MoveParams {
  speed: number;
  jumpSpeed: number;
  gravity: number;
  radius: number;
  height: number;
}

export interface MoveInput {
  f: number; // вперёд/назад, -1..1
  r: number; // вправо/влево, -1..1
  jump: boolean;
  yaw: number;
}

const EPS = 1e-4;

function overlaps(b: KinematicBody, p: MoveParams, a: AABB): boolean {
  return (
    b.x + p.radius > a.minX &&
    b.x - p.radius < a.maxX &&
    b.y + p.height > a.minY &&
    b.y < a.maxY &&
    b.z + p.radius > a.minZ &&
    b.z - p.radius < a.maxZ
  );
}

/** Шаг движения. Возвращает true, если движение по горизонтали упёрлось в препятствие. */
export function stepBody(
  b: KinematicBody,
  input: MoveInput,
  dt: number,
  p: MoveParams,
  boxes: AABB[] = MAP_AABBS,
): boolean {
  let f = clamp(input.f, -1, 1);
  let r = clamp(input.r, -1, 1);
  const len = Math.hypot(f, r);
  if (len > 1) {
    f /= len;
    r /= len;
  }
  const [fx, fz] = forwardFromYaw(input.yaw);
  const [rx, rz] = rightFromYaw(input.yaw);
  const vx = (fx * f + rx * r) * p.speed;
  const vz = (fz * f + rz * r) * p.speed;

  if (input.jump && b.onGround) {
    b.vy = p.jumpSpeed;
    b.onGround = false;
  }
  b.vy -= p.gravity * dt;

  let blocked = false;

  // X
  const dx = vx * dt;
  b.x += dx;
  for (const a of boxes) {
    if (!overlaps(b, p, a)) continue;
    if (dx > 0) b.x = a.minX - p.radius - EPS;
    else if (dx < 0) b.x = a.maxX + p.radius + EPS;
    blocked = true;
  }

  // Z
  const dz = vz * dt;
  b.z += dz;
  for (const a of boxes) {
    if (!overlaps(b, p, a)) continue;
    if (dz > 0) b.z = a.minZ - p.radius - EPS;
    else if (dz < 0) b.z = a.maxZ + p.radius + EPS;
    blocked = true;
  }

  // Y
  const dy = b.vy * dt;
  b.y += dy;
  b.onGround = false;
  for (const a of boxes) {
    if (!overlaps(b, p, a)) continue;
    if (dy <= 0) {
      b.y = a.maxY;
      b.onGround = true;
    } else {
      b.y = a.minY - p.height - EPS;
    }
    b.vy = 0;
  }

  // Страховка от падения сквозь мир
  if (b.y < -10) {
    b.y = 1;
    b.vy = 0;
  }
  return blocked;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < min ? min : v > max ? max : v;
}
