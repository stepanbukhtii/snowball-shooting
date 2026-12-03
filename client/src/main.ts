import "./style.css";
import { Client } from "colyseus.js";
import { CHARACTERS, CHARACTER_IDS, CharacterId, JoinOptions, ROOM_NAME, SERVER_PORT } from "@arena/shared";
import { Game } from "./game/Game";

const nickInput = document.getElementById("nick") as HTMLInputElement;
const charsEl = document.getElementById("characters")!;
const playBtn = document.getElementById("play") as HTMLButtonElement;
const errorEl = document.getElementById("menu-error")!;
const menuEl = document.getElementById("menu")!;

let selected: CharacterId = (localStorage.getItem("character") as CharacterId) || "artem";
if (!CHARACTER_IDS.includes(selected)) selected = "artem";
nickInput.value = localStorage.getItem("nick") ?? "";

/**
 * Где на фото персонажа лицо — чтобы в кружке выбора было видно его крупным планом.
 * x, y — центр лица (доли ширины и высоты фото от левого верхнего угла),
 * size — сторона квадрата вокруг головы (доля высоты фото).
 * При замене фото в client/public/characters значения нужно подобрать заново.
 */
interface FaceCrop {
  x: number;
  y: number;
  size: number;
}
const FACE_CROP: Partial<Record<CharacterId, FaceCrop>> = {
  artem: { x: 0.504, y: 0.14, size: 0.22 },
  igoryan: { x: 0.502, y: 0.16, size: 0.22 },
  stepan: { x: 0.5, y: 0.13, size: 0.19 },
  zhekos: { x: 0.5, y: 0.145, size: 0.19 },
};
// Для фото в полный рост без своих значений: голова вверху по центру
const DEFAULT_FACE_CROP: FaceCrop = { x: 0.5, y: 0.14, size: 0.2 };

function cropToFace(el: HTMLElement, img: HTMLImageElement, crop: FaceCrop): void {
  // Размеры — в долях от кружка, поэтому от размера кружка в CSS не зависят
  const w = img.naturalWidth / (crop.size * img.naturalHeight); // ширина фото в диаметрах кружка
  const h = 1 / crop.size;
  // background-position в процентах: p = (смещение центра) / (кружок - фото)
  const px = (0.5 - crop.x * w) / (1 - w);
  const py = (0.5 - crop.y * h) / (1 - h);
  el.style.backgroundSize = `${w * 100}% ${h * 100}%`;
  el.style.backgroundPosition = `${px * 100}% ${py * 100}%`;
}

for (const id of CHARACTER_IDS) {
  const c = CHARACTERS[id];
  const btn = document.createElement("button");
  btn.className = "char";
  btn.style.setProperty("--c", c.color);
  btn.dataset.id = id;
  btn.innerHTML = `<div class="avatar"></div><div><div class="title"></div><div class="desc"></div></div>`;
  btn.querySelector(".title")!.textContent = c.name;
  btn.querySelector(".desc")!.textContent = c.description;
  // Фото персонажа: положите файл в client/public/characters/<id>.jpg
  const avatar = btn.querySelector<HTMLElement>(".avatar")!;
  const img = new Image();
  img.onload = () => {
    avatar.style.backgroundImage = `url(${img.src})`;
    cropToFace(avatar, img, FACE_CROP[id] ?? DEFAULT_FACE_CROP);
  };
  img.src = `/characters/${id}.jpg`;
  btn.addEventListener("click", () => {
    selected = id;
    renderSelection();
  });
  charsEl.appendChild(btn);
}

function renderSelection(): void {
  charsEl.querySelectorAll<HTMLElement>(".char").forEach((el) => el.classList.toggle("selected", el.dataset.id === selected));
}
renderSelection();

async function play(): Promise<void> {
  const name = nickInput.value.trim();
  if (!name) {
    errorEl.textContent = "Введите ник";
    nickInput.focus();
    return;
  }
  localStorage.setItem("nick", name);
  localStorage.setItem("character", selected);
  playBtn.disabled = true;
  errorEl.textContent = "";
  try {
    // В разработке клиент отдаёт Vite (5173), а сервер на своём порту; в сборке клиент отдаёт сам игровой сервер
    const host = import.meta.env.DEV ? `${location.hostname}:${SERVER_PORT}` : location.host;
    const client = new Client(`${location.protocol === "https:" ? "wss" : "ws"}://${host}`);
    const options: JoinOptions = { name, character: selected };
    const room = await client.joinOrCreate(ROOM_NAME, options);
    menuEl.classList.add("hidden");
    const game = new Game(room, selected, (byUser) => {
      menuEl.classList.remove("hidden");
      playBtn.disabled = false;
      errorEl.textContent = byUser ? "" : "Соединение с сервером потеряно";
    });
    game.start();
  } catch (e) {
    console.error(e);
    errorEl.textContent = "Не удалось подключиться к серверу";
    playBtn.disabled = false;
  }
}

playBtn.addEventListener("click", play);
nickInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") play();
});
