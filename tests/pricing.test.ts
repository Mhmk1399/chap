import { bestPrintRun, comparePrintRuns } from "../lib/print-quantity";
import { rangeTotal } from "../lib/run-range";
import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePrice,
  validatePricing,
  costBreakdown,
  publicRates,
} from "../lib/pricing";
import { parseProduct } from "../lib/admin";
import { priceCart, Problem } from "../lib/shop";
import { generateVariants } from "../lib/variants";
import type { OptionField, Pricing } from "../lib/types";

const fields: OptionField[] = [
  { name: "روکش", values: ["عادی", "براق"], hint: "", display: "buttons" },
  { name: "برش", values: ["ساده", "گرد"], hint: "", display: "buttons" },
  { name: "تیراژ", values: ["۵۰۰", "۱۰۰۰"], hint: "", display: "select" },
];
const pricing: Pricing = {
  base: 100000,
  rules: [
    { field: "روکش", value: "براق", kind: "fixed", amount: 20000 },
    { field: "برش", value: "گرد", kind: "percent", amount: 10 },
    { field: "تیراژ", value: "۱۰۰۰", kind: "multiplier", amount: 1.8 },
  ],
};
const product = {
  active: true,
  slug: "example",
  title: "نمونه",
  description: "چاپ",
  category: "نمونه",
  pricing,
  fields,
  variants: generateVariants(fields).map((v) => ({ ...v, price: 1 })),
};
test("prices are server derived from selected options, independent of order", () => {
  const saved = parseProduct(product);
  assert.deepEqual(
    saved.variants.map((v) => v.price),
    [100000, 180000, 110000, 198000, 120000, 216000, 132000, 237600],
  );
  const last = saved.variants.at(-1)!;
  assert.equal(priceCart([saved], [last.sku]).total, 237600);
  assert.equal(
    calculatePrice(
      { ...pricing, rules: [...pricing.rules].reverse() },
      last.options,
    ),
    237600,
  );
});
test("discounts and fractional factors round only once", () => {
  const options = product.variants.at(-1)!.options;
  const [a, b, c] = pricing.rules;
  const formula = {
    base: 110,
    rules: [
      { ...a, amount: -10 },
      { ...b, amount: -9.5 },
      { ...c, amount: 2 },
    ],
  };
  assert.equal(calculatePrice(formula, options), 181);
  assert.equal(
    calculatePrice({ base: 5, rules: [{ ...b, amount: 10 }] }, options),
    6,
  );
});
test("unknown, duplicate, malformed and invalid rules are refused", () => {
  const [rule] = pricing.rules;
  for (const rules of [
    [rule, rule],
    [{ ...rule, value: "نامعلوم" }],
    [{ ...rule, kind: "other" }],
    [{ ...rule, amount: NaN }],
    [{ ...rule, kind: "multiplier", amount: 0 }],
    [{ ...rule, kind: "percent", amount: 1.234 }],
  ]) {
    assert.throws(() => validatePricing({ ...pricing, rules }, fields));
  }
  assert.throws(
    () => parseProduct({ ...product, pricing: { base: 0, rules: [] } }),
    Problem,
  );
});
test("editing rules keeps IDs, deactivated invalid options stay unavailable, manual mode survives", () => {
  const saved = parseProduct(product);
  const edited = parseProduct(
    { ...saved, pricing: { ...pricing, base: 200000 } },
    saved,
  );
  assert.equal(saved.variants[0].sku, edited.variants[0].sku);
  assert.equal(edited.variants[0].price, 200000);
  const manual = parseProduct({ ...edited, pricing: null }, edited);
  assert.equal(manual.variants[0].price, 200000);
  const hidden = parseProduct({
    ...product,
    pricing: { base: 0, rules: pricing.rules },
    variants: product.variants.map((v) => ({
      ...v,
      active: v.options["روکش"] === "براق",
    })),
  });
  assert.equal(hidden.variants[0].price, 0);
  assert.throws(() => priceCart([hidden], [hidden.variants[0].sku]), Problem);
});

import { Products } from "../models/product";
test("run bases and overrides survive product storage and cart pricing", async () => {
  const tiered = {
    base: 0,
    runField: "تیراژ",
    rules: pricing.rules.slice(0, 2),
    runs: [
      { value: "۵۰۰", base: 100000, rules: [] },
      {
        value: "۱۰۰۰",
        base: 170000,
        rules: [{ ...pricing.rules[0], amount: 35000 }],
      },
    ],
  };
  const saved = parseProduct({ ...product, pricing: tiered });
  const doc = new Products(saved);
  await doc.validate();
  assert.deepEqual(doc.toObject().pricing, tiered);
  assert.deepEqual(
    saved.variants.map((v) => v.price),
    [100000, 170000, 110000, 187000, 120000, 205000, 132000, 225500],
  );
  assert.equal(priceCart([saved], [saved.variants[5].sku]).total, 205000);
  for (const runs of [
    tiered.runs.slice(1),
    [tiered.runs[0], tiered.runs[0]],
    [tiered.runs[0], { ...tiered.runs[1], base: 0 }],
    [tiered.runs[0], { ...tiered.runs[1], rules: [pricing.rules[2]] }],
  ]) {
    assert.throws(() => validatePricing({ ...tiered, runs }, fields));
  }
});

