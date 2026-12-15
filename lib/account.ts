import { createHash, randomBytes } from "node:crypto";
import { startAdminSession } from "./admin-auth";
import { gateway, smsEnabled } from "./gateways";
import { sendCode, verifyCode } from "./otp";
import { cookies } from "next/headers";
import { User } from "@/models/user";
import { Sessions } from "@/models/session";
import { Purchases } from "@/models/shop";
import { guestOwner } from "./guest";
import { encodePassword, matches } from "./password";
import { Problem } from "./http";
import type { Address, Account } from "./types";

const cookie = "chap_customer";
const maxAge = 14 * 86400;
const options = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
function digits(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
        .replace(/[ -]/g, "")
    : "";
}
function text(value: unknown, length: number) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > length
  )
    throw new Problem("نام و مشخصات نشانی را کامل و معتبر وارد کنید.");
  return value.trim();
}
export function addresses(input: unknown): Address[] {
  if (!Array.isArray(input) || input.length > 10)
    throw new Problem("تا ۱۰ نشانی می‌توانید ثبت کنید.");
  return input.map((a) => {
    const postalCode = digits(a?.postalCode);
    if (!/^\d{10}$/.test(postalCode))
      throw new Problem("کد پستی باید ۱۰ رقم باشد.");
    return {
      title: text(a.title, 80),
      city: text(a.city, 100),
      street: text(a.street, 600),
      postalCode,
    };
  });
}
export async function getAccount() {
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;
  const session = await Sessions.findOne({
    scope: "shop",
    digest: digest(token),
    expires: { $gt: new Date() },
  }).lean();
  if (!session) return null;
  const user = await User.findOne({
    _id: session.subject,
    active: true,
    revision: session.revision,
  }).lean();
  if (!user?.phone) return null;
  const account: Account = {
    name: user.name,
    phone: user.phone,
    addresses: user.addresses,
  };
  return {
    management: user.role !== "user",
    key: "customer:" + session.subject,
    id: session.subject,
    account,
  };
}
export async function requireCustomer() {
  const current = await getAccount();
  if (!current) throw new Problem("ابتدا وارد حساب مشتری شوید.", 401);
  return current;
}
export async function history(current: Awaited<ReturnType<typeof getAccount>>) {
  if (!current) return { sms: smsEnabled(), account: null, orders: [] };
  const orders = await Purchases.find(
    { owner: current.key, status: { $ne: "cart" } },
    "-_id number submittedAt status items total address paidRef tracking review",
  )
    .sort({ submittedAt: -1 })
    .lean();
  return {
    management: current.management,
    payment: !!gateway(),
    account: current.account,
    orders,
  };
}
async function mergeGuest(key: string) {
  const guest = await guestOwner();
  if (!guest) return;
  const draft = await Purchases.findOne({
    owner: guest,
    status: "cart",
  }).lean();
  if (!draft?.items.length) return;
  const filter = { owner: key, status: "cart" };
  await Purchases.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
  for (const item of draft.items) {
    await Purchases.updateOne(
      { ...filter, "items.sku": { $ne: item.sku } },
      { $push: { items: item }, $inc: { revision: 1 } },
    );
  }
  await Purchases.deleteOne({
    _id: draft._id,
    status: "cart",
    revision: draft.revision,
  });
}
export async function accountAction(data: Record<string, unknown>) {
  const jar = await cookies();
  const token = jar.get(cookie)?.value;
  if (data.action === "logout") {
    if (token)
      await Sessions.deleteMany({
        $or: [{ digest: digest(token) }, { shopDigest: digest(token) }],
      });
    jar.delete(cookie);
    return history(null);
  }
  if (data.action === "profile") {
    const current = await requireCustomer();
    await User.updateOne(
      { _id: current.id },
      {
        $set: {
          name: text(data.name, 100),
          addresses: addresses(data.addresses),
        },
      },
    );
    return history(await requireCustomer());
  }
  const phone = digits(data.phone);
  if (!/^09\d{9}$/.test(phone))
    throw new Problem("شماره موبایل معتبر وارد کنید.");
  if (data.action === "sendCode") return sendCode(phone);
  let id: string,
    revision = 0;
  if (data.action === "register") {
    if (smsEnabled()) await verifyCode(phone, digits(data.code));
    const name = text(data.name, 100);
    const passwordHash = await encodePassword(data.password, 10);
    try {
      const user = await User.create({
        role: "user",
        name,
        phone,
        passwordHash,
        phoneVerified: smsEnabled(),
      });
      id = String(user._id);
      revision = user.revision;
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 11000
      )
        throw new Problem("این شماره ثبت شده است. وارد شوید.", 409);
      throw error;
    }
  } else if (data.action === "otp") {
    await verifyCode(phone, digits(data.code));
    const user = await User.findOne({ phone, active: true })
      .select("+passwordHash")
      .lean();
    if (!user) throw new Problem("ابتدا ثبت‌نام کنید.");
    if (!user.phoneVerified) {
      if (
        typeof data.password !== "string" ||
        data.password.length > 128 ||
        !(await matches(data.password, user.passwordHash))
      )
        throw new Problem(
          "برای اولین ورود پیامکی به حساب قدیمی، کد جدید بگیرید و رمز قبلی را هم وارد کنید.",
          401,
        );
      await User.updateOne(
        { _id: user._id },
        { $set: { phoneVerified: true } },
      );
    }
    id = String(user._id);
    revision = user.revision;
  } else if (data.action === "login") {
    const user = await User.findOne({ phone, active: true })
      .select("+passwordHash")
      .lean();
    if (
      typeof data.password !== "string" ||
      data.password.length > 128 ||
      !(await matches(data.password, user?.passwordHash)) ||
      !user
    )
      throw new Problem("شماره موبایل یا رمز صحیح نیست.", 401);
    id = String(user._id);
    revision = user.revision;
  } else throw new Problem("درخواست نامعتبر است.");
  await mergeGuest("customer:" + id);
  const next = randomBytes(32).toString("hex");
  await Sessions.create({
    subject: id,
    scope: "shop",
    revision,
    digest: digest(next),
    expires: new Date(Date.now() + maxAge * 1000),
  });
  if (token)
    await Sessions.deleteMany({
      $or: [{ digest: digest(token) }, { shopDigest: digest(token) }],
    });
  jar.delete("chap_guest");
  jar.set(cookie, next, { ...options, maxAge });
  const current = await requireCustomer();
  if (current.management) await startAdminSession(id, revision, digest(next));
  return history(current);
}
