# PuthiBook Asset Specification

**Version:** 1.0
**Date:** December 21, 2026
**Master location:** `assets/brand/puthibook/`
**Generator:** `scripts/generate-puthibook-assets.py` (Pillow + headless Chrome/Edge)

---

## 1. Source Masters (editable vector)

| Asset | File | Format | Status |
|---|---|---|---|
| Symbol / mark | `puthibook-mark.svg` | SVG, 64-unit grid | Done |
| Square application icon | `puthibook-icon.svg` | SVG, 256 | Done |
| Android adaptive foreground | `puthibook-adaptive-foreground.svg` | SVG, 108dp | Done |
| Android adaptive background | `puthibook-adaptive-background.svg` | SVG, 108dp | Done |
| Monochrome / themed icon | `puthibook-monochrome.svg` | SVG, 64 | Done |

## 2. Raster Outputs

| Asset | File(s) | Sizes | Status |
|---|---|---|---|
| Mark PNG family | `png/puthibook-mark-*.png` | 16, 24, 32, 48, 64, 128, 256, 512 | Done |
| Icon PNG family | `png/puthibook-icon-*.png` | 16, 24, 32, 48, 64, 128, 256, 512 | Done |
| Windows ICO | `puthibook.ico` | 16, 24, 32, 48, 64, 128, 256 | Done |
| Android legacy launcher | `mipmap-{m,h,xh,xxh,xxxh}dpi/ic_launcher.png` | 48-192 | Done (not yet wired) |
| Android round launcher | `mipmap-*/ic_launcher_round.png` | 48-192 | Done (not yet wired) |
| Android adaptive layers | `mipmap-*/ic_launcher_foreground.png`, `ic_launcher_background.png` | 108-432 | Done (not yet wired) |

## 3. Still Required

| Asset | Target | Notes |
|---|---|---|
| Horizontal wordmark | SVG | Needs wordmark typography (PuthiBook + mark) |
| Vertical wordmark | SVG | Stacked lockup |
| Light-background logo | SVG | Mark + dark wordmark |
| Dark-background logo | SVG | Mark + light wordmark |
| Favicon | `favicon.ico` / SVG | From mark |
| Website banner | SVG/PNG | 1200x630 or 1600x900 |
| GitHub social preview | PNG | 1280x640 |
| Splash artwork | SVG/PNG | Startup overlay |
| Installer artwork | BMP | NSIS header/sidebar |
| About screen artwork | SVG/PNG | In-app |

## 4. Conventions

- **Naming:** `puthibook-<role>-<variant>.<ext>`; sizes as suffixes (`-16`).
- **Color:** flat fills only; no gradients, no shadows in masters.
- **Background policy:** mark masters are transparent; icon masters carry the navy field.
- **Safe zones:** Android foreground keeps the symbol inside the central 66dp of 108dp; Windows ICO art keeps 10% padding at 16px.
- **Validation:** every generated raster is checked for exact dimensions, non-blank alpha and successful ICO frame embedding by the generator script (`python scripts/generate-puthibook-assets.py`).
- **Never** derive production assets from screenshots; always regenerate from the SVG masters.
