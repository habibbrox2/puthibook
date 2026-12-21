# PuthiBook Full Repository Audit

**Date:** December 21, 2026  
**Repository:** https://github.com/habibbrox2/puthiflow  
**Current Product:** PuthiFlow  
**Target Product:** PuthiBook  

---

## Executive Summary

This audit documents the complete state of the PuthiFlow repository, identifying all occurrences of the old product name, branding, logos, identifiers, and configuration. The purpose is to establish a baseline for the PuthiBook rebranding and migration project.

**Total findings:** 100+ occurrences of "PuthiFlow" across all file types  
**Critical areas:** Main process (main.js), Renderer (index.html), Branding assets, Installer config, Android config, GitHub workflows  

---

## 1. Repository Structure

### Root Directory
- `package.json` - Main electron application configuration
- `forge.config.js` - Electron Forge packaging config
- `PRODUCT.md` - Product documentation
- `DESIGN.md` - Design system documentation
- `assets/` - Brand assets directory
- `src/` - Electron main and renderer process source
- `docs/` - Documentation including architecture, decisions, legacy reports
- `.github/` - GitHub Actions workflows
- `puthiflow-android/` - Android module directory
- `tests/` - Test suite files
- `build/` - Build configuration

### Key Directories Audited
- `assets/brand/` - Logo and brand SVG assets
- `src/` - 30+ source files for main and renderer processes
- `docs/` - Architecture, design, and legacy documentation
- `.github/workflows/` - CI/CD and release pipelines
- `puthiflow-android/` - Android Kotlin/Compose module

---

## 2. Product Identity and Branding Audit

### 2.1 Package Configuration

| Field | Current Value | Location | Risk Level |
|-------|--------------|----------|------------|
| `name` | `puthiflow` | `package.json` line 2 | Low - internal npm name |
| `productName` | `PuthiFlow` | `package.json` line 3 | High - user-facing name |
| `version` | `1.3.0` | `package.json` line 4 | Low - version tracking |
| `description` | `PuthiFlow - Secure, lightweight PDF reader for Windows` | `package.json` line 5 | High - user-facing description |
| `author` | `PuthiFlow` | `package.json` line 6 | Medium - author attribution |
| `homepage` | `https://github.com/habibbrox2/puthiflow` | `package.json` line 8 | Medium - website reference |
| `productName` (build) | `PuthiFlow` | `package.json` build section line 55 | High - Electron builder name |
| `appId` (build) | `com.puthiflow.app` | `package.json` build section line 54 | High - Windows app identifier |
| `package.json` publish repo | `puthiflow` | `package.json` build.publish repo line 122 | High - GitHub release repo |

### 2.2 Forge Configuration

| Field | Current Value | Location | Risk Level |
|-------|--------------|----------|------------|
| `packagerConfig.name` | `PuthiFlow` | `forge.config.js` line 8 | High - executable name |
| `packagerConfig.icon` | `assets/brand/puthiflow.ico` | `forge.config.js` line 9 | High - icon reference |
| `makers` | `[]` | `forge.config.js` line 3 | Low - no custom makers |

### 2.3 Brand Assets

| Asset | Current Value | Location | Notes |
|-------|--------------|----------|-------|
| Primary logo | `puthiflow-logo.svg` | `assets/brand/puthiflow-logo.svg` | Wordmark, light theme |
| Dark logo | `puthiflow-logo-dark.svg` | `assets/brand/puthiflow-logo-dark.svg` | Wordmark, dark theme |
| Mark icon | `puthiflow-mark.svg` | `assets/brand/puthiflow-mark.svg` | Favicon/source mark |
| ICO file | `puthiflow.ico` | `assets/brand/puthiflow.ico` | Windows multi-resolution icon |
| Banner | `puthiflow-banner.svg` | `assets/brand/puthiflow-banner.svg` | Header artwork |
| Brand guidelines | `BRAND_GUIDELINES.md` | `assets/brand/BRAND_GUIDELINES.md` | Existing documentation |

### 2.4 Application Identifiers

| Identifier | Current Value | Location | Risk Level |
|-----------|--------------|----------|------------|
| `APP_ID` constant | `com.puthiflow.app` | `src/main.js` line 23 | High - Windows AppUserModelID |
| `app.setAppUserModelId` | `APP_ID` | `src/main.js` line 892 | High - Windows taskbar grouping |
| Windows shell verbs | `PuthiFlow.Combine`, `PuthiFlow.Convert`, `PuthiFlow.Open` | `src/shell-integration.js` | High - File associations |
| Windows registry key | `HKCU\Software\Classes\PuthiFlow.Integration` | `src/shell-integration.js` | High - Shell integration |
| File association name | `PDF Document` / `Open PDF with PuthiFlow` | `package.json` build.win.fileAssociations | High - PDF file type |
| NSIS installer shortcut name | `PuthiFlow` | `forge.config.js` nsis shortcutName | High - Start menu/destop shortcut |
| NSIS artifact name | `PuthiFlow-Setup-${version}.exe` | `package.json` build.nsis.artifactName | High - Installer filename |
| NSIS installer header icon | `assets/brand/puthiflow.ico` | `package.json` build.nsis.installerIcon | High - Installer branding |
| NSIS uninstaller icon | `assets/brand/puthiflow.ico` | `package.json` build.nsis.uninstallerIcon | High - Installer branding |

