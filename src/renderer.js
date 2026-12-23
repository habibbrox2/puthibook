// PuthiBook renderer — PDF viewer + editor built on the vendored pdf.js viewer.
//
// Rendering, search and annotation editing come from pdf.js; structural edits
// (combine, insert/replace/delete pages, image stamps) are delegated to
// ./pdf-ops.js (pdf-lib) and the result is reloaded into the viewer.
import * as pdfjsLib from "./vendor/pdfjs/build/pdf.mjs";
import {
  EventBus,
  PDFViewer,
  PDFFindController,
  PDFLinkService,
} from "./vendor/pdfjs/web/pdf_viewer.mjs";
import {
  addBookmark,
  addImageStamp,
  addLinkAnnotation,
  addShapeAnnotation,
  applyRedaction,
  attachFileToPdf,
  cropPages,
  deletePage,
  flattenForm,
  imagesToPdf,
  insertPdfPages,
  mergePdfs,
  readFormFields,
  replacePage,
  reorderPages,
  rotatePage,
  setBackground,
  setMetadata,
} from "./pdf-ops.js";
import { createModeController, MODE_EDITOR, MODE_VIEW } from "./mode-controller.js";
import { createUndoHistory } from "./undo-history.js";
import { formatFieldValue } from "./form-fields.js";
import {
  constrainStampBox,
  moveStampBox,
  normalizeAngle,
  resizeStampBox,
  rotatedHalfExtents,
  rotationFromPointer,
  snapRotation,
  stampBoxFromRatios,
  stampRatiosFromBox,
  MIN_STAMP_DISPLAY_SIZE,
} from "./stamp-overlay.js";
import { normalizeRotation, viewportSize, viewportToPagePoint } from "./editor-geometry.js";
import {
  findTextLineAt,
  layerOffsetForBox,
  textBoxesForItems,
} from "./text-detect.js";
import { applyInitialTheme, toggleTheme } from "./branding.js";

const AnnotationEditorType = pdfjsLib.AnnotationEditorType;

pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/build/pdf.worker.mjs";

const MAX_SOURCE_BYTES_FOR_FALLBACK = 32 * 1024 * 1024;
const MAX_BULK_EXPORT_PAGES = 300;
// Bulk export is processed in page chunks so only one chunk of PNG bytes is
// held at a time; each chunk is written before the next is rendered.
const EXPORT_CHUNK_PAGES = 100;
// Phone photos, WhatsApp/Imo images and stickers, and common forwards.
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "jfif", "webp", "gif", "bmp", "avif"];
const IMAGE_FILE_RE = /\.(png|jpe?g|jfif|webp|gif|bmp|avif)$/i;
const PDF_FILE_RE = /\.pdf$/i;
// Recognised so the error message can say *why* an image cannot be decoded.
const UNSUPPORTED_IMAGE_RE = /\.(tiff?|heic|heif|psd|raw|cr2|nef|arw|dng)$/i;
const OPEN_DIALOG_FILTERS = [
  { name: "PDF and images", extensions: ["pdf", ...IMAGE_EXTENSIONS] },
  { name: "PDF Files", extensions: ["pdf"] },
  { name: "Images", extensions: IMAGE_EXTENSIONS },
];
const PDF_DIALOG_FILTERS = [{ name: "PDF Files", extensions: ["pdf"] }];

const state = {
  pdfDoc: null,
  loadingTask: null,
  sourceBytes: null,
  loadToken: 0,
  fileName: "",
  filePath: null,
  currentFilePath: null, // track the open file path for save overwrite
  scale: 1.0,
  lastQuery: "",
  isSearching: false,
  pendingStampBytes: null,
  pendingStampType: null,
  pendingStampKind: "image",
  pendingStampQueue: null,
  pendingStampQueueIndex: 0,
  formFields: [],
  formScanned: false,
  editorMode: "select",
  workspaceMode: "view",
  dirty: false,
  shellEnabled: false,
  directPlacement: false,
  zoomMode: "auto",
};

/**
 * Undo/redo history for structural PDF edits. Every edit stores a full
 * snapshot of the working PDF, so restoring one is just reloading those bytes.
 * The history is bounded by entry count and by a byte budget.
 */
const UndoRedo = createUndoHistory({ onChange: updateUndoRedoButtons });

/** Update enabled state of Undo/Redo UI */
function updateUndoRedoButtons() {
  const canU = UndoRedo.canUndo();
  const canR = UndoRedo.canRedo();
  if (el.undo) el.undo.disabled = !canU;
  if (el.redo) el.redo.disabled = !canR;
}

const el = {};
const $ = (id) => document.getElementById(id);

let eventBus;
let pdfViewer;
let pdfLinkService;
let findController;
let editorUIManager = null;
let toastTimer = null;
let busyDepth = 0;
let choiceResolve = null;
let modeController = null;

// Page thumbnail sidebar state
let thumbnailState = {
  isOpen: false,
  originalOrder: [],
  currentOrder: [],
  dragSourceIndex: null,
  dragOverIndex: null,
  thumbnailsRendered: false,
};

/*
 * Last editor tool the user picked. It is saved only when the user clicks a
 * tool and restored when Editor mode is entered, so programmatic resets (open,
 * leave editor mode) never overwrite the user's choice.
 */
const EDITOR_TOOL_KEY = "pm-editor-tool";
const RESTORABLE_TOOLS = new Set([
  "select",
  "text",
  "draw",
  "highlight",
  "underline",
  "strikeout",
  "freetext",
]);

function rememberEditorTool(tool) {
  if (!RESTORABLE_TOOLS.has(tool)) return;
  try {
    localStorage.setItem(EDITOR_TOOL_KEY, tool);
  } catch (_) {
    /* Storage can be blocked; remembering the tool is optional. */
  }
}

function readEditorTool() {
  try {
    const saved = localStorage.getItem(EDITOR_TOOL_KEY);
    return RESTORABLE_TOOLS.has(saved) ? saved : null;
  } catch (_) {
    return null;
  }
}

const updatePanelState = {
  status: "idle",
  percent: 0,
  panelOpen: false,
  currentVersion: "",
};

/* ------------------------------------------------------------------ */
/* Small UI helpers                                                    */
/* ------------------------------------------------------------------ */

function setStatus(text) {
  if (el.statusText) el.statusText.textContent = text;
}

function toast(message, ms = 2800) {
  if (!el.toast) return;
  el.toast.textContent = message;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), ms);
}

function showBusy(text) {
  busyDepth += 1;
  setBusyText(text);
  if (el.loading) el.loading.classList.add("on");
}

/** Changes the busy label without unbalancing the show/hide counter. */
function setBusyText(text) {
  if (el.loadingText) el.loadingText.textContent = text || "Working…";
}

function hideBusy() {
  busyDepth = Math.max(0, busyDepth - 1);
  if (!busyDepth && el.loading) el.loading.classList.remove("on");
}

function baseName() {
  return (state.fileName || "document").replace(/\.pdf$/i, "");
}

function toBytes(data) {
  if (!data) return null;
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data.buffer instanceof ArrayBuffer) return new Uint8Array(data.buffer);
  if (Array.isArray(data)) return new Uint8Array(data);
  return null;
}

function bytesFromIpc(data) {
  if (!data) throw new Error("The file could not be read.");
  if (data instanceof Uint8Array || data instanceof ArrayBuffer) return toBytes(data);
  if (data.buffer) return toBytes(data.buffer);
  return toBytes(data);
}

function markDirty(dirty = true) {
  state.dirty = dirty;
  if (el.fileName) el.fileName.classList.toggle("dirty", Boolean(dirty));
  // The main process close guard needs the same state to decide whether
  // closing the window would lose edits.
  if (window.puthibookApi && window.puthibookApi.reportDirtyState) {
    window.puthibookApi.reportDirtyState(Boolean(dirty));
  }
}

function isEditorMode() {
  return state.workspaceMode === MODE_EDITOR;
}

/**
 * True when replacing the current document is safe. Every user-initiated open
 * path asks this before loading different bytes; internal edit reloads do not.
 */
function confirmDiscardChanges() {
  if (!state.dirty) return true;
  return window.confirm(
    "You have unsaved changes. Discard them and continue?"
  );
}

function setWorkspaceMode(mode) {
  const next = mode === MODE_EDITOR ? MODE_EDITOR : MODE_VIEW;
  state.workspaceMode = next;
  const editing = next === MODE_EDITOR;

  // Leaving editor mode: drop transient edit state to avoid confusing the user.
  if (!editing) {
    cancelImageStamp();
    cancelStampEditor({ silent: true });
    closeAllMenus();
    closeThumbnailSidebar();
    setActiveTool("select");
    if (pdfViewer) {
      try {
        pdfViewer.annotationEditorMode = { mode: AnnotationEditorType.NONE };
      } catch (_) {
        /* ignore */
      }
    }
    // When leaving editor mode, reset direct placement.
    state.directPlacement = false;
  }

  // Toggle editor-only groups / right sidebar.
  const editorGroups = [el.editorSidebar, el.groupEditorTools, el.groupFont];
  for (const node of editorGroups) {
    if (node) node.hidden = !editing;
  }

  if (el.btnModeToggle) {
    el.btnModeToggle.classList.toggle("editor-on", editing);
    el.btnModeToggle.setAttribute("aria-pressed", String(editing));
    el.btnModeToggle.setAttribute(
      "aria-label",
      editing ? "View PDF (switch to View mode)" : "Edit PDF (switch to Editor mode)"
    );
  }
  // Sync the direct placement toggle button state.
  if (el.toolImageDirect) {
    el.toolImageDirect.classList.toggle("active", editing && state.directPlacement);
    el.toolImageDirect.setAttribute("aria-pressed", String(editing && state.directPlacement));
    el.toolImageDirect.setAttribute(
      "aria-label",
      editing && state.directPlacement
        ? "Cancel direct placement (click to use stamp editor)"
        : "Place image directly (skip stamp editor)"
    );
  }
  if (el.btnModeToggleLabel) {
    el.btnModeToggleLabel.textContent = editing ? "View PDF" : "Edit PDF";
  }
  if (el.modeIndicator) {
    el.modeIndicator.textContent = editing ? "Editor mode" : "View mode";
    el.modeIndicator.classList.toggle("editor-on", editing);
  }

  // In View mode keep toolbar affordances safe but reachable.
  if (!editing) {
    setStatus("View mode — editing tools hidden. Use ‘Edit PDF’ to modify.");
  } else {
    setStatus("Editor mode — select a tool to edit.");
  }
  updateUi();
}

function toggleWorkspaceMode() {
  if (!modeController) return;
  modeController.toggleMode();
  if (!isEditorMode() || !state.pdfDoc) return;
  const saved = readEditorTool();
  if (saved && saved !== state.editorMode) applyEditorMode(saved);
}

/* ------------------------------------------------------------------ */
/* Modals                                                             */
/* ------------------------------------------------------------------ */

function openModal(id) {
  const node = $(id);
  if (node) node.classList.add("open");
}

function closeModal(id) {
  const node = $(id);
  if (node) node.classList.remove("open");
}

function closeAllMenus() {
  if (el.pagesMenu) el.pagesMenu.classList.remove("open");
  if (el.btnPages) el.btnPages.setAttribute("aria-expanded", "false");
}

/**
 * Reusable modal chooser. Resolves with the selected option value,
 * "ok" when there are no options, or null when cancelled.
 */
function showChoiceModal({
  title,
  message = "",
  options = [],
  confirmLabel = "Continue",
  danger = false,
}) {
  if (!el.choiceModal) return Promise.resolve("ok");
  return new Promise((resolve) => {
    if (choiceResolve) choiceResolve(null);
    choiceResolve = resolve;

    el.choiceTitle.textContent = title || "Confirm";
    el.choiceMessage.textContent = message;
    el.choiceMessage.style.display = message ? "" : "none";
    el.choiceOk.textContent = confirmLabel;
    el.choiceOk.classList.toggle("danger", Boolean(danger));

    el.choiceOptions.textContent = "";
    options.forEach((option, index) => {
      const label = document.createElement("label");
      label.className = "choice-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "choice-option";
      input.value = option.value;
      input.checked = option.checked !== undefined ? option.checked : index === 0;
      const text = document.createElement("span");
      text.textContent = option.label;
      label.append(input, text);
      el.choiceOptions.appendChild(label);
    });

    openModal("choice-modal");
    if (el.choiceOk) el.choiceOk.focus();
  });
}

function resolveChoice(value) {
  closeModal("choice-modal");
  const resolve = choiceResolve;
  choiceResolve = null;
  if (resolve) resolve(value);
}

/* ------------------------------------------------------------------ */
/* Document Metadata                                                    */
/* ------------------------------------------------------------------ */

// Track if metadata editor is open
let metadataEditorOpen = false;

/**
 * Shows a metadata editor modal for the current PDF document.
 * Allows editing of title, author, and subject.
 */
function showMetadataEditor() {
  if (metadataEditorOpen) return;
  metadataEditorOpen = true;
  openMetadataDialog();
}

function formatDocDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: "2-digit", month: "short", year: "2-digit",
    hour: "numeric", minute: "2-digit", second: "2-digit",
  });
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  const kb = bytes / 1024;
  const shown = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(2)} KB`;
  return `${shown} (${bytes.toLocaleString()} Bytes)`;
}

async function openMetadataDialog() {
  if (!el.metadataModal) {
    const modal = document.createElement("div");
    modal.id = "metadata-modal";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal docprops-modal" role="dialog" aria-modal="true" aria-labelledby="metadata-heading">
        <div class="modal-header"><span id="metadata-heading">Document Properties</span>
          <button class="btn-secondary" id="metadata-close" type="button">Close</button></div>
        <div class="docprops-tabs" role="tablist" aria-label="Document property sections">
          ${["Description", "Security", "Fonts", "Initial View", "Custom", "Advanced"].map((t, i) =>
            `<button type="button" role="tab" data-tab="${t}" aria-selected="${i === 0}" class="${i === 0 ? "active" : ""}">${t}</button>`).join("")}
        </div>
        <div class="modal-body docprops-body">
          <section class="docprops-panel" data-panel="Description">
            <div class="docprops-row"><span>File:</span><span id="prop-file"></span></div>
            <div class="modal-field"><label for="metadata-title">Title:</label><input type="text" id="metadata-title" /></div>
            <div class="modal-field"><label for="metadata-author">Author:</label><input type="text" id="metadata-author" /></div>
            <div class="modal-field"><label for="metadata-subject">Subject:</label><input type="text" id="metadata-subject" /></div>
            <div class="modal-field"><label for="metadata-keywords">Keywords:</label><textarea id="metadata-keywords" rows="3"></textarea></div>
            <div class="docprops-row"><span>Created:</span><span id="prop-created"></span>
              <button class="btn-secondary" id="prop-more" type="button">Additional Metadata…</button></div>
            <div class="docprops-row"><span>Modified:</span><span id="prop-modified"></span></div>
            <div class="docprops-row"><span>Application:</span><span id="prop-application"></span></div>
          </section>
          <section class="docprops-panel" data-panel="Security" hidden>
            <div class="docprops-row"><span>Security Method:</span><span id="sec-method"></span></div>
            <p class="docprops-note">PuthiBook shows security status only; it does not add or remove PDF passwords/permissions. Open the file in a dedicated security tool to change encryption.</p>
          </section>
          <section class="docprops-panel" data-panel="Fonts" hidden>
            <div id="prop-fonts" class="docprops-list">No font information.</div>
          </section>
          <section class="docprops-panel" data-panel="Initial View" hidden>
            <div class="docprops-row"><span>Page Layout:</span><span id="iv-layout">Single Page</span></div>
            <div class="docprops-row"><span>Bookmarks and Page:</span><span id="iv-bookmarks">None specified</span></div>
            <p class="docprops-note">Initial-view settings are read-only in PuthiBook. Page layout follows the current view mode.</p>
          </section>
          <section class="docprops-panel" data-panel="Custom" hidden>
            <div id="prop-custom" class="docprops-list">No custom properties.</div>
          </section>
          <section class="docprops-panel" data-panel="Advanced" hidden>
            <div class="docprops-row"><span>PDF Producer:</span><span id="adv-producer"></span></div>
            <div class="docprops-row"><span>PDF Version:</span><span id="adv-version"></span></div>
            <div class="docprops-row"><span>Location:</span><span id="adv-location"></span></div>
            <div class="docprops-row"><span>File Size:</span><span id="adv-size"></span></div>
            <div class="docprops-row"><span>Page Size:</span><span id="adv-pagesize"></span></div>
            <div class="docprops-row"><span>Number of Pages:</span><span id="adv-pages"></span></div>
            <div class="docprops-row"><span>Tagged PDF:</span><span id="adv-tagged"></span></div>
            <div class="docprops-row"><span>Fast Web View:</span><span id="adv-fastweb"></span></div>
          </section>
        </div>
        <div class="modal-actions">
          <button class="btn-secondary" id="metadata-cancel" type="button">Cancel</button>
          <button class="btn-primary" id="metadata-save" type="button">OK</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.querySelectorAll(".docprops-tabs [data-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        modal.querySelectorAll("[data-tab]").forEach((t) => {
          t.classList.toggle("active", t === tab);
          t.setAttribute("aria-selected", String(t === tab));
        });
        modal.querySelectorAll("[data-panel]").forEach((p) => {
          p.hidden = p.dataset.panel !== tab.dataset.tab;
        });
      });
    });
    document.getElementById("metadata-save")?.addEventListener("click", () => saveMetadata());
    document.getElementById("metadata-cancel")?.addEventListener("click", () => closeMetadataEditor());
    document.getElementById("metadata-close")?.addEventListener("click", () => closeMetadataEditor());
    document.getElementById("prop-more")?.addEventListener("click", () => {
      modal.querySelector("[data-tab='Advanced']")?.click();
    });
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeMetadataEditor();
    });
  }
  openModal("metadata-modal");
  // Pre-fill every field from the working document; saving must not clear data.
  try {
    const bytes = await getWorkingBytes();
    const setText = (id, value) => {
      const node = document.getElementById(id);
      if (node) node.textContent = value || "";
    };
    const setValue = (id, value) => {
      const input = document.getElementById(id);
      if (input) input.value = value || "";
    };
    setText("prop-file", state.docName || state.fileName || "");
    setText("adv-location", (state.currentFilePath || "").replace(/[^\\/]+$/, ""));
    setText("adv-size", formatFileSize(bytes ? bytes.byteLength : 0));
    if (window.puthibookApi && window.puthibookApi.getMetadata) {
      const meta = await window.puthibookApi.getMetadata(bytes);
      if (meta) {
        setValue("metadata-title", meta.title);
        setValue("metadata-author", meta.author);
        setValue("metadata-subject", meta.subject);
        setValue("metadata-keywords", meta.keywords);
        setText("prop-created", formatDocDate(meta.creationDate));
        setText("prop-modified", formatDocDate(meta.modificationDate));
        setText("prop-application", meta.creator);
        setText("sec-method", meta.encrypted ? "Password-protected (encrypted)" : "No Security");
        setText("adv-producer", meta.producer);
        setText("adv-version", meta.version ? `${meta.version} (Acrobat ${meta.version.startsWith("1.") && Number(meta.version.slice(2)) <= 4 ? "5.x" : "newer"})` : "");
        setText("adv-pages", meta.pageCount ? String(meta.pageCount) : "");
        setText("adv-pagesize", meta.pageSize
          ? `${(meta.pageSize.width / 72).toFixed(2)} x ${(meta.pageSize.height / 72).toFixed(2)} in`
          : "");
        setText("adv-tagged", meta.tagged ? "Yes" : "No");
        setText("adv-fastweb", meta.linearized ? "Yes" : "No");
        const fontsEl = document.getElementById("prop-fonts");
        if (fontsEl) {
          fontsEl.textContent = "";
          (meta.fonts || []).forEach((f) => {
            const row = document.createElement("div");
            row.textContent = f;
            fontsEl.appendChild(row);
          });
          if (!(meta.fonts || []).length) fontsEl.textContent = "No font information.";
        }
        const customEl = document.getElementById("prop-custom");
        if (customEl) {
          customEl.textContent = "";
          const entries = Object.entries(meta.custom || {});
          entries.forEach(([k, v]) => {
            const row = document.createElement("div");
            row.textContent = `${k}: ${v}`;
            customEl.appendChild(row);
          });
          if (!entries.length) customEl.textContent = "No custom properties.";
        }
      }
    }
  } catch (_) {
    /* document properties are optional */
  }
}

/**
 * Saves the metadata from the editor form into the PDF itself.
 */
function saveMetadata() {
  const title = document.getElementById("metadata-title")?.value || "";
  const author = document.getElementById("metadata-author")?.value || "";
  const subject = document.getElementById("metadata-subject")?.value || "";
  const keywords = (document.getElementById("metadata-keywords")?.value || "")
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  closeMetadataEditor();
  void applyStructuralOp(
    "Saving document properties…",
    (base) => setMetadata(base, { title, author, subject, keywords }),
    { doneMessage: "Document properties saved" }
  );
}

/**
 * Closes the metadata editor without saving.
 */
function closeMetadataEditor() {
  metadataEditorOpen = false;
  closeModal("metadata-modal");
}

/**
 * Generic small form modal. Fields are re-populated every time it opens, so a
 * single element can serve repeated uses with fresh defaults.
 */
function openInputModal({ id, title, fields = [], applyLabel = "Apply", onApply }) {
  let modal = document.getElementById(id);
  if (!modal) {
    modal = document.createElement("div");
    modal.id = id;
    modal.className = "modal-backdrop";
    const body = fields
      .map(
        (field) =>
          `<div class="modal-field"><label for="${id}-${field.name}">${field.label}</label><input id="${id}-${field.name}" type="${field.type || "text"}" /></div>`
      )
      .join("");
    modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="${id}-heading"><div class="modal-header"><span id="${id}-heading">${title}</span><button class="btn-secondary" id="${id}-close" type="button">Close</button></div><div class="modal-body">${body}</div><div class="modal-actions"><button class="btn-secondary" id="${id}-cancel" type="button">Cancel</button><button class="btn-primary" id="${id}-apply" type="button">${applyLabel}</button></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal(id);
    });
    modal.querySelector(`#${id}-close`).addEventListener("click", () => closeModal(id));
    modal.querySelector(`#${id}-cancel`).addEventListener("click", () => closeModal(id));
    modal.querySelector(`#${id}-apply`).addEventListener("click", () => {
      const values = {};
      for (const field of modal._fields || []) {
        const input = document.getElementById(`${id}-${field.name}`);
        const raw = input ? input.value : "";
        values[field.name] = field.type === "number" ? Number(raw) : raw;
      }
      closeModal(id);
      if (typeof modal._onApply === "function") modal._onApply(values);
    });
  }
  modal._fields = fields;
  modal._onApply = onApply;
  for (const field of fields) {
    const input = document.getElementById(`${id}-${field.name}`);
    if (input) {
      input.value =
        field.value === undefined || field.value === null ? "" : String(field.value);
    }
  }
  openModal(id);
  const first = fields[0] && document.getElementById(`${id}-${fields[0].name}`);
  if (first && typeof first.focus === "function") first.focus();
}

/**
 * Applies a solid background colour behind every page.
 */
function showBackgroundEditor() {
  if (!state.pdfDoc) {
    toast("Open a PDF first.");
    return;
  }
  openInputModal({
    id: "background-modal",
    title: "Page background",
    applyLabel: "Apply",
    fields: [
      { name: "color", label: "Background color", type: "color", value: "#ffffff" },
    ],
    onApply: (values) => {
      const color = String(values.color || "#ffffff").replace("#", "").toUpperCase();
      if (!/^[0-9A-F]{6}$/.test(color)) {
        toast("Pick a valid background color.");
        return;
      }
      void applyStructuralOp(
        "Applying background…",
        (base) => setBackground(base, { type: "color", color }),
        { doneMessage: "Background applied" }
      );
    },
  });
}

/**
 * Crops every page to a rectangle in PDF points. Defaults to the current
 * page's own view box so the dialog opens with a valid rectangle.
 */
