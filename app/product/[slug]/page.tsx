"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { ShoppingBag, Clock3 } from "lucide-react";
import { api, fa, money, message, Status, useShop } from "@/components/store";
import { Gallery } from "@/components/gallery";
import type { Cart, Product, Variant } from "@/lib/types";
import { digitsOnly, savingsLabel, quantityField } from "@/lib/print-quantity";
import { parseRange, rangeTotal } from "@/lib/run-range";
import { runChoices, runNumber } from "@/lib/product-runs";
import { costBreakdown } from "@/lib/pricing";
import { fieldsFor } from "@/lib/variants";
import { PriceList } from "./price-list";
import priceStyles from "./price-list.module.css";
import styles from "./options.module.css";

function priceDifference(delta: number) {
  if (delta === 0) return "هم‌قیمت";
  // Keep the sign to the left of the number in RTL text and native option menus.
  return (
    "\u2066" + (delta > 0 ? "+" : "−") + fa(Math.abs(delta)) + "\u2069 تومان"
  );
}

function PriceDetails({
  product,
  row,
  quantity,
  total,
  runName,
}: {
  product: Product;
  row: Variant;
  quantity: number;
  total: number;
  runName?: string;
}) {
  const detail = costBreakdown(product, row, quantity, total);
  const band = runName && parseRange(row.options[runName]);
  const count = band ? quantity : runName ? runNumber(row.options[runName]) : 0;
  return (
    <section className={styles.breakdown} aria-label="ریز محاسبه قیمت">
      <div className={styles.detailHead}>
        <b>ریز محاسبه قیمت</b>
        {!!count && <span>{fa(count)} عدد</span>}
      </div>
      {detail ? (
        <ul>
          <li>
            <div>
              قیمت پایه
              {detail.unitBase !== undefined && (
                <small>
                  هر عدد {money(detail.unitBase)} × {fa(detail.count)}
                </small>
              )}
            </div>
            <b>{money(detail.base)}</b>
          </li>
          {detail.charges.map((r) => (
            <li key={r.field}>
              <div>
                {r.field} · {r.value}
                <small>
                  {r.kind === "percent"
                    ? fa(r.amount) + "٪ از جمع پایه و گزینه‌ها"
                    : r.kind === "multiplier"
                      ? "ضریب " + fa(r.amount)
                      : r.perPiece
                        ? "هر عدد " + money(r.amount) + " × " + fa(detail.count)
                        : r.kind === "order"
                          ? "مبلغ ثابت · یک‌بار"
                          : "مبلغ ثابت برای تیراژ"}
                </small>
              </div>
              <b>{r.delta === 0 ? "بدون هزینه" : priceDifference(r.delta)}</b>
            </li>
          ))}
          {detail.included.map(([field, value]) => (
            <li key={field}>
              <div>
                {field} · {value}
              </div>
              <span>بدون هزینه</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p>
            قیمت این ترکیب به‌صورت یکجا ثبت شده و هزینهٔ گزینه‌ها جداگانه مشخص
            نیست.
          </p>
          <ul>
            {Object.entries(row.options)
              .filter(([field]) => field !== runName)
              .map(([field, value]) => (
                <li key={field}>
                  <div>{field}</div>
                  <b>{value}</b>
                </li>
              ))}
          </ul>
        </>
      )}
      {count > 1 && (
        <div className={styles.average}>
          میانگین هر عدد <b>{money(Math.round(total / count))}</b>
        </div>
      )}
    </section>
  );
}
export default function Detail() {
  const { slug } = useParams<{ slug: string }>();
  const { products, pending, error } = useShop();
  const product = products.find((p) => p.slug === slug);
  if (pending || error) return <Status error={error} />;
  const active = product?.variants.filter((v) => v.active !== false);
  return product && active?.length ? (
    <Configure key={slug} product={{ ...product, variants: active }} />
  ) : (
    <p className="status">
      محصول پیدا نشد. <Link href="/#catalog">بازگشت به محصولات</Link>
    </p>
  );
}

function Configure({ product: p }: { product: Product }) {
  const { cart, setCart, cartError } = useShop();
  const router = useRouter();
  const dimensions = fieldsFor(p);
  const run = quantityField(dimensions);
  const fields = dimensions.filter((f) => f !== run);
  const all = run ? [run, ...fields] : fields;
  const summary = useRef<HTMLDivElement>(null);
  const hasBands = run?.values.some((value) => parseRange(value)) ?? false;
  const [count, setCount] = useState("");
  const quantity = Number(count);
  function chooseRun(row: Variant) {
    if (hasBands && run) {
      const label = row.options[run.name];
      const band = parseRange(label);
      if (!band || quantity < band.min || quantity > band.max)
        setCount(String(runNumber(label)));
    }
    select(row);
    setError("");
  }
  function pickRow(row: Variant, n?: number) {
    chooseRun(row);
    if (hasBands && n) setCount(String(n));
    requestAnimationFrame(() => {
      summary.current?.focus({ preventScroll: true });
      summary.current?.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    });
  }
  const [selected, select] = useState<Variant | undefined>(() =>
    run ? undefined : p.variants.reduce((a, b) => (a.price <= b.price ? a : b)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const runs = runChoices(p, run, selected, quantity);
  const comparedUnits = new Set(
    runs.flatMap((r) => (r.metrics?.comparison ? [r.metrics.unit] : [])),
  );
  function forQuantity(n: number) {
    return runs.find((r) => {
      const band = parseRange(r.value);
      return band ? n >= band.min && n <= band.max : runNumber(r.value) === n;
    });
  }
  const currentRun = hasBands
    ? quantity
      ? forQuantity(quantity)
      : undefined
    : runs.find((r) => run && r.value === selected?.options[run.name]);
  const invalid = hasBands && !currentRun?.target;
  const band = currentRun && parseRange(currentRun.value);
  const existing = cart?.items.find((i) => i.sku === selected?.sku);
  const added = existing && (!band || existing.quantity === quantity);
  function totalFor(row: Variant) {
    return band && run ? rangeTotal(row, run.name, quantity) : row.price;
  }
  const total = selected && !invalid ? totalFor(selected) : undefined;
  function enterCount(raw: string) {
    const digits = digitsOnly(raw);
    if (!/^\d{0,16}$/.test(digits)) return;
    setCount(digits);
    const target = forQuantity(Number(digits))?.target;
    if (target) select(target);
    setError("");
  }
  async function add() {
    if (!selected || invalid) return;
    setError("");
    setBusy(true);
    try {
      if (!added)
        setCart(
          await api<Cart>("cart", "POST", {
            sku: selected.sku,
            quantity: band ? quantity : undefined,
          }),
        );
      router.push("/cart");
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <>
      <p className="crumb">
        <Link href="/#catalog">محصولات</Link> / {p.title}
      </p>
      <div className="detail">
        <Gallery product={p} />
        <section className={styles.configuration}>
          <h1>{p.title}</h1>
          <p>{p.description}</p>
          {all.length > 0 && (
            <a href="#prices" className={priceStyles.jump}>
              مشاهده لیست قیمت و مقایسه {fa(p.variants.length)} ترکیب ↓
            </a>
          )}

          {run && (
            <fieldset className={styles.runPicker} disabled={busy}>
              <legend>{hasBands ? "تعداد چاپ" : "انتخاب تیراژ"}</legend>
              {hasBands && (
                <>
                  <div className={styles.orderCount}>
                    <label className={styles.entry}>
                      <input
                        aria-label="تعداد چاپ"
                        inputMode="numeric"
                        dir="ltr"
                        value={count}
                        placeholder={String(runNumber(runs[0].value))}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => enterCount(e.target.value)}
                        aria-invalid={!!count && invalid}
                        aria-describedby="quantity-guide"
                      />
                      <span>عدد</span>
                    </label>
                    <div id="quantity-guide" aria-live="polite">
                      {count && invalid ? (
                        <span role="alert">
                          {currentRun
                            ? "این تیراژ با گزینه‌های فعلی موجود نیست."
                            : "تعداد واردشده در هیچ‌یک از بازه‌ها نیست."}
                        </span>
                      ) : total !== undefined ? (
                        <>
                          <span>
                            {fa(quantity)} عدد ×{" "}
                            {money(
                              (total - (selected?.flatFee ?? 0)) / quantity,
                            )}
                            {selected?.flatFee
                              ? " + (" + money(selected.flatFee) + ")"
                              : ""}
                          </span>
                          <strong>جمع چاپ · {money(total)}</strong>
                        </>
                      ) : (
                        <span>
                          تعداد دلخواه را بنویسید یا یک بازه را انتخاب کنید.
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}
              {run.hint && <small>{run.hint}</small>}
              <div className={styles.choices} data-bands={hasBands}>
                {runs.map((choice) => {
                  const { target, total } = choice;
                  if (!target || !total)
                    return (
                      <button type="button" disabled key={choice.value}>
                        <bdi>{choice.value}</bdi>
                        <span>با این گزینه‌ها موجود نیست</span>
                      </button>
                    );
                  const active = currentRun === choice;
                  const bounds = parseRange(choice.value);
                  if (hasBands && choice.metrics) {
                    const {
                      comparison,
                      unit,
                      unitPrice,
                      quantity: minimum,
                    } = choice.metrics;
                    const n = active ? quantity : minimum;
                    return (
                      <button
                        type="button"
                        key={choice.value}
                        aria-pressed={active}
                        onClick={() => chooseRun(target)}
                      >
                        <div className={styles.tariffLine}>
                          <bdi>
                            {bounds && bounds.min !== bounds.max
                              ? fa(bounds.min) + " تا " + fa(bounds.max)
                              : fa(minimum)}{" "}
                            {unit}
                          </bdi>
                          <strong>
                            هر {unit} · {money(unitPrice)}
                          </strong>
                        </div>
                        <div className={styles.tariffLine}>
                          <span>
                            {fa(n)} {unit} ·{" "}
                            {money(
                              bounds
                                ? rangeTotal(total, run.name, n)
                                : total.price,
                            )}
                          </span>
                          {choice.bestValue && runs.length > 1 && (
                            <b className={styles.bestValue}>به‌صرفه‌ترین</b>
                          )}
                        </div>
                        {comparison && (
                          <span
                            className={styles.runSaving}
                            data-saving={comparison.percent > 0}
                          >
                            <b>
                              {savingsLabel(comparison.percent)} ·{" "}
                              {money(
                                Math.abs(
                                  Math.round((comparison.amount * n) / minimum),
                                ),
                              )}
                            </b>{" "}
                            نسبت به {fa(comparison.quantity)} {unit}
                          </span>
                        )}
                      </button>
                    );
                  }
                  return (
                    <button
                      key={choice.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => chooseRun(target)}
                    >
                      <div className={styles.runHeading}>
                        <bdi>{choice.value}</bdi>
                        {choice.bestValue && (
                          <b className={styles.bestValue}>به‌صرفه‌ترین</b>
                        )}
                      </div>
                      <span>
                        {selected
                          ? "قیمت کل"
                          : choice.base !== undefined
                            ? "قیمت پایه"
                            : fields.length
                              ? "شروع قیمت"
                              : "قیمت کل"}
                      </span>
                      <strong>{money(total.price)}</strong>
                      {choice.metrics && (
                        <>
                          <span className={styles.perUnit}>
                            هر {choice.metrics.unit} ·{" "}
                            {money(choice.metrics.unitPrice)}
                          </span>
                          {choice.metrics.comparison ? (
                            <span
                              className={styles.runSaving}
                              data-saving={
                                choice.metrics.comparison.percent > 0
                              }
                            >
                              <b>
                                {savingsLabel(
                                  choice.metrics.comparison.percent,
                                )}
                                {" · "}
                                <bdi>
                                  {money(
                                    Math.abs(choice.metrics.comparison.amount),
                                  )}
                                </bdi>
                              </b>
                              نسبت به {fa(choice.metrics.comparison.quantity)}{" "}
                              {choice.metrics.unit}
                            </span>
                          ) : (
                            comparedUnits.has(choice.metrics.unit) && (
                              <span className={styles.runSaving}>
                                مبنای مقایسه
                              </span>
                            )
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              {selected && fields.length > 0 && (
                <small>
                  قیمت‌ها با گزینه‌های انتخابی شما محاسبه شده‌اند.{" "}
                  <button
                    className={styles.resetRun}
                    type="button"
                    onClick={() => {
                      select(undefined);
                      setCount("");
                      setError("");
                    }}
                  >
                    بازگشت به قیمت‌های اولیه
                  </button>
                </small>
              )}
              {!selected && fields.length > 0 && (
                <small>
                  برای دیدن گزینه‌های چاپ، ابتدا تیراژ را انتخاب کنید.
                </small>
              )}
            </fieldset>
          )}
          {selected && total !== undefined && (
            <>
              {fields.length > 0 && (
                <p className={styles.guide}>
                  مبلغ کنار هر گزینه، تغییر قیمت نسبت به انتخاب فعلی شماست.
                </p>
              )}
              {fields.map(({ name, values, hint, display }, index) => {
                const earlier = fields.slice(0, index);
                const available = (currentRun?.rows ?? p.variants).filter((v) =>
                  earlier.every(
                    (f) => v.options[f.name] === selected.options[f.name],
                  ),
                );
                const groups = new Map<string, Variant[]>();
                for (const variant of available) {
                  const value = variant.options[name];
                  const group = groups.get(value);
                  if (group) group.push(variant);
                  else groups.set(value, [variant]);
                }
                const choices = values.flatMap((value) => {
                  let candidates = groups.get(value) ?? [];
                  if (!candidates.length) return [];
                  // The preview and the click use the very same compatible variant.
                  for (const field of fields.slice(index + 1)) {
                    const matching = candidates.filter(
                      (v) =>
                        v.options[field.name] === selected.options[field.name],
                    );
                    if (matching.length) candidates = matching;
                  }
                  const target = candidates[0];
                  const delta = totalFor(target) - totalFor(selected);
                  const current = value === selected.options[name];
                  return [
                    {
                      value,
                      target,
                      current,
                      label: current ? "انتخاب شما" : priceDifference(delta),
                    },
                  ];
                });
                const hintId = hint ? "hint-" + index : undefined;
                function choose(target: Variant) {
                  select(target);
                  setError("");
                }
                return (
                  <fieldset
                    key={name}
                    disabled={busy}
                    aria-describedby={hintId}
                  >
                    <legend>{name}</legend>
                    {display === "select" ? (
                      <select
                        value={selected.options[name]}
                        aria-label={name}
                        onChange={(e) =>
                          choose(choices[e.target.selectedIndex].target)
                        }
                      >
                        {choices.map(({ value, label }) => (
                          <option key={value} value={value}>
                            {value} · {label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className={styles.choices}>
                        {choices.map(({ value, target, current, label }) => (
                          <button
                            type="button"
                            key={value}
                            aria-pressed={current}
                            onClick={() => choose(target)}
                          >
                            <bdi>{value}</bdi>
                            <span className={styles.delta}>{label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {hint && <small id={hintId}>{hint}</small>}
                  </fieldset>
                );
              })}
              <div
                ref={summary}
                tabIndex={-1}
                className={styles.summary}
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {all.length > 0 && (
                  <PriceDetails
                    product={p}
                    row={selected}
                    quantity={quantity}
                    total={total}
                    runName={run?.name}
                  />
                )}
                <div className={"sum " + styles.total}>
                  <div>
                    <b>قیمت نهایی چاپ</b>
                    <span>
                      <Clock3 size={18} />
                      {fa(selected.days)} روز کاری
                    </span>
                  </div>
                  <strong>{money(total)}</strong>
                </div>
              </div>
              <button className="action" disabled={busy || !cart} onClick={add}>
                <ShoppingBag size={20} />
                {busy
                  ? "در حال انتقال…"
                  : added
                    ? "مشاهده سبد خرید"
                    : existing
                      ? "به‌روزرسانی تعداد در سبد خرید"
                      : "افزودن به سبد خرید"}
              </button>
            </>
          )}
          {(error || cartError) && <p role="alert">{error || cartError}</p>}
        </section>
      </div>
      {all.length > 0 && (
        <PriceList
          title={p.title}
          fields={all}
          rows={p.variants}
          selected={invalid ? undefined : selected}
          quantity={band ? quantity : undefined}
          busy={busy}
          onPick={pickRow}
        />
      )}
    </>
  );
}
