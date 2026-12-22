---
date: 2026-12-22T08:30:00+0100
researcher: Dobromir Kropielnicki
git_commit: d24bc31f610a226e1e8ef6e75a466c7fca9895b8
branch: security-update-22-12-26
repository: dobrek/ib-timetable-planner
topic: "pnpm and uv audit findings, and feasibility of updating to fixed versions"
tags: [research, dependencies, security, pnpm-audit, uv-audit, vite, astro, css-what]
status: complete
last_updated: 2026-12-22
last_updated_by: Dobromir Kropielnicki
---

# Research: pnpm and uv audit findings, and feasibility of the fixes

**Date**: 2026-12-22 · **Commit**: d24bc31f (on `origin/main`) · **Branch**: security-update-22-12-26 · **Repository**: dobrek/ib-timetable-planner

## Research Question

Check `pnpm audit` and `uv audit`, and the feasibility of updating each library to a fixed version.

## Summary

- **`uv audit`: clean.** 53 packages, no known vulnerabilities. No solver change is needed.
- **`pnpm audit`: 9 active findings in 5 packages** (1 critical, 1 high, 6 moderate, 1 low), plus 1 high that is already ignored (zod 3). See the table.
- **CI is red on the next run.** `pnpm audit --audit-level=high` gates `verify`, and `deploy` needs `verify`. The vite (critical) and parse5 (high) findings fail it on an unchanged tree.
- **All of it is fixable now, with no major bump of a direct dependency.** A trial in a scratch copy reached a clean audit with one `package.json` change, one new override and lockfile updates.
- **Main trap: two vites.** Bumping astro alone installs vite 8.4.4 for astro and leaves the vulnerable 8.3.5 for everything else. Vite must be updated in the same step.
- **Practical exposure is low.** The critical one needs a network-exposed dev server, and nothing in the repo passes `--host`.

## Findings

| Package (installed) | Advisory | Severity | Fixed in | Route |
| --- | --- | --- | --- | --- |
| vite 8.3.5 | GHSA-p4f5-76q4-ffq7 | critical | 8.3.7 | lockfile update (transitive, ranges allow it) |
| parse5 8.0.1 | GHSA-wp8c-jm64-5g84 | high | 8.1.1 | lockfile update (via jsdom 29.1.1) |
| astro 7.3.8 | GHSA-r3h5-4585-7x3w | moderate | 7.4.7 | direct bump |
| astro 7.3.8 | GHSA-mh32-jxcr-mh9f | low | 7.4.5 | same bump |
| semver 7.8.5 and 6.3.1 | GHSA-rfgr-cjwv-66j6 (listed twice) | moderate | 7.8.6 / 6.3.2 | lockfile update |
| css-what 7.0.0 | GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff | moderate | 8.1.0 | **override across a major** |

### Exposure in this app

- **vite**: affects a dev server exposed with `--host` / `server.host`. The advisory does not mention build or preview.
- **astro r3h5**: concerns `@astrojs/node`. This app uses the Cloudflare adapter, so it should not apply (inferred).
- **astro mh32**: needs untrusted input used as an element name. A grep for the usual dynamic-tag names in `.astro` files found none (under Code References).
- **css-what**: reached only through astro > svgo; needs untrusted selectors.
- **semver**: reached through build, lint and image tooling; needs untrusted range strings.
- **parse5**: reached only through jsdom, in the test lane.

## Detailed Findings

### The combination that was trialled (variant C)

- `astro` `^7.3.8` → `^7.4.14`, the only `package.json` change
- vite 8.3.5 → 8.4.4, parse5 → 8.1.1, semver → 7.8.6 and 6.3.2, by lockfile update
- new override `"css-what@>=7.0.0 <8.1.0": ^8.1.0`
- unchanged: `@astrojs/cloudflare` 14.3.1, `@astrojs/react` 6.0.5, vitest 4.1.12, jsdom 29.1.1, wrangler 4.130.0, supabase 2.117.0

```bash
# after adding the css-what override to pnpm-workspace.yaml
pnpm install --no-frozen-lockfile
pnpm update astro@7.4.14
pnpm update --depth 100 vite semver parse5   # no version on vite: a pinned one is refused for a transitive
```

Results, baseline and variant C run side by side:

| Check | Baseline | Variant C |
| --- | --- | --- |
| `pnpm audit` | 9 findings, 1 ignored | 0 findings, 1 ignored |
| `astro sync`, `check`, `lint`, `steiger` | pass | pass |
| `pnpm test` | 2951 pass | 2951 pass |
| `pnpm build` + postbuild | pass | pass |
| React Compiler output in `dist/client` | 16 files | 16 files |
| Preview, signed out: sign-in, forgot, gated redirects | pass | same |
| Malformed URL (`/%zz`) | 302 to sign-in | 400 (documented in astro 7.4.5) |
| svgo output on one styled SVG | reference | identical |

**Not run:** integration and e2e suites, signed-in pages, the board, a hosted deploy.

### Version coupling: astro and vite

| astro | needs vite | Note |
| --- | --- | --- |
| 7.4.7 | ^8.3.5 | first version with both astro fixes |
| 7.4.8–7.4.12 | ^8.3.6 | |
| 7.4.13 | ^8.3.8 | |
| 7.4.14 | ^8.4.0 | |
| 7.5.3 | ^8.4.2 | published 2026-12-21 |

