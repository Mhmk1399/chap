import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { type Draft, exportPrices, importPrices } from "../lib/price-excel";

const grid = {
  slug: "card",
  field: "تیراژ",
  values: ["۵۰۰", "۱۰۰۰"],
  columns: [{ field: "روکش", value: "مات", key: "m" }],
};
const draft: Draft = {
  rules: { m: { kind: "fixed" as const, amount: "15000" } },
  runs: new Map<string, { base: string; rules: Draft["rules"] }>([
    ["۵۰۰", { base: "100000", rules: {} }],
    [
      "۱۰۰۰",
      {
        base: "170000",
        rules: { m: { kind: "multiplier" as const, amount: "1.2" } },
      },
    ],
  ]),
};
test("Excel preserves inherited fees, overrides and edited amounts", async () => {
  const bytes = await exportPrices(grid, draft);
  assert.deepEqual(await importPrices(grid, bytes), draft);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.worksheets[0];
  sheet.getCell("B4").value = "۱۲۰٬۰۰۰";
  sheet.getCell("C4").value = 15;
  sheet.getCell("D4").value = "درصد";
  sheet.getCell("C5").value = null;
  const result = await importPrices(grid, await book.xlsx.writeBuffer());
  assert.deepEqual(result.runs.get("۵۰۰"), {
    base: "120000",
    rules: { m: { kind: "percent", amount: "15" } },
  });
  assert.deepEqual(result.runs.get("۱۰۰۰")?.rules, {});
});
test("Excel rejects mismatched product, missing base and formulas", async () => {
  const bytes = await exportPrices(grid, draft);
  await assert.rejects(importPrices({ ...grid, slug: "other" }, bytes));
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  for (const value of [null, -1, { formula: "1+2", result: 3 }]) {
    book.worksheets[0].getCell("B4").value = value;
    await assert.rejects(importPrices(grid, await book.xlsx.writeBuffer()));
  }
});
test("unit and whole order methods survive Excel export and import", async () => {
  const config: Draft = {
    rules: { m: { kind: "order", amount: "35000" } },
    runs: new Map(draft.runs),
  };
  config.runs.set("۵۰۰", {
    base: "120000",
    rules: { m: { kind: "unit", amount: "80" } },
  });
  assert.deepEqual(
    await importPrices(grid, await exportPrices(grid, config)),
    config,
  );
});
