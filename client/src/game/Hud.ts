import * as THREE from "three";
import { CHARACTERS, CharacterId, GRENADE_COOLDOWN, GRENADE_NAMES, KillMsg, PIVKO, PLAYER, SNOWBALL, ThrowSlot } from "@arena/shared";

const WEAPON_LABEL: Record<KillMsg["weapon"], string> = {
  snowball: "❄ снежок",
  kalyan: "кальян",
  smoke: "💨 дым кальяна",
  pivko: "🍺 пивко",
  cabbage: "капуста",
  cabbagePiece: "🥬 капуста",
  rooster: "петух",
  peck: "🐓 петух",
};

export interface HudPlayer {
  name: string;
  character: string;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  snowCd: number;
  grenadeCd: number;
  respawnIn: number;
  markedBy: string;
  markedTime: number;
}

const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  private root = $("hud");
  private hpFill = $("hp-fill");
  private hpText = $("hp-text");
  private slots = [...document.querySelectorAll<HTMLElement>(".slot")];
  private windup = $("windup");
  private windupFill = $("windup-fill");
  private killfeed = $("killfeed");
  private status = $("status");
  private death = $("death");
  private deathText = $("death-text");
  private scoreboard = $("scoreboard");
  private scoreBody = this.scoreboard.querySelector("tbody")!;
  private lockHint = $("lock-hint");
  private hitFlash: HTMLElement;
  private lastKiller = "";

  constructor(characterId: string) {
    this.root.classList.remove("hidden");
    const def = CHARACTERS[characterId as CharacterId] ?? CHARACTERS.artem;
    $("grenade-name").textContent = GRENADE_NAMES[def.grenade];
    this.hitFlash = document.createElement("div");
    this.hitFlash.id = "hit-flash";
    this.root.appendChild(this.hitFlash);
  }

  update(
    me: HudPlayer,
    slot: ThrowSlot,
    windup: number,
    locked: boolean,
    showScores: boolean,
    players: Map<string, HudPlayer>,
    myId: string,
    nameOf: (id: string) => string,
  ): void {
    const hp = Math.max(0, Math.ceil(me.hp));
    this.hpFill.style.width = `${(hp / PLAYER.maxHp) * 100}%`;
    this.hpFill.classList.toggle("low", hp <= 35);
    this.hpText.textContent = String(hp);

    const cds = [
      [me.snowCd, SNOWBALL.cooldown],
      [me.grenadeCd, GRENADE_COOLDOWN],
    ];
    this.slots.forEach((el, i) => {
      el.classList.toggle("active", slot === i + 1);
      const cdEl = el.querySelector<HTMLElement>(".cd")!;
      const [cd, max] = cds[i];
      cdEl.style.height = `${(cd / max) * 100}%`;
      if (cd > 0.05 && i === 1) cdEl.dataset.t = cd.toFixed(0);
      else delete cdEl.dataset.t;
    });

    this.windup.classList.toggle("active", windup > 0);
    this.windupFill.style.width = `${Math.min(1, windup) * 100}%`;

    this.status.textContent = me.markedBy
      ? `🍺 Пивко от ${nameOf(me.markedBy)}: урон от него ×${PIVKO.debuffMultiplier} (${Math.ceil(me.markedTime)} с)`
      : "";

    this.death.classList.toggle("hidden", me.alive);
    if (!me.alive) {
      this.deathText.textContent = `${this.lastKiller ? `Вас убил ${this.lastKiller}. ` : ""}Возрождение через ${Math.ceil(me.respawnIn)}…`;
    }

    this.lockHint.classList.toggle("hidden", locked);

    this.scoreboard.classList.toggle("hidden", !showScores);
    if (showScores) {
      const rows = [...players.entries()].sort((a, b) => b[1].kills - a[1].kills || a[1].deaths - b[1].deaths);
      this.scoreBody.innerHTML = "";
      for (const [id, p] of rows) {
        const tr = document.createElement("tr");
        if (id === myId) tr.className = "me";
        const cells = [p.name, CHARACTERS[p.character as CharacterId]?.name ?? p.character, String(p.kills), String(p.deaths)];
        for (const c of cells) {
          const td = document.createElement("td");
          td.textContent = c;
          tr.appendChild(td);
        }
        this.scoreBody.appendChild(tr);
      }
    }
  }

  kill(msg: KillMsg, myId: string): void {
    if (msg.victimId === myId) this.lastKiller = msg.killerId === myId ? "" : msg.killerName;
    const el = document.createElement("div");
    el.className = "kill";
    if (msg.killerId === myId || msg.victimId === myId) el.classList.add("me");
    const a = document.createElement("span");
    a.textContent = msg.killerName;
    const w = document.createElement("span");
    w.className = "w";
    w.textContent = WEAPON_LABEL[msg.weapon] ?? msg.weapon;
    const b = document.createElement("span");
    b.textContent = msg.victimName;
    el.append(a, w, b);
    this.killfeed.prepend(el);
    setTimeout(() => el.remove(), 5000);
    while (this.killfeed.children.length > 6) this.killfeed.lastElementChild!.remove();
  }

  /** Всплывающая цифра урона/хила в мировых координатах. */
  floatingNumber(world: THREE.Vector3, camera: THREE.Camera, text: string, heal = false): void {
    const p = world.clone().project(camera);
    if (p.z > 1) return;
    const el = document.createElement("div");
    el.className = heal ? "dmg heal" : "dmg";
    el.textContent = text;
    el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
    el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  damageFlash(): void {
    this.hitFlash.style.transition = "none";
    this.hitFlash.style.opacity = "1";
    requestAnimationFrame(() => {
      this.hitFlash.style.transition = "opacity 0.4s";
      this.hitFlash.style.opacity = "0";
    });
  }

  dispose(): void {
    this.root.classList.add("hidden");
    this.hitFlash.remove();
    this.killfeed.innerHTML = "";
  }
}
