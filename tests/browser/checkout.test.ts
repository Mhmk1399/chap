import * as admin from "../../app/api/admin/route";
import * as journey from "../../app/api/journey/route";
import * as review from "../../app/api/admin/journey/route";
import * as production from "../../app/api/admin/production/route";
import * as tasks from "../../app/api/admin/tasks/route";
import * as alerts from "../../app/api/notifications/route";
import * as adminAlerts from "../../app/api/admin/notifications/route";
import { randomUUID } from "node:crypto";
import { signInCustomer, fulfillment, steps } from "./fulfillment";
import test from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { NextRequest, NextResponse } from "next/server";
import { chromium, type Route } from "playwright-core";
import { testMongo } from "../test-mongo";
import { storedFixture } from "../price-fixture";
import { forStorage } from "../../lib/product-runs";
import { Products } from "../../models/product";
import { Cart } from "../../models/cart";
import { Order } from "../../models/order";
import { Payment } from "../../models/payment";
import { Shipping } from "../../models/shipping";
import { paymentStep } from "../../lib/journey";
import * as products from "../../app/api/products/route";
import * as cart from "../../app/api/cart/route";
import * as orders from "../../app/api/orders/route";
import * as payment from "../../app/api/payment/route";
import * as callback from "../../app/api/payment/callback/route";
import * as account from "../../app/api/account/route";

const origin = "http://localhost:3000";
const handlers: Record<string, (req: Request) => Promise<Response>> = {
  "GET /api/admin": admin.GET,
  "POST /api/admin": admin.POST,
  "GET /api/journey": journey.GET,
  "POST /api/journey": journey.POST,
  "GET /api/admin/journey": review.GET,
  "POST /api/admin/journey": review.POST,
  "POST /api/admin/production": production.POST,
  "GET /api/admin/tasks": tasks.GET,
  "POST /api/admin/tasks": tasks.POST,
  "GET /api/notifications": alerts.GET,
  "GET /api/admin/notifications": adminAlerts.GET,
  "GET /api/products": products.GET,
  "GET /api/account": account.GET,
  "GET /api/cart": cart.GET,
  "POST /api/cart": cart.POST,
  "GET /api/orders": orders.GET,
  "POST /api/orders": orders.POST,
  "POST /api/payment": payment.POST,
  "GET /api/payment/callback": callback.GET,
};
// Route browser requests into the application's handlers in this test process.
// Adapt only the request cookie context and the simulated HTTPS return origin.
const cookies = new AsyncLocalStorage<{
  get: NextRequest["cookies"]["get"];
  set: NextResponse["cookies"]["set"];
}>();
async function dispatch(route: Route) {
  const req = route.request(),
    url = new URL(req.url());
  if (url.pathname === "/api/admin/session" || url.pathname === "/api/hero")
    return route.fulfill({ json: { management: false, slides: [] } });
  const handler = handlers[req.method() + " " + url.pathname];
  if (!handler)
    return route.fulfill({
      status: 404,
      json: { error: "Unexpected API " + url.pathname },
    });
  const bytes = req.postDataBuffer();
  const request = new NextRequest(url, {
    method: req.method(),
    headers: { ...(await req.allHeaders()), host: url.host },
    body: bytes ? new Uint8Array(bytes) : undefined,
  });
  const output = new NextResponse();
  const result = await cookies.run(
    {
      get: request.cookies.get.bind(request.cookies),
      set: output.cookies.set.bind(output.cookies),
    },
    () => handler(request),
  );
  const headers = new Headers(result.headers);
  const cookie = output.headers.get("set-cookie");
  if (cookie) headers.set("set-cookie", cookie);
  const location = headers.get("location");
  if (location) {
    const redirect = new URL(location);
    assert.equal(redirect.origin, process.env.APP_URL);
    headers.set("location", origin + redirect.pathname + redirect.search);
  }
  const body = Buffer.from(await result.arrayBuffer());
  if (
    result.status >= 400 &&
    !(
      result.status === 401 &&
      url.pathname === "/api/admin" &&
      req.method() === "GET"
    )
  )
    console.error(url.pathname, result.status, body.toString());
  await route.fulfill({
    status: result.status,
    headers: Object.fromEntries(headers),
    body,
  });
}

