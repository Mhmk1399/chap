import { parseRange, digitsOnly } from "@/lib/run-range";
import { useState } from "react";
import { Calculator, Info } from "lucide-react";
import { fa, money } from "@/components/store";
import { runPricing, calculatePrice, checkAmount } from "@/lib/pricing";
import type { OptionField, PriceRule, Pricing } from "@/lib/types";
import type { Rate } from "./product-rates";

const hints = {
  unit: "این مبلغ برای هر عدد است و قبل از درصد و ضریب محاسبه می‌شود.",
  order:
    "این مبلغ بعد از درصد و ضریب، فقط یک بار به جمع این ردیف محصول اضافه می‌شود.",
  fixed: "مبلغ ثابت به قیمت پایه اضافه می‌شود. برای تخفیف عدد منفی بزنید.",
  percent:
    "درصد روی مجموع قیمت پایه و مبالغ ثابت اعمال می‌شود. برای تخفیف عدد منفی بزنید.",
  multiplier:
    "ضریب در مبلغ پس از درصدها ضرب می‌شود. ۱ یعنی بدون تغییر و ۱٫۵ یعنی یک‌ونیم برابر.",
};
const samples = {
  unit: 500,
  order: 50000,
  fixed: 20000,
  percent: 10,
  multiplier: 1.5,
};
function description(kind: PriceRule["kind"], amount: number) {
  if (kind === "multiplier") return "ضرب در " + fa(amount);
  if (!amount) return "بدون تغییر";
  return (
    (amount > 0 ? "افزایش " : "کاهش ") +
    (kind !== "percent"
      ? money(Math.abs(amount)) +
        (kind === "unit"
          ? " برای هر عدد"
          : kind === "order"
            ? " برای کل سفارش"
            : "")
      : fa(Math.abs(amount)) + " درصد")
  );
}
export function PriceHint({
  kind,
  amount,
  base,
}: {
  kind: PriceRule["kind"];
  amount: number;
  base: number;
}) {
  const sample = amount === (kind === "multiplier" ? 1 : 0);
  const change = sample ? samples[kind] : amount;
  const illustrative = sample || !Number.isSafeInteger(base) || base <= 0;
  const start = illustrative ? 100000 : base;
  let example = "";
  try {
    checkAmount(kind, change);
    const total = calculatePrice(
      {
        base: start,
        rules: [{ field: "گزینه", value: "نمونه", kind, amount: change }],
      },
      { گزینه: "نمونه", تیراژ: "۱۰۰ عدد" },
    );
    example =
      (kind === "unit" || kind === "order"
        ? "مثال برای ۱۰۰ عدد"
        : illustrative
          ? "مثال"
          : "این گزینه به‌تنهایی") +
      " · " +
      description(kind, change) +
      " روی " +
      money(start) +
      " ← " +
      money(total);
  } catch (e) {
    example = e instanceof Error ? e.message : "مقدار را بررسی کنید.";
  }
  return (
    <div className="rule-hint">
      <Info aria-hidden="true" />
      <div>
        {hints[kind]}
        <small>{example}</small>
      </div>
    </div>
  );
}

export function CombinationPreview({
  fields,
  rows,
  pricing,
}: {
  fields: OptionField[];
  rows: Rate[];
  pricing: Pricing | null;
}) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [testCount, setCount] = useState<string>();
  const first = rows.find((row) => row.active !== false) ?? rows[0];
  if (!fields.length || !first) return null;
  const options = Object.fromEntries(
    fields.map((f) => [
      f.name,
      f.values.includes(chosen[f.name])
        ? chosen[f.name]
        : first.options[f.name],
    ]),
  );
  const row = rows.find((r) =>
    fields.every((f) => r.options[f.name] === options[f.name]),
  );
  const run = pricing?.runs?.find(
    (r) => r.value === options[pricing.runField!],
  );
  const band = run ? parseRange(run.value) : null;
  const count = band ? Number(digitsOnly(testCount ?? String(band.min))) : 0;
  const valid =
    !band ||
    (/^\d+$/.test(digitsOnly(testCount ?? String(band.min))) &&
      Number.isSafeInteger(count) &&
      count >= band.min &&
      count <= band.max);
  const fee = row?.flatFee ?? 0;
  const unit = band && row?.price ? (Number(row.price) - fee) / band.min : 0;
  const selected = (
    pricing && run ? runPricing(pricing, run) : pricing
  )?.rules.filter((r) => options[r.field] === r.value);
  return (
    <section className="combination-preview" aria-label="آزمایش قیمت">
      <div className="sample-header">
        <h3>
          <Calculator />
          آزمایش قیمت یک سفارش
        </h3>
        <small>انتخاب‌های این قسمت فقط برای پیش‌نمایش هستند.</small>
      </div>
      <div className="sample-picks">
        {fields.map((f) => {
          const rule = selected?.find((r) => r.field === f.name);
          return (
            <label key={f.name}>
              {f.name}
              <select
                aria-label={"آزمایش " + f.name}
                value={options[f.name]}
                onChange={(e) => {
                  setChosen({ ...options, [f.name]: e.target.value });
                  if (f.name === pricing?.runField) setCount(undefined);
                }}
              >
                {f.values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              {pricing && (
                <small>
                  {run && pricing.runField === f.name
                    ? (band ? "پایه هر عدد " : "پایه ") + money(run.base)
                    : rule
                      ? description(rule.kind, rule.amount)
                      : "بدون تغییر"}
                </small>
              )}
            </label>
          );
        })}
        {band && (
          <label>
            تعداد نمونه
            <input
              dir="ltr"
              inputMode="numeric"
              value={testCount ?? String(band.min)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              onChange={(e) => setCount(e.target.value)}
            />
            <small>
              {fa(band.min)} تا {fa(band.max)} عدد
            </small>
          </label>
        )}
      </div>
      <div className="sample-total" aria-live="polite">
        <span>
          {band && unit > 0 && valid && row?.active !== false
            ? fa(count) +
              " عدد × " +
              money(unit) +
              (fee ? " + (" + money(fee) + ")" : "")
            : "قیمت کل تیراژ"}
        </span>
        <strong>
          {!row || row.active === false
            ? "این ترکیب فعال نیست"
            : !pricing || !row.price
              ? "قیمت پایه و اثر گزینه‌ها را بررسی کنید"
              : !valid
                ? "تعداد خارج از بازه است"
                : money(band ? unit * count + fee : Number(row.price))}
        </strong>
      </div>
    </section>
  );
}
