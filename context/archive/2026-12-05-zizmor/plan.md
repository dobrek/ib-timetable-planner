# zizmor gate on a mise-managed CI toolchain — Implementation Plan

## Overview

Add [zizmor](https://zizmor.sh/), the static security analyser for GitHub Actions, as a blocking CI gate. First, make mise the single installer for every tool CI uses, so a developer and the gate run the same versions by construction rather than by hand-kept pairs of literals. The change lands in three phases:

- **Phase 1:** `jdx/mise-action` plus a committed, checksummed `mise.lock` replace setup-node, pnpm/action-setup, setup-uv and the hand-written shellcheck and Deno installers.
- **Phase 2:** zizmor joins as one more mise tool. A new `zizmor` job enforces the **pedantic** persona with online audits, starting from zero findings, and a lefthook pre-commit hook gives the same check locally.
- **Phase 3:** the things only `main` can prove, after merge.

## Current State Analysis

- **CI installs every tool its own way** (`.github/workflows/ci.yml`, `.github/actions/setup/action.yml`):
  - Node: `actions/setup-node` reads `.node-version`, with `cache: "pnpm"`.
  - pnpm: `pnpm/action-setup` reads `packageManager: pnpm@12.9.1` (`package.json:100`).
  - uv: `astral-sh/setup-uv` with a hand-pinned `version: "0.12.3"`, three times (`ci.yml:160`, `:253`, `:367`).
  - shellcheck and Deno: hand-written `curl` + `sha256sum -c` + version-assert steps (`ci.yml:67-89`, `:97-116`).
- **The same versions live in `mise.toml` for developers.** It pins `uv`, `shellcheck` and `deno`, and reads `.node-version` (`idiomatic_version_file_enable_tools = ["node"]`). That leaves three hand-kept lockstep pairs: uv ×3, shellcheck ×2, Deno ×2. The header records "CI deliberately does NOT run through mise" (`mise.toml:8-11`). This change reverses that decision, at the user's request.
- **The repo is public.** CodeQL default setup already scans the `actions` language, with 0 open alerts, and skips Dependabot PRs. `main` has no branch protection and no rulesets. `deploy` runs only when `verify`, `integration`, `e2e` and `solver` all succeed (`ci.yml:391`). `sha_pinning_required: true` is on.
- **zizmor 1.33.1 on the repo today** (online audits included, so impostor-commit, known-vulnerable-actions and ref-version-mismatch are all clean). Regular and pedantic report the same 8 findings:
  - 2 × `dependabot-cooldown` (medium), at `.github/dependabot.yml:24` and `:39`: no `cooldown`, so Dependabot's implicit 3 days, below zizmor's 7.
  - 6 × `self-repository` (low), at `ci.yml:52`, `:133`, `:140`, `:236`, `:237` and `:398`: `uses: ./.github/actions/*` instead of GitHub's `$/…` self-repository syntax (GA 2026-07-30, runner ≥ 2.336.0).
  - The `auditor` persona adds 5 × `secrets-outside-env` on `deploy` (`ci.yml:389`). That is out of scope here (see below).
- **zizmor installs through mise's default (`aqua`) source once mise is current.** Under mise 2026.11.3 the aqua install of 1.33.x failed attestation verification (it expected `release-binaries.yml` and found `dotcom.releases.github.com`). Under mise 2026.12.3 (local upgrade, 2026-12-05) both `zizmor@1.33.1` (aqua) and `github:zizmorcore/zizmor@1.33.1` install cleanly. `pipx:zizmor@1.33.1` also works, but locks the version only.
- **Prior decision.** `security-workflow-issues` (archived 2026-10-09) put zizmor explicitly out of scope (`context/archive/2026-10-09-security-workflow-issues/plan.md:86`). It also proved that `deploy` cannot run before merge, and that CodeQL and Dependabot are only proven by post-merge runs.

## Desired End State

- `mise.toml` (plus `.node-version` and `packageManager`) is the only place a tool version is written, and `mise.lock` holds a URL and checksum per platform (linux-x64, macos-arm64) for every tool.
  - Every CI job installs its tools in locked mode through `.github/actions/mise`, the one local composite that references SHA-pinned `jdx/mise-action`.
  - The only lockstep pair left is mise's own version: the `version:` in `.github/actions/mise/action.yml` and `mise.toml`'s `min_version`.
- A `zizmor` job runs `scripts/actions/check.sh --online`, the pedantic persona with GitHub annotations, on every push and PR. Any finding fails it, and `deploy` needs it.
- Developers run the same script offline via `mise run actions:check`, `/verify`, and a lefthook pre-commit hook on staged `.github/**` YAML.
- zizmor reports 0 findings at `--persona pedantic`. Dependabot uses a 7-day cooldown. Local actions keep `./.github/actions/*`, each `uses:` line carrying an inline `self-repository` ignore that cites github/codeql#22755.
- Docs (`mise.toml` header, `ci.yml` and composite-action comments, `dependabot.yml`, README, CLAUDE.md, `/verify`) describe the new single-source arrangement and the gate.

Verify with:

- a green PR run of all five non-deploy jobs;
- a deliberate-break red run of the `zizmor` job;
- after merge, a green `deploy` run on the new toolchain, a clean CodeQL `actions` analysis, and an error-free Dependabot run.

### Key Discoveries:

- mise-action v5.5.0 (commit `7e2b3c3d1450331892809a84e22e30e3f52c1e92`) keeps its GitHub token inside the action by default (`persist_github_token: "false"`), so later steps never see it. It caches installed tools, not dependencies. It exports mise's `[env]`, including `_.path = node_modules/.bin`, to later steps' PATH. Its README advises `cache: false` in jobs that publish.
- mise reads pnpm's version from `package.json`'s `packageManager` once `"pnpm"` joins `idiomatic_version_file_enable_tools` (mise Node docs). No new version literal is needed.
- `mise lock --platform linux-x64,macos-arm64` writes a URL and checksum per platform for core (node, deno), aqua and github backends. `pipx`/`pypi` entries record the version only (mise lockfile docs).
- zizmor exit codes: 0 means clean, 11–14 mean a finding (the highest severity sets the code), 1–3 are errors. `--format github` keeps the exit codes. Only SARIF always exits 0. Since v1.20 the default `unpinned-uses` policy is hash-pin for everything, which matches the repo's rule with no config. Since v1.32, config discovery honours worktree roots.
- Dependabot `cooldown.default-days` is supported for both `github-actions` and `deno` (GitHub's Dependabot options reference). The `semver-*-days` keys are not supported for `github-actions`.
- pnpm runs dependency build scripts only for the `allowBuilds` allowlist (`pnpm-workspace.yaml:1-5`: esbuild, lefthook, sharp, workerd). So mise exporting `node_modules/.bin` onto CI's PATH gives a dependency no capability it lacks today.
- `scripts/solver/lint.sh` shellchecks `scripts/solver/*.sh` and `scripts/functions/*.sh`. A new `scripts/actions/` directory must join that glob, or nothing reads it.

## What We're NOT Doing

- **No GitHub deployment environment for `deploy`** (user decision). The auditor persona's 5 `secrets-outside-env` findings are recorded as a follow-up in `change.md`, and the gate runs pedantic, which does not raise them.
- **No SARIF upload or Security-tab integration** (user decision). The gate is the job's exit code. No job gains `security-events: write`.
- **No automated bumps for `mise.toml` tools.** Dependabot has no mise ecosystem, and Renovate is a separate decision. Tool versions stay hand-bumped (`edit mise.toml` → `mise lock` → commit), as they are today. Recorded as a follow-up.
- **No dependency cache in `deploy`.** It installs cold, following mise-action's guidance for publishing jobs.
- **No change to `wrangler-action`'s `wranglerVersion`**, which stays lockstep with `package.json`, nor to how pnpm scripts, `uv run …`, or `mise run` tasks are invoked.
- **No `.github/zizmor.yml`** unless a finding genuinely needs config. Suppressions are inline `# zizmor: ignore[rule]` with a reason on the same line.
- **No CodeQL suite change, and no branch protection or rulesets.**
- **No replacement for setup-node's problem matchers** (accepted in plan review, F7). setup-node registered matchers that turned ESLint (and tsc-format) output into PR annotations. mise-action registers none, so `pnpm lint` failures appear in the job log only.
- **No `$/` self-repository refs yet** (decided in plan review, F1). CodeQL does not resolve `$/` targets (github/codeql#22755, open; fix PR #22802 unmerged), so it would stop seeing inside the local composite actions. zizmor's Low `self-repository` finding is suppressed inline with that reason instead. Switching to `$/` once #22802 ships is a recorded follow-up.
- **No migration of other tools to mise** beyond Node, pnpm, uv, shellcheck, Deno and zizmor. The Supabase CLI stays the lockfile's `pnpm exec supabase`, and Playwright's browsers stay `pnpm exec playwright install`.

## Implementation Approach

Phase 1 changes only how tools arrive, never which versions run. A red Phase 1 run therefore always means an install or wiring mistake. Phase 2 then treats zizmor as one more locked tool. One script carries the zizmor flags for every caller: CI, the mise task, lefthook and `/verify`. Fixing today's findings makes the gate green from its first run. Everything goes out as one PR with one commit per phase, so there is one merge, one production deploy and one wait for no running solve. Phase 3 covers what only `main` can show: `deploy`, the CodeQL analysis of `main`, and Dependabot.

## Critical Implementation Details

- **Locked mode must actually bite.** CI installs with mise's locked mode (`--locked` via `install_args`, or `MISE_LOCKED=1` on the mise-action step; check which one the pinned mise version honours, in the current mise docs via Context7 `/websites/mise_jdx_dev`). Prove it once by making `mise.toml` and `mise.lock` disagree: the install must fail, not silently resolve. If the pinned mise version still needs `[settings] lockfile = true` for `mise.lock` to be read, set it.
- **Pin mise itself, once.** mise-action's `version:` input, written only in `.github/actions/mise/action.yml`, and `mise.toml`'s `min_version` carry the same literal, the newest mise at implementation time (2026.12.3 when this was planned), and move together. The local mise (Homebrew) was upgraded to 2026.12.3 on 2026-12-05. If a newer release is pinned at implementation time, upgrade locally first, so the lockfile and CI come from the same mise version.
- **`deploy` is the one job that cannot be tested before merge.** Its install goes through the same composite as the test jobs, with only `cache: false` and a Node+pnpm tool list as differences, so the PR run exercises everything but those two inputs. `wrangler-action` must still find `pnpm` on PATH: mise-action exports its shims through `GITHUB_PATH`.
- **The `zizmor` job never runs `pnpm install`**, and it is the only job that hands a token to a step (`GH_TOKEN: ${{ github.token }}`, read-only under the workflow's `contents: read`, scoped to that one step). Keeping it separate from `verify` keeps that token off any runner where dependency build scripts run.
- **Merge timing:** every merge deploys, and with this change it also re-installs the deploy toolchain. README's "do not merge while a production solve is running" rule applies. Confirm no solve is running before the merge.

## Phase 1: mise as CI's toolchain

### Overview

Every job gets its tools from `mise.lock` through mise-action. The hand-written installers, the setup-* actions and their version literals go away, and caching of pnpm's store and uv's cache becomes explicit.

### Changes Required:

#### 1. mise configuration and lockfile

**File**: `mise.toml`, new `mise.lock`

**Intent**: Make mise the single version source for CI as well as developers, with checksums committed.

**Contract**:

- Top level, above every table: `min_version = "<pinned mise>"`. It is a top-level mise key, not a setting (mise configuration docs; plan review, F6).
- `[settings]`:
  - `idiomatic_version_file_enable_tools = ["node", "pnpm"]`, so mise reads `.node-version` and `packageManager`;
  - `lockfile = true` if the pinned version needs it.
- `[tools]`: unchanged (uv, shellcheck, deno).
- `mise.lock`: generated with `mise lock --platform linux-x64,macos-arm64`, holding entries for node 26.12.1, pnpm 12.9.1, uv 0.12.3, shellcheck 0.11.0 and deno 2.1.14, each with a URL and checksum per platform.
- If pnpm's default mise backend cannot lock 12.9.1 with checksums for both platforms, use the backend that can (for example `npm:pnpm`) and record why in a `mise.toml` comment.
- Rewrite the header comment, including the "CI deliberately does NOT run through mise" paragraph and every "bump the two/three together" note:
  - CI installs from `mise.lock`, so a version bump is `edit mise.toml` → `mise lock` → commit;
  - the remaining lockstep pair is mise's own version;
  - CI still calls `uv`/`pnpm` directly rather than through `mise run`.

#### 2. Composite actions: the mise wrapper and setup

**Files**: new `.github/actions/mise/action.yml`, `.github/actions/setup/action.yml`

**Intent**: Reference mise-action from exactly one place, so its `version:` literal and SHA pin are written once (plan review, F3). Replace pnpm/action-setup and setup-node with that wrapper (locked), an explicit pnpm-store cache and the frozen install, with an opt-out that `deploy` uses.

**Contract**:

- `.github/actions/mise/action.yml`, the only file in the repo that references `jdx/mise-action`:
  - inputs `tools` (the `mise install` arguments; default empty, meaning the whole locked set) and `cache` (default `"true"`);
  - one step: SHA-pinned `jdx/mise-action@7e2b3c3d1450331892809a84e22e30e3f52c1e92 # v5.5.0`, with `version:` pinned (the one literal kept in step with `mise.toml`'s `min_version`), locked mode on, `install_args` from `tools`, and `cache` from the input;
  - its header says why it exists (one `version:` literal, one place for mise-action's settings), and that checkout comes first.
- `.github/actions/setup/action.yml`, new inputs, both passed through to the wrapper:
  - `tools`: default empty, meaning the whole locked set;
  - `cache`: default `"true"`.
- Setup steps:
  - `uses: ./.github/actions/mise`, passing `tools` and `cache` through;
  - a step reading `pnpm store path` into an output;
  - SHA-pinned `actions/cache` (resolve the current release's commit at implementation time; v6.1.0 when planned), keyed on `runner.os` and `hashFiles('pnpm-lock.yaml')` with an OS-prefix restore key, skipped when `cache` is not `"true"`;
  - `pnpm install --frozen-lockfile`.
- Inputs reach `run:` scripts only through `env:`, never `${{ }}` (the rule in `supabase-stack`'s header). Using `${{ inputs.* }}` in a nested action's `with:` is fine.
- Rewrite the header: checkout still comes first, because the steps read `.node-version`, `package.json` and the lockfile from the workspace.

#### 3. Workflow jobs

**File**: `.github/workflows/ci.yml`

**Intent**: Drop every hand-maintained installer and version literal, and add the uv cache where uv runs.

**Contract**:

- `verify`:
  - delete "Install shellcheck (pinned)", "Install Deno (pinned)" and both version asserts (`:67-89`, `:97-116`);
  - keep `sh scripts/solver/lint.sh` and `sh scripts/functions/check.sh` as steps;
  - rewrite their comments: shellcheck and Deno now come from `mise.lock`, ahead of the runner's own `/usr/bin/shellcheck` on PATH.
- `integration` and `e2e`:
  - remove `astral-sh/setup-uv` (uv now comes from the setup composite);
  - add a SHA-pinned `actions/cache` for uv's cache directory keyed on `hashFiles('services/solver/uv.lock')`, before `uv sync --locked`.
- `solver`:
  - checkout, then `uses: ./.github/actions/mise` with `tools: uv`, then the same uv cache;
  - the job never needed Node, so it does not use the setup composite.
- `deploy`: `uses: ./.github/actions/setup` with `tools: node pnpm` and `cache: "false"`.
- Comments:
  - every "must equal `mise.toml`'s `uv`" note goes;
  - the pinning paragraph (`:35-42`) gains one sentence: tool versions are now pinned by `mise.lock`, and action refs by SHA.

#### 4. Docs that cite the old arrangement

**Files**: `.github/dependabot.yml`, `README.md`, `CLAUDE.md`, `scripts/solver/lint.sh`, `scripts/functions/check.sh`

**Intent**: Keep every doc that names a mechanism coupled to it (lessons.md, "a convention that cites a code mechanism").

**Contract**:

- `dependabot.yml:15-17`: drop setup-uv's `version` from the hand-maintained list, and add mise-action's `version:` (lockstep with `mise.toml` `min_version`).
- `README.md`:
  - Prerequisites (`:14-18`): add mise as the installer for Node, pnpm, uv, shellcheck and Deno, via `mise install`.
  - Line 167: "`mise.toml` pins `uv`" now pins the whole toolchain.
  - Line 177: drop "pinned in both `mise.toml` and the workflow".
  - CI/CD (`:417-431`): the `verify` job's description, the shared-setup sentence ("pnpm + Node + `pnpm install`" becomes mise-action + caches), and the lockstep sentence at `:429`.
- `CLAUDE.md:80`: "Deno is pinned in `mise.toml` and `.github/workflows/ci.yml` … the two literals move together" becomes "pinned in `mise.toml`, locked in `mise.lock`". Add one line where cross-ecosystem tooling is described: a tool bump is `mise.toml` → `mise lock --platform linux-x64,macos-arm64` → commit, and CI installs locked.
- Script headers and messages that describe the old CI installers (plan review, F5; step 1.3's grep covers only `.github/`, so it cannot catch these):
  - `scripts/solver/lint.sh:24-25` ("pinned twice, `mise.toml` and the install step in `ci.yml`, move together"), `:32-34` ("CI puts the pinned shellcheck on PATH directly") and the `die` text at `:40-41` ("the same one `ci.yml` downloads");
  - `scripts/functions/check.sh:14-16` and `:23-24`, the same two claims for Deno, and its `die` text at `:30-31`;
  - the new wording: pinned in `mise.toml`, locked in `mise.lock`, and CI puts the locked tool on PATH through `.github/actions/mise`.

### Success Criteria:

#### Automated Verification:

- `mise.lock` exists and lists node, pnpm, uv, shellcheck and deno, each with `platforms.linux-x64` and `platforms.macos-arm64` checksums
- `MISE_LOCKED=1 mise install` (or `mise install --locked`) succeeds on the committed files, and fails after a deliberate `mise.toml` version edit without re-locking (revert after)
- `grep -nE 'setup-node|action-setup|setup-uv|sha256sum|SHELLCHECK_VERSION|DENO_VERSION' .github/` returns nothing
- `mise run solver:check` and `mise run functions:check` pass locally
- `/verify` passes (pnpm-side gate unaffected)
- PR CI run: `verify`, `integration`, `e2e` and `solver` all green

#### Manual Verification:

- PR run logs: mise-action installs in locked mode, and the tools that run are the locked versions (`shellcheck --version` 0.11.0, not the runner's own; Deno 2.1.14; uv 0.12.3; Node 26.12.1; pnpm 12.9.1)
- PR run logs: no step after mise-action has `MISE_GITHUB_TOKEN` or `GITHUB_TOKEN` in its environment
- A second, warm-cache PR run: pnpm store and uv caches hit, and `e2e` (the critical path, ~393 s baseline) is within +10% of a recent `main` run. Record both numbers in `change.md`

**Implementation Note**: After the automated verification passes, pause for manual confirmation before Phase 2.

---

## Phase 2: zizmor gate

### Overview

Add zizmor as a locked mise tool behind one script, fix today's 8 findings, and enforce zero findings at the pedantic persona in a new CI job, a mise task, `/verify` and a lefthook pre-commit hook.

### Changes Required:

#### 1. zizmor as a mise tool

**File**: `mise.toml`, `mise.lock`

**Intent**: Pin zizmor like every other tool.

**Contract**: `zizmor = "1.33.1"` in `[tools]`: mise's default (aqua) source, like shellcheck and uv, re-locked for both platforms with a URL and checksum each. It installs cleanly under mise 2026.12.3, and the 2026.11.3 attestation failure is gone. **Verify first**: `mise install` succeeds locally and `mise.lock` records checksums for both platforms. Fallbacks, in order:

1. `"github:zizmorcore/zizmor" = "1.33.1"` (also verified installing);
2. `"pipx:zizmor" = "1.33.1"`, recorded in the `mise.toml` comment as the one tool locked by version only.

Never disable verification to make a backend work.

#### 2. The check script and mise task

**Files**: new `scripts/actions/check.sh`, `mise.toml`, `scripts/solver/lint.sh`

**Intent**: One script carries zizmor's flags for every caller.

**Contract**:

- `sh scripts/actions/check.sh [--online]`: POSIX sh, `set -eu` as the first non-comment line, self-locating to the repo root, sourcing `scripts/solver/common.sh` (same shape as `scripts/functions/check.sh`).
- Runs `zizmor --persona pedantic` over `.`:
  - `--offline` unless `--online` is given;
  - `--format github` when `GITHUB_ACTIONS` is `true`, and plain output otherwise;
  - exits with zizmor's status.
- Prefers `zizmor` on PATH, then falls back to `mise x --`, else `die`s pointing at `mise install` (the `lint.sh` pattern).
- Header comment: why offline locally and online in CI, and the inline-ignore rule.
- `mise.toml`: `[tasks."actions:check"]`, with a description, `dir = "{{config_root}}"` and `run = "sh {{config_root}}/scripts/actions/check.sh"`.
- `lint.sh`: add `scripts/actions/*.sh` to both shellcheck invocations and its header.

#### 3. Fix today's findings

**Files**: `.github/dependabot.yml`, `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`

**Intent**: Start the gate at zero findings, by fixing wherever the fix is sound. The one exception is `self-repository`: it is suppressed with a recorded reason (see What We're NOT Doing).

**Contract**:

- `dependabot.yml`: both entries gain `cooldown: { default-days: 7 }`, plus a comment. Dependabot already waits 3 days by default; 7 keeps freshly published, possibly compromised releases out of the monthly run. A release younger than 7 days at the monthly check waits for the next month, which is accepted. `semver-*-days` is not used, because `github-actions` rejects it.
- Every local-action ref keeps `./` and gains an inline `# zizmor: ignore[self-repository]` with the reason on the same line (CodeQL cannot resolve `$/` yet, github/codeql#22755). That is the six `./.github/actions/{setup,supabase-stack}` in `ci.yml`, plus the `./.github/actions/mise` refs Phase 1 added (the setup composite, `solver` and `zizmor`).
- Rewrite the pinning paragraph's last sentence (`:41-42`): local `./` refs stay as they are for now, although zizmor recommends GitHub's `$/` self-repository syntax, because CodeQL's `actions` analysis does not resolve `$/` targets until github/codeql#22802 ships. Each one carries an inline ignore saying so.
- Then run `sh scripts/actions/check.sh --online` locally, with `GH_TOKEN` from `gh auth token`. Fix anything Phase 1's new steps introduced (mise-action, actions/cache, the new inputs) the same way. Use an inline `# zizmor: ignore[rule]` with a reason only where a fix is genuinely wrong.

#### 4. CI job

**File**: `.github/workflows/ci.yml`

**Intent**: Run the gate online on every push and PR, and block deploy on it.

**Contract**:

- New job `zizmor` (name "GitHub Actions static analysis (zizmor)"), `runs-on: ubuntu-latest`, with a short `timeout-minutes`.
- Steps:
  - checkout with `persist-credentials: false`;
  - `uses: ./.github/actions/mise` with `tools: zizmor`;
  - `sh scripts/actions/check.sh --online` with step-level `env: GH_TOKEN: ${{ github.token }}`.
- No job-level `permissions:` (the workflow's `contents: read` suffices), and no pnpm install.
- `deploy.needs` becomes `[verify, integration, e2e, solver, zizmor]`.
- A comment above the job says why it is separate (the token never shares a runner with dependency build scripts) and that online audits can turn red on a new advisory, the same contract as `pnpm audit`. Touch up the solver job's "four test jobs" note to five.

#### 5. Local hook and `/verify`

**Files**: `lefthook.yml`, `.claude/skills/verify/SKILL.md`

**Intent**: The developer's loop runs the same checker as the gate.

**Contract**:

- `lefthook.yml` `pre-commit`: a job `zizmor` with `glob: ".github/{*,**/*}.{yml,yaml}"` and `run: sh scripts/actions/check.sh` (offline), and a comment that it needs mise (`mise install`). The `{*,**/*}` form is deliberate: lefthook's default matcher reads `**` as one or more directories, never zero, so `.github/**/*.yml` alone would skip `.github/dependabot.yml` (plan review, F4).
- `/verify`: a step `mise run actions:check` right after `functions:check`, with the same "if mise is missing, say so and skip, never report PASS" wording. Adjust the step count in its report line.

#### 6. Docs

**Files**: `README.md`, `CLAUDE.md`, `.github/workflows/ci.yml`

**Intent**: Record the gate where CI and the developer loop are described.

**Contract**:

- Token sentences that become false (plan review, F5):
  - `ci.yml:16-21`, the workflow `permissions:` comment ("checkout, and setup-node's Node-manifest fetch … nothing this workflow runs reads the token itself");
  - `README.md:427` ("nothing in CI reads the token").
  - Both now say: `contents: read` still suffices. mise-action receives `github.token` in every job, for release downloads, and does not persist it. The `zizmor` step is the one `run:` step that reads it, as `GH_TOKEN`, for online audits.

- README CI/CD:
  - a numbered `zizmor` job entry;
  - deploy's `needs` list includes it;
  - "four test jobs" becomes five where it describes parallelism.
- README developer section: `mise run actions:check` and the pre-commit hook.
- CLAUDE.md: one bullet saying `.github/**` is gated by zizmor (pedantic, any finding fails, deploy needs it), suppressions are inline `# zizmor: ignore[rule]` with a reason, and the check is `mise run actions:check`.

### Success Criteria:

#### Automated Verification:

- `mise.lock` holds zizmor 1.33.1 for both platforms (with checksums, or version-only if the pipx fallback was taken and recorded)
- `sh scripts/solver/lint.sh` passes and covers `scripts/actions/check.sh`
- `mise run actions:check` exits 0 (offline, pedantic)
- `GH_TOKEN=$(gh auth token --user dobrek) sh scripts/actions/check.sh --online` exits 0
- Deliberate break, local: a `uses:` with a tag ref added to `ci.yml` makes `mise run actions:check` exit non-zero (revert after)
- Deliberate break, hook: staging that same edit makes `git commit` fail in lefthook's `zizmor` job. So does staging only `.github/dependabot.yml` with one entry's `cooldown` removed, which proves the glob reaches files directly under `.github/` (revert both after)
- PR CI run: all five non-deploy jobs green, `zizmor` included
- Deliberate break, CI: one temporary commit changes one remote `uses:` line's `# vX.Y.Z` comment to a wrong version, an online-only `ref-version-mismatch` finding. First confirm locally that `sh scripts/actions/check.sh` (offline) passes and `--online` fails on it. lefthook's offline hook then accepts the commit without a skip, and CI's `zizmor` job turns red with a `ref-version-mismatch` annotation, which also proves the job runs online. Reverted in the next commit, which is green. (A template-injection break would be refused by the pre-commit hook, and CLAUDE.md forbids `--no-verify`. Plan review, F2.)

#### Manual Verification:

- The `zizmor` job log shows online audits ran (no `--offline`), and its step environment is the only one carrying `GH_TOKEN`
- The red run's annotation renders on the PR's Files tab
- `/verify` runs the new step and reports it

**Implementation Note**: After the automated verification passes, pause for manual confirmation before Phase 3.

---

## Phase 3: Merge & post-merge proof

### Overview

Merge, then prove what only `main` can show: `deploy` on the mise toolchain behind the new gate, CodeQL on the changed workflows, and Dependabot with `cooldown`. Record the follow-ups.

### Changes Required:

#### 1. Merge and observe

**Intent**: One squash-merge, made with no production solve running.

**Contract**: PR squash-merged as `feat(ci): … (#NN)`. The post-merge `main` run and its `deploy` job are observed to completion. On a `deploy` failure, the previous Worker stays live (as recorded in `security-workflow-issues`). Roll forward with a fix, not a revert of `mise.lock`.

#### 2. Record outcomes and follow-ups

**File**: `context/changes/zizmor/change.md`

**Intent**: Keep evidence and open threads beside the change.

**Contract**:

- Under `## Notes`: run IDs and timings for Phase 1's numbers and the post-merge run.
- Follow-ups:
  - a `production` deployment environment for `deploy` (the auditor persona's `secrets-outside-env`);
  - automated bumps for `mise.toml` tools (Renovate or a scheduled check);
  - the aqua attestation mismatch for zizmor, if it recurs and a fallback backend was used to route around it;
  - switch the local-action refs to `$/` and drop their `self-repository` ignores once github/codeql#22802 (the fix for #22755) ships.

### Success Criteria:

#### Automated Verification:

- `gh run list --branch main --limit 1` shows the post-merge run `success`, with `deploy` and `zizmor` both `success`

#### Manual Verification:

- Confirmed no production solve was running before the merge
- `deploy` log: mise-action ran with the cache disabled and installed only Node and pnpm; `wrangler deploy` succeeded; `wrangler deployments list` shows the new version stamped with the merge SHA
- CodeQL `actions` analysis on the merge commit completes with no error and no new alert
- A Dependabot version-update run after merge (triggered from Insights → Dependency graph → Dependabot → "Check for updates", or the next monthly run) completes with no config error for either entry
- Follow-ups recorded in `change.md`

---

## Testing Strategy

### Unit Tests:

- None. No app code changes. The gates are shellcheck over the new script (via `lint.sh`) and zizmor over the workflows.

### Integration Tests:

- The PR's CI runs are the integration test for Phase 1: every job installs and runs on the new toolchain. Phase 2's CI deliberate break proves two things: the gate's exit code reaches the job status through the script and `--format github`, and CI runs the online audits (its finding is online-only).

### Manual Testing Steps:

1. `mise install`, then `mise run actions:check` on a clean checkout: exits 0.
2. Add `uses: actions/checkout@v7` to a scratch copy of a job and stage it: the commit is refused by lefthook. Revert.
3. On the PR, open the deliberately red `zizmor` run and confirm the annotation names `ref-version-mismatch` at the right line.
4. After merge, read the `deploy` log for the mise install and the Wrangler deploy.

## Performance Considerations

- mise-action's tool cache makes warm installs a few seconds. A cold run downloads Node, pnpm, uv, shellcheck and Deno once per job. `deploy` is always cold, but installs only Node and pnpm.
- The pnpm-store and uv caches replace setup-node's and setup-uv's built-in caches, and the `e2e` critical path is held to within +10% (Phase 1 manual check).
- The `zizmor` job runs in parallel with the others: a few seconds of analysis plus its install, well inside the ~393 s critical path.

## Migration Notes

- **Developers:** upgrade mise to the pinned `min_version`, then run `mise install`. Lefthook's new hook needs mise on PATH. A machine without mise fails commits touching `.github/` YAML (accepted).
- **Bumping a tool:** edit `mise.toml` (or `.node-version` / `packageManager`), run `mise lock --platform linux-x64,macos-arm64`, and commit both files. Bumping mise means editing the `version:` in `.github/actions/mise/action.yml` and `min_version` together.
- **Rollback:** revert the squash commit. Nothing in this change touches the database, the Worker's runtime or secrets.

## References

- zizmor docs: <https://docs.zizmor.sh/> (audits, configuration discovery, exit codes, personas)
- mise-action: <https://github.com/jdx/mise-action> (v5.5.0 inputs, token persistence, caching guidance)
- mise lockfile: <https://mise.jdx.dev/dev-tools/mise-lock.html>
- GitHub changelog, self-repository syntax: <https://github.blog/changelog/2026-07-30-reference-same-repository-actions-with-self-repository-syntax/>
- CodeQL not resolving `$/` targets: github/codeql#22755 (open), fix PR github/codeql#22802
- Prior change: `context/archive/2026-10-09-security-workflow-issues/` (token scope, SHA pins, Dependabot, `sha_pinning_required`)
- Precedent scripts: `scripts/functions/check.sh`, `scripts/solver/lint.sh`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: mise as CI's toolchain

#### Automated

- [x] 1.1 `mise.lock` exists and lists node, pnpm, uv, shellcheck and deno, each with `platforms.linux-x64` and `platforms.macos-arm64` checksums — 958666b3
- [x] 1.2 Locked install succeeds on the committed files and fails after a deliberate `mise.toml` edit without re-locking — 958666b3
- [x] 1.3 No `setup-node`, `action-setup`, `setup-uv`, `sha256sum`, `SHELLCHECK_VERSION` or `DENO_VERSION` left under `.github/` — 958666b3
- [x] 1.4 `mise run solver:check` and `mise run functions:check` pass locally — 958666b3
- [x] 1.5 `/verify` passes — 958666b3
- [x] 1.6 PR CI run: `verify`, `integration`, `e2e` and `solver` all green — 958666b3

#### Manual

- [x] 1.7 PR run logs show a locked install and the locked tool versions in use — 958666b3
- [x] 1.8 No step after mise-action carries `MISE_GITHUB_TOKEN` or `GITHUB_TOKEN` — 958666b3
- [x] 1.9 Warm-cache run: caches hit, and `e2e` within +10% of a recent `main` run (numbers recorded in `change.md`) — 958666b3

### Phase 2: zizmor gate

#### Automated

- [x] 2.1 `mise.lock` holds zizmor 1.33.1 for both platforms — 5d24ac7f
- [x] 2.2 `sh scripts/solver/lint.sh` passes and covers `scripts/actions/check.sh` — 5d24ac7f
- [x] 2.3 `mise run actions:check` exits 0 — 5d24ac7f
- [x] 2.4 `sh scripts/actions/check.sh --online` exits 0 — 5d24ac7f
- [x] 2.5 Deliberate break, local: a tag-pinned `uses:` makes `mise run actions:check` fail — 5d24ac7f
- [x] 2.6 Deliberate break, hook: lefthook's `zizmor` job refuses the commit, for `ci.yml` and for a `dependabot.yml`-only change — 5d24ac7f
- [x] 2.7 PR CI run: all five non-deploy jobs green — 5d24ac7f
- [x] 2.8 Deliberate break, CI: an online-only `ref-version-mismatch` commit turns `zizmor` red; the revert is green — 5d24ac7f

#### Manual

- [x] 2.9 `zizmor` job ran online, and only its step carries `GH_TOKEN` — 5d24ac7f
- [x] 2.10 The red run's annotation renders on the PR — 5d24ac7f
- [x] 2.11 `/verify` runs and reports the new step — 5d24ac7f

### Phase 3: Merge & post-merge proof

#### Automated

- [x] 3.1 Post-merge `main` run `success`, with `deploy` and `zizmor` both `success` — 5305d69c

#### Manual

- [x] 3.2 No production solve was running before the merge — 5305d69c
- [x] 3.3 `deploy` installed Node and pnpm through mise with the cache disabled, and the Worker version carries the merge SHA — 5305d69c
- [x] 3.4 CodeQL `actions` analysis on the merge commit: no error, no new alert — 5305d69c
- [x] 3.5 Dependabot run after merge: no config error for either entry — 5305d69c
- [x] 3.6 Follow-ups recorded in `change.md` — 5305d69c
