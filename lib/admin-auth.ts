import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { Sessions } from "@/models/session";
import { StaffAccounts } from "@/models/staff";
import { Problem } from "./shop";
import { matches } from "./staff";
import { owner, parsePermissions } from "./access";
import type { Viewer } from "./admin-types";

const name = "chap_admin";
const lifetime = 8 * 3600;
const options = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/admin",
};
function password() {
  const value = process.env.ADMIN_PASSWORD;
  if (!value || value.length < 16)
    throw new Problem("رمز مدیریت در تنظیمات سرور تعیین نشده است.", 503);
  return value;
}
const digest = (token: string) =>
  createHmac("sha256", password()).update(token).digest("hex");
const hash = (value: string) => createHash("sha256").update(value).digest();
function expired(): never {
  throw new Problem("برای ادامه وارد پنل شوید.", 401);
}
async function identity(subject: string, revision: number): Promise<Viewer> {
  if (subject === "owner") return owner;
  if (!/^[a-f0-9]{24}$/.test(subject)) expired();
  const user = await StaffAccounts.findOne({
    _id: subject,
    active: true,
    revision,
  }).lean();
  if (!user) expired();
  return {
    owner: false,
    username: user.username,
    name: user.name,
    permissions: parsePermissions(user.permissions),
  };
}

export async function login(raw: unknown, value: unknown): Promise<Viewer> {
  const username = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const start = Date.now();
  let subject = "",
    revision = 0;
  if (
    typeof value === "string" &&
    value.length <= 128 &&
    /^[a-z][a-z0-9_-]{2,31}$/.test(username)
  ) {
    if (username === owner.username) {
      if (timingSafeEqual(hash(value), hash(password()))) subject = "owner";
    } else {
      const staff = await StaffAccounts.findOne({ username })
        .select("+passwordHash")
        .lean();
      if ((await matches(value, staff?.passwordHash)) && staff?.active) {
        subject = String(staff._id);
        revision = staff.revision;
      }
    }
  }
  if (!subject) {
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, 800 - (Date.now() - start))),
    );
    throw new Problem("نام کاربری یا رمز عبور صحیح نیست.", 401);
  }
  const viewer = await identity(subject, revision);
  const token = randomBytes(32).toString("hex");
  const jar = await cookies();
  const old = jar.get(name)?.value;
  if (old) await Sessions.deleteOne({ digest: digest(old) });
  await Sessions.create({
    digest: digest(token),
    subject,
    revision,
    expires: new Date(Date.now() + lifetime * 1000),
  });
  jar.set(name, token, { ...options, maxAge: lifetime });
  return viewer;
}
export async function requireAdmin(): Promise<Viewer> {
  const token = (await cookies()).get(name)?.value;
  if (!token) expired();
  const session = await Sessions.findOne({
    digest: digest(token),
    expires: { $gt: new Date() },
  }).lean();
  if (!session?.subject) expired();
  return identity(session.subject, session.revision);
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(name)?.value;
  if (token) await Sessions.deleteOne({ digest: digest(token) });
  jar.set(name, "", { ...options, maxAge: 0 });
}
