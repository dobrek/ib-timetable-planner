/**
 * The `/auth/signin?error=` vocabulary, in one place: the endpoint builds its redirect target with
 * `signInErrorPath`, and the page reads it back with `signInErrorMessage`. The URL carries a code and
 * never a sentence, so a crafted link cannot put words on the school's sign-in page.
 *
 * - `invalid` is the one answer to every sign-in Auth refused because of the account. An unknown
 *   address, a wrong password, a banned account and an unaccepted invitation must read the same, or
 *   the page says which addresses belong to staff. A request with no usable credentials gets it too.
 * - `throttled` means Auth's rate limit answered.
 * - `unavailable` means Supabase is not configured, or Auth failed or could not be reached.
 */
const SIGN_IN_ERROR_CODES = ["invalid", "throttled", "unavailable"] as const;

export type SignInErrorCode = (typeof SIGN_IN_ERROR_CODES)[number];

export function signInErrorPath(code: SignInErrorCode): string {
  return `/auth/signin?error=${code}`;
}

/** The sentence for the page to show, or `null` (the plain form) for a missing or unknown code. */
export function signInErrorMessage(searchParams: { get(name: string): string | null }): string | null {
  const code = searchParams.get("error");
  return isSignInErrorCode(code) ? MESSAGES[code] : null;
}

// `invalid` names the admin because a banned person has no other way forward: Auth refuses their
// password-reset link too.
const MESSAGES: Readonly<Record<SignInErrorCode, string>> = {
  invalid: "Invalid email or password. If you're sure they're right, ask your admin.",
  throttled: "Too many sign-in attempts. Wait a few minutes, then try again.",
  unavailable: "Sign-in is unavailable right now. Try again in a few minutes.",
};

// A list check, not a lookup in MESSAGES: `?error=constructor` would find an inherited property.
const isSignInErrorCode = (value: string | null): value is SignInErrorCode =>
  SIGN_IN_ERROR_CODES.some((code) => code === value);
