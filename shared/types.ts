import type { CharacterId, ProjectileKind, GrenadeKind } from "./config";
import type { Vec3 } from "./geometry";

// Клиент -> сервер

export interface JoinOptions {
  name: string;
  character: CharacterId;
}

/** Один шаг ввода (INPUT_DT). */
export interface InputMsg {
  s: number; // номер шага
  f: number;
  r: number;
  j: boolean;
  yaw: number;
}

export type ThrowSlot = 1 | 2;

export interface ThrowMsg {
  slot: ThrowSlot;
  dir: Vec3; // направление прицела (нормализованное)
}

// Сервер -> клиент (broadcast)

export type FxMsg =
  | { type: "explode"; kind: GrenadeKind; pos: Vec3 }
  | { type: "hit"; pos: Vec3; targetId: string; amount: number }
  | { type: "splat"; pos: Vec3 }
  | { type: "heal"; targetId: string; amount: number }
  | { type: "npcDied"; pos: Vec3 };

export interface KillMsg {
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  weapon: ProjectileKind | "smoke" | "cabbagePiece" | "peck";
}

export const MSG = {
  input: "input",
  throw: "throw",
  fx: "fx",
  kill: "kill",
} as const;