async function showCropEditor() {
  if (!state.pdfDoc) {
    toast("Open a PDF first.");
    return;
  }
  let box = { x0: 0, y0: 0, x1: 612, y1: 792 };
  try {
    const page = await state.pdfDoc.getPage(
      pdfViewer ? pdfViewer.currentPageNumber : 1
    );
    const view = Array.isArray(page.view) ? page.view : null;
    if (view && view.length === 4) {
      box = { x0: view[0], y0: view[1], x1: view[2], y1: view[3] };
    }
  } catch (_) {
    /* fall back to the letter-size rectangle */
  }
  openInputModal({
    id: "crop-modal",
    title: "Crop pages",
    applyLabel: "Crop",
    fields: [
      { name: "x0", label: "Left (pt)", type: "number", value: Math.round(box.x0) },
      { name: "y0", label: "Bottom (pt)", type: "number", value: Math.round(box.y0) },
      { name: "x1", label: "Right (pt)", type: "number", value: Math.round(box.x1) },
      { name: "y1", label: "Top (pt)", type: "number", value: Math.round(box.y1) },
    ],
    onApply: (values) => {
      const rect = {
        x0: values.x0,
        y0: values.y0,
        x1: values.x1,
        y1: values.y1,
      };
      if (
        ![rect.x0, rect.y0, rect.x1, rect.y1].every(Number.isFinite) ||
        rect.x1 <= rect.x0 ||
        rect.y1 <= rect.y0
      ) {
        toast("Crop needs a rectangle wider and taller than zero.");
        return;
      }
      void applyStructuralOp(
        "Cropping pages…",
        (base) => cropPages(base, rect),
        { doneMessage: "Pages cropped" }
      );
    },
  });
}

/** Opens the bookmark form for the current PDF page. */
function openBookmarkModal() {
  if (!state.pdfDoc) {
    toast("Open a PDF first.");
    return;
  }
  const current = pdfViewer ? Number(pdfViewer.currentPageNumber) || 1 : 1;
  const total = pdfViewer ? Number(pdfViewer.pagesCount) || 1 : 1;
  openInputModal({
    id: "bookmark-modal",
    title: "Add bookmark",
    applyLabel: "Add bookmark",
    fields: [
      { name: "title", label: "Bookmark title", type: "text", value: `Page ${current}` },
      { name: "page", label: `Page number (1-${total})`, type: "number", value: current },
    ],
    onApply: (values) => {
      const title = String(values.title || "").trim();
      const page = Number.parseInt(String(values.page), 10);
      if (!title) {
        toast("Type a bookmark title.");
        return;
      }
      if (!Number.isInteger(page) || page < 1 || page > total) {
        toast(`Choose a page between 1 and ${total}.`);
        return;
      }
      void applyStructuralOp(
        "Adding bookmark...",
        (base) => addBookmark(base, { title, pageIndex: page - 1 }),
        { page, doneMessage: `Bookmark added to page ${page}` }
      );
    },
  });
}

/** Picks a file and embeds it into the open PDF as an attachment. */
async function chooseAndAttachFile() {
  const api = window.puthibookApi;
  if (!api || typeof api.chooseAttachment !== "function") {
    toast("File attachments are not available in this build.");
    return;
  }
  let picked;
  try {
    picked = await api.chooseAttachment();
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not read the attachment: ${message}`);
    toast(`Could not read the attachment: ${message}`);
    return;
  }
  if (!picked || picked.canceled || !picked.name || !picked.bytes) return;
  await applyStructuralOp(
    "Attaching file...",
    (base) => attachFileToPdf(base, { name: picked.name, bytes: picked.bytes }),
    { doneMessage: `Attached ${picked.name}` }
  );
}

function selectedChoice() {
  const checked = el.choiceOptions
    ? el.choiceOptions.querySelector("input[name=\"choice-option\"]:checked")
    : null;
  return checked ? checked.value : "ok";
}

/* ------------------------------------------------------------------ */
/* Viewer state                                                       */
/* ------------------------------------------------------------------ */

function updateUi() {
  const hasDoc = Boolean(state.pdfDoc);
  const editing = isEditorMode();
  const pageNum = pdfViewer && hasDoc ? pdfViewer.currentPageNumber : 0;
  const pageCount = pdfViewer ? pdfViewer.pagesCount : 0;

  if (el.pageCurrent) el.pageCurrent.textContent = String(pageCount ? pageNum : 0);
  if (el.pageTotal) el.pageTotal.textContent = String(pageCount || 0);
  if (el.pageIndicator) {
    el.pageIndicator.textContent = `${pageCount ? pageNum : 0} / ${pageCount || 0}`;
  }
  if (el.zoomLabel) {
    const scale = (pdfViewer ? pdfViewer.currentScale : state.scale) || 1;
    el.zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  }
  if (el.zoomSelect && document.activeElement !== el.zoomSelect) {
    // Reflect the active zoom mode: auto/fit presets or a numeric level.
    if (state.zoomMode === "auto" || state.zoomMode === "page-fit" || state.zoomMode === "page-width") {
      el.zoomSelect.value = state.zoomMode;
    } else {
      const scale = pdfViewer ? pdfViewer.currentScale : 1;
      const presets = ["0.5", "0.75", "1", "1.25", "1.5", "2", "4"];
      const match = presets.find((p) => Math.abs(Number(p) - scale) < 0.001);
      el.zoomSelect.value = match || "";
    }
  }
  if (el.fileName) {
    el.fileName.textContent = state.fileName || "No document open";
    el.fileName.title = state.fileName || "";
  }

  if (el.pageInput) {
    el.pageInput.disabled = !hasDoc;
    el.pageInput.max = String(pageCount || 0);
    if (document.activeElement !== el.pageInput) {
      el.pageInput.value = String(pageCount ? pageNum : 0);
    }
  }

  // View-mode controls (always available when a doc is open).
  const viewControls = [
    el.btnPrev,
    el.btnNext,
    el.btnZoomIn,
    el.btnZoomOut,
    el.btnFit,
    el.zoomSelect,
    el.btnPrint,
    el.btnSetBackground,
    el.btnCrop,
    el.btnCloseDoc,
    el.btnSearchPrev,
    el.btnSearchNext,
    el.searchInput,
    el.btnThumbnails,
  ];
  for (const node of viewControls) {
    if (node) node.disabled = !hasDoc;
  }

  // Editor-only tools (only in Editor mode).
  const editorTools = [
    el.toolSelect,
    el.toolText,
    el.toolEditText,
    el.toolDraw,
    el.toolHighlight,
    el.toolUnderline,
    el.toolStrikeout,
    el.toolShape,
    el.toolLink,
    el.toolRedact,
    el.toolFreetext,
    el.toolSign,
    el.toolImage,
    el.toolImageDirect,
    el.toolBookmark,
    el.toolAttach,
    el.toolExport,
    el.fontSelect,
    el.textSize,
    el.textColor,
    el.formScan,
    el.formOcr,
    el.ocrLang,
  ];
  for (const node of editorTools) {
    if (node) node.disabled = !hasDoc || !editing;
  }

  // Export/flatten need at least one fillable field on top of an open document.
  const canUseForm = hasDoc && editing && formHasFillable(state.formFields);
  if (el.formExport) el.formExport.disabled = !canUseForm;
  if (el.formFlatten) el.formFlatten.disabled = !canUseForm;

  // Save is allowed in either mode when a doc is open (so edits can be persisted).
  if (el.btnSave) el.btnSave.disabled = !hasDoc;

  if (hasDoc) {
    if (el.btnPrev) el.btnPrev.disabled = pageNum <= 1;
    if (el.btnNext) el.btnNext.disabled = pageNum >= pageCount;
  }

  // Structural page operations are editor-mode actions.
  const structural = [
    el.menuMerge,
    el.menuInsert,
    el.menuReplace,
    el.menuDelete,
    el.menuRotate,
    el.menuMetadata,
    el.menuExportImage,
    el.menuExportAll,
    el.menuAddImage,
    el.sideMerge,
    el.sideInsert,
    el.sideReplace,
    el.sideDelete,
    el.sideExport,
    el.sideImage,
  ];
  for (const node of structural) {
    if (node) node.disabled = !hasDoc || !editing;
  }
  if (el.menuDelete) el.menuDelete.disabled = !hasDoc || !editing || pageCount <= 1;
  if (el.sideDelete) el.sideDelete.disabled = !hasDoc || !editing || pageCount <= 1;

  if (el.btnPages) {
    // Keep reachable so it can explain itself; menu actions themselves are gated.
    el.btnPages.disabled = false;
    el.btnPages.title = hasDoc
      ? editing
        ? "Page and image tools"
        : "Switch to Edit mode to use page tools"
      : "Open a PDF to use page tools";
  }

  if (el.btnModeToggle) {
    el.btnModeToggle.disabled = !hasDoc;
    el.btnModeToggle.title = hasDoc
      ? editing
        ? "Switch to View mode (Ctrl+E)"
        : "Switch to Editor mode (Ctrl+E)"
      : "Open a PDF to enable Editor mode";
  }
}

function showViewer() {
  if (el.emptyState) el.emptyState.style.display = "none";
}

function showEmpty() {
  if (el.emptyState) el.emptyState.style.display = "flex";
}

function setActiveTool(tool) {
  state.editorMode = tool;
  if (tool !== "edittext") stopTextDetection({ silent: true });
  const tools = [
    ["select", el.toolSelect],
    ["text", el.toolText],
    ["edittext", el.toolEditText],
    ["draw", el.toolDraw],
    ["highlight", el.toolHighlight],
    ["underline", el.toolUnderline],
    ["strikeout", el.toolStrikeout],
    ["shape", el.toolShape],
    ["link", el.toolLink],
    ["redact", el.toolRedact],
    ["freetext", el.toolFreetext],
    ["signature", el.toolSign],
    ["image", el.toolImage],
    ["bookmark", el.toolBookmark],
    ["attach", el.toolAttach],
  ];
  for (const [name, node] of tools) {
    if (node) node.classList.toggle("active", name === tool);
  }
  const labels = {
    select: "Select / Move",
    text: "Text",
    edittext: "Edit text",
    draw: "Draw",
    highlight: "Highlight",
    underline: "Underline (marked)",
    strikeout: "Strike out (marked)",
    shape: "Shape",
    link: "Link",
    redact: "Redact",
    freetext: "Sticky note",
    signature: "Signature",
    image: "Place image",
    bookmark: "Bookmark",
    attach: "Attach file",
  };
  if (el.editorActiveTool) el.editorActiveTool.textContent = labels[tool] || tool;
}

function setEditorMode(mode) {
  try {
    pdfViewer.annotationEditorMode = { mode };
    return true;
  } catch (_) {
    setStatus("Editing is not available for this document.");
    return false;
  }
}

function applyEditorMode(tool, { remember = false } = {}) {
  if (!pdfViewer || !state.pdfDoc) return;
  if (!isEditorMode()) {
    // Convenience: entering editor mode is safe (no dirty-state risk).
    if (modeController) modeController.enterEditorMode();
    if (!isEditorMode()) {
      setStatus("Switch to Editor mode to use editing tools.");
      toast("Switch to Editor mode to edit this PDF.");
      return;
    }
  }
  setActiveTool(tool);
  if (remember) rememberEditorTool(tool);
  const T = AnnotationEditorType;

  // Selection-dependent tools: prefer real DOM selection inside the viewer.
  const needsSelection = ["highlight", "underline", "strikeout"].includes(tool);
  const selectionPresent = hasTextSelection();

  switch (tool) {
    case "text":
      setEditorMode(T.FREETEXT);
      applySelectedFont(true);
      applyTextStyle(true);
      setStatus("Text mode: click on the page to add text (Unicode/Bangla supported)");
      break;
    case "edittext":
      setEditorMode(T.NONE);
      startTextDetection();
      break;
    case "freetext":
      setEditorMode(T.FREETEXT);
      showFreetextFormatToolbar();
      setStatus("Sticky note mode: click on the page to place a note. Use formatting toolbar for rich text.");
      break;
    case "draw":
      setEditorMode(T.INK);
      setStatus("Draw mode: draw on the page");
      break;
    case "highlight":
      setEditorMode(T.HIGHLIGHT);
      if (needsSelection && !selectionPresent) toast("Tip: select text, then highlight.");
      setStatus("Highlight mode: select text to highlight");
      break;
    case "underline":
      // pdf.js 4.x has no UNDERLINE editor type; best-effort: mark via highlight.
      setEditorMode(T.HIGHLIGHT);
      if (needsSelection && !selectionPresent) toast("Tip: select text, then underline.");
      setStatus("Underline mode: marked with highlight (native underline editor unavailable)");
      toast("Native underline editing is not supported by this engine yet; marked with highlight.");
      break;
    case "strikeout":
      // pdf.js 4.x has no STRIKEOUT editor type; best-effort: mark via highlight.
      setEditorMode(T.HIGHLIGHT);
      if (needsSelection && !selectionPresent) toast("Tip: select text to mark it.");
      setStatus("Strikeout mode: marked with highlight (native strikeout editor unavailable)");
      toast("True strikeout editing is not supported by this engine yet; marked with highlight.");
      break;
    case "shape":
      setEditorMode(T.NONE);
      startShapeTool();
      setStatus("Shape mode: click and drag to draw rectangle/ellipse/line/arrow");
      break;
    case "link":
      setEditorMode(T.NONE);
      startLinkTool();
      setStatus("Link mode: click and drag to create link area, then enter URL");
      break;
    case "redact":
      setEditorMode(T.NONE);
      startRedactTool();
      setStatus("Redact mode: click and drag to select area to permanently remove");
      break;
    case "image":
      setEditorMode(T.NONE);
      hideFreetextFormatToolbar();
      startImageStamp();
      break;
    case "bookmark":
      setEditorMode(T.NONE);
      openBookmarkModal();
      setStatus("Bookmark mode: add a bookmark to a page");
      break;
    case "attach":
      setEditorMode(T.NONE);
      void chooseAndAttachFile();
      setStatus("Attach file: choose a file to embed in this PDF");
      break;
    case "signature":
      // Placement is handled by the app's stamp overlay, not pdf.js' editor.
      setEditorMode(T.NONE);
      hideFreetextFormatToolbar();
      openSignatureModal();
      setStatus("Signature mode: draw a signature, then place it on the page");
      break;
    case "select":
    default:
      setEditorMode(T.NONE);
      hideFreetextFormatToolbar();
      setStatus("Select mode");
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Document lifecycle                                                 */
/* ------------------------------------------------------------------ */

async function getWorkingBytes() {
  if (state.pdfDoc && typeof state.pdfDoc.saveDocument === "function") {
    const data = await state.pdfDoc.saveDocument();
    const bytes = toBytes(data);
    if (bytes && bytes.byteLength) return bytes;
  }
  if (state.sourceBytes && state.sourceBytes.byteLength) {
    return state.sourceBytes.slice();
  }
  throw new Error("This document cannot be edited.");
}

async function destroyCurrentDocument() {
  cancelStampEditor({ silent: true });
  stopTextDetection({ silent: true });
  textDetectState.edits.clear();
  const doc = state.pdfDoc;
  const task = state.loadingTask;
  state.pdfDoc = null;
  state.loadingTask = null;
  state.sourceBytes = null;
  state.fileName = "";
  state.filePath = null;
  state.isSearching = false;
  state.lastQuery = "";
  clearPendingStampPlacement();
  state.formFields = [];
  state.formScanned = false;
  markDirty(false);

  // Reset thumbnail sidebar state
  thumbnailState.originalOrder = [];
  thumbnailState.currentOrder = [];
  thumbnailState.thumbnailsRendered = false;
  thumbnailState.dragSourceIndex = null;
  thumbnailState.dragOverIndex = null;
  if (el.thumbnailList) el.thumbnailList.innerHTML = "";
  if (el.btnThumbnails) el.btnThumbnails.disabled = true;
  if (el.btnApplyReorder) el.btnApplyReorder.disabled = true;
  if (el.btnResetReorder) el.btnResetReorder.disabled = true;
  closeThumbnailSidebar();

  if (pdfViewer) pdfViewer.setDocument(null);
  if (pdfLinkService) pdfLinkService.setDocument(null);
  if (findController) findController.setDocument(null);

  try {
    await doc?.destroy();
  } catch (_) {
    /* already destroyed */
  }
  try {
    await task?.destroy();
  } catch (_) {
    /* already destroyed */
  }
}

/**
 * Loads a PDF from memory. The previous document is only replaced once the new
 * one parses successfully, so a failed open never destroys what the user sees.
 */
async function loadPdfFromArrayBuffer(arrayBuffer, name, filePath = null, options = {}) {
  stopTextDetection({ silent: true });
  const bytes = toBytes(arrayBuffer);
  if (!bytes || !bytes.byteLength) {
    setStatus("Failed to open PDF: the file is empty.");
    return false;
  }

  const token = ++state.loadToken;
  setStatus("Loading PDF…");
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });

  let pdfDoc;
  try {
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    if (token !== state.loadToken) return false;
    const message = err && err.message ? err.message : String(err);
    setStatus(`Failed to open PDF: ${message}`);
    toast(`Could not open PDF: ${message}`);
    return false;
  }

  if (token !== state.loadToken) {
    try {
      await pdfDoc.destroy();
    } catch (_) {
      /* superseded document */
    }
    return false;
  }

  cancelStampEditor({ silent: true });
  await destroyCurrentDocument();
  state.pdfDoc = pdfDoc;
  state.loadingTask = loadingTask;
  state.sourceBytes =
    bytes.byteLength <= MAX_SOURCE_BYTES_FOR_FALLBACK ? bytes.slice() : null;
  state.fileName = name || "Document.pdf";
  state.filePath = filePath || null;

  pdfViewer.setDocument(pdfDoc);
  pdfLinkService.setDocument(pdfDoc);
  findController.setDocument(pdfDoc);
  showViewer();
  setActiveTool("select");

  const targetPage = Math.min(
    Math.max(1, Number.parseInt(options.page, 10) || 1),
    pdfDoc.numPages
  );
  if (targetPage > 1) pdfViewer.currentPageNumber = targetPage;

  // Reset thumbnail state for new document
  thumbnailState.originalOrder = [];
  thumbnailState.currentOrder = [];
  thumbnailState.thumbnailsRendered = false;
  thumbnailState.dragSourceIndex = null;
  thumbnailState.dragOverIndex = null;
  if (el.thumbnailList) el.thumbnailList.innerHTML = "";
  if (el.btnApplyReorder) el.btnApplyReorder.disabled = true;
  if (el.btnResetReorder) el.btnResetReorder.disabled = true;

  updateUi();
  // Enable thumbnail button when document is open
  if (el.btnThumbnails) el.btnThumbnails.disabled = false;

  setStatus(`Opened: ${state.fileName}`);
  markDirty(false);
  // A freshly opened document starts a new edit history.
  if (!options.keepHistory) UndoRedo.reset();
  renderFormPanel();
  // Detect fields in the background; a scan failure must never block the open.
  void scanFormFields({ silent: true });
  return true;
}

async function openPath(filePath) {
  if (!confirmDiscardChanges()) return false;
  const api = window.puthibookApi;
  if (!api) {
    setStatus("File access is not available.");
    return false;
  }
  if (IMAGE_FILE_RE.test(String(filePath))) {
    return openImagesAsPdf([filePath]);
  }
  if (!api.readFileBuffer) {
    setStatus("File access is not available.");
    return false;
  }
  try {
    const data = await api.readFileBuffer(filePath);
    const bytes = bytesFromIpc(data);
    const fromPath = String(filePath).split(/[\\/]/).pop();
    const name = fromPath || (data && data.name) || "Document.pdf";
    return await loadPdfFromArrayBuffer(bytes, name, filePath);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Failed to open PDF: ${message}`);
    toast(`Could not open PDF: ${message}`);
    return false;
  }
}

function choosePdfFiles({ multiple = false, filters } = {}) {
  const api = window.puthibookApi;
  if (!api || !api.openFileDialog) return null;
  return api.openFileDialog({
    properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    filters: filters || PDF_DIALOG_FILTERS,
  });
}

/** The Open button accepts PDFs and every supported image format. */
function chooseOpenFiles({ multiple = true } = {}) {
  const api = window.puthibookApi;
  if (!api || !api.openFileDialog) return null;
  return api.openFileDialog({
    properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    filters: OPEN_DIALOG_FILTERS,
  });
}

async function openFromFilePicker() {
  if (window.puthibookApi && window.puthibookApi.openFileDialog) {
    try {
      const result = await chooseOpenFiles();
      if (!result || result.canceled || !result.filePaths) return;
      const picked = result.filePaths.filter(Boolean);
      if (!picked.length) return;
      closeSidebar();
      if (IMAGE_FILE_RE.test(picked[0])) {
        await openImagesAsPdf(picked);
      } else {
        await openPath(picked[0]);
      }
      return;
    } catch (err) {
      console.warn("Native open failed, falling back to file input:", err);
    }
  }
  el.filePicker.value = "";
  el.filePicker.click();
}

async function handleFileInputChange(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (IMAGE_FILE_RE.test(file.name)) {
    await convertDroppedImages([file]);
    return;
  }
  if (!/\.pdf$/i.test(file.name)) {
    setStatus("Failed to open: choose a PDF or an image file.");
    toast("That file type is not supported. Use a PDF or an image.");
    return;
  }
  const buffer = await file.arrayBuffer();
  await loadPdfFromArrayBuffer(buffer, file.name, null);
}

async function openSample() {
  if (!confirmDiscardChanges()) return;
  setStatus("Loading sample…");
  try {
    if (window.puthibookApi && window.puthibookApi.getSamplePdf) {
      const data = await window.puthibookApi.getSamplePdf();
      const bytes = bytesFromIpc(data);
      await loadPdfFromArrayBuffer(bytes, (data && data.name) || "sample.pdf", null);
      closeSidebar();
      return;
    }
    throw new Error("Sample PDF is not available.");
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Failed to open sample PDF: ${message}`);
    toast(`Could not open the sample: ${message}`);
  }
}

/* ------------------------------------------------------------------ */
/* Navigation and zoom                                                */
/* ------------------------------------------------------------------ */

function onPrev() {
  if (!pdfViewer || pdfViewer.currentPageNumber <= 1) return;
  pdfViewer.currentPageNumber -= 1;
}

function onNext() {
  if (!pdfViewer || pdfViewer.currentPageNumber >= pdfViewer.pagesCount) return;
  pdfViewer.currentPageNumber += 1;
}

function gotoPage(value) {
  if (!pdfViewer || !pdfViewer.pagesCount) return;
  const target = Math.min(
    Math.max(1, Number.parseInt(value, 10) || 1),
    pdfViewer.pagesCount
  );
  pdfViewer.currentPageNumber = target;
  updateUi();
}

function zoomIn() {
  if (!pdfViewer || !state.pdfDoc) return;
  pdfViewer.currentScale = Math.min((pdfViewer.currentScale || 1) + 0.1, 4);
  state.zoomMode = pdfViewer.currentScale;
  syncZoomSelect();
}

function zoomOut() {
  if (!pdfViewer || !state.pdfDoc) return;
  pdfViewer.currentScale = Math.max((pdfViewer.currentScale || 1) - 0.1, 0.3);
  state.zoomMode = pdfViewer.currentScale;
  syncZoomSelect();
}

function syncZoomSelect() {
  if (el.zoomSelect) updateUi();
}

/**
 * Applies a zoom-dropdown choice. "auto" detects the viewer size and
 * fits the page width (re-applied on window resize); "page-fit" and
 * "page-width" use pdf.js' built-in scale values; anything else is a
 * numeric scale.
 */
function applyZoomSelection(value) {
  if (!pdfViewer || !state.pdfDoc) return;
  if (value === "auto") {
    state.zoomMode = "auto";
    pdfViewer.currentScaleValue = "page-width";
  } else if (value === "page-fit" || value === "page-width") {
    state.zoomMode = value;
    pdfViewer.currentScaleValue = value;
  } else {
    const scale = Number(value);
    if (Number.isFinite(scale) && scale > 0) {
      state.zoomMode = scale;
      pdfViewer.currentScale = scale;
    }
  }
  updateUi();
}

/** Zoom in/out via mouse wheel while holding Ctrl */
function onViewerWheel(event) {
  if (!event.ctrlKey) return;
  event.preventDefault();
  const delta = event.deltaY || -event.detail || 0; // positive = scroll down
  // Zoom out when scrolling down, in when scrolling up
  if (delta > 0) {
    zoomOut();
  } else {
    zoomIn();
  }
}

function fitWidth() {
  if (!pdfViewer || !state.pdfDoc) return;
  state.zoomMode = "page-width";
  pdfViewer.currentScaleValue = "page-width";
  updateUi();
}

const PRINT_RENDER_SCALE = 1.5;

let printInProgress = false;

/**
 * Shows the PuthiBook print dialog and then prints the current document.
 * The rasterised print root is prepared for the dialog's preview, but the
 * actual print job is handled by the main process after the user confirms
 * their options in the dialog.
 */
async function doPrint() {
  if (!state.pdfDoc || printInProgress) return;
  printInProgress = true;

  // Prepare the rasterised print root (shared with the dialog preview)
  const doc = state.pdfDoc;
  const token = state.loadToken;
  const stale = document.getElementById("print-root");
  if (stale) stale.remove();
  const printRoot = document.createElement("div");
  printRoot.id = "print-root";
  printRoot.setAttribute("aria-hidden", "true");
  document.body.appendChild(printRoot);

  // Initialise the print dialog with doc/page info
  window.printDialog.show(doc, doc.numPages);

  // When the dialog finishes (print or cancel), clean up the print root
  const cleanup = () => {
    const node = document.getElementById("print-root");
    if (node) node.remove();
    window.printDialog.hide();
    printInProgress = false;
    hideBusy();
  };

  // Listen for the dialog's completion signal
  window.addEventListener("dialog-hide", (e) => {
    // Re-hide busy if still showing; the dialog may have called hideBusy itself
    if (!document.body.contains(document.getElementById("print-root"))) {
      // Already removed; just reset state
    }
    cleanup();
  });

  // Handle the dialog's own cancel / close clicks so cleanup also runs
  const dialog = document.getElementById("print-dialog");
  if (dialog) {
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog || e.target.classList.contains("print-dialog-cancel")) {
        // User canceled – close dialog then cleanup
        window.printDialog.hide();
        cleanup();
      }
    });
  }
}

/* ------------------------------------------------------------------ */
/* Save                                                               */
/* ------------------------------------------------------------------ */

async function savePdf() {
  if (!state.pdfDoc) return false;
  return saveToDialog();
}

/** Opens the save dialog with the current file as the suggested target. */
async function saveToDialog() {
  const defaultPath =
    state.currentFilePath || state.filePath || state.fileName || "document.pdf";
  showBusy("Preparing PDF…");
  try {
    const bytes = await getWorkingBytes();
    if (window.puthibookApi && window.puthibookApi.savePdf) {
      const result = await window.puthibookApi.savePdf(defaultPath, bytes);
      if (!result || result.canceled) {
        setStatus("Save canceled");
        return false;
      }
      state.currentFilePath = result.filePath || defaultPath;
      state.filePath = state.currentFilePath;
      markDirty(false);
      setStatus(`Saved: ${state.currentFilePath}`);
      toast(`Saved ${state.currentFilePath}`);
      return true;
    }

    const blob = new Blob([bytes], { type: "application/pdf" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = defaultPath.split(/[\\/]/).pop() || "document.pdf";
    a.click();
    URL.revokeObjectURL(a.href);
    state.currentFilePath = defaultPath;
    markDirty(false);
    setStatus(`Saved: ${defaultPath}`);
    toast(`Saved ${defaultPath}`);
    return true;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Save failed: ${message}`);
    toast(`Save failed: ${message}`);
    return false;
  } finally {
    hideBusy();
  }
}

