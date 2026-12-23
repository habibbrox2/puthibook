// PuthiBook in-app updater.
//
// Keep the state machine independent from electron-updater so it can be
// tested with a fake updater and the application can start without it.
const UPDATE_EVENT_CHANNEL = "puthibook:update-event";
const UPDATE_DISABLED_FLAG = "--disable-updates";
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const UPDATE_STATUS = Object.freeze({
  IDLE: "idle",
  DISABLED: "disabled",
  CHECKING: "checking",
  AVAILABLE: "available",
  DOWNLOADING: "downloading",
  DOWNLOADED: "downloaded",
  UP_TO_DATE: "up-to-date",
  ERROR: "error",
});

function normalizeVersion(value) {
  return String(value || "").trim().replace(/^v/i, "");
}

function areUpdatesDisabled(argv) {
  return Array.isArray(argv) && argv.includes(UPDATE_DISABLED_FLAG);
}

function errorMessage(err) {
  const raw = err && err.message ? err.message : String(err || "Unknown update error.");
  if (/net::|ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(raw)) {
    return "Could not reach the update server. Check your internet connection and try again.";
  }
  return raw.slice(0, 300);
}

function createUpdater({
  app,
  autoUpdater = null,
  ipcMain,
  getWindow,
  isPackaged = false,
  logger = console,
  autoCheck = false,
  // Optional generic feed URL (e.g. a Cloudflare Tunnel hostname serving
  // latest.yml). When set, it replaces the packaged publish feed so users
  // never see a GitHub download URL. Null keeps the packaged default.
  feedUrl = null,
}) {
  const currentVersion = normalizeVersion(
    app && typeof app.getVersion === "function" ? app.getVersion() : "0.0.0"
  );
  const enabled = Boolean(
    isPackaged && autoUpdater && typeof autoUpdater.checkForUpdates === "function"
  );

  // Auto-update behaviour, controlled from Settings (renderer -> IPC).
  // Defaults preserve the previous manual flow; Settings can turn each
  // stage on: auto-check on schedule, auto-download when available,
  // auto-install (restart) once downloaded.
  let autoOptions = {
    autoCheck: Boolean(autoCheck),
    autoDownload: false,
    autoInstall: false,
  };

  let state = {
    status: enabled ? UPDATE_STATUS.IDLE : UPDATE_STATUS.DISABLED,
    currentVersion,
    version: "",
    percent: 0,
    transferred: 0,
    total: 0,
    message: enabled
      ? "Ready to check for updates."
      : "Updates are available in installed builds only.",
    error: "",
    checkedAt: null,
    feedHost: feedUrl ? safeFeedHost(feedUrl) : "",
    autoCheck: autoOptions.autoCheck,
    autoDownload: autoOptions.autoDownload,
    autoInstall: autoOptions.autoInstall,
  };
  let initialCheckTimer = null;
  let checkInterval = null;
  let installTimer = null;
  let checkInFlight = null;
  let installing = false;

  function snapshot() {
    return {
      ...state,
      canCheck: enabled && state.status !== UPDATE_STATUS.CHECKING && !checkInFlight,
      canDownload: enabled && state.status === UPDATE_STATUS.AVAILABLE,
      canInstall: enabled && state.status === UPDATE_STATUS.DOWNLOADED && !installing,
    };
  }

  function broadcast() {
    const win = typeof getWindow === "function" ? getWindow() : null;
    if (!win || (typeof win.isDestroyed === "function" && win.isDestroyed())) return;
    if (!win.webContents || typeof win.webContents.send !== "function") return;
    try {
      win.webContents.send(UPDATE_EVENT_CHANNEL, snapshot());
    } catch (err) {
      logger.warn?.("Could not broadcast update state:", err);
    }
  }

  function setState(patch) {
    state = { ...state, ...patch };
    broadcast();
    return snapshot();
  }

  function safeFeedHost(feedUrl) {
    try {
      return new URL(feedUrl).host;
    } catch (_) {
      return "";
    }
  }

  function configure() {
    if (!enabled) return;
    try {
      // autoDownload stays false at the electron-updater level even in
      // auto mode: we trigger downloadUpdate() ourselves after the
      // update-available event so progress/state broadcasts stay ours.
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.allowPrerelease = false;
      if (feedUrl && typeof autoUpdater.setFeedURL === "function") {
        autoUpdater.setFeedURL({ provider: "generic", url: feedUrl });
      }
    } catch (err) {
      logger.warn?.("Could not configure autoUpdater:", err);
    }
  }

  function check() {
    if (!enabled) {
      return Promise.resolve(setState({
        status: UPDATE_STATUS.DISABLED,
        message: "Updates are available in installed builds only.",
      }));
    }
    if (checkInFlight) return checkInFlight;
    if ([UPDATE_STATUS.DOWNLOADING, UPDATE_STATUS.DOWNLOADED].includes(state.status)) {
      return Promise.resolve(snapshot());
    }

    setState({
      status: UPDATE_STATUS.CHECKING,
      message: "Checking for updates…",
      error: "",
      percent: 0,
    });

    checkInFlight = Promise.resolve()
      .then(() => autoUpdater.checkForUpdates())
      .then(() => snapshot())
      .catch((err) => {
        logger.warn?.("Update check failed:", err);
        return setState({
          status: UPDATE_STATUS.ERROR,
          error: errorMessage(err),
          message: "Could not check for updates.",
          checkedAt: Date.now(),
        });
      })
      .finally(() => {
        checkInFlight = null;
      });

    return checkInFlight;
  }

  function download() {
    if (!enabled || state.status !== UPDATE_STATUS.AVAILABLE) {
      return Promise.resolve(snapshot());
    }
    setState({
      status: UPDATE_STATUS.DOWNLOADING,
      message: "Downloading update…",
      percent: 0,
      transferred: 0,
      total: 0,
      error: "",
    });
    return Promise.resolve()
      .then(() => autoUpdater.downloadUpdate())
      .then(() => snapshot())
      .catch((err) => {
        logger.warn?.("Update download failed:", err);
        return setState({
          status: UPDATE_STATUS.ERROR,
          error: errorMessage(err),
          message: "The update could not be downloaded. Check your connection and retry.",
        });
      });
  }

  function install() {
    if (!enabled || state.status !== UPDATE_STATUS.DOWNLOADED || installing) {
      return snapshot();
    }
    installing = true;
    setState({ message: "Restarting to install the update…" });

    // Allow the renderer to paint the restart state before quitting.
    installTimer = setTimeout(() => {
      try {
        autoUpdater.quitAndInstall(false, true);
      } catch (err) {
        installing = false;
        logger.warn?.("Update install failed:", err);
        setState({
          status: UPDATE_STATUS.ERROR,
          error: errorMessage(err),
          message: "The update could not be installed. Please retry.",
        });
      }
    }, 250);
    if (installTimer && typeof installTimer.unref === "function") installTimer.unref();
    return snapshot();
  }

  function attachEvents() {
    if (!enabled || typeof autoUpdater.on !== "function") return;

    autoUpdater.on("checking-for-update", () => {
      setState({
        status: UPDATE_STATUS.CHECKING,
        message: "Checking for updates…",
        error: "",
      });
    });

    autoUpdater.on("update-available", (info) => {
      const version = normalizeVersion(info && info.version);
      setState({
        status: UPDATE_STATUS.AVAILABLE,
        version,
        message: version ? `Version ${version} is available.` : "An update is available.",
        error: "",
        checkedAt: Date.now(),
      });
      if (autoOptions.autoDownload) {
        // Settings: auto-download as soon as an update is found.
        download();
      }
    });

    autoUpdater.on("update-not-available", (info) => {
      setState({
        status: UPDATE_STATUS.UP_TO_DATE,
        version: normalizeVersion(info && info.version),
        message: "You are using the latest version.",
        error: "",
        percent: 0,
        checkedAt: Date.now(),
      });
    });

    autoUpdater.on("download-progress", (progress) => {
      const percent = Math.max(0, Math.min(100, Number(progress && progress.percent) || 0));
      setState({
        status: UPDATE_STATUS.DOWNLOADING,
        percent: Math.round(percent * 10) / 10,
        transferred: Number(progress && progress.transferred) || 0,
        total: Number(progress && progress.total) || 0,
        message: `Downloading update… ${Math.round(percent)}%`,
        error: "",
      });
    });

    autoUpdater.on("update-downloaded", (info) => {
      setState({
        status: UPDATE_STATUS.DOWNLOADED,
        version: normalizeVersion(info && info.version) || state.version,
        percent: 100,
        message: "Update downloaded. Restart PuthiBook to finish installing.",
        error: "",
      });
      if (autoOptions.autoInstall) {
        // Settings: auto-install (restart) right after download.
        install();
      }
    });

    autoUpdater.on("error", (err) => {
      logger.warn?.("Updater error:", err);
      installing = false;
      setState({
        status: UPDATE_STATUS.ERROR,
        error: errorMessage(err),
        message: "An update error occurred. You can check again.",
        checkedAt: Date.now(),
      });
    });
  }

  function registerIpc() {
    if (!ipcMain || typeof ipcMain.handle !== "function") return;
    ipcMain.handle("puthibook:update-status", () => snapshot());
    ipcMain.handle("puthibook:update-check", () => check());
    ipcMain.handle("puthibook:update-download", () => download());
    ipcMain.handle("puthibook:update-install", () => install());
    ipcMain.handle("puthibook:update-set-auto", (_event, options) =>
      setAutoOptions(options || {})
    );
  }

  /**
   * Applies auto-update toggles from Settings. Turning auto-check off
   * stops the timers; turning it on starts checking immediately.
   * If an update/download is already pending, the newly enabled stage
   * runs right away (available -> download -> install chain).
   */
  function setAutoOptions(options) {
    autoOptions = {
      autoCheck: Boolean(options.autoCheck),
      autoDownload: Boolean(options.autoDownload),
      autoInstall: Boolean(options.autoInstall),
    };
    setState({
      autoCheck: autoOptions.autoCheck,
      autoDownload: autoOptions.autoDownload,
      autoInstall: autoOptions.autoInstall,
    });
    if (!autoOptions.autoCheck) {
      if (initialCheckTimer) clearTimeout(initialCheckTimer);
      if (checkInterval) clearInterval(checkInterval);
      initialCheckTimer = null;
      checkInterval = null;
    } else {
      scheduleAutoCheck();
      if (enabled && state.status === UPDATE_STATUS.IDLE) check();
    }
    if (autoOptions.autoDownload && state.status === UPDATE_STATUS.AVAILABLE) {
      download();
    } else if (
      autoOptions.autoDownload &&
      autoOptions.autoInstall &&
      state.status === UPDATE_STATUS.DOWNLOADED
    ) {
      install();
    }
    return snapshot();
  }

  function scheduleAutoCheck() {
    if (!enabled || !autoOptions.autoCheck || initialCheckTimer || checkInterval) return;

    initialCheckTimer = setTimeout(() => {
      initialCheckTimer = null;
      if ([UPDATE_STATUS.IDLE, UPDATE_STATUS.UP_TO_DATE, UPDATE_STATUS.ERROR].includes(state.status)) {
        check();
      }
    }, 4000);
    if (initialCheckTimer && typeof initialCheckTimer.unref === "function") {
      initialCheckTimer.unref();
    }

    checkInterval = setInterval(() => {
      // Never interrupt a user-initiated download or a pending installation.
      if ([UPDATE_STATUS.CHECKING, UPDATE_STATUS.AVAILABLE,
        UPDATE_STATUS.DOWNLOADING, UPDATE_STATUS.DOWNLOADED].includes(state.status)) return;
      check();
    }, CHECK_INTERVAL_MS);
    if (checkInterval && typeof checkInterval.unref === "function") checkInterval.unref();
  }

  configure();
  attachEvents();
  registerIpc();

  return {
    snapshot,
    check,
    download,
    install,
    setAutoOptions,
    scheduleAutoCheck,
    dispose() {
      if (initialCheckTimer) clearTimeout(initialCheckTimer);
      if (checkInterval) clearInterval(checkInterval);
      if (installTimer) clearTimeout(installTimer);
      initialCheckTimer = null;
      checkInterval = null;
      installTimer = null;
    },
  };
}

module.exports = {
  CHECK_INTERVAL_MS,
  UPDATE_DISABLED_FLAG,
  UPDATE_EVENT_CHANNEL,
  UPDATE_STATUS,
  areUpdatesDisabled,
  createUpdater,
  normalizeVersion,
};
