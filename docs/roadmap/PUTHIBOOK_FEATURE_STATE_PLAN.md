# PuthiBook Feature-State Plan (R26 / R27)

**Status:** Planning only. No source code changed by this plan.
**Date:** 2026-12-21
**Reason:** Multi-document tabs and a recent/pinned dashboard require a renderer state refactor. The current renderer keeps one active document (`state.sourceBytes`, one pdf.js viewer, one undo history). Adding tabs without redesigning that state risks breaking PDF rendering, edit flows, undo/redo and the save/close guards. Owner chose a separate, staged plan over an in-place minimal implementation.

---

## 1. Current State (verified)

- One document at a time: `src/renderer.js` holds `state.sourceBytes`, active pdf.js document/viewer, selection/tool state and one undo history.
- Persistence today: localStorage for theme/panel prefs; HKCU registry for shell verbs; files on disk. No document history database.
- Mode/view/thumbnail panels already exist and are stable.
- Close guard in `src/main.js` + `src/close-guard.js` depends on a single renderer dirty flag.

## 2. Target State

### 2.1 Document session model
```
sessions: Map<id, {
  id, name, path, bytes, dirty,
  viewport: { page, zoom, scrollTop },
  undo: UndoHistory,
  lastOpenedAt, pinned
}>
activeSessionId: id | null
```
One pdf.js viewer instance is reused; switching a tab swaps the rendered document from the session's bytes. Only the active session is rendered; inactive sessions keep bytes + viewport + undo history.

### 2.2 Recent / pinned store
- `puthibook:documents` localStorage key: array of `{ path, name, lastOpenedAt, pinned }`, capped at 20 entries.
- Populated on successful open/save; never on a failed open.
- Pinned entries are excluded from automatic eviction.

## 3. Staged Implementation

| Stage | Change | Risk | Gate |
|---|---|---|---|
| P0 | Introduce the session store module (pure, unit-tested) with no UI changes | Low | Jest |
| P1 | Recent documents list in the sidebar, backed by the store (real entries only) | Low | Jest + E2E |
| P2 | Tab strip UI over the viewer; single active document rendering | Medium | E2E + manual PDF smoke |
| P3 | Per-session viewport + undo history preserved on tab switch | High | Regression on undo/redo |
| P4 | Per-session dirty flags wired to the close guard | High | Save-on-close tests |
| P5 | Pinned documents and empty-state polish | Low | axe-core |

Each stage must keep: PDF rendering, text editing, image stamps, forms, OCR, page ops, undo/redo, atomic save, Bangla text. No stage removes a feature.

## 4. Compatibility Rules

- Do not change IPC channels (`puthibook:*`) or the preload bridge in this work.
- Keep localStorage key `puthibook:theme` untouched.
- Existing user data uses the R22 migration path; document history is new and optional.
- Do not introduce cloud sync, accounts, or network services.

## 5. Acceptance Criteria

1. Two PDFs can be open; switching tabs preserves page, zoom, scroll and unsaved edits.
2. Undo in tab A does not affect tab B.
3. Close guard asks once per dirty session and saves the correct document.
4. Recent list shows only files that actually opened successfully.
5. axe-core scan finds no new violations in the tab strip or dashboard.
6. Full Jest + Playwright E2E suite passes after every stage.