/* ------------------------------------------------------------------ */
/* Forms                                                              */
/* ------------------------------------------------------------------ */

function formHasFillable(fields) {
  return (fields || []).some(
    (field) => field.type !== "button" && field.type !== "signature"
  );
}

/**
 * Repaints the Forms sidebar from `state.formFields`. The panel is the only
 * place the form inventory lives, so keeping it in sync is a single call.
 */
function renderFormPanel() {
  const fields = state.formFields || [];
  const hasFields = fields.length > 0;
  const hasDoc = Boolean(state.pdfDoc);

  if (el.formSummary) {
    if (!state.formScanned || !hasDoc) {
      el.formSummary.hidden = true;
      el.formSummary.textContent = "";
    } else if (!hasFields) {
      el.formSummary.hidden = false;
      el.formSummary.textContent = "No fillable fields found in this PDF.";
    } else {
      el.formSummary.hidden = false;
      const fillable = fields.filter(
        (field) => field.type !== "button" && field.type !== "signature"
      ).length;
      el.formSummary.textContent =
        `${fields.length} field${fields.length === 1 ? "" : "s"} found` +
        (fillable !== fields.length ? ` · ${fillable} fillable` : "");
    }
  }

  const actionsEnabled = hasDoc && hasFields;
  if (el.formExport) el.formExport.disabled = !actionsEnabled;
  if (el.formFlatten) el.formFlatten.disabled = !actionsEnabled;

  const list = el.formFieldList;
  if (!list) return;
  list.textContent = "";
  if (!hasFields) {
    list.hidden = true;
    return;
  }
  list.hidden = false;
  for (const field of fields) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "form-field-item";
    button.dataset.fieldName = field.name;

    const head = document.createElement("span");
    head.className = "form-field-head";
    const type = document.createElement("span");
    type.className = "form-field-type";
    type.textContent = field.label || "Field";
    const page = document.createElement("span");
    page.className = "form-field-page";
    page.textContent = field.page ? `Page ${field.page}` : "Any page";
    head.append(type, page);

    const name = document.createElement("span");
    name.className = "form-field-name";
    name.textContent = field.name;

    const value = document.createElement("span");
    value.className = "form-field-value";
    value.textContent = formatFieldValue(field);

    button.append(head, name, value);
    button.addEventListener("click", () => focusFormField(field));
    item.appendChild(button);
    list.appendChild(item);
  }
}

/** Flags the document dirty when the user types/toggles a live form widget. */
function handleFormFieldEdit(event) {
  const target = event.target;
  if (!target || typeof target.closest !== "function") return;
  if (!target.closest(".annotationLayer")) return;
  markDirty(true);
  setStatus("Form field updated");
}

/** Jumps to the page that holds the field; the widget itself stays live. */
function focusFormField(field) {
  if (!field || !pdfViewer) return;
  if (field.page && field.page >= 1) pdfViewer.currentPageNumber = field.page;
  closeSidebar();
  const label = field.label || "Field";
  setStatus(`${label}: ${field.name}`);
}

/**
 * Detects fields. The fast path reuses `sourceBytes` (identical to the file
 * right after a load), while `fresh` re-reads the working bytes so pdf.js'
 * in-memory edits are reflected in the list.
 */
async function scanFormFields({ silent = false, fresh = false } = {}) {
  if (!state.pdfDoc) {
    state.formFields = [];
    state.formScanned = false;
    renderFormPanel();
    return;
  }
  const token = state.loadToken;
  if (!silent) showBusy("Scanning form fields…");
  try {
    const bytes =
      !fresh && state.sourceBytes && state.sourceBytes.byteLength
        ? state.sourceBytes.slice()
        : await getWorkingBytes();
    const result = await readFormFields(bytes);
    if (token !== state.loadToken) return;
    state.formFields = Array.isArray(result.fields) ? result.fields : [];
    state.formScanned = true;
    renderFormPanel();
    if (!silent) {
      if (state.formFields.length) {
        const count = state.formFields.length;
        setStatus(`Found ${count} form field${count === 1 ? "" : "s"}`);
        toast(`${count} form field${count === 1 ? "" : "s"} detected`);
      } else {
        setStatus("No fillable form fields found");
        toast("This PDF has no interactive form fields");
      }
    }
  } catch (err) {
    state.formFields = [];
    state.formScanned = true;
    renderFormPanel();
    if (!silent) {
      const message = err && err.message ? err.message : String(err);
      setStatus(`Could not read form fields: ${message}`);
      toast(`Could not read the form: ${message}`);
    }
  } finally {
    if (!silent) hideBusy();
  }
}

/**
 * Exports the current field values (including anything typed into the viewer)
 * as a JSON name/value map. Re-reads the working bytes so pdf.js' in-memory
 * edits are included.
 */
async function exportFormJson() {
  if (!state.pdfDoc) return;
  showBusy("Reading form values…");
  try {
    const bytes = await getWorkingBytes();
    const result = await readFormFields(bytes);
    const json = result.json || {};
    if (!Object.keys(json).length) {
      setStatus("There are no field values to export");
      toast("This form has no values to export");
      return;
    }
    const text = JSON.stringify(json, null, 2);
    const defaultPath = `${baseName()}-form-data.json`;

    if (window.puthibookApi && window.puthibookApi.saveJson) {
      const saved = await window.puthibookApi.saveJson(defaultPath, text);
      if (saved && !saved.canceled) {
        setStatus(`Exported form data: ${saved.filePath || defaultPath}`);
        toast(`Exported ${saved.filePath || defaultPath}`);
      } else {
        setStatus("Export canceled");
      }
      return;
    }

    const blob = new Blob([text], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = defaultPath;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus(`Exported form data: ${defaultPath}`);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Export failed: ${message}`);
    toast(`Could not export form data: ${message}`);
  } finally {
    hideBusy();
  }
}

/** Bakes filled values into the page and removes the interactive fields. */
async function flattenFormDocument() {
  if (!state.pdfDoc) return;
  if (!formHasFillable(state.formFields)) {
    toast("There are no fillable fields to flatten.");
    return;
  }
  const confirmed = await showChoiceModal({
    title: "Flatten form fields?",
    message:
      "Filled values become part of the page and the fields stop being editable. The file on disk is untouched until you save.",
    options: [],
    confirmLabel: "Flatten form",
  });
  if (!confirmed) return;

  const page = pdfViewer ? pdfViewer.currentPageNumber : 1;
  const ok = await applyStructuralOp("Flattening form.", (base) => flattenForm(base), {
    page,
    doneMessage: "Form flattened",
  });
  if (ok) {
    state.formFields = [];
    state.formScanned = true;
    renderFormPanel();
  }
}

/* ------------------------------------------------------------------ */
/* OCR                                                                */
/* ------------------------------------------------------------------ */

/** Pages are rasterised at 2× so tesseract gets enough pixels to read. */
const OCR_RENDER_SCALE = 2;
/** tesseract's line box is a little taller than the glyphs it contains. */
const OCR_LINE_HEIGHT_FACTOR = 1.3;
/**
 * A page with at least this many non-space characters already has a usable
 * text layer. Such pages are left alone: layering OCR on top of native text
 * would make every search hit count twice.
 */
const OCR_NATIVE_TEXT_MIN = 20;
/** Must match the main-process run-ocr page cap (src/main.js MAX_OCR_PAGES). */
const MAX_OCR_PAGES = 500;
/** Pages rasterised and OCR'd per runOCR call; bounds the PNG bytes held at once. */
const OCR_CHUNK_PAGES = 100;

/** Pulls the drawable lines (text plus box) out of tesseract's block tree. */
function ocrTextLines(blocks) {
  const lines = [];
  for (const block of Array.isArray(blocks) ? blocks : []) {
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        if (!line || typeof line.text !== "string" || !line.text.trim()) continue;
        const box = ocrLineBox(line.bbox);
        if (box) lines.push({ box, text: line.text.trim() });
      }
    }
  }
  return lines;
}

/**
 * tesseract reports a line's box as `{x0,y0,x1,y1}`; older output used a
 * four-item array. Both are accepted so a version bump cannot silently
 * disable the text layer.
 */
function ocrLineBox(bbox) {
  if (Array.isArray(bbox) && bbox.length === 4) {
    return bbox.every(Number.isFinite) ? bbox.slice() : null;
  }
  if (bbox && typeof bbox === "object") {
    const box = [bbox.x0, bbox.y0, bbox.x1, bbox.y1];
    return box.every(Number.isFinite) ? box : null;
  }
  return null;
}

/**
 * Makes the open document searchable.
 *
 * Rendering has to happen here (pdf.js and canvas only exist in the renderer)
 * while tesseract runs in the main process, so the pages are rasterised to PNG,
 * shipped over IPC, and the recognised lines come back as geometry that is
 * mapped through each page's viewport into PDF user space. The text is then
 * laid over the original pages invisibly: nothing about the page changes
 * visually, but search, selection and copy start working.
 */
/** Reads the language picker: "ben+eng" becomes ["ben", "eng"]. */
function ocrSelectedLangs() {
  const value = el.ocrLang && el.ocrLang.value ? el.ocrLang.value : "ben+eng";
  const langs = value.split("+").filter(Boolean);
  return langs.length ? langs : ["ben", "eng"];
}

async function runDocumentOcr() {
  if (!state.pdfDoc) return;
  const api = window.puthibookApi;
  if (!api || typeof api.runOCR !== "function") {
    toast("OCR is not available in this build.");
    return;
  }

  const total = state.pdfDoc.numPages;
  if (total > MAX_OCR_PAGES) {
    const proceed = await showChoiceModal({
      title: "Make searchable?",
      message: `This document has ${total} pages. OCRing all of them may take a while.`,
      options: [],
      confirmLabel: "Continue",
    });
    if (!proceed) return;
  }

  const token = state.loadToken;
  showBusy("Preparing pages for OCR…");
  try {
    const source = await getWorkingBytes();
    const doc = await pdfjsLib.getDocument({ data: source.slice() }).promise;
    const langs = ocrSelectedLangs();
    const langLabel = langs
      .map((lang) => (lang === "ben" ? "Bengali" : lang === "eng" ? "English" : lang))
      .join(" + ");
    const runs = [];
    let characters = 0;
    let alreadyTextual = 0;
    let imageCount = 0;
    try {
      for (let chunkStart = 1; chunkStart <= doc.numPages; chunkStart += OCR_CHUNK_PAGES) {
        const chunkEnd = Math.min(chunkStart + OCR_CHUNK_PAGES - 1, doc.numPages);
        const images = [];
        const viewports = new Map();
        for (let pageNumber = chunkStart; pageNumber <= chunkEnd; pageNumber += 1) {
          setBusyText(`Rasterising page ${pageNumber} of ${doc.numPages}…`);
          const page = await doc.getPage(pageNumber);

          // Pages that already carry a text layer are skipped: OCRing them
          // would stack a second copy of the same words and double every hit.
          const content = await page.getTextContent();
          const native = content.items
            .map((item) => (item && item.str) || "")
            .join("")
            .replace(/\s+/g, "");
          if (native.length >= OCR_NATIVE_TEXT_MIN) {
            alreadyTextual += 1;
            page.cleanup();
            continue;
          }

          const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.ceil(viewport.width));
          canvas.height = Math.max(1, Math.ceil(viewport.height));
          const context = canvas.getContext("2d");
          if (!context) throw new Error("This page could not be rasterised.");
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: context, viewport }).promise;
          images.push({
            page: pageNumber,
            bytes: await canvasToPngBytes(canvas),
          });
          viewports.set(pageNumber, viewport);
          page.cleanup();
        }
        if (!images.length) continue;
        imageCount += images.length;
        setBusyText(`Recognising text (${langLabel})…`);
        const results = await api.runOCR(images, { langs });
        if (token !== state.loadToken) return;
        for (const result of Array.isArray(results) ? results : []) {
          const viewport = viewports.get(result.page);
          if (!viewport) continue;
          characters += (result.ocrText || "").length;
          for (const line of ocrTextLines(result.blocks)) {
            const [x0, y0, x1, y1] = line.box;
            const width = (x1 - x0) / OCR_RENDER_SCALE;
            const height = (y1 - y0) / OCR_RENDER_SCALE;
            const size = height / OCR_LINE_HEIGHT_FACTOR;
            if (!(size > 0) || !(width > 0)) continue;
            const [px, top] = viewport.convertToPdfPoint(x0, y0);
            runs.push({
              page: result.page - 1,
              x: px,
              y: top - size * 0.78,
              size,
              width,
              text: line.text,
            });
          }
        }
      }
    } finally {
      await doc.destroy();
    }

    if (token !== state.loadToken) return;

    if (!imageCount) {
      const message =
        alreadyTextual > 0
          ? "OCR not needed — every page already has selectable text"
          : "OCR found no pages to process";
      setStatus(message);
      toast(
        alreadyTextual > 0
          ? "This PDF is already searchable."
          : "No pages were available for OCR."
      );
      return;
    }

    if (!runs.length) {
      setStatus("OCR found no readable text in this PDF");
      toast("No text was recognised — the pages may be too faint or too small.");
      return;
    }

    setBusyText("Adding the text layer…");
    const searchable = toBytes((await api.addOcrTextLayer(source, runs)).bytes);
    if (token !== state.loadToken) return;
    const ok = await loadPdfFromArrayBuffer(
      toBytes(searchable),
      state.fileName,
      state.filePath
    );
    if (!ok) return;
    markDirty(true);
    const skipped = alreadyTextual
      ? ` (${alreadyTextual} page${alreadyTextual === 1 ? "" : "s"} already had text and were left alone)`
      : "";
    const message = `OCR complete — ${characters} characters recognised${skipped}`;
    setStatus(message);
    toast(`${message}. Save to keep the text layer.`);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`OCR failed: ${message}`);
    toast(`Could not run OCR: ${message}`);
  } finally {
    hideBusy();
  }
}

/* ------------------------------------------------------------------ */
/* Search                                                             */
/* ------------------------------------------------------------------ */

function runSearch(direction) {
  if (!pdfViewer || !state.pdfDoc || !eventBus) return;
  const query = (el.searchInput.value || "").trim();
  if (!query) {
    el.searchCount.textContent = "";
    state.isSearching = false;
    state.lastQuery = "";
    return;
  }
  const type = state.isSearching && state.lastQuery === query ? "findagain" : "find";
  state.isSearching = true;
  state.lastQuery = query;
  eventBus.dispatch("find", {
    type,
    query,
    phraseSearch: true,
    caseSensitive: false,
    entireWord: false,
    highlightAll: true,
    findPrevious: direction === "prev",
  });
}

/* ------------------------------------------------------------------ */
/* Signature                                                          */
/* ------------------------------------------------------------------ */

function openSignatureModal() {
  openModal("sig-modal");
}

function closeSignatureModal() {
  closeModal("sig-modal");
}

function clearSignature() {
  const c = el.sigCanvas;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
}

function initSignaturePad() {
  const canvas = el.sigCanvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  let drawing = false;

  const pos = (event) => {
    const rect = canvas.getBoundingClientRect();
    const point = event.touches ? event.touches[0] : event;
    const scaleX = rect.width ? canvas.width / rect.width : 1;
    const scaleY = rect.height ? canvas.height / rect.height : 1;
    return {
      x: (point.clientX - rect.left) * scaleX,
      y: (point.clientY - rect.top) * scaleY,
    };
  };
  const start = (event) => {
    drawing = true;
    const point = pos(event);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    event.preventDefault();
  };
  const move = (event) => {
    if (!drawing) return;
    const point = pos(event);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    event.preventDefault();
  };
  const end = () => {
    drawing = false;
  };

  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", move);
  window.addEventListener("mouseup", end);
  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", move, { passive: false });
  window.addEventListener("touchend", end);
}

/** Clears any armed click-to-place image and the remaining batch queue. */
function clearPendingStampPlacement() {
  state.pendingStampBytes = null;
  state.pendingStampType = null;
  state.pendingStampKind = "image";
  state.pendingStampQueue = null;
  state.pendingStampQueueIndex = 0;
  if (el.viewerContainer) el.viewerContainer.classList.remove("stamp-mode");
}

/**
 * Arms click-to-place for an image or a drawn signature. The bytes travel
 * through the same on-page stamp editor, so signatures get move/resize/rotate
 * and are written with addImageStamp like any other image.
 */
function beginImagePlacement(bytes, mimeType, kind = "image") {
  state.pendingStampBytes = bytes;
  state.pendingStampType = mimeType;
  state.pendingStampKind = kind;
  if (el.viewerContainer) el.viewerContainer.classList.add("stamp-mode");
  const noun = kind === "signature" ? "signature" : "image";
  setStatus(`Click on the page where the ${noun} should be placed (Esc to cancel).`);
  toast(`Click a page to place the ${noun}`);
}

async function insertSignature() {
  try {
    if (!isEditorMode()) {
      if (modeController) modeController.enterEditorMode();
      if (!isEditorMode()) {
        setStatus("Switch to Editor mode to add a signature.");
        toast("Switch to Editor mode to add a signature.");
        return;
      }
    }
    const dataUrl = el.sigCanvas.toDataURL("image/png");
    const res = await fetch(dataUrl);
    const bytes = new Uint8Array(await (await res.blob()).arrayBuffer());
    closeSignatureModal();
    closeAllMenus();
    cancelStampEditor({ silent: true });
    clearPendingStampPlacement();
    stopTextDetection({ silent: true });
    beginImagePlacement(bytes, "image/png", "signature");
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not insert signature: ${message}`);
    toast(`Could not insert the signature: ${message}`);
  }
}

/* ------------------------------------------------------------------ */
/* Fonts (Unicode + Bijoy)                                            */
/* ------------------------------------------------------------------ */

const BIJOY_FONT_RE = /(^|\s)(.*?(MJ|OMJ))$|Sutonny|TonnyBangla|Bijoy/i;
const UNICODE_BENGALI_STACK =
  "\"Nirmala UI\",\"Vrinda\",\"Noto Sans Bengali\",\"Kalpurush\",\"SolaimanLipi\",\"Siyam Rupali\",\"Hind Siliguri\"";
const BIJOY_STACK =
  "\"SutonnyMJ\",\"SutonnyOMJ\",\"SutonnySushreeMJ\",\"TonnyBanglaMJ\"";

/** CSS-quotes a font family name, escaping embedded quotes/backslashes. */
function quoteFontName(name) {
  return `"${String(name || "").replace(/["\\]/g, "\\$&")}"`;
}

/**
 * Builds the CSS font stack for freetext/annotation text.
 *
 * Bug fix: the previous stack ALWAYS appended Unicode Bangla fonts and
 * then Bijoy fonts after the chosen font. For Bijoy (legacy, non-Unicode
 * encoded) text that made the browser substitute Unicode glyphs for
 * missing Bijoy glyphs, corrupting the rendering; and a family name
 * containing a quote broke the whole declaration. Now Bijoy fonts only
 * fall back to other Bijoy fonts, and Unicode fonts only to Unicode ones.
 */
function fontFamilyFor(font) {
  const name = String(font || "").trim() || "Nirmala UI";
  const isBijoy = BIJOY_FONT_RE.test(name);
  const fallback = isBijoy ? BIJOY_STACK : UNICODE_BENGALI_STACK;
  return `${quoteFontName(name)},${fallback},"Segoe UI","Arial",sans-serif`;
}

function applySelectedFont(quiet) {
  const font = (el.fontSelect && el.fontSelect.value) || "Nirmala UI";
  freetextFormatState.font = font;
  applyTextFormatCss();
  if (!quiet) setStatus(`Font: ${font} (Unicode + Bijoy supported)`);
}

/**
 * Rebuilds the font selects from the fonts actually installed on this
 * Windows machine (fetched from the main process). Keeps the static
 * fallback options when the IPC list is unavailable (tests/dev).
 */
async function populateSystemFonts() {
  const api = window.puthibookApi;
  if (!el.fontSelect || !api || typeof api.listSystemFonts !== "function") return;
  let result;
  try {
    result = await api.listSystemFonts();
  } catch (_) {
    return;
  }
  const fonts = result && Array.isArray(result.fonts) ? result.fonts : [];
  if (!fonts.length) return;
  const settingsFont = document.getElementById("settings-font");
  const current = el.fontSelect.value || freetextFormatState.font;
  const build = (select) => {
    if (!select) return;
    select.textContent = "";
    const groups = [
      ["Bangla Unicode", fonts.filter((f) => f.bengali && !f.bijoy)],
      ["Bangla Bijoy (Legacy)", fonts.filter((f) => f.bijoy)],
      ["All installed fonts", fonts],
    ];
    for (const [label, entries] of groups) {
      if (!entries.length) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const entry of entries) {
        const option = document.createElement("option");
        option.value = entry.family;
        option.textContent = entry.family;
        group.appendChild(option);
      }
      select.appendChild(group);
    }
  };
  build(el.fontSelect);
  if (settingsFont) build(settingsFont);
  // Restore the previous choice when it exists in the installed list.
  if ([...el.fontSelect.options].some((o) => o.value === current)) {
    el.fontSelect.value = current;
  }
  applySelectedFont(true);
}

/* ------------------------------------------------------------------ */
/* In-app Settings (persisted in localStorage)                         */
/* ------------------------------------------------------------------ */

const SETTINGS_KEY = "puthibook.settings.v1";

