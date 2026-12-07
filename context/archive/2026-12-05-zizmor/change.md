---
change_id: zizmor
title: zizmor gate on a mise-managed CI toolchain
status: archived
created: 2026-12-05
updated: 2026-12-07
archived_at: 2026-12-07T08:43:26Z
---

## Notes

Add static analysis for GitHub Actions with zizmor (https://zizmor.sh/). While planning, the scope widened: CI installs every tool through mise (`jdx/mise-action` + a committed `mise.lock`), so local machines and CI run the same versions. zizmor then lands as one more locked tool.

### Phase 1 evidence (PR #202, run 47672472233)

- mise pinned at 2026.12.3, not the 2026.12.4 released on implementation day: Homebrew still bottled 2026.12.3, and the lockfile and CI must come from the same mise.
- Attempt 1 (cold caches), all green: `verify` 150 s, `integration` 162 s, `solver` 169 s, `e2e` 485 s.
- Attempt 2 (warm), all green, and every cache hit (the mise tools in all four jobs, the pnpm store in `verify`/`integration`/`e2e`, uv in `integration`/`e2e`/`solver`): `verify` 168 s, `integration` 170 s, `solver` 201 s, `e2e` 483 s.
- Baseline: the plan's ~393 s `e2e` (2026-10-08) is stale. The six most recent green `main` runs put `e2e` at 481–522 s; the latest (47528766863, 2026-12-05) took 481 s. Warm `e2e` at 483 s is +0.4% on it, inside the +10% budget.
- Every job logged `mise install --locked`, and `mise ls` showed node 26.12.1, pnpm 12.9.1, uv 0.12.3, shellcheck 0.11.0 and deno 2.1.14. shellcheck ran from mise's install path (0.11.0), not the image's `/usr/bin`. No step env carried `MISE_GITHUB_TOKEN` or `GITHUB_TOKEN`.

### Phase 2 evidence (PR #202)

- Local: `mise run actions:check` and `check.sh --online` report 0 findings (9 ignored inline as `self-repository`; 5 suppressed are the auditor-only `secrets-outside-env` on `deploy`). A tag-pinned `uses:` exits 14 (`unpinned-uses`, high). lefthook refused a commit staging it, and one staging only `dependabot.yml` with a `cooldown` removed (`dependabot-cooldown`), so the `{*,**/*}` glob reaches files directly under `.github/`.
- Run 47675296064 (`5d24ac7f`), all five green: `verify` 234 s, `integration` 151 s, `solver` 198 s, `e2e` 493 s, `zizmor` 16 s. The `zizmor` step ran `check.sh --online` and is the only step whose env carries `GH_TOKEN`.
- Deliberate break `c95079e5` (the `zizmor` job's checkout comment `# v7.0.1` → `# v7.0.0`): offline exit 0 and accepted by the hook without a skip; online exit 13. Run 47676349846: `zizmor` failed with exit 13 and a `ref-version-mismatch` warning annotation at `.github/workflows/ci.yml:399` (the other jobs were cancelled by the revert's push).
- Revert `a8558920`, run 47676518934, all five green: `verify` 228 s, `integration` 182 s, `solver` 172 s, `e2e` 501 s, `zizmor` 10 s.

### Phase 3 evidence (merge `5305d69c`, 2026-12-06)

- PR #202 squash-merged as `feat(ci): zizmor gate on a mise-managed CI toolchain (#202)` after a green run on its head (47679850228), with no production solve running (confirmed by the user).
- Post-merge `main` run 47680741112, `success`: `verify` 185 s, `integration` 184 s, `solver` 191 s, `e2e` 452 s, `zizmor` 14 s, `deploy` 82 s.
- `deploy`: `mise install --locked node pnpm` with `cache: false` (no mise cache restored or saved, pnpm-store cache skipped). Migrations up to date, `admin-users` deployed, and wrangler-action ran mise's pnpm 12.9.1. `wrangler deployments list` shows version `f33296c1-7727-4d3d-b7c2-b7b4d6f99b2d` at 100%, message `5305d69c045b89c4e89834eaad368b2760c72fce`.
- CodeQL on `5305d69c`: the `actions`, `python` and `javascript-typescript` analyses completed with 0 results and no error; 0 open alerts.
- Dependabot ran on the config change: both entries succeeded (runs 47680745225 `github_actions`, 47680745362 `deno`), each logging the 7-day cooldown in force. The `github_actions` job checked `jdx/mise-action` 5.5.0 and `actions/cache` 6.1.0 alongside the older pins: no update needed.

## Follow-ups

- **A `production` deployment environment for `deploy`.** zizmor's auditor persona raises 5 × `secrets-outside-env` on `deploy` (Cloudflare and Supabase secrets read outside an environment). Moving them into an environment is a hand-done settings change, out of this change's scope. The gate runs pedantic, which does not raise them.
- **Automated bumps for `mise.toml` tools.** Dependabot has no mise ecosystem, so Node, pnpm, uv, shellcheck, Deno and zizmor are still bumped by hand (`mise.toml` → `mise lock --platform linux-x64,macos-arm64` → commit). Options: Renovate's mise manager, or a scheduled check. mise itself is pinned at 2026.12.3 (2026.12.4 was out on implementation day but not yet on Homebrew); its bump moves `min_version` and `.github/actions/mise/action.yml`'s `version:` together.
- **Switch the local-action refs to `$/`** and drop their `self-repository` ignores (9 refs, in `ci.yml` and the setup composite) once github/codeql#22802, the fix for #22755, ships and CodeQL resolves `$/` targets.
- **zizmor's aqua attestation mismatch** (seen under mise 2026.11.3) did not recur under 2026.12.3: aqua installs and locks 1.33.1 with checksums and provenance, so no fallback backend was used. Nothing to do unless it comes back on a bump.
