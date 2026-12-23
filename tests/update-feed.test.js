/**
 * @jest-environment node
 *
 * Update feed URL resolution: env override, bundled fallback, and strict
 * https-only validation so the packaged app can never be pointed at an
 * insecure or credential-leaking feed URL.
 */
const { normalizeUpdateFeedUrl, resolveUpdateFeedUrl } = require("../src/update-feed");

describe("normalizeUpdateFeedUrl", () => {
  test("accepts a plain https URL and ensures a trailing slash", () => {
    expect(normalizeUpdateFeedUrl("https://updates.example.com")).toBe("https://updates.example.com/");
    expect(normalizeUpdateFeedUrl("https://updates.example.com/")).toBe("https://updates.example.com/");
    expect(normalizeUpdateFeedUrl("https://updates.example.com/feed")).toBe("https://updates.example.com/feed/");
  });

  test("rejects http, credentials, garbage and empty values", () => {
    expect(normalizeUpdateFeedUrl("http://updates.example.com/")).toBeNull();
    expect(normalizeUpdateFeedUrl("https://user:pass@updates.example.com/")).toBeNull();
    expect(normalizeUpdateFeedUrl("not a url")).toBeNull();
    expect(normalizeUpdateFeedUrl("")).toBeNull();
    expect(normalizeUpdateFeedUrl(null)).toBeNull();
    expect(normalizeUpdateFeedUrl(undefined)).toBeNull();
  });

  test("strips query and fragment", () => {
    expect(normalizeUpdateFeedUrl("https://updates.example.com/?token=x#y")).toBe("https://updates.example.com/");
  });
});

describe("resolveUpdateFeedUrl", () => {
  test("env wins over bundled config", () => {
    const resolved = resolveUpdateFeedUrl({
      env: { PUTHIBOOK_UPDATE_FEED_URL: "https://tunnel.example.com/" },
      bundled: { url: "https://bundled.example.com/" },
    });
    expect(resolved).toEqual({ url: "https://tunnel.example.com/", source: "env" });
  });

  test("falls back to bundled config, then to the packaged default", () => {
    expect(resolveUpdateFeedUrl({ env: {}, bundled: { url: "https://bundled.example.com" } }))
      .toEqual({ url: "https://bundled.example.com/", source: "bundled" });
    expect(resolveUpdateFeedUrl({ env: {}, bundled: { url: "" } }))
      .toEqual({ url: null, source: "default" });
    expect(resolveUpdateFeedUrl({ env: { PUTHIBOOK_UPDATE_FEED_URL: "http://insecure/" }, bundled: null }))
      .toEqual({ url: null, source: "default" });
  });
});
