import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { Sessions } from "@/models/session";
import { User, Role } from "@/models/user";
import { Problem } from "./http";
import { matches } from "./password";
import { owner, parsePermissions } from "./access";
import { mergePermissions } from "./admin-types";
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
  if (!/^[a-f0-9]{24}$/.test(subject)) expired();
  const user = await User.findOne({
    _id: subject,
    active: true,
    revision,
  }).lean();
  if (!user || user.role === "user") expired();
  if (user.role === "superadmin") {
    return {
      ...owner,
      id: subject,
      roleName: "مدیر اصلی",
      username: user.username ?? user.phone!,
      name: user.name,
    };
  }
  const keys = [user.role, ...(user.extraRoles ?? [])];
  const roles = await Role.find({ key: { $in: keys } }).lean();
  const role = roles.find((r) => r.key === user.role);
  if (user.role !== "admin" && !role) expired();
  const grants = roles.map((r) => parsePermissions(r.permissions));
  if (user.role === "admin") grants.push(parsePermissions(user.permissions));
  return {
    owner: false,
    id: subject,
    roleName: keys
      .map((k) => roles.find((r) => r.key === k)?.name ?? "مدیر اختصاصی")
      .join("، "),
    extraRoles: roles.filter((r) => r.key !== user.role).map((r) => r.key),
    username: user.username ?? user.phone!,
    role: user.role,
    name: user.name,
    permissions: mergePermissions(grants),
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
    /^(?:[a-z][a-z0-9_-]{2,31}|09\d{9})$/.test(username)
  ) {
    if (username === owner.username) {
      if (timingSafeEqual(hash(value), hash(password()))) {
        const root = await User.findOneAndUpdate(
          { username, role: "superadmin" },
          { $setOnInsert: { name: owner.name } },
          { new: true, upsert: true },
        ).lean();
        if (root.active) {
          subject = String(root._id);
          revision = root.revision;
        }
      }
    } else {
      const staff = await User.findOne(
        username.startsWith("09") ? { phone: username } : { username },
      )
        .select("+passwordHash")
        .lean();
      if (
        (await matches(value, staff?.passwordHash)) &&
        staff?.active &&
        staff.role !== "user" &&
        staff.username !== owner.username
      ) {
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
  return startAdminSession(subject, revision);
}
export async function startAdminSession(
  subject: string,
  revision: number,
  shopDigest?: string,
) {
  const viewer = await identity(subject, revision);
  const token = randomBytes(32).toString("hex");
  const jar = await cookies();
  const old = jar.get(name)?.value;
  if (old) await Sessions.deleteOne({ digest: digest(old) });
  await Sessions.create({
    scope: "admin",
    shopDigest,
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
    scope: "admin",
    digest: digest(token),
    expires: { $gt: new Date() },
  }).lean();
  if (!session?.subject) expired();
  return identity(session.subject, session.revision);
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(name)?.value;
  if (token) {
    const session = await Sessions.findOneAndDelete({
      scope: "admin",
      digest: digest(token),
    }).lean();
    if (session?.shopDigest)
      await Sessions.deleteOne({
        scope: "shop",
        digest: session.shopDigest,
        subject: session.subject,
      });
  }
  jar.set(name, "", { ...options, maxAge: 0 });
}
