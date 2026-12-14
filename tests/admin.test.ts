import { test } from "node:test";
import assert from "node:assert/strict";
import { parseProduct } from "../lib/admin";
import { catalog } from "../lib/catalog";
import { Problem } from "../lib/shop";
import { Purchases } from "../models/shop";
import { statuses } from "../lib/admin-types";

const sample = { ...catalog[0], active: true, revision: 0 };
test("prices can change while physical configurations keep their SKU", () => {
  const change = structuredClone(sample);
  change.variants[0].price += 20000;
  const saved = parseProduct(change, sample);
  assert.equal(saved.variants[0].sku, sample.variants[0].sku);
  assert.equal(saved.variants[0].price, change.variants[0].price);
  change.variants[0].options["روکش"] = "ویژه";
  assert.notEqual(
    parseProduct(change, sample).variants[0].sku,
    sample.variants[0].sku,
  );
});
test("duplicate configurations, missing fields and invalid tariffs are rejected", () => {
  const row = sample.variants[0];
  for (const invalid of [
    row,
    { ...row, price: -1 },
    { ...row, days: 0 },
    { ...row, price: 1.5 },
    { ...row, options: { رنگ: "زرد" } },
  ]) {
    assert.throws(
      () =>
        parseProduct(
          {
            ...sample,
            variants: [invalid === row ? row : sample.variants[1], invalid],
          },
          sample,
        ),
      Problem,
    );
  }
});
test("only declared order statuses validate", () => {
  for (const status of Object.keys(statuses))
    assert.equal(
      new Purchases({ owner: "test", status }).validateSync(),
      undefined,
    );
  assert.ok(new Purchases({ owner: "test", status: "unknown" }).validateSync());
});
