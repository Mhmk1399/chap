"use client";
import { quantityField } from "@/lib/print-quantity";
import { parseRange } from "@/lib/run-range";
import { useImperativeHandle, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { OptionField, Variant } from "@/lib/types";
import { fa, money } from "@/components/store";
export type Rate = Omit<Variant, "price" | "days"> & {
  price: string;
  days: string;
};
export const draft = (v: Variant): Rate => ({
  ...v,
  active: v.active !== false,
  price: v.price ? String(v.price) : "",
  days: String(v.days),
});
function digits(value: string) {
  return value
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,\s]/g, "");
}
function number(value: string) {
  const s = digits(value);
  return /^\d*$/.test(s) ? Number(s) : NaN;
}
export const variant = (r: Rate): Variant => ({
  ...r,
  price: number(r.price),
  days: number(r.days),
});
const pageSize = 20;

export function Rates({
  revealRef,
  rows,
  fields,
  setRows,
  formula = false,
  lockStatus = false,
}: {
  revealRef?: React.Ref<(index: number) => void>;
  formula?: boolean;
  lockStatus?: boolean;
  rows: Rate[];
  fields: OptionField[];
  setRows: (rows: Rate[]) => void;
}) {
  const run = quantityField(fields);

  function computed(r: Rate) {
    const band = run && parseRange(r.options[run.name] ?? "");
    return (
      <>
        <small>
          {band
            ? r.flatFee
              ? "میانگین هر عدد در ابتدای بازه"
              : "هر عدد با گزینه‌ها"
            : "قیمت محاسبه‌شده"}
        </small>
        <b>{r.price ? money(Number(r.price) / (band ? band.min : 1)) : "—"}</b>
      </>
    );
  }
  const start = useRef<HTMLParagraphElement>(null);
  function flip(next: number) {
    go(next);
    start.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }
  const [query, search] = useState("");
  const [filter, setFilter] = useState("");
  const [page, go] = useState(0);
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("");
  const [status, setStatus] = useState("");
  const [feedback, notify] = useState("");
  useImperativeHandle(
    revealRef,
    () => (index) => {
      setFilter("");
      search("");
      go(Math.floor(index / pageSize));
    },
    [],
  );
  const [field, value] = filter ? JSON.parse(filter) : [];
  const matching = rows
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r }) =>
        (!filter || r.options[field] === value) &&
        digits(Object.values(r.options).join(" ")).includes(digits(query)),
    );
  const pages = Math.ceil(matching.length / pageSize);
  const active = rows.filter((r) => r.active).length;
  function patch(i: number, update: Partial<Rate>) {
    notify("");
    setRows(rows.map((r, j) => (i === j ? { ...r, ...update } : r)));
  }
  function apply() {
    const p = number(price),
      d = number(days);
    if (price && (!Number.isSafeInteger(p) || p < 1 || p > 1e12))
      return notify("قیمت باید عدد صحیح مثبت باشد.");
    if (days && (!Number.isSafeInteger(d) || d < 1 || d > 365))
      return notify("روز کاری باید عددی بین ۱ تا ۳۶۵ باشد.");
    const selected = new Set(matching.map(({ i }) => i));
    setRows(
      rows.map((r, i) =>
        selected.has(i)
          ? {
              ...r,
              price: price || r.price,
              days: days || r.days,
              active: status ? status === "active" : r.active,
            }
          : r,
      ),
    );
    notify(
      "تغییرات روی " +
        fa(selected.size) +
        " ترکیب اعمال شد. برای ثبت نهایی، محصول را ذخیره کنید.",
    );
    setPrice("");
    setDays("");
    setStatus("");
  }
  return (
    <div className="pricing-rates">
      <div className="bar">
        <h2>
          {formula
            ? lockStatus
              ? "زمان چاپ ترکیب‌ها"
              : "زمان چاپ و وضعیت ترکیب‌ها"
            : "قیمت و زمان چاپ"}
        </h2>
        <span className="pill">
          {fa(active)} فعال از {fa(rows.length)} ترکیب
        </span>
      </div>
      {rows.length > 1 && (
        <>
          <div className="rate-tools">
            <label className="query">
              <Search />
              <input
                aria-label="جست‌وجوی ترکیب"
                placeholder="جست‌وجوی ترکیب…"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  go(0);
                  notify("");
                }}
              />
            </label>
            <select
              aria-label="فیلتر ترکیب‌ها"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                go(0);
                notify("");
              }}
            >
              <option value="">همه گزینه‌ها</option>
              {fields.map((f) => (
                <optgroup key={f.name} label={f.name}>
                  {f.values.map((v) => (
                    <option key={v} value={JSON.stringify([f.name.trim(), v])}>
                      {f.name} · {v}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <details className="bulk">
            <summary>ویرایش گروهی</summary>
            <small>
              فقط ردیف‌های فیلترشده در همه صفحه‌ها تغییر می‌کنند. موارد خالی
              بدون تغییر می‌مانند.
            </small>
            <div>
              {!formula && (
                <label>
                  قیمت گروهی (تومان)
                  <input
                    inputMode="numeric"
                    dir="ltr"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </label>
              )}
              <label>
                روز کاری گروهی
                <input
                  inputMode="numeric"
                  dir="ltr"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
              </label>
              {!lockStatus && (
                <label>
                  وضعیت
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="">بدون تغییر</option>
                    <option value="active">فعال</option>
                    <option value="inactive">غیرفعال</option>
                  </select>
                </label>
              )}
              <button
                type="button"
                className="primary"
                disabled={!matching.length || !(price || days || status)}
                onClick={apply}
              >
                اعمال روی {fa(matching.length)} ترکیب
              </button>
            </div>
            {feedback && <small role="status">{feedback}</small>}
          </details>
        </>
      )}
      <p className="rate-info" ref={start}>
        {formula
          ? "قیمت‌ها از روی گزینه‌ها محاسبه می‌شوند."
          : "قیمت کل هر تیراژ را وارد کنید."}{" "}
        {!lockStatus && "ترکیب غیرفعال در فروشگاه نمایش داده نمی‌شود."}
      </p>
      {!matching.length && <p className="empty">ترکیبی پیدا نشد.</p>}
      {matching
        .slice(page * pageSize, (page + 1) * pageSize)
        .map(({ r, i }) => (
          <div key={i} data-rate-index={i} className="rate-line">
            <div>
              <small>ردیف {fa(i + 1)}</small>
              <b>{Object.values(r.options).join(" · ") || "محصول ساده"}</b>
            </div>
            {formula ? (
              <div className="computed">{computed(r)}</div>
            ) : (
              <label>
                قیمت (تومان)
                <input
                  inputMode="numeric"
                  dir="ltr"
                  data-rate-input="price"
                  aria-label={"قیمت ردیف " + (i + 1)}
                  value={r.price}
                  onChange={(e) => patch(i, { price: e.target.value })}
                />
              </label>
            )}
            <label>
              روز کاری
              <input
                inputMode="numeric"
                dir="ltr"
                data-rate-input="days"
                aria-label={"روز کاری ردیف " + (i + 1)}
                value={r.days}
                onChange={(e) => patch(i, { days: e.target.value })}
              />
            </label>
            {lockStatus ? (
              <small>{r.active ? "فعال" : "غیرفعال"}</small>
            ) : (
              <label className="actions">
                <input
                  type="checkbox"
                  aria-label={"فعال ردیف " + (i + 1)}
                  checked={r.active}
                  onChange={(e) => patch(i, { active: e.target.checked })}
                />
                {r.active ? "فعال" : "غیرفعال"}
              </label>
            )}
          </div>
        ))}
      {pages > 1 && (
        <div className="bar">
          <button type="button" disabled={!page} onClick={() => flip(page - 1)}>
            <ChevronRight />
            قبلی
          </button>
          صفحه {fa(page + 1)} از {fa(pages)}
          <button
            type="button"
            disabled={page + 1 === pages}
            onClick={() => flip(page + 1)}
          >
            بعدی
            <ChevronLeft />
          </button>
        </div>
      )}
    </div>
  );
}
