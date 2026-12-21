

/**
 * Windows Explorer right-click integration.
 *
 * Everything is written under HKEY_CURRENT_USER, so no administrator rights and
 * no elevation prompt are needed. Verbs are registered through
 * `SystemFileAssociations` so they are added to every file of that type without
 * taking over the user's default program for the extension.
 *
 * The module is deliberately split into pure builders (easy to test) and thin
 * `reg.exe` runners. Nothing here parses untrusted input: the only strings that
 * reach the registry come from this file plus `process.execPath`.
 */

const REG_EXE = "reg.exe";
const fs = require("fs");
const os = require("os");
const path = require("path");

/** Registry paths in `.reg` files use the short hive names; `reg query` prints long ones. */
function normalizeKey(key) {
  return String(key)
    .replace(/^HKEY_CURRENT_USER/i, "HKCU")
    .replace(/^HKEY_LOCAL_MACHINE/i, "HKLM")
    .replace(/^HKEY_CLASSES_ROOT/i, "HKCR")
    .replace(/^HKEY_USERS/i, "HKU")
    .toLowerCase();
}

/**
 * Bumped whenever the verb set changes (labels, icons, hidden verbs). At every
 * launch the registered version is compared against this value; a mismatch
 * rewrites the whole integration, so an already-installed copy picks up label
 * or behaviour changes on its next start.
 */
const PLAN_VERSION = "4";

/**
 * `scope` decides where a verb is registered:
 *   - "images":        only formats that can be converted to PDF
 *   - "pdf+images":    the file types the app can open
 *   - "any":           every file (`*`), so a mixed selection can be combined
 *   - "images+pdf+any": all of the above, so the Combine entry sits right next
 *     to Convert on image files (same registry source = adjacent in the menu)
 *     and still appears for PDFs and mixed selections.
 *
 * `extended: true` hides a verb from the normal menu; it appears only when the
 * user right-clicks with Shift held (Windows "extended verbs").
 */
const SHELL_VERBS = [
  {
    id: "PuthiBook.Convert",
    label: "Convert to PuthiBook PDF",
    flag: "--convert-images",
    scope: "images",
  },
  {
    id: "PuthiBook.Combine",
    label: "Combine files in PuthiBook…",
    flag: "--combine-pdf",
    scope: "images+pdf+any",
  },
  {
    id: "PuthiBook.Open",
    label: "Open in PuthiBook",
    flag: "--open",
    scope: "pdf+images",
    extended: true,
  },
];

function isSupported() {
  return process.platform === "win32";
}

/** `"C:\path with spaces\PuthiBook.exe" "--open" "%1"` */
function quote(value) {
  return `"${String(value).replace(/"/g, "")}"`;
}

/**
 * Builds the exact command line Explorer will run for a verb.
 *
 * A development run needs the app directory as the first argument, because
 * `electron.exe` alone does not know which app to start.
 */
function buildCommand({ exePath, appPath, flag, packaged }) {
  const parts = [quote(exePath)];
  if (!packaged && appPath) parts.push(quote(appPath));
  // The selected file must stay quoted: Explorer substitutes %1 in place, and
  // unquoted paths with spaces would split into several arguments.
  parts.push(flag, "\"%1\"");
  return parts.join(" ");
}

function verbRoot(scopeTarget, id) {
  // `*` is the all-files ProgID; extensions go through SystemFileAssociations so
  // the verb is added without changing the user's default program.
  const base =
    scopeTarget === "*"
      ? "HKCU\\Software\\Classes\\*"
      : `HKCU\\Software\\Classes\\SystemFileAssociations\\${scopeTarget}`;
  return `${base}\\shell\\${id}`;
}

/** Every registry key the verb occupies, used for both install and removal. */
function scopeTargets(verb, extensions) {
  const images = extensions.map((ext) => `.${ext}`);
  switch (verb.scope) {
    case "images":
      return images;
    case "any":
      return ["*"];
    case "pdf+images":
      return [".pdf", ...images];
    case "images+pdf+any":
      return [...images, ".pdf", "*"];
    default:
      throw new Error(`Unknown verb scope: ${verb.scope}`);
  }
}

/**
 * Returns a flat plan of registry operations. Pure: no I/O, no globals.
 *
 * @param {{exePath: string, appPath?: string, packaged?: boolean,
 *          extensions: string[]}} options
 * @returns {Array<{key: string, name: string, data: string}>}
 */
