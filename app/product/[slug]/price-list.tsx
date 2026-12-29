"use client";
import { useState, useRef, useEffect, useId } from "react";
import {
  Check,
  ChevronLeft,
  ChevronDown,
  Search,
  RotateCcw,
  X,
} from "lucide-react";
import { parseRange, rangeTotal, rangeRate } from "@/lib/run-range";
import type { OptionField, Variant } from "@/lib/types";
import { fa, money } from "@/components/store";
import {
  quantityField,
  bestPrintRun,
  digitsOnly,
  comparePrintRuns,
  savingsLabel,
} from "@/lib/print-quantity";
import s from "./price-list.module.css";

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,‌]/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک");
function FeatureFilter({
  field,
  selected,
  counts,
  onChange,
}: {
  field: OptionField;
  selected?: Set<string>;
  counts: Map<string, number>;
  onChange: (next: Set<string>) => void;
}) {
  const { name, values } = field;
  const [open, setOpen] = useState(false);
  const [query, search] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const chosen = Array.from(selected ?? []);
  const label =
    chosen.length > 2
      ? fa(chosen.length) + " گزینه"
      : chosen.join("، ") || "همه";
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (e.target instanceof Node && !root.current?.contains(e.target))
        setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  const visible = open
    ? values.filter((v) => normalize(v).includes(normalize(query.trim())))
    : [];
  return (
    <div
      ref={root}
      className={s.filter}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          close();
        }
      }}
    >
      <span>{name}</span>
      <button
        type="button"
        ref={trigger}
        className={s.trigger}
        aria-label={"فیلتر " + name}
        title={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-selected={!!chosen.length}
        onClick={() => {
          search("");
          setOpen(!open);
        }}
      >
        <span>{label}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={"گزینه‌های " + name}
          className={s.dropdown}
        >
          {values.length > 6 && (
            <input
              type="search"
              placeholder="جست‌وجو در گزینه‌ها"
              aria-label={"جست‌وجو در " + name}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          )}
          <div className={s.values}>
            {visible.map((value) => {
              const checked = selected?.has(value) ?? false;
              return (
                <label key={value}>
                  <input
                    type="checkbox"
                    aria-label={value}
                    checked={checked}
                    disabled={!checked && !counts.has(value)}
                    onChange={() => {
                      const next = new Set(selected);
                      if (checked) next.delete(value);
                      else next.add(value);
                      onChange(next);
                    }}
                  />
                  <span>{value}</span>
                  <small>({fa(counts.get(value) ?? 0)})</small>
                </label>
              );
            })}
            {!visible.length && <p role="status">گزینه‌ای پیدا نشد.</p>}
          </div>
          <div className={s.footer}>
            <button
              type="button"
              disabled={!chosen.length}
              onClick={() => onChange(new Set())}
            >
              پاک کردن
            </button>
            <button type="button" onClick={close}>
              تأیید
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Amount({
  label,
  amount,
  fallback,
  invalid,
  update,
}: {
  label: string;
  amount: number;
  fallback: number;
  invalid: boolean;
  update: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label>
      {label} (تومان)
      <input
        type="text"
        inputMode="numeric"
        dir="ltr"
        aria-label={label + " به تومان"}
        aria-invalid={invalid}
        value={draft ?? fa(amount)}
        onFocus={(e) => {
          e.currentTarget.select();
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onChange={(e) => {
          const text = digitsOnly(e.target.value);
          if (!/^\d{0,13}$/.test(text)) return;
          setDraft(text);
          update(text ? Number(text) : fallback);
        }}
      />
    </label>
  );
}

export function PriceList({
  title,
  fields,
  rows,
  selected,
  quantity,
  onPick,
  busy,
}: {
  title: string;
  fields: OptionField[];
  rows: Variant[];
  selected?: Variant;
  quantity?: number;
  onPick: (v: Variant, n?: number) => void;
  busy: boolean;
}) {
  const [query, search] = useState("");
  const [sort, order] = useState("default");
  const [limit, show] = useState(30);
  const [filters, setFilters] = useState<Record<string, Set<string>>>({});
  const runName = quantityField(fields)?.name;
  const bands = new Map<Variant, { min: number; max: number }>();
  const amounts = rows.map((v) => {
    const band = runName && parseRange(v.options[runName]);
    if (runName && band) bands.set(v, band);
    return v.price;
  });
  const first = Math.min(...amounts),
    last = Math.max(
      ...amounts,
      ...Array.from(bands, ([v, band]) => rangeTotal(v, runName!, band.max)),
    );
  const [[low, high], setRange] = useState([first, last]);
  const [[floor, ceiling], setDomain] = useState([first, last]);
  const span = ceiling - floor;
  const ranged = low !== first || high !== last;
  const invalid = low > high;
  function range(min: number, max: number) {
    setRange([min, max]);
    show(30);
  }
  function resetRange() {
    setDomain([first, last]);
    range(first, last);
  }
  function manual(min: number, max: number) {
    setDomain([Math.min(first, min, max), Math.max(last, min, max)]);
    range(min, max);
  }
  const activeFilters = Object.entries(filters).filter(
    ([, values]) => values.size,
  );
  const terms = normalize(query).trim().split(/\s+/);
  const counts = fields.map(() => new Map<string, number>());
  // Keep each band as one row. The displayed count must fit both budget bounds.
  const quantities = new Map<Variant, number>();
  function total(v: Variant, n = quantities.get(v)) {
    return n && bands.has(v) ? rangeTotal(v, runName!, n) : v.price;
  }
  const matches = rows.filter((v) => {
    const { options, price } = v;
    const band = bands.get(v);
    if (band) {
      const unit = rangeRate(v, band.min),
        fee = v.flatFee ?? 0;
      const min = Math.max(band.min, Math.ceil((low - fee) / unit));
      const max = Math.min(band.max, Math.floor((high - fee) / unit));
      if (min > max) return false;
      quantities.set(
        v,
        quantity && quantity >= min && quantity <= max ? quantity : min,
      );
    } else if (price < low || price > high) return false;
    if (query.trim()) {
      const text = normalize(Object.values(options).join(" "));
      if (
        !terms.every(
          (t) =>
            text.includes(t) ||
            (band &&
              /^\d+$/.test(t) &&
              Number(t) >= band.min &&
              Number(t) <= band.max),
        )
      )
        return false;
    }
    // Count alternatives against all filters except the field being changed.
    let mismatch: string | undefined;
    for (const [name, values] of activeFilters) {
      if (values.has(options[name])) continue;
      if (mismatch !== undefined) return false;
      mismatch = name;
    }
    fields.forEach(({ name }, i) => {
      if (mismatch !== undefined && mismatch !== name) return;
      const value = options[name];
      counts[i].set(value, (counts[i].get(value) ?? 0) + 1);
    });
    return mismatch === undefined;
  });
  function reset() {
    search("");
    setFilters({});
    resetRange();
  }
  const best = bestPrintRun(fields, matches, high);
  const runs = comparePrintRuns(fields, rows, quantities);
  const units = new Set(
    Array.from(runs.values()).flatMap((run) => (run ? [run.unit] : [])),
  );
  const unitTitle =
    units.size === 1 ? "قیمت هر " + Array.from(units)[0] : "قیمت واحد";
  if (sort === "unit")
    matches.sort(
      (a, b) =>
        (runs.get(a)?.unitPrice ?? Infinity) -
          (runs.get(b)?.unitPrice ?? Infinity) || a.price - b.price,
    );

  if (sort === "cheap") matches.sort((a, b) => total(a) - total(b));
  if (sort === "fast") matches.sort((a, b) => a.days - b.days);
  return (
    <section id="prices" className={s.prices} aria-labelledby="list-title">
      <div className={s.toolbar}>
        <div>
          <h2 id="list-title">لیست قیمت {title}</h2>
          <p role="status">
            {fa(matches.length)} از {fa(rows.length)} ترکیب · قیمت‌ها به تومان
            {!!bands.size && (
              <>
                <br />
                قیمت کل برای تعداد انتخابی شما یا کمترین تعداد مجاز هر بازه
                محاسبه می‌شود.
              </>
            )}
          </p>
        </div>
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="جست‌وجو در قیمت‌ها"
            placeholder="جست‌وجوی مشخصات یا تیراژ"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              show(30);
            }}
          />
        </label>
        <select
          aria-label="ترتیب قیمت‌ها"
          value={sort}
          onChange={(e) => {
            order(e.target.value);
            show(30);
          }}
        >
          <option value="default">ترتیب پیش‌فرض</option>
          <option value="cheap">کمترین قیمت کل</option>
          {units.size === 1 && <option value="unit">کمترین {unitTitle}</option>}
          <option value="fast">سریع‌ترین چاپ</option>
        </select>
      </div>
      <div className={s.filters} role="group" aria-label="فیلتر ویژگی‌ها">
        {fields.map((field, i) => (
          <FeatureFilter
            key={field.name}
            field={field}
            counts={counts[i]}
            selected={filters[field.name]}
            onChange={(next) => {
              setFilters((prev) => ({ ...prev, [field.name]: next }));
              show(30);
            }}
          />
        ))}
        {last > first && (
          <div className={s.range} role="group" aria-label="بازه قیمت">
            <div className={s.bounds}>
              <Amount
                label="حداقل قیمت"
                amount={low}
                fallback={first}
                invalid={invalid}
                update={(v) => manual(v, high)}
              />
              <Amount
                label="حداکثر قیمت"
                amount={high}
                fallback={last}
                invalid={invalid}
                update={(v) => manual(low, v)}
              />
            </div>
            <div
              dir="ltr"
              className={s.slider}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const box = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - box.left;
                const width = box.width - 48;
                const at = (offset: number) =>
                  Math.min(
                    ceiling,
                    Math.max(
                      floor,
                      floor + Math.round(((x - offset) * span) / width),
                    ),
                  );
                if (
                  x <
                  24 + (width * (low - floor + (high - floor))) / (2 * span)
                )
                  range(Math.min(high, at(12)), high);
                else range(low, Math.max(low, at(36)));
              }}
            >
              <div className={s.track} data-invalid={invalid}>
                <div
                  style={{
                    left: ((low - floor) / span) * 100 + "%",
                    right: ((ceiling - high) / span) * 100 + "%",
                  }}
                />
              </div>
              <input
                type="range"
                min={floor}
                max={ceiling}
                value={low}
                aria-label="حداقل قیمت"
                aria-valuetext={money(low)}
                onChange={(e) =>
                  range(Math.min(high, e.target.valueAsNumber), high)
                }
              />
              <input
                type="range"
                min={floor}
                max={ceiling}
                value={high}
                aria-label="حداکثر قیمت"
                aria-valuetext={money(high)}
                onChange={(e) =>
                  range(low, Math.max(low, e.target.valueAsNumber))
                }
              />
            </div>
          </div>
        )}
        {invalid ? (
          <p role="alert" className={s.feedback}>
            حداقل قیمت باید کمتر از حداکثر یا برابر آن باشد.
          </p>
        ) : best ? (
          <div className={s.suggestion}>
            <div role="status">
              <strong>
                بیشترین تیراژ در این بازه · {fa(best.quantity)} {best.unit}
              </strong>
              <span>
                {Object.values(best.row.options).join("، ")} ·{" "}
                {money(total(best.row, best.quantity))}
              </span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPick(best.row, best.quantity)}
            >
              انتخاب این ترکیب <ChevronLeft size={16} />
            </button>
          </div>
        ) : null}
        <div className={s.filterActions}>
          {(ranged || activeFilters.length > 0) && (
            <div
              className={s.tags}
              role="group"
              aria-label="فیلترهای انتخاب‌شده"
            >
              {ranged && (
                <button
                  type="button"
                  aria-label="حذف فیلتر قیمت"
                  onClick={() => resetRange()}
                >
                  <span>
                    از {fa(low)} تا {money(high)}
                  </span>
                  <X size={15} aria-hidden="true" />
                </button>
              )}
              {activeFilters.flatMap(([name, values]) =>
                Array.from(values, (value) => (
                  <button
                    type="button"
                    key={JSON.stringify([name, value])}
                    aria-label={"حذف فیلتر " + name + " " + value}
                    onClick={() => {
                      setFilters((prev) => {
                        const next = new Set(prev[name]);
                        next.delete(value);
                        return { ...prev, [name]: next };
                      });
                      show(30);
                    }}
                  >
                    <span>
                      {name} · <bdi>{value}</bdi>
                    </span>
                    <X size={15} aria-hidden="true" />
                  </button>
                )),
              )}
            </div>
          )}
          <button
            type="button"
            disabled={!ranged && !activeFilters.length && !query}
            onClick={reset}
          >
            <RotateCcw size={15} />
            پاک کردن فیلترها
          </button>
        </div>
      </div>
      {matches.length ? (
        <div className={s.scroll}>
          <table aria-label={"قیمت ترکیب‌های " + title}>
            <thead>
              <tr>
                {fields.map((f) => (
                  <th key={f.name} scope="col">
                    {f.name}
                  </th>
                ))}
                <th scope="col">زمان چاپ</th>
                <th scope="col">قیمت کل</th>
                {units.size > 0 && <th scope="col">{unitTitle}</th>}
                <th scope="col">انتخاب</th>
              </tr>
            </thead>
            <tbody>
              {matches.slice(0, limit).map((v) => {
                const n = quantities.get(v);
                const active =
                  v.sku === selected?.sku && (!n || n === quantity);
                const run = runs.get(v);
                return (
                  <tr
                    key={v.sku}
                    data-active={active}
                    onClick={() => {
                      if (!busy) onPick(v, n);
                    }}
                  >
                    {fields.map((f) => (
                      <td key={f.name} data-label={f.name}>
                        {f.name === runName && bands.has(v)
                          ? fa(bands.get(v)!.min) +
                            " تا " +
                            fa(bands.get(v)!.max) +
                            " عدد"
                          : v.options[f.name]}
                      </td>
                    ))}
                    <td data-label="زمان چاپ">{fa(v.days)} روز کاری</td>
                    <td className={s.totalPrice} data-label="قیمت کل">
                      <strong>{money(total(v))}</strong>
                      {n && <small>برای {fa(n)} عدد</small>}
                    </td>
                    {units.size > 0 && (
                      <td className={s.unitPrice} data-label={unitTitle}>
                        {run ? (
                          <>
                            {money(run.unitPrice)}
                            {units.size > 1 && " برای هر " + run.unit}
                            {run.comparison && (
                              <small
                                className={s.savings}
                                data-saving={run.comparison.percent > 0}
                              >
                                <span>
                                  {savingsLabel(run.comparison.percent)} ·{" "}
                                  <bdi>
                                    {money(
                                      Math.abs(
                                        Math.round(
                                          (run.comparison.amount *
                                            (n ?? run.quantity)) /
                                            run.quantity,
                                        ),
                                      ),
                                    )}
                                  </bdi>
                                </span>
                                نسبت به {fa(run.comparison.quantity)} {run.unit}
                              </small>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td>
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={active}
                        aria-label={
                          "انتخاب " +
                          fields
                            .map((f) => f.name + " " + v.options[f.name])
                            .join("، ")
                        }
                      >
                        {active ? (
                          <>
                            <Check size={16} />
                            انتخاب شما
                          </>
                        ) : (
                          <>
                            انتخاب
                            <ChevronLeft size={16} />
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={s.empty}>
          ترکیبی پیدا نشد.{" "}
          <button type="button" onClick={reset}>
            نمایش همه ترکیب‌ها
          </button>
        </p>
      )}
      {limit < matches.length && (
        <button className={s.more} onClick={() => show((n) => n + 30)}>
          نمایش {fa(Math.min(matches.length - limit, 30))} ترکیب بعدی
        </button>
      )}
    </section>
  );
}