import { forStorage, forCalculation, runNumber } from "../lib/product-runs";
test("separate print runs retain legacy SKUs, options and prices on a round trip", async () => {
  const original = parseProduct(product);
  const stored = forStorage(original);
  assert.deepEqual(
    stored.fields?.map((f) => f.name),
    ["روکش", "برش"],
  );
  assert.deepEqual(stored.printRuns?.values, ["۵۰۰", "۱۰۰۰"]);
  assert.ok(
    stored.variants.every(
      (v) => v.runValue && !Object.hasOwn(v.options, "تیراژ"),
    ),
  );
  const doc = new Products(stored);
  await doc.validate();
  const expanded = forCalculation(doc.toObject({ flattenMaps: true }));
  const saved = parseProduct(expanded, original);
  assert.deepEqual(saved.variants, original.variants);
  assert.equal(runNumber("۱٬۰۰۰ عدد"), 1000);
  assert.equal(runNumber("-500"), 0);
  assert.throws(
    () =>
      parseProduct({
        ...product,
        fields: [
          ...fields.slice(0, 2),
          { ...fields[2], values: ["۵۰۰", "500 عدد"] },
        ],
      }),
    /تیراژها/,
  );
});

test("mixed print runs apply fixed surcharges once for a pack and per piece for ranges", () => {
  const pack = "500 عدد",
    band = "1000 تا 1500 عدد";
  const pricing = validatePricing(
    {
      base: 0,
      rules: [],
      runField: "تیراژ",
      runs: [
        {
          value: pack,
          base: 450000,
          rules: [
            { field: "روکش", value: "براق", kind: "fixed", amount: 20000 },
          ],
        },
        {
          value: band,
          base: 10000,
          rules: [{ field: "روکش", value: "براق", kind: "fixed", amount: 500 }],
        },
      ],
    },
    [fields[0], { ...fields[2], values: [pack, band] }],
  );
  const options = { تیراژ: band, روکش: "براق" };
  assert.equal(calculatePrice(pricing, { ...options, تیراژ: pack }), 470000);
  const price = calculatePrice(pricing, options);
  assert.equal(price, 10500000);
  assert.equal(
    rangeTotal({ price, options, sku: "x", days: 1 }, "تیراژ", 1200),
    12600000,
  );
});
test("unit and one-time amounts work together for exact and ranged quantities", () => {
  const band = "1000 تا 1500 عدد",
    pack = "500 عدد";
  const definitions = [
    fields[0],
    fields[1],
    { ...fields[2], values: [pack, band] },
  ];
  const saved = parseProduct({
    ...product,
    fields: definitions,
    variants: generateVariants(definitions),
    pricing: {
      base: 0,
      runField: "تیراژ",
      rules: [
        { field: "روکش", value: "براق", kind: "unit", amount: 100 },
        { field: "برش", value: "گرد", kind: "order", amount: 30001 },
      ],
      runs: [
        { value: pack, base: 500000, rules: [] },
        { value: band, base: 800, rules: [] },
      ],
    },
  });
  const [exact, row] = saved.variants.slice(-2);
  assert.equal(exact.price, 580001);
  assert.equal(row.price, 930001);
  assert.equal(rangeTotal(row, "تیراژ", 1200), 1110001);
  assert.equal(bestPrintRun(definitions, [row], 1110001)?.quantity, 1200);
  assert.equal(bestPrintRun(definitions, [row], 1110000)?.quantity, 1199);
  assert.equal(
    comparePrintRuns(definitions, [row], new Map([[row, 1200]])).get(row)
      ?.unitPrice,
    1110001 / 1200,
  );
});
test("visible line amounts reproduce the quote including discounts, percentages and multipliers", () => {
  const saved = parseProduct(product);
  saved.costRates = publicRates(pricing, saved);
  const row = saved.variants.at(-1)!;
  const detail = costBreakdown(saved, row, 0, row.price)!;
  assert.equal(detail.base, 100000);
  assert.deepEqual(
    detail.charges.map((r) => r.delta),
    [20000, 12000, 105600],
  );
  assert.equal(
    costBreakdown({ ...saved, costRates: undefined }, row, 0, row.price),
    null,
  );
  assert.equal(costBreakdown(saved, row, 0, row.price + 1), null);
  const discounted = {
    ...pricing,
    rules: pricing.rules.map((r) =>
      r.kind === "fixed" ? { ...r, amount: -10001 } : r,
    ),
  };
  const offer = parseProduct({ ...product, pricing: discounted });
  offer.costRates = publicRates(discounted, offer);
  const item = offer.variants.at(-1)!;
  const lines = costBreakdown(offer, item, 0, item.price)!;
  assert.equal(lines.charges[0].delta, -10001);
  assert.equal(
    lines.charges.reduce((s, r) => s + r.delta, lines.base),
    item.price,
  );
});
