# Neutral Sign-in Errors Implementation Plan

## Overview

Make every sign-in that Auth refuses because of the account read the same, whether the address is unknown, the password is wrong, the account is banned or an invitation was never accepted. The redirect carries a short code instead of Auth's message, and the page shows only sentences the app wrote. This is GitHub issue #185, tracked in #183.

## Current State Analysis

- `src/pages/api/auth/signin.ts:17` puts Auth's `error.message` into `/auth/signin?error=…`, and `src/pages/auth/signin.astro:5` passes that text to the page unchanged. A crafted link can therefore put any sentence on the school's sign-in page.
- Auth returns `user_banned` before it checks the password, so anyone can learn that an address belongs to a banned account. #185 measured this on the local stack, and the current source of Auth's password grant has the same order.
- `signin.ts:6-8` calls `formData()` with no fallback, so a body that is not form data throws. It also casts both fields with `as string`.
- `/auth/forgot` already works the way sign-in should: `forgot-page-state.ts` owns the codes and ignores unknown values, and `reset-outcome.ts` logs the real outcome without the address.

## Desired End State

An unknown address, a wrong password, a banned account and an unaccepted invitation all redirect to `/auth/signin?error=invalid` and show the same sentence. A rate limit and an unavailable Auth server have their own codes and sentences. Any other `?error=` value shows the plain form. The Worker log names Auth's real code, never the address. An e2e spec proves this, and a check on hosted is recorded in `change.md`.

| Code | Sentence |
| --- | --- |
| `invalid` | Invalid email or password. If you're sure they're right, ask your admin. |
| `throttled` | Too many sign-in attempts. Wait a few minutes, then try again. |
| `unavailable` | Sign-in is unavailable right now. Try again in a few minutes. |

### Key Discoveries:

- `verifyEmailLink` (`src/_pages/password-recovery/api/verify-email-link.ts`) is the shape to follow for the Auth call: it takes a client, never throws, and treats an unknown code as an ordinary refusal.
- supabase-js turns every 5xx and network failure into a retryable error with no code. `isAuthRetryableFetchError` detects it, as `reset-outcome.ts` already does.
- A banned person can ask for a password reset, but the link is refused as "expired or already used". That is why the shared sentence mentions the admin.
- `e2e/specs/create-account.admin.spec.ts:100` expects "invalid login credentials", so it breaks when the wording changes.
- Astro's origin check lets a JSON POST through to the endpoint, so the e2e lane can cover a body that is not form data.

## What We're NOT Doing

- **Hiding response time.** In Auth's source, unknown and banned addresses both skip the slow password check, while a wrong password on an active account runs it. Timing may therefore still hint that an address is active, as it can today, but should not single out a banned one. We read this in the source and did not measure it. Decided 2026-12-28.
- **A separate message for a banned person who types the right password.** Auth answers `user_banned` either way, so the app cannot tell the two apart. Decided 2026-12-28.
- **Showing "unavailable" for Auth setting errors** such as `email_provider_disabled`. They read as `invalid`, and the log line is the trace.
- **An integration test of Auth's codes.** The e2e spec covers the endpoint, the redirect and the page together.
- **#195's work:** keeping the email after a failed sign-in, and the lost-access notices.
- **Changing `/auth/forgot` or `/auth/confirm`,** including what a banned person reads after opening a reset link.

## Implementation Approach

Two phases in one PR. Phase 1 changes the behaviour, with unit tests and the one existing e2e assertion that depends on the old wording. Phase 2 adds the browser proof and the docs, then the hosted check after the merge.

The logic goes in the `sign-in` slice and the endpoint stays thin. Classification follows one rule, in this order:

1. A retryable error, or a thrown value that is not an Auth error: `unavailable`.
2. `over_request_rate_limit`: `throttled`.
3. Everything else, unknown codes included: `invalid`.

## Critical Implementation Details

- **Check codes against a list, not with an object lookup.** `?error=constructor` or `?error=toString` finds an inherited property on a plain object. Use a list check like `isForgotAlert`.
- **The e2e ban must be shown to be in force.** If the ban silently failed, a wrong password would still read as `invalid` and the test would pass for the wrong reason. The refused sign-in with the right password is what proves the ban.

## Phase 1: Neutral answer

### Overview

Replace Auth's message with a code, and map the code to fixed wording on the page.

### Changes Required:

#### 1. The page's error codes

**File**: `src/_pages/sign-in/model/sign-in-error.ts` (new, with a test)

**Intent**: Own the `/auth/signin` error codes and their sentences in one place, for both the endpoint and the page.

**Contract**: `SignInErrorCode = "invalid" | "throttled" | "unavailable"`. `signInErrorPath(code)` builds the redirect target. `signInErrorMessage(searchParams)` returns the sentence from the table above, or `null` for a missing or unknown code.

#### 2. Classifying a refusal

