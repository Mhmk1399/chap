import type { OptionField, Variant } from "./types";
import { digitsOnly, parseRange, rangeRate, rangeTotal } from "./run-range";
export { digitsOnly } from "./run-range";

export function quantityName(names: string[]) {
  return (
    names.find((n) => /تیراژ/.test(n)) ??
    names.find((n) => /^تعداد(?:\s+(?:چاپ|نسخه|کارت|برگ|عدد))?$/.test(n))
  );
}
export function quantityField(fields: OptionField[]) {
  const name = quantityName(fields.map((f) => f.name));
  return fields.find((f) => f.name === name);
}
export function printRun(fields: OptionField[], row: Variant) {
  const field = quantityField(fields);
  if (!field) return null;
  const text = digitsOnly(row.options[field.name] ?? "");
  const range = parseRange(text);
  if (range)
    return {
      quantity: range.min,
      unit: "عدد",
      unitPrice: row.price / range.min,
    };
  const match = text.match(/^(\d+)(عدد|برگ|نسخه|قطعه|جلد|کارت)?$/);
  if (!match) return null;
  const quantity = Number(match[1]);
  if (!Number.isSafeInteger(quantity) || quantity < 1) return null;
  return { quantity, unit: match[2] ?? "عدد", unitPrice: row.price / quantity };
}

export function bestPrintRun(
  fields: OptionField[],
  rows: Variant[],
  budget?: number,
) {
  const name = quantityField(fields)?.name;
  let best: { quantity: number; unit: string; row: Variant } | null = null;
  for (const row of rows) {
    if (row.active === false) continue;
    const run = printRun(fields, row);
    if (!run) return null;
    const { unit } = run;
    const range = name && parseRange(row.options[name] ?? "");
    const quantity =
      range && budget !== undefined
        ? Math.min(
            range.max,
            Math.floor(
              (budget - (row.flatFee ?? 0)) / rangeRate(row, range.min),
            ),
          )
        : run.quantity;
    if (quantity < run.quantity || (budget !== undefined && row.price > budget))
      continue;
    if (
      !best ||
      quantity > best.quantity ||
      (quantity === best.quantity && row.price < best.row.price)
    )
      best = { quantity, unit, row };
  }
  return best;
}

// Build comparison groups before search, range filtering or pagination.
export function comparePrintRuns(
  fields: OptionField[],
  rows: Variant[],
  quantities?: Map<Variant, number>,
) {
  type Run = NonNullable<ReturnType<typeof printRun>>;
  const results = new Map<
    Variant,
    Run & { comparison?: { quantity: number; percent: number; amount: number } }
  >();
  const name = quantityField(fields)?.name;
  if (!name) return results;
  const others = fields.filter((f) => f.name !== name);
  const groups = new Map<string, Run>();
  const keys = new Map<Variant, string>();
  for (const row of rows) {
    if (row.active === false) continue;
    const run = printRun(fields, row);
    if (!run) continue;
    const n = quantities?.get(row);
    if (n && n !== run.quantity) {
      run.quantity = n;
      run.unitPrice = rangeTotal(row, name, n) / n;
    }

    const key = JSON.stringify([
      run.unit,
      ...others.map((f) => row.options[f.name]),
    ]);
    results.set(row, run);
    keys.set(row, key);
    const base = groups.get(key);
    if (
      !base ||
      run.quantity < base.quantity ||
      (run.quantity === base.quantity && run.unitPrice < base.unitPrice)
    )
      groups.set(key, run);
  }
  for (const [row, key] of keys) {
    const run = results.get(row)!,
      base = groups.get(key)!;
    if (run.quantity > base.quantity && base.unitPrice > 0) {
      run.comparison = {
        quantity: base.quantity,
        amount: Math.round((base.unitPrice - run.unitPrice) * run.quantity),
        percent: (100 * (base.unitPrice - run.unitPrice)) / base.unitPrice,
      };
    }
  }
  return results;
}

export function savingsLabel(percent: number) {
  if (percent === 0) return "بدون تغییر";
  const amount = Math.abs(percent);
  const label =
    amount < 0.05
      ? "کمتر از ۰٫۱"
      : amount.toLocaleString("fa-IR", { maximumFractionDigits: 1 });
  return label + "٪ " + (percent > 0 ? "صرفه‌جویی" : "گران‌تر");
}
