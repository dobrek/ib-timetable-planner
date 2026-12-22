# Security Updates 22-12 — Plan Brief

> Full plan: `context/changes/security-updates-22-12/plan.md`
> Research: `context/changes/security-updates-22-12/research.md`

## What & Why

Move five npm packages to fixed versions so `pnpm audit` is clean again. A critical vite finding and a high parse5 finding will fail CI's audit step on the next run, which also blocks deploys.

## Starting Point

`pnpm audit` has 9 active findings; `uv audit` has none. The upgrades and cleanups were trialled in a scratch copy, where the audit, type check, lint, unit tests and build passed.

## Desired End State

The audit is clean with one deliberate ignore (zod 3, dev tooling only). The app behaves as before, except that malformed URLs get a 400 instead of a redirect.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Astro version | 7.4.14 | Trialled, and fixes a cancelled-request bug on Workers | Plan |
| vite | Updated in the same commit as astro | Astro alone leaves a second, vulnerable vite | Research |
| css-what | Override across a major | svgo has no release with the fix | Research |
| Cleanups | Included | Small, and in the same files | Plan |
| Delivery | One PR, three code commits | One deploy, still reviewable | Plan |
| Verification | Local integration and e2e, a manual board check, then CI | Covers what the trial could not | Plan |

## Scope

**In scope:** astro, vite, parse5, semver, css-what; removing the braces ignore; correcting the zod ignore's comment; devalue 6.

**Out of scope:** steiger, `@astrojs/cloudflare` 15, `@astrojs/react` 7, vitest 5, jsdom 31, Edge Function imports, the solver image, fixing `astro dev`.

## Architecture / Approach

No application code changes. Lockfile updates where the ranges allow, one direct bump, one override.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Security upgrades | Clean audit, one vite | Ending up with two vites |
| 2. Cleanups | Accurate ignores, devalue 6 | Very low |
| 3. Verification and PR | Proof on real runtime paths | Styling or board regressions from astro 7.4 |

**Prerequisites:** local Supabase stack, and the solver's machine password for the local suites.
**Size:** three small phases; most of the work is verification.

## Open Risks & Assumptions

- Astro 7.4 changes how island CSS is split, and no automated test checks styling.
- `astro dev` cold starts cannot be tested in a clean copy; it already fails there.
- The integration suite fails at random about once in five runs, unrelated to this change.
- Merging deploys to production, so no solve may be running.

## Success Criteria (Summary)

- `pnpm audit` is clean and CI passes.
- Sign-in, the board and Generate work as before.
- Pages look the same in light and dark.
