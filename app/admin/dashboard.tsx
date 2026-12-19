import {
  ChevronLeft,
  ClipboardList,
  Clock3,
  Package,
  Tags,
  Shapes,
  Printer,
  CreditCard,
  Truck,
  PackageCheck,
  CircleCheck,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Cover } from "@/components/gallery";
import { money, fa } from "@/components/store";
import {
  statuses,
  type AdminData,
  type AdminProduct,
  type Area,
} from "@/lib/admin-types";

type Destination = Area | "users";
type Props = {
  data: AdminData;
  go: (tab: Destination, status?: string) => void;
  open: (p: AdminProduct) => void;
  recent: ReactNode;
};
const stages = [
  ["pending", Clock3],
  ["confirmed", CircleCheck],
  ["printing", Printer],
  ["ready", PackageCheck],
  ["shipped", Truck],
] as const;

function EmptyOrders() {
  return (
    <div className="print-empty">
      <svg viewBox="0 0 180 120" aria-hidden="true">
        <ellipse cx="92" cy="104" rx="66" ry="7" fill="var(--surface)" />
        <g fill="none" stroke="var(--ice)" strokeWidth="2">
          <path d="M24 49h10m-5-5v10M146 23h10m-5-5v10M153 75h7m-3-4v8" />
          <circle cx="47" cy="18" r="3" />
        </g>
        <g stroke="var(--ocean)" strokeWidth="1.7" strokeLinejoin="round">
          <rect
            x="61"
            y="12"
            width="60"
            height="51"
            rx="4"
            fill="var(--white)"
          />
          <path d="M71 23h38m-38 7h27" stroke="var(--ice)" />
          <rect
            x="43"
            y="41"
            width="96"
            height="44"
            rx="9"
            fill="var(--mist)"
          />
          <path d="M43 58h96" stroke="var(--steel)" />
          <rect
            x="55"
            y="68"
            width="72"
            height="13"
            rx="4"
            fill="var(--navy)"
          />
          <path d="M62 75h58l-4 28H58z" fill="var(--white)" />
          <path d="M69 84h40m-41 8h24" stroke="var(--steel)" />
        </g>
        <circle cx="127" cy="50" r="3" fill="var(--ocean)" />
      </svg>
      <strong>هنوز سفارشی ثبت نشده</strong>
      <span>اولین سفارش چاپ را اینجا می‌بینید.</span>
    </div>
  );
}

export function Dashboard({ data, go, open, recent }: Props) {
  const { me, orders, products, categories } = data;
  const can = (key: Area) => me.permissions[key] !== "none";
  const count = (status: string) =>
    orders.filter((o) => o.status === status).length;
  const tiles: [string, number, LucideIcon, Destination, string?][] = [];
  if (can("orders"))
    tiles.push(
      ["کل سفارش‌ها", orders.length, ClipboardList, "orders"],
      ["در انتظار بررسی", count("pending"), Clock3, "orders", "pending"],
    );
  if (can("products"))
    tiles.push([
      "محصولات فعال",
      products.filter((p) => p.active).length,
      Package,
      "products",
    ]);
  if (!me.owner) {
    if (can("prices"))
      tiles.push(["تعرفه محصولات", products.length, Tags, "prices"]);
    if (can("categories"))
      tiles.push(["دسته‌بندی‌ها", categories.length, Shapes, "categories"]);
  }
  if (can("payments"))
    tiles.push([
      "در انتظار پرداخت",
      data.payments.filter((p) => p.status === "pending").length,
      CreditCard,
      "payments",
      "pending",
    ]);
  if (can("shipments"))
    tiles.push([
      "آماده ارسال",
      data.shipments.filter((s) => s.status === "ready").length,
      Truck,
      "shipments",
      "ready",
    ]);
  if (can("shipping") && data.shipping)
    tiles.push([
      "روش‌های فعال ارسال",
      data.shipping.methods.filter((m) => m.active).length,
      Truck,
      "shipping",
    ]);
  if (!tiles.length)
    return (
      <p className="panel">هنوز دسترسی کاری برای این نقش تعریف نشده است.</p>
    );
  return (
    <div className="workdesk">
      <div className="desk-numbers">
        {tiles.map(([label, value, Icon, target, status]) => (
          <button key={label} onClick={() => go(target, status)}>
            <i>
              <Icon />
            </i>
            <span>{label}</span>
            <strong>{fa(value)}</strong>
            <ChevronLeft />
          </button>
        ))}
      </div>
      {can("orders") && (
        <div className="desk-pair">
          <section className="desk-panel desk-orders">
            <div className="desk-title">
              <h2>تازه‌ترین سفارش‌ها</h2>
              <button onClick={() => go("orders")}>
                همه سفارش‌ها
                <ChevronLeft />
              </button>
            </div>
            {orders.length ? recent : <EmptyOrders />}
          </section>
          <section className="desk-panel">
            <div className="desk-title">
              <h2>مراحل سفارش</h2>
              <span>
                {fa(stages.reduce((sum, [s]) => sum + count(s), 0))} سفارش باز
              </span>
            </div>
            <div className="desk-flow">
              {stages.map(([key, Icon]) => (
                <button key={key} onClick={() => go("orders", key)}>
                  <i>
                    <Icon />
                  </i>
                  {statuses[key]}
                  <b>{fa(count(key))}</b>
                  <ChevronLeft />
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
      {(can("products") || can("prices")) && (
        <section className="desk-panel">
          <div className="desk-title">
            <h2>{can("products") ? "محصولات فروشگاه" : "فهرست تعرفه‌ها"}</h2>
            <div>
              {can("prices") && (
                <button onClick={() => go("prices")}>
                  <Tags />
                  قیمت‌ها
                </button>
              )}
              {can("products") && (
                <button onClick={() => go("products")}>
                  همه محصولات
                  <ChevronLeft />
                </button>
              )}
            </div>
          </div>
          <div className="desk-catalog">
            {products.slice(0, 6).map((p) => {
              const variants = p.variants.filter((v) => v.active !== false);
              return (
                <button
                  key={p.slug}
                  onClick={() => (can("products") ? open(p) : go("prices"))}
                >
                  <span className="desk-cover">
                    <Cover slug={p.slug} title={p.title} id={p.images?.[0]} />
                  </span>
                  <span>
                    <strong>{p.title}</strong>
                    <small>{fa(variants.length)} ترکیب فعال</small>
                  </span>
                  {can("prices") && (
                    <span className="desk-price">
                      {variants.length
                        ? money(Math.min(...variants.map((v) => v.price)))
                        : "بدون قیمت"}
                    </span>
                  )}
                  <ChevronLeft />
                </button>
              );
            })}
          </div>
          {!products.length && <p className="empty">محصولی ثبت نشده است.</p>}
        </section>
      )}
      {can("categories") && !can("products") && (
        <section className="desk-panel">
          <div className="desk-title">
            <h2>دسته‌بندی محصولات</h2>
            <button onClick={() => go("categories")}>
              همه دسته‌ها
              <ChevronLeft />
            </button>
          </div>
          {categories.slice(0, 6).map((c) => (
            <div className="row" key={c.id}>
              <b>{c.title}</b>
              <span>{fa(data.categoryCounts[c.id] ?? 0)} محصول</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
