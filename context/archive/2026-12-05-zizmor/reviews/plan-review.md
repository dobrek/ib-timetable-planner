<!-- PLAN-REVIEW-REPORT -->

# Plan Review: zizmor gate on a mise-managed CI toolchain

- **Plan**: context/changes/zizmor/plan.md
- **Mode**: Deep
- **Date**: 2026-12-06
- **Verdict**: REVISE → SOUND after triage (all 7 findings fixed in the plan)
- **Findings**: 0 critical · 5 warnings · 2 observations

## Verdicts

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | WARNING |
| Lean Execution        | PASS    |
| Architectural Fitness | PASS    |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

12/12 paths ✓ (`mise.lock` and `scripts/actions/check.sh` are new files, so expected missing), 8/8 symbols ✓, every line reference checked (`ci.yml`, `dependabot.yml`, `CLAUDE.md:80`, README) ✓, brief↔plan ✓, Progress↔Phase ✓.

Checked against the docs, and against mise 2026.12.3 and zizmor 1.33.1 run in a scratch folder:

- mise locks node (`core`) and pnpm (`aqua:pnpm/pnpm`) from `.node-version` and `packageManager`, with a URL and checksum per platform (mise-lock docs, "idiomatic version file → the lockfile of the nearest `mise.toml`"). The brief's pnpm-backend risk does not happen.
- mise-action v5.5.0 adds `--locked` by itself when it finds `mise.lock`. A version mismatch fails with "not in the lockfile".
- mise-action's default cache key includes `install_args_hash`, so jobs that install different subsets get separate keys. It does not save over an exact hit.
- mise-action keeps the token in the action by default (`persist_github_token: false`). It verifies the mise binary by signature unless `sha256` is set.
- zizmor exits 11–14 on a finding with `--format github`; only SARIF exits 0. An offline run reproduces exactly the 8 findings in the plan. zizmor's `cache-poisoning` audit treats `cloudflare/wrangler-action` as a publisher, but does not look inside composite actions.

## Findings

