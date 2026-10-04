import { auth } from "./auth.js";

export async function addUser(name: string, email: string, password: string) {
  if (!name.trim()) throw new Error("Name is required");
  if (!email.trim()) throw new Error("Email is required");
  if (!password) throw new Error("Password is required");
  const origin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  return auth.api.signUpEmail({
    body: { name: name.trim(), email: email.trim().toLowerCase(), password },
    headers: new Headers({ Origin: origin, Host: new URL(origin).host }),
  });
}
