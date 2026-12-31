import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, strongPassword } from "../support/admin-api";
import { fillSignInForm, SIGN_IN_REFUSED } from "../support/sign-in";

// What a refused sign-in says (GitHub issue #185), signed out, in `chromium-guard`, on real workerd:
// the endpoint, its redirect and the page together.
//
// - **Its own throwaway user**, created, banned and deleted here through the service-role admin API
//   (`support/admin-api.ts` refuses a non-loopback SUPABASE_URL first). Nothing here ever signs in:
//   the refusal IS the behaviour under test (e2e/CLAUDE.md: the sanctioned sign-in exception).
// - **The attempts share one test on purpose.** The claim is that they cannot be told apart, so each
//   is held to the same URL and the same sentence.

const REFUSED_URL = "/auth/signin?error=invalid";

test("a banned account reads exactly as an unknown address and a wrong password do", async ({ page }) => {
  const admin = adminClient();
  const email = `banned-${randomUUID()}@example.test`;
  const password = strongPassword();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(`createUser: ${created.error.message}`);
  const userId = created.data.user.id;

  try {
    await expectRefused(page, `nobody-${randomUUID()}@example.test`, strongPassword());
    await expectRefused(page, email, strongPassword());

    const banned = await admin.auth.admin.updateUserById(userId, { ban_duration: "24h" });
    if (banned.error) throw new Error(`ban: ${banned.error.message}`);

    await expectRefused(page, email, strongPassword());
    // The right password is what proves the ban is in force: without one, this signs in and lands on
    // /dashboard, and the attempt above would have been one more plain wrong password.
    await expectRefused(page, email, password);
  } finally {
    await admin.auth.admin.deleteUser(userId);
  }
});

test("the page shows only sentences the app wrote, whatever the link says", async ({ page }) => {
  const foreign = "Your account is locked. Call 555-0100 to unlock it.";
  await page.goto(`/auth/signin?error=${encodeURIComponent(foreign)}`);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveTitle("Sign in");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(foreign)).toHaveCount(0);

  // The same locator finds the alert when the code is one the app knows, so the absence above is real.
  await page.goto("/auth/signin?error=throttled");
  await expect(page.getByRole("alert")).toHaveText("Too many sign-in attempts. Wait a few minutes, then try again.");
});

test("a body that is not form data gets the same refusal, not a server error", async ({ request }) => {
  const response = await request.post("/api/auth/signin", {
    data: { email: "nobody@example.test", password: strongPassword() },
    maxRedirects: 0,
  });

  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe(REFUSED_URL);
});

/** Submit one sign-in through the form, and hold its answer to the one every refusal gives. */
async function expectRefused(page: Page, email: string, password: string): Promise<void> {
  await fillSignInForm(page, email, password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(REFUSED_URL);
  await expect(page).toHaveTitle("Sign-in failed");
  await expect(page.getByRole("alert")).toHaveText(SIGN_IN_REFUSED);
}
