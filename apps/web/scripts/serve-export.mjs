// Serves a static export the way the real hosting does (infra/site.yml): S3
// behind CloudFront. A request finds the object with exactly that key or gets
// 404.html with status 404. There are no index files in folders, no guessed
// .html and no redirects; only `/` has a default document.
//
//   PORT=3200 node scripts/serve-export.mjs .exports/site
import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { cleanKeys, exportedKeys } from "./site-keys.mjs";

const out = process.argv[2];
const port = Number(process.env.PORT);
if (!out || !port) {
  console.error("Usage: PORT=<port> node scripts/serve-export.mjs <export folder>");
  process.exit(2);
}

const objects = new Map([...exportedKeys(out).map((key) => [key, key]), ...cleanKeys(out)]);
const types = {
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain",
  ".json": "application/json",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

createServer((request, response) => {
  let key;
  try {
    key = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname.slice(1)) || "index.html";
  } catch {
    key = "";
  }
  const file = objects.get(key);
  const sent = file ?? "404.html";
  response.writeHead(file ? 200 : 404, { "content-type": types[extname(sent)] ?? "application/octet-stream" });
  createReadStream(join(out, sent)).pipe(response);
}).listen(port, "localhost");
