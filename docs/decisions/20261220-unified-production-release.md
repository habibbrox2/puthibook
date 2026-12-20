# ADR: Unified Windows and Android production release

- Date: 2026-12-20
- Status: accepted

## Context
The Android release workflow was a separate tag-triggered workflow, while the
desktop release workflow created tags from GitHub Actions with the workflow
token. Tag pushes made with that token do not trigger other workflows, so a
production release never built Android APKs. The two workflows also duplicated
version resolution and release publication, and the Android version metadata
could drift from the desktop release version.

## Decision
Merge the Android release build into `.github/workflows/production-release.yml`
and delete `.github/workflows/android-release.yml`.

- `prepare-release` bumps both `package.json` and
  `puthiflow-android/android/gradle.properties` (`pdfcraft.version` and the
  matching `pdfcraft.versionCode`) on the temporary release commit before
  tagging.
- `build-android` runs with `needs: prepare-release`, in parallel with the
  Windows portable and installer jobs. It checks out the exact release commit,
  builds signed arm64-v8a and armeabi-v7a APKs, verifies they are not
  debug-signed, and uploads one artifact.
- `publish` waits for all three build jobs, validates the Windows and Android
  asset set, includes the APKs in `SHA256SUMS.txt`, publishes them to the same
  GitHub Release, and verifies their presence.
- Production releases require the Android signing secrets and fail rather than
  publishing a debug-signed APK.

## Alternatives
- Keep the separate Android Release workflow and dispatch it from the production
  workflow: leaves two release definitions and token/trigger complexity.
- Trigger Android Release on tag pushes: ineffective for tags created with
  `GITHUB_TOKEN` and still leaves version mismatch risk.
- Build unsigned Android APKs: rejected because published APKs must use the
  release signing key.

## Consequences
- One manual entry point produces the Windows and Android assets for the same
  tag and release; platform build jobs run in parallel after release
  preparation.
- Repository secrets `PDFCRAFT_KEYSTORE_BASE64`, `PDFCRAFT_KEYSTORE_PASSWORD`,
  `PDFCRAFT_KEY_ALIAS`, and `PDFCRAFT_KEY_PASSWORD` must be configured before
  the next production release.
- Temporary release branch validation now also requires Android version
  metadata to match the release version.
- Rollback: restore the standalone Android release workflow and revert the
  Android version bump/publish steps in `production-release.yml`.

## Evidence
- `.github/workflows/production-release.yml`
- Removed: `.github/workflows/android-release.yml`
- `puthiflow-android/android/gradle.properties`
