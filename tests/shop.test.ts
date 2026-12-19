import test from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../lib/catalog";
import { priceCart, customer, Problem } from "../lib/shop";
import { Products } from "../models/product";

test("catalog validates and all SKUs are unique", () => {
  const skus = catalog.flatMap((p) => p.variants.map((v) => v.sku));
  assert.equal(new Set(skus).size, skus.length);
  for (const product of catalog)
    assert.equal(new Products(product).validateSync(), undefined);
});
test("pricing uses whole-run tariffs", () => {
  const cart = priceCart(catalog, ["card-0-0-0-0", "banner-0-0-0"]);
  assert.equal(cart.total, 535000);
  assert.equal(cart.items[0].days, 2);
});
test("unknown variants are rejected", () => {
  assert.throws(() => priceCart(catalog, ["missing"]), Problem);
});
test("mobile numbers accept Persian and Arabic digits", () => {
  assert.equal(
    customer({ name: "نام", phone: "۰۹۱۲۳۴۵۶۷۸۹" }).phone,
    "09123456789",
  );
  assert.equal(
    customer({ name: "نام", phone: "٠٩١٢٣٤٥٦٧٨٩" }).phone,
    "09123456789",
  );
  assert.throws(() => customer({ name: "نام", phone: "123" }), Problem);
});
