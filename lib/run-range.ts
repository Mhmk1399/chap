import type { Variant } from "./types";

export function digitsOnly(value: string) {
  return value
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,،\s]/g, "");
}

export function parseRange(label: string) {
  const match = digitsOnly(label).match(/^(\d+)تا(\d+)عدد$/);
  if (!match) return null;
  const min = Number(match[1]),
    max = Number(match[2]);
  return Number.isSafeInteger(min) &&
    Number.isSafeInteger(max) &&
    min > 0 &&
    max > min
    ? { min, max }
    : null;
}
export function rangeLabel(min: number, max: number) {
  return min + " تا " + max + " عدد";
}
export function runNumber(label: string) {
  const range = parseRange(label);
  if (range) return range.min;
  const match = digitsOnly(label).match(
    /^(\d+)(?:عدد|برگ|نسخه|قطعه|جلد|کارت)?$/,
  );
  const value = Number(match?.[1]);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
export function validateRunValues(values: string[]) {
  const spans = values
    .map((label) => {
      const range = parseRange(label);
      const count = runNumber(label);
      if (!count)
        throw new Error(
          "حداقل و حداکثر تیراژ باید عدد صحیح مثبت باشند و حداکثر از حداقل بیشتر باشد.",
        );
      return { label, ...(range ?? { min: count, max: count }) };
    })
    .sort((a, b) => a.min - b.min);
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].min <= spans[i - 1].max)
      throw new Error(
        "تیراژ «" +
          spans[i].label +
          "» با «" +
          spans[i - 1].label +
          "» هم‌پوشانی دارد. هر تعداد فقط یک قیمت دارد.",
      );
  }
}
export function rangeRate(row: Variant, minimum: number) {
  return (row.price - (row.flatFee ?? 0)) / minimum;
}
// A variant stores the total at its lower bound. Adjustments have already been applied per piece.
export function rangeTotal(row: Variant, fieldName: string, quantity: number) {
  const range = parseRange(row.options[fieldName] ?? "");
  if (
    !range ||
    !Number.isSafeInteger(quantity) ||
    quantity < range.min ||
    quantity > range.max
  )
    throw new Error("تعداد واردشده در بازهٔ این تعرفه نیست.");
  const unit = rangeRate(row, range.min);
  const total = unit * quantity + (row.flatFee ?? 0);
  if (
    !Number.isSafeInteger(unit) ||
    unit < 1 ||
    !Number.isSafeInteger(total) ||
    total < 1
  )
    throw new Error("نرخ هر عدد نامعتبر است.");
  return total;
}