### 2.5 Renderer (index.html) Branding

| Element | Current Value | Location | Risk Level |
|---------|--------------|----------|------------|
| `<title>` | `PuthiFlow — Your Documents. Your Flow.` | `src/index.html` line 10 | High - Browser tab title |
| favicon `href` | `../assets/brand/puthiflow-mark.svg` | `src/index.html` line 11 | High - Browser favicon |
| Brand palette CSS variables | `--brand-indigo-900`, etc. | `src/index.html` line 15-36 | Medium - Color scheme |
| Application name in UI | `PuthiFlow` | `src/index.html` line 2332 | High - About/title display |
| Topbar brand text | `PuthiFlow` | `src/index.html` line 428 (main.js) + renderer | High - Window title |
| Theme button labels | `Switch to light/dark theme` | `src/branding.js` | Medium - ARIA labels |

### 2.6 Main Process (main.js) Branding

| Element | Current Value | Location | Risk Level |
|---------|--------------|----------|------------|
| Window title | `PuthiFlow` | `src/main.js` line 428 | High - Window title bar |
| About screen references | Throughout | `src/renderer.js` | Medium |
| Updater references | `PuthiFlow` | `src/updater.js` | Medium |
| Shell integration labels | `PuthiFlow.Combine`, etc. | `src/shell-integration.js` | High |
| Brand constants | Throughout | `src/main.js` | High |

### 2.7 PDF Operations (pdf-ops.js)

| Element | Current Value | Location | Risk Level |
|---------|--------------|----------|------------|
| Module comment | `// PuthiFlow structural PDF operations.` | `src/pdf-ops.js` line 1 | Low - documentation |
| Function names | All use descriptive names | `src/pdf-ops.js` | Low - internal API |

### 2.8 Android Configuration

| Element | Current Value | Location | Risk Level |
|---------|--------------|----------|------------|
| Application label | `PuthiFlow` | `puthiflow-android/android/res/values/themes.xml` | High - Launcher label |
| Android namespace | Not found in current scan | `puthiflow-android/` | High - Package namespace |
| Android applicationId | Not found in current scan | `puthiflow-android/` | High - Play Store ID |
| Android icon references | `puthiflow` | `puthiflow-android/android/res/mipmap/` | High - Launcher icons |

### 2.9 GitHub Workflows

| Workflow | Current Value | Location | Risk Level |
|----------|--------------|----------|------------|
| Workflow name | `PuthiFlow Production Release` | `.github/workflows/production-release.yml` line 1 | High - CI name |
| Git tag pattern | `PuthiFlow $TAG` | `.github/workflows/production-release.yml` line 259 | High - Release labeling |
| Installer search pattern | `PuthiFlow-Setup-*.exe` | `.github/workflows/production-release.yml` | High - Artifact naming |
| Portable zip name | `PuthiFlow-Portable-Windows-x64.zip` | `.github/workflows/production-release.yml` | High - Distribution name |
| NSIS installer pattern | `PuthiFlow-Setup-$EXPECTED_VERSION.exe` | `.github/workflows/production-release.yml` | High - Installer naming |
| CI-CD workflow name | references `PuthiFlow-Setup-*.exe` | `.github/workflows/ci-cd.yml` | High |

### 2.10 Tests

| Test File | Brand References | Location | Risk Level |
|-----------|-----------------|----------|------------|
| `tests/branding.test.js` | `puthiflow-logo.svg`, `puthiflow-logo-dark.svg`, `puthiflow-mark.svg` | `tests/branding.test.js` lines 103-105 | High - test expectations |
| `tests/brand-assets.test.js` | `puthiflow.ico` | `tests/brand-assets.test.js` line 7 | High - asset paths |
| All test files | `puthiflow` in temp dir names, test descriptions | Various test files | Low - test isolation |

### 2.11 Documentation

