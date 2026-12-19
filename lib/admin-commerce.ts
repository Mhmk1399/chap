import { Order } from "@/models/order";
import { Payment } from "@/models/payment";
import { Shipment } from "@/models/shipment";
import { changeOrder } from "./orders";
import { verifyPayment } from "./payment";
import { Problem } from "./http";

export async function listPayments() {
  const payments = await Payment.find().sort({ requestedAt: -1 }).lean();
  const orders = await Order.find(
    { _id: { $in: payments.map((p) => p.order) } },
    "number customer",
  ).lean();
  const byId = new Map(orders.map((o) => [String(o._id), o]));
  return payments.map((p) => {
    const o = byId.get(String(p.order));
    return {
      id: String(p._id),
      number: o?.number ?? "—",
      customer: o?.customer,
      amount: p.amount,
      status: p.status,
      requestedAt: p.requestedAt,
      paidAt: p.paidAt,
      paidRef: p.paidRef,
      canVerify: !!o && !!p.authority && p.status !== "paid",
    };
  });
}

export async function checkPayment(id: string) {
  if (!/^[a-f0-9]{24}$/.test(id))
    throw new Problem("شناسه پرداخت نامعتبر است.");
  const p = await Payment.findById(id).lean();
  if (!p?.authority) throw new Problem("امکان استعلام این تراکنش وجود ندارد.");
  if (await verifyPayment(p.authority)) return;
  if (
    p.status === "pending" &&
    Date.now() - p.requestedAt.getTime() >= 3600000 &&
    (await Order.exists({ _id: p.order, total: p.amount }))
  ) {
    await Payment.updateOne(
      { _id: p._id, status: "pending" },
      { $set: { status: "expired" } },
    );
    return;
  }
  throw new Problem("درگاه پرداخت موفقی را تأیید نکرد. وضعیت تغییر نکرد.", 409);
}

export async function listShipments() {
  const orders = await Order.find(
    {
      $or: [
        { status: { $in: ["ready", "shipped", "delivered"] } },
        { shipment: { $exists: true } },
      ],
    },
    "number customer address delivery revision status shipment",
  )
    .sort({ updatedAt: -1 })
    .lean();
  const parcels = await Shipment.find({
    _id: { $in: orders.flatMap((o) => (o.shipment ? [o.shipment] : [])) },
  }).lean();
  const byId = new Map(parcels.map((s) => [String(s._id), s]));
  return orders.map((o) => {
    const s = byId.get(String(o.shipment));
    const parcel = s?.order.equals(o._id) ? s : undefined;
    return {
      number: o.number,
      customer: o.customer,
      address: o.address,
      delivery: o.delivery,
      revision: o.revision,
      status: o.status,
      tracking: parcel?.tracking,
      shippedAt: parcel?.shippedAt,
      deliveredAt: parcel?.deliveredAt,
    };
  });
}

export async function updateShipment(
  number: string,
  revision: number,
  status: unknown,
  tracking: unknown,
) {
  const o = await Order.findOne(
    { number, revision },
    "status review delivery",
  ).lean();
  if (!o) throw new Problem("سفارش تغییر کرده است. صفحه را تازه کنید.", 409);
  const pickup = o.delivery?.method === "pickup";
  const needsTracking = !pickup && o.delivery?.method !== "courier";
  if (
    typeof tracking !== "string" ||
    tracking.length > 64 ||
    tracking.includes("\0") ||
    (needsTracking && !tracking.trim())
  )
    throw new Problem("کد رهگیری معتبر وارد کنید.");
  if (!(
    (o.status === "ready" &&
      (status === "ready" ||
        (pickup && status === "delivered") ||
        (!pickup && status === "shipped"))) ||
    (o.status === "shipped" && (status === "shipped" || status === "delivered"))
  ))
    throw new Problem("تغییر وضعیت ارسال مجاز نیست.");
  if (!(await changeOrder(number, revision, status, o.review, tracking.trim())))
    throw new Problem("سفارش تغییر کرده است.", 409);
}
