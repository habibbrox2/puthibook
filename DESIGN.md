# Design System: PuthiBook

<!-- impeccable:design-schema 1 -->

## Overview

**Creative North Star: "The Editorial Sanctuary"**

PuthiBook is a secure, lightweight PDF reader and editor for Windows that brings the experience of handling physical documents to the digital desktop. The design philosophy balances functionality with restraint â€” tools should be present when needed, invisible when not. The interface respects the PDF as a container for information, whether text, form data, or scanned images, and supports both Latin and Bangla/Unicode writing systems without forcing a single visual language.

**Key Characteristics:**
- Native Windows feel within an Electron sandbox â€” not a web page masquerading as an app
- Tool-first approach: editing commands surface contextually, never hidden behind arbitrary menus
- Bangla/Unicode inclusivity: font system supports both Unicode and Bijoy (SutonnyMJ/OMJ/SushreeMJ/TonnyBanglaMJ) encodings
- Scanned-to-searchable workflow: OCR integration makes image-based PDFs interactable
- Edit-then-save model: changes are transient until explicitly persisted, reducing cognitive load

**Visual anti-references:** No neobrutalist hard shadows, no gradient text, no single-sided decorative bars, no emoji-as-icons, no system display faces (Impact, Arial Black) outside their native platform.

## Colors

The system uses a neutral base with an accent applied sparingly to interactive elements.

- **Neutral bg:** `#faf7f2` â€” page background, card surfaces, form panels
- **Primary accent:** `#5a4958` â€” used for active tool indicators, focus rings, hover states
- **Text primary:** `#212529` â€” body and UI text
- **Text secondary:** `#6c757d` â€” secondary labels, placeholders, disabled states
- **Success:** `#28a745` â€” OCR complete, save confirmations
- **Error:** `#dc3545` â€” save failures, OCR errors
- **Warning:** `#ffc107` â€” attention items (bulk export confirmations)
- **Info:** `#17a2b8` â€” status messages, loading states

**Named rules:** The **One Voice Rule** â€” interactive elements should never use more than one accent color in a single stateful context (e.g., a button is either primary-accent or success, never both simultaneously).

## Typography

The system fonts prioritize native Windows rendering while supporting the full range of user needs.

- **Display / Hero:** `"Noto Sans Bengali", "Nirmala UI", "Segoe UI", "Arial", sans-serif` â€” used for page numbers, toolbar labels, modals
- **Body:** `"Noto Sans Bengali", "Nirmala UI", "Segoe UI", "Arial", sans-serif` â€” at 13-15px depending on DPI, 1.5 line-height, -0.02em tracking
- **Label-mono:** `"SF Mono", "Consolas", "Menlo", "Monaco", "Source Code Pro", monospace` â€” used in form field names, code-like values
- **Font scale ratio:** 1.2x between text sizes; display sizes increment by 1.4x

**Families:**
- **Unicode path:** `"Nirmala UI", "Vrinda", "Noto Sans Bengali", "Kalpurush", "SolaimanLipi", "Siyam Rupali"` â€” default for Bengali text
- **Bijoy path:** `"SutonnyMJ", "SutonnyOMJ", "SutonnySushreeMJ", "TonnyBanglaMJ"` â€” installed Bangja fonts for legacy workflows

**Application:** The `--pf-editor-font` CSS custom property on `document.documentElement` is the single source of truth for font application across the annotation editor layer.

## Layout

The page container is the primary grid element. Key structural patterns:

- **Page area:** Centered rectangular region within the viewer container; minimum 70% of viewport width, expands proportionally
- **Sidebar:** Collapsible panel on the left containing thumbnails, bookmarks, and form fields; width 240px collapsed, 40px hidden
- **Toolbar:** Fixed-height bar at top (varies by mode: ~32px view mode, ~44px editor mode); contains mode toggle, zoom controls, page navigation
- **Tool group:** Horizontal row below toolbar when in editor mode; contains tool icons (select, text, draw, highlight, signature, image)
- **Status bar:** Fixed height at bottom (24px); shows page info, zoom level, mode indicator, file name

**Responsive breakpoints (one ladder, widest first):**
- **â‰¥1440px:** wider sidebar (268px) and editor panel (320px); toolbar gets more air
- **1201â€“1439px:** default sizes (240px sidebar, 292px editor panel)
- **â‰¤1200 / â‰¤1180px:** the file name shrinks, then the brand tagline hides
- **â‰¤1080px:** narrow sidebar (216px) and editor panel (264px)
- **â‰¤980px:** the sidebar becomes an overlay behind the hamburger button, tool labels hide
- **â‰¤900px:** the editor tools float over the page
- **â‰¤640px:** compact top bar and toolbar for phone-width windows