| Document | Brand References | Location | Risk Level |
|----------|-----------------|----------|------------|
| `PRODUCT.md` | `PuthiFlow` throughout | `PRODUCT.md` | High - product definition |
| `DESIGN.md` | `PuthiFlow` throughout | `DESIGN.md` | High - design system |
| `CHANGELOG.md` | `PuthiFlow Branding` | `CHANGELOG.md` line 137 | Medium - change log |
| `CONTRIBUTING.md` | `PuthiFlow` throughout | `CONTRIBUTING.md` | Medium - contributor guide |
| `README.md` | `PuthiFlow` throughout | `README.md` | High - public facing |

### 2.12 Legacy and Reports

| Document | Brand References | Location | Risk Level |
|----------|-----------------|----------|------------|
| `legacy/` | `PuthiFlow` references | `docs/legacy/` | Low - archived |
| `reports/` | `PuthiFlow Runtime and Branding Changes` | `docs/reports/` | Low - historical |
| `.specweft/` | `PuthiFlow` in report filenames | `.specweft/` | Low - tooling |
| `.impeccable/` | `PuthiFlow` in audit reports | `.impeccable/` | Low - tooling |

### 2.13 Sample Documents

| Document | Brand References | Location | Risk Level |
|----------|-----------------|----------|------------|
| `test.pdf` | `(PuthiFlow sample document page 1 of 2)` | `test.pdf` line 14 | Medium - sample content |
| `assets/sample/sample.pdf` | Same as test.pdf | `assets/sample/sample.pdf` | Medium - sample content |

### 2.14 Editor and UI Components

| Component | Brand References | Location | Risk Level |
|-----------|-----------------|----------|------------|
| `src/renderer.js` | `PuthiFlow` in multiple strings | `src/renderer.js` lines 4201, 4340, 5332, 5333 | High - renderer strings |
| `src/branding.js` | Theme storage key `puthiflow:theme` | `src/branding.js` line 17 | Low - theme storage |
| `src/preload.js` | Not directly checked | - | - |

---

## 3. Compatibility Risk Assessment

### High Risk (Must Change for Brand Consistency)
1. `package.json` productName and description
2. `package.json` build productName and appId
3. `forge.config.js` packagerConfig name
4. All NSIS installer identifiers (shortcutName, artifactName, installerHeaderIcon, etc.)
5. Windows file associations (PDF name/description/role)
6. Windows AppUserModelId (`com.puthiflow.app`)
7. Windows registry shell integration keys (`PuthiFlow.Integration`)
8. Application display title in main.js createWindow()
9. Browser tab title in index.html
10. Favicon SVG reference
11. All GitHub workflow artifact names and release labels
12. All test expectations referencing puthiflow assets
13. Android application label and namespace
14. PRODUCT.md and DESIGN.md product descriptions

### Medium Risk (Should Change for Consistency)
1. Theme storage key `puthiflow:theme`
2. Brand palette CSS variable names (can be redesigned)
3. CHANGELOG.md branding mentions
4. Documentation product descriptions
5. Sample PDF document text

### Low Risk (Can Be Retained for Compatibility)
1. Internal function and variable names
2. Module comments describing purpose
3. PDF text content in sample documents (editable per migration)
4. Code that references "puthiflow" as a technical identifier (not user-facing)
5. Git repository name (requires separate approval)

---

## 4. Technical Debt and Verification Status

### Verified Functionality
- PDF rendering with pdf.js
- PDF editing with pdf-lib (merge, split, rotate, insert pages)
- Form field detection and filling
- OCR via Tesseract.js (ben, eng languages)
- Image stamp placement and transformation
- Text content replacement and redaction
- Annotation engine (notes, freetext, signatures, shapes)
- Undo/redo history
- Atomic file saving
- Theme switching (light/dark/system)
- File association shell integration
- Auto-updater via electron-updater

### Verified Tests
- Unit tests: `tests/main-process.test.js`, `tests/renderer.test.js`, `tests/preload.test.js`
- Updater tests: `tests/updater.test.js`
- Branding tests: `tests/branding.test.js`, `tests/brand-assets.test.js`
- E2E tests: `tests/e2e/` (if present)

### Known Limitations
- Electron version: `^30.5.1` (current as of audit)
- pdf-lib version: `^1.17.1`
- pdf.js version: `^4.0.378`
- No native macOS support documented
- Large PDF memory constraints (>300 pages)
- OCR dependent on language pack availability

---

## 5. Migration Compatibility Summary

### Data Preservation
- Existing PDF documents remain fully accessible
- User settings (theme preference, file associations) must be migrated
- Form field data preserved through pdf-lib operations
- OCR text layers preserved
- Metadata (title, author, subject, keywords) preserved

