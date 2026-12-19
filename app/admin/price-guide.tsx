import { useState } from "react";
import { Calculator, Info } from "lucide-react";
import { fa, money } from "@/components/store";
import { runPricing, calculatePrice, checkAmount } from "@/lib/pricing";
import type { OptionField, PriceRule, Pricing } from "@/lib/types";
import type { Rate } from "./product-rates";

const hints = {
  fixed: "مبلغ ثابت به قیمت پایه اضافه می‌شود. برای تخفیف عدد منفی بزنید.",
  percent:
    "درصد روی مجموع قیمت پایه و مبالغ ثابت اعمال می‌شود. برای تخفیف عدد منفی بزنید.",
  multiplier:
    "ضریب در مبلغ پس از درصدها ضرب می‌شود. ۱ یعنی بدون تغییر و ۱٫۵ یعنی یک‌ونیم برابر.",
};
const samples = { fixed: 20000, percent: 10, multiplier: 1.5 };
function description(kind: PriceRule["kind"], amount: number) {
  if (kind === "multiplier") return "ضرب در " + fa(amount);
  if (!amount) return "بدون تغییر";
  return (
    (amount > 0 ? "افزایش " : "کاهش ") +
    (kind === "fixed"
      ? money(Math.abs(amount))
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
      { گزینه: "نمونه" },
    );
    example =
      (illustrative ? "مثال" : "این گزینه به‌تنهایی") +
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
                onChange={(e) =>
                  setChosen({ ...options, [f.name]: e.target.value })
                }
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
                    ? "پایه " + money(run.base)
                    : rule
                      ? description(rule.kind, rule.amount)
                      : "بدون تغییر"}
                </small>
              )}
            </label>
          );
        })}
      </div>
      <div className="sample-total" aria-live="polite">
        <span>قیمت کل تیراژ</span>
        <strong>
          {!row || row.active === false
            ? "این ترکیب فعال نیست"
            : !pricing || !row.price
              ? "قیمت پایه و اثر گزینه‌ها را بررسی کنید"
              : money(Number(row.price))}
        </strong>
      </div>
    </section>
  );
}
