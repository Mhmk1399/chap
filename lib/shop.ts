import { publishedProduct, signature } from "./variants";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connect } from "./db";
import { Categories, Products, Purchases } from "@/models/shop";
import type { CartItem, Product } from "./types";

export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export async function endpoint(action: () => Promise<unknown>) {
  try {
    await connect();
    return Response.json(await action(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    console.error(
      "Shop request failed",
      e instanceof Error ? e.name : "Unknown",
    );
    return Response.json(
      { error: "ارتباط با فروشگاه برقرار نشد. دوباره تلاش کنید." },
      { status: 503 },
    );
  }
}

export async function input(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new Problem("فرمت درخواست نامعتبر است.", 415);
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Problem("درخواست نامعتبر است.");
  return data as Record<string, unknown>;
}

async function owner(create = false) {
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
  const key = await owner(action === "add");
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
  if (action === "remove")
    await Purchases.updateOne(filter, {
      $pull: { items: { sku } },
      $inc: { revision: 1 },
    });
  const doc = await Purchases.findOne(filter).lean();
  return summarize(doc?.items ?? []);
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
  const contact = customer(data);
  const key = await owner();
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
  const number = "CH-" + randomBytes(6).toString("hex").toUpperCase();
  const result = await Purchases.updateOne(
    { _id: draft._id, owner: key, status: "cart", revision: draft.revision },
    {
      $set: {
        status: "pending",
        customer: contact,
        items,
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
