import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Problem } from "./http";
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (e, result) => (e ? reject(e) : resolve(result)),
    ),
  );
}
export async function encodePassword(value: unknown, min = 12) {
  if (
    typeof value !== "string" ||
    value.trim().length < min ||
    value.length > 128
  )
    throw new Problem(
      "رمز عبور باید " + min.toLocaleString("fa-IR") + " تا ۱۲۸ کاراکتر باشد.",
    );
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(value, salt)).toString("hex");
}
export async function matches(password: string, encoded?: string) {
  const [salt, hash] = encoded?.split(":") ?? ["unknown", ""];
  const actual = await derive(password, salt);
  const expected = Buffer.from(hash, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}
