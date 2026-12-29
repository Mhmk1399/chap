import { randomUUID } from "node:crypto";
import { User, Role } from "@/models/user";
import { Products } from "@/models/product";
import { Order } from "@/models/order";
import { Sessions } from "@/models/session";
import { Problem } from "./http";
import { parsePermissions, owner } from "./access";
import { encodePassword } from "./password";

function title(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 80)
    throw new Problem("نام معتبر وارد کنید.");
  return value.trim();
}
const conflict = () =>
  new Problem("اطلاعات تغییر کرده است. فهرست را تازه کنید.", 409);
function version(v: unknown) {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0)
    throw conflict();
  return v;
}
export async function manageRole(data: Record<string, unknown>) {
  const key = typeof data.key === "string" ? data.key : "";
  if (data.action === "deleteRole") {
    if (
      !key ||
      (await User.exists({ $or: [{ role: key }, { extraRoles: key }] }))
    )
      throw new Problem("ابتدا نقش کاربران این گروه را تغییر دهید.", 409);
    if (
      (await Products.exists({
        $or: [
          { "steps.artwork.productionRole": key },
          { "steps.artwork.designRole": key },
          { "steps.roleKey": key },
          { "productionSteps.roleKey": key },
        ],
      })) ||
      (await Order.exists({
        status: { $ne: "cancelled" },
        $or: [
          {
            "journeys.steps": {
              $elemMatch: {
                $or: [
                  { roleKey: key },
                  { "artwork.productionRole": key },
                  { "artwork.designRole": key },
                ],
                completedAt: { $exists: false },
              },
            },
          },
          {
            "production.steps": {
              $elemMatch: { roleKey: key, completedAt: { $exists: false } },
            },
          },
        ],
      }))
    )
      throw new Problem(
        "این نقش در مراحل محصول یا سفارش استفاده شده است.",
        409,
      );
    if (
      !(await Role.deleteOne({ key, revision: version(data.revision) }))
        .deletedCount
    )
      throw conflict();
    return;
  }
  const fields = {
    name: title(data.name),
    permissions: parsePermissions(data.permissions),
  };
  if (["مشتری", "مدیر اصلی", "مدیر اختصاصی"].includes(fields.name))
    throw new Problem("نام نقش رزرو شده است.");
  try {
    if (!key) {
      await Role.create({ ...fields, key: randomUUID() });
      return;
    }
    if (
      !(
        await Role.updateOne(
          { key, revision: version(data.revision) },
          { $set: fields, $inc: { revision: 1 } },
        )
      ).matchedCount
    )
      throw conflict();
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === 11000)
      throw new Problem("نام نقش تکراری است.", 409);
    throw e;
  }
}
export async function manageUser(data: Record<string, unknown>) {
  const deleting = data.action === "deleteUser";
  const u = (deleting ? data : data.user) as Record<string, unknown>;
  const username =
    typeof u?.username === "string" ? u.username.trim().toLowerCase() : "";
  if (
    !/^(?:[a-z][a-z0-9_-]{2,31}|09\d{9})$/.test(username) ||
    username === owner.username
  )
    throw new Problem("نام کاربری یا موبایل نامعتبر است.");
  const identity = username.startsWith("09")
    ? { phone: username }
    : { username };
  const creating = !deleting && u.revision === undefined;
  const filter = {
    ...identity,
    role: { $ne: "superadmin" },
    revision: creating ? 0 : version(u.revision),
  };
  if (deleting) {
    if (identity.phone)
      throw new Problem("برای حفظ سوابق سفارش، حساب موبایلی را غیرفعال کنید.");
    const removed = await User.findOneAndDelete({
      ...filter,
      phone: { $exists: false },
    }).lean();
    if (!removed) throw conflict();
    await Sessions.deleteMany({ subject: String(removed._id) });
    return;
  }
  const role = u.role === undefined ? "admin" : u.role;
  if (
    typeof role !== "string" ||
    role === "superadmin" ||
    (!["admin", "user"].includes(role) && !(await Role.exists({ key: role })))
  )
    throw new Problem("نقش معتبر انتخاب کنید.");
  if (role === "user" && !identity.phone)
    throw new Problem("شناسه حساب مشتری باید شماره موبایل باشد.");
  if (typeof u.active !== "boolean")
    throw new Problem("وضعیت حساب معتبر نیست.");
  const extraRoles = u.extraRoles ?? [];
  if (
    !Array.isArray(extraRoles) ||
    extraRoles.some((k) => typeof k !== "string" || k === role) ||
    (role === "user" && extraRoles.length) ||
    (extraRoles.length &&
      (await Role.countDocuments({ key: { $in: extraRoles } })) !==
        extraRoles.length)
  )
    throw new Problem("نقش‌های تکمیلی معتبر نیستند.");
  const changes = {
    extraRoles,
    role,
    name: title(u.name),
    active: u.active,
    ...(role === "admin"
      ? { permissions: parsePermissions(u.permissions) }
      : {}),
    ...(creating || u.password !== undefined
      ? { passwordHash: await encodePassword(u.password) }
      : {}),
  };
  if (creating) {
    try {
      await User.create({ ...identity, ...changes });
    } catch (e) {
      if (e instanceof Error && "code" in e && e.code === 11000)
        throw new Problem("شناسه قبلاً ثبت شده است.", 409);
      throw e;
    }
    return;
  }
  const previous = await User.findOneAndUpdate(
    filter,
    {
      $set: changes,
      ...(role === "admin" ? {} : { $unset: { permissions: 1 } }),
      $inc: { revision: 1 },
    },
    { runValidators: true },
  ).lean();
  if (!previous) throw conflict();
  await Sessions.deleteMany({
    subject: String(previous._id),
    revision: { $lte: previous.revision },
  });
}
