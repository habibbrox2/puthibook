# PuthiBook Android Audit

**Date:** December 21, 2026
**Subproject:** `puthiflow-android/` (Rust workspace + Gradle/Compose app)
**Heritage:** derived from the open-source PDF Craft application (see `puthiflow-android/ATTRIBUTION.md`, `NOTICE`, `LICENSE-APACHE`, `LICENSE-MIT`).

---

## 1. Verified Identity

| Item | Value | Source |
|---|---|---|
| Gradle namespace | `io.github.artcraftandroid.pdfcraft` | `android/app/build.gradle.kts:234` |
| applicationId | `io.github.puthiflow.pdfcraft` | `android/app/build.gradle.kts:239` |
| Debug suffix | `.debug` | `build.gradle.kts:260` |
| Version code | `pdfcraft.versionCode` = 1030499 | `android/gradle.properties:17` |
| Version name | `pdfcraft.version` | `gradle.properties` |
| Launcher label | `@string/app_name` | `AndroidManifest.xml:24` |
| FileProvider authority | `${applicationId}.files` | `AndroidManifest.xml:66` |
| Open-with labels | `@string/open_with` | `AndroidManifest.xml:41,50` |

## 2. Build and Toolchain

- Kotlin + Jetpack Compose UI (`apps/`, `android/`).
- Rust crates in the workspace (`Cargo.toml`, `crates/`) consumed through FFI (see `vendor/`).
- Release signing via repository secrets named `PDFCRAFT_KEYSTORE_BASE64`, `PDFCRAFT_KEYSTORE_PASSWORD`, `PDFCRAFT_KEY_ALIAS`, `PDFCRAFT_KEY_PASSWORD`; a production release fails rather than ship a debug-signed APK when they are missing.
- CI: signed release APKs are built through the `build-android` job in `.github/workflows/production-release.yml`, dispatched manually from `main`.
- Fastlane metadata present (`fastlane/`).

## 3. Branding State

| Surface | Current | Required |
|---|---|---|
| Launcher label | `@string/app_name` (value to confirm in `res/values/strings.xml`) | PuthiBook |
| Adaptive icon | `mipmap-anydpi/ic_launcher.xml` -> `@drawable/ic_launcher_tile` inset 18dp on `@color/ic_launcher_background` | Wire to new PuthiBook layers |
| Splash | existing theme-based splash | PuthiBook field |
| Notifications / About | in-app strings | PuthiBook |
| Store artwork | fastlane metadata | PuthiBook |

### Generated PuthiBook launcher assets (this work)
`puthiflow-android/android/app/src/main/res/mipmap-{mdpi..xxxhdpi}/`:
- `ic_launcher.png` (48-192), `ic_launcher_round.png`
- `ic_launcher_foreground.png`, `ic_launcher_background.png` (108dp family)

**Not yet wired:** `mipmap-anydpi/ic_launcher.xml` still points at the legacy `@drawable/ic_launcher_tile` + `@color/ic_launcher_background`. To complete Android branding, update that XML to the new foreground/background layers and set `ic_launcher_background` to `#0B1B3A`. This is a pending, approved-scope change - not done in this pass because it alters the shipped Android icon path.

## 4. Compatibility Findings

### Confirmed constraints
1. **applicationId must be preserved** (`io.github.puthiflow.pdfcraft`) for existing installs and signing continuity. Changing it creates a second app on devices and abandons the update path.
2. **Gradle namespace is not user-visible.** Renaming it is a build-time refactor requiring Kotlin package moves; it provides no user value and risks the Rust/FFI JNI symbol table. Recommend: retain until a dedicated refactor.
3. **Attribution obligations.** PDF Craft upstream attribution files must remain regardless of product renaming.
4. **Signing secret names** (`PDFCRAFT_*`) are CI configuration, not product identity. Renaming them requires coordinated secret updates - recommend keeping.

### Risks
- **Signing risk:** any keystore change breaks update continuity. Must be verified against the existing release keystore.
- **Label change** is safe and independent of applicationId.
- **Adaptive icon XML change** is safe but affects all API 26+ launchers; the legacy PNGs cover older APIs.

## 5. Classification

| Finding | Class |
|---|---|
| Launcher label still PuthiFlow-family | Branding inconsistency |
| Adaptive icon XML points to legacy drawable | Branding inconsistency |
| applicationId contains `puthiflow` | Compatibility risk (retain) |
| namespace/attribution PDF Craft naming | Compatibility + legal (retain) |
| PDFCRAFT_* signing secret names | Technical debt (retain) |
| Splash/About/notification strings not yet rebranded | Branding inconsistency |
| Play/App Store artwork not yet updated | Branding inconsistency |
