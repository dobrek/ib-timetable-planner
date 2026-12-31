import {
  AuthApiError,
  type AuthError,
  AuthInvalidTokenResponseError,
  AuthRetryableFetchError,
  AuthUnknownError,
} from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { formatSignInRefusal, toSignInRefusal } from "./sign-in-refusal";

/** Each row with the error supabase-js itself constructs for that `/token` response. No network. */
describe("toSignInRefusal", () => {
  // The five rows of the table in GitHub issue #185, as measured on the local stack.
  it.each([
    ["no such account", new AuthApiError("Invalid login credentials", 400, "invalid_credentials")],
    ["an active account, wrong password", new AuthApiError("Invalid login credentials", 400, "invalid_credentials")],
    ["a banned account, wrong password", new AuthApiError("User is banned", 400, "user_banned")],
    ["an invitee, wrong password", new AuthApiError("Invalid login credentials", 400, "invalid_credentials")],
    ["an invitee, right password", new AuthApiError("Email not confirmed", 400, "email_not_confirmed")],
  ])("is invalid for %s, and keeps Auth's code for the log", (_label, error) => {
    expect(toSignInRefusal(error)).toEqual({ reason: "invalid", code: error.code, status: 400 });
  });

  it.each([
    ["a code this list does not know", new AuthApiError("…", 400, "something_new")],
    ["an Auth setting", new AuthApiError("Email logins are disabled", 422, "email_provider_disabled")],
    ["a 401 that carries a code", new AuthApiError("…", 401, "something_new")],
  ])("is invalid for %s", (_label, error) => {
    expect(toSignInRefusal(error)).toEqual({ reason: "invalid", code: error.code, status: error.status });
  });

  it("is invalid for an answer with no code that is not a server failure", () => {
    expect(toSignInRefusal(new AuthUnknownError("bad json", null)).reason).toBe("invalid");
  });

  it("is throttled at the per-IP limiter", () => {
    const error = new AuthApiError("Request rate limit reached", 429, "over_request_rate_limit");

    expect(toSignInRefusal(error)).toEqual({ reason: "throttled", code: "over_request_rate_limit", status: 429 });
  });

  it.each<[string, AuthError]>([
    ["on a GoTrue 5xx, which arrives with no code", new AuthRetryableFetchError("Bad Gateway", 502)],
    ["when GoTrue is unreachable", new AuthRetryableFetchError("fetch failed", 0)],
    ["on a 5xx that supabase-js does not mark as retryable", new AuthApiError("…", 544, undefined)],
    ["on a 200 with no session", new AuthInvalidTokenResponseError()],
    ["on a 401 with no code, the gateway refusing the app's key", new AuthApiError("Invalid API key", 401, undefined)],
  ])("is unavailable %s", (_label, error) => {
    expect(toSignInRefusal(error)).toEqual({ reason: "unavailable", code: null, status: error.status });
  });

  it.each([new TypeError("fetch failed"), "a string", null, { code: "over_request_rate_limit" }])(
    "is unavailable, without throwing, on a thrown value that is not an Auth error: %j",
    (thrown) => {
      expect(toSignInRefusal(thrown)).toEqual({ reason: "unavailable", code: null, status: null });
    },
  );
});

describe("formatSignInRefusal", () => {
  it("names the outcome, code and status under the fixed prefix", () => {
    expect(formatSignInRefusal({ reason: "invalid", code: "user_banned", status: 400 })).toBe(
      "[sign-in] outcome=invalid code=user_banned status=400",
    );
  });

  it("marks a missing code or status", () => {
    expect(formatSignInRefusal({ reason: "unavailable", code: null, status: null })).toBe(
      "[sign-in] outcome=unavailable code=- status=-",
    );
  });

  it("never carries Auth's message, which may quote what it was sent", () => {
    const error = new AuthApiError("No user person@example.test", 400, "user_banned");

    expect(formatSignInRefusal(toSignInRefusal(error))).not.toMatch(/person@example\.test|No user/);
  });
});
