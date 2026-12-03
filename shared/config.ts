// Все игровые параметры. Время — в секундах, расстояния — в метрах.

export const SERVER_PORT = 2567;
export const ROOM_NAME = "arena";
export const TICK_RATE = 20; // серверные тики в секунду
export const INPUT_DT = 1 / 60; // шаг симуляции движения (клиент шлёт ввод с этим шагом)
export const MAX_CLIENTS = 16;
export const MAX_NAME_LENGTH = 16;

export const PLAYER = {
  maxHp: 100,
  radius: 0.35, // полуширина AABB
  height: 1.8,
  speed: 6.5,
  jumpSpeed: 8,
  gravity: 22,
  respawnTime: 3,
  eyeHeight: 1.6, // высота камеры (вид от первого лица)
  throwHeight: 1.45, // высота точки броска над ногами (чуть ниже глаз — из руки)
  throwForward: 0.35, // вынос точки броска вперёд
  hitRadius: 0.6, // радиус капсулы для попаданий (с запасом шире модели — легче попасть)
};

export const THROW = {
  windup: 0.2, // замах перед броском
};

export const SNOWBALL = {
  name: "Снежок",
  damage: 20,
  cooldown: 1,
  speed: 40,
  radius: 0.12,
  lifetime: 2,
};

// Физика полёта всех гранат персонажей
export const GRENADE_PHYSICS = {
  speed: 25,
  upBoost: 4, // доп. вертикальная скорость для навесного броска
  radius: 0.15,
  restitution: 0.35,
  friction: 0.8,
  gravity: 22,
};

export const GRENADE_COOLDOWN = 10;

export const KALYAN = {
  name: "Кальян",
  fuse: 1,
  smokeRadius: 6,
  smokeDuration: 6,
  dps: 20,
};

export const PIVKO = {
  name: "Пивко",
  fuse: 1,
  radius: 8,
  damage: 20,
  debuffDuration: 10,
  debuffMultiplier: 2, // +100% входящего урона от бросившего
};

export const CABBAGE = {
  name: "Квашеная капуста",
  fuse: 1,
  pieces: 12,
  scatterRadius: 3.5,
  value: 10, // хил хозяину / урон остальным
  pickupRadius: 0.9,
  lifetime: 20,
};

export const ROOSTER = {
  name: "Петух",
  fuse: 1, // через сколько после броска появляется петух
  hp: 50,
  damage: 10,
  attackInterval: 1,
  attackRange: 1.3,
  speed: 5,
  jumpSpeed: 7,
  radius: 0.25,
  height: 0.7,
  hitRadius: 0.5, // радиус капсулы для попаданий
};

export type GrenadeKind = "kalyan" | "pivko" | "cabbage" | "rooster";
export type ProjectileKind = "snowball" | GrenadeKind;
export type CharacterId = "artem" | "zhekos" | "igoryan" | "stepan";

export interface CharacterDef {
  id: CharacterId;
  name: string;
  grenade: GrenadeKind;
  color: string;
  description: string;
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  artem: {
    id: "artem",
    name: "Артем",
    grenade: "kalyan",
    color: "#8e5cd9",
    description: `${KALYAN.name}: через ${KALYAN.fuse} сек оставляет облако дыма на ${KALYAN.smokeDuration} сек, ${KALYAN.dps} урона/сек`,
  },
  zhekos: {
    id: "zhekos",
    name: "Жекос",
    grenade: "pivko",
    color: "#e0a526",
    description: `${PIVKO.name}: ${PIVKO.damage} урона по области и +${Math.round((PIVKO.debuffMultiplier - 1) * 100)}% урона от Жекоса на ${PIVKO.debuffDuration} сек`,
  },
  igoryan: {
    id: "igoryan",
    name: "Игорян",
    grenade: "cabbage",
    color: "#4caf50",
    description: `${CABBAGE.name}: ${CABBAGE.pieces} кусочков — лечат Игоряна, ранят остальных на ${CABBAGE.value}`,
  },
  stepan: {
    id: "stepan",
    name: "Степан",
    grenade: "rooster",
    color: "#e53935",
    description: `${ROOSTER.name}: бежит к ближайшему врагу и клюёт (${ROOSTER.hp} хп, ${ROOSTER.damage} урона/сек)`,
  },
};

export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];

export const GRENADE_NAMES: Record<ProjectileKind, string> = {
  snowball: SNOWBALL.name,
  kalyan: KALYAN.name,
  pivko: PIVKO.name,
  cabbage: CABBAGE.name,
  rooster: ROOSTER.name,
};

export const GRENADE_FUSE: Record<GrenadeKind, number> = {
  kalyan: KALYAN.fuse,
  pivko: PIVKO.fuse,
  cabbage: CABBAGE.fuse,
  rooster: ROOSTER.fuse,
};
