# Pnpm Audit Fixes 23-12 Implementation Plan

## Overview

Clear every `pnpm audit` finding, the ignored one included, by moving to pnpm 12.30.1, removing svgo, raising postcss-selector-parser and dropping zod 3. Two small settings go with it: turn off pnpm's agent-skill linking and delete an override that no longer matches anything.

## Current State Analysis

- `pnpm audit` reports 8 findings (1 critical, 2 high, 5 moderate) and 1 ignored high (zod 3). See `research.md` for each advisory and its exposure.
- CI's `verify` job runs `pnpm audit --audit-level=high` (`.github/workflows/ci.yml:102`) and `deploy` needs it, so nothing deploys until this lands.
- The full target state was trialled in a scratch clone on 2026-12-23, on macOS. Audit, check, lint, steiger, 2951 unit tests and the build passed.
- **The built app does not change.** Building before and after at one path with a fixed `ASTRO_KEY` gave a byte-identical `dist/`.
- Not trialled: Linux, CI's caches, integration and e2e. The PR's CI covers all four.

## Desired End State

`pnpm audit` prints "No known vulnerabilities found" with nothing ignored. `pnpm-workspace.yaml` has no `audit` block. Developers and CI both run pnpm 12.30.1 from `mise.lock`. The deployed app is the same as before.

### Key Discoveries:

- `mise lock` changes only the pnpm block of `mise.lock` when it runs with an empty `MISE_CONFIG_DIR`.
- pnpm 12.30.1 changes only its own entries in `pnpm-lock.yaml`, and rewrote them even during a `--frozen-lockfile` run that exited 0. A stale lockfile may therefore not fail CI, so check that it is committed up to date.
- pnpm can now link agent skills shipped by dependencies into `.claude/skills`. Every install lists `@playwright/cli` as awaiting approval, while this repo commits its own, different copy of that skill. `skills.dirs: []` turns the feature off.
- `brace-expansion@>=5.0.6 <5.0.12` matches nothing, because minimatch 11.0.10 already asks for `^5.0.12`. Removing it leaves the resolved packages identical.
- Lint coverage holds without `eslint-plugin-react-compiler`: on four isolated samples the old and new configs report the same problems, apart from one duplicate.
- steiger 0.11 still fails on a planted upward import, and the audit gate still exits 1 on the old lockfile.
- `supabase`, `wrangler`, `astro`, `vite`, `@astrojs/cloudflare` and `@astrojs/react` keep their versions, so CI's stack images do not move.

## What We're NOT Doing

- Any other dependency bump, and never a plain `pnpm update`.
- Overriding css-select to 7. It stays the fallback if removing svgo causes trouble.
- Local integration and e2e runs before the PR. The app build is identical, and CI runs both.
- Fixing pnpm's peer dependency warnings (eslint, typescript, vitest) or the two deprecated packages it lists. They are warnings only.
- Updating the pnpm version in `context/foundation/health-check.md` and `stack-assessment.md:11`. Both are dated snapshots.
- Changing mise's own version, or anything under `.github/`.

## Implementation Approach

One PR with one commit per phase, so the package manager and the dependency changes can be found or undone separately. After Phase 1 alone the audit still fails on domutils; the branch goes green with Phase 2.

## Phase 1: Move to pnpm 12.30.1

### Overview

Bump pnpm everywhere it is pinned or stated, and turn off agent-skill linking.

### Changes Required:

#### 1. The pin and the toolchain lock

**File**: `package.json`, `mise.lock`

**Intent**: Move the one pnpm pin and regenerate the lock that CI installs from.

**Contract**: `packageManager` becomes `pnpm@12.30.1`. Then:

```bash
MISE_CONFIG_DIR="$(mktemp -d)" mise lock --platform linux-x64,macos-arm64   # keeps global tools out of the lock
mise install pnpm
```

#### 2. Agent skills

**File**: `pnpm-workspace.yaml`

**Intent**: Stop dependencies from offering agent skills to this repo, and stop the notice on every install.

