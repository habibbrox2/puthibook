/**
 * First-run user-data continuity.
 *
 * Renaming the product changes Electron's default userData directory, so the
 * renderer's localStorage (theme, panel state) would appear empty after the
 * upgrade. This module copies the legacy directory into the current one once,
 * before the renderer window is created. Kept pure/injectable for testing.
 */

const path = require("path");
const fs = require("fs");

const LEGACY_APP_NAME = "PuthiFlow";
const MARKER_FILE = ".puthibook-data-migrated";

/**
 * Builds the legacy userData path from the appData root.
 * @param {string} appDataRoot
 * @returns {string}
 */
function legacyUserDataPath(appDataRoot) {
  return path.join(appDataRoot, LEGACY_APP_NAME);
}

/**
 * Copies legacy user data into the current directory once.
 *
 * @param {object} options
 * @param {string} options.appDataRoot    e.g. %APPDATA%
 * @param {string} options.currentUserData e.g. app.getPath("userData")
 * @param {object} [options.fsModule]     injectable fs (cpSync, existsSync, mkdirSync, writeFileSync)
 * @returns {{migrated: boolean, reason?: string}}
 */
function migrateUserData({ appDataRoot, currentUserData, fsModule = fs }) {
  const source = legacyUserDataPath(appDataRoot);
  if (!fsModule.existsSync(source)) return { migrated: false, reason: "no-legacy-data" };
  if (typeof currentUserData !== "string" || !currentUserData) {
    return { migrated: false, reason: "no-target" };
  }
  const marker = path.join(currentUserData, MARKER_FILE);
  if (fsModule.existsSync(marker)) return { migrated: false, reason: "already-migrated" };
  if (fsModule.existsSync(currentUserData)) {
    let entries = [];
    try {
      entries = fsModule.readdirSync ? fsModule.readdirSync(currentUserData) : [];
    } catch (_) {
      entries = [];
    }
    if (entries.some((entry) => entry !== MARKER_FILE)) {
      // Never overwrite an existing profile.
      fsModule.writeFileSync(marker, "skipped\n");
      return { migrated: false, reason: "target-not-empty" };
    }
  }
  try {
    fsModule.mkdirSync(currentUserData, { recursive: true });
    if (typeof fsModule.cpSync === "function") {
      fsModule.cpSync(source, currentUserData, { recursive: true, force: false });
    }
    fsModule.writeFileSync(marker, "migrated\n");
    return { migrated: true };
  } catch (err) {
    return { migrated: false, reason: `error: ${(err && err.message) || err}` };
  }
}

module.exports = {
  LEGACY_APP_NAME,
  MARKER_FILE,
  legacyUserDataPath,
  migrateUserData,
};
