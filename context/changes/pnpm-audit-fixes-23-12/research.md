---
date: 2026-12-23T08:37:00+0100
researcher: Dobromir Kropielnicki
git_commit: 3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8
branch: pnpm-aduit-fixes
repository: dobrek/ib-timetable-planner
topic: "pnpm audit findings of 2026-12-23, and what is feasible to fix"
tags: [research, dependencies, security, pnpm-audit, pnpm, svgo, css-select, domutils, postcss-selector-parser, zod]
status: complete
last_updated: 2026-12-23
last_updated_by: Dobromir Kropielnicki
last_updated_note: "Follow-ups: remove svgo instead of overriding css-select; zod 3 cleanup is now in scope"
---

# Research: pnpm audit findings, and what is feasible to fix

**Date**: 2026-12-23 · **Commit**: 3495b3b8 (same as `origin/main`) · **Branch**: pnpm-aduit-fixes · **Repository**: dobrek/ib-timetable-planner

## Research Question

Check `pnpm audit` and see what is feasible to fix.

## Summary

- **8 active findings in 3 packages**: 1 critical, 2 high, 5 moderate. One more high (zod 3) is ignored on purpose.
- **All 8 have a published fix**, and none needs a change to an app dependency. The fixes are a pnpm bump and two override changes.
- **The next push to `main` will not deploy.** All 8 advisories were published on 2026-12-22 between 18:42 and 19:49 UTC, after the last green run (11:53 UTC). `pnpm audit --audit-level=high` now exits 1 on the unchanged tree. It gates `verify`, and `deploy` needs `verify`.
- **Practical exposure is low** for all three packages (see below).
- **The ignored zod 3 finding can also be fixed now**, by removing one lint plugin and bumping steiger. It does not affect the gate, but it is in scope.
- **Nothing was trialled.** No install, test or build was run with the new versions. The evidence is package metadata, installed source, release notes and upstream's own tests.

## Decided scope (2026-12-23)

Target: `pnpm audit` reports 0 vulnerabilities **and 0 ignored**.

| Part | Change |
| --- | --- |
| pnpm | 12.9.1 → 12.30.1 |
| domutils | remove svgo with `"astro>svgo": "-"`; delete the `svgo` and `css-what` overrides |
| postcss-selector-parser | raise the override floor to 7.1.8 |
| zod 3 | steiger 0.6 → 0.11, `@feature-sliced/steiger-plugin` 0.6 → 0.9, remove `eslint-plugin-react-compiler`, delete the `audit.ignore` block |

## Findings

| Package (installed) | Advisories | Severity | Fixed in | Route |
| --- | --- | --- | --- | --- |
| pnpm 12.9.1 | GHSA-jg5c-8mvg-5wph | critical | 12.10.0 | bump the pinned version |
| domutils 3.2.2 | GHSA-42h4-gpjh-8xhf, GHSA-67qx-9g9r-35qr | high | 4.1.0 | remove svgo (see the follow-up); fallback: override css-select to 7 |
| domutils 3.2.2 | GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762, GHSA-5pwf-qwq7-cwxj, GHSA-pvqx-4ghw-x6gp | moderate | 4.1.0 | same change |
| postcss-selector-parser 7.1.6 | GHSA-67xj-gfww-g738 | moderate | 7.1.8 | raise the existing override's floor |

Only pnpm and domutils fail CI's gate. The postcss-selector-parser finding fails a plain `pnpm audit` only.

### Exposure in this app

- **pnpm**: a malicious dependency can write files outside the store, but only when the global virtual store is on and the install resolves dependencies afresh. The setting is off by default and not set in this repo. CI installs with `--frozen-lockfile`, a path the advisory says is already guarded.
- **domutils**: arrives through astro > svgo > css-select. svgo always passes css-select its own adapter, so domutils is loaded but its functions are not called. Astro loads svgo only when an SVG optimizer is configured, and `astro.config.mjs` configures none.
- **postcss-selector-parser**: used by one lint rule in eslint-plugin-astro, on this repo's own CSS. The advisory says build-time use on trusted CSS is not affected.

## Detailed Findings

### domutils: override css-select, not domutils

> Now the fallback. The follow-up below found that svgo can be removed altogether.

There is no 3.x fix, and svgo 4.1.0 is still the latest release, so an update within range is not possible. That leaves two overrides:

| Override | Result | Assessment |
| --- | --- | --- |
| `css-select` 6 → 7 | brings domutils ^4.0.2, domhandler 6, nth-check 3, boolbase 2 as one published set | **recommended** |
| `domutils` 3 → 4 | css-select 6 runs on a domutils major it was not released with | works on paper, untested upstream |

The first is the change svgo itself has open in PR #2357 (css-select ^7, css-what ^8.1). Its evidence:

- The PR says the adapter needs no change. The `Adapter` type differs between 6.0.0 and 7.0.0 only in parameter names and comments.
- The PR's CI is green on Node 20, 22 and 24, including svgo's regression suite.
- A commenter reports byte-identical output on 150 SVGs compared with 4.1.0.

