# PuthiBook Brand Guidelines (v2.0)

> **Superseded:** The current brand system lives in
> `docs/branding/PUTHIBOOK_BRAND_GUIDELINES.md` with masters in
> `assets/brand/puthibook/`. This file is kept as the historical
> (PuthiFlow-era) reference and is still used as the installer license text.

## Brand Identity
- **Product name**: PuthiBook
- **Category**: PDF reader and document productivity application
- **Tagline**: **Read. Create. Organize.**
- **Brand idea**: Bengali literary heritage (পুথি — manuscript/book) expressed through a clear, modern document workflow. The name combines "Puthi" (Bengali manuscript tradition) with "Book" (the document itself).

---

## Visual Identity

### Core Concept
The mark represents an open manuscript (পুথি) with flowing pages — symbolizing reading, knowledge transfer, and forward movement in document processing. The Bengali-inspired letterform 'পু' crowns the book, with three ascending strokes representing flow and the three pillars: View, Edit, Organize.

### Logo System

| Asset | Purpose | File |
|-------|---------|------|
| **Primary Mark** | App icon, square placements, favicon | `puthiflow-mark.svg` |
| **Wordmark** | Light backgrounds, headers, README | `puthiflow-logo.svg` |
| **Animated Logo** | Empty state, launch screen, help | `puthiflow-logo-animated.svg` |
| **Banner** | Store listings, release notes, README hero | `puthiflow-banner.svg` (1600×480) |

**Usage Rules**
- Use supplied SVG files as canonical sources; do not redraw
- Clear space: ≥12% of mark width on all sides
- Do not stretch, recolor, rotate, add shadows, or place on low-contrast backgrounds
- Preserve original SVG files as master vectors

---

## Color System

### Brand Palette (Core)

| Token | Hex | Usage |
|-------|-----|-------|
| **Indigo 900** | `#06142E` | Primary brand, darkest surfaces, app background |
| **Indigo 800** | `#0F1F4A` | Primary surfaces, card backgrounds |
| **Indigo 600** | `#1E3A6E` | Secondary surfaces, hover states |
| **Blue 500** | `#0EA5E9` | Primary actions, links, accent gradient start |
| **Blue 600** | `#0284C7` | Primary action hover, accent gradient end |
| **Amber 500** | `#F59E0B` | Highlight accent, warm accent gradient start |
| **Amber 600** | `#F97316` | Highlight hover, warm accent gradient end |
| **White** | `#FFFFFF` | Page surfaces, text on dark |
| **Slate 50** | `#F7F9FC` | Light mode page background |
| **Slate 100** | `#E8EDF5` | Light mode secondary surfaces |
| **Slate 500** | `#4A5C7A` | Secondary text, muted elements |
| **Slate 700** | `#334155` | Primary text (light mode) |
| **Border** | `#DCE5EF` | Dividers, outlines (light mode) |

### Gradients

| Name | Definition | Usage |
|------|------------|-------|
| **Brand Blue** | `linear-gradient(90deg, #0EA5E9 0%, #3B82F6 100%)` | Wordmark "Flow", primary CTAs |
| **Surface** | `linear-gradient(135deg, #0F1F4A 0%, #06142E 100%)` | App background, mark background |
| **Page** | `linear-gradient(90deg, #FFFFFF 0%, #E8EDF5 100%)` | Page thumbnails, document surfaces |
| **Accent** | `linear-gradient(90deg, #F59E0B 0%, #F97316 100%)` | Highlights, accent mark, success states |

### Semantic Colors (UI States)

| Role | Light | Dark | Usage |
|------|-------|------|-------|
| **Success** | `#059669` | `#10B981` | Saved, completed, valid |
| **Warning** | `#D97706` | `#F59E0B` | Pending, caution |
| **Danger** | `#DC2626` | `#EF4444` | Errors, destructive actions |
| **Info** | `#0284C7` | `#38BDF8` | Links, helpful hints |

