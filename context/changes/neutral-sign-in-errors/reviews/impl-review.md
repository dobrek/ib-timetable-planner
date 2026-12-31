<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Neutral Sign-in Errors

- **Plan**: context/changes/neutral-sign-in-errors/plan.md
- **Scope**: Full plan (Phases 1 and 2 of 2; rows 2.6 and 2.7 are pending until after the merge)
- **Date**: 2026-12-31
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | FAIL |

Success Criteria fails on `pnpm audit` alone (F1). The cause is outside this change.

## Evidence

Checked on 2026-12-31 at 3b4c108b, against the local stack.

- `pnpm test` (2998 tests), `pnpm check`, `pnpm lint`, `pnpm steiger`, `pnpm build`, shellcheck, `functions:check` and `actions:check` pass. `pnpm audit --audit-level=high` fails.
- `create-account.admin.spec.ts` and `sign-in-errors-unauth.spec.ts` pass on a fresh build (10 of 10, setup included).
- Deliberate break, repeated in a scratch copy: with `user_banned` mapped to `throttled`, the "same answer" test fails on the banned account's wrong-password attempt.
- Raw responses compared for an unknown address, a wrong password, an unconfirmed account with its right password, and a banned account with a wrong and with the right password. Status, headers and body are identical, and none sets a cookie. The log lines carried `invalid_credentials`, `email_not_confirmed` and `user_banned`, and no address.
- The sentence is readable in the light and dark themes (row 1.7).
- PR #208: every CI job passed on 3b4c108b on 2026-12-28.

## Findings

### F1 — New advisories turn the audit red, so a merge will not deploy

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: pnpm-workspace.yaml:16, pnpm-workspace.yaml:18
- **Detail**: `pnpm audit --audit-level=high` reports 5 high advisories: four on `ws` 8.23.1 and one on `js-yaml` 4.3.2. All five were published on 2026-12-30 or 2026-12-31, after PR #208's CI passed, and this branch does not touch the lockfile. `main` has the same problem. `deploy` needs `verify`, and `verify` runs the audit, so merging #208 now would turn `main` red and skip the deploy. The hosted check (row 2.6) needs that deploy.
- **Fix A ⭐ Recommended**: Raise the two overrides (`ws` to `^8.23.4`, `js-yaml` to `^4.3.3`) in a separate change, merge it first, then update this branch.
  - Strength: Matches how the repo did it last time (`pnpm-audit-fixes-23-12`), and keeps this PR about sign-in.
  - Tradeoff: A second PR and a second deploy before this one can land.
  - Confidence: HIGH — both patched versions are on npm.
  - Blind spot: The bump itself has not been tried.
- **Fix B**: Raise the two overrides in this PR.
  - Strength: One PR and one deploy.
  - Tradeoff: Mixes a dependency fix into a sign-in change, so reverting one reverts both.
  - Confidence: HIGH — the same edit.
  - Blind spot: The bump itself has not been tried.
- **Decision**: FIXED via Fix A on 2026-12-31, in PR #209. PR #208 was merged before it, so the deploy was skipped until #209 landed. That is also why the fixes for F2 to F5 are in a PR of their own instead of #208.

### F2 — Some Auth outages read as a wrong password

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/_pages/sign-in/model/sign-in-refusal.ts:31
- **Detail**: The comment and the plan say supabase-js turns every 5xx into a retryable error. auth-js 2.116.0 does that only for 500–504 and 520–530. Run through the real client with simulated responses, a code-less 401 (`Invalid API key`), a 540, a 544 and a 200 with no session all classify as `invalid`. If the publishable key were rotated and the Worker secret lagged, every user would be told their password is wrong, and the only trace would be an info line with `outcome=invalid code=- status=401`. That contradicts `sign-in-error.ts` and CLAUDE.md, which both say a failed Auth reads as `unavailable`.
- **Fix**: In `reasonOf`, also return `unavailable` for any status of 500 or more, and for a 401 with no code. Add a unit row for each and correct the comment.
  - Strength: None of these answers depends on the account, so nothing new leaks; an unknown code still reads as `invalid`.
  - Tradeoff: The rule grows from one check to three.
  - Confidence: HIGH — each case was reproduced with the installed library.
  - Blind spot: The 401 was simulated. The local gateway does not reject a wrong key on this endpoint, and hosted was not tried. A non-JSON answer outside the retryable statuses carries no status and would still read as `invalid`.
- **Decision**: FIXED on 2026-12-31. `isOutage` in `sign-in-refusal.ts`, with a unit row per case.

### F3 — A screen reader will probably not announce the refusal

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/auth/signin.astro:9, src/_pages/sign-in/ui/ServerError.tsx:12
- **Detail**: The plan adds `role="alert"` to announce the sentence. The alert is already in the HTML when the page loads, and screen readers generally announce only alerts added after that. The page title is "Sign in" before and after a refusal, so nothing else signals it. Not tested with a screen reader.
- **Fix**: Keep the role, which the e2e specs use, and set the title to "Sign-in failed" when there is an error, because the title is read on load.
- **Decision**: FIXED on 2026-12-31. The title is "Sign-in failed" when there is an error, and the e2e spec asserts it.

### F4 — The runbook misleads about people who were invited

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: docs/runbooks/author-provisioning.md:181
- **Detail**: The new paragraph lists `email_not_confirmed` as a code to look for. Auth gives it only for the right password on an unconfirmed account, and an invitee has never chosen a password, so their line reads `invalid_credentials`, like a typo. The paragraph also leaves out the **Invitation accepted** status: that person is refused with the same sentence, and their row offers only **Revoke**, not **Re-send**.
- **Fix**: Say that only the Users page tells an invitee from a typo, and add **Invitation accepted** with **Forgot password?** as the way forward. Re-wrap line 183. In the docblock at `e2e/support/sign-in.ts:12`, add the two setup files it already missed before this change (`viewer.setup.ts`, `admin.setup.ts`).
- **Decision**: FIXED on 2026-12-31, the `e2e/support/sign-in.ts` docblock included.

### F5 — A sign-in with no usable credentials leaves no log line

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signin.ts:24
- **Detail**: Missing fields, or a body that is not form data, redirect to `invalid` as planned, but nothing is logged. `confirm.ts` logs the same case. The runbook tells an operator to match a complaint to a `[sign-in]` line by time, and here there is none. The docblock does not mention this case either.
- **Fix**: Log `[sign-in] outcome=invalid code=- status=-` before that redirect, and name the case in the docblock.
- **Decision**: FIXED on 2026-12-31. The line was seen in the preview's log during the e2e run.
