import test from "node:test";
import assert from "node:assert/strict";
import { calculatePrice, validatePricing } from "../lib/pricing";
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