The topbar hamburger is always visible and toggles the left sidebar at every window width:
on wide windows it hides/shows the sidebar column (the viewer takes the full width); on
â‰¤980px it slides the sidebar in/out as a drawer behind a scrim. The choice is remembered
in localStorage.

The toolbar never scrolls sideways: tools wrap onto a second row, so no tool hides.

**Spacing rhythm:** 8px base unit; vertical rhythm uses 4px increment for compact areas (form fields, tool icons) and 8px/16px for larger sections (page margins, sidebar padding).

## Elevation & Depth

The interface is predominantly flat with subtle ambient layering to establish hierarchy without skeuomorphic realism.

- **No structural shadows** â€” no `box-shadow` with offset and blur used as primary depth cues
- **Ambient low:** `0 1px 0 rgba(0,0,0,0.04)` â€” used on toolbar when active, on collapsed sidebar hover
- **Page surface:** Implicit through background color (`#faf7f2`) and slight viewport contrast; no shadow beneath the PDF rendering area
- **Focus ring:** `2px solid #5a4958` with `0 0 0 4px #faf7f2` â€” appears around interactive elements via `:focus-visible`

**Named rules:** The **Ambient-First Rule** â€” if a shadow is used, it must be ambient (low offset, soft blur) rather than structural (4px offset, 8px blur), and must carry a purpose beyond decoration.

## Shapes

Corner radius is used sparingly and consistently.

- **Default radius:** 4px â€” applied to toolbar buttons, form field inputs, modals
- **Card corners:** 8px â€” when cards are used as a structural pattern (not currently in use but reserved)
- **Circular elements:** 50% radius â€” for small status indicators (loading spinners, connection status)

**No decorative borders** â€” one-sided borders, pseudo-elements as decorative accents, or hard offset shadows (`4px 4px 0`) are banned outside a genuinely neobrutalist world (which PuthiBook is not).

## Components

### Toolbar

- **State:** Fixed to top of viewport; `display: flex; flex-wrap: nowrap; align-items: center;`
- **Dark/light mode:** Inherits from Electron's window appearance; no forced color schemes
- **Accent application:** Only the active mode toggle or selected tool gets the primary accent color
- **Hover/focus:** Background highlight on `hover`, `2px focus ring` on `focus-visible`
- **Disabled:** `opacity: 0.5; pointer-events: none;` on non-interactive items

### Mode Toggle Button

- **Labels:** "Switch to View mode" / "Switch to Editor mode" (aria-label)
- **State:** `aria-pressed="true"` when in editor mode
- **Visual:** Text label only; no icon-only toggle; color accent on active state

### Tool Selection

- **Active tool:** Gets `.active` class on the button element; text label shows tool name ("Select / Move", "Text", "Draw", etc.)
- **Keyboard focus:** `.active` class also applies via `:focus-visible` when navigated via Tab
- **Mutual exclusivity:** Only one tool can be active at a time; `setActiveTool()` manages class toggling

### Form Field Items

- **Class:** `.form-field-item` on `<li>`; `.form-field-head` on `<span>` container; `.form-field-type` on `<span>` for field type; `.form-field-name` on `<span>` for field name; `.form-field-value` on `<span>` for field value
- **States:** Hover (`background: #e9ecef`), focus (`border-color: #5a4958`), disabled (`opacity: 0.5`)
- **Typography:** Captions and secondary text in `text-sm` (smaller than body); mono font for field names

### Modals (Choice, File, Signature)

- **Overlay:** `backdrop-filter: blur(4px);` with `background: rgba(0,0,0,0.4)`
- **Padding:** `24px` vertical, `16px` horizontal
- **Radius:** 4px on modal container
- **Focus trap:** First input/button receives focus on open; `Esc` closes
- **Navigation:** Tab order follows logical flow; `Enter` confirms, `Esc` cancels

### Page Viewer Area

- **Background:** `#faf7f2` (light) or `#1e1e1e` (dark, follows system preference)
- **Selection highlight:** When text is selected, a semi-transparent background appears behind the text cells
- **Cursor:** `pointer` for tool icons, `text` for select mode on text, `crosshair` for draw mode
- **Current page indicator:** Thick accent underline (`2px solid #5a4958`) under the current page number in the pagination control

## Windows layout, overflow & stacking

