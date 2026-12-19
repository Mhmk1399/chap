import type { OptionField, Variant } from "./types";

export function digitsOnly(value: string) {
  return value
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,،\s]/g, "");
}

export function quantityField(fields: OptionField[]) {
  return (
    fields.find((f) => /تیراژ/.test(f.name)) ??
    fields.find((f) => /^تعداد(?:\s+(?:چاپ|نسخه|کارت|برگ|عدد))?$/.test(f.name))
  );
}
export function printRun(fields: OptionField[], row: Variant) {
  const field = quantityField(fields);
  if (!field) return null;
  const text = digitsOnly(row.options[field.name] ?? "");
  const match = text.match(/^(\d+)(عدد|برگ|نسخه|قطعه|جلد|کارت)?$/);
  if (!match) return null;
  const quantity = Number(match[1]);
  if (!Number.isSafeInteger(quantity) || quantity < 1) return null;
  return { quantity, unit: match[2] ?? "عدد", unitPrice: row.price / quantity };
}

export function bestPrintRun(fields: OptionField[], rows: Variant[]) {
  let best: { quantity: number; unit: string; row: Variant } | null = null;
  for (const row of rows) {
    if (row.active === false) continue;
    const run = printRun(fields, row);
    if (!run) return null;
    const { quantity, unit } = run;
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
export function comparePrintRuns(fields: OptionField[], rows: Variant[]) {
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
        amount: Math.round(base.unitPrice * run.quantity - row.price),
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
