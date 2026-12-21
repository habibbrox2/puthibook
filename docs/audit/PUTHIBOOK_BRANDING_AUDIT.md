# PuthiBook Branding Audit

**Date:** December 21, 2026
**Scope:** Every user-facing and configuration-level occurrence of the current brand.
**Brands found:** PuthiFlow (primary), PDF Craft / pdfcraft (Android heritage), PuthiFlow sample documents.

---

## 1. Old-Brand Inventory

### 1.1 Primary brand: PuthiFlow

| Category | Occurrences | Locations |
|---|---|---|
| Product display name | Window title, HTML title, topbar name, About, installer, shortcuts | `src/main.js`, `src/index.html`, `package.json`, `forge.config.js` |
| Executable / package name | `PuthiFlow.exe`, `puthiflow` npm name | `package.json`, `forge.config.js`, workflows |
| Brand assets | logo, logo-dark, mark, banner, animated logo, ICO, 9 icon PNG sizes | `assets/brand/` |
| Application identity | `com.puthiflow.app` (AppUserModelID + installer appId) | `src/main.js:23`, `package.json` |
| Shell integration | `PuthiFlow.Open`, `PuthiFlow.Combine`, `PuthiFlow.Convert`, `PuthiFlow.Integration` registry key | `src/shell-integration.js`, `build/installer.nsh` |
| Installer | `PuthiFlow-Setup-${version}.exe`, shortcut "PuthiFlow" | `package.json` nsis block |
| Release pipeline | artifact names, release title, tag message, SHA sums | `.github/workflows/*.yml` |
| Auto-update feed | GitHub repo `habibbrox2/puthiflow` | `package.json` publish block |
| Documentation | README, PRODUCT, DESIGN, CONTRIBUTING, CHANGELOG, docs tree | repository-wide |
| Sample content | "PuthiFlow sample document page N of 2" | `test.pdf`, `assets/sample/sample.pdf` |
| Tests | asset path expectations (`puthiflow-logo.svg`, `puthiflow.ico`) | `tests/branding.test.js`, `tests/brand-assets.test.js` |

### 1.2 Heritage brand: PDF Craft (Android)

| Item | Value | Location |
|---|---|---|
| Gradle namespace | `io.github.artcraftandroid.pdfcraft` | `puthiflow-android/android/app/build.gradle.kts:234` |
| applicationId | `io.github.puthiflow.pdfcraft` | `build.gradle.kts:239` |
| Version property prefix | `pdfcraft.versionCode` | `puthiflow-android/android/gradle.properties:17` |
| Signing secrets | `PDFCRAFT_KEYSTORE_BASE64`, `PDFCRAFT_KEYSTORE_PASSWORD`, `PDFCRAFT_KEY_ALIAS`, `PDFCRAFT_KEY_PASSWORD` | release workflow |
| Attribution | `ATTRIBUTION.md`, `ATTRIBUTION.toml`, `NOTICE`, `LICENSE-APACHE`, `LICENSE-MIT` | `puthiflow-android/` |

The Android module builds on the open-source PDF Craft application. Its package names and attribution files are part of upstream license compliance, not merely branding. Renaming them is a **compatibility and legal-attribution risk**, not a cosmetic change.

### 1.3 Other old product-facing names

Searched: `PdfMaster`, `PdfCraft`, `PDF Craft`. Result: no `PdfMaster`; `pdfcraft` appears only in the Android gradle identity, signing secret names and attribution, plus historic changelog references.

---

## 2. Brand Assets Present Today

`assets/brand/`:
- `puthiflow-logo.svg` (light wordmark), `puthiflow-logo-dark.svg`, `puthiflow-logo-animated.svg`
- `puthiflow-mark.svg` (symbol), `puthiflow-banner.svg`
- `puthiflow.ico` (multi-resolution)
- `icon-pngs/puthiflow-icon-{16,24,32,48,64,128,180,256,512}.png`
- `BRAND_GUIDELINES.md`

**New PuthiBook masters added during this work** (`assets/brand/puthibook/`):
- `puthibook-mark.svg` - symbol master (64-unit grid)
- `puthibook-icon.svg` - square application icon
- `puthibook-adaptive-foreground.svg`, `puthibook-adaptive-background.svg` - Android adaptive layers
- `puthibook-monochrome.svg` - themed/monochrome variant
- `puthibook.ico` - 7-resolution Windows ICO (16-256)
- `png/puthibook-mark-*.png`, `png/puthibook-icon-*.png` (16-512)
- Generator: `scripts/generate-puthibook-assets.py` (Pillow + headless Chrome/Edge rasterization, with built-in validation)

---

## 3. Findings by Class

### Branding inconsistency
- The HTML `<title>` still reads "PuthiFlow — Your Documents. Your Flow."
- The topbar displays the literal text "PuthiFlow" next to the old mark.
- The About surface and updater messages still say PuthiFlow.
- The installer `license` field points at `assets/brand/BRAND_GUIDELINES.md` (the old brand document).

### Compatibility risk
- `com.puthiflow.app` is used both as NSIS `appId` and Windows AppUserModelID. Changing it changes taskbar grouping, toast identity and update channel continuity.
- Registry keys `PuthiFlow.Integration` and per-extension verbs are registered by the installer and by the app itself; a rename without cleanup leaves orphaned verbs.
- Android `applicationId io.github.puthiflow.pdfcraft` binds to signing certificate and existing installs.
- Auto-updater is bound to GitHub repo `habibbrox2/puthiflow`.

### Security risk
- `verifyUpdateCodeSignature: false` in the NSIS config: updates are not signature-verified (documented owner-level risk).
- Installers are unsigned.

### Technical debt
- Electron 30 is outside its support window.
- Brand palette duplicated between CSS custom properties and SVG assets.

### Unverified assumption
- GitHub repository rename availability (`puthibook` repo name) has not been checked - requires network verification and owner approval.

---

## 4. Migration Decision Summary

**Keep for compatibility (do not change now):**
- Android `applicationId` (until a store/update plan is approved).
- Android gradle `namespace` and PDF Craft attribution (license obligation).
- Existing GitHub repo name until approval.

**Rename with migration support:**
- Display name, window/HTML titles, docs, shortcuts.
- Installer artifact name and workflow artifact names.
- Windows AppUserModelID + appId (requires documented upgrade path; old and new installs can coexist).
- Shell integration verbs + registry key (installer must delete old keys - already modeled in `build/installer.nsh`).

**Replace with asset swap:**
- ICO, PNGs, logo SVGs, favicon, Android launcher assets (already generated).