test(
  "checkout and fulfillment with isolated route handlers and MongoDB",
  { timeout: 240000 },
  async (t) => {
    await testMongo(t);
    process.env.APP_URL = "https://checkout.example.test";
    process.env.ZARINPAL_MERCHANT_ID = "a".repeat(36);
    t.mock.method(require("next/headers"), "cookies", async () =>
      cookies.getStore(),
    );
    await Products.create(forStorage(storedFixture()));
    await Shipping.create({
      _id: "checkout",
      revision: 0,
      methods: [
        {
          id: "pickup",
          title: "حضوری",
          method: "pickup",
          days: 0,
          fee: 0,
          active: true,
        },
        {
          id: "post",
          title: "ارسال آزمایشی",
          method: "post",
          days: 3,
          fee: 35000,
          active: true,
        },
      ],
    });
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      for (const scenario of ["direct", "retry", "fulfillment"])
        await t.test(
          scenario === "fulfillment"
            ? "customer upload, staff approval, production, shipping and delivery"
            : scenario === "retry"
              ? "mobile: cancellation, unverified return and payment retry"
              : "desktop: direct successful payment",
          async (s) => {
            const retry = scenario === "retry",
              full = scenario === "fulfillment";
            if (full) {
              process.env.ADMIN_PASSWORD = randomUUID();
              await Products.updateOne({ slug: "price-test" }, { $set: steps });
            }
            const width = retry ? 390 : 1440;
            if (retry)
              await Products.updateOne(
                { slug: "price-test" },
                { $set: { steps: [paymentStep()] } },
              );
            const ctx = await browser.newContext({
              baseURL: origin,
              viewport: { width, height: 930 },
              serviceWorkers: "block",
              reducedMotion: "reduce",
            });
            s.after(() => ctx.close());
            if (full) await signInCustomer(ctx, origin);
            const p = await ctx.newPage();
            p.setDefaultTimeout(10000);
            const errors: string[] = [];
            p.on("pageerror", (err) => errors.push(err.message));
            const authority = (full ? "C" : retry ? "B" : "A").repeat(36);
            const gateway = "https://www.zarinpal.com/pg/StartPay/" + authority;
            let verified = false,
              requests = 0,
              verifications = 0;
            const amounts: number[] = [];
            s.mock.method(
              globalThis,
              "fetch",
              async (url: string, init: RequestInit) => {
                const data = JSON.parse(String(init.body));
                amounts.push(data.amount);
                assert.equal(data.currency, "IRR");
                if (
                  url === "https://api.zarinpal.com/pg/v4/payment/request.json"
                ) {
                  requests++;
                  assert.equal(
                    data.callback_url,
                    process.env.APP_URL + "/api/payment/callback",
                  );
                  return Response.json({ data: { code: 100, authority } });
                }
                assert.equal(
                  url,
                  "https://api.zarinpal.com/pg/v4/payment/verify.json",
                );
                assert.equal(data.authority, authority);
                verifications++;
                return verified
                  ? Response.json({ data: { code: 100, ref_id: 123456 } })
                  : Response.json({ errors: { code: -51 } });
              },
            );
            const back =
              origin +
              "/api/payment/callback?Authority=" +
              authority +
              "&Status=";
            const intercept = (route: Route) => {
              const url = new URL(route.request().url());
              if (url.href === gateway)
                return route.fulfill({
                  contentType: "text/html; charset=utf-8",
                  body:
                    '<a href="' +
                    back +
                    'NOK">Cancel</a><a href="' +
                    back +
                    'OK">Pay</a>',
                });
              if (url.origin !== origin) return route.abort();
              if (url.pathname.startsWith("/api/")) return dispatch(route);
              return route.continue();
            };
            await ctx.route("**/*", intercept);
            const click = (name: RegExp) =>
              p.getByRole("button", { name }).first().click();
            const heading = (name: string) =>
              p.getByRole("heading", { name, exact: true }).first().waitFor();
            const before = await Order.countDocuments();
            await p.goto("/", {
              waitUntil: "domcontentloaded",
              timeout: 45000,
            });
            await p.locator('a[href="/product/price-test"]').first().click();
            await p
              .getByLabel("تعداد چاپ", { exact: true })
              .first()
              .fill("۳۰۰");
            await click(/^مات/);
            await p
              .getByText("۴۱۵٬۰۰۱ تومان", { exact: true })
              .first()
              .waitFor();
            await click(/افزودن به سبد خرید/);
            await heading("سبد خرید");
            await p.reload({ waitUntil: "domcontentloaded" });
            await heading("سبد خرید");
            assert.match(await p.locator("main").innerText(), /مات/);
            const basket = await Cart.findOne().lean().orFail();
            assert.equal(basket.items[0].price, 415001);
            assert.equal(basket.items[0].quantity, 300);
            await click(/ادامه خرید و انتخاب/);
            if (!full) {
              await p.getByLabel("نام و نام خانوادگی").fill("مشتری آزمایشی");
              await p.getByLabel("شماره موبایل").fill("09123456789");
            }
            await p.getByText("ارسال آزمایشی", { exact: true }).first().click();
            await p.getByLabel("شهر", { exact: true }).fill("تهران");
            await p.getByLabel("کد پستی").fill("۱۲۳۴۵۶۷۸۹۰");
            await p.getByLabel(/نشانی کامل/).fill("خیابان آزمایشی پلاک ۱۲");
            await click(/مشاهده پیش/);
            await heading("پیش‌فاکتور");
            assert.match(await p.locator("main").innerText(), /۴۵۰٬۰۰۱/);
            assert.equal(await Order.countDocuments(), before);
            assert.equal(requests, 0);
            if (retry || full) {
              await click(/ثبت سفارش و ادامه مراحل/);
              await heading("سفارش ثبت شد");
              assert.equal(requests, 0);
              await click(/^پرداخت ۴۵۰/);
            } else await click(/ثبت سفارش و پرداخت/);
            await p.waitForURL(gateway);
            const order = await Order.findById(basket._id).lean().orFail();
            assert.equal(order.items[0].options.روکش, "مات");
            assert.equal(order.address?.postalCode, "1234567890");
            assert.equal(order.delivery?.fee, 35000);
            assert.equal(order.total, 450001);
            assert.equal(await Cart.countDocuments({ owner: order.owner }), 0);
            const attempt = () =>
              Payment.findOne({ order: order._id }).lean().orFail();
            assert.equal((await attempt()).status, "pending");
            if (retry) {
              await p.getByText("Cancel").click();
              await heading("سفارش ثبت شد");
              assert.equal((await attempt()).status, "pending");
              assert.equal(verifications, 0);
              await click(/^پرداخت ۴۵۰/);
              await p.waitForURL(gateway);
              // A successful browser return alone cannot settle the payment.
              await p.getByText("Pay", { exact: true }).click();
              await heading("سفارش ثبت شد");
              assert.equal((await attempt()).status, "pending");
              assert.equal(
                (await Order.findById(order._id).lean())?.journeys?.[0].steps[0]
                  .completedAt,
                undefined,
              );
              assert.equal(verifications, 2);
              await click(/^پرداخت ۴۵۰/);
              await p.waitForURL(gateway);
            }
            verified = true;
            await p.getByText("Pay", { exact: true }).click();
            if (full) await p.waitForURL("**/account?payment=success");
            else {
              await heading("پرداخت موفق");
              assert.equal(
                new URL(p.url()).searchParams.get("order"),
                order.number,
              );
            }
            assert.equal((await attempt()).paidRef, "123456");
            assert.equal((await attempt()).status, "paid");
            assert.equal((await attempt()).amount, 450001);
            if (retry)
              assert.ok(
                (await Order.findById(order._id).lean())?.journeys?.[0].steps[0]
                  .completedAt,
              );
            if (full) {
              const staff = await browser.newContext({
                baseURL: origin,
                serviceWorkers: "block",
              });
              s.after(() => staff.close());
              await staff.route("**/*", intercept);
              const a = await staff.newPage();
              a.setDefaultTimeout(10000);
              a.on("pageerror", (err) => errors.push(err.message));
              await fulfillment(p, a, order.number);
            } else {
              await p.goto(back + "OK");
              await heading("پرداخت موفق");
            }
            assert.equal(await Order.countDocuments(), before + 1);
            assert.equal(await Payment.countDocuments({ order: order._id }), 1);
            assert.equal(requests, 1);
            assert.equal(verifications, retry ? 4 : 1);
            assert.ok(amounts.every((amount) => amount === 4500010));
            assert.deepEqual(errors, []);
          },
        );
    } finally {
      await browser.close();
    }
  },
);
