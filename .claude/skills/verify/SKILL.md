---
name: verify
description: Run the local CI gate — install, shellcheck, Edge Function and GitHub Actions checks, astro sync, check, lint, steiger, audit, test, build. Use after a batch of edits to confirm CI will pass before committing or opening a PR.
---

Run the exact sequence `.github/workflows/ci.yml` runs, in order, stopping at the first failure.

1. `pnpm install --frozen-lockfile`
2. `sh scripts/solver/lint.sh` — shellcheck plus the `set -eu` check over `scripts/{solver,functions,actions}/*.sh` (no other gate reads them), the step CI's `verify` job runs first. If neither `shellcheck` nor `mise` is installed, say so and skip, never report PASS for it.
3. `mise run functions:check` — `deno check` + `deno lint` + `deno test` over `supabase/functions/` (Deno code that tsconfig, ESLint and lefthook all exclude, so nothing else reads it). If `mise`/`deno` is not installed, say so and skip, never report PASS for it.
4. `mise run actions:check` — zizmor (pedantic, offline) over `.github/**`; CI's `zizmor` job runs the same script online. If `mise`/`zizmor` is not installed, say so and skip, never report PASS for it.
5. `pnpm astro sync`
6. `pnpm check`
7. `pnpm lint`
8. `pnpm steiger`
9. `pnpm audit --audit-level=high`
10. `pnpm test`
11. `pnpm build`

Report:

- Which step failed (if any) and a compact view of the failing output.
- If all eleven pass: print `verify: PASS` and stop.

If lint reports auto-fixable issues, suggest `pnpm lint:fix` — do not run it from inside `/verify` (the user owns the fix decision).
