# ADR: PuthiBook update feed ownership and native release assets (D4)

- Date: 2026-12-25
- Status: accepted (Phase 3; implements Phase 2 decision D4)

## Context

The Phase 2 spec (D4) requires a PuthiBook-owned update feed with checksum/signature
verification, the manual `workflow_dispatch` release policy preserved, and no
silent inheritance of the Electron updater's `verifyUpdateCodeSignature: false`
setting.

The native Windows app (`apps/puthibook`) now uses `craft-update` through
`crates/ui-egui::UPDATE_APP`, configured as a PuthiBook app:

- id `puthibook`, name `PuthiBook`, repository `habibbrox2/puthibook`,
  bundle id `com.puthibook.app`, developer `PuthiBook`, icon
  `assets/brand/puthibook/png/puthibook-icon-128.png`, accent `#2563EB`.

`craft-update` reads the GitHub Releases of `UPDATE_APP.repo` and picks assets
named `<stem>-<version>-<os>-<arch>[ -portable].<ext>` for the app's stems
(`puthibook`) and the running platform, preferring MSI then portable ZIP on
Windows. Checksums come from the GitHub asset digest and/or the release's
`SHA256SUMS.txt`; downloads are only accepted from
`https://github.com/<repo>/releases/download/<tag>/<name>`.

## Decision

1. **Feed ownership:** the PuthiBook update feed is the GitHub Releases of
   `habibbrox2/puthibook`. The only publisher is the existing manual
   `workflow_dispatch` workflow `.github/workflows/production-release.yml`,
   dispatched from `main` with the `confirm_protections` gate. Upstream
   PdfCraft release feeds and workflows are not used, and the legacy Electron
   Cloudflare Worker feed (`docs/update-feed-cloudflare.md`, `latest.yml`) is
   left for the Electron app only and is not read by the native app.

2. **Native release asset contract:** `production-release.yml` now has a
   `build-native-windows` job that builds `puthibook.exe` with
   `cargo build --release --locked -p puthibook --target x86_64-pc-windows-msvc`
   (static CRT, `PUTHIBOOK_REQUIRE_WINRES=1`, `PUTHIBOOK_BUILD_CHANNEL=stable`,
   `PUTHIBOOK_BUILD_SHA=<release sha>`, `PUTHIBOOK_BUILD_DATE=<UTC date>`) and
   publishes:

   - `puthibook-<version>-windows-x64-portable.zip`, containing
     `puthibook.exe` and `portable.txt` at the ZIP root plus `NOTICE`,
     `ATTRIBUTION.md`, `LICENSE-MIT`, `LICENSE-APACHE`.

   The job verifies the executable's PE `ProductVersion` equals the release
   version and `ProductName` starts with `PuthiBook`. An `.msi` asset
   (`puthibook-<version>-windows-x64.msi`) is the intended future preferred
   asset once D2/D3 packaging and upgrade smoke tests are approved; the portable
   ZIP is the currently published native asset that `craft-update` selects.

3. **Version alignment:** the `prepare-release` job now also updates
   `[workspace.package] version` in `Cargo.toml` and the workspace member
   entries in `Cargo.lock` to the release version (leaving third-party
   lock entries such as `base64 0.23.1` untouched) before committing the
   release branch/tag. This keeps `puthibook.exe`'s PE `ProductVersion`,
   the engine's `build_info::VERSION`, and the `craft-update` release version
   equal to the tag.

4. **Checksums and verification:** the `publish` job validates that the native
   ZIP exists and contains root-level `puthibook.exe` and `portable.txt`, and
   includes it in `SHA256SUMS.txt` alongside the Electron and Android assets.
   The published-release verification requires the native asset to be
   uploaded and non-empty. `craft-update` verifies the SHA-256 of the selected
   asset before installing. Windows in-place self-update additionally requires
   an Authenticode-signed executable (`craft-update` refuses unsigned copies):
   until the owner provides a code-signing certificate and signing step, the
   feed can announce releases, but unsigned builds will not apply in-place
   updates — users update manually from the verified release assets. This is
   an explicit gap tracked separately, not a return to
   `verifyUpdateCodeSignature: false`.

## Rollback plan

- The feed is version-monotonic: `craft-update` picks the newest published,
  non-draft, non-prerelease release whose tag parses as a stable version.
- To withdraw a bad release from the stable feed: mark the GitHub release as a
  prerelease (and/or delete the release), then publish a fixed patch release
  from `main`. Tags are immutable; the exact released commit remains
  recoverable.
- To rebuild the assets for an already-tagged version, re-dispatch the same
  workflow (it resumes the exact verified release branch/tag and overwrites
  assets only for that tag), which is safe only after the release source was
  validated.
- Local rollback on Windows: reinstall the previous stable
  `puthibook-<version>-windows-x64-portable.zip` from the prior GitHub release;
  user settings/recovery remain in the per-user PuthiBook folders.
- The legacy Electron feed (`latest.yml` / Cloudflare Worker) and Android
  release artifacts remain unchanged; rollback of this decision is reverting
  `UPDATE_APP` in `crates/ui-egui/src/lib.rs` and the workflow job additions.

## Consequences

- The workflow's release and publish path now depends on the Rust toolchain on
  the `windows-latest` runner and on `Cargo.lock` staying consistent after the
  version bump.
- The native asset contains only the portable app for now; OCR models and
  Bengali font/OCR data are not bundled into the native ZIP yet (D5).
- The MSI installer, signing, and the legacy Cloudflare feed decommissioning
  remain separate work items (D2/D3 and signing).

## Evidence

- `.github/workflows/production-release.yml` (`prepare-release` Cargo version
  bump, `build-native-windows` job, publish validation/checksums/required asset)
- `crates/ui-egui/src/lib.rs` (`UPDATE_APP`)
- `apps/puthibook/build.rs` (ProductVersion/ProductName/icon)
- Validation: workflow YAML parsed with js-yaml; version-bump Python logic
  tested against a temporary copy of `Cargo.toml`/`Cargo.lock` (35 workspace
  entries updated, `base64 0.23.1` preserved).
