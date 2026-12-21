# PuthiBook Windows UX Specification

**Version:** 1.0
**Date:** December 21, 2026
**Target:** The real Electron runtime app on Windows x64.
**Companion:** `PUTHIBOOK_WINDOWS_DESIGN_SYSTEM.md` (tokens/components), `PUTHIBOOK_WINDOWS_UX_AUDIT.md` (current-state evidence).

---

## 1. Information Architecture

```
PuthiBook window
├── Top bar (brand · document title · global actions · theme · update)
├── Main region
│   ├── Navigation sidebar (Documents)
│   ├── Viewer column
│   │   ├── Toolbar (mode-contextual)
│   │   ├── PDF canvas (pdf.js pages)
│   │   └── Status bar
│   ├── Editor sidebar (Edit mode only)
│   └── Thumbnail sidebar (toggle)
├── Overlays: stamp editor · text zones · menus · update panel · toast
└── Dialogs: choices · signature · metadata · background · crop · unsaved changes
```

Modes: **View** (read/select/search/zoom) and **Edit** (text, stamp, forms, OCR, page ops). Mode changes never reset the document or discard unsaved edits.

## 2. Shell Regions

### 2.1 Top bar (56px)
- Left: brand mark (30px) + "PuthiBook" (17px/700) + tagline line (11px muted, hidden < 1100px).
- Center-left: current document name + dirty dot (moves here from the toolbar).
- Right: Open (primary), menu (recent, settings, about, update), theme toggle (Light/Dark/System cycle with icon + tooltip).
- Native window frame stays (no custom title bar in this release).

### 2.2 Sidebar (240px, collapsible, resizable later)
- Header "Documents" + count.
- Sections: Open, Recent (when history exists), Folders (when implemented).
- Item: icon, name, path tooltip, active state. No dead entries.

### 2.3 Toolbar
- Left cluster: Open, Save, Undo, Redo.
- Middle cluster (mode-dependent):
  - View: page nav (prev / input / next), zoom out / percent / zoom in / fit.
  - Edit: text, stamp, annotate, forms, OCR, page ops.
- Right cluster: search input + match count, mode toggle pill.
- At < 900px: groups collapse into an overflow menu; search collapses to an icon that expands.

### 2.4 Canvas
- Page gap 18px; page shadow `--shadow-1`; viewer background `--viewer-bg`.
- Selection highlight uses violet at 30% alpha; text-zone boxes 2px accent dashed.
- Loading skeleton per page; global loading overlay only for document-level operations.

### 2.5 Status bar (24px)
- Left: page x / y, zoom %.
- Center: mode indicator (View mode / Edit mode, warning tone in Edit).
- Right: shortcut hint (truncated to the 3 most relevant) and transient status text.

### 2.6 Editor sidebar (292px, Edit mode)
- Sections: Tools (2-col grid), Text formatting (size, color, style, alignment), Forms (field list, flatten, export), Document actions (OCR, page ops).
- Sticky header with active tool badge; footer with keyboard hints.
- Every control must be functional in the current document state, otherwise disabled with a reason tooltip.

### 2.7 Thumbnail sidebar (180px)
- Virtualized list for large documents; drag to reorder; drop target outline; page number label.
- Actions: insert / delete / rotate / export selected.

## 3. Core Flows

### F1 Open document
`Ctrl+O` or Open button -> native dialog (PDF filter) -> loading overlay -> pages render progressively -> status "Ready" -> title + dirty state reset.
Edge cases: encrypted PDF -> error toast with reason; >512MB -> refused with message; already open -> focus existing window (single-instance lock).

### F2 Edit text
Edit mode -> select Text tool -> click text zone -> overlay editor at the run position -> change text/size/color/font -> commit -> dirty dot. Undo restores the exact previous bytes.

### F3 Insert image stamp
Edit -> Stamp -> choose image (PNG/JPG/WebP...) -> placement frame with 4 corner handles + rotate handle -> move / resize / rotate constrained to the page -> commit -> dirty.

### F4 Forms
Edit -> Forms -> field list detected -> click field -> fill -> flatten (confirm dialog) or export JSON.

### F5 OCR
Edit -> OCR -> language select (ben/eng) -> run on current or all pages -> progress per page -> invisible text layer added -> search works.

### F6 Save
`Ctrl+S` -> save dialog (first time) or atomic write to the known path -> success toast. Errors keep the document dirty and show the reason.

### F7 Close with unsaved changes
Native close -> dialog Save / Discard / Cancel (already implemented via close guard).

### F8 Theme switch
Issue: switching must not repaint the PDF canvas or lose selection. Accept: chrome-only change; persisted preference.

## 4. Keyboard Map (existing + target)

| Shortcut | Action |
|---|---|
| Ctrl+O | Open |
| Ctrl+S | Save |
| Ctrl+F | Search |
| Ctrl+E | Toggle Edit mode |
| Ctrl+Shift+T | Toggle thumbnails |
| Ctrl+Z / Ctrl+Y | Undo / Redo |
| Ctrl+P | Print (exists in menu?) - verify before documenting |
| + / - / Ctrl+0 | Zoom in / out / reset |
| Esc | Close menu/dialog/cancel tool |
| Tab / Shift+Tab | Traverse; dialogs trap focus |
| F6 | Cycle regions (target) |

## 5. Responsive Behavior

| Width | Behavior |
|---|---|
| >= 1400px | All panels can open; thumbnails + editor side by side |
| 981-1399px | Sidebar overlays content; one right panel at a time |
| 641-980px | Toolbar wraps; search collapses; sidebar becomes drawer with scrim |
| <= 640px | Single column; editor sidebar full width; status hint hidden |

Scaling: verify 100/125/150/200% Windows scaling; no clipped text at 125%.

## 6. States Matrix

| Region | Empty | Loading | Error | Full |
|---|---|---|---|---|
| Canvas | empty card: mark, "Open a PDF", Open button, drop hint | per-page skeleton + spinner card | "Could not open: <reason>" + retry | pages |
| Sidebar | "No documents yet" | list skeleton | inline retry | list |
| Toolbar | controls disabled | busy buttons | toast | enabled |
| Editor sidebar | "Open a document to edit" | tool busy | inline error | tools |

## 7. Acceptance Criteria

1. Every button performs a real action; no placeholders.
2. Mode switch with unsaved edits preserves bytes, selection and scroll position.
3. Theme switch preserves document, selection and scroll.
4. All keyboard shortcuts in section 4 work and are documented in the status hint.
5. axe-core scan: zero critical/serious violations in the main shell.
6. No text contrast failures at light and dark themes.
7. Dirty state survives close-guard save flow.
8. Old PuthiFlow user data is readable after migration (see migration manifest).

## 8. Incremental Delivery Plan

**Stage A - token and theme repair (low risk, no new state):**
- Attribute-driven dark theme; remove hard-coded `#fff` surfaces; consolidate `--pf-*` aliases into semantic tokens.

**Stage B - shell restyle (low risk):**
- Top bar, toolbar grouping, status bar, panels, dialogs, empty/loading/error states against the design system.

**Stage C - interaction polish (medium risk):**
- Resizable panels; overflow toolbar; focus traps in dialogs; System theme option.

**Stage D - feature-state work (high risk, requires new state):**
- Multi-document tabs; recent/pinned documents dashboard; window bounds memory.

Each stage ends with the full Jest suite + Playwright/axe run before the next begins. No stage removes an existing feature.
