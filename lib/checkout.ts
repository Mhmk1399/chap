import { Problem } from "./http";
import type { Delivery, ShippingMethod } from "./types";
import { gateway } from "./gateways";
import { Shipping } from "@/models/shipping";
import { deliveryLabels } from "./delivery";

const defaults: ShippingMethod[] = (["post", "courier", "pickup"] as const).map(
  (method) => ({
    id: method,
    method,
    title: deliveryLabels[method],
    fee: method === "pickup" ? 0 : null,
    days: null,
    active: true,
  }),
);
export function validateMethods(input: unknown): ShippingMethod[] {
  if (!Array.isArray(input) || !input.length || input.length > 100)
    throw new Problem("بین ۱ تا ۱۰۰ روش تحویل تعریف کنید.");
  const ids = new Set<string>(),
    titles = new Set<string>();
  const methods = input.map((m) => {
    const title = typeof m?.title === "string" ? m.title.trim() : "";
    if (!title || title.length > 80 || titles.has(title))
      throw new Problem("نام هر روش باید مشخص و غیرتکراری باشد.");
    if (
      typeof m.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,64}$/.test(m.id) ||
      ids.has(m.id) ||
      !Object.hasOwn(deliveryLabels, m.method) ||
      typeof m.method !== "string" ||
      typeof m.active !== "boolean"
    )
      throw new Problem("مشخصات روش تحویل نامعتبر است.");
    if (
      m.fee !== null &&
      (!Number.isSafeInteger(m.fee) || m.fee < 0 || m.fee > 1e12)
    )
      throw new Problem("هزینه باید عدد صحیح و غیرمنفی باشد.");
    if (
      m.days !== null &&
      (!Number.isSafeInteger(m.days) || m.days < 0 || m.days > 365)
    )
      throw new Problem("زمان تحویل باید بین صفر و ۳۶۵ روز کاری باشد.");
    ids.add(m.id);
    titles.add(title);
    return {
      id: m.id,
      method: m.method,
      title,
      fee: m.fee,
      days: m.days,
      active: m.active,
    };
  });
  if (!methods.some((m) => m.active))
    throw new Problem("حداقل یک روش تحویل را فعال نگه دارید.");
  return methods;
}
export async function shippingConfig() {
  const config =
    (await Shipping.findById("checkout").lean()) ??
    (await Shipping.findOneAndUpdate(
      { _id: "checkout" },
      { $setOnInsert: { revision: 0, methods: defaults } },
      { upsert: true, new: true },
    )
      .lean()
      .orFail());
  return { revision: config.revision, methods: config.methods };
}
export async function saveShipping(revision: number, raw: unknown) {
  const methods = validateMethods(raw);
  const result = await Shipping.updateOne(
    { _id: "checkout", revision },
    { $set: { methods }, $inc: { revision: 1 } },
    { runValidators: true },
  );
  if (!result.matchedCount)
    throw new Problem("روش‌ها تغییر کرده‌اند. صفحه را تازه‌سازی کنید.", 409);
}
export async function checkoutOptions() {
  const config = await shippingConfig();
  const methods: Delivery[] = config.methods
    .filter((m) => m.active)
    .map(({ method, title, id, days, fee }) => ({
      id,
      method,
      title,
      days,
      fee,
    }));
  return { methods, payment: !!gateway() };
}
export function quoteDelivery(
  id: unknown,
  subtotal: number,
  methods: Delivery[],
) {
  const delivery = methods.find((m) => m.id === id);
  if (!delivery || !id)
    throw new Problem("روش تحویل در دسترس نیست. صفحه را تازه کنید.");
  const total = subtotal + (delivery.fee ?? 0);
  if (!Number.isSafeInteger(total) || total < 1)
    throw new Problem("مبلغ سفارش معتبر نیست.");
  return { delivery, total };
}
