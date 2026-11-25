import { Schema, MapSchema, type } from "@colyseus/schema";

export class PlayerState extends Schema {
  @type("string") name = "";
  @type("string") character = "artem";
  @type("float32") x = 0;
  @type("float32") y = 0;
  @type("float32") z = 0;
  @type("float32") vy = 0;
  @type("float32") yaw = 0;
  @type("float32") hp = 100;
  @type("boolean") alive = true;
  @type("uint16") kills = 0;
  @type("uint16") deaths = 0;
  @type("uint32") lastSeq = 0;
  @type("float32") snowCd = 0;
  @type("float32") grenadeCd = 0;
  @type("float32") respawnIn = 0;
  /** id Жекоса, чьё пивко висит на игроке ("" — нет дебаффа) */
  @type("string") markedBy = "";
  @type("float32") markedTime = 0;
}

export class ProjectileState extends Schema {
  @type("string") kind = "snowball";
  @type("string") ownerId = "";
  @type("float32") x = 0;
  @type("float32") y = 0;
  @type("float32") z = 0;
  @type("float32") vx = 0;
  @type("float32") vy = 0;
  @type("float32") vz = 0;
}

export class ZoneState extends Schema {
  @type("string") ownerId = "";
  @type("float32") x = 0;
  @type("float32") y = 0;
  @type("float32") z = 0;
  @type("float32") radius = 0;
  @type("float32") timeLeft = 0;
}

export class PickupState extends Schema {
  @type("string") ownerId = "";
  @type("float32") x = 0;
  @type("float32") y = 0;
  @type("float32") z = 0;
}

export class NpcState extends Schema {
  @type("string") kind = "rooster";
  @type("string") ownerId = "";
  @type("float32") x = 0;
  @type("float32") y = 0;
  @type("float32") z = 0;
  @type("float32") yaw = 0;
  @type("float32") hp = 0;
  @type("float32") maxHp = 0;
  @type("boolean") attacking = false;
}

export class ArenaState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type({ map: ProjectileState }) projectiles = new MapSchema<ProjectileState>();
  @type({ map: ZoneState }) zones = new MapSchema<ZoneState>();
  @type({ map: PickupState }) pickups = new MapSchema<PickupState>();
  @type({ map: NpcState }) npcs = new MapSchema<NpcState>();
}
