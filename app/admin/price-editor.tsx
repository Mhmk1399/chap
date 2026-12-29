"use client";
import { parseRange } from "@/lib/run-range";
import { quantityField } from "@/lib/print-quantity";
import { useImperativeHandle, useRef, useState } from "react";
import { PriceHint, CombinationPreview } from "./price-guide";
import {
  Calculator,
  PenLine,
  Download,
  Upload,
  Table2,
  Clock3,
  Eye,
  CircleHelp,
} from "lucide-react";
import { compileQuote, validatePricing } from "@/lib/pricing";
import { money, fa } from "@/components/store";
import type { OptionField, PriceRule, Pricing } from "@/lib/types";
import type { Rate } from "./product-rates";
import "./price-editor.css";

export type Adjustment = { kind: PriceRule["kind"]; amount: string };
export const ruleKey = (field: string, value: string) =>
  JSON.stringify([field, value]);
export function changeMethod(
  previous: Adjustment,
  kind: Adjustment["kind"],
): Adjustment {
  const monetary = (k: Adjustment["kind"]) =>
    k === "fixed" || k === "unit" || k === "order";
  return {
    kind,
    amount:
      monetary(previous.kind) && monetary(kind)
        ? previous.amount
        : kind === "multiplier"
          ? "1"
          : "0",
  };
}
export function AmountOptions({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <option value="fixed">{compact ? "خودکار" : "تومان · خودکار"}</option>
      <option value="unit">{compact ? "هر عدد" : "تومان · هر عدد"}</option>
      <option value="order">{compact ? "کل سفارش" : "تومان · کل سفارش"}</option>
    </>
  );
}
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
  const [tiered, setTiered] = useState(!initial || !!initial.runs);
  type Draft = { base: string; rules: Record<string, Adjustment> };
  const [runs, setRuns] = useState(
    () =>
      new Map<string, Draft>(
        initial?.runs?.map((r) => [
          r.value,
          {
            base: String(r.base),
            rules: Object.fromEntries(
              r.rules.map((rule) => [
                ruleKey(rule.field, rule.value),
                { kind: rule.kind, amount: String(rule.amount) },
              ]),
            ),
          },
        ]),
      ),
  );
  function updateRun(value: string, patch: Partial<Draft>) {
    setRuns((prev) =>
      new Map(prev).set(value, {
        base: "",
        rules: {},
        ...prev.get(value),
        ...patch,
      }),
    );
  }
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
  function renameValue(field: string, from: string, to: string, isRun = false) {
    if (from === to) return;
    function rename(prev: Record<string, Adjustment>) {
      const old = ruleKey(field, from),
        key = ruleKey(field, to);
      const next = { ...prev };
      if (prev[old]) next[key] = prev[old];
      else delete next[key];
      delete next[old];
      return next;
    }
    setRules(rename);
    setRuns((prev) => {
      const next = new Map(prev);
      if (isRun) {
        const row = prev.get(from);
        next.delete(from);
        next.delete(to);
        if (row) next.set(to, row);
      } else
        for (const [v, r] of prev)
          next.set(v, { ...r, rules: rename(r.rules) });
      return next;
    });
  }
  return {
    tiered,
    setTiered,
    runs,
    updateRun,
    setRuns,
    setRules,
    formula,
    setFormula,
    base,
    setBase,
    rules,
    edit,
    renameValue,
  };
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
    const run = settings.tiered ? quantityField(fields) : undefined;
    function parse(source: Record<string, Adjustment>) {
      const rules: PriceRule[] = [];
      for (const field of fields) {
        if (field === run) continue;
        for (const value of field.values) {
          const rule = source[ruleKey(field.name, value)];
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
      return rules;
    }
    const rules = parse(settings.rules);
    const runs = run?.values.map((value) => {
      const row = settings.runs.get(value);
      const base = numeric(row?.base ?? "");
      if (!Number.isSafeInteger(base) || base < 1)
        throw new Error("قیمت پایه تیراژ " + value + " را وارد کنید.");
      return { value, base, rules: parse(row!.rules) };
    });
    result.pricing = validatePricing(
      run
        ? { base: 0, rules, runField: run.name, runs }
        : { base: numeric(settings.base), rules },
      fields,
    );
    const calculate = compileQuote(result.pricing);
    result.rows = rows.map((r, i) => {
      try {
        const { price, flatFee } = calculate(r.options);
        return { ...r, flatFee, price: String(price) };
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
  viewRef,
  children,
  settings,
  fields,
  result,
  onMode,
  numbered = false,
  readOnly = false,
  slug,
}: {
  viewRef?: React.Ref<(view: "prices" | "times") => void>;
  children?: React.ReactNode;
  slug: string;
  settings: Settings;
  fields: OptionField[];
  result: ReturnType<typeof quote>;
  onMode: (formula: boolean) => void;
  numbered?: boolean;
  readOnly?: boolean;
}) {
  const { formula, setBase } = settings;
  const quantity = quantityField(fields);
  const ranged = quantity?.values.some((value) => !!parseRange(value));
  const run = settings.tiered ? quantity : undefined;
  const { base, rules, edit } = settings;
  const [focused, setFocused] = useState("");
  const [view, setView] = useState<"prices" | "times" | "preview">("prices");
  useImperativeHandle(viewRef, () => setView, []);
  const canPreview = !!fields.length && !!result.rows.length;
  const current =
    !formula ||
    (view === "preview" && !canPreview) ||
    (view === "times" && !children)
      ? "prices"
      : view;

  const totals = result.rows
    .filter((r) => r.active !== false && r.price)
    .map((r) => Number(r.price));
  return (
    <div className="panel tariff">
      <div className="bar">
        <h2>
          {numbered && <i>۴</i>}
          قیمت‌گذاری
        </h2>
        {ranged ? (
          <span className="pill">
            {fa(run?.values.length ?? 0)} تیراژ · نرخ بازه‌ای
          </span>
        ) : readOnly ? (
          <span className="pill">{formula ? "براساس گزینه‌ها" : "دستی"}</span>
        ) : (
          <div className="tariff-switch">
            <button
              type="button"
              aria-pressed={formula}
              onClick={() => {
                if (!formula) {
                  setView("prices");
                  onMode(true);
                }
              }}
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
      {formula && (
        <>
          {(!!children || canPreview) && (
            <div
              className="pricing-views"
              role="group"
              aria-label="نمای قیمت‌گذاری"
            >
              <button
                type="button"
                aria-pressed={current === "prices"}
                onClick={() => setView("prices")}
              >
                <Table2 />
                تعیین قیمت
              </button>
              {children && (
                <button
                  type="button"
                  aria-pressed={current === "times"}
                  onClick={() => setView("times")}
                >
                  <Clock3 />
                  {numbered ? "زمان و وضعیت" : "زمان چاپ"}
                </button>
              )}
              {canPreview && (
                <button
                  type="button"
                  aria-pressed={current === "preview"}
                  onClick={() => setView("preview")}
                >
                  <Eye />
                  آزمایش قیمت
                </button>
              )}
            </div>
          )}
          <div hidden={current !== "prices"}>
            <fieldset disabled={readOnly}>
              {quantity && !ranged && (
                <div className="tariff-switch">
                  <button
                    type="button"
                    aria-pressed={!!run}
                    onClick={() => settings.setTiered(true)}
                  >
                    قیمت جدا برای هر تیراژ
                  </button>
                  <button
                    type="button"
                    aria-pressed={!run}
                    onClick={() => settings.setTiered(false)}
                  >
                    پایه مشترک
                  </button>
                </div>
              )}
            </fieldset>
            {run && (
              <PriceMatrix
                readOnly={readOnly}
                slug={slug}
                run={run}
                fields={fields}
                settings={settings}
              />
            )}
            <fieldset disabled={readOnly}>
              {!ranged && (
                <div className="tariff-top">
                  {run ? (
                    <strong>{fa(run.values.length)} تیراژ</strong>
                  ) : (
                    <label>
                      قیمت پایه (تومان)
                      <input
                        dir="ltr"
                        inputMode="numeric"
                        data-base-price
                        placeholder="100000"
                        value={base}
                        onChange={(e) => setBase(e.target.value)}
                      />
                    </label>
                  )}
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
              )}
              {!run && quantity && (
                <p>
                  قیمت پایه را برای تیراژ مرجع وارد کنید. برای مثال، ضریب ۱ برای
                  ۵۰۰ عدد و ۱٫۸ برای ۱۰۰۰ عدد.
                </p>
              )}
              {!run &&
                fields.map((f) => (
                  <div className="tariff-group" key={f.name}>
                    <h3>{f.name}</h3>
                    {f.values.map((v) => {
                      const key = ruleKey(f.name, v);
                      const { kind, amount } = rules[key] ?? neutral;
                      const title = f.name + " · " + v;
                      return (
                        <div
                          key={key}
                          className="tariff-line"
                          onFocus={() => setFocused(key)}
                        >
                          <span>{v}</span>
                          <select
                            aria-label={"نوع تغییر " + title}
                            value={kind}
                            onChange={(e) => {
                              const k = e.target.value as Adjustment["kind"];
                              edit(key, changeMethod({ kind, amount }, k));
                            }}
                          >
                            <AmountOptions />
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
                          {focused === key && (
                            <PriceHint
                              kind={kind}
                              amount={numeric(amount)}
                              base={numeric(base)}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
            </fieldset>
          </div>
          <div hidden={current !== "preview"}>
            <CombinationPreview
              fields={fields}
              rows={result.rows}
              pricing={result.pricing}
            />
          </div>
          {result.error && (run || base.trim()) && (
            <div role="alert">{result.error}</div>
          )}
        </>
      )}
      <div hidden={formula && current !== "times"}>{children}</div>
    </div>
  );
}

function PriceMatrix({
  readOnly,
  run,
  fields,
  settings,
  slug,
}: {
  slug: string;
  readOnly: boolean;
  run: OptionField;
  fields: OptionField[];
  settings: Settings;
}) {
  const ranged = run.values.some((v) => !!parseRange(v));
  const allColumns = fields
    .filter((f) => f !== run)
    .flatMap((f) =>
      f.values.map((value) => ({
        field: f.name,
        value,
        key: ruleKey(f.name, value),
      })),
    );
  const [group, selectGroup] = useState("");
  const names = fields.filter((f) => f !== run).map((f) => f.name);
  const selected = names.includes(group) ? group : "";
  const columns = selected
    ? allColumns.filter((c) => c.field === selected)
    : allColumns;
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  async function excel(input?: File) {
    if (working) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const grid = {
        slug,
        field: run.name,
        values: run.values,
        columns: allColumns,
      };
      const { exportPrices, importPrices } = await import("@/lib/price-excel");
      if (!input) {
        const bytes = await exportPrices(grid, settings);
        const url = URL.createObjectURL(
          new Blob([bytes], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
        );
        const link = document.createElement("a");
        link.download = (slug || "product") + "-prices.xlsx";
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
      if (!/\.xlsx$/i.test(input.name) || input.size > 3000000)
        throw new Error("فایل xlsx تا ۳ مگابایت انتخاب کنید.");
      const next = await importPrices(grid, await input.arrayBuffer());
      if (
        !confirm(
          "قیمت‌های " +
            fa(run.values.length) +
            " تیراژ در فرم جایگزین شوند؟ برای ثبت نهایی باید فرم را ذخیره کنید.",
        )
      )
        return;
      settings.setRules(next.rules);
      settings.setRuns(next.runs);
      setNotice("قیمت‌ها وارد شدند. پیش‌نمایش را بررسی و فرم را ذخیره کنید.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "خطا در خواندن یا ساخت فایل اکسل.",
      );
    } finally {
      setWorking(false);
    }
  }
  const shared = (key: string) => settings.rules[key] ?? neutral;
  function paste(
    e: React.ClipboardEvent<HTMLInputElement>,
    row: number,
    col: number,
  ) {
    const raw = e.clipboardData
      .getData("text/plain")
      .replace(/\r/g, "")
      .replace(/\n+$/, "");
    if (!/[\t\n]/.test(raw)) return;
    e.preventDefault();
    const grid = raw.split("\n").map((line) => line.split("\t"));
    if (
      row + grid.length > run.values.length ||
      grid.some(
        (line) =>
          line.length + col > columns.length + 1 ||
          line.some((cell) => cell.trim() && !Number.isFinite(numeric(cell))),
      )
    ) {
      setError(
        "اندازه یا اعداد جدول با خانه‌های مقصد سازگار نیست. فقط مبلغ‌ها را بدون عنوان کپی کنید.",
      );
      return;
    }
    setError("");
    grid.forEach((line, i) => {
      const name = run.values[row + i],
        draft = settings.runs.get(name);
      const rules = { ...draft?.rules };
      let base = draft?.base ?? "";
      line.forEach((text, j) => {
        const amount = text.trim();
        if (!amount) return;
        if (col + j === 0) {
          base = amount;
          return;
        }
        const key = columns[col + j - 1].key;
        rules[key] = { kind: (rules[key] ?? shared(key)).kind, amount };
      });
      settings.updateRun(name, { base, rules });
    });
  }
  function cell(key: string, title: string, row: number, col: number) {
    const name = run.values[row];
    const draft = settings.runs.get(name);
    const own = draft?.rules[key];
    const { kind, amount } = own ?? shared(key);
    function change(rule?: Adjustment) {
      if (row < 0) {
        if (rule) settings.edit(key, rule);
        return;
      }
      const rules = { ...draft?.rules };
      if (rule) rules[key] = rule;
      else delete rules[key];
      settings.updateRun(name, { rules });
    }
    const label = title + " · " + (name ?? "پیش‌فرض");
    return (
      <td key={key}>
        <div className="matrix-cell" data-own={!!own}>
          <input
            disabled={readOnly}
            aria-label={"مقدار " + label}
            dir="ltr"
            inputMode="decimal"
            value={amount}
            onFocus={(e) => e.target.select()}
            onPaste={row >= 0 ? (e) => paste(e, row, col) : undefined}
            onChange={(e) => change({ kind, amount: e.target.value })}
            onBlur={() => {
              if (amount.trim() === "") change(row < 0 ? neutral : undefined);
            }}
          />
          <select
            disabled={readOnly}
            aria-label={"نوع تغییر " + label}
            value={kind}
            onChange={(e) => {
              change(
                changeMethod(
                  { kind, amount },
                  e.target.value as Adjustment["kind"],
                ),
              );
            }}
          >
            <AmountOptions compact />
            <option value="percent">٪</option>
            <option value="multiplier">×</option>
          </select>
        </div>
      </td>
    );
  }
  return (
    <section className="matrix">
      <div className="bar">
        {names.length > 1 ? (
          <label className="pricing-filter">
            ستون‌ها
            <select
              aria-label="ستون‌ها"
              value={selected}
              onChange={(e) => selectGroup(e.target.value)}
            >
              <option value="">همه ویژگی‌ها</option>
              {names.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        ) : (
          <h3>
            {names.length ? "قیمت پایه و هزینه گزینه‌ها" : "قیمت پایه هر تیراژ"}
          </h3>
        )}
        <div className="actions">
          <button
            type="button"
            className="plain"
            disabled={working || readOnly}
            onClick={() => excel()}
          >
            <Download />
            خروجی اکسل
          </button>
          <button
            type="button"
            className="plain"
            disabled={working || readOnly}
            onClick={() => file.current?.click()}
          >
            <Upload />
            ورود از اکسل
          </button>
          <input
            hidden
            ref={file}
            type="file"
            style={{ display: "none" }}
            accept=".xlsx"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              e.target.value = "";
              if (selected) void excel(selected);
            }}
          />
        </div>
      </div>
      {working && <p role="status">در حال پردازش فایل…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="matrix-help">
        <span>
          {ranged
            ? run.values.every((v) => parseRange(v))
              ? "پایه برای هر عدد است. روش هر گزینه را کنار مبلغ انتخاب کنید."
              : "بازه‌ها به ازای هر عدد و تیراژ ثابت برای کل سفارش است."
            : "قیمت پایه برای کل تیراژ و به تومان است."}
        </span>
        <details>
          <summary>
            <CircleHelp />
            راهنمای جدول
          </summary>
          <p>
            ردیف پیش‌فرض برای همه تیراژهاست. برای بازگشت از مبلغ اختصاصی به
            پیش‌فرض، خانه آبی را پاک کنید و از آن خارج شوید.
          </p>
          <p>
            «هر عدد» در تیراژ ضرب می‌شود. «خودکار» در بازه برای هر عدد و در
            تعداد ثابت برای کل تیراژ است. «کل سفارش» یک بار برای این ردیف محصول،
            بعد از درصد و ضریب محاسبه می‌شود.
          </p>
          <p>
            اکسل شامل همه ستون‌هاست. فایل خروجی همین محصول را با فرمت xlsx وارد
            کنید یا فقط مبلغ‌ها را از اولین خانه مقصد بچسبانید. خانه خالی تغییری
            ایجاد نمی‌کند.
          </p>
        </details>
        {columns.length > 0 && (
          <span className="swipe-help">برای دیدن ستون‌ها ورق بزنید</span>
        )}
      </div>
      <div
        className="matrix-scroll"
        tabIndex={0}
        role="region"
        aria-label="جدول قیمت تیراژها"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">تیراژ</th>
              <th scope="col">
                {ranged ? "مبلغ پایه" : "قیمت پایه"} <small>تومان</small>
              </th>
              {columns.map((c) => (
                <th key={c.key} scope="col">
                  <small>{c.field}</small>
                  {c.value}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.length > 0 && (
              <tr className="matrix-default">
                <th scope="row">پیش‌فرض</th>
                <td>—</td>
                {columns.map((c, j) =>
                  cell(c.key, c.field + " · " + c.value, -1, j + 1),
                )}
              </tr>
            )}
            {run.values.map((name, i) => (
              <tr key={name}>
                <th scope="row">
                  {name}
                  {ranged && (
                    <small>{parseRange(name) ? "نرخ هر عدد" : "مبلغ کل"}</small>
                  )}
                </th>
                <td>
                  <input
                    disabled={readOnly}
                    aria-label={
                      (parseRange(name) ? "قیمت هر عدد " : "قیمت پایه ") + name
                    }
                    dir="ltr"
                    inputMode="numeric"
                    data-base-price
                    placeholder={parseRange(name) ? "هر عدد" : "مبلغ کل"}
                    value={settings.runs.get(name)?.base ?? ""}
                    onFocus={(e) => e.target.select()}
                    onPaste={(e) => paste(e, i, 0)}
                    onChange={(e) =>
                      settings.updateRun(name, { base: e.target.value })
                    }
                  />
                </td>
                {columns.map((c, j) =>
                  cell(c.key, c.field + " · " + c.value, i, j + 1),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {columns.length > 0 && (
        <div className="matrix-key">
          <span>پیش‌فرض</span>
          <span>اختصاصی</span>
          <small>پاک کردن مبلغ اختصاصی، پیش‌فرض را برمی‌گرداند.</small>
        </div>
      )}
    </section>
  );
}
