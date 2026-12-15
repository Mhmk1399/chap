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
