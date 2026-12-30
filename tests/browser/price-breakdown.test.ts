import { chromium } from "playwright-core";
import test from "node:test";
import assert from "node:assert/strict";
import { printFixture } from "../price-fixture";
import { priceCart } from "../../lib/shop";
for (const width of [1440, 390])
  test(
    "live price breakdown and cart request at " + width + "px",
    async (t) => {
      const browser = await chromium.launch({ channel: "chrome" });
      t.after(() => browser.close());
      const product = printFixture();
      const p = await browser.newPage({
        baseURL: "http://localhost:3000",
        viewport: { width, height: 930 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      p.on("pageerror", (err) => errors.push(err.message));
      let added: { sku: string; quantity: number } | undefined;
      await p.route("**/api/**", (route) => {
        const req = route.request();
        if (
          new URL(req.url()).pathname === "/api/cart" &&
          req.method() === "POST"
        )
          added = req.postDataJSON();
        return route.fulfill({
          json: { products: [product], items: [], total: 0 },
        });
      });
      await p.goto("/product/price-test", {
        waitUntil: "domcontentloaded",
        timeout: 45000,
      });
      const qty = p.getByLabel("تعداد چاپ", { exact: true }).first();
      const detail = p.getByRole("region", { name: "ریز محاسبه قیمت" });
      await qty.fill("۲۰۰");
      await detail.waitFor();
      assert.match(await detail.innerText(), /بدون هزینه/);
      await p.getByRole("button", { name: /^مات/ }).first().click();
      assert.match(await detail.innerText(), /۶۰٬۰۰۰/);
      await qty.fill("۵۰۱");
      await detail.waitFor({ state: "hidden" });
      assert.equal(
        await p.getByRole("button", { name: "افزودن به سبد خرید" }).count(),
        0,
      );
      await qty.fill("۳۰۰");
      await detail.waitFor();
      const text = await detail.innerText();
      for (const value of ["۳۰۰٬۰۰۰", "۹۰٬۰۰۰", "۲۵٬۰۰۱", "یک‌بار"])
        assert.ok(text.includes(value), text);
      assert.match(await detail.locator("..").innerText(), /۴۱۵٬۰۰۱/);
      assert.equal(
        await detail.evaluate((el) => el.scrollWidth <= el.clientWidth),
        true,
      );
      await p.getByRole("button", { name: "افزودن به سبد خرید" }).click();
      await p.waitForURL("**/cart");
      assert.ok(added);
      assert.equal(added.quantity, 300);
      assert.equal(
        priceCart([product], [added.sku], [added.quantity]).total,
        415001,
      );
      assert.deepEqual(errors, []);
    },
  );
