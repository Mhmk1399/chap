import { publishedProduct, signature } from "./variants";
import { randomBytes } from "node:crypto";

import { Categories, Products, Purchases } from "@/models/shop";
import type { CartItem, Product } from "./types";

import { guestOwner } from "./guest";
import { getAccount } from "./account";
import { Artworks } from "@/models/artwork";
import { Problem } from "./http";
export { Problem, input, endpoint } from "./http";
export async function listings() {
  const labels = new Map(
    (await Categories.find().lean()).map((c) => [c.id, c.title]),
  );
  const products = await Products.find(
    { active: true },
    "-_id slug title category description images fields variants",
  )
    .sort({ _id: 1 })
    .lean();
  return products.flatMap((p) => {
    const published = publishedProduct({
      ...p,
      category: labels.get(p.category) ?? p.category,
    });
    return published ? [published] : [];
  });
}

export function priceCart(products: Product[], skus: string[]) {
  const items = skus.map((sku) => {
    const product = products.find((p) => p.variants.some((v) => v.sku === sku));
    const variant = product?.variants.find((v) => v.sku === sku);
    if (!product || !variant || variant.active === false)
      throw new Problem("این ترکیب در حال حاضر موجود نیست.", 409);
    return { slug: product.slug, title: product.title, ...variant };
  });
  return summarize(items);
}

function summarize(items: CartItem[]) {
  return { items, total: items.reduce((sum, item) => sum + item.price, 0) };
}

export async function cart(action: "read" | "add" | "remove", sku?: unknown) {
  if (
    action !== "read" &&
    (typeof sku !== "string" || !sku || sku.length > 120)
  )
    throw new Problem("کد محصول معتبر نیست.");
  const key = (await getAccount())?.key ?? (await guestOwner(action === "add"));
  if (!key) return summarize([]);
  const filter = { owner: key, status: "cart" };
  if (action === "add") {
    const {
      items: [item],
    } = priceCart(await listings(), [sku as string]);
    await Purchases.updateOne(
      filter,
      { $setOnInsert: filter },
      { upsert: true },
    );
    await Purchases.updateOne(
      { ...filter, "items.sku": { $ne: sku } },
      { $push: { items: item }, $inc: { revision: 1 } },
      { runValidators: true },
    );
  }
  if (action === "remove") {
    const before = await Purchases.findOneAndUpdate(filter, {
      $pull: { items: { sku } },
      $inc: { revision: 1 },
    });
    const removed = before?.items.find((i) => i.sku === sku)?.files;
    if (removed?.length)
      await Artworks.deleteMany({
        owner: key,
        _id: { $in: removed.map((f) => f.id) },
      });
  }
  const doc = await Purchases.findOne(filter).lean();
  return { ...summarize(doc?.items ?? []), revision: doc?.revision ?? 0 };
}

export function customer(data: Record<string, unknown>) {
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const phone =
    typeof data.phone === "string"
      ? data.phone
          .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
          .replace(/[ -]/g, "")
      : "";
  if (!name || name.length > 100 || !/^09[0-9]{9}$/.test(phone))
    throw new Problem("نام و شماره موبایل معتبر وارد کنید.");
  return { name, phone };
}

export async function checkout(data: Record<string, unknown>) {
  const user = await getAccount();
  const contact = user
    ? { name: user.account.name, phone: user.account.phone }
    : customer(data);
  const key = user?.key ?? (await guestOwner());
  let address;
  if (data.addressIndex != null) {
    const i = data.addressIndex;
    if (
      !user ||
      typeof i !== "number" ||
      !Number.isInteger(i) ||
      !user.account.addresses[i]
    )
      throw new Problem("نشانی معتبر انتخاب کنید.");
    address = user.account.addresses[i];
  }
  const draft =
    key && (await Purchases.findOne({ owner: key, status: "cart" }).lean());
  if (!draft || !draft.items.length)
    throw new Problem("سبد خرید خالی است.", 409);
  const { items, total } = priceCart(
    await listings(),
    draft.items.map((i) => i.sku),
  );
  if (
    total !== data.total ||
    items.some(
      (v, i) =>
        v.price !== draft.items[i].price ||
        v.days !== draft.items[i].days ||
        signature(v.options) !== signature(draft.items[i].options),
    )
  )
    throw new Problem(
      "مشخصات یا قیمت تغییر کرده است. محصول را حذف و دوباره اضافه کنید.",
      409,
    );
  if (user && data.revision !== draft.revision)
    throw new Problem("سبد تغییر کرده است. صفحه را تازه‌سازی کنید.", 409);
  const files = draft.items.flatMap((item) => item.files ?? []);
  if (files.length) {
    if (!user || data.confirmFiles !== true)
      throw new Problem("فایل‌های چاپی را بررسی و تأیید کنید.");
    if (
      (await Artworks.countDocuments({
        _id: { $in: files.map((f) => f.id) },
        owner: key,
      })) !== files.length
    )
      throw new Problem(
        "یکی از فایل‌ها در دسترس نیست. دوباره بارگذاری کنید.",
        409,
      );
  }
  const snapshot = items.map((item, i) => ({
    ...item,
    files: draft.items[i].files,
  }));
  const number = "CH-" + randomBytes(6).toString("hex").toUpperCase();
  const result = await Purchases.updateOne(
    { _id: draft._id, owner: key, status: "cart", revision: draft.revision },
    {
      $set: {
        status: "pending",
        customer: contact,
        items: snapshot,
        address,
        filesConfirmedAt: files.length ? new Date() : undefined,
        total,
        number,
        submittedAt: new Date(),
      },
    },
    { runValidators: true },
  );
  if (!result.modifiedCount)
    throw new Problem("سبد تغییر کرده است. دوباره بررسی کنید.", 409);
  return { number };
}