**Contract**: a top-level `skills:` block with `dirs: []`, and a one-line comment giving the reason: the repo commits its own skills in `.claude/skills`.

#### 3. The package lockfile

**File**: `pnpm-lock.yaml`

**Intent**: Record the new pnpm, because the audit reads its version from here.

**Contract**: `pnpm install --no-frozen-lockfile`. Only `pnpm@…` and `@pnpm/exe.*` entries may change. Two new platforms, `linux-loong64` and `netbsd-x64`, are expected.

#### 4. Stated versions

**File**: `README.md`, `CLAUDE.md`

**Intent**: Keep the documented version true.

**Contract**: `12.9.1` becomes `12.30.1` at `README.md:18` and `CLAUDE.md:3`.

### Success Criteria:

#### Automated Verification:

- [ ] `pnpm --version` prints 12.30.1 in the repo
- [ ] `mise.lock` differs only in its pnpm block, and running the `mise lock` command again changes nothing
- [ ] `pnpm-lock.yaml` differs only in pnpm's own entries
- [ ] `pnpm install --frozen-lockfile` passes, leaves `pnpm-lock.yaml` unchanged and prints no "Packages awaiting approval"
- [ ] `pnpm audit` no longer lists pnpm

---

## Phase 2: Clear the dependency findings

### Overview

Remove svgo and zod 3 from the tree, raise postcss-selector-parser, and delete the entries that are no longer needed.

### Changes Required:

#### 1. Baseline build

**File**: none

**Intent**: Keep a build from before the changes, to prove afterwards that the app is the same.

**Contract**: do this before any edit in this phase, outside the repo. Use the same shell command, path and key for both builds, and do not add `.dev.vars` in between.

```bash
export ASTRO_KEY="$(openssl rand -base64 32)"        # Astro picks a random key per build otherwise
node node_modules/astro/bin/astro.mjs build && mv dist "$SCRATCH/dist-before"
# after the changes are installed:
node node_modules/astro/bin/astro.mjs build && diff -r "$SCRATCH/dist-before" dist
```

#### 2. Overrides and the audit ignore

**File**: `pnpm-workspace.yaml`

**Intent**: Remove svgo, lift postcss-selector-parser past its advisory, and drop what no longer applies.

**Contract**:

- Delete the overrides for `svgo`, `css-what` (with its comment) and `brace-expansion@>=5.0.6 <5.0.12`. Keep the `brace-expansion` 1.x one.
- Replace the postcss-selector-parser override and add the svgo removal, as below.
- Delete the whole `audit:` block, comment included.

```yaml
  "postcss-selector-parser@>=7.0.0 <7.1.8": ^7.1.8
  # Astro loads svgo only for experimental.svgOptimizer, which this app does not use.
  # Remove this line before turning that option on.
  "astro>svgo": "-"
```

#### 3. steiger and the React Compiler lint plugin

**File**: `package.json`, `eslint.config.js`

**Intent**: Remove both sources of zod 3. They must go together, because either one alone keeps it.

**Contract**:

- `steiger` becomes `^0.11.0` and `@feature-sliced/steiger-plugin` becomes `^0.9.0`.
- `eslint-plugin-react-compiler` goes from `package.json`, along with its import, plugin entry and rule in `eslint.config.js` (lines 7, 61 and 67).
- `babel-plugin-react-compiler` stays: it compiles the islands.

#### 4. The lockfile

**File**: `pnpm-lock.yaml`

**Intent**: Resolve the changes above and nothing else.

**Contract**: `pnpm install --no-frozen-lockfile`.

#### 5. Stack assessment

**File**: `context/foundation/stack-assessment.md`

**Intent**: Line 46 names the plugin this phase removes (lessons.md: a doc that cites a mechanism is coupled to it).

**Contract**: the compiler is lint-backed by the compiler rules in `eslint-plugin-react-hooks`.

### Success Criteria:

#### Automated Verification:

