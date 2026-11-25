import mapData from "./map.json";

export type Vec3 = [number, number, number];

export interface MapBox {
  pos: Vec3; // центр
  size: Vec3;
  color: string;
}

export interface SpawnPoint {
  pos: Vec3;
  yaw: number;
}

export interface MapData {
  name: string;
  bounds: { x: number; z: number };
  boxes: MapBox[];
  spawns: SpawnPoint[];
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export const MAP = mapData as unknown as MapData;

export const MAP_AABBS: AABB[] = MAP.boxes.map(boxToAABB);

export function boxToAABB(b: MapBox): AABB {
  const [x, y, z] = b.pos;
  const [w, h, d] = b.size;
  return {
    minX: x - w / 2,
    maxX: x + w / 2,
    minY: y - h / 2,
    maxY: y + h / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
  };
}

/**
 * Пересечение отрезка (from + dir * t, t in [0, maxT]) с AABB, расширенным на radius.
 * Возвращает t входа или null.
 */
export function rayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number,
  b: AABB,
  radius = 0,
): number | null {
  let tMin = 0;
  let tMax = maxT;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const mn = [b.minX - radius, b.minY - radius, b.minZ - radius];
  const mx = [b.maxX + radius, b.maxY + radius, b.maxZ + radius];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
    } else {
      const inv = 1 / d[i];
      let t1 = (mn[i] - o[i]) * inv;
      let t2 = (mx[i] - o[i]) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }
  }
  return tMin;
}

/** Ближайшее пересечение луча с картой (dir должен быть нормализован). */
export function raycastMap(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  radius = 0,
): number | null {
  let best: number | null = null;
  for (const b of MAP_AABBS) {
    const t = rayAABB(ox, oy, oz, dx, dy, dz, maxDist, b, radius);
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
}

/**
 * Расстояние до входа луча в вертикальную капсулу (ось от baseY до baseY+height, радиус r).
 * Приближённо: проверяем ближайшее расстояние между отрезком и осью капсулы.
 * Возвращает t вдоль луча или null.
 */
export function rayCapsule(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxT: number,
  cx: number,
  baseY: number,
  cz: number,
  height: number,
  r: number,
): number | null {
  // Сэмплируем отрезок — снежок короткий за шаг, этого достаточно и просто.
  const steps = Math.max(2, Math.ceil(maxT / (r * 0.5)));
  for (let i = 0; i <= steps; i++) {
    const t = (maxT * i) / steps;
    const px = ox + dx * t;
    const py = oy + dy * t;
    const pz = oz + dz * t;
    const cy = Math.min(Math.max(py, baseY + r), baseY + height - r);
    const ddx = px - cx;
    const ddy = py - cy;
    const ddz = pz - cz;
    if (ddx * ddx + ddy * ddy + ddz * ddz <= r * r) return t;
  }
  return null;
}

/** Высота поверхности под точкой (верх самого высокого бокса ниже fromY). */
export function groundHeightAt(x: number, z: number, fromY: number): number {
  let best = -Infinity;
  for (const b of MAP_AABBS) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.maxY <= fromY + 0.01) {
      if (b.maxY > best) best = b.maxY;
    }
  }
  return best === -Infinity ? 0 : best;
}

export function forwardFromYaw(yaw: number): [number, number] {
  return [-Math.sin(yaw), -Math.cos(yaw)];
}

export function rightFromYaw(yaw: number): [number, number] {
  return [Math.cos(yaw), -Math.sin(yaw)];
}

/** Точка, из которой вылетает снаряд. Одинаково считается на клиенте и сервере. */
export function throwOrigin(x: number, y: number, z: number, yaw: number, height: number, forward: number): Vec3 {
  const [fx, fz] = forwardFromYaw(yaw);
  return [x + fx * forward, y + height, z + fz * forward];
}
