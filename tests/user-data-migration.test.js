/**
 * @jest-environment node
 */
const path = require("path");
const {
  LEGACY_APP_NAME,
  MARKER_FILE,
  legacyUserDataPath,
  migrateUserData,
} = require("../src/user-data-migration");

function fakeFs({ legacy = true, targetEntries = [], cpThrows = false } = {}) {
  const files = new Set(targetEntries);
  const calls = [];
  return {
    calls,
    existsSync(p) {
      if (p.endsWith(MARKER_FILE)) return files.has(MARKER_FILE);
      if (p.includes(LEGACY_APP_NAME)) return legacy;
      if (p === TARGET || p.endsWith("userData")) {
        return files.size > 0 || targetEntries.length > 0;
      }
      return false;
    },
    readdirSync() {
      return [...files];
    },
    mkdirSync(...args) {
      calls.push(["mkdir", ...args]);
    },
    cpSync(...args) {
      if (cpThrows) throw new Error("disk full");
      calls.push(["cp", ...args]);
    },
    writeFileSync(p, data) {
      calls.push(["write", p, data]);
      files.add(MARKER_FILE);
    },
  };
}

const APPDATA = "C:\\Users\\test\\AppData\\Roaming";
const TARGET = path.join(APPDATA, "PuthiBook");

describe("user-data migration", () => {
  test("legacy path is built from the appData root", () => {
    expect(legacyUserDataPath(APPDATA)).toBe(path.join(APPDATA, "PuthiFlow"));
  });

  test("copies legacy data into an empty target and stamps a marker", () => {
    const fs = fakeFs({ legacy: true });
    expect(migrateUserData({ appDataRoot: APPDATA, currentUserData: TARGET, fsModule: fs })).toEqual({
      migrated: true,
    });
    expect(fs.calls.some(([op]) => op === "cp")).toBe(true);
    expect(fs.calls.some(([op, p]) => op === "write" && p.endsWith(MARKER_FILE))).toBe(true);
  });

  test("skips when the target already has data and does not overwrite it", () => {
    const fs = fakeFs({ legacy: true, targetEntries: ["Local Storage"] });
    expect(migrateUserData({ appDataRoot: APPDATA, currentUserData: TARGET, fsModule: fs })).toEqual({
      migrated: false,
      reason: "target-not-empty",
    });
    expect(fs.calls.some(([op]) => op === "cp")).toBe(false);
  });

  test("skips when no legacy directory exists", () => {
    const fs = fakeFs({ legacy: false });
    expect(migrateUserData({ appDataRoot: APPDATA, currentUserData: TARGET, fsModule: fs })).toEqual({
      migrated: false,
      reason: "no-legacy-data",
    });
  });

  test("skips when already migrated", () => {
    const fs = fakeFs({ legacy: true, targetEntries: [MARKER_FILE] });
    expect(migrateUserData({ appDataRoot: APPDATA, currentUserData: TARGET, fsModule: fs })).toEqual({
      migrated: false,
      reason: "already-migrated",
    });
  });

  test("reports a copy failure without throwing", () => {
    const fs = fakeFs({ legacy: true, cpThrows: true });
    expect(migrateUserData({ appDataRoot: APPDATA, currentUserData: TARGET, fsModule: fs })).toEqual({
      migrated: false,
      reason: "error: disk full",
    });
  });
});
