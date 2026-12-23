// PuthiBook update-feed Worker (deployed as "puthibook-updates").
//
// Serves the electron-updater generic feed from a stable
// *.workers.dev hostname so end users never see a github.com
// download URL. The installer itself is streamed from the latest
// GitHub release — Pages cannot host it (115 MB > 25 MiB file limit)
// and R2 is not enabled on the account. The Worker source here is the
// deployed copy; redeploy with `npx wrangler deploy` from this folder
// (needs CLOUDFLARE_API_TOKEN) or via the Cloudflare MCP tools.

const RELEASE_BASE =
  "https://github.com/habibbrox2/puthibook/releases/latest/download";
const ALLOWED = new Set(["latest.yml"]);
const FILE_RE = /^PuthiBook-Setup-[0-9]+\.[0-9]+\.[0-9]+\.exe(\.blockmap)?$/;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const name = decodeURIComponent(url.pathname.replace(/^\//, ""));
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    if (!ALLOWED.has(name) && !FILE_RE.test(name)) {
      return new Response("Not found", { status: 404 });
    }
    const upstream = `${RELEASE_BASE}/${name}`;
    const headers = {};
    const range = request.headers.get("Range");
    if (range) headers.Range = range;
    const res = await fetch(upstream, { headers, redirect: "follow" });
    const out = new Headers();
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      const v = res.headers.get(h);
      if (v) out.set(h, v);
    }
    out.set(
      "Cache-Control",
      name === "latest.yml" ? "public, max-age=300" : "public, max-age=3600"
    );
    return new Response(request.method === "HEAD" ? null : res.body, {
      status: res.status,
      headers: out,
    });
  },
};
