# ADR: Merge the release version bump back into main

- Date: 2026-12-22
- Status: accepted

## Context
`production-release.yml` builds each release on a temporary `release/vX.Y.Z`
branch: it bumps `package.json`, `package-lock.json` and
`android/android/gradle.properties` (`pdfcraft.version` + `pdfcraft.versionCode`),
tags that commit, publishes the release, and then deletes the branch. `main`
kept the pre-release version, so `package.json` drifted one or more versions
behind the latest stable tag (currently 1.3.0 on main while v1.4.0 shipped).
The next release has a drift guard, but the stale value is confusing and makes
"which version is this checkout?" ambiguous.

## Decision
After a stable release is published and verified, the `publish` job
fast-forwards `main` to the exact release commit before deleting the temporary
release branch (`git.updateRef`, `force: false`, so only a fast-forward is
possible).

- Prereleases are excluded: a beta version on main would be "ahead" of the
  latest stable tag and trip the next release's guard.
- If `main` moved after the release branch was cut (its parent is no longer
  main's tip), the step warns and skips; a human reconciles.
- A race that makes the update non-fast-forward is also a warning, not a
  failure, because the release is already published and the drift guard still
  computes the next version from the tag.

## Alternatives
- Open a merge-back pull request: keeps review, but adds a required
  `pull-requests: write` permission and a manual follow-up on every release.
- Force-push main to the release commit: rejected, it would rewrite history.
- Leave main stale and rely on the drift guard: rejected, it hides the true
  current version from developers and tooling.

## Consequences
- main's version equals the latest stable release after a successful run when the fast-forward succeeds. If main is protected against direct pushes (as on this user-owned repository), the updateRef call is rejected with 403; the step warns and a human must merge back manually. If main moved after the release branch was cut (parent mismatch), the step also warns and skips.
- The workflow needs `contents: write` on `publish` (already granted for the release and tag operations).
- Rollback: remove the "Fast-forward main to the release commit" step; nothing else depends on it.
- Follow-up: either configure an allowed bypass for the GitHub Actions actor on `main` (requires repository transfer to an organization per GitHub ruleset rules) or accept manual merge-back after stable releases.

## Evidence
- `.github/workflows/production-release.yml` (`publish` job, "Fast-forward main
  to the release commit")
- `docs/release-branch-protection.md`
- `package.json` (version drift observed: 1.3.0 vs shipped v1.4.0)
