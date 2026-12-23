const { app, BrowserWindow, ipcMain, dialog, shell, session } = require("electron");
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const { writeFileAtomic } = require("./atomic-write");
const { createCloseGuard } = require("./close-guard");
const { parseExternalUrl } = require("./external-url");
const {
  createPathAuthorizer,
  isAllowedNavigation,
  isTrustedSender,
} = require("./ipc-security");
const { areUpdatesDisabled, createUpdater } = require("./updater");
const { migrateUserData } = require("./user-data-migration");
const {
  SHELL_VERBS,
  buildPlan,
  applyPlan,
  removePlan,
  removeLegacyIntegration,
  planMatches,
  isSupported: isShellSupported,
} = require("./shell-integration");

const APP_ID = "com.puthibook.app";
const MAX_PDF_BYTES = 512 * 1024 * 1024; // 512 MB guard against runaway reads
// Saving a renderer-supplied PDF payload uses the same budget as opening one.
const MAX_SAVE_PDF_BYTES = MAX_PDF_BYTES;
const MAX_IMAGE_BYTES = 64 * 1024 * 1024; // 64 MB per exported/stamped image
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024; // 50 MB per embedded PDF attachment
const MAX_EXPORT_PAGES = 500; // guard for "export every page as PNG"
const ALLOWED_DIALOG_PROPERTIES = new Set([
  "openFile",
  "multiSelections",
  "openDirectory",
  "createDirectory",
]);
// The formats people actually receive: phone photos (JPG/PNG), WhatsApp/Imo
// images and stickers (WebP), plus GIF/BMP/AVIF forwards.
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "jfif", "webp", "gif", "bmp", "avif"];
const IMAGE_EXTENSION_SET = new Set(IMAGE_EXTENSIONS);
const PRELOAD_FILE = path.join(__dirname, "preload.js");
const INDEX_FILE = path.join(__dirname, "index.html");
const SAMPLE_PDF_CANDIDATES = [
  path.join(__dirname, "..", "assets", "sample", "sample.pdf"),
  path.join(__dirname, "..", "test.pdf"),
];

/** Files the user or the OS explicitly handed over; only these can be read. */
const authorizedReads = createPathAuthorizer();
/** Folders the user picked in a dialog; only these can receive exported images. */
const authorizedFolders = createPathAuthorizer();

/**
 * Every IPC channel must come from the app's own renderer document. A missing
 * or foreign sender frame is refused before the handler runs (fail closed).
 */
function assertTrustedSender(event) {
  if (!isTrustedSender(event, INDEX_FILE)) {
    throw new Error("IPC request from an untrusted frame.");
  }
}

/** `ipcMain.handle` with sender validation applied to every channel. */
function handleIpc(channel, listener) {
  ipcMain.handle(channel, async (event, ...args) => {
    assertTrustedSender(event);
    return listener(event, ...args);
  });
}

// The updater registers its own channels; give it the guarded registrar too.
const guardedIpcMain = { handle: handleIpc };


let mainWindow = null;
/** The renderer's unsaved-changes flag, kept here for the close guard. */
let rendererDirty = false;
/** Set once the close decision is made, so the real close is not intercepted. */
let allowClose = false;
/** Resolver for the renderer's answer to a save-on-close request. */
let pendingSaveResolver = null;
/** Files handed over by Windows (Explorer verbs, "Open with", a second launch). */
let pendingLaunch = null;
let launchTimer = null;
/** The renderer pulls the pending launch on startup, which doubles as a ready signal. */
let rendererReady = false;
const LAUNCH_BATCH_MS = 350;

function loadAutoUpdater() {
  try {
    // electron-updater is only meaningful in an installed build; requiring it
    // lazily keeps development runs and tests independent of it.
    return require("electron-updater").autoUpdater;
  } catch (err) {
    console.warn("Auto updater is unavailable:", err && err.message);
    return null;
  }
}

const updatesDisabledByFlag = areUpdatesDisabled(process.argv);
let bundledUpdateFeed = null;
try {
  bundledUpdateFeed = require("./update-feed.json");
} catch (_) {
  bundledUpdateFeed = null;
}
const { resolveUpdateFeedUrl } = require("./update-feed");
const updateFeed = resolveUpdateFeedUrl({
  env: process.env,
  bundled: bundledUpdateFeed,
});
if (updateFeed.url) {
  console.log(`Update feed: ${updateFeed.source} (${new URL(updateFeed.url).host})`);
}
const updater = createUpdater({
  app,
  autoUpdater:
    app.isPackaged && !updatesDisabledByFlag ? loadAutoUpdater() : null,
  ipcMain: guardedIpcMain,
  getWindow: () => mainWindow,
  isPackaged: Boolean(app.isPackaged) && !updatesDisabledByFlag,
  autoCheck: true,
  feedUrl: updateFeed.url,
});