function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
  } catch (_) {
    saved = {};
  }
  const settings = {
    font: saved.font || "Nirmala UI",
    fontSize: Number(saved.fontSize) > 0 ? Number(saved.fontSize) : 14,
    directImage: saved.directImage !== false,
    autoCheck: saved.autoCheck !== false,
    autoDownload: Boolean(saved.autoDownload),
    autoInstall: Boolean(saved.autoInstall),
    ...saved,
  };
  state.directPlacement = Boolean(settings.directImage);
  return settings;
}

function persistSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (_) {
    /* storage unavailable (tests): settings still apply for the session */
  }
}

function applySettings(settings) {
  if (el.fontSelect) {
    if ([...el.fontSelect.options].some((o) => o.value === settings.font)) {
      el.fontSelect.value = settings.font;
    }
    applySelectedFont(true);
  }
  freetextFormatState.fontSize = settings.fontSize;
  if (el.textSize) el.textSize.value = String(settings.fontSize);
  state.directPlacement = Boolean(settings.directImage);
  // Push auto-update toggles to the main-process updater.
  const api = window.puthibookApi;
  if (api && typeof api.setAutoUpdateOptions === "function") {
    api.setAutoUpdateOptions({
      autoCheck: settings.autoCheck !== false,
      autoDownload: Boolean(settings.autoDownload),
      autoInstall: Boolean(settings.autoInstall),
    }).catch(() => {});
  }
}

/** Fills the Settings "Current file details" section from the open PDF. */
async function refreshSettingsFileDetails() {
  const host = document.getElementById("settings-file-details");
  if (!host) return;
  host.textContent = "";
  const addRow = (label, value) => {
    if (!value) return;
    const row = document.createElement("div");
    row.textContent = `${label}: ${value}`;
    host.appendChild(row);
  };
  if (!state.pdfDoc) {
    host.textContent = "No document open.";
    return;
  }
  addRow("File", state.docName || state.fileName || "");
  addRow("Location", (state.currentFilePath || "").replace(/[^\\/]+$/, ""));
  try {
    const bytes = await getWorkingBytes();
    addRow("File size", formatFileSize(bytes ? bytes.byteLength : 0));
    const api = window.puthibookApi;
    if (api && typeof api.getMetadata === "function") {
      const meta = await api.getMetadata(bytes);
      if (meta) {
        addRow("Title", meta.title);
        addRow("Author", meta.author);
        addRow("Subject", meta.subject);
        addRow("Keywords", meta.keywords);
        addRow("Producer", meta.producer);
        addRow("PDF version", meta.version);
        addRow("Pages", meta.pageCount ? String(meta.pageCount) : "");
        addRow("Created", formatDocDate(meta.creationDate));
        addRow("Modified", formatDocDate(meta.modificationDate));
      }
    }
  } catch (_) {
    /* details are best-effort */
  }
  if (!host.childNodes.length) host.textContent = "No details available.";
}

function openSettings() {
  const modal = document.getElementById("settings-modal");
  if (!modal) return;
  const settings = loadSettings();
  const fontSel = document.getElementById("settings-font");
  const sizeSel = document.getElementById("settings-fontsize");
  const themeSel = document.getElementById("settings-theme");
  const directBox = document.getElementById("settings-direct-image");
  const preview = document.getElementById("settings-preview");
  if (fontSel) {
    if (![...fontSel.options].length && el.fontSelect) {
      fontSel.innerHTML = el.fontSelect.innerHTML;
    }
    fontSel.value = settings.font;
    if (preview && fontSel.value) preview.style.fontFamily = fontFamilyFor(fontSel.value);
  }
  if (sizeSel) sizeSel.value = String(settings.fontSize);
  if (themeSel) themeSel.value = document.documentElement.dataset.theme || "light";
  if (directBox) directBox.checked = Boolean(settings.directImage);
  const autoCheckBox = document.getElementById("settings-auto-check");
  const autoDownloadBox = document.getElementById("settings-auto-download");
  const autoInstallBox = document.getElementById("settings-auto-install");
  if (autoCheckBox) autoCheckBox.checked = settings.autoCheck !== false;
  if (autoDownloadBox) autoDownloadBox.checked = Boolean(settings.autoDownload);
  if (autoInstallBox) autoInstallBox.checked = Boolean(settings.autoInstall);
  void refreshSettingsFileDetails();
  modal.hidden = false;
  modal.classList.add("open");
  const btn = document.getElementById("btn-settings");
  if (btn) btn.setAttribute("aria-expanded", "true");
}

function closeSettings() {
  const modal = document.getElementById("settings-modal");
  if (modal) {
    modal.hidden = true;
    modal.classList.remove("open");
  }
  const btn = document.getElementById("btn-settings");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function saveSettings() {
  const font = document.getElementById("settings-font")?.value || "Nirmala UI";
  const fontSize = Number(document.getElementById("settings-fontsize")?.value) || 14;
  const directImage = Boolean(document.getElementById("settings-direct-image")?.checked);
  const theme = document.getElementById("settings-theme")?.value;
  const settings = {
    ...loadSettings(),
    font,
    fontSize,
    directImage,
    autoCheck: Boolean(document.getElementById("settings-auto-check")?.checked),
    autoDownload: Boolean(document.getElementById("settings-auto-download")?.checked),
    autoInstall: Boolean(document.getElementById("settings-auto-install")?.checked),
  };
  persistSettings(settings);
  applySettings(settings);
  if ((theme === "light" || theme === "dark") && document.documentElement.dataset.theme !== theme) {
    toggleTheme(document);
  }
  closeSettings();
  setStatus("Settings saved");
  toast("Settings saved");
}

/* ------------------------------------------------------------------ */
/* Structural editing                                                 */
/* ------------------------------------------------------------------ */

async function applyStructuralOp(label, producer, options = {}) {
  if (!state.pdfDoc) {
    toast("Open a PDF first.");
    return false;
  }
  const page = pdfViewer ? pdfViewer.currentPageNumber : 1;
  showBusy(label);
  try {
    const before = await getWorkingBytes();
    const after = await producer(before);
    const bytes = toBytes(after);
    if (!bytes || !bytes.byteLength) throw new Error("The edit produced no data.");
    const ok = await loadPdfFromArrayBuffer(bytes, state.fileName, state.filePath, {
      page: options.page || page,
      keepHistory: true,
    });
    if (!ok) return false;
    UndoRedo.record(before, bytes, label.replace(/…$/, ""), options.page || page);
    markDirty(true);
    updateUi();
    setStatus(`${label.replace(/…$/, "")} — done`);
    toast(options.doneMessage || "Page updated");
    return true;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`${label.replace(/…$/, "")} failed: ${message}`);
    toast(`Could not update the PDF: ${message}`);
    return false;
  } finally {
    hideBusy();
  }
}

/**
 * Moves one step through the undo history (-1) or redo history (+1). The
 * snapshots are complete PDFs, so this simply reloads the target one.
 */
async function stepHistory(offset) {
  if (!state.pdfDoc) return;
  const target = UndoRedo.target(offset);
  if (!target) {
    setStatus(offset < 0 ? "Nothing to undo" : "Nothing to redo");
    return;
  }
  const verb = offset < 0 ? "Undo" : "Redo";
  // Undo names the edit being reverted, redo names the edit being re-applied.
  const label =
    offset < 0
      ? UndoRedo.snapshots[UndoRedo.index]?.label || "edit"
      : target.snapshot.label;
  showBusy(`${verb}…`);
  try {
    const ok = await loadPdfFromArrayBuffer(
      target.snapshot.bytes.slice(),
      state.fileName,
      state.filePath,
      { page: target.snapshot.page, keepHistory: true }
    );
    if (!ok) return;
    UndoRedo.index = target.index;
    updateUndoRedoButtons();
    markDirty(true);
    updateUi();
    setStatus(`${verb}: ${label}`);
  } finally {
    hideBusy();
  }
}

async function combinePdfs() {
  if (!state.pdfDoc) return;
  const result = await choosePdfFiles({ multiple: true });
  if (!result || result.canceled || !result.filePaths || !result.filePaths.length) return;

  const api = window.puthibookApi;
  showBusy("Reading PDFs…");
  try {
    const extras = [];
    for (const filePath of result.filePaths) {
      const data = await api.readFileBuffer(filePath);
      extras.push(bytesFromIpc(data));
    }
    hideBusy();
    await applyStructuralOp(
      "Combining PDFs…",
      (base) => mergePdfs(base, extras),
      { doneMessage: `Combined ${extras.length} PDF(s)` }
    );
  } catch (err) {
    hideBusy();
    const message = err && err.message ? err.message : String(err);
    setStatus(`Combine failed: ${message}`);
    toast(`Could not combine PDFs: ${message}`);
  }
}

async function insertPages() {
  if (!state.pdfDoc) return;
  const position = await showChoiceModal({
    title: "Insert pages",
    message: "Choose where the pages of the selected PDF should go.",
    options: [
      { value: "after", label: "After the current page", checked: true },
      { value: "before", label: "Before the current page" },
      { value: "end", label: "At the end of the document" },
    ],
    confirmLabel: "Choose PDF…",
  });
  if (!position) return;

  const result = await choosePdfFiles();
  if (!result || result.canceled || !result.filePaths || !result.filePaths[0]) return;

  showBusy("Reading PDF…");
  let inserted;
  try {
    const data = await window.puthibookApi.readFileBuffer(result.filePaths[0]);
    inserted = bytesFromIpc(data);
  } catch (err) {
    hideBusy();
    toast(`Could not read the PDF: ${err.message || err}`);
    return;
  }
  hideBusy();

  const current = pdfViewer ? pdfViewer.currentPageNumber : 1;
  const total = pdfViewer ? pdfViewer.pagesCount : 1;
  const index =
    position === "before" ? current - 1 : position === "end" ? total : current;

  await applyStructuralOp(
    "Inserting pages…",
    (base) => insertPdfPages(base, inserted, index),
    { page: position === "end" ? total + 1 : current }
  );
}

async function replaceCurrentPage() {
  if (!state.pdfDoc) return;
  const confirmed = await showChoiceModal({
    title: "Replace current page",
    message:
      "The first page of the PDF you select will replace the page you are viewing. This stays in memory until you save.",
    options: [],
    confirmLabel: "Choose PDF…",
  });
  if (!confirmed) return;

  const result = await choosePdfFiles();
  if (!result || result.canceled || !result.filePaths || !result.filePaths[0]) return;

  showBusy("Reading PDF…");
  let replacement;
  try {
    const data = await window.puthibookApi.readFileBuffer(result.filePaths[0]);
    replacement = bytesFromIpc(data);
  } catch (err) {
    hideBusy();
    toast(`Could not read the PDF: ${err.message || err}`);
    return;
  }
  hideBusy();

  const index = (pdfViewer ? pdfViewer.currentPageNumber : 1) - 1;
  await applyStructuralOp(
    "Replacing page…",
    (base) => replacePage(base, index, replacement),
    { doneMessage: `Page ${index + 1} replaced` }
  );
}

async function deleteCurrentPage() {
  if (!state.pdfDoc) return;
  const pageNumber = pdfViewer ? pdfViewer.currentPageNumber : 1;
  const total = pdfViewer ? pdfViewer.pagesCount : 0;
  if (total <= 1) {
    toast("A PDF must keep at least one page.");
    return;
  }
  const confirmed = await showChoiceModal({
    title: `Delete page ${pageNumber}?`,
    message: `Page ${pageNumber} of ${total} will be removed. The file on disk is untouched until you save.`,
    options: [],
    confirmLabel: "Delete page",
    danger: true,
  });
  if (!confirmed) return;

  await applyStructuralOp(
    "Deleting page…",
    (base) => deletePage(base, pageNumber - 1),
    { page: Math.min(pageNumber, total - 1), doneMessage: `Page ${pageNumber} deleted` }
  );
}

async function rotateCurrentPage() {
  if (!state.pdfDoc) return;
  const pageNumber = pdfViewer ? pdfViewer.currentPageNumber : 1;
  await applyStructuralOp(
    "Rotating page…",
    (base) => rotatePage(base, pageNumber - 1, 90),
    { page: pageNumber, doneMessage: `Page ${pageNumber} rotated` }
  );
}

/* ------------------------------------------------------------------ */
/* Image export                                                       */
/* ------------------------------------------------------------------ */

function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          reject(new Error("The page could not be converted to an image."));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, "image/png");
      return;
    }
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const base64 = dataUrl.split(",")[1] || "";
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      resolve(bytes);
    } catch (err) {
      reject(err);
    }
  });
}

async function renderPageToCanvas(pageNumber, scale = 2) {
  const page = await state.pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}

async function exportCurrentPageImage() {
  if (!state.pdfDoc) return;
  if (!window.puthibookApi || !window.puthibookApi.saveImage) {
    toast("Image export is not available.");
    return;
  }
  const pageNumber = pdfViewer ? pdfViewer.currentPageNumber : 1;
  showBusy(`Rendering page ${pageNumber}…`);
  try {
    const canvas = await renderPageToCanvas(pageNumber, 2);
    const bytes = await canvasToPngBytes(canvas);
    const result = await window.puthibookApi.saveImage(
      `${baseName()}-page-${pageNumber}.png`,
      bytes
    );
    if (result && !result.canceled) {
      setStatus(`Exported: ${result.filePath}`);
      toast(`Saved ${result.filePath}`);
    } else {
      setStatus("Export canceled");
    }
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Export failed: ${message}`);
    toast(`Export failed: ${message}`);
  } finally {
    hideBusy();
  }
}

async function exportAllPagesImages() {
  if (!state.pdfDoc) return;
  const api = window.puthibookApi;
  if (!api || !api.chooseDirectory || !api.saveImages) {
    toast("Image export is not available.");
    return;
  }
  const total = state.pdfDoc.numPages;
  if (total > MAX_BULK_EXPORT_PAGES) {
    const proceed = await showChoiceModal({
      title: "Export every page?",
      message: `This document has ${total} pages. Exporting all of them as PNG may take a while and use significant disk space.`,
      options: [],
      confirmLabel: "Continue",
    });
    if (!proceed) return;
  }

  const folderResult = await api.chooseDirectory();
  if (!folderResult || folderResult.canceled || !folderResult.folder) return;

  showBusy("Exporting pages…");
  try {
    let count = 0;
    for (let chunkStart = 1; chunkStart <= total; chunkStart += EXPORT_CHUNK_PAGES) {
      const chunkEnd = Math.min(chunkStart + EXPORT_CHUNK_PAGES - 1, total);
      const images = [];
      for (let pageNumber = chunkStart; pageNumber <= chunkEnd; pageNumber += 1) {
        if (el.loadingText) {
          el.loadingText.textContent = `Rendering page ${pageNumber} of ${total}…`;
        }
        const canvas = await renderPageToCanvas(pageNumber, 2);
        images.push({
          name: `${baseName()}-page-${String(pageNumber).padStart(3, "0")}.png`,
          bytes: await canvasToPngBytes(canvas),
        });
      }
      // Write each chunk before rendering the next one, so only one chunk of
      // PNG bytes is held in memory at a time.
      const saved = await api.saveImages(folderResult.folder, images);
      count += saved && saved.files ? saved.files.length : images.length;
    }
    setStatus(`Exported ${count} page(s) to ${folderResult.folder}`);
    toast(`Exported ${count} page image(s)`);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Export failed: ${message}`);
    toast(`Export failed: ${message}`);
  } finally {
    hideBusy();
  }
}

/* ------------------------------------------------------------------ */
/* Image stamps                                                       */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Images → PDF                                                       */
/* ------------------------------------------------------------------ */

/** Byte sniffing, so a .jpg that is really a PNG still embeds correctly. */
function sniffImageType(bytes) {
  if (!bytes || bytes.length < 4) return null;
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

function fileLabel(filePath) {
  return String(filePath || "").split(/[\\/]/).pop() || "image";
}

function withoutExtension(name) {
  return String(name || "").replace(/\.[^.]+$/, "") || "images";
}

/** Decodes any browser-supported image into a canvas (flattened onto white). */
async function drawImageBytesToCanvas(bytes) {
  const blob = new Blob([bytes]);
  const canvas = document.createElement("canvas");
  let source = null;
  let objectUrl = null;
  try {
    if (typeof createImageBitmap === "function") {
      try {
        source = await createImageBitmap(blob);
      } catch (_) {
        source = null;
      }
    }
    if (!source) {
      objectUrl = URL.createObjectURL(blob);
      source = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("the image data could not be decoded"));
        image.src = objectUrl;
      });
    }
    const width = source.width || source.naturalWidth || 0;
    const height = source.height || source.naturalHeight || 0;
    if (!width || !height) throw new Error("the image has no visible area");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available.");
    // Transparent PNG/WebP would otherwise turn black inside the PDF.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0);
    return canvas;
  } finally {
    if (source && typeof source.close === "function") source.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Turns one source image into something pdf-lib can embed: PNG/JPEG pass
 * through untouched, everything else (WebP, GIF, BMP, AVIF) becomes PNG.
 */
async function prepareImageEntry(bytes, name) {
  const nativeType = sniffImageType(bytes);
  if (nativeType) return { bytes, mimeType: nativeType, name };
  try {
    const canvas = await drawImageBytesToCanvas(bytes);
    return { bytes: await canvasToPngBytes(canvas), mimeType: "image/png", name };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    throw new Error(`${name}: ${message}`);
  }
}

/** Loads finished PDF bytes as a new, unsaved document. */
async function showConvertedPdf(pdfBytes, docName, imageCount) {
  const ok = await loadPdfFromArrayBuffer(toBytes(pdfBytes), docName, null);
  if (!ok) return false;
  markDirty(true);
  const label = `Converted ${imageCount} image${imageCount === 1 ? "" : "s"}`;
  setStatus(`${label} — save to keep the PDF`);
  toast(`${label}. Use Save to keep it.`);
  return true;
}

async function openImagesAsPdf(filePaths) {
  if (!confirmDiscardChanges()) return false;
  const api = window.puthibookApi;
  const picked = (filePaths || []).filter(Boolean);
  if (!picked.length) return false;
  if (!api || !api.readImageBuffer) {
    toast("Image import is not available in this build.");
    return false;
  }

  const unsupported = picked.find((path) => UNSUPPORTED_IMAGE_RE.test(String(path)));
  if (unsupported) {
    const message = `${fileLabel(unsupported)} is a format PuthiBook cannot decode. Save it as JPG or PNG first.`;
    setStatus(message);
    toast(message);
    return false;
  }

  showBusy(picked.length > 1 ? `Converting ${picked.length} images…` : "Converting image…");
  try {
    const images = [];
    for (const filePath of picked) {
      const data = await api.readImageBuffer(filePath);
      const bytes = bytesFromIpc(data);
      const name = (data && data.name) || fileLabel(filePath);
      images.push(await prepareImageEntry(bytes, name));
    }
    setBusyText("Building the PDF…");
    const pdfBytes = await imagesToPdf(images);
    return await showConvertedPdf(
      pdfBytes,
      `${withoutExtension(fileLabel(picked[0]))}.pdf`,
      images.length
    );
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Image import failed: ${message}`);
    toast(`Could not convert the image: ${message}`);
    return false;
  } finally {
    hideBusy();
  }
}

/**
 * Combines a mixed Windows selection into one document: PDFs are merged and
 * images are converted first. Nothing is written to disk — the result opens as
 * an unsaved document so Save still asks where to put it.
 */
async function combineSelection(filePaths) {
  if (!confirmDiscardChanges()) return false;
  const api = window.puthibookApi;
  const selected = (filePaths || []).filter(Boolean);
  if (!selected.length) return false;

  // "Combine into one PDF" is registered on every file type; anything that is
  // neither a PDF nor a supported image in the selection is simply ignored.
  const images = selected.filter((filePath) => IMAGE_FILE_RE.test(String(filePath)));
  const pdfs = selected.filter((filePath) => PDF_FILE_RE.test(String(filePath)));

  if (!images.length && !pdfs.length) {
    const message = "Nothing in the selection can become a PDF. Choose PDFs or supported images.";
    setStatus(message);
    toast(message);
    return false;
  }
  if (!pdfs.length) return openImagesAsPdf(images);
  if (!api || !api.readFileBuffer) {
    toast("File access is not available.");
    return false;
  }

  const files = [...pdfs, ...images];
  showBusy(`Combining ${files.length} files…`);
  try {
    const parts = [];
    for (const filePath of pdfs) {
      const data = await api.readFileBuffer(filePath);
      parts.push(bytesFromIpc(data));
    }
    if (images.length) {
      setBusyText("Converting images…");
      const entries = [];
      for (const filePath of images) {
        const data = await api.readImageBuffer(filePath);
        const name = (data && data.name) || fileLabel(filePath);
        entries.push(await prepareImageEntry(bytesFromIpc(data), name));
      }
      parts.push(await imagesToPdf(entries));
    }

    setBusyText("Combining into one PDF…");
    const merged = parts.length === 1 ? parts[0] : await mergePdfs(parts[0], parts.slice(1));
    const ok = await loadPdfFromArrayBuffer(toBytes(merged), "combined.pdf", null);
    if (!ok) return false;
    markDirty(true);
    const label = `Combined ${files.length} files`;
    setStatus(`${label} — save to keep the PDF`);
    toast(`${label}. Use Save to keep it.`);
    return true;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Combine failed: ${message}`);
    toast(`Could not combine the selection: ${message}`);
    return false;
  } finally {
    hideBusy();
  }
}

/**
 * Entry point for everything Windows hands over: an Explorer verb, "Open with",
 * a drag onto the exe or a second launch of the app.
 */
async function handleOsLaunch(launch) {
  if (!launch) return false;
  const files = Array.isArray(launch.files)
    ? launch.files.filter(Boolean)
    : launch.filePath
      ? [launch.filePath]
      : [];
  if (!files.length) return false;

  const mode = launch.mode || "open";
  const images = files.filter((filePath) => IMAGE_FILE_RE.test(String(filePath)));

  if (mode === "convert") {
    return images.length ? openImagesAsPdf(images) : openPath(files[0]);
  }
  if (mode === "combine") {
    return combineSelection(files);
  }
  if (files.length === 1) {
    return openPath(files[0]);
  }
  if (images.length === files.length) {
    return openImagesAsPdf(images);
  }

  const opened = await openPath(files[0]);
  if (opened) {
    toast(`${files.length} files were selected — opened the first. Use "Combine into one PDF" to merge them.`);
  }
  return opened;
}

