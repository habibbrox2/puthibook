# PuthiBook Windows UX Audit

**Date:** December 21, 2026
**Surface:** `src/index.html` + `src/renderer.js` running in Electron 30 (Windows x64)
**Target direction:** Windows 11 Fluent-informed document workspace, without copying any existing product.

---

## 1. Current Shell Inventory (runtime markup)

| Region | Markup | Notes |
|---|---|---|
| Top bar | `#topbar` (header) | brand block + actions; native window frame above it |
| Primary sidebar | `#sidebar` (aside, "Document navigation") | documents list |
| Toolbar | `#toolbar` (role=toolbar) | tools, search box, zoom, page input, file name |
| Viewer | `#viewer-host` > `#viewerContainer` > `#viewer.pdfViewer` | pdf.js canvas pages, loading overlay |
| Status bar | `#statusbar` (footer) | mode indicator, shortcut hint, status text |
| Editor sidebar | `#editor-sidebar` (aside, editor-only) | tool grid, freetext formatting, forms |
| Thumbnail sidebar | `#page-thumbnail-sidebar` | draggable page thumbnails |
| Stamp editor | `#stamp-editor` overlay | move/resize/rotate handles |
| Text zone overlay | `#text-zone` | detected text boxes |
| Update panel | `#update-panel` (dialog) | updater state, progress |
| Toast | `#toast` (status) | transient messages |
| Modals | `.modal-backdrop` | choice, signature, metadata, background, crop dialogs |

## 2. Strengths (verified in source)

- Keyboard shortcuts documented in the status hint (`Ctrl+O/S/F/E/Shift+T`).
- Skip link, ARIA roles/labels, `aria-live` regions, focus-visible outlines.
- Theme preference persisted (`puthiflow:theme`) and applied pre-paint by `branding-init.js` (no flash).
- View/Edit mode switch with dirty-state guard and close-save dialog.
- Bangla font bundled (`NotoSansBengali-Regular.ttf`) and Bijoy/Unicode form typing supported.
- Toolbar wraps rather than hiding tools behind a scrollbar.
- Layered z-index scale documented in CSS variables.
- Unsaved-changes protection on window close (`close-guard.js`).

## 3. Gaps Against the Target Experience

### 3.1 Confirmed defects / inconsistencies
1. **Manual theme vs CSS:** `branding.js` sets `<html data-theme="dark">`, but the stylesheet's dark palette is defined inside `@media (prefers-color-scheme: dark)`. A manual dark toggle on a light OS (or light toggle on dark OS) may not repaint the whole UI. Needs runtime verification; likely fix: add `[data-theme="dark"]` selectors mirroring the media query.
2. **Hard-coded light colors:** `#sidebar-footer { background: #fff }`, `#search-input { background: #fff }`, `#page-input`, `.font-select`, `#update-panel`, `.modal-field input`, `#sig-canvas` are white regardless of theme - contrast break in dark mode.
3. **Legacy alias debt:** `--pf-*` aliases layered over `--brand-*` tokens with a comment admitting "backward compatibility during transition".

### 3.2 UX limitations
4. **Single document model:** architecture keeps one active document; no multi-document tabs. The brief requests tabs - this is a renderer-state refactor, high effort, not a rename.
5. **No home dashboard:** empty state card only; no recent/pinned/favorite documents or folders. Would require persisted document history.
6. **Fixed side panels:** editor sidebar 292px, thumbnails 180px, primary sidebar 240px - none resizable.
7. **No custom title bar:** native frame + hidden menu bar; not Fluent-style, but safest for Windows controls.
8. **No system theme option:** only light/dark toggle; no "System" tri-state.
9. **Toolbar density:** many tools in one wrapping row; no contextual toolbar per mode.
10. **No settings surface** for theme, associations, updates in one place (update panel is separate).
11. **Window sizing:** fixed 1180x800 default, min 900x640; no remembered window bounds (needs verification in main.js - not found in the startup code read).

### 3.3 Accessibility (verified vs pending)
- Verified in code: focus styles, skip link, ARIA labels, live regions.
- Pending: axe-core run against the real runtime window; high-DPI (125/150/200%) rendering checks; keyboard-only traversal of modals (focus trap).

## 4. Design Direction Recommendation

Keep the existing information architecture (topbar / sidebar / toolbar / viewer / status), restyle it as a modern document workspace:
- Fluent-like depth: subtle layered surfaces, 1px hairlines, 8px radii, calm neutrals; navy only for brand moments.
- Token-first refactor: replace `--pf-*` aliases with a single semantic token set (`--surface`, `--surface-raised`, `--line`, `--text`, `--accent`...) and make dark mode attribute-driven (`[data-theme="dark"]`), the media query only the default.
- Increase hit targets (32px minimum), tighten typography scale, add empty/loading/error states per region.
- Do not add controls for unimplemented features (tabs, recents) until the underlying state exists.

## 5. Classification Summary

| Finding | Class |
|---|---|
| data-theme vs media-query mismatch | Confirmed defect (needs runtime check) |
| Hard-coded `#fff` surfaces in dark mode | Confirmed defect |
| No multi-document tabs | UX limitation (feature gap) |
| No home dashboard / recents | UX limitation |
| Non-resizable panels | UX limitation |
| Legacy `--pf-*` token aliases | Technical debt |
| No System theme option | UX limitation |
| axe-core / high-DPI / focus-trap checks pending | Unverified assumption |