function getIconPath() {
  const ico = path.join(__dirname, "..", "assets", "brand", "puthibook", "puthibook.ico");
  const svg = path.join(__dirname, "..", "assets", "brand", "puthibook", "puthibook-mark.svg");
  if (fs.existsSync(ico)) return ico;
  return svg;
}

function isPdfPath(filePath) {
  return typeof filePath === "string" && /\.pdf$/i.test(filePath.trim());
}

/**
 * Validates and resolves a user/OS supplied path before any disk read.
 * Throws a user-readable error for every rejection branch.
 */
function resolvePdfPath(filePath) {
  if (typeof filePath !== "string" || filePath.trim() === "") {
    throw new Error("Invalid file path.");
  }
  if (!isPdfPath(filePath)) {
    throw new Error("Only .pdf files can be opened.");
  }
  const resolved = path.resolve(filePath.trim());
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (_) {
    throw new Error("File not found.");
  }
  if (!stat.isFile()) throw new Error("Path is not a file.");
  if (stat.size === 0) throw new Error("File is empty.");
  if (stat.size > MAX_PDF_BYTES) throw new Error("File is too large to open.");
  return resolved;
}

function readPdfFile(filePath) {
  const resolved = resolvePdfPath(filePath);
  const data = fs.readFileSync(resolved);
  return {
    buffer: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    name: path.basename(resolved),
    path: resolved,
    size: data.byteLength,
  };
}

function isImagePath(filePath) {
  if (typeof filePath !== "string") return false;
  const extension = path.extname(filePath.trim()).replace(/^\./, "").toLowerCase();
  return IMAGE_EXTENSION_SET.has(extension);
}

/**
 * Same contract as resolvePdfPath, but for the image formats the app accepts.
 * Images are only ever read and decoded; nothing is executed or written back.
 */
function resolveImagePath(filePath) {
  if (typeof filePath !== "string" || filePath.trim() === "") {
    throw new Error("Invalid image path.");
  }
  if (!isImagePath(filePath)) {
    throw new Error("Only PNG, JPEG, WebP, GIF, BMP or AVIF images can be opened.");
  }
  const resolved = path.resolve(filePath.trim());
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (_) {
    throw new Error("Image not found.");
  }
  if (!stat.isFile()) throw new Error("Path is not a file.");
  if (stat.size === 0) throw new Error("Image file is empty.");
  if (stat.size > MAX_IMAGE_BYTES) throw new Error("Image is too large to open.");
  return resolved;
}

function readImageFile(filePath) {
  const resolved = resolveImagePath(filePath);
  const data = fs.readFileSync(resolved);
  return {
    buffer: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    name: path.basename(resolved),
    path: resolved,
    size: data.byteLength,
  };
}

function getSamplePdfPath() {
  for (const candidate of SAMPLE_PDF_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const LAUNCH_MODES = new Map([
  ["--open", "open"],
  ["--convert-images", "convert"],
  ["--combine-pdf", "combine"],
]);

/**
 * Reads the files and the requested action out of a command line.
 *
 * Explorer passes every selected file as its own argument, so this returns a
 * list rather than a single path.
 */
function parseLaunchArgs(argv) {
  const files = [];
  let mode = "open";
  if (!argv || argv.length < 2) return { files, mode };

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg.startsWith("-")) {
      const requested = LAUNCH_MODES.get(arg);
      if (requested && requested !== "open") mode = requested;
      continue;
    }
    // Images are accepted too: the renderer converts them into a PDF.
    if (!isPdfPath(arg) && !isImagePath(arg)) continue;
    try {
      if (!fs.existsSync(arg)) continue;
      const resolved = path.resolve(arg);
      // The OS handed this path to us, so the renderer may read it.
      authorizedReads.allow(resolved);
      if (!files.includes(resolved)) files.push(resolved);
    } catch (_) {
      /* unreadable path: ignore this argument */
    }
  }
  return { files, mode };
}

function getPdfFromArgs(argv) {
  const { files } = parseLaunchArgs(argv);
  return files.length ? files[0] : null;
}

