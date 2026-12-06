---
name: verify
description: Run the local CI gate — install, Edge Function and GitHub Actions checks, astro sync, check, lint, steiger, audit, test, build. Use after a batch of edits to confirm CI will pass before committing or opening a PR.
---

Run the exact sequence `.github/workflows/ci.yml` runs, in order, stopping at the first failure.

1. `pnpm install --frozen-lockfile`
2. `mise run functions:check` — `deno check` + `deno lint` + `deno test` over `supabase/functions/` (Deno code that tsconfig, ESLint and lefthook all exclude, so nothing else reads it). If `mise`/`deno` is not installed, say so and skip, never report PASS for it.
3. `mise run actions:check` — zizmor (pedantic, offline) over `.github/**`; CI's `zizmor` job runs the same script online. If `mise`/`zizmor` is not installed, say so and skip, never report PASS for it.
4. `pnpm astro sync`
5. `pnpm check`
6. `pnpm lint`
7. `pnpm steiger`
8. `pnpm audit --audit-level=high`
9. `pnpm test`
10. `pnpm build`

Report:

- Which step failed (if any) and a compact view of the failing output.
- If all ten pass: print `verify: PASS` and stop.

If lint reports auto-fixable issues, suggest `pnpm lint:fix` — do not run it from inside `/verify` (the user owns the fix decision).