7.4.14 is preferred over a 7.4.12 + vite 8.3.8 pairing. It fixes a cancelled request during middleware/actions loading breaking later requests on Workers, and tightens action-name matching so middleware sees the action that runs. The cost is vite 8.4.0's changes: `optimizeDeps.rollupOptions` removed (not used here), top-level tsconfig respected in prebundling, CSS no longer externalized in SSR.

### css-what

- svgo 4.1.0 is the latest release and pins `css-what ^7`. The upstream fix is open (svg/svgo PR #2357, issue #2349).
- svgo uses only `parse` and `isTraversal`, and css-select 6 uses `parse` and `SelectorType`. All exist in 8.1.0.
- 8.x is ESM-only. Drop the override once svgo ships the bump.

### Majors to leave out

- **`@astrojs/cloudflare` 15**: needs astro 7.5, replaces the Wrangler config and deploy command. A migration, not a security fix.
- **`@astrojs/react` 7**: drops the `babel` option that carries the React Compiler here.
- **vitest 5, jsdom 31**: not needed for any finding.

### devalue moves to 6 inside astro

Astro 7.4 serializes action results with devalue 6. `bench/campaign/http-client.ts` parses them with the app's own `^5.9.4`. The two gave the same wire text and parsed each other's output on a mixed sample, so nothing breaks today. Moving the devDependency to `^6` would keep them aligned.

### Existing audit ignores

- **braces (GHSA-vfj7-8cjw-p6xm)**: already stale, so removable on its own. braces 3.0.3 is still installed, but an audit with the ignores removed no longer reports it.
- **zod 3 (GHSA-mrhx-c7xc-m3w5)**: still needed, and its comment is incomplete. It says zod 3 arrives only through steiger, but `eslint-plugin-react-compiler` 19.1.0-rc.2 brings it too. The "latest release (0.8.0)" note is also out of date: steiger 0.11.0 uses zod 4, and `pnpm steiger` passes on it with plugin 0.9.0. Bumping steiger removes one of the two sources, not the ignore.

This is optional cleanup, not needed for a clean audit.

### `astro dev` does not boot in a clean copy

It fails with `require is not defined` on both baseline and variant C. The Node 26 research recorded the same error, so it predates this change. It means the cold-start check that `ssrPrebundleDeps()` was built around could not be repeated here.

## Code References

- [`package.json`](https://github.com/dobrek/ib-timetable-planner/blob/d24bc31f610a226e1e8ef6e75a466c7fca9895b8/package.json) - the astro range to raise
- [`pnpm-workspace.yaml:6-37`](https://github.com/dobrek/ib-timetable-planner/blob/d24bc31f610a226e1e8ef6e75a466c7fca9895b8/pnpm-workspace.yaml#L6-L37) - overrides and audit ignores
- [`.github/workflows/ci.yml:102`](https://github.com/dobrek/ib-timetable-planner/blob/d24bc31f610a226e1e8ef6e75a466c7fca9895b8/.github/workflows/ci.yml#L102) - the pnpm audit gate; line 403 is uv's
- [`astro.config.mjs:31`](https://github.com/dobrek/ib-timetable-planner/blob/d24bc31f610a226e1e8ef6e75a466c7fca9895b8/astro.config.mjs#L31) - `ssrPrebundleDeps()`, sensitive to vite and astro changes
- [`bench/campaign/http-client.ts:171`](https://github.com/dobrek/ib-timetable-planner/blob/d24bc31f610a226e1e8ef6e75a466c7fca9895b8/bench/campaign/http-client.ts#L171) - parses devalue payloads
- Dynamic-tag exposure: `grep -rnE '<(Tag|Element|As|Component|Heading)\b|const (Tag|Element|As)\b' src --include='*.astro'` (no matches)

## Architecture Insights

- The repo's order of preference, inferred from past commits: lockfile update, then the smallest direct bump, then a range-keyed override, then `audit.ignore` with a reason and a drop condition. Variant C follows it.
- Neither audit sees the Edge Function's Deno imports (`@supabase/server` 1.9.2, `@supabase/supabase-js` 2.119.2) or the container's base image. Both were outside this check.
- Avoid a plain `pnpm update`: it can move `supabase`, and with it CI's stack images.

## Historical Context (from prior changes)

- `context/archive/2026-07-03-astro-migration-to-v7/plan.md` - cold-start, HMR and React Compiler checks for astro bumps
- `context/archive/2026-10-22-bump-node-to-v26/research.md:220` - the `astro dev` boot failure
- `context/foundation/health-check.md:417-426` - majors go one per PR, outside a production solve
- Commits c0ca85a4, 76d8ba26, 0bd85392 - earlier advisory fixes

## Open Questions

1. ~~Take the optional cleanup here, or separately?~~ **Decided 2026-12-22:** included here: remove the stale braces ignore, correct the zod ignore's comment, move the `devalue` devDependency to 6. The steiger bump stays out.
2. vite 8.4.5 was under a day old and was not selected. A later run may resolve it instead of 8.4.4; re-run the gates on whatever lands.
3. Integration, e2e and a signed-in board drag-and-drop still need a run on the real branch.
