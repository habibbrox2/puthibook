# PuthiBook Tool and Skill Evaluation

**Date:** December 21, 2026
**Rule:** adopt the smallest effective toolset; prefer dependencies the repository already has.
**Verification honesty note:** licenses and maintenance status below are marked verified only where repository evidence exists (installed dependencies). Network checks of latest releases/commit activity were not performed for every candidate in this pass; unverified items are marked `PENDING`.

---

## 1. Already in the Repository (keep)

| Tool | Package evidence | License | Decision |
|---|---|---|---|
| Playwright | `@playwright/test ^1.66.1` (devDependency) | Apache-2.0 | **KEEP** - already powers E2E; no install needed |
| axe-core | `axe-core ^4.14.1` (devDependency) | MPL-2.0 | **KEEP** - accessibility scans in E2E |
| Jest | `jest ^29.7.0` | MIT | KEEP - unit suite |
| ESLint | `eslint ^8.57.0` | MIT | KEEP |

## 2. Evaluated Candidates

### 2.1 UI

| Candidate | What it is | Assessment | Decision |
|---|---|---|---|
| shadcn-ui/ui | Copy-in React + Tailwind components | Our renderer is vanilla JS with hand-written CSS (React components exist but are not wired into `index.html`). Adopting means a Tailwind + React renderer rewrite. | **REFERENCE ONLY** - study component states/accessibility patterns; do not install |
| microsoft/fluentui | Fluent 2 React design system | Large React dependency; not compatible with the vanilla renderer; would replace native styling wholesale. Fluent *principles* inform our design system instead. | **REFERENCE ONLY** |
| LuanRoger/electron-shadcn | Boilerplate template (Electron + Vite + React + Tailwind) | A starter template, not a library; we already have a working application architecture. | **REJECT** |
| lucide-icons/lucide | MIT/ISC SVG icon set, framework-agnostic | Zero-dependency SVG paths; fits our stroke-icon rule; can be vendored selectively with attribution. | **ADOPT (selective)** - vendor only needed icons |

### 2.2 Branding

| Candidate | What it is | Assessment | Decision |
|---|---|---|---|
| inkscape/inkscape | GPL-2.0 vector editor | Desktop tooling only, never shipped; already the assumed refinement environment for SVG masters. | **ADOPT as tooling** (not a dependency) |
| svg/svgo | MIT Node SVG optimizer | Optimizes the masters we just authored; can run via `npx` without adding a runtime dependency. | **ADOPT as dev tooling** |
| lovell/sharp | Apache-2.0 native image pipeline | We already rasterize with Chrome + Pillow (`scripts/generate-puthibook-assets.py`); sharp adds a native dependency for no new capability. | **REJECT for now** |
| c5inco/vdtoolkit | Vector design toolkit | Niche; our workflow is SVG source-of-truth. | **REFERENCE ONLY** (`PENDING` license verification) |

### 2.3 Testing

| Candidate | What it is | Assessment | Decision |
|---|---|---|---|
| microsoft/playwright | Apache-2.0 browser automation | Already installed and used. | **KEEP** |
| dequelabs/axe-core | MPL-2.0 accessibility engine | Already installed and used. | **KEEP** |
| electron-stagewright | Experimental Electron E2E wrapper | Electron/Node compatibility not verified; Playwright already launches Electron in this repo's E2E. | **TEST EXPERIMENTALLY only if the current E2E proves insufficient** |

## 3. Selected Toolset (final)

- UI: existing vanilla renderer + PuthiBook design system; lucide SVG artwork selectively vendored.
- Branding: SVG masters + svgo + Inkscape (manual) + Pillow/Chrome rasterization (already scripted).
- Testing: Jest + Playwright + axe-core (already installed).
- No new runtime dependencies.

## 4. Rejected With Reasons

- shadcn/ui, Fluent UI as dependencies: incompatible with the vanilla renderer; would force a React/Tailwind rewrite.
- electron-shadcn: template, not a library.
- sharp: no capability gain over the current pipeline.
- electron-stagewright: unverified compatibility; current Playwright E2E already covers Electron launch.

## 5. Pending Verification

- Latest releases and commit activity for every candidate (network check not performed).
- lucide exact license file (ISC per project; verify at vendoring time).
- vdtoolkit license and maintenance.