- [ ] `pnpm audit` prints "No known vulnerabilities found", exits 0 and reports nothing ignored
- [ ] `grep -nE "(svgo|css-select|css-what|domutils)@|zod@3" pnpm-lock.yaml` finds nothing, and postcss-selector-parser is at 7.1.8 or later
- [ ] `supabase`, `wrangler`, `astro`, `vite`, `@astrojs/cloudflare`, `@astrojs/react` and zod 4 keep their lockfile versions
- [ ] The install prints no "override matched no dependency" warning
- [ ] `pnpm astro sync`, `pnpm check`, `pnpm lint`, `pnpm steiger` and `pnpm test` pass
- [ ] `diff -r` finds no difference between the baseline build and the new one

---

## Phase 3: Verify and open the PR

### Overview

Run the full local gate, let CI test Linux and the runtime suites, then merge and check production.

### Changes Required:

#### 1. Pull request

**File**: none

**Intent**: Ship as one PR that explains why svgo is removed and what must be undone before using Astro's SVG optimizer.

**Contract**:

- Base `main`, title such as `chore(deps): clear pnpm audit advisories and bump pnpm to 12.30.1`.
- Pushing and opening the PR need the user's go-ahead.
- Merging deploys, so merge only when no production solve is running.
- If pnpm 12.30.1 itself fails on Linux, the fallback is 12.10.1, which also clears the advisory. Check first whether it knows the `skills` setting.
- The integration lane sometimes fails at random. Rerun the failed job once before looking for a cause in this diff.

### Success Criteria:

#### Automated Verification:

- [ ] `/verify` passes
- [ ] All CI jobs on the PR pass, and the install step's log shows pnpm v12.30.1

#### Manual Verification:

- [ ] After merge, the `deploy` job succeeds, the production site loads and a plan opens

---

## Testing Strategy

### Unit Tests:

- No new tests: there is no new behaviour. The existing suite, lint and steiger run on the new tools.

### Integration Tests:

- The existing integration and e2e suites run in the PR's CI, installed by the new pnpm.

### Manual Testing Steps:

1. After the deploy, open the production site and sign in.
2. Open a plan and check that the board loads.

## Migration Notes

- No schema or data change.
- After pulling this change, each checkout needs `mise install` to get pnpm 12.30.1.
- A revert brings the audit findings back, so CI would block its deploy. Fix forward instead.

## References

- Research: `context/changes/pnpm-audit-fixes-23-12/research.md`
- Previous round: `context/archive/2026-12-22-security-updates-22-12/`
- Previous pnpm bump: commit 97b25ece

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Move to pnpm 12.30.1

#### Automated

- [x] 1.1 `pnpm --version` prints 12.30.1 in the repo — 419e5312
- [x] 1.2 `mise.lock` differs only in its pnpm block, and re-locking changes nothing — 419e5312
- [x] 1.3 `pnpm-lock.yaml` differs only in pnpm's own entries — 419e5312
- [x] 1.4 `pnpm install --frozen-lockfile` passes, leaves the lockfile unchanged and prints no approval notice — 419e5312
- [x] 1.5 `pnpm audit` no longer lists pnpm — 419e5312

### Phase 2: Clear the dependency findings

#### Automated

- [x] 2.1 `pnpm audit` finds no vulnerabilities and reports nothing ignored — af305301
- [x] 2.2 svgo, css-select, css-what, domutils and zod 3 are gone from the lockfile, and postcss-selector-parser is at 7.1.8 or later — af305301
- [x] 2.3 The held packages keep their lockfile versions — af305301
- [x] 2.4 The install prints no "override matched no dependency" warning — af305301
- [x] 2.5 `pnpm astro sync`, `pnpm check`, `pnpm lint`, `pnpm steiger` and `pnpm test` pass — af305301
- [x] 2.6 The build is identical to the baseline build — af305301

### Phase 3: Verify and open the PR

#### Automated

- [x] 3.1 `/verify` passes — bb8d4e87
- [x] 3.2 All CI jobs on the PR pass on pnpm 12.30.1 — bb8d4e87

#### Manual

- [x] 3.3 After merge, the deploy succeeds, the production site loads and a plan opens
