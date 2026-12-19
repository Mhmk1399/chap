import { Heroes } from "../../models/hero";
import { readPoster } from "../../lib/hero-store";
import { readHero, saveHero } from "../../lib/hero-store";
import { saveSeller } from "../../lib/seller";
import { PDFDocument } from "pdf-lib";
import { issue, downloadInvoice } from "../../lib/invoices";
import { parseBilling } from "../../lib/billing";
import {
  shippingConfig,
  saveShipping,
  checkoutOptions,
  quoteDelivery,
} from "../../lib/checkout";
import {
  checkPayment,
  listPayments,
  listShipments,
  updateShipment,
} from "../../lib/admin-commerce";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { loadEnvConfig } from "@next/env";
import { Cart } from "../../models/cart";
import { Order } from "../../models/order";
import { Payment } from "../../models/payment";
import { Shipment } from "../../models/shipment";
import {
  changeOrder,
  orderHistory,
  submitCart,
  recoverCheckout,
} from "../../lib/orders";
import { beginForOwner, verifyPayment } from "../../lib/payment";
import { migrateCommerce } from "../../scripts/migrate-commerce";

test("standalone MongoDB commerce lifecycle", async (t) => {
  loadEnvConfig(process.cwd(), true);
  const dbName = "chap_test_" + randomUUID().replaceAll("-", "");
  await mongoose.connect(process.env.MONGODB_URI!, { dbName });
  const db = mongoose.connection;
  assert.equal(db.name, dbName);
  t.after(async () => {
    try {
      if (db.name === dbName) await db.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  const owner = "customer:test";
  const items = [
    {
      title: "card",
      slug: "card",
      sku: "a",
      options: { finish: "matte" },
      price: 12000,
      days: 2,
      files: [
        { id: "file", name: "front.pdf", size: 100, side: "front" as const },
      ],
    },
  ];
  const claim = {
    customer: { name: "test", phone: "09000000000" },
    number: "CH-ABCDEF123456",
    total: 12000,
    submittedAt: new Date(),
  };
  const legacy = db.collection("purchases");
  const oldOrder = await legacy.insertOne({
    owner,
    items,
    ...claim,
    status: "shipped",
    paidRef: "100",
    tracking: "legacy",
    authority: "B".repeat(36),
  });
  const oldCart = await legacy.insertOne({
    owner,
    items,
    revision: 1,
    status: "cart",
  });
  assert.deepEqual(await migrateCommerce(), {
    carts: 1,
    orders: 1,
    payments: 1,
    shipments: 1,
    skipped: 0,
  });
  const history = await orderHistory(owner);
  assert.equal(history[0].tracking, "legacy");
  assert.equal(history[0].paidRef, "100");
  assert.equal(history[0].items[0].files?.[0].id, "file");
  assert.ok(await Payment.exists({ order: oldOrder.insertedId }));
  const draft = await Cart.findById(oldCart.insertedId).lean().orFail();
  const number = "CH-000000000001";
  const attempts = await Promise.allSettled(
    [1, 2].map(() => submitCart(draft, items, { ...claim, number })),
  );
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await Order.countDocuments({ number }), 1);
  assert.equal(await Cart.countDocuments(), 0);
  assert.equal((await migrateCommerce()).skipped, 2);
  assert.equal(await Cart.countDocuments(), 0);
  await Cart.create({
    owner,
    items,
    checkout: { ...claim, number: "CH-000000000002" },
  });
  await recoverCheckout(owner);
  await recoverCheckout(owner);
  assert.equal(await Order.countDocuments(), 3);
  assert.equal(await Cart.countDocuments(), 0);
  assert.equal(await changeOrder(number, 0, "confirmed"), true);
  assert.equal(await changeOrder(number, 0, "cancelled"), false);
  Object.assign(process.env, {
    APP_URL: "https://example.test",
    ZARINPAL_MERCHANT_ID: randomUUID(),
  });
  let expectedRials = 120000;
  let verified = false,
    requests = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(JSON.parse(String(options.body)).amount, expectedRials);
      if (url.endsWith("request.json"))
        return Response.json({
          data: {
            code: 100,
            authority: ["A", "C", "D"][requests++].repeat(36),
          },
        });
      return verified
        ? Response.json({ data: { code: 100, ref_id: 789 } })
        : Response.json({ errors: { code: -51 } }, { status: 400 });
    },
  );
  await assert.rejects(beginForOwner("customer:other", number));
  const first = await beginForOwner(owner, number);
  assert.deepEqual(await beginForOwner(owner, number), first);
  await Payment.updateOne(
    { order: draft._id },
    { $set: { requestedAt: new Date(0) } },
  );
  const second = await beginForOwner(owner, number);
  assert.notEqual(first.url, second.url);
  assert.equal(await Payment.countDocuments({ order: draft._id }), 2);
  const attempt = (await listPayments()).find(
    (p) => p.number === number && p.status === "pending",
  )!;
  await assert.rejects(checkPayment(attempt.id));
  verified = true;
  await checkPayment(attempt.id);
  assert.ok(
    (await listPayments()).some(
      (p) => p.id === attempt.id && p.paidRef === "789",
    ),
  );
  assert.equal(await verifyPayment("C".repeat(36)), true);
  assert.equal(await verifyPayment("C".repeat(36)), true);
  await assert.rejects(beginForOwner(owner, number));
  assert.equal(await changeOrder(number, 1, "ready", "ok"), true);
  assert.ok(
    (await listShipments()).some(
      (s) => s.number === number && s.status === "ready",
    ),
  );
  await assert.rejects(updateShipment(number, 2, "delivered", "track"));
  await updateShipment(number, 2, "shipped", "track");
  await assert.rejects(updateShipment(number, 2, "shipped", "duplicate"));
  await updateShipment(number, 3, "delivered", "track");
  assert.ok(
    (await listShipments()).some(
      (s) => s.number === number && s.deliveredAt && s.shippedAt,
    ),
  );
  const order = (await orderHistory(owner)).find((o) => o.number === number)!;
  assert.ok("payments" in order && order.payments);
  assert.deepEqual(
    order.payments.map((p) => p.status),
    ["paid", "expired"],
  );
  assert.ok(order.shippedAt && order.deliveredAt);
  assert.ok(
    order.payments.every((p) => !("authority" in p) && !("order" in p)),
  );
  assert.equal((await orderHistory("")).length, 0);
  assert.equal(order.tracking, "track");
  assert.equal(order.paidRef, "789");
  assert.equal(order.status, "delivered");
  assert.equal((await orderHistory("customer:other")).length, 0);
  assert.equal(await Shipment.countDocuments({ order: draft._id }), 2);
  const original = await shippingConfig();
  const express = {
    id: "express",
    method: "post",
    title: "پست ویژه",
    fee: 3000,
    days: 2,
    active: true,
  };
  await saveShipping(original.revision, [
    express,
    { ...original.methods[0], active: false },
  ]);
  await assert.rejects(saveShipping(original.revision, [express]));
  const live = (await checkoutOptions()).methods;
  assert.equal(live.length, 1);
  assert.throws(() => quoteDelivery("post", 12000, live));
  const quote = quoteDelivery("express", 12000, live);
  const newNumber = "CH-000000000033";
  const fresh = await Cart.create({ owner, items });
  await submitCart(fresh, items, {
    ...claim,
    number: newNumber,
    billing: parseBilling(
      {
        kind: "company",
        name: "شرکت تست",
        official: true,
        nationalId: "۱۲۳۴۵۶۷۸۹۰۱",
        postalCode: "1234567890",
        address: "نشانی آزمایشی",
      },
      "test",
    ),
    ...quote,
    address: {
      city: "تهران",
      street: "آزمایش",
      title: "خانه",
      postalCode: "1234567890",
    },
  });
  await saveShipping(original.revision + 1, original.methods);
  expectedRials = 150000;
  assert.equal((await Order.findOne({ number: newNumber }))?.status, "pending");
  await assert.rejects(beginForOwner("customer:other", newNumber));
  await beginForOwner(owner, newNumber);
  const seller = {
    revision: 0,
    name: "شرکت نمونه",
    nationalId: "۰۱۲۳۴۵۶۷۸۹۰",
    phone: "02112345678",
    address: "نشانی فروشنده",
    postalCode: "1234567890",
    logo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAAAoCAIAAADmAupWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAdElEQVRoge3XgQ3AUAhCwRu9o3eHpg3J70scQEEBcf2szDtoYDGsldYNS7Sk0rIle58seChpKVoqS+t50Ldk7xnZktchMIc8hn0KgTnkMSyGtdK6YYmWVFq25Pwy76CBxbBWWjcs0ZJKy5bsfbLgoaTlOQQ3ystAWwraY/kAAAAASUVORK5CYII=",
  };
  const raw = Buffer.from(seller.logo.split(",")[1], "base64");
  await Heroes.create({
    _id: "home",
    revision: 1,
    poster: raw,
    href: "#catalog",
    alt: "قبلی",
    image: true,
  });
  const legacyPoster = (await readHero()).slides[0];
  assert.equal(legacyPoster.buttonHref, "#catalog");
  assert.deepEqual(await readPoster(legacyPoster.id), raw);
  const poster = new FormData();
  poster.set("revision", "1");
  poster.set("file0", new Blob([raw]), "poster.png");
  poster.set("file2", new Blob([raw]), "second.png");
  poster.set(
    "slides",
    JSON.stringify([
      {
        id: "",
        href: "/product/card",
        alt: "جدید",
        title: "عنوان",
        description: "متن",
        buttonText: "خرید",
        buttonHref: "/cart",
      },
      legacyPoster,
      { id: "", href: "https://example.com", alt: "سوم" },
    ]),
  );
  const hero = await saveHero(poster);
  assert.deepEqual(await readHero(), hero);
  assert.deepEqual(await readPoster(legacyPoster.id), raw);
  await assert.rejects(saveHero(poster));
  const [added, , third] = hero.slides;
  const photo = await readPoster(added.id);
  assert.equal(photo?.toString("ascii", 8, 12), "WEBP");
  const reorder = new FormData();
  reorder.set("revision", "2");
  reorder.set(
    "slides",
    JSON.stringify([third, { ...added, href: "#catalog" }]),
  );
  const invalid = new FormData();
  invalid.set("revision", "2");
  invalid.set(
    "slides",
    JSON.stringify([{ ...added, buttonHref: "javascript:alert(1)" }]),
  );
  await assert.rejects(saveHero(invalid));
  await saveHero(reorder);
  assert.deepEqual((await readHero()).slides[1], {
    ...added,
    href: "#catalog",
    title: "عنوان",
    description: "متن",
    buttonText: "خرید",
    buttonHref: "/cart",
  });
  assert.equal((await readHero()).slides[0].id, third.id);
  assert.deepEqual(await readPoster(added.id), photo);
  assert.equal(await readPoster(legacyPoster.id), undefined);
  reorder.set("revision", "3");
  reorder.set("slides", "[]");
  assert.deepEqual((await saveHero(reorder)).slides, []);
  assert.equal(await readPoster(added.id), undefined);
  await assert.rejects(issue(newNumber));
  await saveSeller(seller);
  await assert.rejects(saveSeller(seller));
  await assert.rejects(issue(number));
  assert.equal(await verifyPayment("D".repeat(36)), true);
  const bytes = Buffer.from(
    await (await downloadInvoice(newNumber, owner)).arrayBuffer(),
  );
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getAuthor(), seller.name);
  assert.equal(doc.getPageCount(), 1);
  await saveSeller({ ...seller, revision: 1, name: "ویرایش", logo: "" });
  await assert.rejects(issue(newNumber));
  await assert.rejects(downloadInvoice(newNumber, "customer:other"));
  assert.deepEqual(
    Buffer.from(await (await downloadInvoice(newNumber, owner)).arrayBuffer()),
    bytes,
  );
  assert.equal(
    (await Order.findOne({ number: newNumber }).lean())?.invoicePdf,
    undefined,
  );
  const receipt = (await orderHistory(owner)).find(
    (r) => r.number === newNumber,
  )!;
  assert.ok(receipt.invoiceIssuedAt);
  assert.equal(receipt.billing?.nationalId, "12345678901");
  assert.equal(receipt.delivery?.fee, 3000);
  assert.equal(receipt.delivery?.title, express.title);
  assert.equal(receipt.delivery?.days, 2);
  assert.equal(receipt.paidRef, "789");
  const pickup = "CH-000000000044";
  const pickupCart = await Cart.create({ owner, items });
  await submitCart(pickupCart, items, {
    ...claim,
    number: pickup,
    delivery: { method: "pickup", fee: 0 },
  });
  await changeOrder(pickup, 0, "ready");
  await updateShipment(pickup, 1, "delivered", "");
  assert.equal((await Order.findOne({ number: pickup }))?.status, "delivered");
});
