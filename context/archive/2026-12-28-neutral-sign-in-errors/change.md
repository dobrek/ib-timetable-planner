---
change_id: neutral-sign-in-errors
title: Sign-in no longer tells a banned account apart from a wrong password
status: archived
created: 2026-12-28
updated: 2027-01-01
archived_at: 2027-01-01T10:24:13Z
---

## Notes

GitHub issue #185 (https://github.com/dobrek/ib-timetable-planner/issues/185), tracked in #183: a failed sign-in reads the same whether the address has no account, a wrong password or a banned account, and the sign-in page shows only wording the app wrote, picked from a short error code in the URL. The scope, the trade-off to confirm in the plan and the open question about hosted Auth are in the issue. #195 edits the same page and is not part of this change.

Implemented in PR #208 on 2026-12-28. The fixes from the implementation review (`reviews/impl-review.md`) follow in a separate PR.

## Owed after the merge

Both need the deployed code, so their rows in the plan stay open:

- **2.6, the check on hosted.** The steps are in the plan, Phase 2, item 4. Record the date and the codes from the `[sign-in]` log lines here. For comparison, the local stack answered `invalid_credentials` for an unknown address and for a wrong password, and `user_banned` for a banned account with either a wrong or the right password.
- **2.7, the issues.** Close #185 and tick it in #183 once the check is done.