function focusMainWindow() {
  if (!mainWindow) return;
  if (typeof mainWindow.isMinimized === "function" && mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

function mergeLaunch(current, incoming) {
  const files = Array.from(
    new Set([...(current ? current.files : []), ...incoming.files])
  );
  const mode =
    incoming.mode && incoming.mode !== "open"
      ? incoming.mode
      : (current && current.mode) || incoming.mode || "open";
  return { files, mode };
}

/**
 * Explorer may start one process per selected file (the "Document" selection
 * model). Waiting a moment folds those into a single batch, so selecting 10
 * photos still produces one PDF instead of ten documents.
 */
function queueLaunch(launch) {
  if (!launch || !Array.isArray(launch.files) || !launch.files.length) return;
  pendingLaunch = mergeLaunch(pendingLaunch, launch);
  if (launchTimer) clearTimeout(launchTimer);
  launchTimer = setTimeout(() => {
    launchTimer = null;
    flushLaunch();
  }, LAUNCH_BATCH_MS);
  if (typeof launchTimer.unref === "function") launchTimer.unref();
}

function flushLaunch() {
  const launch = pendingLaunch;
  pendingLaunch = null;
  if (!launch || !launch.files.length) return;

  const windowAlive =
    mainWindow &&
    !(typeof mainWindow.isDestroyed === "function" && mainWindow.isDestroyed());
  if (windowAlive && rendererReady) {
    focusMainWindow();
    mainWindow.webContents.send("puthibook:open-files", launch);
    return;
  }
  // The renderer is not listening yet; it pulls this once it starts.
  pendingLaunch = launch;
  if (!mainWindow) createWindow();
}

/* ------------------------------------------------------------------ */
/* Windows Explorer integration                                        */
/* ------------------------------------------------------------------ */

function currentShellPlan() {
  return buildPlan({
    exePath: process.execPath,
    appPath: typeof app.getAppPath === "function" ? app.getAppPath() : __dirname,
    packaged: Boolean(app.isPackaged),
    extensions: IMAGE_EXTENSIONS,
  });
}

function shellMatches(plan) {
  try {
    return planMatches(plan, { execFileSync });
  } catch (_) {
    return false;
  }
}

function shellStatus() {
  if (!isShellSupported()) return { supported: false, enabled: false };
  return { supported: true, enabled: shellMatches(currentShellPlan()) };
}

function setShellIntegration(enabled) {
  if (!isShellSupported()) return { supported: false, enabled: false };
  const plan = currentShellPlan();
  try {
    if (enabled) applyPlan(plan, { execFileSync });
    else removePlan(plan, { execFileSync });
    // Brand migration: always drop the old PuthiFlow verbs so Explorer shows
    // only the PuthiBook entries (or none, when disabling). Idempotent.
    removeLegacyIntegration(IMAGE_EXTENSIONS, { execFileSync });
  } catch (err) {
    return {
      supported: true,
      enabled: shellMatches(plan),
      error: err && err.message ? err.message : String(err),
    };
  }
  return { supported: true, enabled: shellMatches(plan) };
}

function shouldAutoRegisterShell(argv) {
  const args = Array.isArray(argv) ? argv : [];
  return args.includes("--register-shell") || app.isPackaged;
}

/** @type {Promise<void> | null} */
let shellInitPromise = null;

/**
 * Installed builds register themselves on first launch after the window is
 * shown, so the synchronous registry work never delays first paint. The status
 * IPC awaits this promise so the renderer always sees the repaired state.
 */
function startShellIntegration(argv) {
  if (!isShellSupported() || !shouldAutoRegisterShell(argv)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const run = () => {
      setImmediate(() => {
        try {
          if (!shellStatus().enabled) setShellIntegration(true);
        } catch (_) {
          /* registry unavailable: leave the integration as it is */
        } finally {
          resolve();
        }
      });
    };
    if (
      mainWindow &&
      typeof mainWindow.once === "function" &&
      typeof mainWindow.isVisible === "function" &&
      !mainWindow.isVisible()
    ) {
      let settled = false;
      const defer = () => {
        if (settled) return;
        settled = true;
        run();
      };
      mainWindow.once("ready-to-show", defer);
      const timer = setTimeout(defer, 2000);
      if (timer && typeof timer.unref === "function") timer.unref();
    } else {
      run();
    }
  });
}

/** Only the dialog options the app actually uses survive. */
function sanitizeDialogOptions(options) {
  const sanitized = {
    properties: ["openFile"],
    filters: [{ name: "PDF Files", extensions: ["pdf"] }],
  };
  if (!options || typeof options !== "object") return sanitized;

  if (Array.isArray(options.properties)) {
    const allowed = options.properties.filter((p) => ALLOWED_DIALOG_PROPERTIES.has(p));
    if (allowed.length) sanitized.properties = [...new Set(allowed)];
  }
  if (sanitized.properties.includes("openDirectory")) {
    // A folder picker does not accept file filters.
    delete sanitized.filters;
  }
  if (Array.isArray(options.filters)) {
    const filters = options.filters
      .filter(
        (f) =>
          f &&
          typeof f.name === "string" &&
          Array.isArray(f.extensions) &&
          f.extensions.every((e) => typeof e === "string" && /^[a-z0-9]+$/i.test(e))
      )
      .map((f) => ({ name: f.name.slice(0, 64), extensions: f.extensions.slice(0, 20) }));
    if (filters.length && sanitized.filters) sanitized.filters = filters;
  }
  return sanitized;
}

/** Turns a user-facing name into a safe, single-segment PNG file name. */
function normalizePngName(name, fallback = "page.png") {
  const raw = typeof name === "string" && name.trim() ? name : fallback;
  const base = [...path.basename(raw)]
    .filter((character) => character.codePointAt(0) >= 32)
    .join("")
    .replace(/[<>:"/\\|?*]/g, "-")
    .trim();
  const withExt = /\.png$/i.test(base) ? base : `${base || "page"}.png`;
  return withExt.slice(-120);
}

function isValidImageBytes(bytes) {
  if (!isValidPdfBytes(bytes)) return false;
  const length =
    bytes instanceof Uint8Array || bytes instanceof ArrayBuffer
      ? bytes.byteLength
      : bytes.length;
  return length <= MAX_IMAGE_BYTES;
}

function toBuffer(bytes) {
  if (bytes instanceof ArrayBuffer) return Buffer.from(new Uint8Array(bytes));
  return Buffer.from(bytes);
}

function isValidPdfBytes(bytes) {
  if (bytes instanceof Uint8Array) return bytes.byteLength > 0;
  if (bytes instanceof ArrayBuffer) return bytes.byteLength > 0;
  if (Array.isArray(bytes)) return bytes.length > 0;
  return false;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    title: "PuthiBook",
    width: 1180,
    height: 800,
    minWidth: 900,
    minHeight: 640,
    icon: getIconPath(),
    backgroundColor: "#E9EDF2",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_FILE,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      webviewTag: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    if (!mainWindow) return;
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const external = parseExternalUrl(url);
    if (external) shell.openExternal(external);
    return { action: "deny" };
  });

  // The renderer must never navigate away from the application document.
  // Navigating to another file:// page would keep the preload bridge and hand
  // its privileged API to that page, so only the exact entry file is allowed.
  const navigatePolicy = (event, url) => {
    if (isAllowedNavigation(url, INDEX_FILE)) return;
    event.preventDefault();
    const external = parseExternalUrl(url);
    if (external) shell.openExternal(external);
  };
  mainWindow.webContents.on("will-navigate", navigatePolicy);
  mainWindow.webContents.on("will-redirect", navigatePolicy);

  mainWindow.loadFile(INDEX_FILE);

  const handleClose = createCloseGuard({
    isDirty: () => rendererDirty,
    askUser: askCloseChoice,
    requestSave: requestRendererSave,
    onDecide: () => {
      allowClose = true;
      if (mainWindow) mainWindow.close();
    },
  });
  mainWindow.on("close", (event) => {
    if (allowClose) return;
    void handleClose(event);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    allowClose = false;
    rendererDirty = false;
  });

  return mainWindow;
}

handleIpc("puthibook:open-file-dialog", async (event, options) => {
  const result = await dialog.showOpenDialog(
    mainWindow || undefined,
    sanitizeDialogOptions(options)
  );
  // Whatever the user picked in the dialog is now authorized for reading,
  // and (for folder picks) as an export destination.
  for (const pickedPath of result.filePaths || []) {
    authorizedReads.allow(pickedPath);
    authorizedFolders.allow(pickedPath);
  }
  return result;
});

handleIpc("puthibook:read-file-buffer", async (event, filePath) => {
  const resolved = resolvePdfPath(filePath);
  if (!authorizedReads.isAllowed(resolved)) {
    throw new Error("File was not selected by the user.");
  }
  return readPdfFile(resolved);
});

handleIpc("puthibook:read-image-buffer", async (event, filePath) => {
  const resolved = resolveImagePath(filePath);
  if (!authorizedReads.isAllowed(resolved)) {
    throw new Error("File was not selected by the user.");
  }
  return readImageFile(resolved);
});

handleIpc("puthibook:choose-attachment", async () => {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: "Attach a file",
    properties: ["openFile"],
    filters: [{ name: "All files", extensions: ["*"] }],
  });
  if (result.canceled || !result.filePaths || !result.filePaths[0]) {
    return { canceled: true };
  }
  const resolved = path.resolve(result.filePaths[0]);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (_) {
    throw new Error("Attachment file not found.");
  }
  if (!stat.isFile()) throw new Error("Attachment path is not a file.");
  if (stat.size === 0) throw new Error("The selected attachment is empty.");
  if (stat.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("The attachment is too large (limit 50 MB).");
  }
  return {
    canceled: false,
    name: path.basename(resolved),
    bytes: fs.readFileSync(resolved),
  };
});

