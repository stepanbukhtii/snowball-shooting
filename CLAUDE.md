# Grenade Arena — браузерная 3D мультиплеер-игра

Геймдизайн и все правила — в GAME_DESIGN.md.

## Стек
- TypeScript (монорепо на npm workspaces: /client, /server, /shared)
- Клиент: Three.js + Vite, UI меню на HTML/CSS; вид от первого лица (камера на высоте глаз `PLAYER.eyeHeight`, рука с предметом — client/src/game/ViewModel.ts, рисуется вторым проходом поверх мира; модели гранат — client/src/game/GrenadeModels.ts)
- Сервер: Node.js + Colyseus 0.15 (`colyseus@0.15`, `@colyseus/schema@2`, `colyseus.js@0.15` — версии должны совпадать), одна постоянная комната `arena`. Пакет server — CommonJS (без `"type": "module"`): Colyseus 0.15 не отдаёт именованные экспорты в ESM
- Физика:
  - Движение персонажей и петуха — свой детерминированный AABB-контроллер в /shared/movement.ts (общий для клиента и сервера, нужен для предсказания движения на клиенте)
  - Полёт и отскоки гранат — Rapier (rapier3d-compat) на сервере
  - Снежки — пошаговый raycast по боксам карты (/shared/geometry.ts)
- Модели персонажей: client/public/models/<id>.glb (скелет Mixamo + клипы idle, run, jump, throw, death), собираются из файлов Mixamo в /3d скриптом `3d/build_models.py` (Blender, запуск — в шапке скрипта). На клиенте — client/src/game/CharacterModels.ts: два слоя анимации (ноги / корпус с руками), чтобы бросок шёл на бегу. Если .glb не загрузился — аватар из примитивов (Avatar.ts)
- Фото персонажей: client/public/characters/<id>.jpg (artem, zhekos, igoryan, stepan) — если файл есть, он подхватывается в меню и на голову модели

## Архитектура
- Сервер авторитетный: клиент шлёт только ввод (`input` — движение по шагам 60 Гц, `throw` — слот и направление прицела), сервер считает урон, хил, эффекты, смерть и респаун
- Клиент предсказывает движение своего игрока тем же кодом из /shared/movement.ts и сверяется с сервером по `lastSeq` (reconciliation)
- Серверные сущности (/server/src/entities): Player, Projectile, Zone (дым), Pickup (капуста), Npc (петух), StatusEffect (дебафф пивка); общий update каждый тик (20 Гц) в /server/src/game/Game.ts
- Состояние для клиентов — Colyseus schema (/server/src/schema.ts); разовые события (взрывы, попадания, убийства) — `broadcast` сообщения `fx` и `kill`
- Карта описана в /shared/map.json (список боксов: центр `pos`, размер `size`, `color`; точки спавна), её грузят и клиент, и сервер
- Все параметры персонажей и гранат — в /shared/config.ts

## Структура
- /client — фронтенд (Vite), src/game — сцена, ввод, аватары, эффекты, HUD
- /server — игровой сервер (Colyseus), src/game — симуляция, src/entities — сущности
- /shared — общие типы и константы (config.ts, map.json, movement.ts, geometry.ts, types.ts)

## Команды
Все из корня проекта (подробнее — README.md):
- `npm install` — ставит зависимости всех пакетов
- `npm run dev:server` — сервер (tsx watch), то же что `npm run dev` в /server
- `npm run dev:client` — клиент (Vite), то же что `npm run dev` в /client
- `npm run bot 3` — подключить N ботов к запущенному серверу (для теста в одиночку)
- `npm run selftest` — проверка игровой логики (урон, гранаты, петух, респаун) без сети
- `npm run typecheck` — проверка типов всех пакетов
- `npm run build` + `npm start` — продакшн: сервер отдаёт собранный client/dist и WebSocket на одном порту (`PORT` или 2567); деплой на Render — render.yaml
- Сервер на порту 2567, клиент на 5173 (Vite слушает все интерфейсы, друзья в локальной сети заходят по IP)
- Долгоживущие процессы (сервер, клиент, боты) пользователь запускает сам в своих терминалах; не запускать их в фоне без просьбы
