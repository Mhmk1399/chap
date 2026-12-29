import test from "node:test";
import assert from "node:assert/strict";
import { parseRange, rangeLabel, validateRunValues } from "../lib/run-range";
import { parseProduct } from "../lib/admin";
import { priceCart } from "../lib/shop";
import { generateVariants } from "../lib/variants";
import { bestPrintRun } from "../lib/print-quantity";
import { runChoices } from "../lib/product-runs";
import type { OptionField, Pricing } from "../lib/types";
import { exportPrices, importPrices } from "../lib/price-excel";
const first = rangeLabel(1000, 1500),
  second = rangeLabel(1501, 2500);
const run: OptionField = {
  name: "تیراژ",
  values: ["500 عدد", first, second],
  hint: "",
  display: "select",
};
const fields: OptionField[] = [
  run,
  {
    name: "روکش",
    values: ["ساده", "مات", "براق"],
    hint: "",
    display: "select",
  },
];
const pricing: Pricing = {
  base: 0,
  runField: run.name,
  rules: [],
  runs: [
    { value: "500 عدد", base: 6000000, rules: [] },
    {
      value: first,
      base: 10000,
      rules: [
        { field: "روکش", value: "مات", kind: "fixed", amount: 500 },
        { field: "روکش", value: "براق", kind: "percent", amount: 10 },
      ],
    },
    {
      value: second,
      base: 9000,
      rules: [{ field: "روکش", value: "مات", kind: "multiplier", amount: 1.2 }],
    },
  ],
};
const input = {
  slug: "bulk",
  title: "کارت",
  description: "توضیح",
  active: true,
  category: "cards",
  fields,
  pricing,
  variants: generateVariants(fields),
};
const product = parseProduct(input);
const quote = (index: number, quantity?: unknown) =>
  priceCart([product], [product.variants[index].sku], [quantity]);
test("inclusive print bands apply options per piece; fixed legacy tariffs stay totals", () => {
  assert.equal(product.variants.length, 9);
  assert.equal(quote(0).total, 6000000);
  assert.equal(quote(3, 1000).total, 10000000);
  assert.equal(quote(3, 1200).total, 12000000);
  assert.equal(quote(3, 1500).total, 15000000);
  assert.equal(quote(4, 1200).total, 12600000);
  assert.equal(quote(5, 1200).total, 13200000);
  assert.equal(quote(6, 1501).total, 1501 * 9000);
  assert.equal(quote(7, 2000).total, 21600000);
  for (const q of [null, undefined, 999, 1501, -1, 0, 1200.1, "1200", NaN])
    assert.throws(() => quote(3, q));
  assert.throws(() => quote(0, 200));
});
test("tier boundaries, mixed overlaps and totals are checked before saving", () => {
  assert.deepEqual(parseRange("۱٬۰۰۰ تا ١٥٠٠ عدد"), { min: 1000, max: 1500 });
  validateRunValues([second, first, "۵۰۰ عدد"]);
  for (const label of [
    rangeLabel(1500, 2000),
    rangeLabel(300, 1200),
    "۱۲۰۰ عدد",
    rangeLabel(300, 200),
    rangeLabel(0, 300),
  ])
    assert.throws(() => validateRunValues([first, label]));
  assert.throws(() => parseProduct({ ...input, pricing: null }));
  assert.throws(() =>
    parseProduct({
      ...input,
      pricing: {
        ...pricing,
        runs: pricing.runs!.map((r) =>
          r.value === first ? { ...r, base: 900000000 } : r,
        ),
      },
    }),
  );
});
test("unit comparison and budget use attainable quantities within the band", () => {
  const choices = runChoices({ ...product, runPrices: pricing.runs }, run);
  assert.equal(choices[1].total?.price, 10000000);
  assert.equal(choices[1].metrics?.unitPrice, 10000);
  assert.equal(choices[2].bestValue, true);
  assert.equal(
    bestPrintRun(fields, product.variants, 12000999)?.quantity,
    1200,
  );
  assert.equal(
    bestPrintRun(fields, product.variants, 50000000)?.quantity,
    2500,
  );
});
test("range rates round trip through Excel", async () => {
  const grid = { slug: "bulk", field: "تیراژ", values: [first], columns: [] };
  const draft = {
    rules: {},
    runs: new Map([[first, { base: "10000", rules: {} }]]),
  };
  assert.deepEqual(
    await importPrices(grid, await exportPrices(grid, draft)),
    draft,
  );
});