/** Drag-and-drop / file-input path: bytes arrive as File objects, not paths. */
async function convertDroppedImages(files) {
  const list = Array.from(files || []).filter(Boolean);
  if (!list.length) return false;
  showBusy(list.length > 1 ? `Converting ${list.length} images…` : "Converting image…");
  try {
    const images = [];
    for (const file of list) {
      if (!IMAGE_FILE_RE.test(file.name)) {
        toast(`${file.name} is not a supported image.`);
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      images.push(await prepareImageEntry(bytes, file.name));
    }
    if (!images.length) {
      setStatus("No supported images were selected.");
      return false;
    }
    setBusyText("Building the PDF…");
    const pdfBytes = await imagesToPdf(images);
    return await showConvertedPdf(
      pdfBytes,
      `${withoutExtension(list[0].name)}.pdf`,
      images.length
    );
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Image import failed: ${message}`);
    toast(`Could not convert the image: ${message}`);
    return false;
  } finally {
    hideBusy();
  }
}

async function convertImagesToPdf() {
  const api = window.puthibookApi;
  closeAllMenus();
  if (!api || !api.openFileDialog) {
    el.imagePicker.value = "";
    el.imagePicker.click();
    return;
  }
  const result = await api.openFileDialog({
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
  });
  if (!result || result.canceled || !result.filePaths || !result.filePaths.length) return;
  await openImagesAsPdf(result.filePaths);
}

function pickImageFiles() {
  return new Promise((resolve) => {
    const input = el.imagePicker;
    if (!input) {
      resolve([]);
      return;
    }
    input.value = "";
    let settled = false;
    const done = (files) => {
      if (settled) return;
      settled = true;
      input.removeEventListener("change", onChange);
      input.removeEventListener("cancel", onCancel);
      resolve(files || []);
    };
    const onChange = () => done(Array.from(input.files || []));
    const onCancel = () => done([]);
    input.addEventListener("change", onChange);
    input.addEventListener("cancel", onCancel);
    input.click();
  });
}

/**
 * Asks for one or more stamp images. Any supported image format works:
 * PNG/JPEG embed directly, WebP/GIF/BMP/AVIF are converted to PNG first.
 */
async function startImageStamp(directPlacement = true) {
  if (!state.pdfDoc) return;
  if (!isEditorMode()) {
    if (modeController) modeController.enterEditorMode();
    if (!isEditorMode()) {
      setStatus("Switch to Editor mode to modify the document.");
      toast("Switch to Editor mode to add images.");
      return;
    }
  }
  closeAllMenus();
  cancelStampEditor({ silent: true });
  clearPendingStampPlacement();
  stopTextDetection({ silent: true });
  const api = window.puthibookApi;

  let entries = [];
  let busy = false;
  try {
    if (api && api.openFileDialog && api.readImageBuffer) {
      const result = await api.openFileDialog({
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
      });
      if (!result || result.canceled || !result.filePaths || !result.filePaths.length) return;
      showBusy(
        result.filePaths.length > 1
          ? `Reading ${result.filePaths.length} images…`
          : "Reading image…"
      );
      busy = true;
      for (const filePath of result.filePaths) {
        const data = await api.readImageBuffer(filePath);
        entries.push(await prepareImageEntry(bytesFromIpc(data), fileLabel(filePath)));
      }
    } else {
      const files = await pickImageFiles();
      if (!files.length) return;
      showBusy(files.length > 1 ? `Reading ${files.length} images…` : "Reading image…");
      busy = true;
      for (const file of files) {
        entries.push(await prepareImageEntry(new Uint8Array(await file.arrayBuffer()), file.name));
      }
    }
  } catch (err) {
    if (busy) hideBusy();
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not read the image: ${message}`);
    toast(`Could not read the image: ${message}`);
    return;
  }
  if (busy) hideBusy();
  if (!entries.length) return;
  if (!state.pdfDoc || !isEditorMode()) {
    clearPendingStampPlacement();
    return;
  }

  // Direct placement: add image(s) immediately without stamp editor overlay.
  if (directPlacement) {
    if (entries.length === 1) {
      await placeImageDirectly(entries[0].bytes, entries[0].mimeType, "image");
    } else {
      // Multiple images: place each one at a default position sequentially.
      state.pendingStampQueue = entries;
      state.pendingStampQueueIndex = 0;
      placeNextQueuedImageDirect();
    }
    return;
  }

  if (entries.length === 1) {
    beginImagePlacement(entries[0].bytes, entries[0].mimeType, "image");
  } else {
    // Multiple images: queue them for sequential placement, one at a time.
    state.pendingStampQueue = entries;
    state.pendingStampQueueIndex = 0;
    placeNextQueuedImage();
  }
}

/** Place a single image directly onto the current page at a default center position. */
async function placeImageDirectly(bytes, mimeType, kind) {
  if (!state.pdfDoc) return false;
  try {
    // pdfViewer page numbers are 1-based; addImageStamp expects a 0-based index.
    const pageIndex = ((pdfViewer ? Number(pdfViewer.currentPageNumber) : 1) || 1) - 1;
    const newBytes = await addImageStamp({
      baseBytes: state.pdfDoc,
      pageIndex,
      imageBytes: bytes,
      mimeType,
      xRatio: 0.5,
      yRatio: 0.5,
      widthRatio: 0.3,
    });
    markDirty(true);
    setStatus("Image added to page");
    toast("Image added into PDF");
    // Reload the PDF so the new image appears.
    await loadPdfFromArrayBuffer(newBytes, state.docName, null);
    return true;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not add the image: ${message}`);
    toast(`Could not add the image: ${message}`);
    return false;
  }
}

function cancelImageStamp() {
  clearPendingStampPlacement();
  setStatus("Image placement cancelled");
}

function placeNextQueuedImage() {
  if (!state.pdfDoc || !isEditorMode()) {
    clearPendingStampPlacement();
    return;
  }
  const queue = state.pendingStampQueue;
  const index = state.pendingStampQueueIndex;
  if (!queue || index >= queue.length) {
    clearPendingStampPlacement();
    return;
  }
  const entry = queue[index];
  state.pendingStampBytes = entry.bytes;
  state.pendingStampType = entry.mimeType;
  state.pendingStampKind = "image";
  if (el.viewerContainer) el.viewerContainer.classList.add("stamp-mode");
  setStatus(
    `Image ${index + 1} of ${queue.length}: click on the page to place it (Esc to cancel).`
  );
  toast(`Click a page to place image ${index + 1} of ${queue.length}.`);
}

/** Place the next queued image directly onto the current page without stamp editor. */
function placeNextQueuedImageDirect() {
  const queue = state.pendingStampQueue;
  const index = state.pendingStampQueueIndex;
  if (!queue || index >= queue.length) {
    clearPendingStampPlacement();
    setStatus("All images placed");
    toast("All images placed");
    return;
  }
  const entry = queue[index];
  placeImageDirectly(entry.bytes, entry.mimeType, "image").then((ok) => {
    if (!ok) {
      clearPendingStampPlacement();
      return;
    }
    state.pendingStampQueueIndex = index + 1;
    placeNextQueuedImageDirect();
  });
}

/** Starts the on-page stamp editor at the click position. */
async function handleStampPlacement(event) {
  if (!state.pendingStampBytes || !state.pdfDoc) return;
  const target = event.target;
  const pageElement =
    target && target.closest ? target.closest(".page") : null;
  if (!pageElement) return;
  if (target.closest && target.closest("#stamp-editor")) return;

  const pageNumber = Number(pageElement.dataset.pageNumber) || 1;
  const bytes = state.pendingStampBytes;
  const mimeType = state.pendingStampType || "image/png";
  const kind = state.pendingStampKind || "image";

  // Leave stamp mode so the editor takes over.
  if (el.viewerContainer) el.viewerContainer.classList.remove("stamp-mode");
  state.pendingStampBytes = null;
  state.pendingStampType = null;
  state.pendingStampKind = "image";

  try {
    await beginStampEditor({
      pageElement,
      pageNumber,
      clientPoint: { x: event.clientX, y: event.clientY },
      imageBytes: bytes,
      mimeType,
      kind,
    });
  } catch (err) {
    clearPendingStampPlacement();
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not start image placement: ${message}`);
    toast(`Could not start image placement: ${message}`);
  }
}

/* ------------------------------------------------------------------ */
/* On-page image stamp editor                                         */
/* ------------------------------------------------------------------ */

const STAMP_DEFAULT_WIDTH_RATIO = 0.32;
const STAMP_MIN_RATIO = 0.02;

/** State for the on-page image-stamp editor (placement is not yet committed). */
const stampEditorState = {
  active: false,
  root: null,
  pageNumber: 1,
  pageWidth: 600,
  pageHeight: 800,
  displayRotation: 0,
  scale: 1,
  imageBytes: null,
  mimeType: "image/png",
  previewUrl: null,
  box: null,
  drag: null,
};

function stampEditorView() {
  const editor = stampEditorState;
  return {
    pageWidth: editor.pageWidth,
    pageHeight: editor.pageHeight,
    displayRotation: editor.displayRotation,
    scale: editor.scale,
  };
}

function stampEditorRootRect() {
  const root = stampEditorState.root;
  return root
    ? root.getBoundingClientRect()
    : { left: 0, top: 0, width: 0, height: 0 };
}

function stampEditorPointer(event) {
  const rect = stampEditorRootRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

async function stampPageInfo(pageNumber) {
  const page = await state.pdfDoc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1, rotation: 0 });
  return {
    pageNumber,
    pageWidth: base.width > 0 ? base.width : 600,
    pageHeight: base.height > 0 ? base.height : 800,
    displayRotation: normalizeRotation(page.rotate || 0),
  };
}

/** CSS px per PDF point, measured from the overlay that covers the page. */
function stampScaleFromRoot(info, rect) {
  const unit = viewportSize({ ...info, scale: 1 });
  if (rect.width > 0 && unit.width > 0) return rect.width / unit.width;
  const fallback = pdfViewer ? Number(pdfViewer.currentScale) : 1;
  return fallback > 0 ? fallback : 1;
}

function createStampPreviewUrl(bytes, mimeType) {
  try {
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    }
  } catch (_) {
    /* blob URLs unavailable in this environment */
  }
  return null;
}

function loadStampPreview(url) {
  const img = el.stampEditorImg;
  if (!img || !url) return Promise.resolve(null);
  return new Promise((resolve) => {
    let timer = null;
    const finish = (value) => {
      clearTimeout(timer);
      img.removeEventListener("load", onLoad);
      img.removeEventListener("error", onError);
      resolve(value);
    };
    const onLoad = () => finish(img);
    const onError = () => finish(null);
    // A corrupt preview must never block placement.
    timer = setTimeout(() => finish(null), 2000);
    img.addEventListener("load", onLoad);
    img.addEventListener("error", onError);
    img.src = url;
  });
}

function revokeStampPreviewUrl() {
  const url = stampEditorState.previewUrl;
  if (url) {
    try {
      URL.revokeObjectURL(url);
    } catch (_) {
      /* already revoked */
    }
  }
  stampEditorState.previewUrl = null;
}

/**
 * Shows the draggable/resizable stamp box on `pageElement`, centred on the
 * click, using the image's natural aspect ratio for the initial height.
 */
async function beginStampEditor({
  pageElement,
  pageNumber,
  clientPoint,
  imageBytes,
  mimeType,
  kind = "image",
}) {
  const info = await stampPageInfo(pageNumber);
  const root = el.stampEditor;
  if (!root) throw new Error("The stamp editor is unavailable.");

  cancelStampEditor({ silent: true });
  pageElement.appendChild(root);
  root.hidden = false;

  try {
    const rect = root.getBoundingClientRect();
    const scale = stampScaleFromRoot(info, rect);
    const view = { ...info, scale };
    const displayPoint = {
      x: clientPoint.x - rect.left,
      y: clientPoint.y - rect.top,
    };
    const point = viewportToPagePoint(displayPoint, view);
    const xRatio = Math.min(Math.max(point.x / info.pageWidth, 0), 1);
    const yRatio = Math.min(Math.max(1 - point.y / info.pageHeight, 0), 1);

    const previewUrl = createStampPreviewUrl(imageBytes, mimeType);
    const image = await loadStampPreview(previewUrl);
    const aspect =
      image && image.naturalWidth > 0 ? image.naturalHeight / image.naturalWidth : 1;

    let widthRatio = STAMP_DEFAULT_WIDTH_RATIO;
    let heightRatio = (widthRatio * info.pageWidth * aspect) / info.pageHeight;
    if (heightRatio > 1) {
      heightRatio = 1;
      widthRatio = (heightRatio * info.pageHeight) / (info.pageWidth * aspect);
    } else if (heightRatio < STAMP_MIN_RATIO) {
      heightRatio = STAMP_MIN_RATIO;
      widthRatio = (heightRatio * info.pageHeight) / (info.pageWidth * aspect);
    }

    Object.assign(stampEditorState, {
      active: true,
      root,
      pageNumber,
      pageWidth: info.pageWidth,
      pageHeight: info.pageHeight,
      displayRotation: info.displayRotation,
      scale,
      imageBytes,
      mimeType,
      kind,
      previewUrl,
      drag: null,
    });
    stampEditorState.box = stampBoxFromRatios(
      { widthRatio, heightRatio, xRatio, yRatio, rotation: 0 },
      stampEditorView()
    );

    if (el.stampEditorImg) {
      el.stampEditorImg.hidden = !previewUrl;
      if (!previewUrl) el.stampEditorImg.src = "";
    }
    renderStampEditor();
    setStatus(
      kind === "signature"
        ? "Drag to move the signature; corner handles resize; the top handle rotates. Enter places, Esc cancels."
        : "Drag to move; corner handles resize; the top handle rotates. Enter places, Esc cancels."
    );
    return true;
  } catch (err) {
    disposeStampEditor();
    throw err;
  }
}

/** Repaints the frame, handles and floating toolbar from `stampEditorState`. */
function renderStampEditor() {
  const editor = stampEditorState;
  const box = editor.box;
  if (!editor.active || !box) return;

  const frame = el.stampEditorFrame;
  if (frame) {
    frame.style.width = `${box.width}px`;
    frame.style.height = `${box.height}px`;
    frame.style.left = `${box.center.x - box.width / 2}px`;
    frame.style.top = `${box.center.y - box.height / 2}px`;
    frame.style.transform = `rotate(${box.angle}deg)`;
  }

  const ratios = stampRatiosFromBox(box, stampEditorView());
  if (el.stampEditorInfo) {
    el.stampEditorInfo.textContent = `${Math.round(ratios.widthRatio * 100)}% · ${Math.round(
      normalizeAngle(ratios.rotation)
    )}°`;
  }
  positionStampToolbar();
}

/** Keeps the floating confirm/cancel bar just outside the stamp's footprint. */
function positionStampToolbar() {
  const editor = stampEditorState;
  const toolbar = el.stampEditorToolbar;
  const box = editor.box;
  if (!toolbar || !box) return;
  const rect = stampEditorRootRect();
  const half = rotatedHalfExtents(box);
  const height = toolbar.offsetHeight || 40;
  const width = toolbar.offsetWidth || 240;

  let top = box.center.y + half.y + 14;
  if (rect.height > 0 && top + height > rect.height) {
    top = Math.max(6, box.center.y - half.y - height - 14);
  }
  const minLeft = width / 2 + 6;
  const maxLeft = Math.max(minLeft, rect.width - width / 2 - 6);
  toolbar.style.top = `${top}px`;
  toolbar.style.left = `${Math.min(Math.max(box.center.x, minLeft), maxLeft)}px`;
}

function beginStampDrag(event, mode, handle = null) {
  const editor = stampEditorState;
  if (!editor.active || !editor.box) return;
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  editor.drag = {
    mode,
    handle,
    startBox: { ...editor.box, center: { ...editor.box.center } },
    lastPoint: stampEditorPointer(event),
  };
  window.addEventListener("pointermove", onStampPointerMove);
  window.addEventListener("pointerup", endStampDrag);
  window.addEventListener("pointercancel", endStampDrag);
}

function stampDragLimits() {
  const editor = stampEditorState;
  const maxWidth = editor.pageWidth * editor.scale;
  const maxHeight = editor.pageHeight * editor.scale;
  return {
    maxWidth,
    maxHeight,
    minWidth: Math.max(MIN_STAMP_DISPLAY_SIZE, STAMP_MIN_RATIO * maxWidth),
    minHeight: Math.max(MIN_STAMP_DISPLAY_SIZE, STAMP_MIN_RATIO * maxHeight),
  };
}

function onStampPointerMove(event) {
  const editor = stampEditorState;
  const drag = editor.drag;
  if (!drag) return;
  event.preventDefault();
  const point = stampEditorPointer(event);
  const rect = stampEditorRootRect();
  let next = editor.box;

  if (drag.mode === "move") {
    const delta = {
      x: point.x - drag.lastPoint.x,
      y: point.y - drag.lastPoint.y,
    };
    next = moveStampBox(editor.box, delta);
    drag.lastPoint = point;
  } else if (drag.mode === "resize") {
    next = resizeStampBox(drag.startBox, drag.handle, point, {
      lockAspect: !event.altKey,
      ...stampDragLimits(),
    });
  } else if (drag.mode === "rotate") {
    const angle = rotationFromPointer(drag.startBox.center, point);
    next = {
      ...drag.startBox,
      angle: snapRotation(angle, event.shiftKey ? 1 : 5),
    };
  } else {
    return;
  }

  if (rect.width > 0 && rect.height > 0) {
    next = constrainStampBox(next, { width: rect.width, height: rect.height });
  }
  editor.box = next;
  renderStampEditor();
}

function endStampDrag() {
  stampEditorState.drag = null;
  window.removeEventListener("pointermove", onStampPointerMove);
  window.removeEventListener("pointerup", endStampDrag);
  window.removeEventListener("pointercancel", endStampDrag);
}

/** Recomputes the display box after a zoom or a repaint. */
function refreshStampEditor() {
  const editor = stampEditorState;
  if (!editor.active || !editor.box) return;
  const ratios = stampRatiosFromBox(editor.box, stampEditorView());
  const rect = stampEditorRootRect();
  editor.scale = stampScaleFromRoot(stampEditorView(), rect);
  editor.box = stampBoxFromRatios(ratios, stampEditorView());
  renderStampEditor();
}

function disposeStampEditor() {
  const editor = stampEditorState;
  endStampDrag();
  revokeStampPreviewUrl();
  if (el.stampEditorImg) {
    el.stampEditorImg.src = "";
    el.stampEditorImg.hidden = true;
  }
  const root = el.stampEditor;
  if (root) {
    root.hidden = true;
    if (root.parentElement && root.parentElement !== document.body) {
      document.body.appendChild(root);
    }
  }
  Object.assign(editor, {
    active: false,
    root: null,
    box: null,
    drag: null,
    imageBytes: null,
    mimeType: "image/png",
    kind: "image",
  });
}

function cancelStampEditor({ silent = false } = {}) {
  if (!stampEditorState.active) return;
  const kind = stampEditorState.kind;
  disposeStampEditor();
  if (!silent) {
    clearPendingStampPlacement();
    setStatus(kind === "signature" ? "Signature placement cancelled" : "Image placement cancelled");
  }
}

async function confirmStampEditor() {
  const editor = stampEditorState;
  if (!editor.active || !editor.box || !editor.imageBytes) return;

  const ratios = stampRatiosFromBox(editor.box, stampEditorView());
  const pageNumber = editor.pageNumber;
  const imageBytes = editor.imageBytes;
  const mimeType = editor.mimeType;
  const isSignature = editor.kind === "signature";
  // Snapshot the batch queue before the reload below resets transient state.
  const queue = isSignature ? null : state.pendingStampQueue;
  const nextIndex = state.pendingStampQueueIndex + 1;
  disposeStampEditor();

  const ok = await applyStructuralOp(
    isSignature ? "Placing signature…" : "Placing image…",
    (base) =>
      addImageStamp({
        baseBytes: base,
        pageIndex: pageNumber - 1,
        imageBytes,
        mimeType,
        xRatio: ratios.xRatio,
        yRatio: ratios.yRatio,
        widthRatio: ratios.widthRatio,
        heightRatio: ratios.heightRatio,
        rotation: ratios.rotation,
      }),
    {
      page: pageNumber,
      doneMessage: isSignature
        ? `Signature added to page ${pageNumber} (visual stamp)`
        : `Image added to page ${pageNumber}`,
    }
  );
  if (isSignature) return;
  if (!ok) {
    clearPendingStampPlacement();
    return;
  }
  if (!state.pdfDoc || !isEditorMode()) {
    clearPendingStampPlacement();
    return;
  }
  if (queue && nextIndex < queue.length) {
    state.pendingStampQueue = queue;
    state.pendingStampQueueIndex = nextIndex;
    placeNextQueuedImage();
    return;
  }
  clearPendingStampPlacement();
  if (queue && queue.length > 1) {
    toast(`All ${queue.length} images added.`);
  }
}

/** Wires the overlay's pointer, keyboard and button interactions once. */
function initStampEditor() {
  const frame = el.stampEditorFrame;
  if (frame) {
    frame.addEventListener("pointerdown", (event) => {
      if (event.target.closest && event.target.closest(".stamp-handle")) return;
      beginStampDrag(event, "move");
    });
  }

  const handles = document.querySelectorAll("#stamp-editor .stamp-handle");
  for (const handle of handles) {
    handle.addEventListener("pointerdown", (event) => {
      const name = handle.dataset.handle;
      if (!name) return;
      beginStampDrag(event, name === "rotate" ? "rotate" : "resize", name);
    });
  }

  const rotate = el.stampEditorRotate;
  if (rotate) {
    rotate.addEventListener("keydown", (event) => {
      const editor = stampEditorState;
      if (!editor.active || !editor.box) return;
      const step = event.shiftKey ? 1 : 5;
      let delta = 0;
      if (event.key === "ArrowLeft" || event.key === "ArrowDown") delta = -step;
      else if (event.key === "ArrowRight" || event.key === "ArrowUp") delta = step;
      else return;
      event.preventDefault();
      editor.box = {
        ...editor.box,
        angle: normalizeAngle(editor.box.angle + delta),
      };
      renderStampEditor();
    });
  }

  on("stamp-editor-confirm", "click", confirmStampEditor);
  on("stamp-editor-cancel", "click", cancelStampEditor);
}

/* ------------------------------------------------------------------ */
/* Edit-text detection and replacement overlays                       */
/* ------------------------------------------------------------------ */

const textDetectState = {
  active: false,
  pageNumber: 1,
  boxes: [],
  selected: null,
  selectedKey: "",
  edits: new Map(),
  view: null,
  mode: "detect",
  refreshToken: 0,
};

// Rich text formatting state shared by Add text, Note and Edit text overlays.
const freetextFormatState = {
  font: "Nirmala UI",
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  alignment: "left", // left, center, right, justify
  fontSize: 14,
  color: "#000000",
  backgroundColor: null,
};

function pageElementFor(pageNumber) {
  if (!el.viewerContainer) return null;
  return el.viewerContainer.querySelector(
    `.page[data-page-number="${Number(pageNumber) || 1}"]`
  );
}

function hideTextZoneToolbar() {
  if (el.textZoneToolbar) {
    el.textZoneToolbar.hidden = true;
    el.textZoneToolbar.textContent = "";
  }
}

function currentTextDecoration() {
  const decorations = [];
  if (freetextFormatState.underline) decorations.push("underline");
  if (freetextFormatState.strikethrough) decorations.push("line-through");
  return decorations.length ? decorations.join(" ") : "none";
}

/** Applies the shared rich-text state to an inline editor element. */
function applyEditorInlineStyle(div) {
  if (!div || !div.style) return;
  div.style.fontFamily = fontFamilyFor(freetextFormatState.font || "Nirmala UI");
  div.style.fontWeight = freetextFormatState.bold ? "700" : "400";
  div.style.fontStyle = freetextFormatState.italic ? "italic" : "normal";
  div.style.textDecoration = currentTextDecoration();
  div.style.textAlign = freetextFormatState.alignment || "left";
  div.style.backgroundColor = freetextFormatState.backgroundColor || "";
}

function dispatchEditorStyle() {
  try {
    // 11 = FREETEXT_SIZE, 12 = FREETEXT_COLOR in pdf.js' parameter enum.
    if (eventBus && typeof eventBus.dispatch === "function") {
      eventBus.dispatch("switchannotationeditorparams", {
        type: 11,
        value: freetextFormatState.fontSize,
      });
      eventBus.dispatch("switchannotationeditorparams", {
        type: 12,
        value: freetextFormatState.color,
      });
    }
  } catch (_) {
    /* older pdf.js builds ignore editor params */
  }
}

/** Writes the CSS variables and injected stylesheet used by pdf.js freetext. */
function applyTextFormatCss() {
  const family = fontFamilyFor(freetextFormatState.font || "Nirmala UI");
  const root = document.documentElement;
  root.style.setProperty("--pf-editor-font", family);
  root.style.setProperty("--pf-editor-font-weight", freetextFormatState.bold ? "700" : "400");
  root.style.setProperty("--pf-editor-font-style", freetextFormatState.italic ? "italic" : "normal");
  root.style.setProperty("--pf-editor-text-decoration", currentTextDecoration());
  root.style.setProperty("--pf-editor-text-align", freetextFormatState.alignment || "left");
  root.style.setProperty("--pf-editor-bg", freetextFormatState.backgroundColor || "transparent");

  let style = document.getElementById("pf-font-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "pf-font-style";
    document.head.appendChild(style);
  }
  style.textContent = `
    .annotationEditorLayer .freeTextEditor,
    .annotationEditorLayer .freeTextEditor .internal,
    .annotationEditorLayer .freeTextEditor .internal[contenteditable="true"] {
      font-family: var(--pf-editor-font, ${family}) !important;
      font-weight: var(--pf-editor-font-weight, 400) !important;
      font-style: var(--pf-editor-font-style, normal) !important;
      text-decoration: var(--pf-editor-text-decoration, none) !important;
      text-align: var(--pf-editor-text-align, left) !important;
      background-color: var(--pf-editor-bg, transparent) !important;
    }
  `;
}

