const { contextBridge, ipcRenderer } = require("electron");

/**
 * Narrow, explicit renderer API.
 *
 * Nothing here exposes ipcRenderer, fs, path or Electron itself: every method is
 * a fixed channel call with validated arguments. Keep this surface small — it is
 * the only bridge between the sandboxed renderer and the main process.
 */
const api = {
  openFileDialog: async (options = {}) => {
    const safeOptions =
      options && typeof options === "object"
        ? {
            properties: Array.isArray(options.properties) ? options.properties : undefined,
            filters: Array.isArray(options.filters) ? options.filters : undefined,
          }
        : {};
    return ipcRenderer.invoke("puthibook:open-file-dialog", safeOptions);
  },

  readFileBuffer: async (filePath) => {
    if (typeof filePath !== "string" || filePath.trim() === "") {
      throw new Error("Invalid file path.");
    }
    return ipcRenderer.invoke("puthibook:read-file-buffer", filePath);
  },

  readImageBuffer: async (filePath) => {
    if (typeof filePath !== "string" || filePath.trim() === "") {
      throw new Error("Invalid image path.");
    }
    return ipcRenderer.invoke("puthibook:read-image-buffer", filePath);
  },

  chooseAttachment: async () => {
    return ipcRenderer.invoke("puthibook:choose-attachment");
  },

  savePdf: async (defaultPath, bytes) => {
    if (typeof defaultPath !== "string") {
      throw new Error("Invalid default file name.");
    }
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
      throw new Error("Invalid PDF data.");
    }
    return ipcRenderer.invoke("puthibook:save-pdf", { defaultPath, bytes });
  },

  saveJson: async (defaultPath, text) => {
    if (typeof defaultPath !== "string") {
      throw new Error("Invalid default file name.");
    }
    if (typeof text !== "string" || text.length === 0) {
      throw new Error("Invalid form data.");
    }
    return ipcRenderer.invoke("puthibook:save-json", { defaultPath, text });
  },

  runOCR: async (images, options = {}) => {
    if (!Array.isArray(images) || images.length === 0) {
      throw new Error("No page images supplied.");
    }
    const safeImages = images.map((image) => {
      if (!image || !Number.isInteger(image.page) || image.page < 1) {
        throw new Error("Invalid page image.");
      }
      if (
        !(image.bytes instanceof Uint8Array) &&
        !(image.bytes instanceof ArrayBuffer)
      ) {
        throw new Error("Invalid page image data.");
      }
      return { page: image.page, bytes: image.bytes };
    });
    const langs =
      Array.isArray(options.langs) && options.langs.length
        ? options.langs
        : ["ben", "eng"];
    return ipcRenderer.invoke("puthibook:run-ocr", { images: safeImages, langs });
  },

  addOcrTextLayer: async (bytes, runs) => {
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
      throw new Error("Invalid PDF data.");
    }
    if (!Array.isArray(runs) || runs.length === 0) {
      throw new Error("No OCR text supplied.");
    }
    const safeRuns = runs.map((run) => {
      if (!run || !Number.isInteger(run.page) || run.page < 0) {
        throw new Error("Invalid OCR line.");
      }
      if (typeof run.text !== "string" || !run.text.trim()) {
        throw new Error("Invalid OCR line.");
      }
      return {
        page: run.page,
        x: Number(run.x),
        y: Number(run.y),
        size: Number(run.size),
        width: Number(run.width),
        text: run.text,
      };
    });
    return ipcRenderer.invoke("puthibook:add-ocr-text-layer", { bytes, runs: safeRuns });
  },

  getMetadata: async (bytes) => {
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
      throw new Error("Invalid PDF data.");
    }
    return ipcRenderer.invoke("puthibook:get-metadata", { bytes });
  },

  getPendingFile: async () => {
    return ipcRenderer.invoke("puthibook:get-pending-file");
  },

  chooseDirectory: async () => {
    return ipcRenderer.invoke("puthibook:choose-directory");
  },

  saveImage: async (defaultPath, bytes) => {
    if (typeof defaultPath !== "string") {
      throw new Error("Invalid default file name.");
    }
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
      throw new Error("Invalid image data.");
    }
    return ipcRenderer.invoke("puthibook:save-image", { defaultPath, bytes });
  },

  saveImages: async (folder, images) => {
    if (typeof folder !== "string" || folder.trim() === "") {
      throw new Error("Invalid destination folder.");
    }
    if (!Array.isArray(images) || images.length === 0) {
      throw new Error("No images to export.");
    }
    const safeImages = images.map((image) => {
      if (
        !image ||
        typeof image.name !== "string" ||
        (!(image.bytes instanceof Uint8Array) && !(image.bytes instanceof ArrayBuffer))
      ) {
        throw new Error("Invalid image data.");
      }
      return { name: image.name, bytes: image.bytes };
    });
    return ipcRenderer.invoke("puthibook:save-images", { folder, images: safeImages });
  },

  reportDirtyState: (dirty) => {
    ipcRenderer.send("puthibook:dirty-state", Boolean(dirty));
  },

  onRequestSave: (callback) => {
    if (typeof callback !== "function") return () => {};
    const handler = () => callback();
    ipcRenderer.on("puthibook:request-save", handler);
    return () => ipcRenderer.removeListener("puthibook:request-save", handler);
  },

  reportSaveFinished: (result) => {
    ipcRenderer.send("puthibook:save-finished", {
      saved: Boolean(result && result.saved),
    });
  },

  getSamplePdf: async () => {
    return ipcRenderer.invoke("puthibook:get-sample-pdf");
  },

  getShellIntegration: async () => {
    return ipcRenderer.invoke("puthibook:shell-status");
  },

  listSystemFonts: async () => {
    return ipcRenderer.invoke("puthibook:list-system-fonts");
  },

  setShellIntegration: async (enabled) => {
    if (typeof enabled !== "boolean") {
      throw new Error("Invalid shell integration request.");
    }
    return ipcRenderer.invoke("puthibook:shell-set", enabled);
  },

  getUpdateStatus: async () => {
    return ipcRenderer.invoke("puthibook:update-status");
  },

  setAutoUpdateOptions: async (options) => {
    return ipcRenderer.invoke("puthibook:update-set-auto", {
      autoCheck: Boolean(options && options.autoCheck),
      autoDownload: Boolean(options && options.autoDownload),
      autoInstall: Boolean(options && options.autoInstall),
    });
  },

  checkForUpdates: async () => {
    return ipcRenderer.invoke("puthibook:update-check");
  },

  downloadUpdate: async () => {
    return ipcRenderer.invoke("puthibook:update-download");
  },

  installUpdate: async () => {
    return ipcRenderer.invoke("puthibook:update-install");
  },

  onUpdateEvent: (callback) => {
    if (typeof callback !== "function") return () => {};
    const handler = (_event, state) => callback(state);
    ipcRenderer.on("puthibook:update-event", handler);
    return () => ipcRenderer.removeListener("puthibook:update-event", handler);
  },

  onOpenFiles: (callback) => {
    if (typeof callback !== "function") return () => {};
    const handler = (_event, launch) => callback(launch);
    ipcRenderer.on("puthibook:open-files", handler);
    return () => ipcRenderer.removeListener("puthibook:open-files", handler);
  },
};

contextBridge.exposeInMainWorld("puthibookApi", api);
// One-release compatibility: older renderer code and extensions may still
// look up the previous bridge name. Both names reference the same object.
contextBridge.exposeInMainWorld("puthiflowApi", api);

module.exports = { api };
