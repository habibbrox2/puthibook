# ADR: Native Windows foundation — workspace contract and PuthiBook app identity

- Date: 2026-12-25
- Status: accepted (Phase 3 foundation, branch `migration/phase-3-windows-native`)

## Context

Phase 2 (`docs/migration/PHASE2_FEATURE_PARITY_AND_MODULE_MAPPING.md`) approved
re-founding the Windows desktop app on the PdfCraft 0.23.1 Rust/egui workspace
while keeping Android (`android/`) untouched and preserving PuthiBook product
identity (`com.puthibook.app`, PuthiBook names, PuthiBook-owned release feed,
manual `workflow_dispatch` releases).

The Phase 3 scaffold copy had drifted from the upstream workspace manifest and
the application shell was only a stub:

- Several upstream repository patches were missing from the root `Cargo.toml`
  (`lopdf`, `vello_common`, `vello_cpu`, `winit`, `ecolor`, `egui_demo_lib`,
  `egui_inspection`), while the reconstructed manifest referenced nonexistent
  workspace crates and wrong versions (`lopdf 0.9`, `hayro-*` git pins, a
  local `crates/craft-fonts-build` stub). This broke resolution and compilation.
- `apps/puthibook/src` contained only partial stubs (`main.rs`, a broken
  `build_channel.rs`, no startup/single-instance/profile modules) and would not
  compile.
- `crates/ui-egui` still pointed its update icon at an upstream asset that was
  not copied (`assets/app-icon/...`) and still described the update app as
  upstream PdfCraft (`storytold/pdfcraft`).

## Decision

1. **Restore the root workspace manifest to the upstream PdfCraft 0.23.1
   contract** (workspace dependencies, profiles, lints, and the complete
   `[patch.crates-io]` block including the vendored `lopdf`, `vello_common`,
   `vello_cpu` and the pinned `winit`/`egui` git revisions). PuthiBook-specific
   values only: `repository`, `default-members` (`apps/puthibook`), and
   `workspace.metadata.cl` selection/`PUTHIBOOK_REQUIRE_WINRES`.

2. **Restore the upstream `.cargo/config.toml`** (xtask alias, wasm SIMD
   flags, `AWS_LC_SYS_CFLAGS=-DBORINGSSL_NO_STATIC_INITIALIZER`,
   `CRAFT_FONTS_DIR` default) that was missing from the copy.

3. **Remove the temporary local `crates/craft-fonts-build` stub.** The workspace
   uses `craft-fonts-build` from the pinned `craft-libs` git revision, matching
   upstream and providing the API `crates/fonts/build.rs` expects.

4. **Port the full upstream desktop app module layout into
   `apps/puthibook/src/`** (`main`, `startup`, `single_instance`, `reopen`,
   `windows_manifest`, `launch_profile`, `nightly_session`, `profile_root`,
   `process_identity`, `compatibility_frame`, `compositor_gpu`,
   `desktop_monitors`, `window_frame`, `window_placement`, `window_raise`,
   `apple_events`, `build_channel`, `build_flavor`, `tests`) and adapt it to
   PuthiBook identity:

   - app id `com.puthibook.app`; nightly id `com.puthibook.app.nightly`;
   - titles `PuthiBook` / `PuthiBook Nightly`; binary/diagnostic name `puthibook`;
   - icon assets under `assets/brand/puthibook/` (`puthibook.ico`,
     `png/puthibook-icon-256.png`), not upstream `assets/app-icon/`;
   - build/run environment variables use the `PUTHIBOOK_*` prefix
     (`PUTHIBOOK_BUILD_CHANNEL`, `PUTHIBOOK_VERSION`, `PUTHIBOOK_BUILT_VERSION`,
     `PUTHIBOOK_BUILD_SHA`, `PUTHIBOOK_RENDERER`, `PUTHIBOOK_CONTROL_*`,
     `PUTHIBOOK_CONFIG_DIR`, `PUTHIBOOK_REQUIRE_WINRES`, …); build cfg is
     `puthibook_nightly_v1`;
   - profile isolation spec, single-instance socket directory, recovery and
     dictionary folders use `PuthiBook` / `puthibook`; legacy profile migration
     moves `PuthiFlow` → `PuthiBook` (matching the Electron rename history);
   - log name `puthibook` and log directory under the PuthiBook data folder.

