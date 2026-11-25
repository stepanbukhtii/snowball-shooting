/**
 * Боты для локальной проверки: подключаются к арене, бегают и кидают снежки/гранаты
 * в ближайшего игрока. Запуск: npm run bot [кол-во] (по умолчанию 2).
 */
import { Client, Room } from "colyseus.js";
import { CHARACTER_IDS, INPUT_DT, MSG, PLAYER, ROOM_NAME, SERVER_PORT, throwOrigin } from "@arena/shared";

const count = Number(process.argv[2] ?? 2);
const client = new Client(`ws://localhost:${SERVER_PORT}`);

async function runBot(i: number): Promise<void> {
  const character = CHARACTER_IDS[i % CHARACTER_IDS.length];
  const room: Room = await client.joinOrCreate(ROOM_NAME, { name: `Бот ${i + 1}`, character });
  let seq = 0;
  let yaw = 0;
  let turnTimer = 0;
  let strafe = 1;

  if (i === 0) room.onMessage(MSG.kill, (m) => console.log(`[kill] ${m.killerName} -> ${m.victimName} (${m.weapon})`));
  else room.onMessage(MSG.kill, () => {});
  room.onMessage(MSG.fx, () => {});

  setInterval(() => {
    const me = room.state.players.get(room.sessionId);
    if (!me) return;
    // ближайший соперник
    let target: any = null;
    let best = Infinity;
    room.state.players.forEach((p: any, id: string) => {
      if (id === room.sessionId || !p.alive) return;
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      if (d < best) {
        best = d;
        target = p;
      }
    });
    turnTimer -= 0.05;
    if (turnTimer <= 0) {
      turnTimer = 1 + Math.random() * 2;
      strafe = Math.random() < 0.5 ? -1 : 1;
    }
    if (target) yaw = Math.atan2(-(target.x - me.x), -(target.z - me.z));
    const inputs = [];
    for (let k = 0; k < 3; k++) {
      inputs.push({ s: ++seq, f: best > 12 ? 1 : 0, r: strafe, j: Math.random() < 0.01, yaw });
    }
    room.send(MSG.input, inputs);

    if (target && me.alive) {
      const o = throwOrigin(me.x, me.y, me.z, yaw, PLAYER.throwHeight, PLAYER.throwForward);
      const dir = [target.x - o[0], target.y + 1 - o[1], target.z - o[2]];
      if (me.snowCd <= 0 && best < 30) room.send(MSG.throw, { slot: 1, dir });
      if (me.grenadeCd <= 0 && best < 18) room.send(MSG.throw, { slot: 2, dir: [dir[0], dir[1] + best * 0.4, dir[2]] });
    }
  }, 1000 * INPUT_DT * 3);

  console.log(`Бот ${i + 1} (${character}) в игре`);
}

for (let i = 0; i < count; i++) {
  runBot(i).catch((e) => {
    if (e?.code === "ECONNREFUSED") {
      console.error(`Сервер на порту ${SERVER_PORT} не запущен — сначала выполните npm run dev:server`);
      process.exit(1);
    }
    console.error(e);
  });
}
