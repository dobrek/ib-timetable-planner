import { type AuthError, isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { SignInErrorCode } from "./sign-in-error";

/**
 * Why a sign-in was refused: `reason` is all the visitor learns, while GoTrue's own code and HTTP
 * status, when it gave them, are for the server log only.
 */
export type SignInRefusal = { reason: SignInErrorCode; code: string | null; status: number | null };

/**
 * Classify the error `signInWithPassword` returned or threw.
 *
 * GoTrue answers `user_banned` before it checks the password, so its code alone tells a stranger that
 * an address belongs to a banned account. Every refusal therefore reads as `invalid` unless it is
 * known to say nothing about the account, and so does a code this function has never seen: a future
 * GoTrue code that applies only to real accounts must not leak either.
 */
export function toSignInRefusal(error: unknown): SignInRefusal {
  if (!isAuthError(error)) return { reason: "unavailable", code: null, status: null };
  return { reason: reasonOf(error), code: error.code ?? null, status: error.status ?? null };
}

/**
 * The log line for a refusal: the only trace of what GoTrue really answered. Never the email address,
 * and never GoTrue's message, which may quote what it was sent.
 */
export function formatSignInRefusal({ reason, code, status }: SignInRefusal): string {
  return `[sign-in] outcome=${reason} code=${code ?? "-"} status=${status ?? "-"}`;
}

const reasonOf = (error: AuthError): SignInErrorCode => {
  if (isOutage(error)) return "unavailable";
  return error.code === "over_request_rate_limit" ? "throttled" : "invalid";
};

// Failures that happen whatever the account is, so naming them leaks nothing. supabase-js marks a
// network failure and most 5xx (500-504, 520-530) as retryable. The status check catches the other
// 5xx and a 200 with no session, and a 401 with no code is the API gateway refusing the app's key.
const isOutage = (error: AuthError): boolean =>
  isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500 || (error.status === 401 && !error.code);
