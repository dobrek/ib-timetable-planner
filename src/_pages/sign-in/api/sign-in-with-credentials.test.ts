import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@/shared/api";
import type { Credentials } from "../model/credentials";
import { signInWithCredentials } from "./sign-in-with-credentials";

const CREDENTIALS: Credentials = { email: "person@example.test", password: "correct horse battery" };
const SESSION = { user: { id: "u1" }, session: { access_token: "t" } };

/** A client whose only Auth call is the one under test, and that call's spy. */
const clientResolving = (result: () => Promise<unknown>) => {
  const signInWithPassword = vi.fn(result);
  return { client: { auth: { signInWithPassword } } as unknown as SupabaseClient, signInWithPassword };
};

const clientReturning = (data: unknown, error: unknown) =>
  clientResolving(() => Promise.resolve({ data, error })).client;

describe("signInWithCredentials", () => {
  it("sends exactly the email and the password", async () => {
    const { client, signInWithPassword } = clientResolving(() => Promise.resolve({ data: SESSION, error: null }));

    await signInWithCredentials(client, CREDENTIALS);

    expect(signInWithPassword).toHaveBeenCalledExactlyOnceWith(CREDENTIALS);
  });

  it("is ok when Auth signs the person in", async () => {
    expect(await signInWithCredentials(clientReturning(SESSION, null), CREDENTIALS)).toEqual({ ok: true, value: {} });
  });

  it("passes on Auth's note about a weak password", async () => {
    const weakPassword = { reasons: ["length"], message: "Password is too short" };

    expect(await signInWithCredentials(clientReturning({ ...SESSION, weakPassword }, null), CREDENTIALS)).toEqual({
      ok: true,
      value: { weakPassword },
    });
  });

  it.each([
    ["a banned account", new AuthApiError("User is banned", 400, "user_banned"), "invalid"],
    ["the rate limit", new AuthApiError("…", 429, "over_request_rate_limit"), "throttled"],
    ["an unreachable Auth", new AuthRetryableFetchError("fetch failed", 0), "unavailable"],
  ] as const)("turns %s into a refusal", async (_label, error, reason) => {
    expect(await signInWithCredentials(clientReturning({ user: null, session: null }, error), CREDENTIALS)).toEqual({
      ok: false,
      error: { reason, code: error.code ?? null, status: error.status },
    });
  });

  it("is unavailable, without throwing, when the client throws", async () => {
    const { client } = clientResolving(() => Promise.reject(new TypeError("fetch failed")));

    expect(await signInWithCredentials(client, CREDENTIALS)).toEqual({
      ok: false,
      error: { reason: "unavailable", code: null, status: null },
    });
  });
});
