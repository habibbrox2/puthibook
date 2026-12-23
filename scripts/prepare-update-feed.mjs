// Copies the built installer + latest.yml into updates/ and verifies the
// manifest references the copied file, ready to be served through the
// Cloudflare Tunnel. Usage: node scripts/prepare-update-feed.mjs [installerDir] [outDir]
import { copyFileSync, existsSync, readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const installerDir = resolve(process.argv[2] || "installer");
const outDir = resolve(process.argv[3] || "updates");
const manifestPath = join(installerDir, "latest.yml");
if (!existsSync(manifestPath)) {
  console.error(`No latest.yml in ${installerDir} — build the installer first (npm run dist).`);
  process.exit(1);
}
const manifest = readFileSync(manifestPath, "utf8");
const fileMatch = /path:\s*(\S+)/.exec(manifest) || /url:\s*(\S+)/.exec(manifest);
if (!fileMatch) {
  console.error("latest.yml has no installer path/url entry.");
  process.exit(1);
}
const installerName = fileMatch[1].replace(/^["']|["']$/g, "");
const installerPath = join(installerDir, installerName);
if (!existsSync(installerPath)) {
  console.error(`Installer ${installerName} not found in ${installerDir}.`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
copyFileSync(installerPath, join(outDir, installerName));
copyFileSync(manifestPath, join(outDir, "latest.yml"));
// electron-updater also reads the .blockmap when present; harmless to skip.
console.log(`Prepared update feed in ${outDir}:`);
for (const name of readdirSync(outDir)) console.log(`  ${name}`);
console.log(`\nServe it with: node scripts/serve-update-feed.mjs ${outDir}`);