### Accessibility
- All text meets WCAG AA contrast (4.5:1) on brand surfaces
- Amber never used as sole state indicator
- Focus rings use Blue 500 at 3px width
- Reduced motion respected for all animations

---

## Typography

### Type Scale (Rem-based)

| Role | Size | Weight | Line Height | Usage |
|------|------|--------|-------------|-------|
| **Display** | 3.5rem (56px) | 800 | 1.1 | Hero headlines |
| **Page Title** | 2rem (32px) | 700 | 1.2 | Page headers |
| **Section** | 1.5rem (24px) | 600 | 1.3 | Section headers |
| **Subsection** | 1.125rem (18px) | 600 | 1.4 | Subsection headers |
| **Body Large** | 1.125rem (18px) | 400 | 1.7 | Important body text |
| **Body** | 1rem (16px) | 400 | 1.6 | Default body text |
| **Body Small** | 0.875rem (14px) | 400 | 1.5 | Secondary text |
| **Caption** | 0.75rem (12px) | 400 | 1.4 | Labels, hints |
| **Code** | 0.875rem (14px) | 400 | 1.5 | Monospace code |

### Font Families

| Purpose | Stack |
|---------|-------|
| **UI Sans** | `Inter, "Segoe UI", system-ui, -apple-system, sans-serif` |
| **Bengali** | `"Noto Sans Bengali", "Nirmala UI", "Vrinda", sans-serif` |
| **Wordmark** | Custom SVG artwork only — do not recreate with fonts |
| **Monospace** | `"JetBrains Mono", "Fira Code", "Consolas", monospace` |

### Wordmark Treatment
- **Puthi**: Indigo 900 (`#0A2547`), weight 800
- **Flow**: Brand Blue gradient (`#0EA5E9 → #3B82F6`), weight 800
- Letter-spacing: `-0.05em` for display, `-0.02em` for body
- Never reproduce wordmark with arbitrary fonts — use supplied SVG

---

## Icon System

### Sprite: `pf-icon-sprite` (in `src/index.html`)
- **33 symbols**, 24×24 viewBox, grouped by function
- Stroke: 1.8px, `currentColor`, round cap/join
- Never hardcode colors — stroke follows parent `color`
- Three size classes:
  - `.ico` — 16px (topbar, toolbar)
  - `.si-ico` — 17px (sidebar)
  - `.mi-ico` — 18px in 22px column (menus)

### Categories
| Group | Icons |
|-------|-------|
| Window | `pf-menu`, `pf-refresh`, `pf-close` |
| Navigation | `pf-chevron-left`, `pf-chevron-right`, `pf-chevron-up`, `pf-chevron-down` |
| Documents | `pf-folder`, `pf-file`, `pf-save`, `pf-merge`, `pf-plus`, `pf-minus`, `pf-swap`, `pf-trash` |
| Images | `pf-image`, `pf-image-pdf`, `pf-pin`, `pf-export`, `pf-export-all` |
| Editor | `pf-pointer`, `pf-select`, `pf-highlight`, `pf-underline`, `pf-strikeout`, `pf-draw`, `pf-text`, `pf-edit-text`, `pf-note`, `pf-sign`, `pf-shape`, `pf-link`, `pf-redact` |
| Text Formatting | `pf-bold`, `pf-italic`, `pf-underline-text`, `pf-strikethrough-text`, `pf-align-left`, `pf-align-center`, `pf-align-right`, `pf-align-justify`, `pf-eraser`, `pf-format-clear` |
| Page Tools | `pf-print`, `pf-fit`, `pf-rotate`, `pf-crop`, `pf-background`, `pf-thumbnails` |

---

## UI Components

### Buttons
| Variant | Background | Border | Text | Usage |
|---------|------------|--------|------|-------|
| **Primary** | Brand Blue gradient | None | White | Main CTAs |
| **Secondary** | Slate 100 / Indigo 800 | Slate 300 / Indigo 600 | Slate 700 / White | Secondary actions |
| **Ghost** | Transparent | Transparent | Slate 700 / Slate 300 | Tertiary, inline |
| **Danger** | White / Indigo 800 | Red 500 | Red 600 / Red 400 | Destructive |
| **Icon** | Transparent | Transparent | CurrentColor | Icon-only |