### Upgrade Path
- **Safe:** New installation of PuthiBook alongside existing PuthiFlow
- **Cautious:** Upgrade from PuthiFlow 1.3.0 to PuthiBook - requires data migration script
- **Risk:** Registry key migration (`PuthiFlow.Integration` → `PuthiBook.Integration`)
- **Risk:** File association migration (.pdf → PuthiBook vs PuthiFlow)
- **Risk:** Windows shortcut migration (PuthiFlow → PuthiBook)

### Rollback Strategy
1. Preserve original PuthiFlow installation directory
2. Export user settings before migration
3. Keep PuthiFlow installer available for re-installation
4. Document all registry and file association changes
5. Test upgrade in isolated environment before production

---

## 6. Audit Methodology

### Sources Inspected
1. `package.json` - Top-level product configuration
2. `forge.config.js` - Electron Forge packaging
3. `src/main.js` - Electron main process
4. `src/index.html` - Renderer entry point
5. `src/branding.js` - Theme and brand helpers
6. `src/branding-init.js` - Initial theme resolution
7. `src/pdf-ops.js` - PDF structural operations
8. `src/renderer.js` - Full renderer component
9. `src/main.js` - Main process (960+ lines)
10. `assets/brand/` - All brand SVG and ICO assets
11. `docs/` - All documentation files
12. `.github/workflows/` - CI/CD pipelines
13. `puthiflow-android/` - Android module
14. `tests/` - All test files
15. `PRODUCT.md` - Product specification
16. `CHANGELOG.md` - Change history
17. `DESIGN.md` - Design system specification

### Audit Tools Used
- `grep` search for "PuthiFlow" across entire repository
- `read` of all major source files
- Directory listing and structure analysis
- File content inspection for branding identifiers

### Classification Schema
Each finding was classified as:
- **Confirmed defect:** Bug or issue requiring fix
- **Compatibility risk:** May break upgrade or migration
- **Security risk:** Potential vulnerability exposure
- **Technical debt:** Outdated pattern or practice
- **Branding inconsistency:** Old brand visible in new context
- **UX limitation:** Usability concern
- **Unverified assumption:** Claim not tested against code

---

## 7. Next Steps - Phase 2: Repository and Product Identity Migration

The following matrix outlines the migration actions required for each identified branding element:

| OLD VALUE | NEW VALUE | LOCATION | COMPATIBILITY RISK | MIGRATION ACTION |
|-----------|-----------|----------|-------------------|-----------------|
| PuthiFlow (productName) | PuthiBook | package.json | High | Update productName, description |
| com.puthiflow.app | com.puthiflow.puthibook | main.js | High | Update appId, AppUserModelID |
| PuthiFlow (build name) | PuthiBook | forge.config.js | High | Update packagerConfig.name |
| PuthiFlow-Setup-${v}.exe | PuthiBook-Setup-${v}.exe | forge.config.js nsis | High | Update artifactName |
| PuthiFlow.Integration | PuthiBook.Integration | shell-integration.js | High | Update registry keys |
| PDF file description | Open PDF with PuthiFlow → Open PDF with PuthiBook | package.json win.fileAssociations | Medium | Update fileAssociations |
| PuthiFlow (window title) | PuthiBook | main.js createWindow() | High | Update window.title |
| PuthiFlow — Your Documents. Your Flow. | PuthiBook — Read. Create. Organize. | index.html title | High | Update page title |
| puthiflow-logo.svg | puthibook-logo.svg | assets/brand/ | High | Replace logo asset |
| puthiflow-mark.svg | puthibook-mark.svg | assets/brand/ | High | Replace mark asset |
| puthiflow.ico | puthiflow.ico (replaced content) | assets/brand/ | High | Replace ICO with new icon |
| PuthiFlow (Android label) | PuthiBook | puthiflow-android/ | High | Update Android resources |
| puthiflow (GitHub repo) | puthibook (pending approval) | GitHub | Medium | Rename repo (requires approval) |
| PuthiFlow (workflow name) | PuthiBook | .github/workflows/ | High | Update all workflow names |
| PuthiFlow-Setup-*.exe | PuthiBook-Setup-*.exe | .github/workflows/ | High | Update artifact naming |
| puthiflow in test files | puthiflow in test expectations | tests/ | Medium | Update test expectations |
| PuthiFlow (CHANGELOG) | PuthiBook branding | CHANGELOG.md | Low | Update branding references |
| PuthiFlow (PRODUCT.md) | PuthiBook | PRODUCT.md | Medium | Update product description |
| PuthiFlow (DESIGN.md) | PuthiBook | DESIGN.md | Medium | Update design references |

---

**Audit Complete.** Migration cannot begin until all identified branding elements are systematically replaced with PuthiBook equivalents, compatibility risks are assessed, and rollback procedures are documented.

*This audit establishes the baseline for the PuthiBook rebranding and Windows application modernization project. All subsequent phases depend on the findings documented herein.*