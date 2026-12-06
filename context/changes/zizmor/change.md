---
change_id: zizmor
title: zizmor gate on a mise-managed CI toolchain
status: implementing
created: 2026-12-05
updated: 2026-12-06
archived_at: null
---

## Notes

Add static analysis for GitHub Actions with zizmor (https://zizmor.sh/). While planning, the scope widened: CI installs every tool through mise (`jdx/mise-action` + a committed `mise.lock`), so local machines and CI run the same versions. zizmor then lands as one more locked tool.

### Phase 1 evidence (PR #202, run 47672472233)

- mise pinned at 2026.12.3, not the 2026.12.4 released on implementation day: Homebrew still bottled 2026.12.3, and the lockfile and CI must come from the same mise.
- Attempt 1 (cold caches), all green: `verify` 150 s, `integration` 162 s, `solver` 169 s, `e2e` 485 s.
- Attempt 2 (warm), all green, and every cache hit (the mise tools in all four jobs, the pnpm store in `verify`/`integration`/`e2e`, uv in `integration`/`e2e`/`solver`): `verify` 168 s, `integration` 170 s, `solver` 201 s, `e2e` 483 s.
- Baseline: the plan's ~393 s `e2e` (2026-10-08) is stale. The six most recent green `main` runs put `e2e` at 481–522 s; the latest (47528766863, 2026-12-05) took 481 s. Warm `e2e` at 483 s is +0.4% on it, inside the +10% budget.
- Every job logged `mise install --locked`, and `mise ls` showed node 26.12.1, pnpm 12.9.1, uv 0.12.3, shellcheck 0.11.0 and deno 2.1.14. shellcheck ran from mise's install path (0.11.0), not the image's `/usr/bin`. No step env carried `MISE_GITHUB_TOKEN` or `GITHUB_TOKEN`.
