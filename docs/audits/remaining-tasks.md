# Remaining Tasks - PuthiFlow Production Readiness

- **Date:** 2026-12-19
- **Implementation branch:** `fix/prod-readiness-audit-2026-12` (pushed to origin)
- **Isolated worktree:** `C:\Users\hrhab\.local\share\opencode\worktree\002eba\prod-readiness-pr-001-030`
- **Backup:** `C:\Users\hrhab\AppData\Local\Temp\opencode\puthiflow-backups\20261219-040959` (bundle + stash patch + worktree zip, verified)
- **Source audits:** `docs/audits/production-readiness-audit.md`, `docs/audits/editing-improvement-plan.md`, `docs/audits/editing-regression-matrix.md`
- **Main is untouched** - nothing has been merged into `main`, locally or remotely.

## Completed (12 of 30)

| PR | Commit | Summary |
|---|---|---|
| PR-001 | `9ede5a6e` | Atomic saves (temp + fsync + rename) |
| PR-002 | `134c82b5` | Unsaved-changes guards on close and document switch |
| PR-003 | `0cae898a` | Undo history bounded by entries and bytes |
| PR-004 | `1a6ee30a` | Full undo coverage + visible Undo/Redo buttons |
| PR-007 | `dc9aa961` | Multi-resolution Windows ICO |
| PR-008 | `597611c5` | Honest text-overlay wording + rotation/zoom tests |
| PR-009 | `c8488df2` | Bangla/mixed corpus fixtures + Unicode tests |
| PR-010 | `e829a98c` | Removed unused set-metadata bridge and dead imports |
| PR-012 | `bc1fb754` | Ctrl+B/I/U toggle real formatting |
| PR-013 | `5366bbca` | Metadata reachable from the Pages menu |
| PR-016 | `0188ecbf` | Docs drift fixed + architecture notes filled |
| PR-022 | `a502e5ea` | External URLs validated before opening |

## Parked (owner decision)

| PR | Item | Needs |
|---|---|---|
| PR-005 | Updater integrity (unsigned updates) | Code-signing certificate or documented accepted risk |
| PR-006 | Electron 30 upgrade | Its own XL migration plan and compatibility verification |

## Remaining

| PR | Priority | Item | Notes |
|---|---|---|---|
| PR-011 | P2 | Dependency advisory triage | 96 advisories; no blind upgrades - needs an upgrade decision |
| PR-014 | P2 | Editing interaction tests | freetext, font, shape/link/redact, signature, reorder, metadata, stamp placement, print |
| PR-015 | P2 | Regression fixture corpus | rotated, mixed sizes, form-enabled, annotated, image, scanned |
| PR-017 | P2 | Repo hygiene | tracked backup ICO dir, pdf.js source maps, stale branches (owner approval) |
| PR-018 | P2 | CI does not validate this branch | open a PR to main or add a safe dispatch run |
| PR-019 | P2 | Large-document performance | measure first, then fix hot spots |
| PR-020 | P1 | Save fallback for >32 MB documents | precise non-destructive error path + test |
| PR-024 | P1 | Release workflow token scope | job-scoped permissions, `persist-credentials: false`, SHA-pinned actions |
| PR-025 | P1 | Aggregate IPC payload budget | total byte cap per IPC call |
| PR-026 | P2 | Launch-argument authorization | confirm second-instance paths, clear authorizer on close |
| PR-027 | P2 | Shape tool ellipse/polygon drawn as rectangles | use real pdf-lib primitives |
| PR-028 | P1 | Structural edit race on document replacement | capture/check load token around the async pipeline |
| PR-029 | P2 | Blob save revokes object URL too early | defer revocation |
| PR-030 | P2 | Draw tools ignore page rotation | pass the real viewport rotation |

## Quality gates still NOT passed

- **A - Build/packaging:** not run in the worktree (Electron binary not downloaded because npm blocked install scripts).
- **C - Tests:** Jest is green (21 suites / 333 tests) but the regression matrix has open gaps (PR-014/PR-015).
- **D - Security:** hardening verified; updater, Electron, workflow-permission and payload-budget findings remain (PR-005, PR-006, PR-024, PR-025).
- **E - Windows runtime / E2E:** not run.
- **F - Release artifacts:** not built.

## Integration note

The commits already exist in the shared Git object database, so the main worktree can see
the branch (`git log fix/prod-readiness-audit-2026-12`). Merging it into `main` would switch
the main worktree's checked-out branch and modify `main` before the gates pass; that step is
deliberately held until the owner confirms and the remaining gates are green.
