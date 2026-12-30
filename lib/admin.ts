import { parseRange } from "./run-range";
import { stepRoles, validateRoles, workQueue } from "./work";
import {
  listPayments,
  listShipments,
  checkPayment,
  updateShipment,
} from "./admin-commerce";
import { gateway, journeySmsConfigured } from "./gateways";
import { productionBlocked } from "./journey";
import { parseProduction } from "./production";
import { parseSteps } from "./journey-store";
import { forCalculation, forStorage, runNumber } from "./product-runs";
import { quantityField } from "./print-quantity";
import { shippingConfig, saveShipping } from "./checkout";
import { Order } from "@/models/order";
import { orderHistory, changeOrder } from "./orders";
import { Categories } from "@/models/category";
import { compileQuote, validatePricing } from "./pricing";
import type { OptionField, Variant } from "./types";
import { parseImages, saveWithImages, discardImages } from "./media";
import {
  signature as variantKey,
  validateFields,
  fieldsFor,
  MAX_FIELDS,
  MAX_VARIANTS,
} from "./variants";
import { User, Role } from "@/models/user";
import { authorize, forbidden, parsePermissions } from "./access";
import { manageUser, manageRole } from "./users";
import type { Viewer } from "./admin-types";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { Products } from "@/models/product";
import { statuses, type AdminProduct } from "./admin-types";
import { Problem } from "./shop";

type Input = Record<string, unknown>;
export function record(value: unknown): Input {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Problem("اطلاعات ارسالی کامل نیست.");
  return value as Input;
}
function text(value: unknown, max = 100) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > max ||
    value.includes("\0")
  )
    throw new Problem("فیلدهای متنی را کامل کنید و طول آن‌ها را بررسی کنید.");
  return value.trim();
}
function integer(value: unknown, min: number, max: number, message: string) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw new Problem(message);
  return value;
}
const version = (value: unknown) =>
  integer(value, 0, Number.MAX_SAFE_INTEGER, "نسخه معتبر نیست.");
const conflict = () =>
  new Problem("اطلاعات تغییر کرده است. صفحه را تازه‌سازی کنید.", 409);

// Prices are materialized from server-validated rules, never from a browser total.
function priceRows(raw: unknown, fields: OptionField[], variants: Variant[]) {
  for (const row of variants) delete row.flatFee;
  if (raw == null) {
    if (quantityField(fields)?.values.some((v) => parseRange(v)))
      throw new Problem("برای تیراژ بازه‌ای، قیمت هر عدد را وارد کنید.");
    return null;
  }
  try {
    const pricing = validatePricing(raw, fields);
    const quote = compileQuote(pricing);
    for (const row of variants) {
      try {
        Object.assign(row, quote(row.options));
      } catch (e) {
        if (row.active !== false) throw e;
        row.price = 0;
      }
    }
    return pricing;
  } catch (e) {
    throw new Problem(e instanceof Error ? e.message : "خطای محاسبه قیمت.");
  }
}

