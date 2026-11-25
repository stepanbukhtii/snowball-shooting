/** Проверка игровой логики без сети: npm run selftest */
import RAPIER from "@dimforge/rapier3d-compat";
import { FxMsg, KillMsg, PLAYER } from "@arena/shared";
import { Game } from "../src/game/Game";
import { ArenaState } from "../src/schema";
import { Player } from "../src/entities/Player";

let failed = 0;
function check(name: string, ok: boolean, info = ""): void {
  console.log(`${ok ? "✓" : "✗"} ${name}${info ? ` — ${info}` : ""}`);
  if (!ok) failed++;
}

function setup() {
  const fx: FxMsg[] = [];
  const kills: KillMsg[] = [];
  const game = new Game(new ArenaState(), { fx: (m) => fx.push(m), kill: (m) => kills.push(m) });
  return { game, fx, kills };
}

function place(p: Player, x: number, z: number, yaw = 0): void {
  Object.assign(p.body, { x, y: 0, z, vy: 0, onGround: true });
  p.yaw = yaw;
}

function run(game: Game, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.05) game.update(0.05);
}

/** Направление броска из точки броска a в точку b (горизонтально). */
function dirTo(a: Player, x: number, z: number): [number, number, number] {
  const dx = x - a.body.x, dz = z - a.body.z;
  const l = Math.hypot(dx, dz);
  return [dx / l, -0.35, dz / l];
}

async function main() {
  await RAPIER.init();

  // Снежок
  {
    const { game } = setup();
    const a = game.addPlayer("a", { name: "A", character: "artem" });
    const b = game.addPlayer("b", { name: "B", character: "igoryan" });
    place(a, 0, 6, 0); place(b, 0, -4); // ящик в центре (0,0) — обходим сбоку
    place(a, -5, 6, 0); place(b, -5, -4);
    game.handleThrow("a", { slot: 1, dir: [0, -0.02, -1] });
    game.handleThrow("a", { slot: 1, dir: [0, -0.02, -1] });
    check("кулдаун снежка", game.projectiles.size === 1);
    run(game, 1);
    check("снежок наносит 20", b.hp === PLAYER.maxHp - 20, `hp=${b.hp}`);
  }

  // Кальян: дым 20/сек, хозяин не получает урон
  {
    const { game } = setup();
    const a = game.addPlayer("a", { name: "A", character: "artem" });
    const b = game.addPlayer("b", { name: "B", character: "zhekos" });
    place(a, -6, 8, 0); place(b, -6, -2);
    game.handleThrow("a", { slot: 2, dir: [0, -1, 0] }); // под ноги
    run(game, 2.1);
    check("кальян не бьёт при взрыве", b.hp === 100, `hp=${b.hp}`);
    check("дым появился", game.zones.size === 1);
    place(b, a.body.x, a.body.z);
    run(game, 1);
    check("дым ~20 урона за 1 сек", Math.abs(b.hp - 80) <= 2, `hp=${b.hp.toFixed(1)}`);
    check("без самоурона от дыма", a.hp === 100);
    run(game, 5);
    check("дым исчез", game.zones.size === 0);
  }

  // Пивко: 20 урона + x2 от Жекоса
  {
    const { game } = setup();
    const a = game.addPlayer("a", { name: "A", character: "zhekos" });
    const b = game.addPlayer("b", { name: "B", character: "artem" });
    place(a, -6, 8, 0); place(b, -6, 7);
    game.handleThrow("a", { slot: 2, dir: [0, -1, 0] });
    run(game, 2.1);
    check("пивко 20 урона", b.hp === 80, `hp=${b.hp}`);
    check("дебафф висит", b.state.markedBy === "a");
    place(a, -5, 6, 0); place(b, -5, -4);
    game.handleThrow("a", { slot: 1, dir: [0, -0.02, -1] });
    run(game, 1);
    check("снежок Жекоса x2 = 40", b.hp === 40, `hp=${b.hp}`);
    check("без самоурона от пивка", a.hp === 100);
  }

  // Капуста
  {
    const { game } = setup();
    const a = game.addPlayer("a", { name: "A", character: "igoryan" });
    const b = game.addPlayer("b", { name: "B", character: "artem" });
    place(a, -6, 8, 0); place(b, 20, 30);
    game.handleThrow("a", { slot: 2, dir: [0, -1, 0] });
    place(a, 20, -30);
    run(game, 2.1);
    check("12 кусочков капусты", game.pickups.size === 12, `n=${game.pickups.size}`);
    const piece = [...game.pickups.values()][0];
    place(b, piece.x, piece.z);
    run(game, 0.1);
    check("капуста ранит врага на 10", b.hp === 90, `hp=${b.hp}`);
    const piece2 = [...game.pickups.values()][0];
    place(a, piece2.x, piece2.z);
    run(game, 0.1);
    check("при полном хп Игорян не подбирает", game.pickups.size === 11);
    a.hp = 50;
    run(game, 0.1);
    check("капуста лечит Игоряна (по 10 за кусочек)", a.hp > 50 && a.hp % 10 === 0, `hp=${a.hp}`);
  }

  // Петух
  {
    const { game, kills } = setup();
    const a = game.addPlayer("a", { name: "A", character: "stepan" });
    const b = game.addPlayer("b", { name: "B", character: "artem" });
    place(a, -6, 8, 0); place(b, -6, 2);
    game.handleThrow("a", { slot: 2, dir: dirTo(a, -6, 6) });
    run(game, 1.1);
    check("петух появился", game.npcs.size === 1);
    run(game, 3);
    check("петух клюёт врага", b.hp < 100 && b.hp % 10 === 0, `hp=${b.hp}`);
    check("хозяин цел", a.hp === 100);
    const npc = [...game.npcs.values()][0];
    place(b, npc.body.x, npc.body.z + 6, 0);
    for (let i = 0; i < 3; i++) {
      b.snowCd = 0;
      const n = [...game.npcs.values()][0];
      if (!n) break;
      const o = [b.body.x, b.body.y + PLAYER.throwHeight, b.body.z - PLAYER.throwForward];
      game.handleThrow("b", { slot: 1, dir: [n.body.x - o[0], n.body.y + 0.35 - o[1], n.body.z - o[2]] });
      run(game, 0.3);
    }
    check("петуха убивают 3 снежка (50 хп)", game.npcs.size === 0);
    b.hp = 5;
    a.grenadeCd = 0;
    // смерть и респаун
    game.damagePlayer(b, 20, "a", "snowball");
    check("смерть засчитана", !b.alive && a.state.kills === 1 && kills.length === 1);
    run(game, 3.1);
    check("респаун через 3 сек", b.alive && b.hp === 100);
  }

  console.log(failed ? `\n${failed} проверок упало` : "\nВсе проверки прошли");
  process.exit(failed ? 1 : 0);
}

main();
