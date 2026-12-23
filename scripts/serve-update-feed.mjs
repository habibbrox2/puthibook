// Minimal static file server for the update feed served through the
// Cloudflare Tunnel. Supports HTTP Range (electron-updater may request
// partial content) and binds to loopback only — the tunnel is the
// public entry point, this server must never be exposed directly.
//
// Usage: node scripts/serve-update-feed.mjs [dir] [port]
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join, resolve, basename } from "node:path";

const dir = resolve(process.argv[2] || "updates");
const port = Number(process.argv[3] || process.env.UPDATE_FEED_PORT || 8787);

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const name = basename(decodeURIComponent(url.pathname));
    if (!name || name !== decodeURIComponent(url.pathname).replace(/^\//, "")) {
      res.writeHead(404).end("Not found");
      return;
    }
    const file = join(dir, name);
    if (!existsSync(file)) {
      res.writeHead(404).end("Not found");
      return;
    }
    const { size } = statSync(file);
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end) {
        res.writeHead(416).end();
        return;
      }
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": "application/octet-stream",
      });
      createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      "Content-Length": size,
      "Accept-Ranges": "bytes",
      "Content-Type": "application/octet-stream",
    });
    createReadStream(file).pipe(res);
  } catch (_) {
    res.writeHead(500).end("Server error");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Update feed serving ${dir} on http://127.0.0.1:${port} (tunnel entry point)`);
});
