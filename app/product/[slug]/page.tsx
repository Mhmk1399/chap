"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ShoppingBag, Clock3 } from "lucide-react";
import { api, fa, money, message, Status, useShop } from "@/components/store";
import { Gallery } from "@/components/gallery";
import type { Cart, Product } from "@/lib/types";
import { fieldsFor } from "@/lib/variants";
import styles from "./options.module.css";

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

          {fields.map(({ name, values, hint, display }, index) => {
            const earlier = fields.slice(0, index);
            const available = p.variants.filter((v) =>
              earlier.every(
                (f) => v.options[f.name] === selected.options[f.name],
              ),
            );
            const valid = new Set(available.map((v) => v.options[name]));
            const choices = values.filter((value) => valid.has(value));
            const hintId = hint ? "hint-" + index : undefined;
            function choose(value: string) {
              let candidates = available.filter(
                (v) => v.options[name] === value,
              );
              // Keep later choices whenever they are compatible with the new one.
              for (const field of fields.slice(index + 1)) {
                const matching = candidates.filter(
                  (v) => v.options[field.name] === selected.options[field.name],
                );
                if (matching.length) candidates = matching;
              }
              if (candidates.length) {
                select(candidates[0]);
                setError("");
              }
            }
            return (
              <fieldset key={name} disabled={busy} aria-describedby={hintId}>
                <legend>{name}</legend>
                {display === "select" ? (
                  <select
                    value={selected.options[name]}
                    aria-label={name}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {choices.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                ) : (
                  choices.map((value) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={selected.options[name] === value}
                      onClick={() => choose(value)}
                    >
                      {value}
                    </button>
                  ))
                )}
                {hint && <small id={hintId}>{hint}</small>}
              </fieldset>
            );
          })}
          <div className="sum" aria-live="polite">
            <span>
              <Clock3 size={18} />
              {fa(selected.days)} روز کاری
            </span>
            <strong>{money(selected.price)}</strong>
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
