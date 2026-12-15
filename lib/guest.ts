import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
export async function guestOwner(create = false) {
  const jar = await cookies();
  let token = jar.get("chap_guest")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!create) return null;
    token = randomBytes(32).toString("hex");
    jar.set("chap_guest", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 2592000,
    });
  }
  return createHash("sha256").update(token).digest("hex");
}
