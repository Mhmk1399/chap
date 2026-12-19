import { useRef, useState, useEffect } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { runNumber } from "@/lib/product-runs";
import { MAX_PRICE } from "@/lib/pricing";
import { numeric, type Settings } from "./price-editor";
import { MAX_VARIANTS } from "@/lib/variants";

export function PrintRuns({
  pending,
  values,
  settings,
  enable,
  change,
}: {
  pending: (v: boolean) => void;
  values: string[];
  settings: Settings;
  enable: () => void;
  change: (values: string[], from?: string, to?: string) => void;
}) {
  const [count, setCount] = useState("");
  const [amount, setAmount] = useState("");
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const priced = settings.formula && settings.tiered;
  useEffect(
    () => pending(priced && !!(editing || amount || count)),
    [priced, editing, amount, count, pending],
  );
  function reset() {
    setCount("");
    setAmount("");
    setEditing("");
    setError("");
  }
  function commit() {
    const n = runNumber(count),
      base = numeric(amount);
    if (!n || values.some((v) => v !== editing && runNumber(v) === n))
      return setError("تیراژ باید عدد صحیح مثبت و غیرتکراری باشد.");
    if (!Number.isSafeInteger(base) || base < 1 || base > MAX_PRICE)
      return setError("قیمت پایه کل تیراژ را به تومان وارد کنید.");
    const value = editing && runNumber(editing) === n ? editing : n + " عدد";
    change(
      editing
        ? values.map((v) => (v === editing ? value : v))
        : [...values, value],
      editing,
      value,
    );
    settings.updateRun(value, { base: String(base) });
    reset();
    input.current?.focus();
  }
  return (
    <section className="panel print-runs">
      <h2>
        <i>۲</i>تیراژ و قیمت پایه
      </h2>
      <p>
        تعداد و قیمت کل چاپ ساده را برای هر تیراژ وارد کنید. هزینه روکش، برش و
        سایر خدمات در جدول قیمت‌گذاری اضافه می‌شود.
      </p>
      {!priced && (
        <div className="bar">
          <p>
            این محصول از {settings.formula ? "پایه مشترک" : "قیمت‌گذاری دستی"}{" "}
            استفاده می‌کند. با تغییر روش، قیمت ترکیب‌ها از روی پایه و هزینه
            گزینه‌ها محاسبه می‌شود.
          </p>
          <button
            className="plain"
            type="button"
            onClick={() => {
              if (
                confirm(
                  "روش قیمت‌گذاری تغییر کند؟ قبل از ذخیره، قیمت هر تیراژ و هزینه گزینه‌ها را بررسی کنید.",
                )
              )
                enable();
            }}
          >
            فعال‌سازی قیمت پایه هر تیراژ
          </button>
        </div>
      )}
      {priced && (
        <div
          className="run-entry"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              commit();
            }
          }}
        >
          <label>
            تعداد چاپ
            <input
              dir="ltr"
              ref={input}
              inputMode="numeric"
              placeholder="500"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
          <label>
            قیمت پایه کل (تومان)
            <input
              dir="ltr"
              inputMode="numeric"
              placeholder="100000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={!editing && values.length >= MAX_VARIANTS}
            onClick={commit}
          >
            <Plus />
            {editing ? "ثبت ویرایش" : "افزودن تیراژ"}
          </button>
          {(editing || amount || count) && (
            <button type="button" className="plain" onClick={reset}>
              انصراف
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="run-list" aria-live="polite">
        {values.map((v) => (
          <div key={v}>
            <b>{v}</b>
            {priced && (
              <>
                <label>
                  قیمت پایه (تومان)
                  <input
                    aria-label={"پایه چاپ " + v}
                    value={settings.runs.get(v)?.base ?? ""}
                    dir="ltr"
                    inputMode="numeric"
                    onChange={(e) =>
                      settings.updateRun(v, { base: e.target.value })
                    }
                  />
                </label>
                <button
                  type="button"
                  aria-label={"ویرایش تیراژ " + v}
                  onClick={() => {
                    setEditing(v);
                    setCount(String(runNumber(v)));
                    setAmount(settings.runs.get(v)?.base ?? "");
                    setError("");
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
                      confirm("تیراژ " + v + " و قیمت‌های اختصاصی آن حذف شود؟")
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
              </>
            )}
          </div>
        ))}
      </div>
      {!values.length && (
        <small>برای محصول بدون تیراژ، این بخش را خالی بگذارید.</small>
      )}
    </section>
  );
}
