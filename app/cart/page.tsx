"use client";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Trash2 } from "lucide-react";
import { api, money, message, Status, useShop } from "@/components/store";
import { Cover } from "@/components/gallery";
import type { Cart } from "@/lib/types";

export default function Basket() {
  const { cart, setCart, cartError, products } = useShop();
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!cart) return <Status error={cartError} />;
  if (!cart.items.length)
    return (
      <section className="status">
        {receipt ? (
          <>
            <CheckCircle2 size={40} />
            <h1>درخواست شما ثبت شد</h1>
            <p>
              شماره پیگیری <b dir="ltr">{receipt}</b>
            </p>
          </>
        ) : (
          <h1>سبد خرید شما خالی است</h1>
        )}
        <Link href="/#catalog" className="action">
          مشاهده محصولات
        </Link>
      </section>
    );
  async function request(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="crumb">
        <Link href="/#catalog">محصولات</Link> / سبد خرید
      </p>
      <h1>سبد خرید</h1>
      <div className="basketPage">
        <section>
          {cart.items.map((i) => (
            <article key={i.sku}>
              <Cover
                id={products.find((p) => p.slug === i.slug)?.images?.[0]}
                slug={i.slug}
                title={i.title}
              />
              <div>
                <Link href={"/product/" + i.slug}>
                  <h3>{i.title}</h3>
                </Link>
                <p>{Object.values(i.options).join(" • ")}</p>
                <b>{money(i.price)}</b>
              </div>
              <button
                disabled={busy}
                aria-label={"حذف " + i.title}
                onClick={() =>
                  request(async () =>
                    setCart(await api<Cart>("cart", "DELETE", { sku: i.sku })),
                  )
                }
              >
                <Trash2 size={20} />
              </button>
            </article>
          ))}
          <Link href="/#catalog">+ ادامه خرید</Link>
        </section>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const phone = String(data.get("phone"))
              .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
              .trim();
            request(async () => {
              const order = await api<{ number: string }>("orders", "POST", {
                name: String(data.get("name")).trim(),
                phone,
                total: cart.total,
              });
              setReceipt(order.number);
              setCart({ items: [], total: 0 });
            });
          }}
        >
          <div className="sum">
            جمع چاپ <strong>{money(cart.total)}</strong>
          </div>
          <label>
            نام و نام خانوادگی
            <input
              name="name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={70}
            />
          </label>
          <label>
            شماره موبایل
            <input
              name="phone"
              type="tel"
              dir="ltr"
              autoComplete="tel"
              placeholder="09123456789"
              required
              maxLength={11}
            />
          </label>
          <p>این مرحله فقط برای ثبت درخواست است و پرداختی انجام نمی‌شود.</p>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="action">
            {busy ? "در حال ثبت…" : "ثبت درخواست چاپ"}
          </button>
        </form>
      </div>
    </>
  );
}
