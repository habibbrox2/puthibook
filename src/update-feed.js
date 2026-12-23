// Update feed resolution for the in-app updater.
//
// Production builds default to the GitHub release feed baked in by
// electron-builder. To hide the GitHub download URL from end users, point
// the updater at a stable Cloudflare Tunnel hostname instead: set
// `url` in update-feed.json (or the PUTHIBOOK_UPDATE_FEED_URL env var at
// build/dev time) to e.g. "https://updates.puthibook.example/" — the
// tunnel must serve latest.yml plus the installer file (see
// docs/cloudflare-tunnel-updates.md and scripts/serve-update-feed.mjs).
//
// A Cloudflare *quick* tunnel URL is not acceptable here: it changes on
// every restart, so an installed app could never find its feed again.
// Only a named tunnel with a fixed hostname works.

/**
 * Normalizes a candidate feed URL. Returns null for anything that is not
 * a plain credential-free https URL, so a typo can never silently point
 * the updater at http or leak credentials into the packaged app.
 */
function normalizeUpdateFeedUrl(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  let url;
  try {
    url = new URL(trimmed);
  } catch (_) {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  url.search = "";
  url.hash = "";
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url.toString();
}

/**
 * Resolves the effective feed URL: env override wins over the bundled
 * config, and an empty/invalid value means "use the packaged default
 * (electron-builder publish feed)" — i.e. no behaviour change until a
 * tunnel hostname is configured.
 */
function resolveUpdateFeedUrl({ env = {}, bundled = null } = {}) {
  const fromEnv = normalizeUpdateFeedUrl(env && env.PUTHIBOOK_UPDATE_FEED_URL);
  if (fromEnv) return { url: fromEnv, source: "env" };
  const fromBundled = normalizeUpdateFeedUrl(bundled && bundled.url);
  if (fromBundled) return { url: fromBundled, source: "bundled" };
  return { url: null, source: "default" };
}

module.exports = { normalizeUpdateFeedUrl, resolveUpdateFeedUrl };
