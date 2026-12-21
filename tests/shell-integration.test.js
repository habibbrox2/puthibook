/**
 * @jest-environment node
 *
 * Explorer right-click integration: pure plan builders plus the thin reg.exe
 * runner. No test writes to the real registry — `execFileSync` is injected.
 */

const {
  PLAN_VERSION,
  SHELL_VERBS,
  buildPlan,
  buildCommand,
  buildRegFile,
  buildLegacyCleanupPlan,
  removeLegacyIntegration,
  LEGACY_VERB_IDS,
  LEGACY_MARKER_KEY,
  applyPlan,
  removePlan,
  planMatches,
  planKeys,
  planRoots,
  isSupported,
  REG_EXE,
} = require("../src/shell-integration");

const EXE = "C:\\Apps\\PuthiFlow\\PuthiFlow.exe";
const APP = "F:\\Development\\Projects\\PuthiFlow";
const EXTENSIONS = ["png", "jpg", "webp"];

function plan(options = {}) {
  return buildPlan({ exePath: EXE, extensions: EXTENSIONS, ...options });
}

function opFor(planOps, key, name) {
  return planOps.find(
    (op) => op.key === key && op.name === name
  );
}

function rootsFor(planOps, id) {
  return planRoots(planOps).filter((key) => key.includes(`\\shell\\${id}`));
}

describe("plugin surface", () => {
  test("declares the two visible menu items plus the Shift-only open verb", () => {
    expect(SHELL_VERBS.map((verb) => verb.label)).toEqual([
      "Convert to PuthiBook PDF",
      "Combine files in PuthiBook…",
      "Open in PuthiBook",
    ]);
    expect(new Set(SHELL_VERBS.map((verb) => verb.id)).size).toBe(3);
    expect(SHELL_VERBS.map((verb) => verb.flag)).toEqual([
      "--convert-images",
      "--combine-pdf",
      "--open",
    ]);
    // Only "Open" is hidden behind Shift+right-click.
    expect(SHELL_VERBS.map((verb) => Boolean(verb.extended))).toEqual([
      false,
      false,
      true,
    ]);
  });

  test("reports platform support honestly", () => {
    expect(isSupported()).toBe(process.platform === "win32");
  });
});

describe("legacy PuthiFlow cleanup", () => {
  test("builds old verb roots and the old marker key", () => {
    const keys = buildLegacyCleanupPlan(EXTENSIONS);
    for (const id of LEGACY_VERB_IDS) {
      expect(keys.some((key) => key.includes(`\\shell\\${id}`))).toBe(true);
    }
    expect(keys).toContain(LEGACY_MARKER_KEY);
    expect(keys.every((key) => key.startsWith("HKCU\\Software\\Classes\\"))).toBe(true);
  });

  test("deletes every legacy key and tolerates missing ones", () => {
    const calls = [];
    const execFileSync = (cmd, args) => {
      calls.push([cmd, args]);
      throw new Error("key not found"); // absent keys must be ignored
    };
    expect(removeLegacyIntegration(EXTENSIONS, { execFileSync })).toBe(true);
    expect(calls).toHaveLength(buildLegacyCleanupPlan(EXTENSIONS).length);
    expect(calls.every(([cmd, args]) => cmd === "reg.exe" && args[0] === "delete")).toBe(true);
  });
});

