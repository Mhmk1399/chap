import { useRef, useState, useEffect } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { fa, money } from "@/components/store";
import { runNumber } from "@/lib/product-runs";
import { parseRange, rangeLabel, validateRunValues } from "@/lib/run-range";
import { digitsOnly } from "@/lib/print-quantity";
import { MAX_PRICE } from "@/lib/pricing";
import { numeric, type Settings } from "./price-editor";
import { MAX_VARIANTS } from "@/lib/variants";
import s from "./print-runs.module.css";

function integer(raw: string) {
  const text = digitsOnly(raw);
  return /^\d+$/.test(text) && Number.isSafeInteger(Number(text))
    ? Number(text)
    : 0;
}
export function RunActions({ choose }: { choose: (band: boolean) => void }) {
  return (
    <div className={s.shortcuts} role="group" aria-label="افزودن تعرفه تیراژ">
      <button type="button" onClick={() => choose(true)}>
        <Plus size={16} />
        نرخ بازه‌ای
      </button>
      <button type="button" onClick={() => choose(false)}>
        <Plus size={16} />
        قیمت ثابت تعداد
      </button>
    </div>
  );
}
export function PrintRuns({
  band,
  setBand,
  pending,
  values,
  settings,
  enable,
  change,
}: {
  band: boolean;
  setBand: (value: boolean) => void;
  pending: (v: boolean) => void;
  values: string[];
  settings: Settings;
  enable: () => void;
  change: (values: string[], from?: string, to?: string) => void;
}) {
  const [count, setCount] = useState("");
  const [end, setEnd] = useState("");

  const [amount, setAmount] = useState("");
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [sample, setSample] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const priced = settings.formula && settings.tiered;
  const min = integer(count),
    max = band ? integer(end) : min,
    price = integer(amount);
  const valid =
    !!min &&
    (!band || max > min) &&
    !!price &&
    price <= MAX_PRICE / (band ? max : 1);
  const example = sample === undefined ? min : integer(sample);
  const changed = !!(editing || amount || count || end);
  useEffect(() => pending(priced && changed), [priced, changed, pending]);
  function reset() {
    setCount("");
    setEnd("");
    setAmount("");
    setEditing("");
    setError("");
    setSample(undefined);
  }
  function commit() {
    if (!min || (band && max <= min))
      return setError(
        band
          ? "پایان بازه باید بیشتر از شروع باشد. برای یک تعداد مشخص، قیمت ثابت را انتخاب کنید."
          : "تعداد چاپ را به‌صورت عدد صحیح مثبت وارد کنید.",
      );
    if (!valid)
      return setError(
        !price
          ? "مبلغ را به تومان و بدون اعشار وارد کنید."
          : "جمع سفارش از حداکثر مبلغ مجاز بیشتر است.",
      );
    const value = band
      ? rangeLabel(min, max)
      : editing && !parseRange(editing) && runNumber(editing) === min
        ? editing
        : min + " عدد";
    const next = [...values.filter((v) => v !== editing), value].sort(
      (a, b) => runNumber(a) - runNumber(b),
    );
    try {
      validateRunValues(next);
    } catch (e) {
      return setError((e as Error).message);
    }
    change(next, editing, value);
    settings.updateRun(value, { base: String(price) });
    reset();
    input.current?.focus();
  }
  return (
    <section id="print-tariffs" className={"panel " + s.runs}>
      <div className={s.heading}>
        <h2>
          <i>۲</i>تیراژ و قیمت پایه
        </h2>
        {priced && (
          <div className={s.switcher}>
            {[true, false].map((ranged) => (
              <button
                type="button"
                key={String(ranged)}
                aria-pressed={band === ranged}
                onClick={() => {
                  if (band !== ranged) {
                    setBand(ranged);
                    setAmount("");
                    setEnd("");
                    setSample(undefined);
                    setError("");
                  }
                }}
              >
                {ranged ? "نرخ هر عدد در بازه" : "قیمت کل تعداد ثابت"}
              </button>
            ))}
          </div>
        )}
      </div>
      {!priced ? (
        <>
          <p>
            این محصول از{" "}
            {settings.formula ? "قیمت پایه مشترک" : "قیمت‌گذاری دستی"} استفاده
            می‌کند. برای تعریف{" "}
            {band ? "نرخ هر عدد در بازه" : "مبلغ کل برای تعداد ثابت"}،
            قیمت‌گذاری بر اساس تیراژ را فعال کنید.
          </p>
          <button
            className="primary"
            type="button"
            onClick={() => {
              if (
                confirm(
                  "قیمت‌ها با نرخ هر تیراژ و هزینه گزینه‌ها محاسبه خواهند شد. پیش از ذخیره همه نرخ‌ها را بررسی کنید. ادامه می‌دهید؟",
                )
              )
                enable();
            }}
          >
            فعال‌سازی قیمت‌گذاری بر اساس تیراژ
          </button>
        </>
      ) : (
        <>
          <p>
            {band
              ? "هر دو سر بازه شامل همین نرخ‌اند. مشتری می‌تواند هر تعدادی بین این دو عدد سفارش دهد."
              : "تعداد دقیق و مبلغ کل چاپ ساده را وارد کنید. مبلغ دوباره در تعداد ضرب نمی‌شود."}
          </p>
          <div
            className={s.entry}
            data-range={band}
            onChange={() => setError("")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                commit();
              }
            }}
          >
            <label>
              {band ? "از تعداد" : "تعداد چاپ"}
              <input
                ref={input}
                inputMode="numeric"
                dir="ltr"
                value={count}
                placeholder="۱۰۰۰"
                onChange={(e) => {
                  setCount(e.target.value);
                  setSample(undefined);
                }}
              />
            </label>
            {band && (
              <label>
                تا تعداد
                <input
                  inputMode="numeric"
                  dir="ltr"
                  value={end}
                  placeholder="۱۵۰۰"
                  onChange={(e) => {
                    setEnd(e.target.value);
                    setSample(undefined);
                  }}
                />
              </label>
            )}
            <label className={s.amount}>
              {band ? "قیمت هر عدد (تومان)" : "قیمت کل (تومان)"}
              <input
                inputMode="numeric"
                dir="ltr"
                value={amount}
                placeholder={band ? "۱۰٬۰۰۰" : "۱۰٬۰۰۰٬۰۰۰"}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={!editing && values.length >= MAX_VARIANTS}
              onClick={commit}
            >
              {editing ? <Check /> : <Plus />}
              {editing ? "ثبت ویرایش" : band ? "افزودن بازه" : "افزودن تیراژ"}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          {band && (
            <div className={s.preview}>
              {valid ? (
                <>
                  <label>
                    نمونه سفارش
                    <input
                      inputMode="numeric"
                      dir="ltr"
                      value={sample ?? String(min)}
                      aria-label="تعداد نمونه سفارش"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setSample(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                    />{" "}
                    عدد
                  </label>
                  <span aria-live="polite">
                    {example >= min && example <= max ? (
                      <>
                        <bdi dir="ltr">
                          {fa(example)} × {fa(price)}
                        </bdi>{" "}
                        = <strong>{money(example * price)}</strong>
                      </>
                    ) : (
                      "بین " + fa(min) + " و " + fa(max) + " عدد وارد کنید."
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span>نمونه محاسبه برای بازه ۱٬۰۰۰ تا ۱٬۵۰۰ عدد</span>
                  <span>
                    <bdi dir="ltr">۱٬۲۰۰ × ۱۰٬۰۰۰</bdi> ={" "}
                    <strong>۱۲٬۰۰۰٬۰۰۰ تومان</strong>
                  </span>
                </>
              )}
            </div>
          )}
          {!band && (
            <div className={s.preview} aria-live="polite">
              <span>
                {valid ? fa(min) + " عدد" : "نمونه برای ۵۰۰ عدد"} · جمع پایه{" "}
                <strong>{money(valid ? price : 450000)}</strong>
              </span>
              <span>
                هر عدد حدود {money(valid ? Math.round(price / min) : 900)}
              </span>
            </div>
          )}
          {changed && (
            <button type="button" className="plain" onClick={reset}>
              انصراف
            </button>
          )}
        </>
      )}
      {values.length > 0 ? (
        <div className={s.list} aria-live="polite">
          {values.map((v) => {
            const bounds = parseRange(v),
              base = numeric(settings.runs.get(v)?.base ?? "");
            return (
              <div key={v} className={s.row} data-editing={editing === v}>
                <div>
                  <small>{bounds ? "بازه تیراژ" : "تیراژ ثابت"}</small>
                  <b>
                    {bounds
                      ? fa(bounds.min) + " تا " + fa(bounds.max) + " عدد"
                      : v}
                  </b>
                </div>
                {priced && (
                  <>
                    <div>
                      <small>{bounds ? "قیمت هر عدد" : "مبلغ کل"}</small>
                      <b>{base > 0 ? money(base) : "تعیین نشده"}</b>
                    </div>
                    <div className={s.actions}>
                      <button
                        type="button"
                        aria-label={"ویرایش تیراژ " + v}
                        onClick={() => {
                          setBand(!!bounds);
                          setEditing(v);
                          setCount(String(runNumber(v)));
                          setEnd(bounds ? String(bounds.max) : "");
                          setAmount(settings.runs.get(v)?.base ?? "");
                          setError("");
                          setSample(undefined);
                          input.current?.focus();
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        type="button"
                        aria-label={"حذف تیراژ " + v}
                        onClick={() => {
                          if (
                            confirm(
                              "تیراژ " + v + " و قیمت‌های اختصاصی آن حذف شود؟",
                            )
                          ) {
                            change(values.filter((x) => x !== v));
                            settings.setRuns((prev) => {
                              const next = new Map(prev);
                              next.delete(v);
                              return next;
                            });
                            if (editing === v) reset();
                          }
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <small>اگر محصول تیراژ ندارد، این بخش را خالی بگذارید.</small>
      )}
    </section>
  );
}
