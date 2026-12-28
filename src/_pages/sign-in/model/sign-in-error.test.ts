import { describe, expect, it } from "vitest";
import { type SignInErrorCode, signInErrorMessage, signInErrorPath } from "./sign-in-error";

const messageAt = (path: string) => signInErrorMessage(new URL(path, "http://localhost").searchParams);

describe("signInErrorPath / signInErrorMessage", () => {
  it.each<[SignInErrorCode, string]>([
    ["invalid", "Invalid email or password. If you're sure they're right, ask your admin."],
    ["throttled", "Too many sign-in attempts. Wait a few minutes, then try again."],
    ["unavailable", "Sign-in is unavailable right now. Try again in a few minutes."],
  ])("round-trips %s to its own sentence", (code, message) => {
    const path = signInErrorPath(code);

    expect(path).toBe(`/auth/signin?error=${code}`);
    expect(messageAt(path)).toBe(message);
  });

  it("shows the plain form with no query", () => {
    expect(messageAt("/auth/signin")).toBeNull();
  });

  it.each([
    ["free text", "/auth/signin?error=Your%20account%20is%20locked.%20Call%20555-0100"],
    ["Auth's own message", "/auth/signin?error=User%20is%20banned"],
    ["an empty value", "/auth/signin?error="],
    ["an inherited property, constructor", "/auth/signin?error=constructor"],
    ["an inherited property, toString", "/auth/signin?error=toString"],
    ["a code in another case", "/auth/signin?error=INVALID"],
    ["another parameter", "/auth/signin?message=invalid"],
  ])("shows the plain form for %s", (_label, path) => {
    expect(messageAt(path)).toBeNull();
  });
});
