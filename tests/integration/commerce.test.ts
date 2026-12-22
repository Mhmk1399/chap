import {
  advanceProduction,
  parseProduction,
  productionSnapshot,
} from "../../lib/production";
import { activeTurns } from "../../lib/journey-notifications";
import { User, Role } from "../../models/user";
import { journeyInput, journeyDownload } from "../../lib/journey-files";
import { Artworks } from "../../models/artwork";
import { Products } from "../../models/product";
import { parseSteps, completeStep, snapshots } from "../../lib/journey-store";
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
  const sms: { mobiles: string[]; messageText: string; lineNumber: number }[] =
    [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      if (url === "https://api.sms.ir/v1/send/bulk") {
        sms.push(JSON.parse(String(options.body)));
        return Response.json({ status: 1 });
      }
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

  const steps = parseSteps([
    {
      title: "متن چاپ",
      actor: "customer",
      fields: [{ kind: "text", label: "متن", required: true }],
    },
    { title: "بررسی متن", actor: "admin", fields: [] },
  ]);
  await Products.create({
    slug: "card",
    title: "کارت",
    description: "نمونه",
    category: "cards",
    steps,
    variants: [{ sku: "a", options: {}, price: 12000, days: 2 }],
  });
  const lineItems = [...items, { ...items[0], sku: "b" }];
  const journeys = await snapshots(lineItems);
  assert.equal(journeys.length, 2);
  const orderNo = "CH-TEST-JOURNEY";
  const basket = await Cart.create({ owner, items: lineItems });
  await submitCart(basket, lineItems, {
    ...claim,
    number: orderNo,
    journeys,
    total: 24000,
  });
  await Products.updateOne({ slug: "card" }, { $set: { steps: [] } });
  const customer = { actor: "customer" as const, owner };
  const manager = { actor: "admin" as const };
  const body = { number: orderNo, sku: "a", index: 0, answers: ["چاپ نمونه"] };
  async function reviewBody(number: string, index: number, round = 0) {
    const journey = (await orderHistory(owner)).find(
      (o) => o.number === number,
    )!.journeys![0];
    const step = journey.steps[index];
    assert.ok(step.submittedAt && !step.completedAt);
    return {
      number,
      index,
      sku: journey.sku,
      round,
      submittedAt: step.submittedAt,
      decision: "approve",
    };
  }
  const next = { ...body, index: 1, answers: [] };
  await assert.rejects(completeStep(body, { ...customer, owner: "other" }));
  await assert.rejects(completeStep(body, manager));
  await assert.rejects(completeStep(next, manager));
  await assert.rejects(completeStep({ ...body, answers: [""] }, customer));
  const results = await Promise.allSettled([
    completeStep(body, customer),
    completeStep(body, customer),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(completeStep(next, customer));
  await assert.rejects(completeStep(next, manager));
  const pendingApproval = await reviewBody(orderNo, 0);
  await assert.rejects(completeStep(pendingApproval, customer));
  await assert.rejects(
    completeStep({ ...pendingApproval, answers: ["changed"] }, manager),
  );
  await assert.rejects(
    completeStep(
      { ...pendingApproval, decision: "reject", reason: " " },
      manager,
    ),
  );
  await completeStep(
    { ...pendingApproval, decision: "reject", reason: "اصلاح متن" },
    manager,
  );
  await completeStep({ ...body, round: 1 }, customer);
  await assert.rejects(completeStep(pendingApproval, manager));
  await completeStep(await reviewBody(orderNo, 0, 1), manager);
  await completeStep({ ...next, round: 1 }, manager);
  const saved = (await orderHistory(owner)).find(
    (o) => o.number === orderNo,
  )!.journeys!;
  assert.deepEqual(saved[0].steps[0].answers, body.answers);
  assert.ok(saved[0].steps[1].completedAt);
  assert.ok(!saved[1].steps[0].completedAt);
  assert.ok(await changeOrder(orderNo, 5, "cancelled"));
  await assert.rejects(completeStep({ ...body, sku: "b" }, customer));

  const fileOrder = "CH-FILE";
  const fileSteps = parseSteps(
    ["customer", "admin"].map((actor) => ({
      actor,
      customerApproval: actor === "admin",
      title: "ارسال فایل",
      fields: [
        { label: "طرح", kind: "file", required: true },
        { label: "پیوست", kind: "file", required: false },
      ],
    })),
  );
  const fileCart = await Cart.create({ owner, items });
  await submitCart(fileCart, items, {
    ...claim,
    number: fileOrder,
    journeys: [{ title: "کارت", sku: "a", steps: fileSteps }],
  });
  const payload = { number: fileOrder, sku: "a", index: 0, answers: ["", ""] };
  await assert.rejects(completeStep(payload, customer));
  await assert.rejects(
    completeStep({ ...payload, answers: ["fake", ""] }, customer),
  );
  await assert.rejects(
    completeStep(
      payload,
      customer,
      new Map([[0, new File(["bad"], "bad.png", { type: "image/png" })]]),
    ),
  );
  const uploadForm = new FormData();
  uploadForm.set("data", JSON.stringify(payload));
  uploadForm.set("0", new Blob([raw], { type: "image/png" }), "طرح.png");
  const { data: formData, uploads } = await journeyInput(
    new Request("http://localhost/api/journey", {
      method: "POST",
      headers: { "X-Journey-Form": "1" },
      body: uploadForm,
    }),
  );
  const before = await Artworks.countDocuments({ owner });
  const race = await Promise.allSettled([
    completeStep(formData, customer, uploads),
    completeStep(formData, customer, uploads),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await Artworks.countDocuments({ owner }), before + 1);
  await completeStep(await reviewBody(fileOrder, 0), manager);
  await completeStep(
    { ...payload, index: 1 },
    manager,
    new Map([[0, new File([bytes], "proof.pdf", { type: "application/pdf" })]]),
  );
  const reviewFile = await reviewBody(fileOrder, 1);
  await assert.rejects(completeStep(reviewFile, manager));
  assert.ok((await activeTurns(customer)).some((t) => t.number === fileOrder));
  await completeStep(
    { ...reviewFile, decision: "reject", reason: "ویرایش فایل" },
    customer,
  );
  await completeStep(
    { ...payload, index: 1, round: 1 },
    manager,
    new Map([[0, new File([bytes], "proof.pdf", { type: "application/pdf" })]]),
  );
  await assert.rejects(completeStep({ ...reviewFile, round: 1 }, customer));
  await completeStep(await reviewBody(fileOrder, 1, 1), customer);
  const stored = (await orderHistory(owner)).find(
    (o) => o.number === fileOrder,
  )!.journeys![0].steps;
  for (const [index, entry] of stored.entries()) {
    const attachment = entry.files![0];
    const request = new Request(
      "http://localhost/api/journey?number=" +
        fileOrder +
        "&file=" +
        attachment.id,
    );
    await assert.rejects(
      journeyDownload(request, { actor: "customer", owner: "wrong" }),
    );
    const viewer = index === 0 ? manager : customer;
    const result = await journeyDownload(request, viewer);
    assert.match(result.headers.get("content-disposition")!, /^attachment/);
    assert.deepEqual(
      Buffer.from(await result.arrayBuffer()),
      index === 0 ? raw : bytes,
    );
    const preview = await journeyDownload(
      new Request(request.url + "&preview=1"),
      viewer,
    );
    assert.match(preview.headers.get("content-disposition")!, /^inline/);
    assert.equal(
      preview.headers.get("content-type"),
      index === 0 ? "image/png" : "application/pdf",
    );
  }

  Object.assign(process.env, {
    SMSIR_API_KEY: "test-only",
    SMSIR_LINE_NUMBER: "300000000000",
  });
  await Role.collection.insertOne({
    key: "operator",
    permissions: { orders: "write" },
  });
  await User.collection.insertMany([
    { role: "superadmin", phone: "09111111111", active: true },
    {
      role: "admin",
      permissions: { orders: "read" },
      phone: "09222222222",
      active: true,
    },
    { role: "operator", phone: "09333333333", active: true },
    {
      role: "admin",
      permissions: { orders: "write" },
      phone: "09444444444",
      active: false,
    },
  ]);
  const proofNumber = "CH-REVIEW";
  const proofSteps = parseSteps([
    {
      title: "طرح",
      smsEnabled: true,
      smsText: "{order} {product} {step} {round}",
      actor: "admin",
      fields: [{ kind: "file", label: "طرح چاپ", required: true }],
    },
    {
      title: "تأیید طرح",
      actor: "customer",
      rejectTo: 0,
      fields: [],
      smsEnabled: true,
      smsText: "نوبت شما {step}",
      smsRequest: "بررسی {order} {step}",
      smsApproved: "تأیید {step} {round}",
      smsRejected: "رد {step} {reason}",
    },
    { title: "چاپ", actor: "admin", fields: [] },
  ]);
  await submitCart(await Cart.create({ owner, items }), items, {
    ...claim,
    number: proofNumber,
    journeys: [{ title: "کارت", sku: "a", steps: proofSteps }],
  });
  assert.equal(sms.length, 1);
  assert.deepEqual(sms[0].mobiles.sort(), ["09111111111", "09333333333"]);
  assert.equal(sms[0].messageText, "CH-REVIEW کارت طرح 1");
  assert.equal(sms[0].lineNumber, 300000000000);
  assert.ok((await activeTurns(manager)).some((t) => t.number === proofNumber));
  const proof = { number: proofNumber, sku: "a", index: 0, answers: [""] };
  const check = {
    number: proofNumber,
    sku: "a",
    index: 1,
    answers: [],
    decision: "approve",
  };
  const reject = { ...check, decision: "reject", reason: "رنگ را اصلاح کنید" };
  await completeStep(proof, manager, uploads);
  assert.deepEqual(sms[1].mobiles, [claim.customer.phone]);
  assert.equal(sms[1].messageText, "نوبت شما تأیید طرح");
  assert.ok(
    (await activeTurns(customer)).some((t) => t.number === proofNumber),
  );
  assert.deepEqual(await activeTurns({ ...customer, owner: "other" }), []);
  await assert.rejects(
    completeStep({ ...check, decision: undefined }, customer),
  );
  await assert.rejects(completeStep({ ...reject, reason: " " }, customer));
  await assert.rejects(completeStep(reject, manager));
  await completeStep(reject, customer);
  assert.equal(sms.length, 3);
  assert.equal(sms[2].messageText, "رد تأیید طرح رنگ را اصلاح کنید");
  assert.deepEqual(sms[2].mobiles.sort(), sms[0].mobiles);
  assert.ok(
    (await activeTurns(manager)).find((t) => t.number === proofNumber)
      ?.returned,
  );
  const getProof = async () =>
    (await orderHistory(owner)).find((o) => o.number === proofNumber)!
      .journeys![0];
  const returned = await getProof();
  assert.equal(returned.history![0].reason, reject.reason);
  assert.equal(returned.steps[0].completedAt, undefined);
  assert.equal(returned.steps[0].files, undefined);
  const oldId = returned.history![0].entries[0].files![0].id;
  const oldReq = new Request(
    "http://localhost/api/journey?number=" + proofNumber + "&file=" + oldId,
  );
  assert.deepEqual(
    Buffer.from(await (await journeyDownload(oldReq, customer)).arrayBuffer()),
    raw,
  );
  await assert.rejects(
    journeyDownload(oldReq, { actor: "customer", owner: "other" }),
  );
  await assert.rejects(completeStep({ ...proof, round: 1 }, manager));
  await completeStep({ ...proof, round: 1 }, manager, uploads);
  assert.notEqual((await getProof()).steps[0].files![0].id, oldId);
  await assert.rejects(completeStep(check, customer));
  await completeStep({ ...reject, round: 1 }, customer);
  await completeStep({ ...proof, round: 2 }, manager, uploads);
  await completeStep({ ...check, round: 2 }, customer);
  assert.equal(sms.length, 7);
  assert.deepEqual(sms[6].mobiles.sort(), sms[0].mobiles);
  assert.equal(sms[6].messageText, "بررسی CH-REVIEW تأیید طرح");
  await completeStep(await reviewBody(proofNumber, 1, 2), manager);
  assert.equal(sms.length, 8);
  assert.equal(sms[7].messageText, "تأیید تأیید طرح 3");
  assert.deepEqual(sms[7].mobiles, [claim.customer.phone]);
  assert.ok(!("smsApproved" in (await getProof()).steps[1]));
  assert.equal((await getProof()).history?.length, 2);
  assert.equal(
    (await getProof()).steps.findIndex((s) => !s.completedAt),
    2,
  );

  assert.throws(() => parseProduction([{ title: " ", description: "" }]));
  const plan = parseProduction([
    { title: "چاپ", description: "بررسی رنگ" },
    { title: "برش", description: "کنترل ابعاد" },
  ]);
  await Products.updateOne(
    { slug: "card" },
    { $set: { productionSteps: plan } },
  );
  const production = await productionSnapshot(lineItems);
  assert.equal(production.length, 2);
  const workNumber = "CH-PRODUCTION";
  await submitCart(await Cart.create({ owner, items: lineItems }), lineItems, {
    ...claim,
    number: workNumber,
    production,
    total: 24000,
  });
  await Products.updateOne({ slug: "card" }, { $set: { productionSteps: [] } });
  const work = { number: workNumber, sku: "a", index: 0, note: "تست رنگ" };
  await assert.rejects(advanceProduction({ ...work, index: 1 }, "مدیر"));
  const concurrent = await Promise.allSettled([
    advanceProduction(work, "مدیر"),
    advanceProduction(work, "مدیر"),
  ]);
  assert.equal(concurrent.filter((x) => x.status === "fulfilled").length, 1);
  const progress = (await orderHistory(owner)).find(
    (o) => o.number === workNumber,
  )?.productionProgress;
  assert.deepEqual(progress?.[0], {
    sku: "a",
    steps: [
      { title: "چاپ", done: true },
      { title: "برش", done: false },
    ],
  });
  assert.equal(progress?.[1].steps[0].done, false);
  await advanceProduction({ ...work, index: 1, note: "" }, "مدیر");
  const storedJobs = (await Order.findOne({ number: workNumber }).lean())!
    .production!;
  assert.equal(storedJobs[0].steps[0].description, "بررسی رنگ");
  assert.equal(storedJobs[0].steps[0].note, work.note);
  assert.ok(storedJobs[0].steps.every((s) => s.completedAt));
  assert.ok(!storedJobs[1].steps[0].completedAt);
  assert.ok(await changeOrder(workNumber, 2, "cancelled"));
  await assert.rejects(advanceProduction({ ...work, sku: "b" }, "مدیر"));
});
