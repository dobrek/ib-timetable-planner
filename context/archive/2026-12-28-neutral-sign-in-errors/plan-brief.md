# Neutral Sign-in Errors — Plan Brief

> Full plan: `context/changes/neutral-sign-in-errors/plan.md`
> Issue: https://github.com/dobrek/ib-timetable-planner/issues/185

## What & Why

Today the sign-in page shows Auth's own error message. Auth says "User is banned" before it checks the password, so anyone can learn that an address belongs to a banned staff account. The message also travels as free text in the URL, so a crafted link can put any sentence on the school's sign-in page.

## Starting Point

`src/pages/api/auth/signin.ts` puts Auth's message in the redirect, and the page renders it. The password-reset page already does this properly, with short codes, fixed wording and a log line, and this plan follows its pattern.

## Desired End State

An unknown address, a wrong password, a banned account and an unaccepted invitation all show: "Invalid email or password. If you're sure they're right, ask your admin." A rate limit and an unavailable Auth server have their own sentences. Anything else in the URL is ignored. The real reason goes to the Worker log, without the email address.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Banned person with the right password | Same sentence as everyone else | Auth gives the same answer whether or not the password is right, so the app cannot tell. | Issue, confirmed in plan |
| Wording | Mentions the admin | A banned person's reset link is refused, so they need another way forward. | Plan |
| Response time | Not changed, recorded | Banned and unknown addresses should take about as long as each other; hiding the rest would slow everyone down. | Plan |
| Unknown Auth codes | Read as a normal refusal | A future code that applies only to real accounts cannot leak. | Plan |
| Proof | One browser test | It covers the endpoint, the redirect and the page together. | Plan |
| Hosted check | Throwaway account, banned then deleted | It tests the real case on hosted Auth. | Plan |

## Scope

**In scope:**
- Error codes, fixed wording and a log line for refused sign-ins
- Proper handling of missing fields and of a body that is not form data
- Unit tests, one new e2e spec, and one existing e2e assertion
- Docs and the check on hosted

**Out of scope:**
- Hiding response-time differences
- Keeping the email after a failed sign-in, and the lost-access notices (#195)
- Any change to the password-reset pages, or any migration

## Architecture / Approach

The endpoint reads the form and calls a small function in the `sign-in` slice, which signs in and never throws. A pure function turns any failure into one of three codes: `invalid`, `throttled` or `unavailable`. The endpoint logs the real code and redirects with the short one. The page looks the short code up in a fixed list and ignores anything else.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Neutral answer | The new behaviour, with unit tests | A real outage could read as a wrong password if it is classified wrongly |
| 2. Browser proof, docs and hosted check | The e2e spec, the written rule, and the check after the deploy | The test proves nothing if the ban is not in force, so it also tries the right password |

**Prerequisites:** Docker and the local Supabase stack running, for the e2e specs. Docker was not running during planning.
**Size:** Small: two phases in one PR.

## Open Risks & Assumptions

- Hosted Auth may answer in a different order from the local stack. The wording is neutral either way; the hosted check settles what the log shows.
- If someone switches off email sign-in on hosted, people will read "Invalid email or password" until the log is checked.
- The hosted check leaves a few entries for a test account in the production access record.
- Merging deploys, so do not merge while a production solve is running.

## Success Criteria (Summary)

- Nobody can tell a banned account from an unknown address by what the sign-in page or its URL says.
- The sign-in page never shows a sentence the app did not write.
- A correct sign-in works exactly as before.
