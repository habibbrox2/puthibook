# Phase 3 — Windows Smoke, Installer and Upgrade Test Plan

- Date: 2026-12-25
- Scope: native Windows app `apps/puthibook` (Rust/egui) + PuthiBook
  MSI/portable packaging (`packaging/windows`) + transition from the existing
  PuthiBook 1.4.20 Electron NSIS install.
- Status: plan written; execution BLOCKED locally (no WiX v5 / signing
  certificate / authorised clean VM cycle). Run on a clean Windows x64 VM or
  dedicated GitHub Windows runner before the D2/D3 gate is declared passed.

## Evidence to capture

For each test capture: OS build, architecture, installer SHA-256, app PE
ProductVersion/ProductName, `%APPDATA%\PuthiBook` and
`%LOCALAPPDATA%\PuthiBook` folder listing, `reg query` exports for the keys
below, screenshots of Start Menu/Desktop/Open-with/About, and the app log
(`puthibook.log`). Store results in `docs/testing/evidence/phase3/` (never
commit user personal data or secrets).

## 1. Clean install (MSI, per-user default)

1. On a clean Windows x64 profile with no PuthiBook/PuthiFlow leftovers,
   run `puthibook-<version>-windows-x64.msi` silently and interactively.
2. Verify default folder is the selected scope path (default per-user under
   `%LOCALAPPDATA%\Programs\PuthiBook`, all-users under
   `%ProgramFiles%\PuthiBook`), `puthibook.exe` is present and runs, and
   `LICENSE-MIT`, `LICENSE-APACHE`, `NOTICE` are installed.
3. Verify no `puthibook-cli.exe` and no `LICENSE-document.txt` payload exists.
4. Verify Add/Remove Programs entry: name `PuthiBook`, publisher `PuthiBook`,
   version = release version, icon from `puthibook.exe` resource/`-2`.
5. Verify Start Menu and Desktop shortcuts named `PuthiBook` launch the app.
6. Verify registry:
   - `HKCU\Software\Microsoft\Windows\CurrentVersion\App Paths\puthibook.exe`
   - `HKCU\Software\Classes\PuthiBook.Document` (+ `DefaultIcon`,
     `shell\open\command`, `TypeOverlay`)
   - `HKCU\Software\Classes\.pdf\OpenWithProgids` has `PuthiBook.Document`
   - `HKCU\Software\Classes\Applications\puthibook.exe` (`FriendlyAppName`
     `PuthiBook`, `DefaultIcon`, `SupportedTypes`, `shell\open\command`)
   - `HKCU\Software\PuthiBook\Capabilities` (`ApplicationName` PuthiBook,
     `FileAssociations\.pdf` = `PuthiBook.Document`),
     `Software\RegisteredApplications` PuthiBook, `Software\PuthiBook\InstallDir`,
     `Software\PuthiBook\Shortcuts` StartMenu/Desktop markers.
7. Verify per-machine install (`ALLUSERS=1`) writes equivalent HKLM/HKMU keys
   and that a switch of scope does not silently reinstall over the other scope.
8. Verify uninstall removes installed files, shortcuts, `Software\PuthiBook*`,
   ProgID/OpenWith/Applications entries and ARP entry; `%APPDATA%\PuthiBook`
   user data remains (no silent deletion).

## 2. Launch, open, render, save, close-guard

1. Launch `puthibook.exe` from Start Menu and from Explorer double-click on a
   PDF. Verify title `PuthiBook`, icon, and app id `com.puthibook.app` in
   process/shortcut metadata.
2. Open a PDF via Open dialog, drag-and-drop, command-line argument, and
   "Open with". Verify rendering, zoom (fit width/page, percent), rotation,
   page thumbnails, bookmarks, search.
3. Run single-instance handoff: with a window open, launch again with a second
   PDF; it opens as a tab in the existing window on the same session.
4. Edit the document (annotation or metadata change), then close the window:
   verify Save / Discard / Cancel close-guard; Cancel keeps the window; Save
   writes and closes; Discard closes without writing.
5. Crash-recovery: kill the process with unsaved changes, relaunch and verify
   recovery is offered and restores; save asks for destination per policy.
6. Verify recent files and settings persist under `%APPDATA%\PuthiBook`
   (config.toml) and recovery under `%LOCALAPPDATA%\PuthiBook\Recovery`.
7. Save an encrypted document and reopen with password; verify no plaintext
   recovery file is written for encrypted documents.

## 3. Shell integration, association, legacy cleanup (D3)

