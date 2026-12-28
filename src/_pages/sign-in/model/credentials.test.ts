import { describe, expect, it } from "vitest";
import { parseCredentials } from "./credentials";

const formOf = (fields: Record<string, string | Blob>): FormData =>
  Object.entries(fields).reduce((form, [name, value]) => {
    form.set(name, value);
    return form;
  }, new FormData());

describe("parseCredentials", () => {
  it.each([
    ["ordinary values", { email: "person@example.test", password: "correct horse battery" }],
    ["surrounding spaces", { email: " person@example.test ", password: "  padded  " }],
    ["a password of spaces only", { email: "person@example.test", password: "   " }],
  ])("passes %s on exactly as typed", (_label, fields) => {
    expect(parseCredentials(formOf(fields))).toEqual(fields);
  });

  it.each<[string, Record<string, string | Blob>]>([
    ["an empty form", {}],
    ["no email", { password: "secret" }],
    ["no password", { email: "person@example.test" }],
    ["an empty email", { email: "", password: "secret" }],
    ["a blank email", { email: "   ", password: "secret" }],
    ["an empty password", { email: "person@example.test", password: "" }],
    ["a file as the email", { email: new Blob(["person@example.test"]), password: "secret" }],
    ["a file as the password", { email: "person@example.test", password: new Blob(["secret"]) }],
  ])("is null for %s", (_label, fields) => {
    expect(parseCredentials(formOf(fields))).toBeNull();
  });
});
