/**
 * Electron end-to-end smoke test.
 *
 * Launches the real main process, checks the window, runs an axe accessibility
 * scan on the empty state, opens the bundled sample PDF and verifies that
 * pdf.js rendered a page canvas.
 */
const path = require("path");
const fs = require("fs");
const { test, expect, _electron: electron } = require("@playwright/test");

const ROOT = path.join(__dirname, "..", "..");
const SCREENSHOT_DIR = path.join(ROOT, "test-results", "e2e");
const AXE_PATH = require.resolve("axe-core/axe.min.js");

function summarize(violations) {
  return violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.length,
    help: v.help,
  }));
}

test("launches, is accessible, and opens the sample PDF", async () => {
  const app = await electron.launch({
    args: [path.join(ROOT, "src", "main.js")],
    cwd: ROOT,
  });

  try {
    const window = await app.firstWindow();
    await expect(window).toHaveTitle(/PuthiBook/);

    // Deterministic scan: the sidebar state is persisted in localStorage, so
    // open it explicitly to include the navigation items on every machine.
    const sidebarOpen = await window.evaluate(() =>
      document.getElementById("app").classList.contains("sidebar-open")
    );
    if (!sidebarOpen) await window.click("#btn-sidebar");

    // @axe-core/playwright's AxeBuilder opens a new page for its frame, which
    // Electron does not support (Target.createTarget), and the app's CSP blocks
    // injected inline scripts. Playwright's evaluate runs through the debugging
    // protocol (outside CSP), so axe-core is evaluated there instead.
    const axeSource = fs.readFileSync(AXE_PATH, "utf8");
    const results = await window.evaluate(async (source) => {
      // eslint-disable-next-line no-eval
      eval(source);
      return await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      });
    }, axeSource);
    const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    expect(serious, JSON.stringify(summarize(serious), null, 2)).toEqual([]);

    await window.click("#btn-sample-empty");
    await expect(window.locator("#file-name")).toContainText("sample.pdf", { timeout: 30000 });
    await expect(window.locator("#viewer .page canvas").first()).toBeVisible({ timeout: 30000 });

    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await window.screenshot({ path: path.join(SCREENSHOT_DIR, "sample-open.png") });
  } finally {
    await app.close();
  }
});