**File**: `src/_pages/sign-in/model/sign-in-refusal.ts` (new, with a test)

**Intent**: Turn whatever Auth returned or threw into a code for the visitor and one line for the log.

**Contract**: `toSignInRefusal(error: unknown)` returns `{ reason: SignInErrorCode; code: string | null; status: number | null }` by the rule above. `formatSignInRefusal(refusal)` returns `[sign-in] outcome=<reason> code=<code|-> status=<status|->`, and never the address or Auth's message.

#### 3. Reading the form

**File**: `src/_pages/sign-in/model/credentials.ts` (new, with a test)

**Intent**: Replace the `as string` casts with a real check.

**Contract**: `parseCredentials(form: FormData)` returns `{ email, password }`, or `null` when either is missing, not a string, or empty (a blank email counts as empty). Values are passed on exactly as typed.

#### 4. The Auth call

**File**: `src/_pages/sign-in/api/sign-in-with-credentials.ts` (new, with a test)

**Intent**: Make the sign-in call testable outside the route, and make sure it never throws.

**Contract**: `signInWithCredentials(client, credentials)` returns `Result<{ weakPassword?: WeakPassword }, SignInRefusal>`, with `Result` from `@/shared/lib/result`. It needs the cookie-bound client, because a successful call writes the session cookies.

#### 5. The endpoint

**File**: `src/pages/api/auth/signin.ts`

**Intent**: Orchestrate only: read the form, sign in, log a refusal, redirect. Add a docblock like the ones on `forgot.ts` and `confirm.ts`.

**Contract**:
- A body that is not form data falls back to an empty `FormData`, as in `forgot.ts`.
- Missing credentials redirect to `invalid` without calling Auth.
- An unconfigured Supabase logs an error and redirects to `unavailable`.
- Success still goes to `postSignInPath`.
- Every redirect uses 303, like the two sibling endpoints.

#### 6. The page

**File**: `src/pages/auth/signin.astro`, `src/_pages/sign-in/ui/ServerError.tsx`

**Intent**: Show the mapped sentence instead of the raw query value, and announce it to assistive technology.

**Contract**: The route passes `signInErrorMessage(Astro.url.searchParams)` as `serverError`. `ServerError` gets `role="alert"`, which also lets the e2e specs find it by role.

#### 7. The existing e2e assertion

**File**: `e2e/support/sign-in.ts`, `e2e/specs/create-account.admin.spec.ts`

**Intent**: Keep the "old password is dead" check working with the new wording.

**Contract**: `support/sign-in.ts` exports the `invalid` sentence as a constant, because Phase 2 uses it too. The spec expects `getByRole("alert")` to have that text.

### Success Criteria:

#### Automated Verification:

- [ ] Unit tests cover all five rows of #185's table, an unknown code, the rate limit, a 5xx, an unreachable server and a thrown non-Auth value: `pnpm test`
- [ ] Unit tests show the plain form for free text, an empty value, `constructor` and `toString`: `pnpm test`
- [ ] Type check passes: `pnpm check`
- [ ] Lint and layer checks pass: `pnpm lint` and `pnpm steiger`
- [ ] Build passes: `pnpm build`
- [ ] The updated spec passes with the local stack up: `pnpm test:e2e e2e/specs/create-account.admin.spec.ts`

#### Manual Verification:

- [ ] On `pnpm build && pnpm preview`, a wrong password shows the new sentence and reads well in light and dark themes
- [ ] A correct sign-in still lands on `/dashboard`

**Implementation Note**: Pause here for the manual checks before starting Phase 2.

---

## Phase 2: Browser proof, docs and the hosted check

### Overview

Prove the neutrality through the real page, write down the rule, and confirm hosted Auth behaves the same.

### Changes Required:

#### 1. The new spec

**File**: `e2e/specs/sign-in-errors-unauth.spec.ts` (new, runs in `chromium-guard`)

**Intent**: Fail if a banned account ever reads differently from an unknown address, or if the page shows text it did not write.

**Contract**: Three tests:
- **Same answer.** With one throwaway user made through `adminClient()` and deleted in a `finally`, submit four sign-ins with `fillSignInForm`: an unknown address, the user with a wrong password, then after a ban the user with a wrong password and with the right one. All four end on the same URL with the same alert text.
- **No foreign text.** `/auth/signin?error=<a sentence>` shows the form and no alert. `/auth/signin?error=throttled` shows its alert, which proves the locator works.
- **Not form data.** A JSON POST to `/api/auth/signin` answers 303 to `/auth/signin?error=invalid`.

#### 2. The e2e rules

**File**: `e2e/CLAUDE.md`, `e2e/support/sign-in.ts` (docblock)

**Intent**: Record that this spec may drive the sign-in form and ban its own throwaway user.

**Contract**: Add it to the sanctioned exceptions for using the sign-in UI and for creating a throwaway user. Correct the spec count in the first paragraph: it says 35, there are 39 today, and this adds one.