handleIpc("puthibook:save-pdf", async (event, payload) => {
  const { defaultPath, bytes } = payload || {};
  if (!isValidPdfBytes(bytes)) throw new Error("No valid PDF data supplied.");
  const buf = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
  if (buf.length > MAX_SAVE_PDF_BYTES) {
    throw new Error("The PDF is too large to save.");
  }
  const result = await dialog.showSaveDialog(mainWindow || undefined, {
    title: "Save PDF",
    defaultPath: typeof defaultPath === "string" && defaultPath ? defaultPath : "document.pdf",
    filters: [{ name: "PDF Files", extensions: ["pdf"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const target = /\.pdf$/i.test(result.filePath) ? result.filePath : `${result.filePath}.pdf`;
  writeFileAtomic(target, buf);
  return { canceled: false, filePath: target };
});

handleIpc("puthibook:save-json", async (event, payload) => {
  const { defaultPath, text } = payload || {};
  if (typeof text !== "string" || text.length === 0) {
    throw new Error("No form data supplied.");
  }
  if (text.length > 5 * 1024 * 1024) {
    throw new Error("Form data is too large to export.");
  }
  const result = await dialog.showSaveDialog(mainWindow || undefined, {
    title: "Export form data",
    defaultPath:
      typeof defaultPath === "string" && defaultPath
        ? defaultPath
        : "form-data.json",
    filters: [{ name: "JSON Files", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const target = /\.json$/i.test(result.filePath) ? result.filePath : `${result.filePath}.json`;
  writeFileAtomic(target, text, "utf8");
  return { canceled: false, filePath: target };
});

// Unsaved-state handshake with the renderer. The close guard needs to know
// whether edits are pending and whether a requested save succeeded.
ipcMain.on("puthibook:dirty-state", (event, dirty) => {
  assertTrustedSender(event);
  rendererDirty = Boolean(dirty);
});

ipcMain.on("puthibook:save-finished", (event, result) => {
  assertTrustedSender(event);
  const resolve = pendingSaveResolver;
  pendingSaveResolver = null;
  if (resolve) resolve(result);
});

/** Asks the renderer to run its normal save flow; resolves with the outcome. */
function requestRendererSave() {
  if (!mainWindow) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingSaveResolver = null;
      resolve(false);
    }, 60 * 1000);
    pendingSaveResolver = (result) => {
      clearTimeout(timer);
      resolve(Boolean(result && result.saved));
    };
    mainWindow.webContents.send("puthibook:request-save");
  });
}

/** The close dialog: save, discard, or stay. */
async function askCloseChoice() {
  const { response } = await dialog.showMessageBox(mainWindow || undefined, {
    type: "warning",
    buttons: ["Save", "Discard", "Cancel"],
    defaultId: 0,
    cancelId: 2,
    title: "Unsaved changes",
    message: "You have unsaved changes.",
    detail: "Save them before closing, discard them, or cancel.",
  });
  if (response === 0) return "save";
  if (response === 1) return "discard";
  return "cancel";
}

/* ------------------------------------------------------------------ */
/* OCR                                                                 */
/* ------------------------------------------------------------------ */
// Rasterisation belongs to the renderer (pdf.js and canvas only exist there);
// this process owns tesseract.js, which needs Node. Pages arrive as PNG bytes
// and go back as plain text plus the block geometry the viewer positions with.

const MAX_OCR_PAGES = 500;
const MAX_OCR_IMAGE_BYTES = 32 * 1024 * 1024;
const OCR_LANG_RE = /^[a-z0-9_+-]{1,32}$/i;
/** Language data that ships in assets/ocr as <lang>.traineddata.gz. */
const OCR_SUPPORTED_LANGS = new Set(["ben", "eng"]);
// The installed app keeps the language data outside the asar archive, and
// tesseract reads it from a Node worker thread, so point at the unpacked copy.
const OCR_LANG_DIR = path
  .join(__dirname, "..", "assets", "ocr")
  .replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);

/** Flattens tesseract's block tree into plain lines plus a 0..1 confidence. */
function readOcrOutput(data) {
  const lines = [];
  let best = 0;
  for (const block of (data && data.blocks) || []) {
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        if (line && typeof line.text === "string" && line.text.trim()) {
          lines.push(line.text.trim());
        }
        for (const word of (line && line.words) || []) {
          if (typeof word.confidence === "number" && word.confidence > best) {
            best = word.confidence;
          }
        }
      }
    }
  }
  return {
    text: lines.join("\n").trim() || ((data && data.text) || "").trim(),
    confidence: best / 100,
  };
}

async function ocrPages(pages, langs) {
  const { createWorker, OEM } = require("tesseract.js");
  const worker = await createWorker(langs, OEM.LSTM_ONLY, {
    langPath: OCR_LANG_DIR,
    gzip: true,
    // Read the bundled files fresh every time: no cache writes into a
    // read-only install folder, and no download attempt.
    cacheMethod: "none",
  });
  try {
    const results = [];
    for (const { page, bytes } of pages) {
      const { data } = await worker.recognize(bytes, {}, { text: true, blocks: true });
      const { text, confidence } = readOcrOutput(data);
      results.push({
        page,
        ocrText: text,
        blocks: (data && data.blocks) || [],
        confidence,
      });
    }
    return results;
  } finally {
    await worker.terminate();
  }
}

handleIpc("puthibook:run-ocr", async (event, payload) => {
  const images = payload && Array.isArray(payload.images) ? payload.images : null;
  if (!images || !images.length) throw new Error("No page images supplied.");
  if (images.length > MAX_OCR_PAGES) {
    throw new Error(`At most ${MAX_OCR_PAGES} pages can be OCR'd in one pass.`);
  }

  const requested = (Array.isArray(payload.langs) ? payload.langs : []).filter(
    (lang) => typeof lang === "string" && OCR_LANG_RE.test(lang)
  );
  const supported = requested.filter((lang) => OCR_SUPPORTED_LANGS.has(lang));
  const langs = [...new Set(supported.length ? supported : ["ben", "eng"])];

  const pages = images.map((image) => {
    const raw = image && image.bytes;
    if (!image || !Number.isInteger(image.page) || image.page < 1) {
      throw new Error("Invalid page image.");
    }
    if (
      !(raw instanceof Uint8Array) &&
      !(raw instanceof ArrayBuffer) &&
      !Array.isArray(raw)
    ) {
      throw new Error(`Page ${image.page} has no image data.`);
    }
    const bytes = toBuffer(raw);
    if (!bytes.length) throw new Error(`Page ${image.page} has no image data.`);
    if (bytes.length > MAX_OCR_IMAGE_BYTES) {
      throw new Error(`Page ${image.page} is too large to OCR.`);
    }
    return { page: image.page, bytes };
  });

  return ocrPages(pages, langs);
});

/* ------------------------------------------------------------------ */
/* OCR text layer                                                      */
/* ------------------------------------------------------------------ */
const OCR_FONT_PATH = path.join(__dirname, "..", "assets", "fonts", "NotoSansBengali-Regular.ttf");
const MAX_OCR_LAYER_BYTES = 256 * 1024 * 1024;

handleIpc("puthibook:add-ocr-text-layer", async (event, payload) => {
  const { bytes, runs } = payload || {};
  if (!isValidPdfBytes(bytes)) throw new Error("No valid PDF data supplied.");
  const sourceLength = bytes.byteLength === undefined ? bytes.length : bytes.byteLength;
  if (sourceLength > MAX_OCR_LAYER_BYTES) {
    throw new Error("This PDF is too large to add an OCR text layer.");
  }
  if (!Array.isArray(runs) || !runs.length) throw new Error("No OCR text supplied.");
  const { addOcrTextLayer } = require("./ocr-text-layer");
  return { bytes: await addOcrTextLayer(toBuffer(bytes), runs, { fontPath: OCR_FONT_PATH }) };
});

/* ------------------------------------------------------------------ */
/* Installed system fonts (Windows Fonts folders)                      */
/* ------------------------------------------------------------------ */
// The renderer only receives family names + classification flags, never
// file paths or font bytes, so enumeration cannot be abused to read
// arbitrary files outside the Fonts folders.
handleIpc("puthibook:list-system-fonts", async () => {
  try {
    const { getSystemFontsCached } = require("./system-fonts");
    return { fonts: getSystemFontsCached(), supported: process.platform === "win32" };
  } catch (err) {
    return { fonts: [], supported: false, error: err && err.message ? err.message : String(err) };
  }
});

/* ------------------------------------------------------------------ */
/* Document properties                                                 */
/* ------------------------------------------------------------------ */
// pdf-lib lives in this process (renderer stays on the vendored bundle), so
// reading and writing the info dictionary is a plain bytes-in/bytes-out call.

const MAX_METADATA_SOURCE_BYTES = 128 * 1024 * 1024;

function assertMetadataSource(bytes) {
  if (!isValidPdfBytes(bytes)) throw new Error("No valid PDF data supplied.");
  const length = bytes.byteLength === undefined ? bytes.length : bytes.byteLength;
  if (length > MAX_METADATA_SOURCE_BYTES) {
    throw new Error("This PDF is too large to edit its properties.");
  }
}

handleIpc("puthibook:get-metadata", async (event, payload) => {
  const bytes = payload && payload.bytes;
  assertMetadataSource(bytes);
  const { PDFDocument, PDFName, PDFDict } = require("pdf-lib");
  const buf = toBuffer(bytes);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const text = (value) => (typeof value === "string" ? value : "");
  const date = (value) =>
    value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : "";

  // PDF header version (e.g. "1.4"), Acrobat's "PDF Version".
  const header = Buffer.from(buf.slice(0, 32)).toString("latin1");
  const versionMatch = /%PDF-(\d+\.\d+)/.exec(header);
  const version = versionMatch ? versionMatch[1] : "";

  // Fonts used across pages (BaseFont names), de-duplicated.
  const fonts = [];
  try {
    const seen = new Set();
    for (const page of doc.getPages()) {
      const resources = page.node.Resources();
      const fontDict =
        resources instanceof PDFDict ? resources.get(PDFName.of("Font")) : undefined;
      if (fontDict instanceof PDFDict) {
        for (const ref of fontDict.values()) {
          const font = doc.context.lookup(ref);
          if (font instanceof PDFDict) {
            const base = font.get(PDFName.of("BaseFont"));
            const name = base ? String(base).replace(/^\//, "").split("+").pop() : "";
            const subtype = font.get(PDFName.of("Subtype"));
            const type = subtype ? String(subtype).replace(/^\//, "") : "";
            const label = [name, type].filter(Boolean).join(" · ");
            if (label && !seen.has(label)) {
              seen.add(label);
              fonts.push(label);
            }
          }
        }
      }
    }
  } catch (_) {
    /* font list is best-effort */
  }

  let pageSize = null;
  try {
    const first = doc.getPage(0);
    const { width, height } = first.getSize();
    pageSize = { width, height };
  } catch (_) {
    /* single/multi-page size is best-effort */
  }

  let tagged = false;
  try {
    const markInfo = doc.catalog.get(PDFName.of("MarkInfo"));
    const dict = markInfo ? doc.context.lookup(markInfo) : undefined;
    tagged = Boolean(dict instanceof PDFDict && dict.get(PDFName.of("Marked")));
  } catch (_) {
    /* untagged unless proven otherwise */
  }

  // Custom info-dictionary keys beyond the standard five.
  const custom = {};
  try {
    const standard = new Set(["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate", "Trapped"]);
    const info = doc.context.trailerInfo && doc.context.trailerInfo.Info;
    const dict = info ? doc.context.lookup(info) : undefined;
    if (dict instanceof PDFDict) {
      for (const [key, value] of dict.entries()) {
        const name = key.decodeText();
        if (!standard.has(name)) {
          try {
            custom[name] = String(doc.context.lookup(value));
          } catch (_) {
            /* skip non-text values */
          }
        }
      }
    }
  } catch (_) {
    /* custom properties are best-effort */
  }

  return {
    title: text(doc.getTitle()),
    author: text(doc.getAuthor()),
    subject: text(doc.getSubject()),
    keywords: text(doc.getKeywords()),
    producer: text(doc.getProducer()),
    creator: text(doc.getCreator()),
    creationDate: date(doc.getCreationDate()),
    modificationDate: date(doc.getModificationDate()),
    version,
    pageCount: doc.getPageCount(),
    pageSize,
    fonts,
    tagged,
    encrypted: Boolean(doc.isEncrypted),
    linearized: /\/Linearized\b/.test(Buffer.from(buf.slice(0, 4096)).toString("latin1")),
    custom,
  };
});

// Batch combining and image-to-PDF conversion deliberately have no IPC channel:
// the renderer already owns that flow (`combineSelection` / `openImagesAsPdf`)
// because it needs the pdf.js image decoders and the authorised
// `readFileBuffer` / `readImageBuffer` reads. Keeping a second copy of it here
// would mean duplicating decoder support this process does not have.

// The renderer pulls the OS-supplied launch once its listeners exist, which
// removes the ready-to-show / module-load race that silently dropped the file.
handleIpc("puthibook:get-pending-file", async () => {
  rendererReady = true;
  const launch = pendingLaunch;
  pendingLaunch = null;
  return launch;
});

handleIpc("puthibook:shell-status", async () => {
  if (shellInitPromise) await shellInitPromise;
  return shellStatus();
});

handleIpc("puthibook:shell-set", async (event, enabled) => {
  if (typeof enabled !== "boolean") {
    throw new Error("Invalid shell integration request.");
  }
  return setShellIntegration(enabled);
});

handleIpc("puthibook:choose-directory", async () => {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: "Choose a folder for the images",
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || !result.filePaths || !result.filePaths[0]) {
    return { canceled: true, folder: null };
  }
  authorizedFolders.allow(result.filePaths[0]);
  return { canceled: false, folder: result.filePaths[0] };
});

handleIpc("puthibook:save-image", async (event, payload) => {
  const { defaultPath, bytes } = payload || {};
  if (!isValidImageBytes(bytes)) throw new Error("No valid image data supplied.");
  const result = await dialog.showSaveDialog(mainWindow || undefined, {
    title: "Export page as PNG",
    defaultPath: normalizePngName(defaultPath),
    filters: [{ name: "PNG Image", extensions: ["png"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const target = /\.png$/i.test(result.filePath)
    ? result.filePath
    : `${result.filePath}.png`;
  writeFileAtomic(target, toBuffer(bytes));
  return { canceled: false, filePath: target };
});

handleIpc("puthibook:save-images", async (event, payload) => {
  const { folder, images } = payload || {};
  if (typeof folder !== "string" || !path.isAbsolute(folder)) {
    throw new Error("Invalid destination folder.");
  }
  let stat;
  try {
    stat = fs.statSync(folder);
  } catch (_) {
    throw new Error("Destination folder does not exist.");
  }
  if (!stat.isDirectory()) throw new Error("Destination is not a folder.");
  // The folder must have come from a dialog; a renderer cannot invent one.
  if (!authorizedFolders.isAllowed(folder)) {
    throw new Error("Folder was not selected by the user.");
  }
  if (!Array.isArray(images) || images.length === 0) {
    throw new Error("No images to export.");
  }
  if (images.length > MAX_EXPORT_PAGES) {
    throw new Error(`Too many pages to export at once (limit ${MAX_EXPORT_PAGES}).`);
  }

  const written = [];
  for (const image of images) {
    if (!image || !isValidImageBytes(image.bytes)) {
      throw new Error("Invalid image data in export batch.");
    }
    const target = path.join(folder, normalizePngName(image.name));
    writeFileAtomic(target, toBuffer(image.bytes));
    written.push(target);
  }
  return { canceled: false, folder, files: written };
});

handleIpc("puthibook:get-sample-pdf", async () => {
  const samplePath = getSamplePdfPath();
  if (!samplePath) throw new Error("Sample PDF is not available.");
  // Bundled content is trusted by construction; authorize it explicitly.
  authorizedReads.allow(samplePath);
  return readPdfFile(samplePath);
});

if (process.platform === "win32") {
  app.setAppUserModelId(APP_ID);
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (event, commandLine) => {
    const launch = parseLaunchArgs(commandLine);
    focusMainWindow();
    if (launch.files.length) {
      queueLaunch(launch);
    } else if (!mainWindow) {
      createWindow();
    }
  });

  app.whenReady().then(() => {
    // The renderer only ever needs to write sanitized text to the clipboard
    // (pdf.js "copy all"); deny every other browser permission request/check.
    const allowedPermissions = new Set(["clipboard-sanitized-write"]);
    const isTrustedPermission = (webContents, permission) => {
      if (!allowedPermissions.has(permission)) return false;
      if (!webContents || typeof webContents.getURL !== "function") return false;
      return isAllowedNavigation(webContents.getURL(), INDEX_FILE);
    };
    session.defaultSession.setPermissionRequestHandler(
      (webContents, permission, callback) =>
        callback(isTrustedPermission(webContents, permission))
    );
    session.defaultSession.setPermissionCheckHandler((webContents, permission) =>
      isTrustedPermission(webContents, permission)
    );

    // `--unregister-shell` is a headless maintenance command (uninstallers);
    // handle it before the profile migration so it has no side effects.
    if (
      isShellSupported() &&
      Array.isArray(process.argv) &&
      process.argv.includes("--unregister-shell")
    ) {
      setShellIntegration(false);
      app.quit();
      return;
    }

    // Continuity: copy the legacy PuthiFlow profile once before the renderer
    // loads, so theme and panel preferences survive the product rename.
    if (typeof app.getPath === "function") {
      try {
        const result = migrateUserData({
          appDataRoot: app.getPath("appData"),
          currentUserData: app.getPath("userData"),
        });
        if (result.migrated) console.log("Migrated PuthiFlow user data to PuthiBook.");
        else if (result.reason && result.reason.startsWith("error:")) {
          console.warn("User-data migration failed:", result.reason);
        }
      } catch (err) {
        console.warn("User-data migration skipped:", err && err.message);
      }
    }

    const launch = parseLaunchArgs(process.argv);
    if (launch.files.length) pendingLaunch = launch;
    createWindow();
    updater.scheduleAutoCheck();
    // Registry checks/repairs run after the window is on screen.
    shellInitPromise = startShellIntegration(process.argv);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on("before-quit", () => {
  updater.dispose();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

module.exports = {
  APP_ID,
  IMAGE_EXTENSIONS,
  MAX_EXPORT_PAGES,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  MAX_SAVE_PDF_BYTES,
  createWindow,
  getIconPath,
  getPdfFromArgs,
  getSamplePdfPath,
  isImagePath,
  isPdfPath,
  isValidImageBytes,
  isValidPdfBytes,
  normalizePngName,
  parseLaunchArgs,
  readImageFile,
  readPdfFile,
  resolveImagePath,
  resolvePdfPath,
  sanitizeDialogOptions,
  setShellIntegration,
  shellStatus,
  SHELL_VERBS,
};
