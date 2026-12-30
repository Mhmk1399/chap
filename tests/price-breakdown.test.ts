import test from "node:test";
import assert from "node:assert/strict";
import { printFixture } from "./price-fixture";
import { costBreakdown, publicRates } from "../lib/pricing";
import { priceCart } from "../lib/shop";
import { bestPrintRun } from "../lib/print-quantity";

test("breakdown and cart agree for every allowed quantity and finish", () => {
  const product = printFixture();
  for (const row of product.variants) {
    const matte = row.options.روکش === "مات";
    const fixed = row.options.تیراژ === "50 عدد";
    for (let n = fixed ? 50 : 100; n <= (fixed ? 50 : 500); n++) {
      const base = fixed ? 70000 : n * 1000;
      const finish = matte ? n * (fixed ? 400 : 300) : 0;
      const expected = base + finish + 25001;
      const cart = priceCart([product], [row.sku], fixed ? [] : [n]);
      assert.equal(cart.total, expected);
      const detail = costBreakdown(product, row, n, cart.total)!;
      assert.equal(detail.base, base);
      assert.equal(detail.count, n);
      assert.equal(
        detail.charges.find((c) => c.kind === "order")?.delta,
        25001,
      );
      assert.equal(
        detail.charges.find((c) => c.kind === "unit")?.delta ?? 0,
        finish,
      );
      assert.equal(detail.included.length, matte ? 0 : 1);
      assert.equal(
        detail.base + detail.charges.reduce((sum, c) => sum + c.delta, 0),
        cart.total,
      );
      if (!fixed)
        assert.equal(
          bestPrintRun(product.fields!, [row], expected)?.quantity,
          n,
        );
    }
  }
});
test("reject quantities outside the band and attempts to change fixed packs", () => {
  const product = printFixture();
  for (const row of product.variants) {
    const fixed = row.options.تیراژ === "50 عدد";
    for (const n of fixed ? [50, 100] : [undefined, 99, 501, 100.5, "200", NaN])
      assert.throws(() => priceCart([product], [row.sku], [n]));
  }
});
test("public breakdown excludes disabled options and unused run rates", () => {
  const product = printFixture();
  product.variants.forEach(
    (row) =>
      (row.active =
        row.options.تیراژ === "50 عدد" && row.options.روکش === "بدون روکش"),
  );
  const rates = publicRates(
    {
      base: 0,
      runField: "تیراژ",
      rules: [{ field: "روکش", value: "مات", kind: "unit", amount: 300 }],
      runs: product.runPrices!.map((run) => ({ ...run, rules: [] })),
    },
    product,
  );
  assert.deepEqual(rates, [{ run: "50 عدد", base: 70000, rules: [] }]);
});
