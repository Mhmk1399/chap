"use client";
import { useState } from "react";
import { Calculator, PenLine } from "lucide-react";
import { compilePricing, validatePricing } from "@/lib/pricing";
import { money, fa } from "@/components/store";
import type { OptionField, PriceRule, Pricing } from "@/lib/types";
import type { Rate } from "./product-rates";
import "./price-editor.css";

export type Adjustment = { kind: PriceRule["kind"]; amount: string };
export const ruleKey = (field: string, value: string) =>
  JSON.stringify([field, value]);
export const neutral: Adjustment = { kind: "fixed", amount: "0" };
export function numeric(input: string) {
  const clean = input
    .trim()
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,]/g, "")
    .replace(/٫/g, ".")
    .replace(/−/g, "-");
  return /^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(clean)
    ? Number(clean)
    : NaN;
}
export function usePricing(
  initial: Pricing | null | undefined,
  creating = false,
) {
  const [formula, setFormula] = useState(creating || !!initial);
  const [base, setBase] = useState(initial ? String(initial.base) : "");
  const [rules, setRules] = useState<Record<string, Adjustment>>(() =>
    Object.fromEntries(
      (initial?.rules ?? []).map((r) => [
        ruleKey(r.field, r.value),
        { kind: r.kind, amount: String(r.amount) },
      ]),
    ),
  );
  function edit(key: string, rule: Adjustment) {
    setRules((prev) => ({ ...prev, [key]: rule }));
  }
  function renameValue(field: string, from: string, to: string) {
    setRules((prev) => {
      const old = ruleKey(field, from),
        key = ruleKey(field, to);
      const next = { ...prev };
      if (prev[old]) next[key] = prev[old];
      else delete next[key];
      delete next[old];
      return next;
    });
  }
  return { formula, setFormula, base, setBase, rules, edit, renameValue };
}
export type Settings = ReturnType<typeof usePricing>;
export function quote(settings: Settings, fields: OptionField[], rows: Rate[]) {
  const result: { pricing: Pricing | null; rows: Rate[]; error: string } = {
    pricing: null,
    rows,
    error: "",
  };
  if (!settings.formula) return result;
  try {
    const rules: PriceRule[] = [];
    for (const field of fields) {
      for (const value of field.values) {
        const rule = settings.rules[ruleKey(field.name, value)];
        if (rule) {
          const amount = numeric(rule.amount);
          if (!Number.isFinite(amount))
            throw new Error(
              "مقدار «" +
                field.name +
                " · " +
                value +
                "» را با حداکثر دو رقم اعشار وارد کنید.",
            );
          rules.push({ field: field.name, value, kind: rule.kind, amount });
        }
      }
    }
    result.pricing = validatePricing(
      { base: numeric(settings.base), rules },
      fields,
    );
    const calculate = compilePricing(result.pricing);
    result.rows = rows.map((r, i) => {
      try {
        return { ...r, price: String(calculate(r.options)) };
      } catch (e) {
        if (r.active !== false && !result.error)
          result.error = "ردیف " + fa(i + 1) + " · " + (e as Error).message;
        return { ...r, price: "" };
      }
    });
  } catch (e) {
    result.error = (e as Error).message;
    result.rows = rows.map((r) => ({ ...r, price: "" }));
  }
  return result;
}

export function PriceEditor({
  settings,
  fields,
  result,
  onMode,
  numbered = false,
  readOnly = false,
}: {
  settings: Settings;
  fields: OptionField[];
  result: ReturnType<typeof quote>;
  onMode: (formula: boolean) => void;
  numbered?: boolean;
  readOnly?: boolean;
}) {
  const { formula, base, setBase, edit, rules } = settings;
  const totals = result.rows
    .filter((r) => r.active !== false && r.price)
    .map((r) => Number(r.price));
  return (
    <div className="panel tariff">
      <div className="bar">
        <h2>{numbered && <i>۳</i>}روش قیمت‌گذاری</h2>
        {readOnly ? (
          <span className="pill">{formula ? "براساس گزینه‌ها" : "دستی"}</span>
        ) : (
          <div className="tariff-switch">
            <button
              type="button"
              aria-pressed={formula}
              onClick={() => !formula && onMode(true)}
            >
              <Calculator />
              بر اساس گزینه‌ها
            </button>
            <button
              type="button"
              aria-pressed={!formula}
              onClick={() => formula && onMode(false)}
            >
              <PenLine />
              دستی
            </button>
          </div>
        )}
      </div>
      {formula ? (
        <fieldset disabled={readOnly}>
          <div className="tariff-top">
            <label>
              قیمت پایه (تومان)
              <input
                dir="ltr"
                inputMode="numeric"
                placeholder="100000"
                value={base}
                onChange={(e) => setBase(e.target.value)}
              />
            </label>
            <div aria-live="polite">
              <small>کمترین قیمت فعال</small>
              <strong>
                {totals.length ? money(Math.min(...totals)) : "—"}
              </strong>
            </div>
            <div>
              <small>بیشترین قیمت فعال</small>
              <strong>
                {totals.length ? money(Math.max(...totals)) : "—"}
              </strong>
            </div>
          </div>
          <p>
            مبلغ‌های ثابت با قیمت پایه جمع می‌شوند، سپس مجموع درصدها و بعد
            ضریب‌ها اعمال می‌شوند. قیمت نهایی یک بار به تومان گرد می‌شود.
          </p>
          {fields.length > 0 && (
            <small>
              برای کاهش قیمت، مبلغ یا درصد منفی وارد کنید. مبلغ ثابت صفر یعنی
              بدون تغییر. ضریب ۱٫۵ یعنی یک‌ونیم برابر.
            </small>
          )}
          {fields.map((f) => (
            <div className="tariff-group" key={f.name}>
              <h3>{f.name}</h3>
              {f.values.map((v) => {
                const key = ruleKey(f.name, v);
                const { kind, amount } = rules[key] ?? neutral;
                const title = f.name + " · " + v;
                return (
                  <div key={key} className="tariff-line">
                    <span>{v}</span>
                    <select
                      aria-label={"نوع تغییر " + title}
                      value={kind}
                      onChange={(e) => {
                        const k = e.target.value as Adjustment["kind"];
                        edit(key, {
                          kind: k,
                          amount: k === "multiplier" ? "1" : "0",
                        });
                      }}
                    >
                      <option value="fixed">مبلغ ثابت (تومان)</option>
                      <option value="percent">درصد</option>
                      <option value="multiplier">ضریب</option>
                    </select>
                    <input
                      aria-label={"مقدار " + title}
                      dir="ltr"
                      value={amount}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        edit(key, { kind, amount: e.target.value })
                      }
                    />
                  </div>
                );
              })}
            </div>
          ))}
          {result.error && base.trim() && (
            <div role="alert">{result.error}</div>
          )}
        </fieldset>
      ) : (
        <p>
          قیمت هر ترکیب را در ردیف خودش ثبت کنید یا قیمت چند ترکیب را گروهی
          تغییر دهید.
        </p>
      )}
    </div>
  );
}
