import type { WeakPassword } from "@supabase/supabase-js";
import type { SupabaseClient } from "@/shared/api";
import { err, ok, type Result } from "@/shared/lib/result";
import type { Credentials } from "../model/credentials";
import { type SignInRefusal, toSignInRefusal } from "../model/sign-in-refusal";

/**
 * Sign in with an email and a password (`POST /token?grant_type=password`). On success
 * `@supabase/ssr` writes the session cookies, so `client` must be the cookie-bound
 * `createClient(headers, cookies)`. `weakPassword` is GoTrue's note that the password is below
 * today's floor (`postSignInPath` turns it into a nudge).
 *
 * **Never throws**: a returned error, a thrown one and a network failure all resolve to a refusal.
 */
export async function signInWithCredentials(
  client: SupabaseClient,
  { email, password }: Credentials,
): Promise<Result<{ weakPassword?: WeakPassword }, SignInRefusal>> {
  try {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    return error ? err(toSignInRefusal(error)) : ok({ weakPassword: data.weakPassword });
  } catch (thrown) {
    return err(toSignInRefusal(thrown));
  }
}