- **Window:** the app opens at 1180 Ã— 800 and refuses to shrink below 900 Ã— 640, so every rule above that floor must stay usable.
- **Breakpoints:** one descending ladder, widest rule first: â‰¥1440px, â‰¤1200px, â‰¤1180px, â‰¤1080px, â‰¤980px, â‰¤900px, â‰¤640px, then `max-height: 760px`. The editor panel is 320px / 292px / 264px wide from wide to narrow.
- **Overflow:** the window never scrolls as a whole (`html`, `body` and `#app` are `overflow: hidden`). Only `#viewerContainer`, `.sidebar-list`, `#editor-sidebar`, `.form-field-list`, `.menu` and `.modal` scroll. The toolbar wraps instead of scrolling, so the file name and zoom stay reachable.
- **Long text:** the file name, the brand name and sidebar labels truncate with an ellipsis. A label never pushes a row wider.
- **Stacking:** use the `--z-*` tokens only. Page canvas 1, empty state 20, loading 25, annotation overlays 30â€“32, scrim 35, sidebar 40, editor sidebar 45, top bar 50, menus 60, floating panels 70, modals 100, toast 120.
- **Scrollbars:** 12px, thumb `#c7d5e5`, hover `#a7bcd4`, transparent track â€” the Windows look, not the Chromium default.
- **Motion:** hover and active transitions are 140â€“160ms; panels and modals enter in 160â€“220ms. Every animation stops on `prefers-reduced-motion: reduce`.

## Do's and Don'ts

### Do

- Use the `--pf-editor-font` CSS custom property for all font changes â€” never hard-code `font-family` in component styles
- Apply the primary accent (`#5a4958`) to active tool indicators and focus rings only
- Keep the page background `#faf7f2` or system-adaptive; never use gradients or images as the PDF rendering surface
- Support both Unicode and Bijoy Bangla font paths â€” the font selector toggles between them
- Use exponential ease-out (`cubic-bezier(0.4, 0, 0.2, 1)`) for all motion â€” default duration `280ms`
- Keep keyboard focus visible: `2px solid #5a4958` with `0 0 0 4px #faf7f2` focus ring
- Allow the sidebar to be collapsed â€” respect user workflow preferences
- Use the status bar for transient messages (not toast modals unless action is required)
- Test OCR with `eng` language pack; additional languages on user request

### Don't

- Use `box-shadow: 4px 4px 0` or any hard-offset shadow â€” these are banned
- Use gradient text or emoji as icons â€” draw or import SVG icons from a library instead
- Fixed `font-size` values in component styles â€” always respect `--pf-editor-font` and its fallbacks
- Layer multiple accent colors on a single interactive element â€” choose one per state context
- Use modals for tasks needing interruption or protected focus â€” inline patterns or modeless panels are preferred
- Let the page number indicator overflow its container â€” `pageInput` max is set to `pagesCount`
- Omit keyboard focus styles â€” `:focus-visible` rules are mandatory on all focusable elements
- Use `label` text that doesn't match the control's accessible name â€” labels and field names must be consistent
- Let toast messages persist beyond 4 seconds (default) or 2.8s (configured constant)
- Render text selection with browser defaults â€” the app applies its own highlight styling through the annotation layer
- Use `rgba(0,0,0,0.5)` or similar semi-transparent blacks for modals â€” the overlay uses the specified `rgba(0,0,0,0.4)` with `blur(4px)`
- Mix Bijoy and Unicode fonts in the same document â€” the system supports both but not mixed within one editing session

### Shadow Vocabulary

| Name | Value | Purpose |
|------|-------|---------|
| ambient-low | `0 1px 0 rgba(0,0,0,0.04)` | Toolbar active state, collapsed sidebar hover |
| focus-ring | `0 0 0 2px #5a4958, 0 0 0 4px #faf7f2` | Keyboard focus on interactive elements |

### Motion Vocabulary

| Name | Value | Purpose |
|------|-------|---------|
| ease-standard | `cubic-bezier(0.4, 0, 0.2, 1)` | Default easing for all transitions |
| duration-fast | `150ms` | Collapse/expand animations, hover states |
| duration-standard | `280ms` | Tool mode toggles, modal entrances/exits |
| duration-slow | `350ms` | Page transitions, OCR progress |

## Evidence on Hand

- Source code: `src/renderer.js` (primary UI logic), `src/components/{PdfViewer.js, Toolbar.js}`
- Brand assets: `assets/brand/` (logo, ICO, BRAND_GUIDELINES.md)
- Installer script: `build/installer.nsh` (electron-builder NSIS include; legacy NSIS script archived under `docs/reports/legacy/`)
- Sample PDF: `test.pdf` (used for UI testing)
- Package config: `package.json` (`build` section, electron-builder — defines platform, capabilities)
- Test artifacts: `test-artifacts/` (screenshots, e2e results)
- CSS custom property: `--pf-editor-font` (applied to `document.documentElement`)
- Color tokens: extracted from renderer.js color usage patterns
- Component anatomy: form-field-item, choice-option, tool-active, mode-toggle states
