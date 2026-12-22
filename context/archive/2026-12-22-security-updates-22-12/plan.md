# Security Updates 22-12 Implementation Plan

## Overview

Clear all active `pnpm audit` findings by moving vite, astro, parse5, semver and css-what to fixed versions, and tidy three related dependency entries. `uv audit` is already clean, so the solver does not change.

## Current State Analysis

- `pnpm audit` reports 9 active findings: vite (critical), parse5 (high), astro (moderate, low), semver (moderate, two copies), css-what (three moderate). One more high (zod 3) is ignored on purpose.
- CI's `verify` job runs `pnpm audit --audit-level=high` (`.github/workflows/ci.yml:102`) and `deploy` needs it, so the next run on `main` fails on an unchanged tree.
- The full set of upgrades and cleanups was trialled in a scratch copy. Audit, check, lint, steiger, 2951 unit tests and the build passed with the upgrades; audit, check and the campaign tests passed again with the cleanups added.
- Not trialled: integration, e2e, signed-in pages, the board, a hosted deploy.

## Desired End State

`pnpm audit` reports 0 vulnerabilities with 1 ignored (zod 3). The lockfile holds one vite, at 8.4.4 or later. The app behaves as before, except that a malformed URL now gets a 400.

### Key Discoveries:

- Bumping astro alone leaves two vites: 8.4.x for astro and the vulnerable 8.3.5 for everything else. Both must move in the same commit.
- `pnpm update vite@<version>` is refused for a transitive package. The unversioned form works.
- svgo 4.1.0, the latest release, pins `css-what ^7`, so css-what needs an override across a major. svgo's output was identical on a styled sample SVG.
- `braces` 3.0.3 is still installed, but the audit no longer reports it (`pnpm-workspace.yaml:29-32`).
- zod 3 arrives through `eslint-plugin-react-compiler` as well as steiger, which its ignore comment does not say.
- `bench/campaign/http-client.ts:171` parses action responses that astro 7.4 serializes with devalue 6.

## What We're NOT Doing