export function parseProduct(
  input: unknown,
  previous?: AdminProduct,
): AdminProduct {
  const p = record(input);
  const slug = text(p.slug, 80);
  const formula = p.pricing === undefined ? previous?.pricing : p.pricing;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    throw new Problem(
      "نشانی محصول باید از حروف کوچک انگلیسی، عدد و خط تیره تشکیل شود.",
    );
  if (typeof p.active !== "boolean")
    throw new Problem("وضعیت محصول مشخص نیست.");
  if (
    !Array.isArray(p.variants) ||
    !p.variants.length ||
    p.variants.length > MAX_VARIANTS
  )
    throw new Problem("هر محصول باید بین ۱ تا ۲۰۰۰ ترکیب قیمت داشته باشد.");
  const signatures = new Set<string>();
  const used = new Set<string>();
  const known = new Map(previous?.variants.map((v) => [v.sku, v]));
  let definitions;
  try {
    definitions = p.fields === undefined ? undefined : validateFields(p.fields);
  } catch (error) {
    throw new Problem(
      error instanceof Error ? error.message : "ویژگی نامعتبر است.",
    );
  }
  const run = definitions && quantityField(definitions);
  if (run) {
    const numbers = run.values.map(runNumber);
    if (quantityField(definitions!.filter((f) => f !== run)))
      throw new Problem("تیراژ را فقط در بخش تیراژ محصول تعریف کنید.");
    if (
      (numbers.includes(0) || new Set(numbers).size !== numbers.length) &&
      !isDeepStrictEqual(
        quantityField(previous ? fieldsFor(previous) : [])?.values,
        run.values,
      )
    )
      throw new Problem("تیراژها باید عدد صحیح مثبت و غیرتکراری باشند.");
  }
  const allowed = definitions?.map((f) => new Set(f.values));
  const observed = definitions?.map(() => new Set<string>());
  let fields = definitions?.map((f) => f.name);
  const variants = p.variants.map((item) => {
    const v = record(item);
    const options = Object.fromEntries(
      Object.entries(record(v.options)).map(([key, val]) => {
        const k = text(key, 60);
        if (
          k.includes(".") ||
          k.startsWith("$") ||
          Object.hasOwn(Object.prototype, k) ||
          k === "prototype"
        )
          throw new Problem("نام ویژگی معتبر نیست.");
        return [k, text(val, 120)];
      }),
    );
    const keys = Object.keys(options);
    fields ??= keys;
    if (
      keys.length !== Object.keys(record(v.options)).length ||
      keys.length > MAX_FIELDS ||
      keys.length !== fields.length ||
      !fields.every((key) => Object.hasOwn(options, key))
    )
      throw new Problem(
        "نام ویژگی‌ها در تمام ردیف‌ها باید یکسان و غیرتکراری باشد.",
      );
    const ordered = Object.fromEntries(
      fields.map((key) => [key, options[key]]),
    );
    fields.forEach((name, i) => {
      if (allowed && !allowed[i].has(ordered[name]))
        throw new Problem("مقدار ترکیب در فهرست ویژگی‌ها تعریف نشده است.");
      observed?.[i].add(ordered[name]);
    });
    if (v.active !== undefined && typeof v.active !== "boolean")
      throw new Problem("وضعیت ترکیب نامعتبر است.");
    const active = v.active !== false;
    const signature = variantKey(ordered);
    if (signatures.has(signature))
      throw new Problem("دو ردیف دارای ترکیب ویژگی یکسان هستند.");
    signatures.add(signature);
    const old = typeof v.sku === "string" ? known.get(v.sku) : undefined;
    // A changed physical configuration must not silently replace an item in an open cart.
    const sku =
      old && variantKey(old.options) === signature ? old.sku : randomUUID();
    if (used.has(sku)) throw new Problem("شناسه ترکیب تکراری است.");
    used.add(sku);
    return {
      sku,
      active,
      options: ordered,
      price:
        formula != null
          ? 0
          : integer(
              v.price,
              active ? 1 : 0,
              1e12,
              "قیمت تومان باید عدد صحیح مثبت باشد.",
            ),
      days: integer(v.days, 1, 365, "زمان چاپ باید بین یک تا ۳۶۵ روز باشد."),
    };
  });
  if (allowed?.some((set, i) => set.size !== observed?.[i].size))
    throw new Problem("برای تمام مقدارهای تعریف‌شده ترکیب بسازید.");
  if (p.active && !variants.some((v) => v.active))
    throw new Problem("برای نمایش محصول حداقل یک ترکیب فعال لازم است.");
  return {
    productionSteps:
      p.productionSteps === undefined
        ? (previous?.productionSteps ?? [])
        : parseProduction(p.productionSteps),
    steps:
      p.steps === undefined ? (previous?.steps ?? []) : parseSteps(p.steps),
    pricing: priceRows(
      formula,
      definitions ?? fieldsFor({ variants }),
      variants,
    ),
    images: parseImages(
      p.images === undefined ? (previous?.images ?? []) : p.images,
    ),
    ...(definitions !== undefined ? { fields: definitions } : {}),
    slug,
    title: text(p.title, 150),
    description: text(p.description, 4000),
    category: text(p.category),
    active: p.active,
    variants,
  };
}

