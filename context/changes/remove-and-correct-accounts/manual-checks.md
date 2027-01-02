# S-411 manual checks — what was run, and what was seen

The user delegated these checks to the implementing session (2027-01-02). The implementation review (F4) had unticked them, so that they would run against its fixes. They ran against the local stack (GoTrue v2.196.0) and a build of `main` at `63b062d7`, through `pnpm build && pnpm preview` on real workerd. The driver was a throwaway Playwright script in the session scratchpad, never in the repo. Every person it created was a throwaway `@example.test` account, deleted afterwards.

| Row  | Check | Seen |
| ---- | ----- | ---- |
| 3.5  | Ban an active colleague; their next request; Unban | The row read Banned and offered Unban, Delete and Change email, with the role picker disabled. `deactivated_at` and `banned_at` held the same instant. The person's open session was sent to `/auth/signin` on its next request, and a new sign-in read the one neutral refusal. Unban returned the row to Active with both columns null, and the same session opened Seed Plan A with no new sign-in |
| 3.6  | Ban a deactivated colleague; Unban | Banned, then Deactivated again, with `deactivated_at` unchanged throughout. Reactivate then returned it to Active |
| 3.7  | Delete a temporary-password account that created a plan | The row was gone, and so was the Auth user. The plan stayed, credited Unknown on the plans list and on its board. The `account_deleted` record had a null target and a user as its actor |
| 3.8  | Change an email | A mismatch read "The two addresses don't match." and sent nothing. A taken address read "An account with this email already exists." and changed nothing. The right address, typed twice, showed on the row, and the person signed in with it |
| 3.10 | The Users page as a viewer | No Users link, and `/users` answered 404 with no ban, delete or email control. The admin's page was checked first and did show them |

## Where this differs from the plan

- **3.5: a banned person lands on the sign-in page, not on the no-access notice.** The plan's manual step expected the notice. GoTrue v2.196.0 refuses a banned user's token in `getUser()`, which the middleware calls, so the session counts as signed out. The v2.189.0 that the plan probed accepted it. The pause is still what stops a request that goes straight to the database with an unexpired token (criterion 2.3). What hosted Auth does was not checked.
- **3.7: the temporary-password state was set by hand.** A person on a temporary password cannot create a plan, because the account is fenced. The script let an author create the plan, then set `must_change_password` with the service role before the delete.
