import { cookies } from "next/headers";

/** Anonymous id for guest play sessions (no personal data; lets guests' sessions be closed correctly). */
export async function guestId(create = true) {
  const jar = await cookies();
  let id = jar.get("gd_guest")?.value ?? null;
  if (!id && create) {
    id = crypto.randomUUID();
    jar.set("gd_guest", id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365, secure: process.env.NODE_ENV === "production" });
  }
  return id;
}
