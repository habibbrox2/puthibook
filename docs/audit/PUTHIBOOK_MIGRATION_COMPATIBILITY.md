# PuthiBook Migration Compatibility

**Date:** December 21, 2026
**Goal:** PuthiFlow 1.3.0 -> PuthiBook without losing documents, settings, associations or update continuity - and with a tested rollback.

---

## 1. Identity Surface Matrix

| # | Surface | Current | Proposed | Compatibility Decision |
|---|---|---|---|---|
| 1 | Product display name | PuthiFlow | PuthiBook | Change now |
| 2 | Windows executable | `PuthiFlow.exe` | `PuthiBook.exe` | Change with shortcut migration |
| 3 | Windows installer | `PuthiFlow-Setup-x.y.z.exe` | `PuthiBook-Setup-x.y.z.exe` | Change |
| 4 | Windows productName | PuthiFlow | PuthiBook | Change |
| 5 | Windows appId | `com.puthiflow.app` | `com.puthibook.app` | Change with documented upgrade path |
| 6 | AppUserModelID | `com.puthiflow.app` | `com.puthibook.app` | Must match appId; changes taskbar identity |
| 7 | Registry entries | `HKCU\Software\Classes\PuthiFlow.Integration` + verbs | `PuthiBook.*` | Installer must delete old keys |
| 8 | File associations | `.pdf` -> "Open PDF with PuthiFlow", role Viewer | "Open PDF with PuthiBook" | Change; old association must be reclaimed |
| 9 | Android label | `@string/app_name` | PuthiBook | Change now |
| 10 | Android namespace | `io.github.artcraftandroid.pdfcraft` | keep | **Retain** (build-time only, FFI risk) |
| 11 | Android applicationId | `io.github.puthiflow.pdfcraft` | keep | **Retain** (update continuity) |
| 12 | Kotlin class names | pdfcraft/puthiflow packages | keep | **Retain** |
| 13 | Rust crate names | workspace crates | keep unless separately approved | **Retain** |
| 14 | Package/module names | `puthiflow` npm, `puthiflowApi` bridge | `puthibook` / `puthibookApi` | Renderer+preload+tests must change together |
| 15 | Configuration identifiers | `puthiflow:theme` storage key, IPC channels `puthiflow:*` | `puthibook:*` | Requires localStorage and channel migration; do in one step |
| 16 | User-data dirs | Electron default (`%APPDATA%\PuthiFlow`) | `%APPDATA%\PuthiBook` | Migrate on first run |
| 17 | Database identifiers | none (no DB) | none | n/a |
| 18 | GitHub repo/URLs | `habibbrox2/puthiflow` | `habibbrox2/puthibook` | **Requires owner approval**; updater feed depends on it |
| 19 | Release artifacts | `PuthiFlow-*` names | `PuthiBook-*` | Change with `latest.yml` continuity check |
| 20 | Docs/website identity | PuthiFlow docs | PuthiBook docs | Change in stages |

## 2. High-Risk Items and Mitigations

### 2.1 Auto-updater channel (highest risk)
`electron-updater` is configured with `provider: github`, `owner: habibbrox2`, `repo: puthiflow` (`package.json`).
- If the repository is renamed, GitHub redirects the old URL, so existing installs keep checking the old feed successfully.
- If the appId/productName changes, electron-updater still resolves the feed from the publish config - but the NSIS install must recognize the previous installation for a seamless upgrade.
- **Mitigation:** keep the publish block pointing at the existing repo until the rename is approved; verify `latest.yml` is consumed by an old build before any switch.

### 2.2 NSIS upgrade path
electron-builder's NSIS installer keys off `appId` + installation directory. Changing `appId` while keeping the same install dir can produce two entries in "Apps & features".
- **Mitigation options:**
  A. Keep `com.puthiflow.app` forever (safest; invisible to users).
  B. Change to `com.puthibook.app` and ship an installer include that removes old shortcuts/registry entries and installs to the old directory once.
- **Recommendation:** B only with a simulated old-install -> new-install test; otherwise A.

### 3.3 Settings and user data
Currently persisted in: localStorage (`puthiflow:theme`, sidebar/editor prefs), HKCU registry (shell verbs), electron-updater cache.
- **Migration plan:** on first PuthiBook run, read `puthiflow:*` localStorage keys, copy values to `puthibook:*` keys, keep old keys for one release, then drop them in the release after next (rollback safety).

### 2.4 File associations
Windows "Open with" default is user-controlled; the installer can register a ProgID but cannot silently steal the default on Windows 10/11.
- **Mitigation:** register the PuthiBook ProgID and OpenWith entry; let the user choose; document it. Remove old verbs from the context menu so two brands do not both appear.

### 2.5 Android
- applicationId is retained: update continuity preserved.
- Label/icon changes are safe.
- **Do not** touch signing.

## 3. Rollback Procedure

1. Keep the previous PuthiFlow installer and `latest.yml` archive for at least one release cycle.
2. Migration copies settings rather than moving them; old keys survive one release.
3. Registry: record all `HKCU\Software\Classes\PuthiFlow.*` keys before cleanup (`reg export`).
4. If the new build fails validation: uninstall PuthiBook, reinstall the pinned PuthiFlow build, and restore the exported registry file and the backed-up `%APPDATA%` folder.
5. Android: retain the signed APK of the last PuthiFlow-branded build for sideload rollback (same applicationId allows reinstall over the newer version only with `-d` downgrade flag; note this limitation).

## 4. Migration Manifest (to implement and test)

| Step | Action | Verification |
|---|---|---|
| M1 | Copy `%APPDATA%` app folder to new product name | Settings visible after restart |
| M2 | Copy localStorage `puthiflow:*` -> `puthibook:*` | Theme and panel state preserved |
| M3 | Register new shell verbs; delete old verbs | Right-click menu shows only PuthiBook |
| M4 | Register PDF ProgID + OpenWith | "Open with PuthiBook" offered |
| M5 | Create new shortcut; remove old shortcut | Start menu has one entry |
| M6 | Verify updater reads existing `latest.yml` | Update check succeeds from old feed |
| M7 | Keep rollback archive | Reinstall PuthiFlow restores behavior |

## 5. Open Questions (owner decisions)
- Change `appId` or retain it permanently?
- Rename GitHub repository (name availability unverified - needs network check + approval)?
- Drop the old brand entirely or keep a one-line "formerly PuthiFlow" note in the About dialog for user trust?