function buildPlan({ exePath, appPath, packaged = false, extensions = [] }) {
  if (typeof exePath !== "string" || exePath.trim() === "") {
    throw new Error("Executable path is required for shell integration.");
  }
  if (!Array.isArray(extensions) || extensions.length === 0) {
    throw new Error("At least one image extension is required.");
  }

  const plan = [];
  for (const verb of SHELL_VERBS) {
    const command = buildCommand({ exePath, appPath, flag: verb.flag, packaged });
    for (const target of scopeTargets(verb, extensions)) {
      const root = verbRoot(target, verb.id);
      plan.push({ key: root, name: "MUIVerb", data: verb.label });
      plan.push({ key: root, name: "Icon", data: `${quote(exePath)},0` });
      // Player = one invocation for the whole selection (up to 100 files),
      // which is what a batch conversion needs.
      plan.push({ key: root, name: "MultiSelectModel", data: "Player" });
      if (verb.extended) {
        // Empty "Extended" value = Shift+right-click only, exactly like the
        // built-in "Print"-style extended verbs.
        plan.push({ key: root, name: "Extended", data: "" });
      }
      plan.push({ key: `${root}\\command`, name: "", data: command });
    }
  }
  // Marker so an installed copy can detect that the verb set changed and
  // rewrite itself (labels, icons, hidden verbs) on the next start.
  plan.push({
    key: "HKCU\\Software\\Classes\\PuthiBook.Integration",
    name: "Version",
    data: PLAN_VERSION,
  });
  return plan;
}

/** Unique keys in a plan, command subkeys first so parents delete cleanly. */
function planKeys(plan) {
  const keys = [...new Set(plan.map((op) => op.key))];
  return keys.sort((a, b) => b.length - a.length);
}

/** The verb keys themselves (no `\command` subkeys); deleting one removes both. */
function planRoots(plan) {
  return planKeys(plan)
    .filter((key) => !/\\command$/i.test(key))
    .sort();
}

function runReg(execFileSync, args) {
  return execFileSync(REG_EXE, args, {
    windowsHide: true,
    stdio: "ignore",
    timeout: 15000,
  });
}

/** Escapes a value for a `.reg` file string literal. */
function escapeRegString(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
}

/**
 * Pure: renders a plan as a `.reg` file body, so one `reg.exe import`
 * creates or repairs every key instead of one `reg.exe add` per value.
 */
function buildRegFile(plan) {
  const lines = ["Windows Registry Editor Version 5.00", ""];
  const byKey = new Map();
  for (const op of plan) {
    if (!byKey.has(op.key)) byKey.set(op.key, []);
    byKey.get(op.key).push(op);
  }
  for (const [key, ops] of byKey) {
    lines.push(`[${key}]`);
    for (const op of ops) {
      const name = op.name === "" ? "@" : escapeRegString(op.name);
      lines.push(`${name}=${escapeRegString(op.data)}`);
    }
    lines.push("");
  }
  return lines.join("\r\n");
}

/** Registry roots are internal constants; refuse anything cmd.exe could interpret. */
const SAFE_QUERY_ROOT = /^HKCU\\Software\\Classes\\[A-Za-z0-9._*\\-]+$/;

/**
 * Runs `reg.exe query <root> /s` with the console switched to UTF-8 first.
 * `reg.exe` writes redirected stdout in the active code page, so without
 * `chcp 65001` a label like "PuthiBook…" or a non-ASCII executable path would
 * never compare equal to the expected plan data.
 */
function queryRegistryRoot(execFileSync, root) {
  if (!SAFE_QUERY_ROOT.test(root)) {
    throw new Error(`Unsupported registry root: ${root}`);
  }
  const line = `chcp 65001>nul & reg.exe query ${root} /s`;
  return execFileSync("cmd.exe", ["/d", "/c", line], {
    windowsHide: true,
    encoding: "utf8",
    timeout: 15000,
  });
}

/**
 * Applies a plan with a single `reg.exe import` call. `execFileSync` is
 * injected so tests can assert the exact argument list without touching the
 * real registry.
 */
function applyPlan(plan, { execFileSync }) {
  if (typeof execFileSync !== "function") {
    throw new Error("execFileSync is required.");
  }
  const file = path.join(
    os.tmpdir(),
    `puthibook-shell-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.reg`
  );
  try {
    const body = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(buildRegFile(plan), "utf16le"),
    ]);
    fs.writeFileSync(file, body);
    runReg(execFileSync, ["import", file]);
  } finally {
    try {
      fs.unlinkSync(file);
    } catch (_) {
      /* temp file never created or already gone */
    }
  }
  return true;
}

/** Removes every key in a plan. Missing keys are not an error. */
function removePlan(plan, { execFileSync }) {
  if (typeof execFileSync !== "function") {
    throw new Error("execFileSync is required.");
  }
  for (const key of planKeys(plan)) {
    try {
      runReg(execFileSync, ["delete", key, "/f"]);
    } catch (_) {
      /* already absent: nothing to clean up */
    }
  }
  return true;
}

