import { costBreakdown } from "../../lib/pricing";
import { paymentStage, customerJobs, paymentStep } from "../../lib/journey";
import { listings, priceCart, storeCartItem } from "../../lib/shop";
import { takeTask } from "../../lib/work";
import { mutate, overview } from "../../lib/admin";
import { owner as root } from "../../lib/access";
import { Categories } from "../../models/category";
import { stepComments } from "../../lib/step-comments";
import { mergePermissions, type Viewer } from "../../lib/admin-types";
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
import { testMongo } from "../test-mongo";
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
  await testMongo(t);
  const db = mongoose.connection;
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
  let hookCalls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      if (url === "https://ai.example.test/optimize") {
        hookCalls++;
        assert.ok((options.body as FormData).get("file") instanceof File);
        return new Response(new Uint8Array(raw), {
          status: hookCalls === 1 ? 502 : 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      if (url === "https://api.sms.ir/v1/send/bulk") {
        sms.push(JSON.parse(String(options.body)));
        return Response.json({ status: 1 });
      }
      assert.equal(JSON.parse(String(options.body)).amount, expectedRials);
      if (url.endsWith("request.json"))
        return Response.json({
          data: {
            code: 100,
            authority: ["A", "C", "D", "E"][requests++].repeat(36),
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
  const body = {
    note: " شرح کار ",
    number: orderNo,
    sku: "a",
    index: 0,
    answers: ["چاپ نمونه"],
  };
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
  await assert.rejects(
    completeStep({ ...body, note: "x".repeat(1001) }, customer),
  );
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
  await completeStep(
    { ...(await reviewBody(orderNo, 0, 1)), note: "تأیید شد" },
    manager,
  );
  await completeStep({ ...next, round: 1 }, manager);
  const saved = (await orderHistory(owner)).find(
    (o) => o.number === orderNo,
  )!.journeys!;
  assert.deepEqual(saved[0].steps[0].answers, body.answers);
  assert.equal(saved[0].steps[0].note, "شرح کار");
  assert.equal(saved[0].steps[0].reviewNote, "تأیید شد");
  assert.equal(saved[0].history?.[0].entries[0].note, "شرح کار");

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
  const agent: Viewer = {
    id: "press-1",
    name: "تولید",
    username: "press",
    role: "operator",
    owner: false,
    permissions: { ...mergePermissions([]), tasks: "write" },
  };
  const other: Viewer = {
    ...agent,
    id: "designer-1",
    name: "طراح",
    role: "design",
  };
  await Role.create({
    name: "طرح",
    key: "design",
    permissions: agent.permissions,
  });
  await Categories.create({ id: "cards", title: "کارت" });
  const product = await Products.findOne({ slug: "card" }).lean();
  assert.ok(product);
  const updated = {
    ...product,
    slug: "new-card",
    active: true,
    steps: [
      { title: "توضیح", actor: "customer", roleKey: "design", fields: [] },
      {
        title: "طرح",
        actor: "admin",
        roleKey: "design",
        customerApproval: true,
        fields: [],
      },
    ],
    productionSteps: plan.map((s, i) => ({
      ...s,
      roleKey: i ? "design" : "operator",
    })),
  };
  await mutate(
    { action: "saveProduct", originalSlug: "card", product: updated },
    root,
  );
  const changed = await Products.findOne({ slug: "new-card" }).lean();
  assert.equal(String(changed?._id), String(product._id));
  assert.equal(changed?.variants[0].sku, "a");
  assert.equal(await Products.exists({ slug: "card" }), null);
  const assignedItems = [{ ...items[0], slug: "new-card" }];
  const number2 = "CH-ASSIGNED";
  await submitCart(
    await Cart.create({ owner, items: assignedItems }),
    assignedItems,
    {
      ...claim,
      number: number2,
      production: await productionSnapshot(assignedItems),
      journeys: await snapshots(assignedItems),
    },
  );
  const assignedStep = { number: number2, sku: "a", index: 0 };
  const assigned = async (me: Viewer) =>
    (await overview(me)).tasks.filter((x) => x.number === number2);
  const start = { ...assignedStep, kind: "production", action: "start" };
  const productionViewer: Viewer = {
    ...agent,
    permissions: { ...agent.permissions, production: "read" },
  };
  async function assertLocked() {
    assert.ok(!(await assigned(agent)).some((t) => t.kind === "production"));
    assert.ok(
      !(await overview(productionViewer)).productionOrders.some(
        (o) => o.number === number2,
      ),
    );
    await assert.rejects(takeTask(start, agent), { status: 409 });
    await assert.rejects(advanceProduction(assignedStep, agent.name), {
      status: 409,
    });
    const { revision } = await Order.findOne({ number: number2 })
      .lean()
      .orFail();
    await assert.rejects(changeOrder(number2, revision, "printing"), {
      status: 409,
    });
  }
  await assertLocked();
  await completeStep(
    { ...assignedStep, answers: [] },
    { actor: "customer", owner },
  );
  await takeTask({ ...start, kind: "journey" }, other);
  const approval = (await assigned(other))[0];
  assert.equal(approval.kind, "journey");
  const approve = {
    ...assignedStep,
    decision: "approve",
    submittedAt: approval.job!.steps[0].submittedAt,
  };
  await assert.rejects(
    completeStep(approve, { actor: "admin", viewer: agent }),
    { status: 403 },
  );
  assert.equal(
    (await assigned({ ...agent, extraRoles: ["design"] })).length,
    1,
  );
  await completeStep(approve, { actor: "admin", viewer: other });

  const design = { ...assignedStep, index: 1 };
  for (const round of [0, 1]) {
    await takeTask({ ...start, index: 1, kind: "journey" }, other);
    await completeStep(
      { ...design, round, answers: [] },
      { actor: "admin", viewer: other },
    );
    await assertLocked();
    const submittedAt = (
      await Order.findOne({ number: number2 }).lean().orFail()
    ).journeys![0].steps[1].submittedAt;
    await completeStep(
      {
        ...design,
        round,
        submittedAt,
        decision: round ? "approve" : "reject",
        reason: round ? "" : "اصلاح طرح",
      },
      customer,
    );
    if (!round) await assertLocked();
  }
  assert.ok(
    (await overview(productionViewer)).productionOrders.some(
      (o) => o.number === number2,
    ),
  );
  assert.deepEqual(
    (await assigned(agent)).map((t) => t.kind),
    ["production"],
  );
  const outsider = { ...other, permissions: mergePermissions([]) };
  assert.equal((await assigned(outsider)).length, 1);
  assert.equal((await assigned(outsider))[0].writable, false);

  await assert.rejects(takeTask(start, other), { status: 403 });
  await assert.rejects(advanceProduction(assignedStep, agent.name, agent), {
    status: 409,
  });
  const coworker = { ...agent, name: "همکار", id: "press-2" };
  const claimResults = await Promise.allSettled([
    takeTask(start, agent),
    takeTask(start, coworker),
  ]);
  assert.equal(claimResults.filter((r) => r.status === "fulfilled").length, 1);
  const winner = claimResults[0].status === "fulfilled" ? agent : coworker;
  const loser = winner === agent ? coworker : agent;
  const shared = (await assigned(outsider))[0];
  assert.equal(shared.claim?.name, winner.name);
  assert.equal(shared.job, undefined);
  await assert.rejects(advanceProduction(assignedStep, loser.name, loser), {
    status: 409,
  });
  const release = {
    ...start,
    action: "release",
    startedAt: shared.claim?.startedAt,
  };
  await assert.rejects(takeTask(release, loser), { status: 403 });
  await takeTask(release, winner);
  await takeTask(start, agent);
  await assert.rejects(takeTask(start, coworker), { status: 409 });
  assert.equal((await overview(agent)).orders.length, 0);
  await assert.rejects(advanceProduction(assignedStep, other.name, other), {
    status: 403,
  });
  const thread = { ...assignedStep, kind: "production" };
  await stepComments({ ...thread, text: "توضیح مشتری" }, { owner });
  await assert.rejects(stepComments(thread, { owner: "different" }), {
    status: 404,
  });
  await assert.rejects(stepComments(thread, { me: other }), { status: 403 });
  await stepComments({ ...thread, text: "پاسخ تیم" }, { me: agent });
  assert.equal((await stepComments(thread, { owner })).messages.length, 2);
  assert.equal(
    (await stepComments({ ...thread, kind: "journey" }, { owner })).messages
      .length,
    0,
  );
  await advanceProduction(assignedStep, agent.name, agent);
  const followingTask = (await assigned(agent))[0];
  assert.equal(followingTask.claim, undefined);
  assert.equal(followingTask.writable, false);
  await assert.rejects(takeTask({ ...start, index: 1 }, agent), {
    status: 403,
  });
  assert.deepEqual(
    (await assigned(other)).map((t) => t.index),
    [1],
  );
  await takeTask({ ...start, index: 1 }, other);
  assert.equal((await assigned(agent))[0].claim?.name, other.name);
  await advanceProduction({ ...assignedStep, index: 1 }, other.name, other);
  assert.equal((await assigned(agent)).length, 0);
  assert.deepEqual(
    (
      await Order.findOne({ number: number2 }).lean()
    )?.production?.[0].steps.map((s) => s.by),
    [agent.name, other.name],
  );
  await assert.rejects(
    mutate({ action: "deleteRole", key: "design", revision: 0 }, root),
    { status: 409 },
  );

  {
    const value = "100 تا 500 عدد";
    await mutate(
      {
        action: "saveProduct",
        product: {
          slug: "fees-card",
          title: "کارت پوشش",
          category: "cards",
          description: "نمونه",
          active: true,
          printRuns: { name: "تیراژ", position: 0, values: [value] },
          fields: [
            { name: "روکش", values: ["مات"], display: "buttons", hint: "" },
            { name: "قالب", values: ["گرد"], display: "buttons", hint: "" },
          ],
          variants: [
            {
              sku: "",
              runValue: value,
              options: { روکش: "مات", قالب: "گرد" },
              price: 1,
              days: 2,
            },
          ],
          pricing: {
            base: 0,
            runField: "تیراژ",
            rules: [{ field: "روکش", value: "مات", kind: "unit", amount: 300 }],
            runs: [
              {
                value,
                base: 1000,
                rules: [
                  { field: "قالب", value: "گرد", kind: "order", amount: 25001 },
                ],
              },
            ],
          },
        },
      },
      root,
    );
    const product = (await listings(true)).find((p) => p.slug === "fees-card")!;
    const row = product.variants[0];
    assert.equal(row.flatFee, 25001);
    const detail = costBreakdown(product, row, 300, 415001)!;
    assert.equal(detail.base, 300000);
    assert.deepEqual(
      detail.charges.map((r) => r.delta),
      [90000, 25001],
    );
    assert.equal(product.pricing, undefined);

    assert.equal(priceCart([product], [row.sku], [300]).total, 415001);
  }
  const band = "1000 تا 1500 عدد";
  await mutate(
    {
      action: "saveProduct",
      product: {
        slug: "bulk",
        title: "کارت بازه‌ای",
        category: "cards",
        description: "نمونه",
        active: true,
        printRuns: { name: "تیراژ", position: 0, values: [band] },
        fields: [],
        variants: [{ sku: "", runValue: band, options: {}, price: 1, days: 2 }],
        pricing: {
          base: 0,
          runField: "تیراژ",
          rules: [],
          runs: [{ value: band, base: 10000, rules: [] }],
        },
      },
    },
    root,
  );
  const published = (await listings()).find((p) => p.slug === "bulk")!;
  assert.equal(published.variants.length, 1);
  assert.equal(published.variants[0].price, 10000000);
  assert.equal(published.runPrices?.[0].base, 10000);
  const cartFor = (q: number) =>
    priceCart([published], [published.variants[0].sku], [q]).items[0];
  const initialLine = cartFor(1000);
  await storeCartItem(owner, { ...initialLine, files: items[0].files });
  await storeCartItem(owner, cartFor(1200));
  const bulkDraft = await Cart.findOne({ owner }).lean().orFail();
  assert.equal(bulkDraft.items.length, 1);
  assert.equal(bulkDraft.items[0].files?.[0].id, "file");
  assert.equal(bulkDraft.items[0].quantity, 1200);
  assert.equal(bulkDraft.items[0].options["تیراژ"], "1200 عدد");
  const bulkCheck = priceCart(
    await listings(),
    bulkDraft.items.map((i) => i.sku),
    bulkDraft.items.map((i) => i.quantity),
  );
  assert.equal(bulkCheck.total, 12000000);
  await submitCart(bulkDraft, bulkDraft.items, {
    ...claim,
    number: "CH-BULK",
    total: bulkCheck.total,
  });
  const bulkOrder = await Order.findOne({ number: "CH-BULK" }).lean().orFail();
  assert.equal(bulkOrder.items[0].quantity, 1200);
  assert.equal(bulkOrder.items[0].price, 12000000);
  const payNumber = "CH-000000000099";
  expectedRials = 240000;
  verified = false;
  const payAction = {
    action: "payment",
    actor: "admin",
    fields: [{}],
    completedAt: "forged",
  };
  const prepare = { actor: "admin", title: "بررسی", fields: [] };
  const workflow = parseSteps([
    prepare,
    payAction,
    { ...prepare, title: "تأیید نهایی", rejectTo: 0 },
  ]);
  assert.deepEqual(workflow[1], paymentStep());
  assert.throws(() => parseSteps([payAction, payAction]));
  assert.throws(() => parseSteps([payAction, { ...prepare, rejectTo: 0 }]));
  await Products.updateOne({ slug: "new-card" }, { $set: { steps: workflow } });
  const paymentJobs = await snapshots(assignedItems);
  assert.equal(paymentJobs[0].steps[1].action, "payment");
  paymentJobs.push({
    sku: "b",
    title: "قلم دوم",
    steps: [paymentStep(), workflow[0]],
  });
  const payingCart = await Cart.create({ owner, items: lineItems });
  await submitCart(payingCart, lineItems, {
    ...claim,
    number: payNumber,
    delivery: quote.delivery,
    total: 24000,
    journeys: paymentJobs,
  });
  const paymentOrder = () =>
    Order.findOne({ number: payNumber }).lean().orFail();
  const taskData = { number: payNumber, sku: "a", answers: [] };
  assert.equal(paymentStage((await paymentOrder()).journeys), "waiting");
  assert.equal(customerJobs((await paymentOrder()).journeys).length, 0);
  await assert.rejects(beginForOwner(owner, payNumber), { status: 409 });
  await completeStep({ ...taskData, index: 0 }, manager);
  const due = await paymentOrder();
  assert.equal(paymentStage(due.journeys), "ready");
  assert.equal(customerJobs(due.journeys).length, 1);
  await assert.rejects(completeStep({ ...taskData, index: 1 }, customer), {
    status: 403,
  });
  await assert.rejects(completeStep({ ...taskData, index: 1 }, manager), {
    status: 403,
  });
  await beginForOwner(owner, payNumber);
  const token = "E".repeat(36);
  assert.equal(await verifyPayment(token), false);
  assert.equal(paymentStage((await paymentOrder()).journeys), "ready");
  verified = true;
  assert.equal(await verifyPayment(token), true);
  assert.equal(await verifyPayment(token), true);
  const settled = await paymentOrder();
  assert.equal(settled.revision, due.revision + 1);
  assert.equal(paymentStage(settled.journeys), "paid");
  assert.equal(
    settled.journeys![0].steps[1].completedAt,
    settled.journeys![1].steps[0].completedAt,
  );
  await assert.rejects(beginForOwner(owner, payNumber), { status: 409 });
  await completeStep(
    {
      number: payNumber,
      sku: "a",
      index: 2,
      decision: "reject",
      reason: "اصلاح",
    },
    manager,
  );
  assert.ok((await paymentOrder()).journeys![0].steps[1].completedAt);
  await completeStep({ ...taskData, index: 0, round: 1 }, manager);
  assert.equal(
    (await paymentOrder()).journeys![0].steps.findIndex((s) => !s.completedAt),
    2,
  );
  assert.equal(await Payment.countDocuments({ order: settled._id }), 1);
  process.env.ARTWORK_AI_HOOK_URL = "https://ai.example.test/optimize";
  const art = {
    action: "artwork",
    artwork: {
      productionRole: "press",
      designRole: "studio",
      aiFee: 1200,
      designFee: 3400,
    },
  };
  assert.throws(() => parseSteps([payAction, art]));
  for (const [i, choice] of ["ready", "design", "ai"].entries()) {
    const number = "CH-00000000012" + i;
    const steps = parseSteps([art, payAction]);
    await submitCart(await Cart.create({ owner, items }), items, {
      ...claim,
      number,
      total: 24000,
      journeys: [{ sku: "a", title: "کارت", steps }],
    });
    const load = () => Order.findOne({ number }).lean().orFail();
    const start = await load();
    const file = new File([new Uint8Array(raw)], "proof.png", {
      type: "image/png",
    });
    const task = { number, sku: "a", index: 0 };
    if (choice === "ready") {
      await completeStep(
        { ...task, choice: "ai" },
        customer,
        new Map([[0, file]]),
      );
      const first = (await load()).journeys![0].steps[0];
      await completeStep(
        {
          ...task,
          submittedAt: first.submittedAt,
          decision: "reject",
          reason: "اصلاح",
        },
        manager,
      );
      assert.equal((await load()).journeys![0].steps[0].choice, undefined);
      Object.assign(task, { round: 1 });
    }

    await completeStep(
      { ...task, choice, brief: "طرح" },
      customer,
      choice === "design" ? undefined : new Map([[0, file]]),
    );
    const submitted = (await load()).journeys![0].steps[0];
    assert.equal(submitted.roleKey, choice === "design" ? "studio" : "press");
    assert.equal(hookCalls, 0);
    const approve = {
      ...task,
      submittedAt: submitted.submittedAt,
      decision: "approve",
    };
    if (choice !== "ready") {
      await assert.rejects(completeStep(approve, manager));
      assert.equal((await load()).total, start.total);
    }
    await completeStep(
      approve,
      manager,
      choice === "design" ? new Map([[1, file]]) : undefined,
    );
    const done = await load();
    assert.equal(done.total, start.total + [0, 3400, 1200][i]);
    assert.equal(
      done.items[0].price,
      start.items[0].price + [0, 3400, 1200][i],
    );
    assert.equal(done.items[0].serviceFee ?? 0, [0, 3400, 1200][i]);

    assert.equal(paymentStage(done.journeys), "ready");
    assert.equal(
      done.journeys![0].steps[0].files?.some((f) => f.field === 1),
      choice !== "ready",
    );
    await assert.rejects(completeStep(approve, manager));
  }
  assert.equal(hookCalls, 2);
});
