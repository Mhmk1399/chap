"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { ShoppingBag, Clock3 } from "lucide-react";
import { api, fa, money, message, Status, useShop } from "@/components/store";
import { Gallery } from "@/components/gallery";
import type { Cart, Product, Variant } from "@/lib/types";
import { savingsLabel, quantityField } from "@/lib/print-quantity";
import { runChoices } from "@/lib/product-runs";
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
  function pickRow(row: Variant) {
    select(row);
    setError("");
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
  const added = cart?.items.some((item) => item.sku === selected?.sku);
  const runs = runChoices(p, run, selected);
  const comparedUnits = new Set(
    runs.flatMap((r) => (r.metrics?.comparison ? [r.metrics.unit] : [])),
  );
  const currentRun = runs.find(
    (r) => run && r.value === selected?.options[run.name],
  );
  async function add() {
    if (!selected) return;
    setError("");
    setBusy(true);
    try {
      if (!added)
        setCart(await api<Cart>("cart", "POST", { sku: selected.sku }));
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
              <legend>انتخاب تیراژ</legend>
              {run.hint && <small>{run.hint}</small>}
              <div className={styles.choices}>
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
                  return (
                    <button
                      key={choice.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        select(target);
                        setError("");
                      }}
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
          {selected && (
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
                  const delta = target.price - selected.price;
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
                  <dl>
                    {all.map(({ name }) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd>
                          <bdi>{selected.options[name]}</bdi>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className={"sum " + styles.total}>
                  <div>
                    <b>قیمت نهایی چاپ</b>
                    <span>
                      <Clock3 size={18} />
                      {fa(selected.days)} روز کاری
                    </span>
                  </div>
                  <strong>{money(selected.price)}</strong>
                </div>
              </div>
              <button className="action" disabled={busy || !cart} onClick={add}>
                <ShoppingBag size={20} />
                {busy
                  ? "در حال انتقال…"
                  : added
                    ? "مشاهده سبد خرید"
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
          selected={selected}
          busy={busy}
          onPick={pickRow}
        />
      )}
    </>
  );
}