css-select 7 and domutils 4 are ESM-only and need Node 20.19 or later. The repo runs Node 26.

The css-what override added yesterday has to stay, because svgo also depends on css-what directly. Both can go when svgo ships #2357.

### postcss-selector-parser

An override already exists with its floor at 7.1.6. Raising it to 7.1.8 follows commit 0bd85392. `^7.1.8` should resolve to 7.2.1, which reverts the escaping change that broke CSS Modules in 7.2.0. `pnpm lint` covers the only use.

### pnpm

**Which version.** Both candidates clear the advisory:

| Version | Published | For | Against |
| --- | --- | --- | --- |
| 12.30.1 | 2026-12-17 | latest; includes later security fixes that have no npm advisory | about 20 minor releases of change |
| 12.10.1 | 2026-10-06 | smallest move | lacks those fixes |

**12.30.1 is recommended.** The later fixes include:

- 12.23: registry credentials are sent only over HTTPS or loopback
- 12.24: tarballs are read the way npm reads them, or refused
- 12.25: dependencies with an invalid `name` are refused
- 12.26: scripts run with an absolute `/bin/sh`

A scan of the release notes from 12.10 to 12.30 found nothing that clearly breaks this repo. The stricter failures concern workspaces, git or `file:` dependencies, pnpmfiles, config dependencies and unresolvable optional dependencies, and the repo uses none of them. `allowBuilds` and `overrides` still work. If 12.30.1 causes trouble, 12.10.1 is the fallback.

**What has to move together.** This is the first pnpm bump since mise became CI's installer, so it touches more files than the last one (97b25ece):

1. `package.json`: `packageManager`
2. `mise.lock`: regenerate with `mise lock --platform linux-x64,macos-arm64`. CI installs in locked mode, so a stale entry fails every job that installs pnpm.
3. `pnpm-lock.yaml`: the `packageManagerDependencies` document. **This is what the audit reads**, so changing `package.json` alone does not clear the finding.
4. `README.md` and `CLAUDE.md`: the stated version

mise already lists both 12.10.1 and 12.30.1.

### Proposed overrides

```yaml
"postcss-selector-parser@>=7.0.0 <7.1.8": ^7.1.8   # was <7.1.6: ^7.1.6
"css-select@>=6.0.0 <7.0.0": ^7.0.0                # fallback only, see the follow-up; crosses a major
```

pnpm's default one-day minimum release age blocks none of these. The newest is pnpm 12.30.1, six days old.

### Retire the zod 3 ignore

In scope; see the second follow-up.

## Code References