function syncTextFormatControls() {
  if (el.fontSelect) el.fontSelect.value = freetextFormatState.font;
  if (el.textSize) el.textSize.value = String(freetextFormatState.fontSize);
  if (el.textSizeValue) el.textSizeValue.textContent = String(freetextFormatState.fontSize);
  if (el.textColor) el.textColor.value = freetextFormatState.color;
  if (el.freetextBg) {
    el.freetextBg.value = freetextFormatState.backgroundColor || "#FFFFCC";
  }
  updateFreetextFormatButtons();
}

/** Applies the sidebar font size/colour to new and selected text editors. */
function applyTextStyle(quiet) {
  const size = Number(el.textSize && el.textSize.value) || freetextFormatState.fontSize || 14;
  const color = (el.textColor && el.textColor.value) || freetextFormatState.color || "#000000";
  freetextFormatState.fontSize = size;
  freetextFormatState.color = color;
  syncTextFormatControls();
  dispatchEditorStyle();
  if (!quiet) setStatus(`Text style: ${size}px, ${color}`);
}

/* ------------------------------------------------------------------ */
/* Rich text formatting                                               */
/* ------------------------------------------------------------------ */

function toggleFreetextFormat(format) {
  switch (format) {
    case "bold":
      freetextFormatState.bold = !freetextFormatState.bold;
      break;
    case "italic":
      freetextFormatState.italic = !freetextFormatState.italic;
      break;
    case "underline":
      freetextFormatState.underline = !freetextFormatState.underline;
      break;
    case "strikethrough":
      freetextFormatState.strikethrough = !freetextFormatState.strikethrough;
      break;
  }
  applyFreetextFormat();
}

function setFreetextAlignment(alignment) {
  freetextFormatState.alignment = alignment;
  applyFreetextFormat();
}

function applyFreetextSize() {
  const size = Number(el.freetextSize && el.freetextSize.value) || 14;
  freetextFormatState.fontSize = size;
  applyFreetextFormat();
}

function applyFreetextColor() {
  const color = (el.freetextColor && el.freetextColor.value) || "#000000";
  freetextFormatState.color = color;
  applyFreetextFormat();
}

function applyFreetextBackground() {
  const color = (el.freetextBg && el.freetextBg.value) || null;
  freetextFormatState.backgroundColor = color;
  applyFreetextFormat();
}

function clearFreetextBackground() {
  if (el.freetextBg) el.freetextBg.value = "#FFFFCC";
  freetextFormatState.backgroundColor = null;
  applyFreetextFormat();
}

function clearFreetextFormat() {
  freetextFormatState.bold = false;
  freetextFormatState.italic = false;
  freetextFormatState.underline = false;
  freetextFormatState.strikethrough = false;
  freetextFormatState.alignment = "left";
  freetextFormatState.fontSize = 14;
  freetextFormatState.color = "#000000";
  freetextFormatState.backgroundColor = null;
  applyFreetextFormat();
}

function updateFreetextFormatButtons() {
  if (el.fmtBold) el.fmtBold.setAttribute("aria-pressed", String(freetextFormatState.bold));
  if (el.fmtItalic) el.fmtItalic.setAttribute("aria-pressed", String(freetextFormatState.italic));
  if (el.fmtUnderline) el.fmtUnderline.setAttribute("aria-pressed", String(freetextFormatState.underline));
  if (el.fmtStrikethrough) el.fmtStrikethrough.setAttribute("aria-pressed", String(freetextFormatState.strikethrough));
  if (el.fmtAlignLeft) el.fmtAlignLeft.setAttribute("aria-pressed", String(freetextFormatState.alignment === "left"));
  if (el.fmtAlignCenter) el.fmtAlignCenter.setAttribute("aria-pressed", String(freetextFormatState.alignment === "center"));
  if (el.fmtAlignRight) el.fmtAlignRight.setAttribute("aria-pressed", String(freetextFormatState.alignment === "right"));
  if (el.fmtAlignJustify) el.fmtAlignJustify.setAttribute("aria-pressed", String(freetextFormatState.alignment === "justify"));
}

function applyFreetextFormat() {
  applyTextFormatCss();
  syncTextFormatControls();
  dispatchEditorStyle();

  const parts = [];
  if (freetextFormatState.bold) parts.push("Bold");
  if (freetextFormatState.italic) parts.push("Italic");
  if (freetextFormatState.underline) parts.push("Underline");
  if (freetextFormatState.strikethrough) parts.push("Strikethrough");
  if (freetextFormatState.alignment !== "left") parts.push(freetextFormatState.alignment);
  if (freetextFormatState.backgroundColor) parts.push("BG");

  if (parts.length) {
    setStatus(`Format: ${parts.join(", ")} · ${freetextFormatState.fontSize}px · ${freetextFormatState.color}`);
  } else {
    setStatus("Format cleared");
  }
}

function showFreetextFormatToolbar() {
  if (el.groupFreetextFormat) el.groupFreetextFormat.hidden = false;
}

function hideFreetextFormatToolbar() {
  // Formatting stays available while the Editor sidebar is open; the whole
  // section is hidden in View mode by setWorkspaceMode.
}

/** Starts the read-only text-zone detection overlay for the current page. */
async function startTextDetection() {
  if (!state.pdfDoc || !pdfViewer) {
    setStatus("Open a PDF to detect text.");
    return;
  }
  textDetectState.active = true;
  if (el.viewerContainer) el.viewerContainer.classList.add("text-pick-mode");
  applySelectedFont(true);
  applyTextStyle(true);
  setStatus("Edit text: detected text zones are outlined. Click one to replace it.");
  await refreshTextDetection();
}

function stopTextDetection({ silent = false } = {}) {
  const wasActive = textDetectState.active;
  textDetectState.active = false;
  textDetectState.boxes = [];
  textDetectState.selected = null;
  textDetectState.selectedKey = "";
  textDetectState.view = null;
  textDetectState.mode = "detect";
  textDetectState.refreshToken += 1;
  if (el.viewerContainer) el.viewerContainer.classList.remove("text-pick-mode");
  if (el.textZone) {
    el.textZone.hidden = true;
    if (el.textZoneBoxes) el.textZoneBoxes.textContent = "";
  }
  hideTextZoneToolbar();
  if (wasActive && !silent) setStatus("Edit text mode closed");
}

/** Re-reads the current page's text positions and repaints the overlay. */
async function refreshTextDetection() {
  if (!textDetectState.active || !state.pdfDoc || !pdfViewer) return;
  const pageNumber = Number(pdfViewer.currentPageNumber) || 1;
  const pageElement = pageElementFor(pageNumber);
  if (!pageElement || !el.textZone) return;
  const pageView =
    typeof pdfViewer.getPageView === "function"
      ? pdfViewer.getPageView(pageNumber - 1)
      : null;
  if (!pageView || !pageView.viewport) return;

  const viewport = pageView.viewport;
  const token = ++textDetectState.refreshToken;
  let page;
  try {
    page = await state.pdfDoc.getPage(pageNumber);
  } catch (_) {
    return;
  }
  let content;
  try {
    content = await page.getTextContent();
  } catch (_) {
    return;
  }
  if (token !== textDetectState.refreshToken || !textDetectState.active) return;

  const raw = viewport.rawDims || {};
  const scale = Number(viewport.scale) || Number(pdfViewer.currentScale) || 1;
  textDetectState.pageNumber = pageNumber;
  textDetectState.boxes = textBoxesForItems(
    content.items,
    viewport.transform,
    scale
  );
  textDetectState.selected = null;
  textDetectState.selectedKey = "";
  textDetectState.mode = "detect";
  textDetectState.view = {
    pageWidth: raw.pageWidth || viewport.width / scale,
    pageHeight: raw.pageHeight || viewport.height / scale,
    rotation: normalizeRotation(viewport.rotation),
    scale,
  };

  pageElement.appendChild(el.textZone);
  el.textZone.hidden = false;
  hideTextZoneToolbar();
  renderTextZoneBoxes();
  if (!textDetectState.boxes.length) {
    setStatus(
      "No text zones found on this page. Scanned pages need OCR before text can be edited."
    );
  }
}

function renderTextZoneBoxes() {
  const host = el.textZoneBoxes;
  if (!host) return;
  host.textContent = "";
  const fragment = document.createDocumentFragment();
  textDetectState.boxes.forEach((box, index) => {
    const node = document.createElement("div");
    node.className = "text-zone-box";
    node.dataset.index = String(index);
    node.style.left = `${box.left}px`;
    node.style.top = `${box.top}px`;
    node.style.width = `${Math.max(box.width, 2)}px`;
    node.style.height = `${Math.max(box.height, 2)}px`;
    node.title = box.text;
    node.addEventListener("click", (event) => {
      event.stopPropagation();
      selectTextZone(box, index);
    });
    fragment.appendChild(node);
  });
  host.appendChild(fragment);
}

function markSelectedTextZone(index) {
  if (!el.textZoneBoxes) return;
  for (const node of el.textZoneBoxes.children) {
    node.classList.toggle("selected", Number(node.dataset.index) === index);
  }
}

function textLineEditKey(pageNumber, line) {
  const rect = line && line.rect ? line.rect : { left: 0, top: 0, width: 0, height: 0 };
  return [
    Number(pageNumber) || 1,
    Math.round(rect.left),
    Math.round(rect.top),
    Math.round(rect.width),
    Math.round(rect.height),
    String((line && line.text) || ""),
  ].join("|");
}

function editForSelection() {
  if (!textDetectState.selectedKey) return null;
  return textDetectState.edits.get(textDetectState.selectedKey) || null;
}

function selectTextZone(box, index) {
  const line = findTextLineAt(textDetectState.boxes, {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
  });
  if (!line) return;
  textDetectState.selected = line;
  textDetectState.selectedKey = textLineEditKey(textDetectState.pageNumber, line);
  textDetectState.mode = "detect";
  markSelectedTextZone(Number.isInteger(index) ? index : textDetectState.boxes.indexOf(box));
  renderTextZoneToolbar();
  if (editForSelection()) {
    setStatus(
      "This line already has an overlay. Update or remove it; the original text remains underneath."
    );
  } else {
    setStatus(
      "Replace adds an editable text overlay; the original text remains underneath."
    );
  }
}

function renderTextZoneToolbar() {
  const toolbar = el.textZoneToolbar;
  const selected = textDetectState.selected;
  if (!toolbar || !selected) return;
  toolbar.textContent = "";
  const edit = editForSelection();

  const preview = document.createElement("div");
  preview.className = "text-zone-preview";
  preview.textContent = edit ? `${selected.text}  ->  ${edit.text}` : selected.text;
  preview.title = selected.text;

  const actions = document.createElement("div");
  actions.className = "text-zone-actions";

  const replace = document.createElement("button");
  replace.className = "btn-primary";
  replace.type = "button";
  replace.textContent = edit ? "Update" : "Replace";
  replace.addEventListener("click", showReplaceForm);

  const close = document.createElement("button");
  close.className = "btn-secondary text-zone-close";
  close.type = "button";
  close.textContent = "Close";
  close.addEventListener("click", () => applyEditorMode("select"));

  actions.append(replace);
  if (edit) {
    const remove = document.createElement("button");
    remove.className = "btn-secondary";
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      void removeTextOverlayForSelection();
    });
    actions.append(remove);
  }
  actions.append(close);
  toolbar.append(preview, actions);
  toolbar.hidden = false;
  positionTextZoneToolbar();
}

function showReplaceForm() {
  const toolbar = el.textZoneToolbar;
  const selected = textDetectState.selected;
  if (!toolbar || !selected) return;
  const edit = editForSelection();
  textDetectState.mode = "replace";
  toolbar.textContent = "";

  const original = document.createElement("div");
  original.className = "replace-original";
  original.textContent = edit ? `${selected.text} -> ${edit.text}` : selected.text;

  const label = document.createElement("label");
  label.className = "replace-label";
  label.htmlFor = "replace-input";
  label.textContent = edit ? "Updated text" : "Replacement text";

  const input = document.createElement("textarea");
  input.id = "replace-input";
  input.value = edit ? edit.text : selected.text;
  input.spellcheck = false;
  input.setAttribute("aria-label", "Replacement text");
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      confirmTextOverlay();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      textDetectState.mode = "detect";
      renderTextZoneToolbar();
    }
  });

  const actions = document.createElement("div");
  actions.className = "text-zone-actions";

  const place = document.createElement("button");
  place.className = "btn-primary";
  place.type = "button";
  place.textContent = edit ? "Update overlay" : "Place overlay";
  place.addEventListener("click", confirmTextOverlay);

  const cancel = document.createElement("button");
  cancel.className = "btn-secondary";
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => {
    textDetectState.mode = "detect";
    renderTextZoneToolbar();
  });

  actions.append(place);
  if (edit) {
    const remove = document.createElement("button");
    remove.className = "btn-secondary";
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      void removeTextOverlayForSelection();
    });
    actions.append(remove);
  }
  actions.append(cancel);
  toolbar.append(original, label, input, actions);
  toolbar.hidden = false;
  positionTextZoneToolbar();
  input.focus();
  input.select();
}

function positionTextZoneToolbar() {
  const toolbar = el.textZoneToolbar;
  const selected = textDetectState.selected;
  if (!toolbar || !selected) return;
  const host = el.textZone;
  const bounds = host
    ? { width: host.clientWidth, height: host.clientHeight }
    : { width: 0, height: 0 };
  const rect = selected.rect;
  const width = toolbar.offsetWidth || 240;
  const height = toolbar.offsetHeight || 64;
  let left = rect.left + rect.width / 2;
  left = Math.min(Math.max(left, width / 2 + 6), Math.max(width / 2 + 6, bounds.width - width / 2 - 6));
  let top = rect.top + rect.height + 8;
  if (bounds.height && top + height > bounds.height - 6) {
    top = Math.max(6, rect.top - height - 8);
  }
  toolbar.style.left = `${left}px`;
  toolbar.style.top = `${top}px`;
}

/** Resolves once pdf.js has switched the annotation editor mode. */
function switchAnnotationEditorMode(mode) {
  return new Promise((resolve, reject) => {
    if (!pdfViewer) {
      reject(new Error("The viewer is not ready."));
      return;
    }
    let settled = false;
    let timer = null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (eventBus && typeof eventBus.off === "function") {
        eventBus.off("annotationeditormodechanged", onChange);
      }
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onChange = (data) => {
      if (!data || data.mode === mode) finish();
    };
    try {
      if (pdfViewer.annotationEditorMode === mode) {
        finish();
        return;
      }
    } catch (_) {
      /* the getter throws before a document is attached */
    }
    if (eventBus && typeof eventBus.on === "function") {
      eventBus.on("annotationeditormodechanged", onChange);
    }
    // Never leave the UI waiting forever if a viewer build skips the event.
    timer = setTimeout(
      () => finish(new Error("Timed out switching the text editor mode.")),
      4000
    );
    try {
      pdfViewer.annotationEditorMode = { mode };
    } catch (error) {
      finish(error);
    }
  });
}

function styleTextOverlayEditor(editor) {
  if (!editor) return;
  if (editor.editorDiv) applyEditorInlineStyle(editor.editorDiv);
  if (editor.div && editor.div.style) {
    editor.div.style.textAlign = freetextFormatState.alignment || "left";
  }
}

/**
 * Commits a pdf.js freeText annotation at `box` (display pixels). The PDF text
 * is never rewritten: the annotation sits on top of the original glyphs.
 */
async function insertTextOverlay({ pageNumber, box, text, fontSize, color }) {
  const view = textDetectState.view;
  if (!view) throw new Error("The page view is unavailable.");
  if (!text) throw new Error("The replacement text is empty.");
  const ui =
    editorUIManager ||
    (pdfViewer._layerProperties && pdfViewer._layerProperties.annotationEditorUIManager);
  if (!ui || typeof ui.getLayer !== "function") {
    throw new Error("The text editor layer is not ready. Reopen Editor mode and try again.");
  }

  const offset = layerOffsetForBox(box, view);
  await switchAnnotationEditorMode(AnnotationEditorType.FREETEXT);

  let editor = null;
  let failure = null;
  try {
    const layer = ui.getLayer(pageNumber - 1) || ui.currentLayer;
    if (!layer || typeof layer.createAndAddNewEditor !== "function") {
      throw new Error("The page editor layer is missing. Scroll the page into view.");
    }
    editor = layer.createAndAddNewEditor(
      { offsetX: offset.x, offsetY: offset.y },
      false,
      { fontSize, color }
    );
    if (!editor) throw new Error("The text editor could not be created.");
    if (typeof editor.enableEditMode === "function") editor.enableEditMode();
    if (editor.editorDiv) editor.editorDiv.textContent = text;
    styleTextOverlayEditor(editor);
    if (typeof editor.commit === "function") editor.commit();
  } catch (error) {
    failure = error;
  }

  try {
    await switchAnnotationEditorMode(AnnotationEditorType.NONE);
  } catch (_) {
    /* restoring view mode is best-effort */
  }
  if (failure) throw failure;
  return editor;
}

/** Updates an existing freeText overlay in place so a line can be edited again. */
async function updateTextOverlay(edit, { text, fontSize, color }) {
  if (!edit || !edit.editor) {
    throw new Error("The existing text overlay is no longer available. Reload the page.");
  }
  const editor = edit.editor;
  await switchAnnotationEditorMode(AnnotationEditorType.FREETEXT);
  let failure = null;
  try {
    if (typeof editor.enableEditMode === "function") editor.enableEditMode();
    if (editor.editorDiv) editor.editorDiv.textContent = text;
    styleTextOverlayEditor(editor);
    if (typeof editor.updateParams === "function") {
      if (Number.isFinite(fontSize)) editor.updateParams(11, fontSize);
      if (color) editor.updateParams(12, color);
    }
    if (typeof editor.commit === "function") editor.commit();
  } catch (error) {
    failure = error;
  }
  try {
    await switchAnnotationEditorMode(AnnotationEditorType.NONE);
  } catch (_) {
    /* restoring view mode is best-effort */
  }
  if (failure) throw failure;
  edit.text = text;
  edit.fontSize = fontSize;
  edit.color = color;
}

/** Removes a previously created overlay from the PDF annotation storage. */
async function removeTextOverlay(edit) {
  if (!edit || !edit.editor) return;
  const editor = edit.editor;
  await switchAnnotationEditorMode(AnnotationEditorType.FREETEXT);
  let failure = null;
  try {
    if (typeof editor.remove === "function") {
      editor.remove();
    } else {
      if (typeof editor.enableEditMode === "function") editor.enableEditMode();
      if (editor.editorDiv) editor.editorDiv.textContent = "";
      if (typeof editor.commit === "function") editor.commit();
    }
  } catch (error) {
    failure = error;
  }
  try {
    await switchAnnotationEditorMode(AnnotationEditorType.NONE);
  } catch (_) {
    /* restoring view mode is best-effort */
  }
  if (failure) throw failure;
  edit.editor = null;
}

