import { productionBlocked } from "./journey";
import { assignment } from "./work";
import { stepAccess, type Viewer } from "./admin-types";
import { Products } from "@/models/product";
import { Order } from "@/models/order";
import { Problem } from "./http";
import type { ProductionStep, CartItem } from "./types";
export function parseProduction(value: unknown): ProductionStep[] {
  if (!Array.isArray(value) || value.length > 50)
    throw new Problem("حداکثر ۵۰ مرحله تولید تعریف کنید.");
  return value.map((s, i) => {
    if (
      typeof s?.title !== "string" ||
      !s.title.trim() ||
      s.title.length > 100 ||
      typeof s.description !== "string" ||
      s.description.length > 1000
    )
      throw new Problem(
        "عنوان یا توضیحات مرحله تولید " + (i + 1) + " معتبر نیست.",
      );
    return {
      ...assignment(s.roleKey),
      title: s.title.trim(),
      description: s.description.trim(),
    };
  });
}
export async function productionSnapshot(items: CartItem[]) {
  const products = await Products.find(
    { slug: { $in: items.map((i) => i.slug) } },
    "slug productionSteps",
  ).lean();
  return items.flatMap((item) => {
    const steps = products.find((p) => p.slug === item.slug)?.productionSteps;
    return steps?.length
      ? [{ sku: item.sku, steps: parseProduction(steps) }]
      : [];
  });
}
export async function advanceProduction(
  data: Record<string, unknown>,
  by: string,
  viewer?: Viewer,
) {
  const { number, sku, index, note = "" } = data;
  if (
    typeof number !== "string" ||
    typeof sku !== "string" ||
    typeof index !== "number" ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    typeof note !== "string" ||
    note.length > 1000
  )
    throw new Problem("مرحله یا توضیحات معتبر نیست.");
  const order = await Order.findOne(
    { number },
    "production status revision journeys.steps.completedAt",
  ).lean();
  if (!order) throw new Problem("سفارش پیدا نشد.", 404);
  if (productionBlocked(order.journeys))
    throw new Problem(
      "ابتدا تمام مراحل سفارش و تأییدهای لازم را تکمیل کنید.",
      409,
    );
  const pos = order.production?.findIndex((j) => j.sku === sku) ?? -1;
  const conflict = () =>
    new Problem(
      "مرحله تغییر کرده یا سفارش بسته شده است. فهرست را تازه‌سازی کنید.",
      409,
    );
  if (order.production?.[pos]?.steps.findIndex((s) => !s.completedAt) !== index)
    throw conflict();
  if (
    viewer &&
    !stepAccess(
      viewer,
      "production",
      order.production![pos].steps[index].roleKey,
      true,
    )
  )
    throw new Problem("این مرحله به نقش شما واگذار نشده است.", 403);
  const claim = order.production![pos].steps[index].claim;
  if (viewer && (!claim || claim.userId !== viewer.id))
    throw new Problem("ابتدا مسئولیت این کار را بگیرید.", 409);
  const path = "production." + pos + ".steps." + index;
  const saved = await Order.updateOne(
    {
      _id: order._id,
      revision: order.revision,
      status: { $nin: ["shipped", "delivered", "cancelled"] },
      [path + ".completedAt"]: { $exists: false },
    },
    {
      $set: {
        [path + ".completedAt"]: new Date().toISOString(),
        [path + ".note"]: note.trim(),
        [path + ".by"]: by,
      },
      $inc: { revision: 1 },
    },
  );
  if (!saved.modifiedCount) throw conflict();
  return { ok: true };
}