**States**: Hover (brighten 10%), Active (scale 0.98), Focus (3px Blue 500 ring), Disabled (40% opacity)

### Inputs
- Height: 40px (desktop), 44px (touch)
- Border: 1px Slate 300 / Indigo 600
- Radius: 8px
- Focus: 3px Blue 500 ring
- Placeholder: Slate 400

### Cards
- Background: White / Indigo 800
- Border: 1px Slate 200 / Indigo 700
- Radius: 12px
- Shadow: `0 1px 3px rgba(6, 20, 46, 0.08)` (light) / `0 1px 3px rgba(0,0,0,0.3)` (dark)

### Sidebar
- Width: 240px (collapsed: 64px)
- Background: Slate 50 / Indigo 900
- Border: 1px right/left

### Toolbar
- Height: 48px
- Background: White / Indigo 800 with subtle gradient
- Border: 1px bottom

---

## Motion & Animation

### Principles
- Motion answers user action (opening, expanding, confirming)
- One orchestrated moment per screen — no scattered effects
- Respect `prefers-reduced-motion: reduce` (disable all non-essential animation)

### Timing
| Motion | Duration | Easing | Usage |
|--------|----------|--------|-------|
| **Fast** | 150ms | `cubic-bezier(0.4, 0, 0.2, 1)` | Hover, focus, press |
| **Standard** | 280ms | `cubic-bezier(0.4, 0, 0.2, 1)` | Panel open/close, modal |
| **Slow** | 350ms | `cubic-bezier(0.4, 0, 0.2, 1)` | Page transitions |

### Logo Animation (Animated Logo)
- **Glow Pulse**: 3s ease-in-out, infinite — soft glow on mark
- **Light Sweep**: 4s ease-in-out, infinite — diagonal light across mark
- **Page Float**: 6s ease-in-out, infinite, staggered — pages float up/down
- **Stops** on `prefers-reduced-motion: reduce`

---

## Application Integration

### Electron App
- `BrowserWindow` icon: `assets/brand/puthiflow.ico`
- Electron Builder (Windows): `package.json` → `build.win.icon`
- electron-builder: `package.json` → `build.win.icon`
- Installer/uninstaller icons configured

### Web/Renderer
- Favicon: `puthiflow-mark.svg`
- Header mark: `puthiflow-mark.svg`
- Empty state: `puthiflow-logo-animated.svg`
- Banner: `puthiflow-banner.svg`

---

## Asset Generation

### ICO Generator
```bash
python generate_icon.py
```
- Source: `assets/brand/puthiflow-mark.svg`
- Requires: Pillow + Chrome/Edge headless
- Outputs: `assets/brand/icon-pngs/puthiflow-icon-{16..512}.png` + `puthiflow.ico`

### Regeneration Checklist
After changing `puthiflow-mark.svg`:
1. Run `python generate_icon.py`
2. Update `puthiflow-logo.svg` (wordmark uses same mark)
3. Update `puthiflow-logo-animated.svg` (mark at scale 0.5)
4. Update `puthiflow-banner.svg` (mark at scale 0.55)
5. Verify all sizes render correctly

---

## Product Naming
- PuthiBook Reader
- PuthiBook Editor
- PuthiBook Cloud
- PuthiBook AI
- PuthiBook Workspace

---

## Legal
PuthiBook is a working brand name. Trademark clearance, domain registration, and app-store namespace checks are separate tasks; no rights or registrations are implied by these assets.

---

## Changelog
| Version | Date | Changes |
|---------|------|---------|
| 2.0 | 2026-12-17 | Complete redesign: new mark, palette, typography, icon system, motion |
| 1.0 | 2026-11-15 | Initial brand guidelines |