"use client";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  UserRound,
  ShoppingBag,
  Search,
  X,
  ChevronDown,
  Layers,
  ArrowLeft,
} from "lucide-react";
import accountStyle from "@/app/account/account.module.css";
import type { Cart, Product } from "@/lib/types";

export const fa = (n: number) => n.toLocaleString("fa-IR");
export const money = (price: number) => fa(price) + " تومان";
export async function api<T>(
  url: string,
  method = "GET",
  data?: object,
): Promise<T> {
  const response = await fetch("/api/" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "درخواست انجام نشد.");
  return result;
}
export function message(e: unknown) {
  return e instanceof Error && /[آ-ی]/.test(e.message)
    ? e.message
    : "اتصال به فروشگاه برقرار نشد. دوباره تلاش کنید.";
}
const Context = createContext<{
  management: boolean | null;
  products: Product[];
  cart: Cart | null;
  setCart: (cart: Cart) => void;
  cartError: string;
  error: string;
  pending: boolean;
} | null>(null);
export function useShop() {
  return useContext(Context)!;
}
export function Status({ error }: { error: string }) {
  return (
    <div className="status" role="status">
      {error || "در حال دریافت اطلاعات…"}
      {error && (
        <button className="action" onClick={() => location.reload()}>
          تلاش مجدد
        </button>
      )}
    </div>
  );
}
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return path === "/admin" || path.startsWith("/admin/") ? (
    children
  ) : (
    <Store>{children}</Store>
  );
}
function Store({ children }: { children: React.ReactNode }) {
  const [management, setManagement] = useState<boolean | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartError, setCartError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [query, setQuery] = useState("");
  useEffect(() => {
    let active = true;
    api<{ management: boolean }>("admin/session")
      .then((d) => active && setManagement(d.management))
      .catch(() => active && setManagement(false));
    api<{ products: Product[] }>("products")
      .then((result) => active && setProducts(result.products))
      .catch((e) => active && setError(message(e)))
      .finally(() => active && setPending(false));
    api<Cart>("cart")
      .then((result) => active && setCart(result))
      .catch((e) => active && setCartError(message(e)));
    return () => {
      active = false;
    };
  }, []);
  return (
    <Context.Provider
      value={{ management, cart, setCart, cartError, products, pending, error }}
    >
      <header>
        <div className="wrap nav">
          <Link href="/" className="logo">
            <Layers strokeWidth={3} size={33} />
            چاپینو
          </Link>
          <Link className="catalogLink" href="/#catalog">
            محصولات <ChevronDown size={16} />
          </Link>
          <button className="help" onClick={() => dialog.current?.showModal()}>
            راهنمای سفارش
          </button>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              router.push(
                "/?q=" + encodeURIComponent(query.trim()) + "#catalog",
              );
            }}
          >
            <input
              aria-label="جستجوی محصول"
              placeholder="جستجوی محصول…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button aria-label="جستجو">
              <Search size={20} />
            </button>
          </form>
          <Link
            className={accountStyle.navLink}
            href={management ? "/admin" : "/account"}
            aria-label={management ? "پنل مدیریت" : "حساب کاربری"}
          >
            <UserRound size={21} />
            <span>{management ? "پنل مدیریت" : "حساب کاربری"}</span>
          </Link>
          <Link className="basket" href="/cart" aria-label="سبد خرید">
            <ShoppingBag size={21} />
            <span>سبد خرید</span>
            <b>{fa(cart?.items.length ?? 0)}</b>
          </Link>
        </div>
      </header>
      <main className="wrap">{children}</main>
      <footer className="wrap">
        <b>چاپینو</b>
        <Link href="/#catalog">همه محصولات</Link>
        <button onClick={() => dialog.current?.showModal()}>
          راهنمای سفارش
        </button>
      </footer>
      <dialog ref={dialog}>
        <button aria-label="بستن" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <h2>راهنمای سفارش</h2>
        <ol>
          <li>محصول مورد نظرتان را انتخاب کنید.</li>
          <li>مشخصات و تیراژ را تنظیم کنید تا هزینه و زمان چاپ را ببینید.</li>
          <li>
            محصول را به سبد اضافه کنید. برای پیوست فایل چاپ و استفاده از نشانی
            ذخیره‌شده وارد حساب شوید.
          </li>
          <li>
            برای ثبت مهمان، نام و شماره همراهتان را وارد کنید. فایل را بعداً
            هماهنگ کنید.
          </li>
          <li>
            پس از ثبت درخواست، شماره پیگیری را نگه دارید. پرداخت در مرحله بعد
            هماهنگ می‌شود.
          </li>
        </ol>
        <Link
          className="action"
          onClick={() => dialog.current?.close()}
          href="/#catalog"
        >
          انتخاب محصول <ArrowLeft size={18} />
        </Link>
      </dialog>
    </Context.Provider>
  );
}
