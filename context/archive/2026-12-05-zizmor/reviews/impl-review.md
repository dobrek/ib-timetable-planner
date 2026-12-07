<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: zizmor gate on a mise-managed CI toolchain

- **Plan**: context/changes/zizmor/plan.md
- **Scope**: All phases (1–3 of 3), squash merge `5305d69c` (#202)
- **Date**: 2026-12-07
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Verification run (2026-12-07)

- 1.1 / 2.1 `mise.lock`: node, pnpm, uv, shellcheck, deno and zizmor each have `linux-x64` and `macos-arm64` entries with a URL and checksum. None is version-only.
- 1.2: `mise install --locked` on the committed files passes (run with an empty `MISE_CONFIG_DIR`, as CI runs). The deliberate-mismatch half was not re-run (the scratch-copy attempt was denied), so it rests on the evidence recorded at `958666b3`.
- 1.3: the `.github/` grep returns nothing.
- 1.4: `mise run solver:check` and `mise run functions:check` pass.
- 1.5 / 2.11 `/verify`: all ten steps pass.
- 2.2: `sh scripts/solver/lint.sh` passes and covers `scripts/actions`.
- 2.3 / 2.4: `mise run actions:check` and `check.sh --online` both report 0 findings (9 ignored, 5 suppressed).
- 2.5: re-run against a scratch copy of `.github/` with `actions/checkout@v7`. zizmor exits 14 (`unpinned-uses`).
- 2.6: not re-run, because it needs a real commit. It rests on the evidence recorded in `change.md`.
- CI runs on GitHub:
  - PR head run 47679850228: green.
  - Deliberate-break run 47676349846: the `zizmor` job failed and the other jobs were cancelled.
  - Post-merge `main` run 47680741112: `success`, with `deploy` and `zizmor` both `success`.
- Every Manual row has run IDs or log evidence in `change.md`. None looks rubber-stamped.

## Findings

### F1 — Dockerfile's uv pin is a second hand-kept lockstep pair the change did not record

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: services/solver/Dockerfile:19-22
- **Detail**:
  - The comment still says the image's uv must match "both `astral-sh/setup-uv` `version:` inputs in `.github/workflows/ci.yml`. Move all four together", and this change removed those inputs.
  - `COPY --from=ghcr.io/astral-sh/uv:0.12.3` is a uv version written outside `mise.toml`, and no Dependabot ecosystem covers it.
  - So the claim that mise's own version is "the one lockstep pair left" is false in `mise.toml:16-17`, in `.github/actions/mise/action.yml:6-7`, in `CLAUDE.md:44` and in the plan's Desired End State.
  - The plan's inventory counted uv ×3, all in `ci.yml`, and check 1.3 greps only `.github/`, so nothing caught it.
  - This is the lessons.md rule "a convention that cites a code mechanism is coupled to it".
- **Fix A ⭐ Recommended**: Rewrite the Dockerfile comment ("pinned in `mise.toml`; move this tag with it"). Then name the Dockerfile tag as the second lockstep pair in the `mise.toml` header, the mise composite's header and `CLAUDE.md:44`.
  - Strength: the docs become true with a text-only edit in four places, and behaviour does not change.
  - Tradeoff: the pair is still kept in step by hand. Drift stays possible; it is just written down.
  - Confidence: HIGH. A repo-wide grep outside `context/` finds no other stale claim.
  - Blind spot: the bump instructions in README's CI/CD section may want the same mention.
- **Fix B**: Fix A, plus a mechanical guard in a CI-run script that fails when the Dockerfile's uv tag differs from `mise current uv`.
  - Strength: drift turns CI red instead of depending on someone remembering.
  - Tradeoff: one more check to own, and there is no natural home for it (`lint.sh` is the shellcheck gate).
  - Confidence: MED. The mechanism is simple, but where it lives is a judgment call.
  - Blind spot: not checked against current Cloudflare docs: whether wrangler's container build accepts a build arg, which would remove the literal altogether.
- **Decision**: FIXED (via Fix A). Rewrote the Dockerfile comment and recorded uv's image tag as the second lockstep pair in the `mise.toml` header (plus a note at `uv`), the mise composite's header, `CLAUDE.md:44` and `README.md:434`.

### F2 — `check.sh --online` silently runs offline when no token is set

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/actions/check.sh:31-36
- **Detail**:
  - `--online` only drops `--offline`. With none of `GH_TOKEN`, `GITHUB_TOKEN` or `ZIZMOR_GITHUB_TOKEN` set, zizmor 1.33.1 prints one WARN ("running in offline mode by default") and exits 0. Reproduced on 2026-12-07.
  - CI is correct today: `ci.yml:407` sets `GH_TOKEN`, and the break run exited 13.
  - But if that env line is dropped or renamed, the online audits stop with the job still green. Those are impostor commits, known-vulnerable actions and `ref-version-mismatch`.
  - This is the same shape as lessons.md's rule to put the fail-fast guard in the launcher.
- **Fix**: In the `--online)` branch, add `[ -n "${GH_TOKEN-}${GITHUB_TOKEN-}${ZIZMOR_GITHUB_TOKEN-}" ] || die "--online needs a GitHub token (GH_TOKEN)"`.
- **Decision**: FIXED. Added the guard and verified it: `lint.sh` clean; no token → exit 1 with the message; with a token → 0 findings; offline unchanged.

### F3 — Docs misdescribe parts of the new layout

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**:
  - CLAUDE.md:44
  - README.md:16, :423, :425
  - .github/actions/supabase-stack/action.yml:88
  - mise.toml:55
  - .github/workflows/ci.yml:63, :73, :477
- **Detail**:
  - `CLAUDE.md:44` says "(each only what it needs)". `verify`, `integration` and `e2e` pass no `tools`, so each installs the full locked set.
  - `README.md:423` says "All jobs but `solver` reach it through the shared `setup`". The `zizmor` job also calls the mise wrapper directly.
  - `supabase-stack/action.yml:88` says "either composite action". There are three now.
  - The shellcheck coverage text still names only `solver`/`functions`. This covers `mise.toml:55`, `ci.yml:63`, the step name at `ci.yml:73` and `README.md:425`.
  - `README.md:16` repeats mise's version ("2026.12.3 or newer"), a third copy of the pinned literal.
  - `ci.yml:477` still cites the ~393 s `e2e` baseline, although `README.md:436` and `ci.yml:320` were refreshed.
- **Fix**: Reword those lines. For `README.md:16`, point at `min_version` instead of repeating the number.
- **Decision**: FIXED. Reworded every listed line, and renamed the `ci.yml` step to "Shellcheck the task scripts" (nothing else references it). zizmor reports 0 findings, `lint.sh` is clean, `mise.toml` parses, and prettier is clean on the edited files.

### F4 — `node_modules/.bin` comes first on PATH in every CI job, `deploy` included

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: mise.toml:36 (`[env] _.path`), exported by .github/actions/mise/action.yml
- **Detail**:
  - mise-action prepends mise's `[env]` path ahead of node, pnpm, docker and `/usr/bin`.
  - In `deploy`, the steps that hold secrets find `pnpm` and `wrangler` through PATH.
  - The plan's reasoning (line 50, `allowBuilds`) covers lifecycle scripts, not a direct dependency's bin shadowing a tool name.
  - No name collides today. It also adds no capability: a direct dependency already runs code in `deploy` through `pnpm run build`.
- **Fix**: Add one sentence to the mise composite's header recording this as an accepted property, so a later review does not rediscover it.
- **Decision**: FIXED. The mise composite's header now records the PATH order and why it is accepted. zizmor reports 0 findings.

### F5 — shellcheck's version is printed, not asserted

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:73-78
- **Detail**:
  - The plan removed the version asserts on purpose.
  - Unlike Deno, shellcheck also exists on the runner image (`/usr/bin/shellcheck` 0.9.0), and `lint.sh` uses whichever shellcheck is first on PATH.
  - If a Dependabot bump of mise-action ever changed its PATH export, CI would quietly lint with 0.9.0. Today that would show only as a log line.
- **Fix**: Make the step assert `shellcheck --version` against `mise current shellcheck`, which adds no new literal.
- **Decision**: FIXED. The step now fails with an `::error::` annotation when the shellcheck on PATH differs from `mise current shellcheck`. The extraction was tested locally (0.11.0 = 0.11.0), and zizmor and prettier are clean. Not yet proven in CI: the next push's `verify` job is the proof.

### F6 — pnpm-store and uv caches grow without pruning

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/actions/setup/action.yml:41-47; the uv cache steps in ci.yml (`integration`, `e2e`, `solver`)
- **Detail**:
  - Both caches restore by OS prefix, and nothing prunes them, so each lockfile change saves the old and new contents under a new key.
  - setup-uv pruned its cache by default, and setup-node's pnpm cache had no restore-keys.
  - Sizes today are about what they were before this change, so this is slow drift, not a regression.
- **Fix**: Add a final step to each job that runs `uv cache prune --ci` (and `pnpm store prune` where a job uses the store), so the post-step saves a pruned cache. Or accept the growth in a comment.
- **Decision**: FIXED, differently from the fix as written. The plain fix would have stalled CI: in `integration` and `e2e`, the solver's background `uv run uvicorn` holds uv's cache lock until the job ends, and uv's docs say cache-modifying commands wait up to 5 minutes for running uv processes. What was applied:
  - `verify`, `integration` and `e2e` end with `pnpm store prune`.
  - `integration` and `e2e` restore the uv cache with `actions/cache/restore` (same SHA) and never save it.
  - `solver` is the uv cache's one writer and ends with `uv cache prune --ci`.
  - The setup composite's header and `README.md:423` were updated to match.
  - zizmor is clean offline and online, and prettier is clean. Not yet proven in CI.

### F7 — `/verify` never shellchecks the task scripts (gap predates this change)

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: .claude/skills/verify/SKILL.md
- **Detail**:
  - `/verify` says it runs "the exact sequence `.github/workflows/ci.yml` runs".
  - CI's `verify` job runs `sh scripts/solver/lint.sh`, but `/verify` does not.
  - So the new `scripts/actions/check.sh` is shellchecked only in CI or through `mise run solver:check`.
  - This change edited `/verify` and was the natural place to close the gap.
- **Fix**: Add a `sh scripts/solver/lint.sh` step to `/verify`, with the same "skip if missing, never report PASS" wording, and change "ten" to "eleven".
- **Decision**: FIXED. Added `sh scripts/solver/lint.sh` as step 2, matching CI's `verify` order; renumbered the steps, changed "ten" to "eleven" and updated the frontmatter description. Prettier is clean, and nothing else cites the step count.

## Triage summary (2026-12-07)

- **Fixed**: F1 (Fix A), F2, F3, F4, F5, F6 (revised: pnpm prune + `solver` owns the uv cache), F7. Seven in total.
- **Skipped / Accepted / Rule**: none.
- **Local checks after the fixes**: `lint.sh` clean, zizmor 0 findings offline and online, prettier clean on every edited file, `mise.toml` parses.
- **Owed to CI**: F5's shellcheck version assert and F6's prune steps change CI behaviour, so the next PR run must prove them: every job green, the `solver` job's post-step saves the uv cache, and `integration` and `e2e` log a restore with no save.
