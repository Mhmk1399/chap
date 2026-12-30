import { settlePaymentSteps } from "./payment-steps";
import { productionBlocked, visibleJourneys } from "@/lib/journey";
import { notifyTurn } from "./journey-notifications";
import { Cart, editable, type CheckoutClaim } from "@/models/cart";
import { Order, type OrderRecord } from "@/models/order";
import { Payment } from "@/models/payment";
import { Shipment } from "@/models/shipment";
import type { CartItem } from "./types";
import type { Types } from "mongoose";
import { Problem } from "./http";

// The cart id is also the order id. Replaying a claim cannot create another order.
async function finish(
  id: Types.ObjectId,
  owner: string,
  items: CartItem[],
  claim: CheckoutClaim,
) {
  const filter = { _id: id, owner, number: claim.number };
  const inserted = await Order.updateOne(
    filter,
    {
      $setOnInsert: {
        ...claim,
        items,
        status: "pending",
        revision: 0,
        createdAt: claim.submittedAt,
        updatedAt: claim.submittedAt,
      },
    },
    { upsert: true, runValidators: true, timestamps: false },
  );
  await Cart.deleteOne({ _id: id, owner, "checkout.number": claim.number });
  if (inserted.upsertedCount && claim.journeys?.length)
    await notifyTurn(claim.number, 0);
}
export async function recoverCheckout(owner?: string) {
  const pending = await Cart.find({
    ...(owner ? { owner } : {}),
    "checkout.number": { $exists: true },
  }).lean();
  for (const cart of pending)
    if (cart.checkout)
      await finish(cart._id, cart.owner, cart.items, cart.checkout);
}
export async function submitCart(
  draft: { _id: Types.ObjectId; owner: string; revision: number },
  items: CartItem[],
  claim: CheckoutClaim,
) {
  const { _id, owner, revision } = draft;
  const locked = await Cart.updateOne(
    { _id, owner, revision, ...editable },
    { $set: { items, checkout: claim } },
    { runValidators: true },
  );
  if (!locked.modifiedCount)
    throw new Problem("سبد تغییر کرده است. دوباره بررسی کنید.", 409);
  await finish(_id, owner, items, claim);
  return { number: claim.number };
}

export async function orderHistory(owner?: string) {
  if (owner !== undefined && !owner) return [];
  await recoverCheckout(owner);
  const rows = await Order.find(owner ? { owner } : {})
    .sort({ submittedAt: -1 })
    .lean();
  const [payments, shipments] = await Promise.all([
    Payment.find(
      {
        order: { $in: rows.map((o) => o._id) },
        ...(owner ? {} : { status: "paid" }),
      },
      owner
        ? "order paidRef status amount requestedAt paidAt"
        : "order paidRef",
    )
      .sort({ requestedAt: -1 })
      .lean(),
    Shipment.find(
      { _id: { $in: rows.flatMap((o) => (o.shipment ? [o.shipment] : [])) } },
      owner ? "order tracking shippedAt deliveredAt" : "order tracking",
    ).lean(),
  ]);
  const receipts = new Map<string, string>();
  const attempts = new Map<
    string,
    Array<
      Pick<
        (typeof payments)[number],
        "amount" | "status" | "requestedAt" | "paidAt" | "paidRef"
      >
    >
  >();
  for (const p of payments) {
    const key = String(p.order);
    if (p.paidRef && !receipts.has(key)) receipts.set(key, p.paidRef);
    if (owner) {
      const list = attempts.get(key) ?? [];
      const { status, amount, requestedAt, paidAt, paidRef } = p;
      list.push({ status, amount, requestedAt, paidAt, paidRef });
      attempts.set(key, list);
    }
  }
  for (const row of rows) {
    if (
      receipts.has(String(row._id)) &&
      row.journeys?.some((j) =>
        j.steps.some((s) => s.action === "payment" && !s.completedAt),
      )
    ) {
      const refreshed = await settlePaymentSteps(row._id);
      if (refreshed) {
        row.journeys = refreshed.journeys;
        row.revision = refreshed.revision;
      }
    }
  }
  const parcels = new Map(shipments.map((s) => [String(s._id), s]));
  return rows.map(
    ({
      _id,
      number,
      status,
      items,
      total,
      address,
      billing,
      production,
      journeys,
      invoiceIssuedAt,
      delivery,
      review,
      submittedAt,
      shipment,
      customer,
      revision,
    }) => {
      const current = parcels.get(String(shipment));
      const parcel = current?.order.equals(_id) ? current : undefined;
      return {
        number,
        status,
        items,
        total,
        address,
        billing,
        journeys: visibleJourneys(journeys, !owner),
        invoiceIssuedAt,
        delivery,
        review,
        submittedAt,
        paidRef: receipts.get(String(_id)),
        tracking: parcel?.tracking,
        ...(owner
          ? {
              productionProgress: production?.map(({ sku, steps }) => ({
                sku,
                steps: steps.map(({ title, completedAt }) => ({
                  title,
                  done: Boolean(completedAt),
                })),
              })),
              payments: attempts.get(String(_id)) ?? [],
              shippedAt: parcel?.shippedAt,
              deliveredAt: parcel?.deliveredAt,
            }
          : { customer, revision, production, productionProgress: undefined }),
      };
    },
  );
}

export function shippingStatus(status: OrderRecord["status"]) {
  return status === "shipped" ||
    status === "delivered" ||
    status === "cancelled"
    ? status
    : "preparing";
}
export async function changeOrder(
  number: string,
  revision: number,
  status: OrderRecord["status"],
  review?: string,
  tracking?: string,
) {
  const filter = { number, revision };
  const current = await Order.findOne(filter).lean();
  if (!current) return false;
  if (
    ["printing", "ready", "shipped", "delivered"].includes(status) &&
    productionBlocked(current.journeys)
  )
    throw new Problem(
      "ابتدا تمام مراحل سفارش و تأییدهای لازم را تکمیل کنید.",
      409,
    );
  const previous = current.shipment
    ? await Shipment.findOne({
        _id: current.shipment,
        order: current._id,
      }).lean()
    : null;
  const nextTracking = tracking ?? previous?.tracking;
  const nextStatus = shippingStatus(status);
  // Publish a shipment revision by swapping the order pointer only after insertion.
  const changed =
    (previous ||
      nextTracking ||
      status === "shipped" ||
      status === "delivered") &&
    (previous?.status !== nextStatus ||
      (previous.tracking ?? "") !== (nextTracking ?? ""));
  const parcel = changed
    ? await Shipment.create({
        order: current._id,
        tracking: nextTracking,
        status: nextStatus,
        shippedAt:
          previous?.shippedAt ??
          (status === "shipped" ? new Date() : undefined),
        deliveredAt:
          status === "delivered"
            ? (previous?.deliveredAt ?? new Date())
            : undefined,
      })
    : null;
  const saved = await Order.updateOne(
    filter,
    {
      $set: { status, review, ...(parcel ? { shipment: parcel._id } : {}) },
      $inc: { revision: 1 },
    },
    { runValidators: true },
  );
  if (!saved.matchedCount && parcel)
    await Shipment.deleteOne({ _id: parcel._id });
  return !!saved.matchedCount;
}