/**
 * Reads the integration back from the registry using a few recursive
 * `reg.exe query <root> /s` calls instead of one process per value.
 *
 * Two things are checked: the `PuthiBook.Integration\Version` marker (so a
 * renamed label or a new verb gets repaired on the next launch) and every
 * registered value and command line (so a moved or reinstalled executable gets
 * repaired too). This reports the true state of the feature, not just "some
 * keys exist".
 */
function planMatches(plan, { execFileSync }) {
  if (typeof execFileSync !== "function") return false;
  const version = plan.find(
    (op) => op.key.endsWith("\\PuthiBook.Integration") && op.name === "Version"
  );
  if (!version) return false;

  // Parse `reg query` output into key -> (value name -> data).
  const registry = new Map();
  const parse = (output) => {
    if (typeof output !== "string") return;
    let current = null;
    for (const rawLine of output.split(/\r?\n/)) {
      if (!rawLine.trim()) continue;
      if (/^HKEY_/i.test(rawLine)) {
        const key = normalizeKey(rawLine.trim());
        current = registry.get(key);
        if (!current) {
          current = new Map();
          registry.set(key, current);
        }
        continue;
      }
      if (!current) continue;
      const match = /^\s{4}(.+?)\s{4}(REG_[A-Z_]+)(?:\s{4}(.*))?$/.exec(rawLine);
      if (!match) continue;
      const rawName = match[1].trim();
      const name = rawName.toLowerCase() === "(default)" ? "" : rawName.toLowerCase();
      current.set(name, match[3] === undefined ? "" : match[3].replace(/\s+$/, ""));
    }
  };

  // Group checks under as few recursive roots as possible.
  const classes = "hkcu\\software\\classes\\";
  const sfaRoot = "HKCU\\Software\\Classes\\SystemFileAssociations";
  const roots = new Map();
  const addRoot = (root) => {
    const key = normalizeKey(root);
    if (!roots.has(key)) roots.set(key, root);
  };
  for (const op of plan) {
    const key = normalizeKey(op.key);
    if (key.startsWith(`${classes}systemfileassociations\\`)) addRoot(sfaRoot);
    else if (key.startsWith(`${classes}*`)) addRoot("HKCU\\Software\\Classes\\*");
    else addRoot(op.key.replace(/\\command$/i, ""));
  }

  for (const root of roots.values()) {
    try {
      const output = queryRegistryRoot(execFileSync, root);
      parse(output);
    } catch (_) {
      /* missing root: its values stay absent and fail the check below */
    }
  }

  return plan.every((op) => {
    const values = registry.get(normalizeKey(op.key));
    if (!values) return false;
    return values.get(op.name.toLowerCase()) === op.data;
  });
}

/**
 * Legacy PuthiFlow verb cleanup. Existing installations have the old verbs in
 * Explorer's context menu; when the PuthiBook integration is enabled we delete
 * them so users never see two brands for the same action. Missing keys are not
 * an error, and the marker is removed last via the shared helper below.
 */
const LEGACY_VERB_IDS = ["PuthiFlow.Convert", "PuthiFlow.Combine", "PuthiFlow.Open"];
const LEGACY_MARKER_KEY = "HKCU\\Software\\Classes\\PuthiFlow.Integration";

/**
 * Pure: the exact registry keys used by the old brand's integration.
 * @param {string[]} extensions
 * @returns {string[]}
 */
function buildLegacyCleanupPlan(extensions = []) {
  const scopes = [
    { id: LEGACY_VERB_IDS[0], scope: "images" },
    { id: LEGACY_VERB_IDS[1], scope: "images+pdf+any" },
    { id: LEGACY_VERB_IDS[2], scope: "pdf+images" },
  ];
  const keys = [];
  for (const { id, scope } of scopes) {
    for (const target of scopeTargets({ scope }, extensions)) {
      keys.push(verbRoot(target, id));
    }
  }
  keys.push(LEGACY_MARKER_KEY);
  return keys;
}

/** Removes the legacy keys. Idempotent; safe to call on every startup. */
function removeLegacyIntegration(extensions = [], { execFileSync } = {}) {
  if (typeof execFileSync !== "function") {
    throw new Error("execFileSync is required.");
  }
  for (const key of buildLegacyCleanupPlan(extensions)) {
    try {
      runReg(execFileSync, ["delete", key, "/f"]);
    } catch (_) {
      /* absent key: nothing to clean up */
    }
  }
  return true;
}

module.exports = {
  PLAN_VERSION,
  SHELL_VERBS,
  LEGACY_VERB_IDS,
  LEGACY_MARKER_KEY,
  buildPlan,
  buildCommand,
  buildRegFile,
  buildLegacyCleanupPlan,
  removeLegacyIntegration,
  applyPlan,
  removePlan,
  planMatches,
  planKeys,
  planRoots,
  isSupported,
  REG_EXE,
};
