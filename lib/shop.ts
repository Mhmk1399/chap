import { publicRates } from "./pricing";
import { parseRange, rangeTotal } from "./run-range";
import { visibleJourneys } from "@/lib/journey";
import { productionSnapshot } from "./production";
import { snapshots } from "./journey-store";
import { parseBilling } from "./billing";
import { quantityField } from "./print-quantity";
import { forCalculation } from "./product-runs";
import { Cart, editable } from "@/models/cart";
import { recoverCheckout, submitCart } from "./orders";
import { Categories } from "@/models/category";
import { fieldsFor, publishedProduct, signature } from "./variants";
import { randomBytes } from "node:crypto";

import { Products } from "@/models/product";
import type { CartItem, Product } from "./types";

import { guestOwner } from "./guest";
import { checkoutOptions, quoteDelivery } from "./checkout";
import { createHash } from "node:crypto";
import { getAccount, addresses } from "./account";
import { Artworks } from "@/models/artwork";
import { Problem } from "./http";
export { Problem, input, endpoint } from "./http";
export async function listings(includeRates = false) {
  const labels = new Map(
    (await Categories.find().lean()).map((c) => [c.id, c.title]),
  );
  const products = await Products.find(
    { active: true },
    "-_id slug title category description images fields printRuns variants " +
      (includeRates ? "pricing" : "pricing.runs.value pricing.runs.base"),
  )
    .sort({ _id: 1 })
    .lean();
  return products.flatMap((p) => {
    const { pricing, ...listing } = forCalculation(p);
    const published = publishedProduct({
      ...listing,
      category: labels.get(p.category) ?? p.category,
    });
    if (!published) return [];
    if (pricing?.runs?.length) {
      const active = new Set(quantityField(published.fields ?? [])?.values);
      published.runPrices = pricing.runs
        .filter((r) => active.has(r.value))
        .map(({ value, base }) => ({ value, base }));
    }
    if (includeRates && pricing)
      published.costRates = publicRates(pricing, published);
    return [published];
  });
}

export function priceCart(
  products: Product[],
  skus: string[],
  quantities: unknown[] = [],
) {
  const items: CartItem[] = skus.map((sku, i) => {
    const product = products.find((p) => p.variants.some((v) => v.sku === sku));
    const variant = product?.variants.find((v) => v.sku === sku);
    if (!product || !variant || variant.active === false)
      throw new Problem("این ترکیب در حال حاضر موجود نیست.", 409);
    const item = { slug: product.slug, title: product.title, ...variant };
    delete item.flatFee;
    const name = quantityField(fieldsFor(product))?.name;
    const quantity = quantities[i];
    if (!name || !parseRange(variant.options[name] ?? "")) {
      if (quantity !== undefined)
        throw new Problem("برای این تعرفه تعداد ثابت است.");
      return item;
    }
    if (typeof quantity !== "number")
      throw new Problem("تعداد دقیق سفارش را وارد کنید.");
    try {
      return {
        ...item,
        quantity,
        price: rangeTotal(variant, name, quantity),
        options: { ...variant.options, [name]: quantity + " عدد" },
      };
    } catch {
      throw new Problem("تعداد واردشده با بازهٔ این تعرفه مطابقت ندارد.");
    }
  });
  return summarize(items);
}

function summarize(items: CartItem[]) {
  return { items, total: items.reduce((sum, item) => sum + item.price, 0) };
}

export async function storeCartItem(key: string, item: CartItem) {
  const filter = { owner: key, ...editable };
  await Cart.updateOne(
    filter,
    { $setOnInsert: { owner: key } },
    { upsert: true },
  );
  if (item.quantity !== undefined) {
    // Keep artwork attached to the same SKU when changing the count.
    const updated = await Cart.updateOne(
      { ...filter, "items.sku": item.sku },
      {
        $set: {
          "items.$.quantity": item.quantity,
          "items.$.price": item.price,
          "items.$.options": item.options,
          "items.$.days": item.days,
          "items.$.slug": item.slug,
          "items.$.title": item.title,
        },
        $inc: { revision: 1 },
      },
      { runValidators: true },
    );
    if (updated.matchedCount) return;
  }
  await Cart.updateOne(
    { ...filter, "items.sku": { $ne: item.sku } },
    { $push: { items: item }, $inc: { revision: 1 } },
    { runValidators: true },
  );
}

export async function cart(
  action: "read" | "add" | "remove",
  sku?: unknown,
  quantity?: unknown,
) {
  if (
    action !== "read" &&
    (typeof sku !== "string" || !sku || sku.length > 120)
  )
    throw new Problem("کد محصول معتبر نیست.");
  const key = (await getAccount())?.key ?? (await guestOwner(action === "add"));
  if (!key) return summarize([]);
  await recoverCheckout(key);
  const filter = { owner: key, ...editable };
  if (action === "add") {
    const {
      items: [item],
    } = priceCart(await listings(), [sku as string], [quantity]);
    await storeCartItem(key, item);
  }
  if (action === "remove") {
    const before = await Cart.findOneAndUpdate(filter, {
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
  const doc = await Cart.findOne(filter).lean();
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
  if (data.action !== "preview" && data.action !== "submit")
    throw new Problem("ابتدا پیش‌فاکتور را بررسی کنید.");

  if (key) await recoverCheckout(key);
  const draft = key && (await Cart.findOne({ owner: key, ...editable }).lean());
  if (!draft || !draft.items.length)
    throw new Problem("سبد خرید خالی است.", 409);
  const { items, total } = priceCart(
    await listings(),
    draft.items.map((i) => i.sku),
    draft.items.map((i) => i.quantity),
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
  if (data.revision !== draft.revision)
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
  const quote = quoteDelivery(
    data.method,
    total,
    (await checkoutOptions()).methods,
  );
  const address =
    quote.delivery.method === "pickup"
      ? undefined
      : addresses([data.address])[0];
  const billing = parseBilling(data.billing, contact.name);
  const [journeys, production] = await Promise.all([
    snapshots(snapshot),
    productionSnapshot(snapshot),
  ]);
  const invoice = {
    customer: contact,
    billing,
    journeys,
    address,
    items: snapshot,
    subtotal: total,
    ...quote,
  };
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([String(draft._id), draft.revision, invoice, production]),
    )
    .digest("hex");
  if (data.action === "preview")
    return { ...invoice, journeys: visibleJourneys(journeys), fingerprint };
  if (data.fingerprint !== fingerprint)
    throw new Problem(
      "پیش‌فاکتور تغییر کرده است. دوباره آن را بررسی کنید.",
      409,
    );
  const number = "CH-" + randomBytes(6).toString("hex").toUpperCase();
  return submitCart(draft, snapshot, {
    customer: contact,
    billing,
    journeys,
    address,
    production,
    filesConfirmedAt: files.length ? new Date() : undefined,
    ...quote,
    number,
    submittedAt: new Date(),
  });
}
