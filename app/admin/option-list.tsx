"use client";
import { useRef, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { fa } from "@/components/store";
import { PriceHint } from "./price-guide";
import { checkAmount } from "@/lib/pricing";
import {
  neutral,
  AmountOptions,
  changeMethod,
  numeric,
  ruleKey,
  type Adjustment,
  type Settings,
} from "./price-editor";
import { MAX_VARIANTS } from "@/lib/variants";

function effect(rule: Adjustment) {
  const n = numeric(rule.amount);
  if (!Number.isFinite(n)) return "بررسی قیمت";
  if (rule.kind === "multiplier") return "× " + fa(n);
  if (!n) return "بدون تغییر";
  return (
    (n > 0 ? "+" : "−") +
    fa(Math.abs(n)) +
    (rule.kind === "unit"
      ? " تومان / عدد"
      : rule.kind === "order"
        ? " تومان / سفارش"
        : rule.kind === "fixed"
          ? " تومان"
          : "٪")
  );
}
export function OptionList({
  ranged,
  shared,
  settings,
  field,
  enable,
  title,
  values,
  change,
}: {
  ranged: boolean;
  shared: boolean;
  field: string;
  settings: Settings;
  enable: () => void;
  title: string;
  values: string[];
  change: (values: string[], rename?: { from: string; to: string }) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [editing, edit] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [adjustment, setAdjustment] = useState<Adjustment | null>(null);
  const current = (value: string) =>
    settings.rules[ruleKey(field, value)] ?? neutral;
  const rule =
    adjustment ?? (editing === null ? neutral : current(values[editing]));
  function setPrice(next: Adjustment) {
    setAdjustment(next);
    setError("");
    input.current?.setCustomValidity("ابتدا تغییر گزینه را ثبت یا لغو کنید.");
  }
  function write(text: string, pending = true) {
    setDraft(text);
    setError("");
    input.current?.setCustomValidity(
      pending && (text.trim() || adjustment)
        ? "ابتدا گزینه را ثبت یا لغو کنید."
        : "",
    );
  }
  function focus() {
    const node = input.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.select();
    const rect = node.getBoundingClientRect();
    if (rect.top < 50 || rect.bottom > window.innerHeight - 110)
      node.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  function reset() {
    edit(null);
    setAdjustment(null);
    write("", false);
    input.current?.focus({ preventScroll: true });
  }
  function commit() {
    const text = draft.trim();
    if (
      !text ||
      values.some((v, i) => i !== editing && v === text) ||
      (editing === null && values.length >= MAX_VARIANTS)
    ) {
      setError(
        !text
          ? "نام گزینه را وارد کنید."
          : values.includes(text)
            ? "این گزینه قبلاً اضافه شده است."
            : "حداکثر ۲٬۰۰۰ گزینه مجاز است.",
      );
      focus();
      return;
    }
    if (settings.formula) {
      if (!field) {
        setError("ابتدا نام ویژگی را وارد کنید.");
        return;
      }
      try {
        checkAmount(rule.kind, numeric(rule.amount));
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    if (editing === null) change([...values, text]);
    else if (text !== values[editing])
      change(
        values.map((v, i) => (i === editing ? text : v)),
        { from: values[editing], to: text },
      );
    if (settings.formula) settings.edit(ruleKey(field, text), rule);
    reset();
  }
  return (
    <div className="option-list" role="group" aria-label={"گزینه‌های " + title}>
      <div className="option-heading">
        <b>گزینه‌ها</b>
        <span role="status">{fa(values.length)} گزینه</span>
      </div>
      {settings.formula && shared && (
        <small>
          {ranged
            ? "حالت خودکار در بازه برای هر عدد و در تعداد ثابت برای کل تیراژ است. "
            : "این مبلغ برای همه تیراژهاست. "}
          برای تعیین هزینه جداگانه، تب قیمت‌گذاری را باز کنید.
        </small>
      )}
      {!settings.formula && (
        <div className="option-manual">
          قیمت هر ترکیب به‌صورت دستی وارد می‌شود.
          <button type="button" className="plain" onClick={enable}>
            فعال‌سازی قیمت‌گذاری بر اساس گزینه‌ها
          </button>
        </div>
      )}
      <div
        className="option-entry"
        onKeyDown={(e) => {
          if (
            !(e.target instanceof HTMLInputElement) ||
            e.nativeEvent.isComposing
          )
            return;
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            reset();
          }
        }}
      >
        <label className="option-name">
          نام گزینه
          <input
            ref={input}
            aria-label={"نام گزینه برای " + title}
            value={draft}
            onChange={(e) => write(e.target.value)}
            placeholder="مثلاً گلاسه"
            maxLength={120}
            aria-invalid={!!error}
          />
        </label>
        {settings.formula && (
          <>
            <label>
              نوع تغییر
              <select
                aria-label={"نوع اثر قیمت برای " + title}
                value={rule.kind}
                onChange={(e) => {
                  const kind = e.target.value as Adjustment["kind"];
                  setPrice(changeMethod(rule, kind));
                }}
              >
                <AmountOptions />
                <option value="percent">درصد</option>
                <option value="multiplier">ضریب</option>
              </select>
            </label>
            <label>
              اثر قیمت{" "}
              {["fixed", "unit", "order"].includes(rule.kind)
                ? "(تومان)"
                : rule.kind === "percent"
                  ? "(٪)"
                  : "(×)"}
              <input
                aria-label={"اثر قیمت برای " + title}
                dir="ltr"
                inputMode="decimal"
                onFocus={(e) => e.target.select()}
                value={rule.amount}
                onChange={(e) => setPrice({ ...rule, amount: e.target.value })}
              />
            </label>
          </>
        )}
        <div className="option-controls">
          <button type="button" className="primary" onClick={commit}>
            {editing === null ? (
              <>
                <Plus />
                افزودن گزینه
              </>
            ) : (
              <>
                <Check />
                ذخیره تغییر
              </>
            )}
          </button>
          {(editing !== null || draft || adjustment) && (
            <button
              type="button"
              aria-label="لغو تغییر گزینه"
              title="لغو"
              onClick={reset}
            >
              <X />
            </button>
          )}
        </div>
      </div>
      {settings.formula && (
        <PriceHint
          kind={rule.kind}
          amount={numeric(rule.amount)}
          base={numeric(settings.base)}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {values.length > 0 && (
        <ul>
          {values.map((value, i) => (
            <li key={value} className={editing === i ? "editing" : ""}>
              <span>{value}</span>
              {settings.formula && (
                <bdi className="option-effect" dir="ltr">
                  {effect(current(value))}
                </bdi>
              )}
              <button
                type="button"
                title="ویرایش"
                aria-label={"ویرایش گزینه " + value}
                onClick={() => {
                  if (
                    (adjustment ||
                      (draft.trim() && draft !== values[editing ?? -1])) &&
                    !confirm("تغییر ثبت‌نشده کنار گذاشته شود؟")
                  )
                    return;
                  setAdjustment(null);
                  edit(i);
                  write(value, false);
                  focus();
                }}
              >
                <Pencil />
              </button>
              <button
                type="button"
                title="حذف"
                aria-label={"حذف گزینه " + value}
                onClick={() => {
                  if (
                    !confirm(
                      "گزینه «" + value + "» و ترکیب‌های مربوط به آن حذف شوند؟",
                    )
                  )
                    return;
                  if (editing === i) reset();
                  else if (editing !== null && editing > i) edit(editing - 1);
                  change(values.filter((_, index) => index !== i));
                }}
              >
                <Trash2 />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
