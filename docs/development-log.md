# Development Log

Append concise entries for substantial work. Keep this file factual and do not include credentials, personal data, or secrets.

## Entry template

### YYYY-MM-DD - Short title
- Summary:
- Changed areas:
- Decisions:
- Validation: exact commands and PASS / FAIL / BLOCKED status
- Follow-up:

### 2026-12-19 - PR-001: atomic file saves
- Summary: PDF/JSON/image saves now write to a sibling temporary file, fsync it, and rename it over the target. A failed write leaves the previous file untouched.
- Changed areas: `src/atomic-write.js` (new), `src/main.js` (save-pdf, save-json, save-image, save-images), `tests/atomic-write.test.js` (new).
- Decisions: atomic rename instead of direct write; no `.bak` generation because a failed rename preserves the original.
- Validation: `npx jest` 16 suites / 307 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-002 unsaved-changes guard.
