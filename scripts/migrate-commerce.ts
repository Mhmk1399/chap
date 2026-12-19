import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import { connect } from "../lib/db";
import { Cart } from "../models/cart";
import { Order } from "../models/order";
import { Payment } from "../models/payment";
import { Shipment } from "../models/shipment";
import { shippingStatus } from "../lib/orders";

export async function migrateCommerce() {
  await Promise.all([
    Cart.init(),
    Order.init(),
    Payment.init(),
    Shipment.init(),
  ]);
  const db = mongoose.connection;
  const source = db.collection("purchases");
  const marks = db.collection("commerce_migrations");
  const counts = { carts: 0, orders: 0, payments: 0, shipments: 0, skipped: 0 };
  for await (const old of source.find({})) {
    const {
      _id,
      owner,
      revision = 0,
      items,
      createdAt,
      updatedAt,
      status,
      authority,
      requestedAt,
      paidRef,
      paidAt,
      tracking,
      number,
      submittedAt,
      customer,
      address,
      filesConfirmedAt,
      total,
      review,
    } = old;
    if (await marks.findOne({ _id })) {
      counts.skipped++;
      continue;
    }
    const base = { _id, owner, revision, items, createdAt, updatedAt };
    if (status === "cart") {
      if (!(await Order.exists({ _id, owner }))) {
        const existing = await Cart.findById(_id).lean();
        if (existing && existing.owner !== owner)
          throw new Error("Cart identity conflict");
        if (!existing) {
          await Cart.create(base);
          counts.carts++;
        }
      }
    } else {
      const parcel =
        !!tracking || status === "shipped" || status === "delivered";
      const existing = await Order.findById(_id).lean();
      if (existing && (existing.owner !== owner || existing.number !== number))
        throw new Error("Order identity conflict");
      if (parcel && !(await Shipment.exists({ _id, order: _id }))) {
        await Shipment.create({
          _id,
          order: _id,
          tracking,
          status: shippingStatus(status),
          createdAt,
          updatedAt,
        });
        counts.shipments++;
      }
      if (!existing) {
        await Order.create({
          ...base,
          status,
          number,
          submittedAt,
          customer,
          address,
          filesConfirmedAt,
          total,
          review,
          shipment: parcel ? _id : undefined,
        });
        counts.orders++;
      }
      if (
        (authority || paidRef) &&
        !(await Payment.exists({ _id, order: _id }))
      ) {
        await Payment.create({
          _id,
          order: _id,
          amount: total,
          authority,
          paidRef,
          paidAt,
          requestedAt: requestedAt ?? submittedAt,
          status: paidRef ? "paid" : "pending",
          createdAt,
          updatedAt,
        });
        counts.payments++;
      }
    }
    await marks.insertOne({ _id, migratedAt: new Date() });
  }
  return counts;
}
if (process.argv[1]?.endsWith("migrate-commerce.ts")) {
  loadEnvConfig(process.cwd(), true);
  connect()
    .then(migrateCommerce)
    .then((counts) => console.log("Commerce migration", counts))
    .catch((e) => {
      console.error(
        "Migration stopped",
        e.name,
        e.code,
        Object.keys(e.errors ?? {}),
      );
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
