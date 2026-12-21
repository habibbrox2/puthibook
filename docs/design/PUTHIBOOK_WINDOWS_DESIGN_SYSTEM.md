# PuthiBook Windows Design System

**Version:** 1.0
**Date:** December 21, 2026
**Applies to:** Electron renderer (`src/index.html`, `src/renderer.js`) - Windows desktop primary platform.
**Direction:** Windows 11 Fluent-informed document workspace. Original work; no interface copied from another product.

---

## 1. Principles

1. **Document first.** The PDF canvas is the hero; chrome recedes.
2. **Calm depth.** Layers communicate structure (surface / raised / overlay), not decoration.
3. **One accent, one signal.** Brand blue marks interactive intent; violet only marks selection/focus; semantic colors only for state.
4. **Nothing fake.** No control ships before its behavior exists.
5. **Bangla and Latin are equal citizens.** Both scripts share the same type scale and line height rules.

## 2. Design Tokens

### 2.1 Color (semantic layer)
All components consume semantic tokens, never raw palette values.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--surface` | `#FFFFFF` | `#101E38` | Base panels |
| `--surface-app` | `#F4F7FB` | `#0B1B3A` | App background |
| `--surface-raised` | `#FFFFFF` | `#16294D` | Menus, cards |
| `--surface-overlay` | `#FFFFFF` | `#1B3157` | Dialogs, popovers |
| `--line` | `#DCE5EF` | `#27415F` | Hairlines, dividers |
| `--line-strong` | `#C3D2E4` | `#35547A` | Input borders |
| `--text` | `#0F172A` | `#EDF2F9` | Primary text |
| `--text-muted` | `#5B6B85` | `#9FB0C9` | Secondary text |
| `--accent` | `#2563EB` | `#3B82F6` | Primary action |
| `--accent-strong` | `#1D4ED8` | `#60A5FA` | Hover/pressed |
| `--accent-soft` | `#EAF1FE` | `#1E335E` | Selected chips |
| `--focus` | `#8B5CF6` | `#A78BFA` | Focus ring |
| `--success` | `#059669` | `#34D399` | Positive |
| `--warning` | `#D97706` | `#FBBF24` | Caution |
| `--danger` | `#DC2626` | `#F87171` | Error |
| `--viewer-bg` | `#E3E8F0` | `#081226` | Behind pages |

Contrast contract: text >= 4.5:1 on its surface; controls and focus rings >= 3:1.

### 2.2 Type
| Token | Value | Use |
|---|---|---|
| `--font-ui` | `"Segoe UI Variable", "Segoe UI", "Noto Sans Bengali", sans-serif` | Everything UI |
| `--font-mono` | `"Cascadia Mono", Consolas, monospace` | Page numbers, metadata |
| `--text-xs` | 11px / 16px | Badges, hints |
| `--text-sm` | 12px / 18px | Secondary labels |
| `--text-md` | 13px / 20px | Body, controls |
| `--text-lg` | 15px / 22px | Panel titles |
| `--text-xl` | 20px / 28px | Empty-state headings |

### 2.3 Space, radius, elevation, motion
| Token | Value |
|---|---|
| Space scale | 2, 4, 6, 8, 10, 12, 16, 20, 24, 32 |
| `--radius-sm` | 6px |
| `--radius-md` | 8px |
| `--radius-lg` | 12px |
| `--radius-pill` | 999px |
| `--shadow-1` | `0 1px 2px rgba(9,20,40,.08)` |
| `--shadow-2` | `0 8px 24px rgba(9,20,40,.14)` |
| `--shadow-3` | `0 18px 48px rgba(9,20,40,.22)` |
| `--duration-fast` | 120ms |
| `--duration-base` | 200ms |
| `--ease-standard` | `cubic-bezier(.2,.8,.2,1)` |
| Reduced motion | honor `prefers-reduced-motion: reduce` |

### 2.4 Z-index scale (single source of truth)
`page 1 < empty 20 < loading 25 < annot 30 < annot-toolbar 32 < scrim 35 < sidebar 40 < editor-sidebar 45 < topbar 50 < menu 60 < panel 70 < modal 100 < toast 120`

## 3. Theme Model

- Three preferences: `light`, `dark`, `system` (stored as one key).
- Applied as `<html data-theme="...">`; `system` resolves the OS preference at apply time and follows changes via `matchMedia` listener.
- **Dark colors live under `[data-theme="dark"]`**, not only inside `@media (prefers-color-scheme: dark)`. The media query is the pre-paint default; the attribute always wins.
- Switching themes must not touch the pdf.js viewer state, selection, or unsaved bytes.

## 4. Components

### 4.1 Buttons
| Variant | Spec |
|---|---|
| Primary | `--accent` fill, white text, radius 8, height 32, padding 0 14 |
| Secondary | `--surface` fill, 1px `--line-strong`, text `--text` |
| Ghost | transparent, hover `--accent-soft` |
| Icon | 32 x 32, radius 8, mandatory `aria-label` |
| Toggle (mode) | pill, `aria-pressed`, dot indicator |

States: rest / hover / active (translateY 1px) / focus-visible (2px `--focus` ring, 2px offset) / disabled (opacity .45, no pointer) / busy (spinner, `aria-busy`).

### 4.2 Toolbar
- Grouped by function with 1px separators; wrap allowed.
- Buttons 30-32px tall; icon + optional label.
- Contextual groups appear only in the matching mode (View / Edit).
- Overflow menu for groups that do not fit at the current width.

### 4.3 Panels (sidebar, editor sidebar, thumbnails)
- Header: 14px bold title + optional count badge.
- Body scrolls; header sticky.
- Width: resizable via drag handle (planned; currently fixed 240 / 292 / 180).
- Collapse behavior persisted.

### 4.4 Inputs
Height 32; radius 8; 1px `--line-strong`; focus ring `--focus`; placeholder `--text-muted`; invalid state `--danger` + message.

### 4.5 Dialogs
- Backdrop `rgba(4,12,26,.45)` + 4px blur.
- Panel `--surface-overlay`, radius 12, shadow 3, max width 560, max height 90vh.
- Title row sticky; footer actions right aligned: Cancel (secondary), Confirm (primary).
- Focus trap; Esc closes; focus returns to the invoking control.

### 4.6 Toast and status
- Toast: pill, bottom center, `--text` on `--surface-raised` with border; auto-dismiss 4s; `role="status"`.
- Status bar 24px: page x/y, zoom, mode, hint text (shortened at narrow widths), transient status.

### 4.7 Empty / loading / error states
Each region gets all three: empty (icon + one sentence + primary action), loading (skeleton or spinner, `aria-busy`), error (message + retry).

## 5. Iconography

- Stroke icons, 24px grid, 1.75px stroke, round caps - lucide-compatible geometry (ISC licensed artwork may be reused with attribution).
- Brand mark is the only filled/colored icon.
- Never use emoji as production icons.

## 6. Accessibility Contract

- Every interactive element: keyboard reachable, visible focus, accessible name.
- Landmarks: header / nav / main / aside / footer.
- `aria-live="polite"` for status, mode, search count; `assertive` only for errors.
- Target size >= 24x24 CSS px (32 preferred).
- High contrast: never rely on color alone (dirty state uses dot + tooltip).
- Verify with axe-core in E2E and manual keyboard passes; document results.

## 7. High-DPI Rules

- All sizes in CSS px; test at 100/125/150/200% scaling.
- SVG icons only (no bitmap icons in chrome).
- Canvas rendering uses devicePixelRatio-aware pdf.js viewport (already handled by pdf.js).
- 1px hairlines must remain 1 device pixel, not disappear.