async function removeTextOverlayForSelection() {
  const key = textDetectState.selectedKey;
  const edit = editForSelection();
  if (!edit) return;
  showBusy("Removing text overlay…");
  try {
    await removeTextOverlay(edit);
    textDetectState.edits.delete(key);
    if (textDetectState.selectedKey === key) textDetectState.selectedKey = "";
    markDirty(true);
    textDetectState.mode = "detect";
    hideTextZoneToolbar();
    setStatus("Text overlay removed.");
    toast("Text overlay removed.");
    refreshTextDetection().catch(() => {});
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not remove the text overlay: ${message}`);
    toast(`Could not remove text overlay: ${message}`);
  } finally {
    hideBusy();
  }
}

async function confirmTextOverlay() {
  const selected = textDetectState.selected;
  if (!selected) return;
  const input = document.getElementById("replace-input");
  const text = input ? input.value.trim() : "";
  if (!text) {
    toast("Type replacement text, or Cancel.");
    if (input) input.focus();
    return;
  }
  const existing = editForSelection();
  // A freeText editor is anchored on its text baseline, so the detected line
  // bottom (baseline) is the offset, and the line height becomes the default
  // font size so the replacement matches what it covers.
  const view = textDetectState.view;
  const scale = view && view.scale > 0 ? view.scale : 1;
  const detected = Math.round((selected.rect.height || 0) / scale);
  const fontSize = Math.min(72, Math.max(6, detected || Number(el.textSize && el.textSize.value) || 14));
  const color = (el.textColor && el.textColor.value) || "#000000";
  const anchor = {
    left: selected.rect.left,
    top: selected.rect.top + selected.rect.height,
    width: selected.rect.width,
    height: selected.rect.height,
  };
  freetextFormatState.fontSize = fontSize;
  freetextFormatState.color = color;
  syncTextFormatControls();
  dispatchEditorStyle();
  const pageNumber = textDetectState.pageNumber;
  const key = textLineEditKey(pageNumber, selected);
  showBusy(existing ? "Updating text overlay…" : "Adding text overlay…");
  try {
    if (existing) {
      await updateTextOverlay(existing, { text, fontSize, color });
      markDirty(true);
      textDetectState.mode = "detect";
      hideTextZoneToolbar();
      const count = Array.from(textDetectState.edits.values()).filter(
        (edit) => edit.pageNumber === pageNumber
      ).length;
      setStatus(
        `Text overlay updated over the original (original text remains underneath). ${count} edit(s) on this page.`
      );
      toast("Text overlay updated. The original text is still underneath.");
    } else {
      const editor = await insertTextOverlay({
        pageNumber,
        box: anchor,
        text,
        fontSize,
        color,
      });
      textDetectState.edits.set(key, {
        key,
        pageNumber,
        rect: { ...selected.rect },
        originalText: selected.text,
        text,
        fontSize,
        color,
        editor,
      });
      markDirty(true);
      textDetectState.mode = "detect";
      hideTextZoneToolbar();
      const count = Array.from(textDetectState.edits.values()).filter(
        (edit) => edit.pageNumber === pageNumber
      ).length;
      setStatus(
        `Text overlay added over the original (original text remains underneath). ${count} edit(s) on this page.`
      );
      toast("Text overlay added. The original text is still underneath.");
    }
    refreshTextDetection().catch(() => {});
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    const action = existing ? "update" : "add";
    setStatus(`Could not ${action} the text overlay: ${message}`);
    toast(`Could not ${action} text overlay: ${message}`);
  } finally {
    hideBusy();
  }
}

/* ------------------------------------------------------------------ */
/* Shape, Link, and Redact tools                                      */
/* ------------------------------------------------------------------ */

// State for shape/link/redact drawing
const drawToolState = {
  active: false,
  tool: null, // 'shape' | 'link' | 'redact'
  startPoint: null,
  currentPoint: null,
  pageElement: null,
  pageNumber: null,
  view: null,
  previewElement: null,
  shapeType: "rectangle", // 'rectangle' | 'ellipse' | 'line' | 'arrow'
};

function startShapeTool() {
  if (!state.pdfDoc || !isEditorMode()) return;
  drawToolState.active = true;
  drawToolState.tool = "shape";
  drawToolState.shapeType = "rectangle";
  setShapeCursor();
}

function startLinkTool() {
  if (!state.pdfDoc || !isEditorMode()) return;
  drawToolState.active = true;
  drawToolState.tool = "link";
  setShapeCursor();
}

function startRedactTool() {
  if (!state.pdfDoc || !isEditorMode()) return;
  drawToolState.active = true;
  drawToolState.tool = "redact";
  setShapeCursor();
}

function setShapeCursor() {
  if (el.viewerContainer) {
    el.viewerContainer.style.cursor = "crosshair";
  }
}

function clearShapeCursor() {
  if (el.viewerContainer) {
    el.viewerContainer.style.cursor = "";
  }
}

function cancelDrawTool() {
  drawToolState.active = false;
  drawToolState.tool = null;
  drawToolState.startPoint = null;
  drawToolState.currentPoint = null;
  drawToolState.pageElement = null;
  drawToolState.pageNumber = null;
  drawToolState.view = null;
  removeDrawPreview();
  clearShapeCursor();
  setActiveTool("select");
  setStatus("Draw tool cancelled");
}

function removeDrawPreview() {
  if (drawToolState.previewElement && drawToolState.previewElement.parentNode) {
    drawToolState.previewElement.parentNode.removeChild(drawToolState.previewElement);
  }
  drawToolState.previewElement = null;
}

// Handle mouse events for drawing tools
function handleDrawToolMouseDown(event) {
  if (!drawToolState.active || !state.pdfDoc) return;
  const target = event.target;
  const pageElement = target && target.closest ? target.closest(".page") : null;
  if (!pageElement) return;

  const pageNumber = Number(pageElement.dataset.pageNumber) || 1;
  const rect = pageElement.getBoundingClientRect();

  drawToolState.pageElement = pageElement;
  drawToolState.pageNumber = pageNumber;
  drawToolState.startPoint = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
  drawToolState.currentPoint = { ...drawToolState.startPoint };

  // Get page view info
  const scale = pdfViewer ? pdfViewer.currentScale : 1;
  drawToolState.view = {
    pageWidth: pageElement.clientWidth / scale,
    pageHeight: pageElement.clientHeight / scale,
    scale,
    rotation: 0,
  };

  // Add preview element
  createDrawPreview(pageElement);

  event.preventDefault();
  event.stopPropagation();
}

function handleDrawToolMouseMove(event) {
  if (!drawToolState.active || !drawToolState.startPoint) return;
  const pageElement = drawToolState.pageElement;
  if (!pageElement) return;

  const rect = pageElement.getBoundingClientRect();
  drawToolState.currentPoint = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };

  updateDrawPreview();
}

function handleDrawToolMouseUp(event) {
  if (!drawToolState.active || !drawToolState.startPoint) return;

  const start = drawToolState.startPoint;
  const end = drawToolState.currentPoint;

  // Minimum size check
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  if (dx < 5 && dy < 5) {
    cancelDrawTool();
    return;
  }

  // Convert to PDF coordinates
  const view = drawToolState.view;
  const pageNumber = drawToolState.pageNumber;

  const startPdf = viewportToPagePoint(start, view);
  const endPdf = viewportToPagePoint(end, view);

  const x = Math.min(startPdf.x, endPdf.x);
  const y = Math.min(startPdf.y, endPdf.y);
  const width = Math.abs(endPdf.x - startPdf.x);
  const height = Math.abs(endPdf.y - startPdf.y);

  // Apply the tool
  applyDrawTool(pageNumber, { x, y, width, height });

  cancelDrawTool();
}

function createDrawPreview(pageElement) {
  const preview = document.createElement("div");
  preview.className = "draw-preview";
  preview.style.position = "absolute";
  preview.style.pointerEvents = "none";
  preview.style.border = "2px dashed var(--pf-primary-accent)";
  preview.style.background = "rgba(90, 73, 88, 0.1)";
  preview.style.zIndex = "1000";
  pageElement.appendChild(preview);
  drawToolState.previewElement = preview;
}

function updateDrawPreview() {
  if (!drawToolState.previewElement || !drawToolState.startPoint || !drawToolState.currentPoint) return;

  const start = drawToolState.startPoint;
  const end = drawToolState.currentPoint;

  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);

  drawToolState.previewElement.style.left = `${left}px`;
  drawToolState.previewElement.style.top = `${top}px`;
  drawToolState.previewElement.style.width = `${width}px`;
  drawToolState.previewElement.style.height = `${height}px`;
}

async function applyDrawTool(pageNumber, rect) {
  if (!state.pdfDoc) return;

  // cancelDrawTool() runs right after this call, so capture the tool now:
  // reading it after an await would always see null.
  const tool = drawToolState.tool;
  const shapeType = drawToolState.shapeType;
  if (!tool) return;

  let url = null;
  if (tool === "link") {
    url = prompt("Enter URL for the link:", "https://");
    if (!url) {
      toast("Link creation cancelled");
      return;
    }
  }

  const label =
    tool === "shape"
      ? "Adding shape"
      : tool === "link"
        ? "Adding link"
        : "Applying redaction";
  await applyStructuralOp(
    label,
    async (bytes) => {
      switch (tool) {
        case "shape":
          return addShapeAnnotation(bytes, pageNumber - 1, shapeType, rect, {
            borderColor: (el.textColor && el.textColor.value) || "#000000",
            borderWidth: 2,
            opacity: 1,
          });
        case "link":
          return addLinkAnnotation(bytes, pageNumber - 1, rect, url, null, {
            borderColor: "0000FF",
            borderWidth: 1,
          });
        case "redact":
          return applyRedaction(bytes, pageNumber - 1, [rect], { color: "000000" });
        default:
          return null;
      }
    },
    {
      page: pdfViewer ? pdfViewer.currentPageNumber : 1,
      doneMessage: `${label} applied`,
    }
  );
}

/* ------------------------------------------------------------------ */
/* In-app updates                                                     */
/* ------------------------------------------------------------------ */

const UPDATE_TITLES = {
  idle: "Software update",
  disabled: "Updates unavailable",
  checking: "Checking for updates",
  available: "Update available",
  downloading: "Downloading update",
  downloaded: "Ready to install",
  "up-to-date": "PuthiBook is up to date",
  error: "Update error",
};

function openUpdatePanel() {
  updatePanelState.panelOpen = true;
  updatePanelState.dismissed = false;
  if (el.updatePanel) el.updatePanel.classList.add("open");
  if (el.btnUpdate) el.btnUpdate.setAttribute("aria-expanded", "true");
}

function closeUpdatePanel({ dismissed = true } = {}) {
  updatePanelState.panelOpen = false;
  updatePanelState.dismissed = dismissed;
  if (el.updatePanel) el.updatePanel.classList.remove("open");
  if (el.btnUpdate) el.btnUpdate.setAttribute("aria-expanded", "false");
}

function updateActionFor(status) {
  switch (status) {
    case "available":
      return { label: "Download update", disabled: false };
    case "downloading":
      return { label: "Downloading…", disabled: true };
    case "downloaded":
      return { label: "Restart & install", disabled: false };
    case "checking":
      return { label: "Checking…", disabled: true };
    case "error":
      return { label: "Retry", disabled: false };
    case "disabled":
      return { label: "Close", disabled: false };
    default:
      return { label: "Check now", disabled: false };
  }
}

function renderUpdateState(next) {
  if (!next || typeof next !== "object") return;
  const previousStatus = updatePanelState.status;
  updatePanelState.status = next.status || "idle";
  updatePanelState.percent = Number(next.percent) || 0;
  updatePanelState.currentVersion = next.currentVersion || updatePanelState.currentVersion;

  if (el.updateVersion && updatePanelState.currentVersion) {
    el.updateVersion.textContent = `v${updatePanelState.currentVersion}`;
  }
  if (el.updateDot) {
    el.updateDot.hidden = !["available", "downloaded"].includes(updatePanelState.status);
  }
  if (el.updateTitle) {
    el.updateTitle.textContent = UPDATE_TITLES[updatePanelState.status] || "Software update";
  }
  if (el.updateMessage) {
    el.updateMessage.textContent =
      next.message || "Ready to check for updates.";
  }
  if (el.updateError) {
    const showError = updatePanelState.status === "error" && next.error;
    el.updateError.hidden = !showError;
    el.updateError.textContent = showError ? next.error : "";
  }

  const showProgress = ["downloading", "downloaded"].includes(updatePanelState.status);
  if (el.updateProgress) el.updateProgress.hidden = !showProgress;
  if (showProgress) {
    const percent = updatePanelState.status === "downloaded" ? 100 : updatePanelState.percent;
    if (el.updateFill) {
      el.updateFill.classList.toggle("indeterminate", percent <= 0);
      el.updateFill.style.width = `${Math.min(Math.max(percent, 0), 100)}%`;
    }
    if (el.updatePercent) {
      el.updatePercent.textContent = `${Math.round(percent)}%`;
    }
  }

  const action = updateActionFor(updatePanelState.status);
  if (el.updateAction) {
    el.updateAction.textContent = action.label;
    el.updateAction.disabled = action.disabled;
  }

  // Auto-open for states the user must react to, but never re-open after a
  // deliberate dismissal.
  const autoShow = ["available", "downloading", "downloaded", "error", "checking"];
  if (
    autoShow.includes(updatePanelState.status) ||
    updatePanelState.panelOpen ||
    (updatePanelState.status !== previousStatus && updatePanelState.panelOpen)
  ) {
    if (!updatePanelState.dismissed || updatePanelState.panelOpen) openUpdatePanel();
  }

  if (updatePanelState.status === "up-to-date" && updatePanelState.panelOpen) {
    // Let the "you are up to date" confirmation fade out on its own.
    clearTimeout(updatePanelState.hideTimer);
    updatePanelState.hideTimer = setTimeout(() => {
      if (updatePanelState.status === "up-to-date") closeUpdatePanel({ dismissed: false });
    }, 6500);
  }
}

async function checkForUpdates() {
  const api = window.puthibookApi;
  if (!api || !api.checkForUpdates) {
    toast("Updates are not available in this build.");
    return;
  }
  openUpdatePanel();
  try {
    const state = await api.checkForUpdates();
    renderUpdateState(state);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    renderUpdateState({
      status: "error",
      message: "Could not check for updates.",
      error: message,
      currentVersion: updatePanelState.currentVersion,
    });
  }
}

async function handleUpdateAction() {
  const api = window.puthibookApi;
  if (!api) return;
  const status = updatePanelState.status;
  try {
    if (status === "available") {
      renderUpdateState({
        status: "downloading",
        percent: 0,
        message: "Starting download…",
        currentVersion: updatePanelState.currentVersion,
      });
      renderUpdateState(await api.downloadUpdate());
    } else if (status === "downloaded") {
      if (el.updateAction) el.updateAction.disabled = true;
      if (el.updateMessage) {
        el.updateMessage.textContent = "Restarting PuthiBook to install the update…";
      }
      renderUpdateState(await api.installUpdate());
    } else if (status === "disabled") {
      closeUpdatePanel();
    } else {
      await checkForUpdates();
    }
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    renderUpdateState({
      status: "error",
      message: "The update action failed.",
      error: message,
      currentVersion: updatePanelState.currentVersion,
    });
  }
}

async function initUpdater() {
  const api = window.puthibookApi;
  if (!api || !api.getUpdateStatus) return;
  if (api.onUpdateEvent) api.onUpdateEvent((state) => renderUpdateState(state));
  try {
    renderUpdateState(await api.getUpdateStatus());
  } catch (err) {
    console.warn("Could not read the update status:", err);
  }
}

/* ------------------------------------------------------------------ */
/* UI wiring                                                          */
/* ------------------------------------------------------------------ */

/*
 * The left sidebar has one open/closed state, stored as the `sidebar-open`
 * class on #app:
 * - Wide windows: the sidebar is a column; the CSS hides the column while
 *   the class is absent, so the viewer takes the full width.
 * - Narrow windows: the sidebar is a drawer that slides in only with the
 *   class, behind a scrim.
 */
const SIDEBAR_OPEN_KEY = "pm-sidebar-open";

function isWideViewport() {
  return Boolean(window.matchMedia && window.matchMedia("(min-width: 981px)").matches);
}

function readStoredSidebarOpen() {
  try {
    const saved = localStorage.getItem(SIDEBAR_OPEN_KEY);
    if (saved !== null) return saved !== "0";
  } catch (_) {
    /* Storage can be blocked; the sidebar then follows the viewport. */
  }
  return null;
}

function applySidebarOpen(open) {
  const app = $("app");
  if (app) app.classList.toggle("sidebar-open", open);
  if (el.btnSidebar) {
    el.btnSidebar.setAttribute("aria-expanded", String(open));
    el.btnSidebar.setAttribute(
      "aria-label",
      open ? "Hide sidebar" : "Show sidebar"
    );
  }
  try {
    localStorage.setItem(SIDEBAR_OPEN_KEY, open ? "1" : "0");
  } catch (_) {
    /* Storage can be blocked; the toggle still works for this session. */
  }
}

function initSidebarVisibility() {
  const stored = readStoredSidebarOpen();
  applySidebarOpen(stored !== null ? stored : isWideViewport());
}

function toggleSidebar() {
  const app = $("app");
  if (!app) return;
  applySidebarOpen(!app.classList.contains("sidebar-open"));
}

function closeSidebar() {
  applySidebarOpen(false);
}

function togglePagesMenu(force) {
  if (!el.pagesMenu || !el.btnPages) return;
  const open =
    force === undefined ? !el.pagesMenu.classList.contains("open") : Boolean(force);
  el.pagesMenu.classList.toggle("open", open);
  el.btnPages.setAttribute("aria-expanded", String(open));
}

/* ------------------------------------------------------------------ */
/* Page thumbnail sidebar                                             */
/* ------------------------------------------------------------------ */

function toggleThumbnailSidebar() {
  if (!el.pageThumbnailSidebar || !el.btnThumbnails) return;
  thumbnailState.isOpen = !thumbnailState.isOpen;
  el.pageThumbnailSidebar.hidden = !thumbnailState.isOpen;
  el.btnThumbnails.classList.toggle("active", thumbnailState.isOpen);
  el.btnThumbnails.setAttribute("aria-expanded", String(thumbnailState.isOpen));
  el.btnThumbnails.setAttribute(
    "aria-label",
    thumbnailState.isOpen ? "Hide page thumbnails" : "Show page thumbnails"
  );

  if (thumbnailState.isOpen && state.pdfDoc && !thumbnailState.thumbnailsRendered) {
    renderPageThumbnails();
  }
}

function closeThumbnailSidebar() {
  if (!el.pageThumbnailSidebar || !el.btnThumbnails) return;
  thumbnailState.isOpen = false;
  el.pageThumbnailSidebar.hidden = true;
  el.btnThumbnails.classList.remove("active");
  el.btnThumbnails.setAttribute("aria-expanded", "false");
  el.btnThumbnails.setAttribute("aria-label", "Show page thumbnails");
}

async function renderPageThumbnails() {
  if (!state.pdfDoc || !el.thumbnailList) return;
  if (!isEditorMode()) {
    toast("Switch to Editor mode to reorder pages.");
    return;
  }

  showBusy("Rendering thumbnails…");
  try {
    const pageCount = state.pdfDoc.numPages;
    el.thumbnailList.innerHTML = "";

    // Store original order
    thumbnailState.originalOrder = Array.from({ length: pageCount }, (_, i) => i);
    thumbnailState.currentOrder = [...thumbnailState.originalOrder];

    // Render thumbnails in parallel (with concurrency limit)
    const concurrency = 3;
    for (let i = 0; i < pageCount; i += concurrency) {
      const batch = [];
      for (let j = 0; j < concurrency && i + j < pageCount; j++) {
        const pageNum = i + j + 1;
        batch.push(renderSingleThumbnail(pageNum));
      }
      await Promise.all(batch);
    }

    // Enable/disable buttons based on whether order changed
    updateReorderButtons();
    thumbnailState.thumbnailsRendered = true;
  } catch (err) {
    console.error("Failed to render thumbnails:", err);
    toast("Failed to render thumbnails");
  } finally {
    hideBusy();
  }
}

async function renderSingleThumbnail(pageNumber) {
  if (!state.pdfDoc || !el.thumbnailList) return;

  try {
    const page = await state.pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 0.3 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.className = "thumbnail-canvas";
    canvas.dataset.pageNumber = String(pageNumber);

    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: context, viewport }).promise;

    const item = document.createElement("div");
    item.className = "thumbnail-item";
    item.draggable = true;
    item.dataset.pageNumber = String(pageNumber);
    item.dataset.originalIndex = String(pageNumber - 1);

    const label = document.createElement("div");
    label.className = "thumbnail-label";
    label.innerHTML = `<span>Page</span><span class="thumbnail-page-num">${pageNumber}</span>`;

    const dragHandle = document.createElement("button");
    dragHandle.className = "thumbnail-drag-handle";
    dragHandle.type = "button";
    dragHandle.setAttribute("aria-label", "Drag to reorder");
    dragHandle.innerHTML = "<svg class=\"ico\" aria-hidden=\"true\" focusable=\"false\"><use href=\"#pf-menu\"></use></svg>";

    item.appendChild(canvas);
    item.appendChild(label);
    item.appendChild(dragHandle);
    el.thumbnailList.appendChild(item);

    // Drag events
    item.addEventListener("dragstart", handleThumbnailDragStart);
    item.addEventListener("dragend", handleThumbnailDragEnd);
    item.addEventListener("dragover", handleThumbnailDragOver);
    item.addEventListener("dragleave", handleThumbnailDragLeave);
    item.addEventListener("drop", handleThumbnailDrop);
    item.addEventListener("click", () => navigateToPage(pageNumber));
  } catch (err) {
    console.error(`Failed to render thumbnail for page ${pageNumber}:`, err);
  }
}

function handleThumbnailDragStart(event) {
  const item = event.target.closest(".thumbnail-item");
  if (!item) return;
  const index = Array.from(el.thumbnailList.children).indexOf(item);
  thumbnailState.dragSourceIndex = index;
  item.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", String(index));
}

function handleThumbnailDragEnd(event) {
  const item = event.target.closest(".thumbnail-item");
  if (item) item.classList.remove("dragging");
  // Clear all drop targets
  for (const child of el.thumbnailList.children) {
    child.classList.remove("drop-target");
  }
  thumbnailState.dragSourceIndex = null;
  thumbnailState.dragOverIndex = null;
}

function handleThumbnailDragOver(event) {
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  const item = event.target.closest(".thumbnail-item");
  if (!item || item === event.target.closest(".dragging")) return;
  const index = Array.from(el.thumbnailList.children).indexOf(item);
  thumbnailState.dragOverIndex = index;
  // Highlight drop target
  for (const child of el.thumbnailList.children) {
    child.classList.toggle("drop-target", child === item);
  }
}

function handleThumbnailDragLeave(event) {
  const item = event.target.closest(".thumbnail-item");
  if (item && !item.contains(event.relatedTarget)) {
    item.classList.remove("drop-target");
  }
}

function handleThumbnailDrop(event) {
  event.preventDefault();
  const targetItem = event.target.closest(".thumbnail-item");
  if (!targetItem) return;
  const targetIndex = Array.from(el.thumbnailList.children).indexOf(targetItem);
  const sourceIndex = thumbnailState.dragSourceIndex;

  if (sourceIndex === null || sourceIndex === targetIndex) return;

  // Move in currentOrder array
  const [moved] = thumbnailState.currentOrder.splice(sourceIndex, 1);
  thumbnailState.currentOrder.splice(targetIndex, 0, moved);

  // Re-render the list to reflect new order
  reorderThumbnailElements();

  updateReorderButtons();
}

function reorderThumbnailElements() {
  if (!el.thumbnailList) return;
  const items = Array.from(el.thumbnailList.children);
  const fragment = document.createDocumentFragment();

  for (const newIndex of thumbnailState.currentOrder) {
    const item = items[newIndex];
    if (item) {
      item.dataset.originalIndex = String(newIndex);
      fragment.appendChild(item);
    }
  }
  el.thumbnailList.innerHTML = "";
  el.thumbnailList.appendChild(fragment);

  // Re-attach event listeners (they're on the elements, so they move with them)
}

function updateReorderButtons() {
  const hasChanges = !arraysEqual(thumbnailState.currentOrder, thumbnailState.originalOrder);
  if (el.btnApplyReorder) el.btnApplyReorder.disabled = !hasChanges;
  if (el.btnResetReorder) el.btnResetReorder.disabled = !hasChanges;
}

function arraysEqual(a, b) {
  return a.length === b.length && a.every((val, i) => val === b[i]);
}

function navigateToPage(pageNumber) {
  if (!pdfViewer || !state.pdfDoc) return;
  pdfViewer.currentPageNumber = pageNumber;
}

async function applyPageReorder() {
  if (!state.pdfDoc) return;
  if (arraysEqual(thumbnailState.currentOrder, thumbnailState.originalOrder)) {
    toast("No changes to apply");
    return;
  }

  const ok = await applyStructuralOp(
    "Reordering pages",
    (bytes) => reorderPages(bytes, thumbnailState.currentOrder),
    {
      page: pdfViewer ? pdfViewer.currentPageNumber : 1,
      doneMessage: "Pages reordered",
    }
  );
  if (!ok) return;
  // Reset thumbnail state
  thumbnailState.originalOrder = [...thumbnailState.currentOrder];
  updateReorderButtons();
  // Re-render thumbnails to reflect new page numbers
  thumbnailState.thumbnailsRendered = false;
  renderPageThumbnails();
}

function resetPageReorder() {
  thumbnailState.currentOrder = [...thumbnailState.originalOrder];
  reorderThumbnailElements();
  updateReorderButtons();
  toast("Page order reset");
}

function on(id, eventName, handler) {
  const node = $(id);
  if (node) node.addEventListener(eventName, handler);
  return node;
}

function bindUi() {
  el.viewerContainer = $("viewerContainer");  el.emptyState = $("empty-state");
  el.filePicker = $("file-picker");
  el.imagePicker = $("image-picker");
  el.fileName = $("file-name");
  el.pageCurrent = $("page-current");
  el.pageTotal = $("page-total");
  el.pageIndicator = $("page-indicator");
  el.pageInput = $("page-input");
  el.zoomLabel = $("zoom-label");
  el.zoomSelect = $("zoom-select");
  el.statusText = $("status-text");
  el.searchInput = $("search-input");
  el.searchCount = $("search-count");
  el.fontSelect = $("font-select");
  el.loading = $("loading");
  el.loadingText = $("loading-text");
  el.toast = $("toast");
  el.btnUpdate = $("btn-update");
  el.updateVersion = $("update-version");
  el.updateDot = $("update-dot");
  el.updatePanel = $("update-panel");
  el.updateTitle = $("update-title");
  el.updateMessage = $("update-message");
  el.updateProgress = $("update-progress");
  el.updateFill = $("update-fill");
  el.updatePercent = $("update-percent");
  el.updateError = $("update-error");
  el.updateAction = $("update-action");
  el.updateLater = $("update-later");
  el.updateClose = $("update-close");
  el.btnTheme = $("btn-theme");

  el.btnOpen = $("btn-open");
  el.btnSave = $("btn-save");
  el.undo = $("btn-undo");
  el.redo = $("btn-redo");
  el.btnPrint = $("btn-print");
  el.btnSetBackground = $("btn-set-background");
  el.btnCrop = $("btn-crop");
  el.btnCloseDoc = $("btn-close-doc");
  el.btnPrev = $("btn-prev");
  el.btnNext = $("btn-next");
  el.btnZoomIn = $("btn-zoom-in");
  el.btnZoomOut = $("btn-zoom-out");
  el.btnFit = $("btn-fit");
  el.btnOpenEmpty = $("btn-open-empty");
  el.btnSampleEmpty = $("btn-sample-empty");
  el.navOpen = $("nav-open");
  el.navSample = $("nav-sample");
  el.btnSidebar = $("btn-sidebar");
  el.sidebarScrim = $("sidebar-scrim");
  el.btnPages = $("btn-pages");
  el.pagesMenu = $("pages-menu");

  el.menuMerge = $("menu-merge");
  el.menuInsert = $("menu-insert");
  el.menuReplace = $("menu-replace");
  el.menuDelete = $("menu-delete");
  el.menuRotate = $("menu-rotate");
  el.menuMetadata = $("menu-metadata");
  el.menuExportImage = $("menu-export-image");
  el.menuExportAll = $("menu-export-all");
  el.menuAddImage = $("menu-add-image");
  el.menuImagesToPdf = $("menu-images-to-pdf");

  el.sideMerge = $("side-merge");
  el.sideInsert = $("side-insert");
  el.sideReplace = $("side-replace");
  el.sideDelete = $("side-delete");
  el.sideExport = $("side-export");
  el.sideImage = $("side-image");
  el.sideImages = $("side-images");
  el.sideShell = $("side-shell");
  el.sideShellLabel = $("side-shell-label");

  el.toolSelect = $("tool-select");
  el.toolText = $("tool-text");
  el.toolEditText = $("tool-edittext");
  el.toolDraw = $("tool-draw");
  el.toolHighlight = $("tool-highlight");
  el.toolUnderline = $("tool-underline");
  el.toolStrikeout = $("tool-strikeout");
  el.toolShape = $("tool-shape");
  el.toolLink = $("tool-link");
  el.toolRedact = $("tool-redact");
  el.toolFreetext = $("tool-freetext");
  el.toolImage = $("tool-image");
  el.toolImageDirect = $("tool-image-direct");
  el.toolSign = $("tool-sign");
  el.toolBookmark = $("tool-bookmark");
  el.toolAttach = $("tool-attach");
  el.toolExport = $("tool-export");
  el.btnSearchPrev = $("btn-search-prev");
  el.btnSearchNext = $("btn-search-next");
  el.btnModeToggle = $("btn-mode-toggle");
  el.btnModeToggleLabel = $("btn-mode-toggle-label");
  el.modeIndicator = $("mode-indicator");
  el.groupEditorTools = $("group-editor-tools");
  el.groupFont = $("group-font");
  el.editorSidebar = $("editor-sidebar");
  el.editorActiveTool = $("editor-active-tool");
  el.textSize = $("text-size");
  el.textSizeValue = $("text-size-value");
  el.textColor = $("text-color");

  // The unified text-formatting panel keeps one size/color pair. These aliases
  // keep the older freetext formatting helpers pointing at those controls.
  el.groupFreetextFormat = $("group-freetext-format");
  el.freetextSize = el.textSize;
  el.freetextSizeValue = el.textSizeValue;
  el.freetextColor = el.textColor;
  el.freetextBg = $("freetext-bg");
  el.fmtBold = $("fmt-bold");
  el.fmtItalic = $("fmt-italic");
  el.fmtUnderline = $("fmt-underline");
  el.fmtStrikethrough = $("fmt-strikethrough");
  el.fmtAlignLeft = $("fmt-align-left");
  el.fmtAlignCenter = $("fmt-align-center");
  el.fmtAlignRight = $("fmt-align-right");
  el.fmtAlignJustify = $("fmt-align-justify");
  el.fmtClearBg = $("fmt-clear-bg");
  el.fmtClearFormat = $("fmt-clear-format");
  el.textZone = $("text-zone");
  el.textZoneBoxes = $("text-zone-boxes");
  el.textZoneToolbar = $("text-zone-toolbar");
  el.formScan = $("form-scan");
  el.formExport = $("form-export");
  el.formFlatten = $("form-flatten");
  el.formOcr = $("form-ocr");
  el.ocrLang = $("ocr-lang");
  el.formSummary = $("form-summary");
  el.formFieldList = $("form-field-list");
  el.stampEditor = $("stamp-editor");
  el.stampEditorFrame = $("stamp-editor-frame");
  el.stampEditorImg = $("stamp-editor-img");
  el.stampEditorInfo = $("stamp-editor-info");
  el.stampEditorToolbar = $("stamp-editor-toolbar");
  el.stampEditorRotate = $("stamp-editor-rotate");

  // Page thumbnail sidebar
  el.pageThumbnailSidebar = $("page-thumbnail-sidebar");
  el.thumbnailList = $("thumbnail-list");
  el.btnThumbnails = $("btn-thumbnails");
  el.btnApplyReorder = $("btn-apply-reorder");
  el.btnResetReorder = $("btn-reset-reorder");

  el.sigModal = $("sig-modal");
  el.sigCanvas = $("sig-canvas");
  el.sigClose = $("sig-close");
  el.sigClear = $("sig-clear");
  el.sigInsert = $("sig-insert");

  el.choiceModal = $("choice-modal");
  el.choiceTitle = $("choice-title");
  el.choiceMessage = $("choice-message");
  el.choiceOptions = $("choice-options");
  el.choiceOk = $("choice-ok");
  el.choiceCancel = $("choice-cancel");
  el.choiceClose = $("choice-close");

  on("btn-settings", "click", () => openSettings());
  on("settings-close", "click", () => closeSettings());
  on("settings-cancel", "click", () => closeSettings());
  on("settings-save", "click", () => saveSettings());
  on("settings-font", "change", () => {
    const preview = document.getElementById("settings-preview");
    const font = document.getElementById("settings-font")?.value;
    if (preview && font) preview.style.fontFamily = fontFamilyFor(font);
  });
  on("btn-open", "click", openFromFilePicker);
  on("btn-open-empty", "click", openFromFilePicker);
  on("btn-sample-empty", "click", openSample);
  on("btn-images-empty", "click", convertImagesToPdf);
  on("side-shell", "click", toggleShellIntegration);
  on("nav-open", "click", openFromFilePicker);
  on("nav-sample", "click", openSample);
  el.filePicker = el.filePicker || $("file-picker");
  on("file-picker", "change", handleFileInputChange);

  on("btn-save", "click", savePdf);
  on("btn-undo", "click", () => stepHistory(-1));
  on("btn-redo", "click", () => stepHistory(1));
  on("btn-print", "click", doPrint);
  on("btn-set-background", "click", showBackgroundEditor);
  on("btn-crop", "click", showCropEditor);
  on("btn-prev", "click", onPrev);
  on("btn-next", "click", onNext);
  on("btn-zoom-in", "click", zoomIn);
  on("btn-zoom-out", "click", zoomOut);
  on("btn-fit", "click", fitWidth);
  on("zoom-select", "change", () => applyZoomSelection(el.zoomSelect && el.zoomSelect.value));
  // Auto zoom re-fits whenever the window size changes.
  window.addEventListener("resize", () => {
    if (state.zoomMode === "auto" && pdfViewer && state.pdfDoc) {
      pdfViewer.currentScaleValue = "page-width";
    }
  });
  on("btn-close-doc", "click", async () => {
    await destroyCurrentDocument();
    UndoRedo.reset();
    showEmpty();
    updateUi();
    setStatus("Document closed");
    toast("Document closed");
  });

  on("btn-sidebar", "click", toggleSidebar);
  on("sidebar-scrim", "click", closeSidebar);

  on("btn-mode-toggle", "click", toggleWorkspaceMode);

  on("btn-update", "click", () => {
    openUpdatePanel();
    if (["idle", "disabled", "up-to-date"].includes(updatePanelState.status)) {
      checkForUpdates();
    }
  });
  on("update-close", "click", () => closeUpdatePanel());
  on("update-later", "click", () => closeUpdatePanel());
  on("update-action", "click", handleUpdateAction);

  on("btn-pages", "click", (event) => {
    event.stopPropagation();
    togglePagesMenu();
  });
  on("menu-merge", "click", () => runMenuAction(combinePdfs));
  on("menu-insert", "click", () => runMenuAction(insertPages));
  on("menu-replace", "click", () => runMenuAction(replaceCurrentPage));
  on("menu-delete", "click", () => runMenuAction(deleteCurrentPage));
  on("menu-rotate", "click", () => runMenuAction(rotateCurrentPage));
  on("menu-metadata", "click", () => runMenuAction(showMetadataEditor));
  on("menu-export-image", "click", () => runMenuAction(exportCurrentPageImage));
  on("menu-export-all", "click", () => runMenuAction(exportAllPagesImages));
  on("menu-add-image", "click", () => runMenuAction(startImageStamp));
  on("menu-images-to-pdf", "click", () => convertImagesToPdf());

  on("side-merge", "click", () => runMenuAction(combinePdfs));
  on("side-insert", "click", () => runMenuAction(insertPages));
  on("side-replace", "click", () => runMenuAction(replaceCurrentPage));
  on("side-delete", "click", () => runMenuAction(deleteCurrentPage));
  on("side-export", "click", () => runMenuAction(exportCurrentPageImage));
  on("side-image", "click", () => runMenuAction(startImageStamp));
  on("side-images", "click", () => convertImagesToPdf());

  el.pageInput.addEventListener("change", () => gotoPage(el.pageInput.value));
  el.pageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      gotoPage(el.pageInput.value);
      el.pageInput.blur();
    }
  });

  on("tool-select", "click", () => applyEditorMode("select", { remember: true }));
  on("tool-text", "click", () => applyEditorMode("text", { remember: true }));
  on("tool-edittext", "click", () => applyEditorMode("edittext", { remember: true }));
  on("tool-draw", "click", () => applyEditorMode("draw", { remember: true }));
  on("tool-highlight", "click", () => applyEditorMode("highlight", { remember: true }));
  on("tool-underline", "click", () => applyEditorMode("underline", { remember: true }));
  on("tool-strikeout", "click", () => applyEditorMode("strikeout", { remember: true }));
  on("tool-shape", "click", () => applyEditorMode("shape", { remember: true }));
  on("tool-link", "click", () => applyEditorMode("link", { remember: true }));
  on("tool-redact", "click", () => applyEditorMode("redact", { remember: true }));
  on("tool-sign", "click", () => applyEditorMode("signature"));
  on("tool-freetext", "click", () => applyEditorMode("freetext", { remember: true }));
  // Default: add the image immediately, no Place click / stamp editor.
  on("tool-image", "click", () => startImageStamp(true));
  // Optional: position/resize/rotate first via the stamp editor.
  on("tool-image-direct", "click", () => startImageStamp(false));
  on("tool-bookmark", "click", () => applyEditorMode("bookmark"));
  on("tool-attach", "click", () => applyEditorMode("attach"));
  on("tool-export", "click", () => runMenuAction(() => savePdf(), { requiresEditor: false }));
  on("font-select", "change", () => applySelectedFont());
  on("text-size", "input", () => applyTextStyle(true));
  on("text-color", "input", () => applyTextStyle(true));

  // Freetext formatting
  on("fmt-bold", "click", () => toggleFreetextFormat("bold"));
  on("fmt-italic", "click", () => toggleFreetextFormat("italic"));
  on("fmt-underline", "click", () => toggleFreetextFormat("underline"));
  on("fmt-strikethrough", "click", () => toggleFreetextFormat("strikethrough"));
  on("fmt-align-left", "click", () => setFreetextAlignment("left"));
  on("fmt-align-center", "click", () => setFreetextAlignment("center"));
  on("fmt-align-right", "click", () => setFreetextAlignment("right"));
  on("fmt-align-justify", "click", () => setFreetextAlignment("justify"));
  on("freetext-size", "input", () => applyFreetextSize());
  on("freetext-color", "input", () => applyFreetextColor());
  on("freetext-bg", "input", () => applyFreetextBackground());
  on("fmt-clear-bg", "click", () => clearFreetextBackground());
  on("fmt-clear-format", "click", () => clearFreetextFormat());

  on("form-scan", "click", () => scanFormFields({ fresh: true }));
  on("form-export", "click", () => exportFormJson());
  on("form-flatten", "click", () => flattenFormDocument());
  on("form-ocr", "click", () => runDocumentOcr());

  // Page thumbnail sidebar
  on("btn-thumbnails", "click", toggleThumbnailSidebar);
  on("btn-apply-reorder", "click", applyPageReorder);
  on("btn-reset-reorder", "click", resetPageReorder);

  el.searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runSearch(event.shiftKey ? "prev" : "next");
    }
  });
  on("btn-search-next", "click", () => runSearch("next"));
  on("btn-search-prev", "click", () => runSearch("prev"));

  on("sig-close", "click", closeSignatureModal);
  on("sig-cancel", "click", closeSignatureModal);
  on("sig-clear", "click", clearSignature);
  on("sig-insert", "click", insertSignature);
  el.sigModal = el.sigModal || $("sig-modal");
  el.sigModal.addEventListener("click", (event) => {
    if (event.target === el.sigModal) closeSignatureModal();
  });

  el.choiceOk.addEventListener("click", () => resolveChoice(selectedChoice()));
  el.choiceCancel.addEventListener("click", () => resolveChoice(null));
  el.choiceClose.addEventListener("click", () => resolveChoice(null));
  el.choiceModal.addEventListener("click", (event) => {
    if (event.target === el.choiceModal) resolveChoice(null);
  });

  // Image stamp editor (on-page handles)
  initStampEditor();

  el.viewerContainer.addEventListener("click", handleStampPlacement);

  // Draw tools (shape, link, redact) - mouse events for drawing
  el.viewerContainer.addEventListener("mousedown", handleDrawToolMouseDown);
  el.viewerContainer.addEventListener("mousemove", handleDrawToolMouseMove);
  el.viewerContainer.addEventListener("mouseup", handleDrawToolMouseUp);
  el.viewerContainer.addEventListener("mouseleave", () => {
    if (drawToolState.active) cancelDrawTool();
  });

  // Editing a live form widget lives in pdf.js' annotationStorage, so flag the
  // document dirty and let Save write the values back out. Capture phase is
  // used because pdf.js' widget handlers may stop propagation in the bubble
  // phase before the event reaches the viewer container.
  el.viewerContainer.addEventListener("input", handleFormFieldEdit, true);
  el.viewerContainer.addEventListener("change", handleFormFieldEdit, true);

  // Drag and drop
  el.viewerContainer.addEventListener("dragover", (event) => {
    event.preventDefault();
    el.viewerContainer.style.outline = "2px dashed #078FCB";
    el.viewerContainer.style.outlineOffset = "-8px";
  });
  el.viewerContainer.addEventListener("dragleave", () => {
    el.viewerContainer.style.outline = "";
    el.viewerContainer.style.outlineOffset = "";
  });
  el.viewerContainer.addEventListener("drop", async (event) => {
    event.preventDefault();
    el.viewerContainer.style.outline = "";
    el.viewerContainer.style.outlineOffset = "";
    const dropped = event.dataTransfer ? Array.from(event.dataTransfer.files || []) : [];
    if (!dropped.length) return;

    const pdfs = dropped.filter((file) => /\.pdf$/i.test(file.name));
    const images = dropped.filter((file) => IMAGE_FILE_RE.test(file.name));
    if (!pdfs.length && !images.length) {
      setStatus("Failed to open: drop a PDF or an image file.");
      toast("That file type is not supported. Use a PDF or an image.");
      return;
    }
    // A dropped image (or several) becomes a PDF; a dropped PDF opens directly.
    if (images.length) {
      await convertDroppedImages(images);
      return;
    }
    const buffer = await pdfs[0].arrayBuffer();
    await loadPdfFromArrayBuffer(buffer, pdfs[0].name, null);
  });

  document.addEventListener("click", (event) => {
    if (!el.pagesMenu) return;
    if (el.pagesMenu.contains(event.target) || el.btnPages.contains(event.target)) return;
    togglePagesMenu(false);
  });

  document.addEventListener("keydown", handleShortcut);
}

function runMenuAction(action, { requiresEditor = true } = {}) {
  togglePagesMenu(false);
  closeSidebar();
  if (requiresEditor && !isEditorMode()) {
    if (modeController) modeController.enterEditorMode();
    if (!isEditorMode()) {
      setStatus("Switch to Editor mode to modify the document.");
      toast("Switch to Editor mode to use page and image tools.");
      return;
    }
  }
  Promise.resolve()
    .then(action)
    .catch((err) => {
      const message = err && err.message ? err.message : String(err);
      setStatus(`Action failed: ${message}`);
      toast(`Action failed: ${message}`);
    });
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable === true
  );
}

function hasTextSelection() {
  const selection = window.getSelection ? window.getSelection() : null;
  if (!selection || selection.isCollapsed) return false;
  const text = (selection.toString() || "").trim();
  if (!text) return false;
  const anchor = selection.anchorNode;
  const node = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
  return Boolean(node && el.viewerContainer && el.viewerContainer.contains(node));
}

function handleShortcut(event) {
  if (event.key === "Escape") {
    if (drawToolState.active) {
      cancelDrawTool();
      return;
    }
    if (stampEditorState.active) {
      cancelStampEditor();
      return;
    }
    if (state.pendingStampBytes) cancelImageStamp();
    closeAllMenus();
    if (el.choiceModal && el.choiceModal.classList.contains("open")) resolveChoice(null);
    closeSignatureModal();
    return;
  }
  if (stampEditorState.active && event.key === "Enter") {
    event.preventDefault();
    confirmStampEditor();
    return;
  }
  if (!event.ctrlKey) {
    if (isTypingTarget(event.target) || state.editorMode !== "select") return;
    if (event.key === "ArrowRight" || event.key === "PageDown") onNext();
    if (event.key === "ArrowLeft" || event.key === "PageUp") onPrev();
    return;
  }

  const key = event.key.toLowerCase();
  // Adobe Acrobat-style keyboard shortcuts (Ctrl modifier)
  if (event.ctrlKey) {
    const formatShortcuts = { b: "bold", i: "italic", u: "underline" };
    if (formatShortcuts[key]) {
      event.preventDefault();
      toggleFreetextFormat(formatShortcuts[key]);
      return;
    }
  }

  if (key === "o") {
    event.preventDefault();
    openFromFilePicker();
  } else if (key === "s") {
    event.preventDefault();
    void savePdf();
  } else if (key === "f") {
    event.preventDefault();
    if (el.searchInput) {
      el.searchInput.focus();
      el.searchInput.select();
    }
  } else if (key === "p") {
    event.preventDefault();
    doPrint();
  } else if (key === "m" && !event.shiftKey) {
    event.preventDefault();
    runMenuAction(combinePdfs);
  } else if (key === "m" && event.shiftKey) {
    // Ctrl + Shift + M: document metadata
    event.preventDefault();
    if (state.pdfDoc) showMetadataEditor();
  } else if (key === "e") {
    event.preventDefault();
    toggleWorkspaceMode();
  } else if (key === "i") {
    event.preventDefault();
    if (!isEditorMode()) {
      setStatus("Switch to Editor mode to modify the document.");
      toast("Switch to Editor mode to use image tools.");
    } else {
      convertImagesToPdf();
    }
  } else if (key === "0") {
    event.preventDefault();
    fitWidth();
  } else if (key === "+" || key === "=") {
    event.preventDefault();
    zoomIn();
  } else if (key === "-") {
    event.preventDefault();
    zoomOut();
  } else if (key === "z") {
    // Ctrl + Z undoes, Ctrl + Shift + Z redoes.
    event.preventDefault();
    closeAllMenus();
    void stepHistory(event.shiftKey ? 1 : -1);
  } else if (key === "y") {
    event.preventDefault();
    closeAllMenus();
    void stepHistory(1);
  } else if (key === "g") {
    // Ctrl + G / Ctrl + Shift + G: next / previous match.
    event.preventDefault();
    if (state.pdfDoc) runSearch(event.shiftKey ? "prev" : "next");
  } else if (key === "t" && event.shiftKey) {
    // Ctrl + Shift + T: toggle page thumbnails sidebar.
    event.preventDefault();
    if (state.pdfDoc) toggleThumbnailSidebar();
  }
}

/* ------------------------------------------------------------------ */
/* Viewer bootstrap                                                   */
/* ------------------------------------------------------------------ */

function initViewer() {
  eventBus = new EventBus();
  pdfLinkService = new PDFLinkService({ eventBus });
  findController = new PDFFindController({
    eventBus,
    linkService: pdfLinkService,
    updateMatchesCountOnProgress: true,
  });
  pdfViewer = new PDFViewer({
    container: el.viewerContainer,
    eventBus,
    linkService: pdfLinkService,
    findController,
    annotationEditorMode: AnnotationEditorType.NONE,
    annotationMode: 2, // ENABLE_FORMS
    textLayerMode: 1,
    annotationEditorHighlightColors:
      "yellow=#FFFF98,green=#53FFBC,blue=#80EBFF,pink=#FFCBE6,red=#FF4F5F",
  });
  pdfLinkService.setViewer(pdfViewer);

  eventBus.on("annotationeditoruimanager", (data) => {
    if (data && data.uiManager) editorUIManager = data.uiManager;
  });

  eventBus.on("pagesinit", () => {
    pdfViewer.currentScaleValue = "page-width";
    updateUi();
  });
  eventBus.on("pagechanging", () => {
    updateUi();
    if (textDetectState.active) setTimeout(refreshTextDetection, 0);
  });
  eventBus.on("scalechanging", () => {
    updateUi();
    if (stampEditorState.active) setTimeout(refreshStampEditor, 0);
    if (textDetectState.active) setTimeout(refreshTextDetection, 0);
  });
  eventBus.on("pagerendered", (data) => {
    if (
      stampEditorState.active &&
      data &&
      data.pageNumber === stampEditorState.pageNumber
    ) {
      refreshStampEditor();
    }
    if (
      textDetectState.active &&
      data &&
      data.pageNumber === textDetectState.pageNumber
    ) {
      refreshTextDetection();
    }
  });
  eventBus.on("annotationeditorstateschanged", () => markDirty(true));
  eventBus.on("updatefindmatchescount", (data) => {
    if (!data || !data.matchesCount) {
      el.searchCount.textContent = "";
      return;
    }
    const { current, total } = data.matchesCount;
    el.searchCount.textContent = total ? `${current} / ${total}` : "";
  });
  eventBus.on("updatefindcontrolstate", (data) => {
    if (!data) return;
    if (data.state === 1) el.searchCount.textContent = "No matches";
    if (data.state === 3) el.searchCount.textContent = "Searching…";
  });
  eventBus.on("annotationeditorlayerrendered", () => {
    if (state.editorMode === "text") applySelectedFont(true);
  });
}

/* ------------------------------------------------------------------ */
/* Windows Explorer right-click menu                                   */
/* ------------------------------------------------------------------ */

function applyShellUi(enabled) {
  state.shellEnabled = Boolean(enabled);
  if (!el.sideShell) return;
  el.sideShell.classList.toggle("active", state.shellEnabled);
  el.sideShell.setAttribute("aria-pressed", String(state.shellEnabled));
  if (el.sideShellLabel) {
    el.sideShellLabel.textContent = state.shellEnabled
      ? "Right-click menu: on"
      : "Right-click menu: off";
  }
}

async function initShellIntegration() {
  const api = window.puthibookApi;
  if (!el.sideShell) return;
  if (!api || !api.getShellIntegration) {
    el.sideShell.disabled = true;
    return;
  }
  try {
    const status = await api.getShellIntegration();
    if (!status || !status.supported) {
      el.sideShell.disabled = true;
      if (el.sideShellLabel) el.sideShellLabel.textContent = "Right-click menu: unavailable";
      return;
    }
    applyShellUi(status.enabled);
  } catch (err) {
    console.warn("Could not read the Explorer integration state:", err);
    el.sideShell.disabled = true;
  }
}

async function toggleShellIntegration() {
  const api = window.puthibookApi;
  if (!api || !api.setShellIntegration || !el.sideShell) return;

  const next = !state.shellEnabled;
  el.sideShell.disabled = true;
  try {
    const result = await api.setShellIntegration(next);
    if (!result || !result.supported) {
      el.sideShell.disabled = true;
      if (el.sideShellLabel) el.sideShellLabel.textContent = "Right-click menu: unavailable";
      return;
    }
    applyShellUi(result.enabled);
    if (result.error) {
      setStatus(`Could not change the right-click menu: ${result.error}`);
      toast(`Could not change the right-click menu: ${result.error}`);
      return;
    }
    toast(
      result.enabled
        ? "PuthiBook added to the Windows right-click menu."
        : "PuthiBook removed from the right-click menu."
    );
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    setStatus(`Could not change the right-click menu: ${message}`);
    toast(`Could not change the right-click menu: ${message}`);
  } finally {
    el.sideShell.disabled = false;
  }
}

async function init() {
  bindUi();
  // The pre-paint script already set <html data-theme>; this re-applies it to
  // the live document, keeps the toggle button in sync and persists changes.
  applyInitialTheme(document);
  on("btn-theme", "click", () => toggleTheme(document));
  initSidebarVisibility();
  initViewer();
  initSignaturePad();

  modeController = createModeController({
    isDirty: () => Boolean(state.dirty),
    onModeChange: (mode) => setWorkspaceMode(mode),
  });
  setWorkspaceMode(MODE_VIEW);

  // The main process may ask for a save while deciding whether to close.
  if (window.puthibookApi && window.puthibookApi.onRequestSave) {
    window.puthibookApi.onRequestSave(async () => {
      const saved = await savePdf();
      if (window.puthibookApi.reportSaveFinished) {
        window.puthibookApi.reportSaveFinished({ saved: Boolean(saved) });
      }
    });
  }

  updateUi();
  showEmpty();
  setStatus("Ready");

  if (el.fontSelect) {
    el.fontSelect.value = "Nirmala UI";
    applySelectedFont(true);
  }
  // Saved settings (default font/size, direct image mode) + the real
  // list of fonts installed on this Windows machine.
  applySettings(loadSettings());
  void populateSystemFonts();

  // Register the OS hand-off listener first, then pull anything Windows passed
  // on launch — this closes the ready-to-show race that used to drop the file.
  if (window.puthibookApi && window.puthibookApi.onOpenFiles) {
    window.puthibookApi.onOpenFiles((launch) => {
      handleOsLaunch(launch);
    });
  }
  if (window.puthibookApi && window.puthibookApi.getPendingFile) {
    try {
      const pending = await window.puthibookApi.getPendingFile();
      if (pending) await handleOsLaunch(pending);
    } catch (err) {
      console.warn("Could not read the pending file:", err);
    }
  }

  await initShellIntegration();
  await initUpdater();

  // Add mouse wheel zoom support (Ctrl + wheel)
  if (el.viewerContainer) {
    el.viewerContainer.addEventListener("wheel", onViewerWheel, { passive: false });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