- [`package.json:100`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/package.json#L100) - the pnpm pin
- [`pnpm-workspace.yaml:21-37`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/pnpm-workspace.yaml#L21-L37) - the overrides to edit, and the zod ignore
- [`mise.lock:31-46`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/mise.lock#L31-L46) - pnpm's locked URLs and checksums
- [`pnpm-lock.yaml:4-11`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/pnpm-lock.yaml#L4-L11) - `packageManagerDependencies`
- [`.github/workflows/ci.yml:102`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/.github/workflows/ci.yml#L102) - the audit gate; line 442 makes `deploy` need `verify`
- [`eslint.config.js:49-69`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/eslint.config.js#L49-L69) - both React lint plugins
- [`README.md:18`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/README.md#L18), [`CLAUDE.md:3`](https://github.com/dobrek/ib-timetable-planner/blob/3495b3b800f215807b1b3b8422c9c0ce8ad9c9e8/CLAUDE.md#L3) - stated pnpm version
- `node_modules/.pnpm/svgo@4.1.0/node_modules/svgo/lib/xast.js` - every css-select call passes `createAdapter(...)`

## Architecture Insights

- The repo's order of preference is a lockfile update, then the smallest direct bump, then a range-keyed override, then an ignore with a reason. Both overrides fit it. pnpm 12.30.1 departs from "smallest", for the reason above.
- pnpm audits itself through the lockfile's `packageManagerDependencies`, so the package manager is now part of the audited surface.
- Avoid a plain `pnpm update`: it can move `supabase`, and with it CI's stack images.

## Historical Context (from prior changes)

- `context/archive/2026-12-22-security-updates-22-12/research.md` - yesterday's round: astro, vite, parse5, semver, css-what, and the steiger 0.11 check
- Commit 97b25ece - the previous pnpm bump (11.25.0 to 12.9.1)
- Commit 0bd85392 - raising the postcss-selector-parser floor to 7.1.6

## Open Questions

1. ~~pnpm 12.30.1 or 12.10.1?~~ **Decided 2026-12-23:** the latest, 12.30.1.
2. Does the newer pnpm rewrite other parts of `pnpm-lock.yaml`? Check the diff after the first install.
3. Does its audit report more? 12.22 fixed `pnpm audit` dropping advisories whose `id` is a string. Re-run the audit after the bump, not only before.
4. ~~Retire the zod 3 ignore here, or as a separate change?~~ **Decided 2026-12-23:** here. This replaces an earlier decision the same day to leave it.
5. The full gate still has to run on the new versions: `/verify`, integration and e2e.
6. ~~Remove svgo, or override css-select?~~ **Decided 2026-12-23:** remove svgo.

## Follow-up Research 2026-12-23T08:41:10+01:00

**Question:** if svgo never calls domutils, can pnpm leave the dependency out?

**Yes, by removing svgo. Removing only domutils does not work.** pnpm supports this with `"-"` as the override value.

Checked with the installed packages, by making Node refuse to find one package at a time:

| Removed | Result |
| --- | --- |
| domutils | svgo fails to load: css-select imports domutils at the top of its entry file, used or not |
| svgo | `astro/config` and this repo's `astro.config.mjs` load, and nothing looks svgo up |
| svgo, then calling Astro's `svgoOptimizer()` | fails with "Cannot find package 'svgo'" |

Why svgo is not needed here:

- Astro 7.4.14 has one runtime import of svgo, inside `svgoOptimizer()` (`dist/assets/svg/svgo.js`), and loads it only when that function runs.
- It runs only if `experimental.svgOptimizer` is set. The repo does not set it, and its only SVG is `public/favicon.svg`, served as is.
- Astro is svgo's only dependent in the lockfile.
- Astro's type file for the optimizer refers to svgo's types. `skipLibCheck` is on, so `pnpm check` should not mind. Not run.

### Proposed overrides (replaces the earlier proposal)

```yaml
# Astro loads svgo only for experimental.svgOptimizer, which this app does not use.
# Remove this line before turning that option on.
"astro>svgo": "-"
"postcss-selector-parser@>=7.0.0 <7.1.8": ^7.1.8   # was <7.1.6: ^7.1.6
```

Delete the existing `svgo` and `css-what` overrides: nothing would match them.

| | Remove svgo | Override css-select to 7 |
| --- | --- | --- |
| Clears the 6 domutils findings | yes | yes |
| Override entries for this chain | 1 | 3 |
| Installed packages | 14 fewer | same set, newer majors |
| Future advisories in this chain | gone | come back, as they did two days running |
| Cost | SVG optimization needs svgo restored first; the failure is loud | a major ahead of svgo's own release |

**Recommended: remove svgo.** Still to verify on a real install: that the lockfile drops the chain, that the audit is clean, and that `pnpm check` and `pnpm build` pass.

## Follow-up Research 2026-12-23T08:45:44+01:00

**Question:** what does it take to remove zod 3 (GHSA-mrhx-c7xc-m3w5, high, ignored)?

The advisory: validating a very large array of invalid items records an issue per item with no cap, until memory runs out. Fixed in 4.6.6; there is no 3.x fix. The app's own zod is 4.6.7.

In the lockfile only `steiger@0.6.0` and `eslint-plugin-react-compiler` depend on zod 3.25.76, directly and through `zod-validation-error` 3.5.4. Both have to change; either one alone keeps it. Forcing zod 4 with an override breaks steiger 0.6.

### steiger

- `package.json`: `steiger` to `^0.11.0`, `@feature-sliced/steiger-plugin` to `^0.9.0`. Both were published on 2026-12-19. steiger 0.11.0 pins plugin 0.9.0, so the two plugin versions installed today (0.6.0 and 0.7.0) become one.
- The published notes for 0.9 to 0.11 show nothing that affects `steiger.config.ts`. The releases for 0.7 and 0.8 have no notes on GitHub.
- Plugin 0.9.0 fixes false `typo-in-layer-name` errors for prefixed folders such as `_pages`, which this repo has.
- The 2026-12-22 research found `pnpm steiger` passing on this pair. On the current version it passes today.

### eslint-plugin-react-compiler

- `eslint.config.js`: remove the import (line 7), the plugin entry (line 61) and the rule (line 67). `package.json:85`: remove the dependency.
- React's docs now give eslint-plugin-react-hooks as the plugin for the compiler rules. ESLint's resolved config for `SlotCell.tsx` shows 16 of its rules already active.
- **Coverage:** both plugins were run on 10 small samples. The old one caught 4 compiler problems (mutated prop, global write, state set in render, conditional hook). The recommended set caught those 4 plus 3 more (ref write, impure call, component made in render). Neither flagged the other two compiler samples. This is a small sample, but it answers the earlier worry about lost coverage.
- No `eslint-disable` comment names the old plugin's rule.
- `babel-plugin-react-compiler`, which compiles the islands, is a separate package and stays.
- `context/foundation/stack-assessment.md:46` says the compiler is lint-backed by the old plugin. Update it in the same change (lessons.md: a doc that cites a mechanism is coupled to it).

### pnpm-workspace.yaml

Delete the whole `audit:` block, comment included. The zod entry is its only one.

**Still to verify on a real install:** `pnpm why zod` shows only 4.x, `pnpm audit` shows 0 ignored, and `pnpm lint`, `pnpm steiger` and `pnpm check` pass.
