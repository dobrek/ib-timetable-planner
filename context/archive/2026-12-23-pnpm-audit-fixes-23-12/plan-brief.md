# Pnpm Audit Fixes 23-12 — Plan Brief

> Full plan: `context/changes/pnpm-audit-fixes-23-12/plan.md`
> Research: `context/changes/pnpm-audit-fixes-23-12/research.md`

## What & Why

Clear all 8 `pnpm audit` findings and the one we were ignoring. The advisories were published on 2026-12-22, after the last green run, and CI's audit gate now fails on an unchanged `main`. Nothing can deploy until this lands.

## Starting Point

The findings sit in three packages: pnpm itself (critical), domutils (high, through astro and svgo) and postcss-selector-parser (moderate). zod 3 is ignored in `pnpm-workspace.yaml` and arrives through two lint tools. Practical exposure is low for all of them.

## Desired End State

`pnpm audit` is clean with nothing ignored, and developers and CI both run pnpm 12.30.1. The deployed app is the same as before.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| pnpm version | 12.30.1, the latest | It includes later security fixes that have no npm advisory | Research |
| domutils | Remove svgo | Astro needs it only for an option we don't use, and the whole chain goes with it | Research |
| zod 3 | steiger 0.11, drop `eslint-plugin-react-compiler` | Both sources must go; `eslint-plugin-react-hooks` already covers the rules | Research |
| Agent skills from packages | Turn off with `skills.dirs: []` | No notice on every install, and no dependency can offer agent instructions | Plan |
| Unmatched `brace-expansion` 5 override | Remove | pnpm warns about it, and the resolved packages stay identical | Plan |
| Testing before the PR | `/verify` and a build comparison, then CI | The built app is identical, so only the toolchain needs testing, and CI does that on Linux | Plan |

## Scope

**In scope:**

- the pnpm bump in `package.json`, `mise.lock`, `pnpm-lock.yaml`, README and CLAUDE.md
- overrides, the audit ignore and the skills setting in `pnpm-workspace.yaml`
- steiger, its plugin and the ESLint config
- one line in the stack assessment

**Out of scope:**

- any other dependency bump
- peer dependency and deprecation warnings
- changes under `.github/`
- local integration and e2e runs

## Architecture / Approach

One PR with one commit per phase. pnpm moves first, because the audit reads its version from the lockfile. The dependency changes follow as edits to `pnpm-workspace.yaml` and `package.json`, resolved by a normal install and never by `pnpm update`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Move to pnpm 12.30.1 | New pin, both lockfiles, docs, skills off | A stale `mise.lock` breaks every CI job that installs pnpm |
| 2. Clear the dependency findings | Clean audit, nothing ignored | An unrelated package moves in the lockfile |
| 3. Verify and open the PR | Green CI, merge, production check | First run of the new pnpm on Linux |

**Prerequisites:** no production solve running at merge time.
**Estimated effort:** one short session, plus one CI run on the PR and one on `main` (about 10 minutes each).

## Open Risks & Assumptions

- Everything was trialled on macOS only. Linux, CI's caches, integration and e2e are first tested by the PR.
- Turning on Astro's `experimental.svgOptimizer` later needs the svgo line removed first. Without that it fails loudly.
- New advisories can land at any time and turn the gate red again.

## Success Criteria (Summary)

- `pnpm audit` finds nothing and ignores nothing.
- The build is byte-identical to the one before the change.
- `main` deploys again, and production works.