- The steiger bump, `@astrojs/cloudflare` 15, `@astrojs/react` 7, vitest 5, jsdom 31.
- astro 7.5.x, wrangler, or the `supabase` CLI (it would move CI's stack images).
- Edge Function (Deno) imports and the solver's base image, which neither audit covers.
- Fixing `astro dev`, which fails to start in a clean copy with or without this change.
- Removing the `devalue` 5 override: `@astrojs/react` 6 still installs devalue 5.
- Committing the `.claude/settings.json` permission change that is in the working tree.

## Implementation Approach

Follow the repo's order of preference: lockfile update, then the smallest direct bump, then a range-keyed override. One PR, three code commits: astro with vite; parse5, semver and css-what; then the cleanups. Never run a plain `pnpm update`.

## Critical Implementation Details

- **State sequencing**: `pnpm preview` runs in the background and breaks when `dist/` is rebuilt under it, so stop it before any build and start it again after. `.dev.vars` must be in place before the build.
- **Debug & observability**: this worktree has no `.env.test.local`. Without the stack's keys in the environment, the integration suites skip and still exit 0. Read the summary for "passed", not the exit code.

## Phase 1: Security upgrades

### Overview

Move every vulnerable package to a fixed version, in two commits.

### Changes Required:

#### 1. astro and vite

**File**: `package.json`, `pnpm-lock.yaml`

**Intent**: Raise astro to 7.4.14 and bring every vite copy to one fixed version in the same commit.

**Contract**: `astro` becomes `^7.4.14`; nothing else in `package.json` changes. vite stays transitive.

```bash
pnpm update astro@7.4.14
pnpm update --depth 100 vite     # no version: a pinned one is refused
```

pnpm may pick a vite newer than 8.4.4. That is fine if there is only one vite and the gates pass.

#### 2. parse5, semver and css-what

**File**: `pnpm-workspace.yaml`, `pnpm-lock.yaml`

**Intent**: Update parse5 and both semver lines within their parents' ranges, and override css-what because svgo has no release with the fix.

**Contract**: new override `"css-what@>=7.0.0 <8.1.0": ^8.1.0`, with a short comment saying it crosses a major because svgo pins `^7`, and can go once svgo ships the bump (svg/svgo#2357). Then `pnpm install --no-frozen-lockfile` and `pnpm update --depth 100 semver parse5`.

### Success Criteria:

#### Automated Verification:

- [ ] `pnpm audit` reports 0 vulnerabilities, with only already-ignored advisories left
- [ ] `pnpm why -r vite` shows exactly one vite version, 8.4.4 or later
- [ ] `package.json` differs only in the `astro` range, and `supabase`, `wrangler`, `@astrojs/cloudflare` and `@astrojs/react` keep their lockfile versions
- [ ] `pnpm install --frozen-lockfile` succeeds
- [ ] `pnpm astro sync`, then `pnpm check`, `pnpm lint`, `pnpm steiger` and `pnpm test` pass
- [ ] `pnpm build` passes, including the postbuild key check

---

## Phase 2: Dependency cleanups

### Overview

Remove one stale ignore, correct one comment and align one dev dependency, in one commit.

### Changes Required:

#### 1. Audit ignores

**File**: `pnpm-workspace.yaml`

**Intent**: Remove the braces ignore, which no longer matches a reported advisory, and make the zod comment accurate.

**Contract**: delete `GHSA-vfj7-8cjw-p6xm` and its comment. Keep `GHSA-mrhx-c7xc-m3w5`. Its comment must name both sources of zod 3 (steiger 0.6 and `eslint-plugin-react-compiler` 19.1.0-rc.2), say that both are dev-time only, note that steiger 0.11 already uses zod 4, and set the drop condition to both sources being gone. Keep the fact that steiger 0.6 fails on a zod 4 override.

#### 2. devalue

**File**: `package.json`, `pnpm-lock.yaml`

**Intent**: Parse campaign action responses with the same devalue major that astro uses to serialize them.

**Contract**: devDependency `devalue` becomes `^6.0.4`. No code change in `bench/campaign/`.

### Success Criteria:

#### Automated Verification:

- [ ] `pnpm audit` still reports 0 vulnerabilities, with exactly 1 ignored
- [ ] `pnpm exec vitest run bench/campaign` passes
- [ ] `pnpm check` and `pnpm lint` pass

---

## Phase 3: Full verification and PR

### Overview

Run the suites the trial could not, check the board by hand, then open the PR.

### Changes Required:

#### 1. Local integration and e2e

**File**: none

**Intent**: Prove the runtime paths on the real branch before pushing.

**Contract**: needs the local Supabase stack and a native solver.

- Set the profile with `pnpm env:local`.
- Start the solver as README's tier 1 describes, with `SOLVER_MAX_CONCURRENT_JOBS=2`. It needs `SOLVER_MACHINE_PASSWORD` in the shell, which the developer supplies.
- Pass the stack's `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_KEY` inline from `pnpm exec supabase status -o env`; never write them to a file. Set `SOLVER_URL` for the integration run.
- Integration: `pnpm test:integration --maxWorkers=2`.
- e2e: build, start `pnpm preview`, wait for port 4321, run `node scripts/provision-e2e-author.mjs`, then `pnpm exec playwright test`. `pnpm test:e2e` alone fails here because preview runs in the background.
- Run integration and e2e one after the other: they share one database and one solver.
- The integration lane is known to fail at random about once in five runs. If a failing file has no link to this diff, rerun it and record both results.

#### 2. Pull request

**File**: none

**Intent**: Ship as one PR that explains the css-what override and lists the versions moved.

**Contract**: base `main`, conventional title such as `chore(deps): clear pnpm audit advisories`. Leave `.claude/settings.json` out. Pushing and opening the PR need the user's go-ahead. Merging deploys, so merge only when no production solve is running.

### Success Criteria:

#### Automated Verification:

- [ ] `/verify` passes
- [ ] Integration suites pass locally, with the solver suites run and not skipped
- [ ] The e2e suite passes locally against a fresh build
- [ ] All CI jobs on the PR pass

#### Manual Verification:

- [ ] On the local preview, sign in and open a plan: the board loads, a course drags and drops, and the placement survives a reload
- [ ] Styling looks right on sign-in, dashboard, a catalog page and the board, in light and dark
- [ ] Navigation between pages and the browser's Back button work
- [ ] After merge, the production site loads and a plan opens

**Implementation Note**: Pause after the local suites for the manual checks, before pushing. The last manual check happens after the deploy.

---

## Testing Strategy

### Unit Tests:

- No new tests: there is no new behaviour. The campaign tests cover the devalue change.

### Integration Tests:

- The existing integration and e2e suites, including Generate to a finished board, cover Actions, middleware and the solver path on the new versions.

### Manual Testing Steps:

1. Stop any running preview, then `pnpm build && pnpm preview`.
2. Sign in, open a plan, drag a course to a free slot, reload.
3. Compare light and dark themes on the four pages above.
4. Move between pages with links and Back.

## Migration Notes

No schema or data change. To undo, revert the squash commit and merge that; do not use `wrangler rollback` as the plan. A revert brings the audit findings back, so CI would block its deploy: prefer fixing forward.

## References

- Research: `context/changes/security-updates-22-12/research.md`
- Earlier advisory fixes: commits c0ca85a4, 76d8ba26, 0bd85392
- CI recipes for both suites: `.github/workflows/ci.yml:160-311`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Security upgrades

#### Automated

- [x] 1.1 `pnpm audit` reports 0 vulnerabilities, with only already-ignored advisories left — bc9a6963
- [x] 1.2 `pnpm why -r vite` shows exactly one vite version, 8.4.4 or later — bc9a6963
- [x] 1.3 `package.json` differs only in the `astro` range, and the held packages keep their lockfile versions — bc9a6963
- [x] 1.4 `pnpm install --frozen-lockfile` succeeds — bc9a6963
- [x] 1.5 `pnpm astro sync`, `pnpm check`, `pnpm lint`, `pnpm steiger` and `pnpm test` pass — bc9a6963
- [x] 1.6 `pnpm build` passes, including the postbuild key check — bc9a6963

### Phase 2: Dependency cleanups

#### Automated

- [x] 2.1 `pnpm audit` still reports 0 vulnerabilities, with exactly 1 ignored — 69fb2e28
- [x] 2.2 `pnpm exec vitest run bench/campaign` passes — 69fb2e28
- [x] 2.3 `pnpm check` and `pnpm lint` pass — 69fb2e28

### Phase 3: Full verification and PR

#### Automated

- [x] 3.1 `/verify` passes — 15ca475d
- [x] 3.2 Integration suites pass locally, with the solver suites run and not skipped — 15ca475d
- [x] 3.3 The e2e suite passes locally against a fresh build — 15ca475d
- [x] 3.4 All CI jobs on the PR pass — 15ca475d

#### Manual

- [x] 3.5 Signed-in board check: load, drag and drop, reload — 15ca475d
- [x] 3.6 Styling looks right on the four pages, in light and dark — 15ca475d
- [x] 3.7 Page navigation and the Back button work — 15ca475d
- [x] 3.8 After merge, the production site loads and a plan opens