#### 3. The project docs

**File**: `CLAUDE.md`, `README.md`, `docs/runbooks/author-provisioning.md`

**Intent**: State the rule for future changes, and tell admins what a refused person sees.

**Contract**:
- `CLAUDE.md`, "Database & auth": one bullet. Auth's messages never reach the sign-in page, the redirect carries a code from `sign-in-error.ts`, and an unknown Auth code reads as `invalid`.
- `README.md`, "Auth routes": the `/auth/signin` row mentions the one neutral answer.
- The runbook: a banned or not-yet-accepted person reads the same sentence as a wrong password. The Users page shows their status, and Workers Logs show the `[sign-in]` line with the real code.

#### 4. The hosted check, after the merge

**File**: `context/changes/neutral-sign-in-errors/change.md`

**Intent**: Answer #185's open question: does hosted Auth refuse a banned account the way the local stack does?

**Contract**: On hosted, as an admin:
1. Create a throwaway account on the Users page with the Viewer role, and keep its temporary password.
2. Ban it.
3. In a private window, try an unknown address, the throwaway with a wrong password, and the throwaway with its real password. All three must show the same URL and sentence.
4. Read the `[sign-in]` lines in Workers Logs and note the codes. `user_banned` on the wrong-password attempt means hosted answers in the same order.
5. Delete the account.

Record the date and the codes in `change.md`. The entries this leaves in the production access record are accepted.

### Success Criteria:

#### Automated Verification:

- [ ] The new spec passes with the local stack up: `pnpm test:e2e e2e/specs/sign-in-errors-unauth.spec.ts`
- [ ] Deliberate break: the "same answer" test fails when `user_banned` is temporarily mapped to another code, and passes again once restored
- [ ] The full local gate passes: `/verify`
- [ ] All CI jobs pass on the PR

#### Manual Verification:

- [ ] The docs match the behaviour that shipped
- [ ] The hosted check is done after the deploy, and its result is recorded in `change.md`
- [ ] #185 is closed and ticked in #183

**Implementation Note**: Merging deploys, so do not merge while a production solve is running. The last two manual items can only be done after the merge.

---

## Testing Strategy

### Unit Tests:

- `sign-in-error`: each code's path leads back to its own sentence, and unknown values give `null`.
- `sign-in-refusal`: each kind of error gives the right code, and the log line never contains Auth's message.
- `credentials`: missing, blank and non-string fields give `null`, and valid values are unchanged.
- `sign-in-with-credentials`: passes exactly the email and password, returns `weakPassword` on success, and never throws.

### Integration Tests:

- None in Vitest. The e2e spec covers the endpoint, the redirect and the page.

### Manual Testing Steps:

1. Sign in with a wrong password and read the sentence in both themes.
2. Sign in correctly and land on `/dashboard`.
3. Open `/auth/signin?error=Your%20account%20is%20locked` and see the plain form.
4. After the deploy, do the hosted check above.

## Migration Notes

No migration, and only the Worker's code changes. An old link that carries a message in `?error=` shows the plain form. To undo the change, revert the PR.

## References

- Issue: https://github.com/dobrek/ib-timetable-planner/issues/185 (umbrella #183, related #195)
- Pattern for codes: `src/_pages/password-recovery/model/forgot-page-state.ts`
- Pattern for the Auth call: `src/_pages/password-recovery/api/verify-email-link.ts`
- Pattern for the log line: `src/_pages/password-recovery/model/reset-outcome.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Neutral answer

#### Automated

- [x] 1.1 Unit tests cover all five rows of #185's table, an unknown code, the rate limit, a 5xx, an unreachable server and a thrown non-Auth value — 6546eddc
- [x] 1.2 Unit tests show the plain form for free text, an empty value, `constructor` and `toString` — 6546eddc
- [x] 1.3 Type check passes — 6546eddc
- [x] 1.4 Lint and layer checks pass — 6546eddc
- [x] 1.5 Build passes — 6546eddc
- [x] 1.6 The updated create-account spec passes with the local stack up — 6546eddc

#### Manual

- [x] 1.7 A wrong password shows the new sentence and reads well in light and dark themes — 6546eddc
- [x] 1.8 A correct sign-in still lands on `/dashboard` — 6546eddc

### Phase 2: Browser proof, docs and the hosted check

#### Automated

- [x] 2.1 The new spec passes with the local stack up — 0eab3775
- [x] 2.2 Deliberate break: the "same answer" test fails when `user_banned` is mapped to another code, and passes once restored — 0eab3775
- [x] 2.3 The full local gate passes — 0eab3775
- [x] 2.4 All CI jobs pass on the PR — 0eab3775

#### Manual

- [x] 2.5 The docs match the behaviour that shipped — 0eab3775
- [ ] 2.6 The hosted check is done after the deploy, and its result is recorded in `change.md`
- [ ] 2.7 #185 is closed and ticked in #183
