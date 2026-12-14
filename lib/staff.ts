import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { StaffAccounts } from "@/models/staff";
import { Sessions } from "@/models/session";
import { Problem } from "./shop";
import { parsePermissions, owner } from "./access";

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
export async function encodePassword(value: unknown) {
  if (
    typeof value !== "string" ||
    value.trim().length < 12 ||
    value.length > 128
  )
    throw new Problem("رمز عبور باید ۱۲ تا ۱۲۸ کاراکتر باشد.");
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(value, salt)).toString("hex");
}
export async function matches(password: string, encoded?: string) {
  const [salt, hash] = encoded?.split(":") ?? ["unknown", ""];
  const actual = await derive(password, salt);
  const expected = Buffer.from(hash, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export async function manageStaff(data: Record<string, unknown>) {
  const deleting = data.action === "deleteUser";
  const raw = deleting ? data : data.user;
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Problem("اطلاعات مدیر را وارد کنید.");
  const u = raw as Record<string, unknown>;
  const username =
    typeof u.username === "string" ? u.username.trim().toLowerCase() : "";
  if (!/^[a-z][a-z0-9_-]{2,31}$/.test(username) || username === owner.username)
    throw new Problem("نام کاربری نامعتبر یا رزروشده است.");
  const revision = u.revision;
  const creating = !deleting && revision === undefined;
  if (
    !creating &&
    (typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 0)
  )
    throw new Problem("نسخه حساب معتبر نیست.");
  const filter = { username, revision };
  if (!deleting) {
    if (
      typeof u.name !== "string" ||
      !u.name.trim() ||
      u.name.length > 100 ||
      typeof u.active !== "boolean"
    )
      throw new Problem("نام و وضعیت مدیر را بررسی کنید.");
    const changes = {
      name: u.name.trim(),
      active: u.active,
      permissions: parsePermissions(u.permissions),
      ...(creating || u.password !== undefined
        ? { passwordHash: await encodePassword(u.password) }
        : {}),
    };
    if (creating) {
      try {
        await StaffAccounts.create({ ...changes, username });
      } catch (e) {
        if (e && typeof e === "object" && "code" in e && e.code === 11000)
          throw new Problem("این نام کاربری قبلاً ثبت شده است.", 409);
        throw e;
      }
      return;
    }
    const previous = await StaffAccounts.findOneAndUpdate(
      filter,
      { $set: changes, $inc: { revision: 1 } },
      { runValidators: true },
    ).lean();
    if (previous) {
      await Sessions.deleteMany({
        subject: String(previous._id),
        revision: { $lte: previous.revision },
      });
      return;
    }
  } else {
    const previous = await StaffAccounts.findOneAndDelete(filter).lean();
    if (previous) {
      await Sessions.deleteMany({ subject: String(previous._id) });
      return;
    }
  }
  throw new Problem(
    "حساب تغییر کرده یا حذف شده است. فهرست را تازه‌سازی کنید.",
    409,
  );
}