5. **Configure the update app as PuthiBook-owned** in
   `crates/ui-egui/src/lib.rs`: `UPDATE_APP` points at repository
   `habibbrox2/puthibook` with id `puthibook`, name `PuthiBook`, developer
   `PuthiBook`, bundle id override `com.puthibook.app`, accent `#2563EB`
   (PuthiBook Blue 600), and `assets/brand/puthibook/png/puthibook-icon-128.png`.
   `APP_INFO` is `{ id: "puthibook", name: "PuthiBook" }`.

6. **Rename the UI crate's persistence identity** (`crates/ui-egui/src/app/settings.rs`):
   `APP_ID = "puthibook"`, `FOLDER_NAME = "PuthiBook"`,
   `PORTABLE_DIR = "PuthiBookData"`, `PORTABLE_MARKERS = ["portable.txt",
   "PuthiBook.portable"]`; drop automatic import of unrelated upstream
   `PdfCraft`/`PrintCraft` profiles. Recovery and OCR dictionary folders
   (`crates/ui-egui/src/persist/recovery.rs`) use `PuthiBook` / `puthibook`.

## Out of scope / follow-up

- The `PdfCraftApp` type name, user-facing UI strings, i18n catalogs and
  `PDFCRAFT_*` environment variables were rebranded in
  `20261225-ui-i18n-and-env-rebrand.md` (English fallback until the external
  craft-i18n catalog has PuthiBook rows).
- `packaging/windows` (MSI/portable policy, shell verbs, installer upgrade
  smoke) is not adapted yet; D2/D3 evidence is still required.
- `PUTHIBOOK_BUILD_SHA`/`PUTHIBOOK_BUILD_DATE` are optional build metadata not
  yet set by CI.

## Alternatives

- Keep patching the reconstructed manifest incrementally: rejected, it was
  already inconsistent with upstream crate manifests and lost vendored fixes.
- Copy upstream `assets/app-icon` to satisfy `include_bytes!`: rejected, the
  task requires removing upstream PdfCraft logo assets; the UI crate points at
  the PuthiBook 128 px icon instead.
- Keep a local `craft-fonts-build` stub: rejected, it does not implement the
  API required by `crates/fonts/build.rs`.

## Consequences and rollback

- The workspace manifest diff against upstream is intentionally small (repo,
  default-members, metadata) so future upstream merges stay tractable.
- The app shell now depends on the upstream pinned `craft-nightly` revision
  (`8945bdb09b36245a1d442438ce8876377ef430d0`) and vendored patches.
- Rollback: the Phase 3 migration tree is uncommitted on
  `migration/phase-3-windows-native`; the upstream PdfCraft 0.23.1 source at
  commit `f38a5d8` (`storytold/pdfcraft`) and the recorded substitutions above
  are the baseline for reverting or recreating any file. Create a git commit
  checkpoint before further large changes.
- Android and the Electron app sources (`src/`, `package.json`, workflows) were
  not modified by this change.

## Evidence

- `Cargo.toml` (workspace manifest restored to upstream 0.23.1 contract)
- `.cargo/config.toml` (restored from upstream)
- `apps/puthibook/{Cargo.toml,build.rs,src/*.rs}` (ported app shell)
- `crates/ui-egui/src/lib.rs`, `crates/ui-egui/src/app/settings.rs`,
  `crates/ui-egui/src/persist/recovery.rs`,
  `crates/ui-egui/src/brand.rs`, `crates/ui-egui/src/dialogs/about.rs`,
  `crates/engine/src/build_info.rs`
- `cargo metadata --no-deps` exits 0
- `cargo check -p puthibook --jobs 1 --config 'profile.dev.package.craft-text.opt-level=0'`
  exits 0 (`Finished dev profile`) with `TEMP`/`TMP` on `F:` (the `C:` drive has
  <1 GB free and caused MSVC `LNK1104` temp-file failures; 12 GB RAM required
  the `craft-text` opt-level override)
- Validation details recorded in `docs/development-log.md` (2026-12-25 entry)
- Independent review gate: NOT RUN (reviewer subagent blocked by provider
  free-usage limit); self-review of the ported app diff against upstream was
  performed instead
