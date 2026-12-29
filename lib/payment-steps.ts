import type { Types } from "mongoose";
import { Order } from "@/models/order";
import { Payment } from "@/models/payment";
import { notifyTurn } from "./journey-notifications";
import { paymentStage } from "./journey";

// Safe to replay after a callback, an admin verification, or an interrupted write.
export async function settlePaymentSteps(id: Types.ObjectId) {
  const fields = "number revision status total journeys";
  const order = await Order.findById(id, fields).lean();
  if (
    !order ||
    order.status === "cancelled" ||
    paymentStage(order.journeys) !== "ready"
  )
    return order;
  const payment = await Payment.findOne(
    { order: id, status: "paid", amount: order.total },
    "paidAt",
  ).lean();
  if (!payment) return order;
  const completedAt = (payment.paidAt ?? new Date()).toISOString();
  const set: Record<string, string> = {};
  const skus: string[] = [];
  order.journeys?.forEach((job, i) => {
    const index = job.steps.findIndex((s) => !s.completedAt);
    if (job.steps[index]?.action !== "payment") return;
    set["journeys." + i + ".steps." + index + ".completedAt"] = completedAt;
    skus.push(job.sku);
  });
  const updated = await Order.findOneAndUpdate(
    {
      _id: id,
      total: order.total,
      revision: order.revision,
      status: { $ne: "cancelled" },
    },
    { $set: set, $inc: { revision: 1 } },
    { new: true },
  )
    .select(fields)
    .lean();
  if (!updated) return Order.findById(id, fields).lean();
  await Promise.all(
    skus.map((sku) => notifyTurn(updated.number, updated.revision, sku)),
  );
  return updated;
}
