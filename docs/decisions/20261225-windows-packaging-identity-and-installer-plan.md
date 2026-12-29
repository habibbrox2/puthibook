# ADR: Windows packaging identity and installer transition (D2/D3)

- Date: 2026-12-25
- Status: proposed / blocked on Windows installer smoke evidence

## Context

Phase 2 requires (D2) a Windows installer choice — MSI/portable based on PdfCraft
packaging only if clean install, upgrade from PuthiBook `1.4.20`, shortcuts, and
uninstall checks pass, otherwise adapt NSIS — and (D3) preservation of
`com.puthibook.app`, PuthiBook artifact names, PuthiBook shell integration and
cleanup of legacy `PuthiFlow.*` registry keys.

The current shipping PuthiBook 1.4.20 installer is electron-builder NSIS
(per-user, `%LOCALAPPDATA%\Programs\PuthiBook`, `PuthiBook-Setup-<version>.exe`,
HKCU `PuthiBook.*` shell verbs, legacy `PuthiFlow.*` cleanup in
`build/installer.nsh` and `src/shell-integration.js`). The native Windows app
(`apps/puthibook`) is built by Cargo; `packaging/windows` contains the upstream
PdfCraft WiX v5 MSI + portable packaging sources.

## Decision (groundwork implemented, final choice pending smoke tests)

1. Adapted `packaging/windows` to PuthiBook identity:
   - `puthibook.wxs` (renamed from `pdfcraft.wxs`): Package/Manufacturer
     `PuthiBook`, new UpgradeCode `2E609CA0-2F9D-41C5-9487-F128E285B52B`
     (never reuses the upstream PdfCraft code), PuthiBook ARP URLs pointing to
     `habibbrox2/puthibook`, UI `PuthiBookInstallerUI`, payload `puthibook.exe`
     only (no `puthibook-cli.exe`, no `LICENSE-document.txt`), PuthiBook
     shortcuts/registry (`Software\Classes\PuthiBook.Document`,
     `Applications\puthibook.exe`, `Software\PuthiBook\Capabilities`,
     `Software\PuthiBook\Shortcuts`, `PuthiBook.Edit` / `PuthiBook.Combine` /
     `PuthiBook.CreatePdf` verbs).
   - `installer-ui.wxs` re-branded through the same PuthiBook substitutions.
   - `install-policy.json` updated: id/name `puthibook`/`PuthiBook`, new
     upgradeCode, icon `assets/brand/puthibook/puthibook.ico`, payload list
     without CLI/document licence, registry expectations matching the WXS.
   - `package.ps1`: builds `-p puthibook` only, checks/copies/signs only
     `puthibook.exe`, outputs `puthibook-<version>-windows-<arch>.msi` and
     `puthibook-<version>-windows-<arch>-portable.zip`, still runs
     `cargo xtask models` and font-notice staging.
   - `nightly.ps1` / `nightly-package-tests.ps1`: PuthiBook nightly artifact
     names and app id `com.puthibook.app.nightly`, GUI-only payload check
     without CLI.
   - `sign.ps1`: `/du https://github.com/habibbrox2/puthibook`; signing material
     env names remain `WINDOWS_CERTIFICATE` or `AZURE_*` (owner-provided secrets
     still missing; unsigned builds remain).
   - `portable.txt` and `INSTALLATION.md` re-branded to PuthiBook paths
     (`%APPDATA%\PuthiBook`, `%LOCALAPPDATA%\PuthiBook`, `PuthiBookData`).

2. **D2 decision is provisional.** The new MSI is NOT yet approved as the
   shipping installer for 1.4.20 users because:
   - WiX v5 (`wix` CLI with UI/Util extensions) is not installed on the
     development machine, so `test-msi.ps1`, `test-install-policy.ps1` and
     `package.ps1` cannot run here (static checks only: PowerShell AST parse,
     JSON parse, WXS XML well-formedness PASS).
   - No Authenticode certificate is configured, so signed-installer tests and
     signed native self-update cannot run.
   - The MSI-to-NSIS upgrade path from PuthiBook 1.4.20 has not been executed.
     A new MSI UpgradeCode cannot replace the existing NSIS install
     automatically; a migration bridge must detect and remove the old NSIS
     uninstall entry/shortcuts/`PuthiBook.*` and legacy `PuthiFlow.*` registry
     keys (or the release keeps NSIS until the bridge is tested).
   - Default folder now follows the upstream per-user/per-machine policy under
     `Programs\PuthiBook\PuthiBook` (suite folder `PuthiBook`, app folder
     `PuthiBook`); this differs from the Electron NSIS folder
     `%LOCALAPPDATA%\Programs\PuthiBook` and must be reconciled in the upgrade
     bridge or changed before the D2 decision is final.

3. **D3 shell/identity plan:** preserve `com.puthibook.app` in app id and
   installed metadata; preserve `PuthiBook.*` shell verbs; ensure the upgrade
   path removes legacy `PuthiFlow.*` keys (existing Electron cleanup lists them
   in `installer.nsh` / `src/shell-integration.js`); document exact registry
   expectations in `docs/testing/PHASE3_WINDOWS_SMOKE_AND_UPGRADE_PLAN.md`.

## Consequences and rollback

- Packaging sources are rebranded and internally consistent at the text/XML
  level, but no MSI has been produced or installed in this environment.
- Rollback: revert `packaging/windows` changes to the upstream PdfCraft copies
  (or revert the migration branch commit); the existing Electron NSIS release
  workflow remains untouched as the shipping path.
- Until D2/D3 smoke evidence exists, production release workflow continues to
  build the Electron installer; the native portable ZIP is the only native
  asset published for the update feed.

## Follow-up / required evidence

- Install WiX v5 (5.0.2) with UI/Util extensions on a Windows build runner and
  run `packaging/windows/test-install-policy.ps1` and `test-msi.ps1` on a built
  MSI.
- Design and implement the 1.4.20 NSIS → MSI migration bridge (or formally
  choose NSIS for the first native release).
- Run every check in `docs/testing/PHASE3_WINDOWS_SMOKE_AND_UPGRADE_PLAN.md`
  on an authorised clean Windows VM/runner and capture results.
- Provide signing certificate (or accepted unsigned policy) before claiming
  signed-self-update evidence.
- Keep `cargo xtask models` for the upstream `ocrs` Latin models; PuthiBook's
  Bengali + English Tesseract packs are compiled into
  `crates/puthibook-bangla` (D5, implemented in
  `20261225-bengali-ocr-and-bijoy-compatibility.md`).