export async function overview(me: Viewer) {
  const p = me.permissions;
  const choices = await stepRoles();
  const seeProducts = p.products !== "none",
    seePrices = p.prices !== "none",
    seeCategories = p.categories !== "none";
  const [
    categories,
    products,
    orders,
    users,
    counts,
    payments,
    shipments,
    shipping,
    tasks,
    productionOrders,
  ] = await Promise.all([
    seeCategories || seeProducts
      ? Categories.find({}, "-_id id title").sort({ title: 1 }).lean()
      : [],
    seeProducts || seePrices
      ? Products.find(
          {},
          "-_id slug title description category images pricing printRuns fields variants active revision steps productionSteps",
        )
          .sort({ _id: 1 })
          .lean()
      : [],
    p.orders !== "none" ? orderHistory() : [],
    me.owner
      ? User.find(
          { role: { $ne: "superadmin" } },
          "-_id username phone role extraRoles name active permissions revision",
        )
          .sort({ username: 1 })
          .lean()
      : [],
    seeCategories
      ? Products.aggregate<{ _id: string; count: number }>([
          { $group: { _id: "$category", count: { $sum: 1 } } },
        ])
      : [],
    p.payments !== "none" ? listPayments() : [],
    p.shipments !== "none" ? listShipments() : [],
    p.shipping !== "none" ? shippingConfig() : undefined,
    workQueue(me, choices),
    p.production === "none"
      ? []
      : Order.find(
          { "production.0": { $exists: true } },
          "-_id number status items.title items.sku items.options customer.name production journeys.steps.completedAt",
        )
          .sort({ submittedAt: -1 })
          .lean(),
  ]);
  return {
    me,
    tasks,
    stepRoles: choices,
    productionOrders: productionOrders
      .filter((o) => !productionBlocked(o.journeys))
      .map(({ journeys, ...order }) => order),
    aiReady: process.env.ARTWORK_AI_HOOK_URL?.startsWith("https://") ?? false,
    paymentReady: !!gateway(),
    journeySmsReady: journeySmsConfigured(),
    payments,
    shipments,
    shipping,
    categories,
    userCount: me.owner
      ? users.length + (await User.countDocuments({ role: "superadmin" }))
      : 0,
    users: users.map((u) => ({
      ...u,
      permissions: u.permissions ? parsePermissions(u.permissions) : undefined,
      username: u.username ?? u.phone,
    })),
    roles: me.owner
      ? (
          await Role.find({}, "-_id key name permissions revision")
            .sort({ name: 1 })
            .lean()
        ).map((r) => ({ ...r, permissions: parsePermissions(r.permissions) }))
      : [],
    orders: orders.map((o) => ({
      ...o,
      production: undefined,
      paidRef: p.payments === "none" ? undefined : o.paidRef,
      tracking: p.shipments === "none" ? undefined : o.tracking,
    })),
    categoryCounts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    products: products.map(forStorage).map((product) => ({
      ...product,
      ...(!seeProducts
        ? {
            category: "",
            description: "",
            active: false,
            images: [],
            steps: [],
            productionSteps: [],
          }
        : {}),
      ...(!seePrices ? { pricing: undefined } : {}),
      variants: seePrices
        ? product.variants
        : product.variants.map(({ flatFee, ...v }) => ({
            ...v,
            price: 0,
            days: 0,
          })),
    })),
  };
}

