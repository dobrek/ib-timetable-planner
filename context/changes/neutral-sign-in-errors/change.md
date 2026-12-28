---
change_id: neutral-sign-in-errors
title: Sign-in no longer tells a banned account apart from a wrong password
status: implementing
created: 2026-12-28
updated: 2026-12-28
archived_at: null
---

## Notes

GitHub issue #185 (https://github.com/dobrek/ib-timetable-planner/issues/185), tracked in #183: a failed sign-in reads the same whether the address has no account, a wrong password or a banned account, and the sign-in page shows only wording the app wrote, picked from a short error code in the URL. The scope, the trade-off to confirm in the plan and the open question about hosted Auth are in the issue. #195 edits the same page and is not part of this change.
