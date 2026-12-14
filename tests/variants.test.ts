import test from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../lib/catalog";
import {
  generateVariants,
  fieldsFor,
  validateFields,
  publishedProduct,
  signature,
} from "../lib/variants";
import { parseProduct } from "../lib/admin";
import { Problem, priceCart } from "../lib/shop";
import type { OptionField } from "../lib/types";

const fields: OptionField[] = [
  { name: "جنس", values: ["مات", "براق"], hint: "", display: "buttons" },
  {
    name: "تیراژ",
    values: ["۵۰۰", "۱۰۰۰", "۲۰۰۰"],
    hint: "",
    display: "select",
  },
  { name: "برش", values: ["عادی", "گرد"], hint: "", display: "buttons" },
];
const product = {
  ...catalog[0],
  active: true,
  fields,
  variants: generateVariants(fields).map((v, i) => ({
    ...v,
    sku: "x" + i,
    price: 100 + i,
  })),
};
test("builder generates a single fixed rate or every unique combination", () => {
  assert.equal(product.variants.length, 12);
  const single = parseProduct({
    ...product,
    fields: [],
    variants: [{ ...generateVariants([])[0], price: 200 }],
  });
  assert.deepEqual(single.variants[0].options, {});
  assert.equal(fieldsFor(single).length, 0);
  assert.equal(
    new Set(product.variants.map((v) => signature(v.options))).size,
    12,
  );
});
test("legacy data can be loaded; reordered options retain identifiers and prices", () => {
  assert.deepEqual(
    fieldsFor(catalog[0]).map((f) => f.name),
    Object.keys(catalog[0].variants[0].options),
  );
  const reversed = fields.slice().reverse();
  const saved = parseProduct(
    {
      ...product,
      fields: reversed,
      variants: generateVariants(reversed, product.variants),
    },
    product,
  );
  for (const row of saved.variants) {
    const old = product.variants.find(
      (v) => signature(v.options) === signature(row.options),
    );
    assert.equal(row.sku, old?.sku);
    assert.equal(row.price, old?.price);
  }
});
test("hidden variants cannot be purchased or leak into filters", () => {
  const variants = product.variants.map((v) =>
    v.options["جنس"] === "مات" ? { ...v, active: false, price: 0 } : v,
  );
  const stored = parseProduct({ ...product, variants }, product);
  const publicRow = publishedProduct(stored)!;
  assert.equal(publicRow.variants.length, 6);
  assert.deepEqual(publicRow.fields?.[0].values, ["براق"]);
  assert.throws(() => priceCart([stored], [variants[0].sku]), Problem);
  assert.throws(
    () =>
      parseProduct({
        ...product,
        variants: variants.map((v) => ({ ...v, active: false })),
      }),
    Problem,
  );
});
test("invalid definitions and excessive combinations are rejected before expansion", () => {
  assert.throws(() => validateFields([...fields, fields[0]]));
  assert.throws(() => validateFields([{ ...fields[0], values: ["a", " a "] }]));
  assert.throws(() =>
    generateVariants(
      Array.from({ length: 11 }, (_, i) => ({ ...fields[0], name: "f" + i })),
    ),
  );
  assert.throws(
    () => parseProduct({ ...product, fields: fields.slice(1) }),
    Problem,
  );
  assert.throws(
    () =>
      parseProduct({
        ...product,
        fields: [{ ...fields[0], values: ["bad"] }, ...fields.slice(1)],
      }),
    Problem,
  );
});