async function change(data: Input, me: Viewer) {
  authorize(me, data.action);
  switch (data.action) {
    case "saveRole":
    case "deleteRole":
      return manageRole(data);
    case "saveUser":
    case "deleteUser":
      return manageUser(data);
    case "savePrices": {
      const slug = text(data.slug),
        revision = version(data.revision);
      const stored = await Products.findOne({ slug, revision }).lean();
      const current = stored && forCalculation(stored);
      if (!current) throw conflict();
      const formula =
        data.pricing === undefined ? current.pricing : data.pricing;
      const rows = data.variants;
      if (!Array.isArray(rows) || rows.length !== current.variants.length)
        throw conflict();
      const variants = current.variants.map((v, i) => {
        const row = record(rows[i]);
        if (row.sku !== v.sku) throw conflict();
        return {
          ...v,
          price:
            formula != null
              ? 0
              : integer(
                  row.price,
                  v.active === false ? 0 : 1,
                  1e12,
                  "قیمت معتبر نیست.",
                ),
          days: integer(row.days, 1, 365, "زمان چاپ معتبر نیست."),
        };
      });
      const pricing = priceRows(formula, fieldsFor(current), variants);
      const saved = forStorage({ ...current, variants });
      if (
        !(
          await Products.updateOne(
            { _id: current._id, revision },
            {
              $set: {
                variants: saved.variants,
                fields: saved.fields,
                printRuns: saved.printRuns,
                pricing,
              },
              $inc: { revision: 1 },
            },
            { runValidators: true },
          )
        ).matchedCount
      )
        throw conflict();
      break;
    }
    case "saveCategory": {
      const title = text(data.title);
      if (data.id === undefined)
        await Categories.create({ id: randomUUID(), title });
      else if (
        !(
          await Categories.updateOne({ id: text(data.id) }, { $set: { title } })
        ).matchedCount
      )
        throw conflict();
      break;
    }
    case "deleteCategory": {
      const id = text(data.id);
      if (await Products.exists({ category: id }))
        throw new Problem(
          "ابتدا تمامی محصولات این دسته را منتقل یا حذف کنید.",
          409,
        );
      if (!(await Categories.deleteOne({ id })).deletedCount) throw conflict();
      break;
    }
    case "saveProduct": {
      const raw = record(data.product);
      if (raw.printRuns != null) {
        const run = record(raw.printRuns);
        if (
          !Array.isArray(raw.variants) ||
          !Array.isArray(raw.fields) ||
          !Array.isArray(run.values) ||
          typeof run.name !== "string" ||
          !quantityField([
            { name: run.name, values: [], display: "select", hint: "" },
          ]) ||
          !Number.isInteger(run.position)
        )
          throw new Problem("اطلاعات تیراژ نامعتبر است.");
        const fields = [...raw.fields];
        fields.splice(Number(run.position), 0, {
          name: run.name,
          values: run.values,
          display: "select",
          hint: run.hint ?? "",
        });
        raw.fields = fields;
        raw.variants = raw.variants.map((item) => {
          const { runValue, ...v } = record(item);
          return {
            ...v,
            options: { ...record(v.options), [String(run.name)]: runValue },
          };
        });
      }
      const slug = text(raw.slug, 80);
      const original =
        raw.revision === undefined ? slug : text(data.originalSlug ?? slug, 80);
      if (original !== slug && (await Products.exists({ slug })))
        throw new Problem("نشانی محصول تکراری است.", 409);
      const stored = await Products.findOne({ slug: original }).lean();
      const existing = stored && forCalculation(forStorage(stored));
      const creating = raw.revision === undefined;
      if (creating && existing)
        throw new Problem("نشانی محصول تکراری است.", 409);
      if (
        !creating &&
        (!existing || existing.revision !== version(raw.revision))
      )
        throw conflict();
      if (me.permissions.prices !== "write") {
        if (!existing) forbidden();
        const expected =
          me.permissions.prices === "none"
            ? existing.variants.map(({ flatFee, ...v }) => ({
                ...v,
                price: 0,
                days: 0,
              }))
            : existing.variants;
        if (
          raw.variants !== undefined &&
          !isDeepStrictEqual(raw.variants, expected)
        )
          forbidden();
        if (
          raw.fields !== undefined &&
          !isDeepStrictEqual(raw.fields, existing.fields)
        )
          forbidden();
        if (
          raw.pricing !== undefined &&
          !isDeepStrictEqual(raw.pricing, existing.pricing)
        )
          forbidden();
        raw.pricing = existing.pricing;
        raw.fields = existing.fields;
        raw.variants = existing.variants;
      }
      if (existing?.fields && raw.fields === undefined)
        raw.fields = existing.fields;
      const product = forStorage(parseProduct(raw, existing ?? undefined));
      await validateRoles(product);
      if (!(await Categories.exists({ id: product.category })))
        throw new Problem("یک دسته معتبر انتخاب کنید.");
      await saveWithImages(
        me.username,
        existing?.images ?? [],
        product.images ?? [],
        async () => {
          if (!existing) await Products.create(product);
          else if (
            !(
              await Products.updateOne(
                { _id: existing._id, revision: existing.revision },
                { $set: product, $inc: { revision: 1 } },
                { runValidators: true },
              )
            ).matchedCount
          )
            throw conflict();
        },
      );
      break;
    }
    case "deleteProduct": {
      const removed = await Products.findOneAndDelete({
        slug: text(data.slug),
        revision: version(data.revision),
      }).lean();
      if (!removed) throw conflict();
      await discardImages(removed.images ?? []);
      break;
    }
    case "verifyPayment":
      return checkPayment(text(data.id));
    case "saveShipping":
      return saveShipping(version(data.revision), data.methods);
    case "shipment":
      return updateShipment(
        text(data.number),
        version(data.revision),
        data.status,
        data.tracking,
      );
    case "order": {
      if (me.permissions.shipments !== "write") {
        const current = await Order.findOne(
          { number: text(data.number), revision: version(data.revision) },
          "status shipment",
        ).lean();
        if (!current) throw conflict();
        if (
          data.tracking !== undefined ||
          (current.status !== data.status &&
            (current.shipment ||
              ["shipped", "delivered"].includes(current.status) ||
              data.status === "shipped" ||
              data.status === "delivered"))
        )
          forbidden();
      }
      const status = text(data.status);
      const updates: Record<string, string> = { status };
      for (const field of ["tracking", "review"]) {
        const value = data[field];
        if (value === undefined) continue;
        if (
          typeof value !== "string" ||
          value.length > (field === "tracking" ? 64 : 300)
        )
          throw new Problem("اطلاعات پیگیری معتبر نیست.");
        updates[field] = value.trim();
      }
      if (!Object.hasOwn(statuses, status))
        throw new Problem("وضعیت سفارش نامعتبر است.");
      if (
        !(await changeOrder(
          text(data.number),
          version(data.revision),
          status as keyof typeof statuses,
          updates.review,
          updates.tracking,
        ))
      )
        throw conflict();
      break;
    }
    default:
      throw new Problem("عملیات نامعتبر است.");
  }
}
export async function mutate(data: Input, me: Viewer) {
  try {
    await change(data, me);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === 11000
    )
      throw new Problem("نام دسته یا نشانی محصول تکراری است.", 409);
    throw error;
  }
}
