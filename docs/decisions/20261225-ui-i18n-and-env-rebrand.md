# ADR: UI/i18n text, Rust identifiers and environment-variable rebrand

- Date: 2026-12-25
- Status: accepted (Phase 3; completes the branding pass deferred by
  `20261225-native-windows-foundation-identity-and-workspace`)

## Context

After the Phase 3 app-shell port, `crates/**` and `apps/puthibook/**` still
carried upstream PdfCraft/ArtCraft branding (about 3,000 exact `PdfCraft`
occurrences across ~450 files) and `PDFCRAFT_*` environment variables in
production and test code. Phase 2 requires all user-facing identity to be
PuthiBook, removal of ArtCraft/PdfCraft brand assets, and PuthiBook-owned
configuration.

## Decision

1. **Text and Rust identifiers:** replaced the exact case-sensitive token
   `PdfCraft` with `PuthiBook` across `crates/**/*.{rs,toml,md}` and
   `apps/puthibook/**/*.{rs,toml,md}`. This covers user-facing strings,
   comments, tests, and Rust identifiers such as `PdfCraftApp` →
   `PuthiBookApp`, `PdfCraftSettings` → `PuthiBookSettings` and
   `PdfCraftData` → `PuthiBookData`. Upstream package/crate names
   (`pdfcraft-*`, `pdfcraft_*` module paths) are kept unchanged for upstream
   tracking, as decided in the Phase 2 spec.

2. **Environment variables:** renamed the `PDFCRAFT_*` environment variable
   prefix to `PUTHIBOOK_*` in code, tests and docs, including production
   variables (`PUTHIBOOK_MODELS`, `PUTHIBOOK_TESSERACT`,
   `PUTHIBOOK_SYSTEM_FONTS`, `PUTHIBOOK_CONFIG_DIR`, `PUTHIBOOK_TITLEBAR`,
   `PUTHIBOOK_BUILD_LABEL`, `PUTHIBOOK_SOFFICE`) and debug/test variables
   (`PUTHIBOOK_SHOTS`, `PUTHIBOOK_TEST_*`, …). The quoted app prefix used by
   the window policy (`"PDFCRAFT"` → `"PUTHIBOOK"`) and the MCP/automation
   server name (`pdfcraft` → `puthibook`) and resource URIs
   (`pdfcraft://` → `puthibook://`) are renamed too.

   Compatibility handling:
   - XFDF: export now writes the PuthiBook namespace
     `https://github.com/habibbrox2/puthibook#xfdf` and `puthibook:keys`; the
     legacy PdfCraft namespace `https://github.com/storytold/pdfcraft#xfdf` is
     still accepted on import (`LEGACY_PDFCRAFT_NS`), covered by a unit test.
   - i18n catalogs: `build.rs` now prefers `locales/<code>/puthibook.tsv` and
     falls back to the upstream `pdfcraft.tsv` until a PuthiBook catalog
     exists in the external `craft-i18n` repository.
   - legacy `app.ron` import reads the new `puthibook` key first, then the
     legacy `pdfcraft` and `printcraft` keys (`parse_app_ron_legacy_pdfcraft`)
     so old settings still import.
   - upstream crate package names (`pdfcraft-*`, `pdfcraft_*` module paths)
     remain unchanged by Phase 2 architecture decision (upstream tracking).

3. **Help/links and branding:** `crates/engine/src/links.rs` now points to the
   PuthiBook repository/issues (`https://github.com/habibbrox2/puthibook`,
   `/issues`) with labels `PuthiBook issues`, `PuthiBook on GitHub`,
   `PuthiBook web page`, `PuthiBook website`; `help.discord` became
   `help.issues` in the command catalogue/menu/chrome; the home community card
   and About link rendering no longer special-case Discord. Agent launcher id
   is `puthibook`, macOS bundle id is `com.puthibook.app`, the updates
   releases page points at the PuthiBook repository, and the Flatpak private
   data path uses `com.puthibook.app`.

4. **i18n catalog note:** English source strings are the translation keys
   (`tl!`). Strings whose English text changed will show the English fallback
   until the external `storytold/craft-i18n` catalog is updated with
   PuthiBook rows; non-brand strings with unchanged keys continue to
   translate. `CRAFT_I18N_DIR`/`CRAFT_I18N_REQUIRED` behavior is unchanged.

## Alternatives

- Rename upstream crate packages (`pdfcraft-*` → `puthibook-*`): rejected in
  Phase 2 to keep future upstream merges tractable.
- Rewrite all lowercase `pdfcraft` occurrences (internal temp-dir/thread/lock
  names, saved-state keys): rejected; not user-facing and some are persisted
  contracts. They remain as internal names.
- Keep ArtCraft links/commands: rejected; they are user-facing branding and
  point to unrelated upstream community channels.

## Consequences and rollback

- `PuthiBookApp` is the public UI type name; `apps/puthibook` and all tests
  were updated in the same pass.
- Rollback: the rebrand is a deterministic token substitution over the
  upstream PdfCraft 0.23.1 source; revert the migration branch changes or,
  before committing, re-apply the inverse mapping (`PuthiBook` → `PdfCraft`,
  `PUTHIBOOK_*` → `PDFCRAFT_*`, restoring the `help.discord` id and upstream
  links) against the upstream baseline commit `f38a5d8`.

## Evidence

- 451 files changed by the rebrand pass; `cargo check -p puthibook` PASS.
- No exact `PdfCraft`/`PDFCraft` text remains in crates/apps; `PDFCRAFT` appears
  only inside the legacy XFDF namespace support (`LEGACY_PDFCRAFT_NS` and its
  upstream URI).
- `cargo test -p pdfcraft-xfdf --lib copies_keep_their_intent_cloud` PASS
  (1 passed; includes the legacy-namespace read assertion).
- `crates/engine/src/links.rs`, `crates/engine/src/commands.rs`,
  `crates/ui-egui/src/{chrome,home,menus,agents,icons}.rs`,
  `crates/ui-egui/src/dialogs/about.rs`, `crates/ui-egui/src/platform/*`,
  `crates/xfdf/src/xfdf.rs`, `crates/ui-egui/build.rs`,
  `crates/ui-egui/src/app/settings.rs` as described above.
