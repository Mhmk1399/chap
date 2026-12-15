"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ShoppingBag, Clock3 } from "lucide-react";
import { api, fa, money, message, Status, useShop } from "@/components/store";
import { Gallery } from "@/components/gallery";
import type { Cart, Product, Variant } from "@/lib/types";
import { fieldsFor } from "@/lib/variants";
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
  const fields = fieldsFor(p);
  const [selected, select] = useState(() =>
    p.variants.reduce((a, b) => (a.price <= b.price ? a : b)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const added = cart?.items.some((item) => item.sku === selected.sku);
  async function add() {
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

          {fields.length > 0 && (
            <p className={styles.guide}>
              مبلغ کنار هر گزینه، تغییر قیمت نسبت به انتخاب فعلی شماست.
            </p>
          )}
          {fields.map(({ name, values, hint, display }, index) => {
            const earlier = fields.slice(0, index);
            const available = p.variants.filter((v) =>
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
                  (v) => v.options[field.name] === selected.options[field.name],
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
              <fieldset key={name} disabled={busy} aria-describedby={hintId}>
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
            className={styles.summary}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {fields.length > 0 && (
              <dl>
                {fields.map(({ name }) => (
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
          {(error || cartError) && <p role="alert">{error || cartError}</p>}
        </section>
      </div>
    </>
  );
}