1. Confirm PuthiBook verbs work: `PuthiBook.Open` (where installed),
   `PuthiBook.Edit` / `PuthiBook.Combine` on `.pdf`, `PuthiBook.CreatePdf` on
   supported image types; commands point at installed `puthibook.exe`.
2. Confirm `.pdf` association/Open-with shows PuthiBook and the icon resolves
   from `puthibook.exe,-2`.
3. Legacy cleanup: pre-seed `HKCU\Software\Classes\PuthiFlow.Integration`,
   `PuthiFlow.*` verbs (from `src/shell-integration.js` list) and old install;
   run the new install/upgrade and verify `PuthiFlow.*` keys are removed and
   `PuthiBook.*` are intact.
4. Disable integration (if/when exposed) and verify only PuthiBook keys are
   removed, other apps' `.pdf` associations untouched.

## 4. Upgrade from PuthiBook 1.4.20 (Electron NSIS)

1. On a clean profile install the published PuthiBook `1.4.20` NSIS installer
   (`PuthiBook-Setup-1.4.20.exe`) and open a PDF so user data exists under
   `%APPDATA%\PuthiBook`.
2. Snapshot registry: NSIS uninstall entry under
   `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\*`, `PuthiBook.*`
   shell verbs, `PuthiFlow.*` leftovers, `.pdf` association keys.
3. Run the native candidate installer (MSI, or chosen bridge):
   - verify old NSIS uninstall entry and old shortcuts do not leave duplicate
     Add/Remove Programs entries or broken shortcuts;
   - verify the Electron app files/registration are replaced or explicitly
     removed by the bridge, and the native `puthibook.exe` is installed and
     launches;
   - verify user data in `%APPDATA%\PuthiBook` and `%LOCALAPPDATA%\PuthiBook`
     is preserved and no data from another profile is imported;
   - verify legacy `PuthiFlow.*` keys are removed.
4. Rollback: uninstall the native build, reinstall `PuthiBook-Setup-1.4.20.exe`,
   verify it launches with the same user data; verify uninstall of native build
   does not delete user documents.

## 5. Update feed and integrity (D4)

1. Publish a test release to a fork/approved feed with
   `puthibook-<newer>-windows-x64-portable.zip` and `SHA256SUMS.txt`; run
   Help ▸ Check for updates in the installed build.
2. Verify the update prompt shows PuthiBook metadata and the correct release
   notes/link; verify a tampered asset (wrong SHA-256) is rejected and no
   install happens.
3. Unsigned build: verify no in-place self-replacement is offered/possible
   (known limitation until signing); signed build: verify update installs on
   close, restarts, and reports the new version once without a loop.
4. Verify manual rollback: mark release prerelease/delete release or publish
   fixed patch, and reinstall previous portable ZIP from the release assets.

## 6. Bengal language / Bijoy sanity (D5/D6)

1. Open a scanned Bengali PDF and run OCR (when D5 recognizer is available);
   verify extracted text contains expected Unicode and search finds a Bengali
   term; verify copy is faithful.
2. Mixed Bangla/English page OCR and searchable text layer positioning.
3. Bengali conjunct/matra-heavy text insertion/rendering.
4. Bijoy legacy font document rendering and fallback selection; verify the
   font picker shows Bangla/Bijoy groups.
5. Automated fixture list is in `docs/testing/PHASE3_BENGALI_BIJOY_FIXTURES.md`.

## 7. Portable ZIP

1. Extract `puthibook-<version>-windows-x64-portable.zip` to a clean folder;
   verify root `puthibook.exe` + `portable.txt` + notices.
2. Run; confirm `PuthiBookData` is created beside the exe, no writes to
   `%APPDATA%`/`%LOCALAPPDATA%` (except OS temp/GPU caches), and deleting
   `portable.txt` switches to per-user folders.
3. Verify `puthibook.exe` ProductName/ProductVersion via file properties.

## 8. Exit criteria for D2/D3

- [ ] `test-install-policy.ps1` and `test-msi.ps1` PASS on the built MSI (WiX v5).
- [ ] Clean install, all-users, uninstall, and legacy-key checks PASS.
- [ ] Upgrade from 1.4.20 PASS (or documented NSIS decision + rollback).
- [ ] No duplicate ARP entries / orphan shortcuts / PuthiFlow leftovers.
- [ ] User-data preservation and rollback verified.
- [ ] Evidence captured in `docs/testing/evidence/phase3/`; independent review
      and owner approval recorded in `docs/development-log.md`.
