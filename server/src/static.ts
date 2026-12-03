import fs from "node:fs";
import http from "node:http";
import path from "node:path";

// Собранный клиент (npm run build). Если его нет — сервер работает только как игровой (режим разработки через Vite).
export const CLIENT_DIST = path.resolve(__dirname, "../../client/dist");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

function send(res: http.ServerResponse, file: string, cache: string): void {
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "Cache-Control": cache,
  });
  fs.createReadStream(file).pipe(res);
}

/** Обработчик HTTP-запросов: отдаёт файлы из client/dist. Запросы матчмейкинга Colyseus перехватывает раньше. */
export function serveClient(req: http.IncomingMessage, res: http.ServerResponse): void {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end();
    return;
  }
  let urlPath: string;
  try {
    urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = path.join(CLIENT_DIST, urlPath);
  if (file !== CLIENT_DIST && !file.startsWith(CLIENT_DIST + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.stat(file, (err, st) => {
    if (!err && st.isFile()) {
      // Файлы из assets/ содержат хэш в имени — их можно кэшировать надолго
      send(res, file, urlPath.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      return;
    }
    const index = path.join(CLIENT_DIST, "index.html");
    if (fs.existsSync(index)) send(res, index, "no-cache");
    else res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Клиент не собран: выполните npm run build");
  });
}
