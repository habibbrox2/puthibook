# PuthiBook Brand Guidelines

**Version:** 1.0 (draft)
**Date:** December 21, 2026
**Status:** Working guidance. No legal trademark clearance is claimed - see section 8.

---

## 1. Brand Core

| Element | Value |
|---|---|
| Name | **PuthiBook** |
| Wordmark casing | "PuthiBook" always - capital P, capital B, no space |
| Tagline | **Read. Create. Organize.** |
| Descriptor | Professional PDF and document workspace |
| Personality | Professional, modern, minimal, premium, trustworthy, lightweight, Bangla-friendly, international-ready |

**Name meaning:** *Puthi* (পুথি) - Bengali for book/manuscript - joined with *Book*. The name is intentionally bilingual: it reads naturally to both Bengali and international audiences.

## 2. Logo System

### 2.1 Construction (the mark)
Canonical geometry is Concept A3 (owner-selected):
- Grid: 64 x 64 units. Spine gap: x = 31..33 (2 units of negative space).
- Outer top corners are the highest points (x = 13 and 51, y = 13); top edges slope down to the spine notch (y = 22).
- Outer edges are vertical (y 13..40); bottom edges slope down to a centre point at (32, 47).
- A violet diamond (8 x 9 units) is attached at that centre point, hanging to y = 55.

| Path | Fill | Role |
|---|---|---|
| Left page | `#2563EB` | Electric blue |
| Right page | `#22D3EE` | Cyan |
| Diamond | `#8B5CF6` | Violet accent at the spine base |

On dark fields the page fills lift one step: `#3B82F6`, `#22D3EE`, kite `#A78BFA`.

### 2.2 Clear space and minimum sizes
- Clear space on every side: **25% of the mark height** (minimum 8 units on the master grid).
- Minimum sizes: mark 16 px; icon 16 px; wordmark 96 px wide.
- Below 24 px the violet kite may be omitted (it is sub-pixel); the two page shapes must remain.

### 2.3 Approved variants
Symbol (mark), square icon, monochrome, Android adaptive foreground/background. See `PUTHIBOOK_ASSET_SPECIFICATION.md`.

### 2.4 Misuse - never
- Stretch, skew, rotate or recolor the mark.
- Add gradients, shadows, bevels, outlines or glows.
- Place text inside the mark or the mark inside the wordmark.
- Use the mark on a low-contrast background of the same hue family.
- Reconstruct the mark from a screenshot or raster.

## 3. Color Palette

### Core
| Token | Hex | Use |
|---|---|---|
| Navy 900 | `#0B1B3A` | Icon field, dark surfaces, headers |
| Navy 700 | `#16294D` | Dark raised surfaces |
| Blue 600 | `#2563EB` | Primary accent (light surfaces) |
| Blue 500 | `#3B82F6` | Primary accent (dark surfaces) |
| Cyan 400 | `#22D3EE` | Secondary accent, highlights |
| Violet 500 | `#8B5CF6` | Focus/selection accent, sparingly |
| Violet 400 | `#A78BFA` | Violet on dark |

### Supporting neutrals
| Token | Hex | Use |
|---|---|---|
| Paper | `#FFFFFF` | Base surface (light) |
| Mist | `#F4F7FB` | App background (light) |
| Line | `#DCE5EF` | Hairlines |
| Ink | `#0F172A` | Primary text |
| Slate | `#5B6B85` | Secondary text |
| Success | `#059669` | Positive state |
| Warning | `#D97706` | Caution state |
| Danger | `#DC2626` | Error state |

Contrast rule: body text >= 4.5:1; large text and UI components >= 3:1. Blue 500 is not permitted as text on Paper (fails AA); use Blue 600 `#2563EB` on light and Blue 400-500 on Navy only.

## 4. Typography

| Role | Latin | Bangla |
|---|---|---|
| UI / body | Segoe UI (Windows native), fallback Inter | Noto Sans Bengali (bundled) |
| Wordmark | Geometric sans, heavy weight, tight tracking | - |

Do not ship a new Latin font dependency without license review. The bundled Bengali font is OFL (`assets/fonts/OFL.txt`).

## 5. Voice and Copy
- Short, active, calm. "Open a document", not "Please click here in order to open".
- Never promise unimplemented features.
- The About screen may say: "PuthiBook - formerly PuthiFlow" during the migration window (owner decision).

## 6. Theme Rules
- Light, Dark and System.
- Dark mode is attribute-driven (`data-theme="dark"`), the media query is only the default.
- Document rendering (PDF canvas) must never change with theme - only chrome.

## 7. Accessibility
- All interactive elements reachable by keyboard, visible focus ring (3:1 against adjacent colors).
- Icon-only buttons carry `aria-label`; state changes announced via live regions.
- Motion respects `prefers-reduced-motion`.

## 8. Name Research - What Has and Has Not Been Verified

**Checked (web search, 2026-12-21), name-collision spot check:**
- No existing software product named exactly "PuthiBook" was found.
- Adjacent Bengali reading brands using the same root exist and represent the main confusion risk:
  - **Puthi** - Android ebook library app (`com.puthi.banglaboi`).
  - **Puthika** - ebook/audiobook app by Puthika Technologies LLC, Dhaka (`puthika.com.bd`).
  - **Puthi Bangla OCR** - OCR software by NIBiz Soft.
- Conclusion: the "Puthi" root is actively used in the Bengali book/reading software space. PuthiBook is distinct as a full name, but differentiation must lean on the "Book" half and the visual identity. A formal clearance search is still required.

**Not verified (no authoritative evidence obtained):**
- Trademark clearance in any market.
- GitHub repository name availability (`puthibook`).
- Domain availability.

Do not claim clearance. Before public launch, run a trademark search (e.g., USPTO TESS, EUIPO, WIPO Global Brand DB) and a domain/repo availability check.
