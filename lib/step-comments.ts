import { Order } from "@/models/order";
import { StepComment } from "@/models/step-comment";
import { Problem } from "./http";
import { stepAccess, type Viewer } from "./admin-types";
import { forbidden } from "./access";
export async function stepComments(
  data: Record<string, unknown>,
  access: { owner: string } | { me: Viewer },
) {
  const { number, sku, index, kind, text } = data;
  if (
    typeof number !== "string" ||
    typeof sku !== "string" ||
    typeof index !== "number" ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    (kind !== "production" && kind !== "journey")
  )
    throw new Problem("مرحله نامعتبر است.");
  const order = await Order.findOne(
    { number, ...("owner" in access ? { owner: access.owner } : {}) },
    "customer.name status journeys.sku journeys.steps.roleKey journeys.steps.title production.sku production.steps.roleKey production.steps.title",
  ).lean();
  const stage = (
    kind === "production" ? order?.production : order?.journeys
  )?.find((j) => j.sku === sku)?.steps[index];
  if (!order || !stage) throw new Problem("مرحله پیدا نشد.", 404);
  const me = "me" in access ? access.me : undefined;
  const level =
    me?.permissions[kind === "production" ? "production" : "orders"];
  if (me && level === "none" && !stepAccess(me, kind, stage.roleKey))
    forbidden();
  const writable =
    order.status !== "cancelled" &&
    (!me || level === "write" || stepAccess(me, kind, stage.roleKey, true));
  const scope = { order: order._id, sku, kind, index };
  if (text !== undefined) {
    if (!writable) forbidden();
    if (typeof text !== "string" || !text.trim() || text.length > 1500)
      throw new Problem("متن پیام را تا ۱۵۰۰ نویسه وارد کنید.");
    await StepComment.create({
      ...scope,
      author: me?.name ?? order.customer.name,
      role: me ? (me.roleName ?? "مدیر") : "مشتری",
      text: text.trim(),
    });
  }
  const rows = await StepComment.find(scope, "author role text at")
    .sort({ _id: -1 })
    .limit(101)
    .lean();
  return {
    writable,
    older: rows.length > 100,
    messages: rows.slice(0, 100).reverse(),
  };
}
