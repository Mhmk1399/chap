"use client";
import Link from "next/link";
import { useState, useRef } from "react";
import { CheckCircle2, Trash2, Upload, UserRound } from "lucide-react";
import { api, money, message, Status, useShop } from "@/components/store";
import { Cover } from "@/components/gallery";
import {
  useAccount,
  FileLink,
  sideTitle,
  digits,
  addressText,
} from "@/app/account/shared";
import type { Cart, CartItem, PrintFile } from "@/lib/types";
import s from "./basket.module.css";

type Side = PrintFile["side"];
async function changeFile(sku: string, side: Side, file?: File): Promise<Cart> {
  if (file) {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type))
      throw new Error("فایل چاپ باید PDF، JPG یا PNG باشد.");
    if (file.size > 12 * 1024 * 1024 || !file.size)
      throw new Error("فایل نباید خالی یا بزرگ‌تر از ۱۲ مگابایت باشد.");
  }
  const response = await fetch(
    "/api/print-files?" + new URLSearchParams({ sku, side }),
    {
      method: file ? "POST" : "DELETE",
      ...(file
        ? {
            body: file,
            headers: {
              "Content-Type": file.type,
              "X-File-Name": encodeURIComponent(file.name),
            },
          }
        : {}),
    },
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "ذخیره فایل انجام نشد.");
  return result;
}

function Files({
  item,
  busy,
  change,
}: {
  item: CartItem;
  busy: boolean;
  change: (side: Side, file?: File) => void;
}) {
  return (
    <div className={s.files}>
      <b>پیوست فایل چاپ (اختیاری)</b>
      <p>PDF، JPG یا PNG · هر فایل تا ۱۲ مگابایت</p>
      {(["front", "back"] as const).map((side) => {
        const file = item.files?.find((f) => f.side === side);
        const label = sideTitle(side);
        return (
          <div key={side} className={s.file}>
            {file ? <FileLink file={file} /> : <span>{label}</span>}
            <div className={s.fileActions}>
              <label className={s.attach}>
                <Upload size={15} />
                {file ? "جایگزینی" : "انتخاب فایل"}
                <input
                  type="file"
                  aria-label={
                    (file ? "جایگزینی فایل " : "انتخاب فایل ") +
                    label +
                    " " +
                    item.title
                  }
                  disabled={busy}
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    event.target.value = "";
                    if (selected) change(side, selected);
                  }}
                />
              </label>
              {file && (
                <button
                  disabled={busy}
                  aria-label={"حذف فایل " + label + " " + item.title}
                  onClick={() => {
                    if (confirm("این فایل حذف شود؟")) change(side);
                  }}
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Basket() {
  const { cart, setCart, cartError, products } = useShop();
  const { data, error: accountError } = useAccount();
  const [receipt, setReceipt] = useState("");
  const lock = useRef(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [address, setAddress] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  if (!cart || !data) return <Status error={cartError || accountError} />;
  const { account } = data;
  const attached = cart.items.some((i) => i.files?.length);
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
            {account && (
              <Link href="/account?view=shop">مشاهده سفارش‌های من</Link>
            )}
          </>
        ) : (
          <h1>سبد خرید شما خالی است</h1>
        )}
        <Link href="/#catalog" className="action">
          مشاهده محصولات
        </Link>
      </section>
    );
  async function request(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError("");
    try {
      await action();
      setConfirmed(false);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
      lock.current = false;
    }
  }
  return (
    <>
      <p className="crumb">
        <Link href="/#catalog">محصولات</Link> / سبد خرید
      </p>
      <h1>سبد خرید</h1>
      <div className={"basketPage " + s.page}>
        <section>
          {!account && (
            <div className={s.invite}>
              <UserRound size={22} />
              <div>
                <Link href="/account?next=cart">ورود یا ثبت‌نام</Link>
                <p>
                  برای پیوست فایل چاپ، انتخاب نشانی و پیگیری سفارش وارد شوید.
                </p>
              </div>
            </div>
          )}
          {cart.items.map((i) => (
            <div key={i.sku} className={s.line}>
              <article>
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
                  disabled={!!busy}
                  aria-label={"حذف " + i.title}
                  onClick={() => {
                    if (
                      i.files?.length &&
                      !confirm("این محصول و فایل‌های پیوست آن حذف شوند؟")
                    )
                      return;
                    request("در حال حذف محصول…", async () =>
                      setCart(
                        await api<Cart>("cart", "DELETE", { sku: i.sku }),
                      ),
                    );
                  }}
                >
                  <Trash2 size={20} />
                </button>
              </article>
              {account && (
                <Files
                  item={i}
                  busy={!!busy}
                  change={(side, file) =>
                    request(
                      file ? "در حال بارگذاری فایل…" : "در حال حذف فایل…",
                      async () => setCart(await changeFile(i.sku, side, file)),
                    )
                  }
                />
              )}
            </div>
          ))}
          <Link href="/#catalog">+ ادامه خرید</Link>
        </section>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const inputs = new FormData(event.currentTarget);
            request("در حال ثبت درخواست…", async () => {
              const order = await api<{ number: string }>("orders", "POST", {
                total: cart.total,
                ...(account
                  ? {
                      revision: cart.revision,
                      confirmFiles: attached && confirmed,
                      ...(address !== ""
                        ? { addressIndex: Number(address) }
                        : {}),
                    }
                  : {
                      name: String(inputs.get("name")).trim(),
                      phone: digits(String(inputs.get("phone"))),
                    }),
              });
              setReceipt(order.number);
              setCart({ items: [], total: 0 });
              window.scrollTo(0, 0);
            });
          }}
        >
          <div className="sum">
            جمع چاپ <strong>{money(cart.total)}</strong>
          </div>
          {account ? (
            <div className={s.identity}>
              <strong>{account.name}</strong> · <bdi>{account.phone}</bdi>
              {account.addresses.length > 0 && (
                <label>
                  نشانی ارسال (اختیاری)
                  <select
                    disabled={!!busy}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  >
                    <option value="">هماهنگی پس از ثبت</option>
                    {account.addresses.map((a, i) => (
                      <option key={i} value={i}>
                        {a.title} · {a.city}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {address !== "" && (
                <p>{addressText(account.addresses[Number(address)])}</p>
              )}
              <Link href="/account?next=cart">
                {account.addresses.length ? "مدیریت نشانی‌ها" : "افزودن نشانی"}
              </Link>
              {attached && (
                <label className={s.check}>
                  <input
                    name="confirmFiles"
                    type="checkbox"
                    required
                    disabled={!!busy}
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  فایل‌های پیوست را بررسی کرده‌ام و برای چاپ تأیید می‌کنم.
                </label>
              )}
            </div>
          ) : (
            <>
              <b>ثبت درخواست مهمان</b>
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
            </>
          )}
          <p>این مرحله فقط برای ثبت درخواست است و پرداختی انجام نمی‌شود.</p>
          <button
            disabled={!!busy || !!(attached && !confirmed)}
            className="action"
          >
            ثبت درخواست چاپ
          </button>
        </form>
      </div>
      {(busy || error) && (
        <p role={error ? "alert" : "status"} className={s.notice}>
          {error || busy}
        </p>
      )}
    </>
  );
}
