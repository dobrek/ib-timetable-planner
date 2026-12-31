import type { APIRoute } from "astro";
import { signInWithCredentials } from "@/_pages/sign-in/api/sign-in-with-credentials";
import { parseCredentials } from "@/_pages/sign-in/model/credentials";
import { postSignInPath } from "@/_pages/sign-in/model/post-sign-in-path";
import { signInErrorPath } from "@/_pages/sign-in/model/sign-in-error";
import { formatSignInRefusal } from "@/_pages/sign-in/model/sign-in-refusal";
import { createClient } from "@/shared/api";

/**
 * `POST /api/auth/signin` — sign in with an email and a password.
 *
 * Public through the middleware's `/api/auth/` prefix: the visitor is signed out until this call
 * signs them in. Only `POST` is exported, so GET and HEAD get Astro's 404, and Astro's `checkOrigin`
 * answers a cross-site form POST with 403 before this runs.
 *
 * Every sign-in Auth refuses because of the account gets the SAME answer: an unknown address, a wrong
 * password, a banned account and an unaccepted invitation all redirect to `?error=invalid`. The
 * redirect carries a code and never Auth's message, which would say which of them it was. The real
 * code goes to the log only, as `formatSignInRefusal` writes it — never the address. Response time is
 * not evened out: Auth runs its slow password check only for an address that exists and is not banned.
 *
 * A request with no usable credentials gets that same answer without asking Auth, and is logged with
 * no code and no status.
 */
export const POST: APIRoute = async (context) => {
  const credentials = parseCredentials(await context.request.formData().catch(() => new FormData()));
  if (!credentials) {
    // eslint-disable-next-line no-console
    console.info(formatSignInRefusal({ reason: "invalid", code: null, status: null }));
    return context.redirect(signInErrorPath("invalid"), 303);
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    // eslint-disable-next-line no-console
    console.error("[sign-in] Supabase is not configured");
    return context.redirect(signInErrorPath("unavailable"), 303);
  }

  const result = await signInWithCredentials(supabase, credentials);
  if (result.ok) return context.redirect(postSignInPath(result.value), 303);
  // eslint-disable-next-line no-console
  console.info(formatSignInRefusal(result.error));
  return context.redirect(signInErrorPath(result.error.reason), 303);
};
