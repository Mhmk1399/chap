import test from "node:test";
import assert from "node:assert/strict";
import {
  bestPrintRun,
  digitsOnly,
  printRun,
  comparePrintRuns,
} from "../lib/print-quantity";
import type { OptionField, Variant } from "../lib/types";
const fields: OptionField[] = [
  {
    name: "تیراژ",
    values: ["۵۰۰ برگ", "۱٬۰۰۰ برگ"],
    hint: "",
    display: "select",
  },
];
const run = (value: string, price: number, active = true): Variant => ({
  options: { تیراژ: value },
  price,
  days: 2,
  sku: value,
  active,
});
test("budget inputs normalize Persian, Arabic and grouped numbers", () => {
  assert.equal(digitsOnly(" ۵۰۰٬٠٠٠ "), "500000");
  assert.equal(digitsOnly("600,000"), "600000");
});
test("largest available print run chooses the cheapest matching option and keeps the unit", () => {
  const rows = [
    run("۵۰۰ برگ", 400),
    run("۱٬۰۰۰ برگ", 670),
    run("۱۰۰۰ برگ", 610),
    run("۲۰۰۰ برگ", 690, false),
  ];
  assert.deepEqual(bestPrintRun(fields, rows), {
    quantity: 1000,
    unit: "برگ",
    row: rows[2],
  });
  assert.equal(
    bestPrintRun(
      fields,
      rows.filter((r) => r.price <= 500),
    )?.quantity,
    500,
  );
  assert.equal(bestPrintRun(fields, []), null);
  assert.equal(bestPrintRun([], rows), null);
  assert.equal(bestPrintRun(fields, [run("۵۰۰ تا ۱۰۰۰", 400)]), null);
});
test("unit prices use the full print run and keep fractional amounts", () => {
  assert.equal(printRun(fields, run("۵۰۰ عدد", 355000))?.unitPrice, 710);
  assert.equal(printRun(fields, run("۱٬۰۰۰ عدد", 621000))?.unitPrice, 621);
  assert.equal(printRun(fields, run("٢٠٠ برگ", 4150))?.unitPrice, 20.75);
  assert.equal(printRun(fields, run("۰ عدد", 100)), null);
  assert.equal(printRun([], run("۵۰۰ عدد", 100)), null);
});
test("unit savings compare the smallest active run with identical options only", () => {
  const finish: OptionField = {
    name: "روکش",
    values: ["مات", "براق"],
    display: "buttons",
    hint: "",
  };
  const rows = [
    run("۱۰۰۰ عدد", 621000),
    run("۵۰۰ عدد", 355000),
    run("۲۵۰ عدد", 900000, false),
    run("۱۰۰ عدد", 80000),
    run("۵۰ برگ", 20000),
  ].map((v, i) => ({
    ...v,
    options: { ...v.options, روکش: i === 3 ? "براق" : "مات" },
  }));
  const runs = comparePrintRuns([...fields, finish], rows);
  assert.equal(runs.get(rows[0])?.comparison?.quantity, 500);
  assert.equal(runs.get(rows[0])?.comparison?.percent.toFixed(1), "12.5");
  assert.equal(runs.get(rows[1])?.comparison, undefined);
  assert.equal(runs.get(rows[3])?.comparison, undefined);
  assert.equal(runs.has(rows[2]), false);
});
test("equal or more expensive units are not discounts", () => {
  const rows = [run("100", 1000), run("200", 2000), run("300", 3300)];
  const runs = comparePrintRuns(fields, rows);
  assert.equal(runs.get(rows[1])?.comparison?.amount, 0);
  assert.equal(runs.get(rows[1])?.comparison?.percent, 0);
  assert.equal(runs.get(rows[2])?.comparison?.amount, -300);
  assert.equal(runs.get(rows[2])?.comparison?.percent, -10);
});

import { runChoices } from "../lib/product-runs";
import { savingsLabel } from "../lib/print-quantity";
test("run cards compare displayed bases before options, falling back to active minimums", () => {
  const product = {
    slug: "card",
    title: "کارت",
    description: "",
    category: "",
    variants: [
      run("۱٬۰۰۰ برگ", 240000),
      run("۵۰۰ برگ", 130000),
      run("۵۰۰ برگ", 120000),
      run("۵۰۰ برگ", 50000, false),
    ],
  };
  const choices = runChoices(
    {
      ...product,
      runPrices: [
        { value: "۵۰۰ برگ", base: 100000 },
        { value: "۱٬۰۰۰ برگ", base: 170000 },
      ],
    },
    fields[0],
  );
  assert.equal(choices[0].metrics?.unitPrice, 200);
  assert.equal(choices[1].metrics?.unitPrice, 170);
  assert.equal(choices[1].metrics?.comparison?.amount, 30000);
  assert.equal(choices[1].metrics?.comparison?.percent, 15);
  assert.equal(
    runChoices(product, fields[0])[1].metrics?.comparison?.percent,
    0,
  );
  assert.equal(savingsLabel(-10), "۱۰٪ گران‌تر");
});
test("cards compare only active runs matching every selection, using actual totals", () => {
  const make = (
    value: string,
    price: number,
    finish: string,
    cut: string,
    active = true,
  ) => ({
    ...run(value, price, active),
    options: { تیراژ: value, روکش: finish, برش: cut },
  });
  const selected = make("۵۰۰ برگ", 150000, "مات", "گرد");
  const large = make("۱٬۰۰۰ برگ", 240000, "مات", "گرد");
  const product = {
    slug: "card",
    title: "کارت",
    description: "",
    category: "",
    runPrices: [{ value: "۵۰۰ برگ", base: 100000 }],
    variants: [
      make("۵۰۰ برگ", 100000, "مات", "ساده"),
      make("۱٬۰۰۰ برگ", 120000, "براق", "گرد"),
      selected,
      large,
    ],
  };
  const cards = runChoices(product, fields[0], selected);
  assert.equal(cards[0].total?.price, 150000);
  assert.equal(cards[0].metrics?.unitPrice, 300);
  assert.equal(cards[1].target, large);
  assert.equal(cards[1].metrics?.unitPrice, 240);
  assert.equal(cards[1].metrics?.comparison?.amount, 60000);
  assert.equal(cards[1].metrics?.comparison?.percent, 20);
  selected.active = false;
  const remaining = runChoices(product, fields[0], large);
  assert.equal(remaining[0].total, undefined);
  assert.equal(remaining[0].metrics, undefined);
  assert.equal(remaining[1].metrics?.comparison, undefined);
});

test("best value follows unit price, preferring the smaller run on ties", () => {
  const small = run("۵۰۰ برگ", 100000);
  const large = run("۱٬۰۰۰ برگ", 180000);
  const product = {
    slug: "card",
    title: "کارت",
    description: "",
    category: "",
    variants: [large, small],
  };
  const winners = () =>
    runChoices(product, fields[0])
      .filter((c) => c.bestValue)
      .map((c) => c.value);
  assert.deepEqual(winners(), ["۱٬۰۰۰ برگ"]);
  large.price = 200000;
  assert.deepEqual(winners(), ["۵۰۰ برگ"]);
});