### F1 — Switching to `$/` refs is known to break CodeQL's actions analysis

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 2 §3; Phase 3 step 3.4; Open Risks
- **Detail**: CodeQL does not resolve `$/` targets (github/codeql#22755, still open; the fix, #22802, is not merged), which causes false positives or lowered severities. Switching would trade CodeQL's view inside both composite actions for clearing a Low-severity zizmor finding. Step 3.4 would likely fail after merge, which costs a second merge, deploy and no-solve window. Dependabot simply skips `$/` refs.
- **Fix A ⭐ Recommended**: Keep the `./` refs and suppress `self-repository` inline with the reason, plus a follow-up to switch once #22802 ships.
  - Strength: CodeQL keeps full coverage (0 alerts today); Phase 3 loses its biggest unknown.
  - Tradeoff: Inline ignores on every local-action ref.
  - Confidence: HIGH — keeps today's working state.
  - Blind spot: None significant.
- **Fix B**: Keep `$/` and change 3.4 to triage CodeQL alerts instead of expecting none.
  - Strength: Adopts zizmor's recommendation now.
  - Tradeoff: CodeQL coverage of the composites drops until the fix ships.
  - Confidence: MEDIUM — the effect on these composites hasn't been measured.
  - Blind spot: Which CodeQL queries actually get worse.
- **Decision**: FIXED via Fix A. Changed: Desired End State, What We're NOT Doing, Phase 2 §3, Phase 3 overview, follow-ups, 3.5, References, and the brief.

### F2 — The CI deliberate-break commit is refused by the plan's own pre-commit hook

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §5; steps 2.6 / 2.8; Manual Testing step 3
- **Detail**: Step 2.8 committed `${{ github.head_ref }}` inside a `run:`. template-injection is an offline audit, so the new lefthook `zizmor` hook refuses that commit, and CLAUDE.md forbids `--no-verify`.
- **Fix A ⭐ Recommended**: Break CI with an online-only finding (`ref-version-mismatch`: a wrong `# vX.Y.Z` comment).
  - Strength: The offline hook honestly passes it, and the red run also proves the job runs online.
  - Tradeoff: No template-injection annotation.
  - Confidence: MEDIUM — that this audit runs only online is inferred; check locally first.
  - Blind spot: Check `--offline` passes and `--online` fails before committing.
- **Fix B**: Keep the template-injection break and commit it with `LEFTHOOK_EXCLUDE=zizmor`.
  - Strength: Keeps the template-injection annotation.
  - Tradeoff: A hook skip, close to CLAUDE.md's ban; whether it matches a `jobs:` entry by name is unverified.
  - Confidence: MEDIUM
  - Blind spot: The job may need `tags:`.
- **Decision**: FIXED via Fix A. Changed: the 2.8 criterion and Progress title, Testing Strategy, Manual Testing step 3.

### F3 — mise-action's `version:` is written three times, not once

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: End-State Alignment
- **Location**: Critical Implementation Details; Desired End State; Phase 1 §2–3; Phase 2 §4
- **Detail**: mise-action was called in the setup composite, the `solver` job and the `zizmor` job. `version:` has no default, so that is 3 literals + `min_version` = 4 kept in step by hand, against the stated "only one lockstep pair".
- **Fix A ⭐ Recommended**: Add a thin `.github/actions/mise` composite that wraps mise-action, and have all three callers use it.
  - Strength: Delivers the stated end state; mise-action is configured in one place.
  - Tradeoff: A third local composite.
  - Confidence: HIGH
  - Blind spot: None significant.
- **Fix B**: Keep the three direct calls and correct the end-state wording.
  - Strength: No new file.
  - Tradeoff: Four literals kept in step by hand.
  - Confidence: HIGH
- **Decision**: FIXED via Fix A. Changed: Desired End State, Critical Implementation Details, Phase 1 §2 (now "Composite actions: the mise wrapper and setup"), `solver` and `zizmor` job contracts, Migration Notes, the brief. F1's inline ignores widened to the new `./.github/actions/mise` refs.

### F4 — The lefthook glob never matches `.github/dependabot.yml`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2 §5
- **Detail**: lefthook's default (gobwas) `**` matches one or more directories, never zero. `lefthook.yml` sets no `glob_matcher`, so `.github/**/*.{yml,yaml}` skips `.github/dependabot.yml`.
- **Fix**: `glob: ".github/{*,**/*}.{yml,yaml}"`, plus a check that a commit staging only `dependabot.yml` triggers the hook.
- **Decision**: FIXED. Changed: Phase 2 §5, the 2.6 criterion and Progress title.

### F5 — Several docs describing the old installers are missing from the plan's edit list

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 §4; Phase 2 §6
- **Detail**: These go stale: `scripts/solver/lint.sh:24-25, :32-34, :40-41` and `scripts/functions/check.sh:14-16, :23-24, :30-31` ("pinned in mise.toml and ci.yml", "CI puts it on PATH directly"); `ci.yml:16-21` and `README.md:427` ("nothing reads the token"). Step 1.3's grep only covers `.github/`.
- **Fix**: List the script lines in Phase 1 §4 and the token sentences in Phase 2 §6.
- **Decision**: FIXED.

### F6 — `min_version` is a top-level mise key, not a `[settings]` one

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 §1
- **Detail**: The plan placed `min_version` under `[settings]`; mise's configuration docs define it at the top level.
- **Fix**: Write `min_version` at the top of `mise.toml`.
- **Decision**: FIXED.

### F7 — Dropping setup-node also drops its tsc/eslint problem matchers

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §2
- **Detail**: setup-node registers matchers that turn ESLint output into PR annotations; mise-action registers none.
- **Fix**: Record it as accepted under What We're NOT Doing.
- **Decision**: FIXED (recorded as accepted).