describe("command lines", () => {
  test("a packaged build runs the exe directly", () => {
    expect(
      buildCommand({ exePath: EXE, flag: "--open", packaged: true })
    ).toBe(`"${EXE}" --open "%1"`);
  });

  test("a development build passes the app directory first", () => {
    expect(
      buildCommand({ exePath: EXE, appPath: APP, flag: "--combine-pdf", packaged: false })
    ).toBe(`"${EXE}" "${APP}" --combine-pdf "%1"`);
  });

  test("quotes in a path cannot escape the argument", () => {
    const command = buildCommand({
      exePath: "C:\\evil\" & calc.exe",
      flag: "--open",
      packaged: true,
    });
    expect(command).toBe("\"C:\\evil & calc.exe\" --open \"%1\"");
    expect(command.match(/"/g)).toHaveLength(4);
  });
});

describe("buildPlan", () => {
  test("registers Convert on every supported image type", () => {
    const ops = plan();
    for (const extension of EXTENSIONS) {
      expect(
        opFor(
          ops,
          `HKCU\\Software\\Classes\\SystemFileAssociations\\.${extension}\\shell\\PuthiBook.Convert\\command`,
          ""
        ).data
      ).toBe(`"${EXE}" --convert-images "%1"`);
      expect(opFor(ops, `HKCU\\Software\\Classes\\SystemFileAssociations\\.${extension}\\shell\\PuthiBook.Convert`, "MUIVerb").data).toBe(
        "Convert to PuthiBook PDF"
      );
    }
    expect(rootsFor(ops, "PuthiBook.Convert")).toHaveLength(EXTENSIONS.length);
  });

  test("Combine sits next to Convert on images and also covers PDFs and any file", () => {
    const ops = plan();
    const combineRoots = rootsFor(ops, "PuthiBook.Combine");
    // images + .pdf + "*"
    expect(combineRoots).toHaveLength(EXTENSIONS.length + 2);
    expect(combineRoots.some((key) => key.endsWith("Classes\\*\\shell\\PuthiBook.Combine"))).toBe(
      true
    );
    expect(combineRoots.some((key) => key.includes("SystemFileAssociations\\.png\\"))).toBe(true);
    expect(combineRoots.some((key) => key.includes("SystemFileAssociations\\.pdf\\"))).toBe(true);
    expect(opFor(ops, "HKCU\\Software\\Classes\\*\\shell\\PuthiBook.Combine", "MUIVerb").data).toBe(
      "Combine files in PuthiBook…"
    );
  });

  test("Open is registered for PDF and images but marked Extended", () => {
    const ops = plan();
    const openRoots = rootsFor(ops, "PuthiBook.Open");
    expect(openRoots).toHaveLength(EXTENSIONS.length + 1);
    for (const root of openRoots) {
      const extended = opFor(ops, root, "Extended");
      expect(extended).toBeTruthy();
      expect(extended.data).toBe("");
      // Extended verbs keep a normal command so Shift+click still works.
      expect(opFor(ops, `${root}\\command`, "").data).toBe(`"${EXE}" --open "%1"`);
    }
    // The visible pair must never carry the Extended marker.
    for (const id of ["PuthiBook.Convert", "PuthiBook.Combine"]) {
      for (const root of rootsFor(ops, id)) {
        expect(opFor(ops, root, "Extended")).toBeUndefined();
      }
    }
  });

  test("every verb advertises the batch-capable selection model and an icon", () => {
    const ops = plan();
    const targets = EXTENSIONS.length + (EXTENSIONS.length + 2) + (EXTENSIONS.length + 1);
    const selection = ops.filter((op) => op.name === "MultiSelectModel");
    expect(selection).toHaveLength(targets);
    expect(selection.every((op) => op.data === "Player")).toBe(true);

    const icons = ops.filter((op) => op.name === "Icon");
    expect(icons).toHaveLength(targets);
    expect(icons.every((op) => op.data === `"${EXE}",0`)).toBe(true);
    expect(ops.filter((op) => op.name === "MUIVerb").every((op) => op.data.length > 0)).toBe(
      true
    );
  });

  test("stamps a version marker so installed copies repair label changes", () => {
    const ops = plan();
    const marker = opFor(ops, "HKCU\\Software\\Classes\\PuthiBook.Integration", "Version");
    expect(marker).toBeTruthy();
    expect(marker.data).toBe(PLAN_VERSION);
    expect(PLAN_VERSION).toMatch(/^\d+$/);
  });

  test("nothing is written outside HKEY_CURRENT_USER classes", () => {
    for (const op of plan()) {
      expect(op.key.startsWith("HKCU\\Software\\Classes\\")).toBe(true);
      expect(op.key).not.toMatch(/HKLM|HKEY_LOCAL_MACHINE/i);
    }
  });

  test("refuses to build a plan without an executable or extensions", () => {
    expect(() => buildPlan({ exePath: "", extensions: EXTENSIONS })).toThrow(
      /executable path is required/i
    );
    expect(() => buildPlan({ exePath: EXE, extensions: [] })).toThrow(
      /image extension/i
    );
  });
});

describe("applyPlan", () => {
  test("imports the whole plan in one reg.exe call", () => {
    const { existsSync } = require("fs");
    const execFileSync = jest.fn();
    const ops = plan({ packaged: true });
    applyPlan(ops, { execFileSync });

    expect(execFileSync).toHaveBeenCalledTimes(1);
    const first = execFileSync.mock.calls[0];
    expect(first[0]).toBe(REG_EXE);
    expect(first[1][0]).toBe("import");
    expect(first[1][1]).toMatch(/\.reg$/);
    expect(first[2]).toEqual(
      expect.objectContaining({ windowsHide: true, stdio: "ignore" })
    );
    // The temporary .reg file is removed after the import.
    expect(existsSync(first[1][1])).toBe(false);
  });

  test("buildRegFile writes every value and escaped command line", () => {
    const ops = plan({ packaged: true });
    const text = buildRegFile(ops);
    expect(text.startsWith("Windows Registry Editor Version 5.00\r\n")).toBe(true);
    expect(text).toContain("[HKCU\\Software\\Classes\\SystemFileAssociations\\.png\\shell\\PuthiBook.Convert]");
    expect(text).toContain("[HKCU\\Software\\Classes\\*\\shell\\PuthiBook.Combine]");
    expect(text).toContain("\"MUIVerb\"=\"Convert to PuthiBook PDF\"");
    expect(text).toContain("\"MultiSelectModel\"=\"Player\"");
    expect(text).toContain("\"Extended\"=\"\"");
    expect(text).toContain("@=\"");
    expect(text).toContain("--convert-images");
    expect(text).toContain("[HKCU\\Software\\Classes\\PuthiBook.Integration]");
    expect(text).toContain("\"Version\"=\"" + PLAN_VERSION + "\"");
  });

  test("buildRegFile escapes backslashes and quotes in data", () => {
    const text = buildRegFile([
      { key: "HKCU\\Software\\Classes\\Test", name: "Icon", data: "\"C:\\App\\x.exe\",0" },
    ]);
    expect(text).toContain("\"Icon\"=\"\\\"C:\\\\App\\\\x.exe\\\",0\"");
  });

  test("removes the temporary .reg file when the import fails", () => {
    const { existsSync } = require("fs");
    let regFile = null;
    const execFileSync = jest.fn((command, args) => {
      regFile = args[1];
      throw new Error("import failed");
    });
    expect(() => applyPlan(plan({ packaged: true }), { execFileSync })).toThrow(
      /import failed/
    );
    expect(regFile).toBeTruthy();
    expect(existsSync(regFile)).toBe(false);
  });

  test("requires an executor", () => {
    expect(() => applyPlan(plan(), {})).toThrow(/execFileSync is required/i);
  });
});

describe("removePlan", () => {
  test("deletes every unique key, command subkeys first", () => {
    const execFileSync = jest.fn();
    const ops = plan({ packaged: true });
    removePlan(ops, { execFileSync });

    const keys = execFileSync.mock.calls.map(([, args]) => args[1]);
    expect(keys).toEqual(planKeys(ops));
    expect(new Set(keys).size).toBe(keys.length);
    expect(execFileSync.mock.calls.every(([, args]) => args[0] === "delete")).toBe(true);
    // A command subkey must be removed before its parent.
    const commandIndex = keys.findIndex((key) => key.endsWith("\\command"));
    const parentKey = keys[commandIndex].replace(/\\command$/, "");
    expect(keys.indexOf(parentKey)).toBeGreaterThan(commandIndex);
  });

  test("missing keys are not an error", () => {
    const execFileSync = jest.fn(() => {
      throw new Error("unable to find the specified registry key");
    });
    expect(() => removePlan(plan(), { execFileSync })).not.toThrow();
  });
});

describe("planMatches", () => {
  /** Fakes `reg query <root> /s` (via the UTF-8 cmd wrapper) from plan ops. */
  function registryReader(ops) {
    return jest.fn((command, args) => {
      expect(command).toBe("cmd.exe");
      expect(args[0]).toBe("/d");
      expect(args[1]).toBe("/c");
      const match = /^chcp 65001>nul & reg\.exe query (.+) \/s$/.exec(args[2]);
      expect(match).toBeTruthy();
      const root = match[1].toLowerCase();
      const under = ops.filter((op) => {
        const key = op.key.toLowerCase();
        return key === root || key.startsWith(`${root}\\`);
      });
      if (!under.length) throw new Error("unable to find the specified registry key");
      const blocks = new Map();
      for (const op of under) {
        const outKey = op.key.replace(/^HKCU\\/i, "HKEY_CURRENT_USER\\");
        if (!blocks.has(outKey)) blocks.set(outKey, []);
        const label = op.name
          ? `    ${op.name}    REG_SZ    ${op.data}`
          : `    (Default)    REG_SZ    ${op.data}`;
        blocks.get(outKey).push(label);
      }
      return [...blocks.entries()]
        .map(([key, lines]) => [key, ...lines].join("\n"))
        .join("\n\n");
    });
  }

  test("accepts a current version and registered commands", () => {
    const ops = plan({ packaged: true });
    const execFileSync = registryReader(ops);
    expect(planMatches(ops, { execFileSync })).toBe(true);
    // One recursive query per root: SystemFileAssociations, `*`, and the marker.
    expect(execFileSync.mock.calls.length).toBe(3);
  });

  test("repairs when the verb set changed (version marker mismatch)", () => {
    const ops = plan({ packaged: true });
    const stale = ops.map((op) =>
      op.name === "Version" ? { ...op, data: String(Number(PLAN_VERSION) - 1) } : op
    );
    const execFileSync = registryReader(stale);
    expect(planMatches(ops, { execFileSync })).toBe(false);
  });

  test("repairs a stale path left behind after the app moved", () => {
    const ops = plan({ packaged: true });
    const execFileSync = jest.fn((command, args) => {
      const root = args[2].toLowerCase();
      if (root.endsWith("puthibook.integration")) {
        return `HKEY_CURRENT_USER\\Software\\Classes\\PuthiBook.Integration\n    Version    REG_SZ    ${PLAN_VERSION}\n`;
      }
      return "HKEY_CURRENT_USER\\Software\\Classes\\SystemFileAssociations\\.pdf\\shell\\PuthiBook.Open\\command\n    (Default)    REG_SZ    \"D:\\Old\\PuthiFlow.exe\" --open \"%1\"\n";
    });
    expect(planMatches(ops, { execFileSync })).toBe(false);
  });

  test("rejects missing keys and unreadable output", () => {
    expect(
      planMatches(plan(), {
        execFileSync: jest.fn(() => {
          throw new Error("not found");
        }),
      })
    ).toBe(false);
    expect(planMatches(plan(), { execFileSync: jest.fn(() => undefined) })).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Uninstall completeness                                              */
/* ------------------------------------------------------------------ */

describe("NSIS uninstall", () => {
  const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "jfif", "webp", "gif", "bmp", "avif"];
  const { readFileSync } = require("fs");
  const { join } = require("path");

  test("removes exactly the keys shell-integration registers", () => {
    const nsh = readFileSync(join(__dirname, "..", "build", "installer.nsh"), "utf8");
    // Uninstall cleanup must live in customUnInstall; customInstall must not
    // delete the very verbs the app registers at runtime.
    const uninstall = nsh.split("!macro customUnInstall")[1].split("!macroend")[0];
    const pattern = /DeleteRegKey HKCU "([^"]*PuthiBook\.[^"]+)"/g;
    const keys = [];
    let match;
    while ((match = pattern.exec(uninstall)) !== null) {
      keys.push(`HKCU\\${match[1]}`);
    }
    // Only the keys owned by shell-integration; the PDF ProgID and the
    // Applications entry are legacy customInstall keys with their own cleanup.
    const ours = keys
      .filter((key) => /PuthiBook\.(Open|Convert|Combine|Integration)$/.test(key))
      .sort();

    const registered = planRoots(
      buildPlan({ exePath: EXE, extensions: IMAGE_EXTENSIONS, packaged: true })
    );

    expect(ours).toEqual(registered);
  });

  test("keeps legacy PuthiFlow keys too, for upgrade and rollback cleanup", () => {
    const nsh = readFileSync(join(__dirname, "..", "build", "installer.nsh"), "utf8");
    const uninstall = nsh.split("!macro customUnInstall")[1].split("!macroend")[0];
    expect(uninstall).toMatch(/DeleteRegKey HKCU "Software\\Classes\\PuthiFlow.Integration"/);
    expect(uninstall).toMatch(/DeleteRegKey HKCU "Software\\Classes\\PuthiBook.Integration"/);
    expect(uninstall).toMatch(/shell\\PuthiFlow.Convert/);
    expect(uninstall).toMatch(/shell\\PuthiBook.Convert/);
  });

  test("app registration uses the same extension list", () => {
    const main = readFileSync(join(__dirname, "..", "src", "main.js"), "utf8");
    const listMatch = /const IMAGE_EXTENSIONS = \[([^\]]+)\]/.exec(main);
    expect(listMatch).toBeTruthy();
    const extensions = [...listMatch[1].matchAll(/"([a-z0-9]+)"/gi)].map((m) => m[1]);
    expect(extensions).toEqual(IMAGE_EXTENSIONS);
  });
});
