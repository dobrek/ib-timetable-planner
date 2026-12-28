/** What a person typed into the sign-in form, exactly as typed. */
export type Credentials = { email: string; password: string };

/**
 * Read the sign-in form, or `null` when a field is missing, empty or not text (an uploaded file). A
 * blank email counts as empty, but a blank password does not: spaces are legal in one, and only Auth
 * can judge it.
 */
export function parseCredentials(form: FormData): Credentials | null {
  const email = form.get("email");
  const password = form.get("password");
  if (typeof email !== "string" || typeof password !== "string") return null;
  return email.trim() === "" || password === "" ? null : { email, password };
}
