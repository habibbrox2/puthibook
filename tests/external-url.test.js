/**
 * @jest-environment node
 */
const { parseExternalUrl } = require("../src/external-url");

describe("parseExternalUrl", () => {
  test("accepts plain https URLs", () => {
    expect(parseExternalUrl("https://example.com")).toBe("https://example.com");
    expect(parseExternalUrl("  https://example.com/docs?q=1  ")).toBe(
      "https://example.com/docs?q=1"
    );
  });

  test("rejects other schemes", () => {
    expect(parseExternalUrl("http://example.com")).toBeNull();
    expect(parseExternalUrl("file:///C:/Windows/System32")).toBeNull();
    expect(parseExternalUrl("javascript:alert(1)")).toBeNull();
    expect(parseExternalUrl("data:text/html,<h1>x</h1>")).toBeNull();
  });

  test("rejects embedded credentials", () => {
    expect(parseExternalUrl("https://user:pass@example.com")).toBeNull();
    expect(parseExternalUrl("https://user@example.com")).toBeNull();
  });

  test("rejects control characters and garbage", () => {
    expect(parseExternalUrl("https://example.com/\u0000evil")).toBeNull();
    expect(parseExternalUrl("https://example.com/\r\nX-Injected: 1")).toBeNull();
    expect(parseExternalUrl("not a url")).toBeNull();
    expect(parseExternalUrl("")).toBeNull();
    expect(parseExternalUrl(null)).toBeNull();
    expect(parseExternalUrl(42)).toBeNull();
  });
});
