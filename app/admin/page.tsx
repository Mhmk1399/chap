"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Layers,
  UsersRound,
  Tags,
  UserRound,
  LayoutDashboard,
  Package,
  Shapes,
  ClipboardList,
  LogOut,
  RefreshCw,
  ArrowUpLeft,
  Pencil,
  Trash2,
  Plus,
  Search,
  Eye,
  EyeOff,
  ArrowLeft,
  ChevronLeft,
} from "lucide-react";
import {
  statuses,
  type AdminData,
  type AdminProduct,
  type Category,
} from "@/lib/admin-types";
import { fa, money, message } from "@/components/store";
import { ProductForm } from "./product-form";
import { Users } from "./users";
import { Prices } from "./prices";
import "./admin.css";

const sections = {
  dashboard: ["پیشخوان", LayoutDashboard],
  products: ["محصولات", Package],
  categories: ["دسته‌بندی‌ها", Shapes],
  prices: ["قیمت‌ها", Tags],
  orders: ["سفارش‌ها", ClipboardList],
  users: ["کاربران و دسترسی‌ها", UsersRound],
} as const;
type Section = keyof typeof sections;
type Save = (payload: object) => Promise<boolean>;
const brand = (
  <div className="admin-brand">
    <Layers size={32} /> چاپینو
  </div>
);

export default function Admin() {
  const [data, setData] = useState<AdminData | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [currentTab, setTab] = useState<Section>("dashboard");
  const [editor, setEditor] = useState<AdminProduct | null>(null);
  const [visible, setVisible] = useState(false);
  const [filter, setFilter] = useState("");
  function go(to: Section, status = "") {
    setEditor(null);
    setTab(to);
    setError("");
    setNotice("");
    setFilter(status);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function request(body?: object) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin", {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      });
      const result = await response.json();
      if (response.status === 401 || result.ok) {
        setData(null);
        setVisible(false);
        go("dashboard");
        if (body && !response.ok)
          setError(result.error || "لطفاً دوباره وارد شوید.");
        return false;
      }
      if (!response.ok) throw new Error(result.error || "درخواست انجام نشد.");
      if (data && result.me.username !== data.me.username) go("dashboard");
      setData(result);
      if (body && data) setNotice("تغییرات ذخیره شد.");
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void request();
  }, []);
  if (!data)
    return (
      <div className="admin admin-login">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void request({
              action: "login",
              username: new FormData(e.currentTarget).get("username"),
              password: new FormData(e.currentTarget).get("password"),
            });
          }}
        >
          {brand}
          <h1>ورود به پنل مدیریت</h1>
          <label htmlFor="username">نام کاربری</label>
          <input
            id="username"
            name="username"
            defaultValue="admin"
            required
            dir="ltr"
            autoComplete="username"
            autoCapitalize="none"
          />
          <label htmlFor="password">رمز عبور مدیر</label>
          <div className="password-field">
            <input
              dir="ltr"
              id="password"
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              aria-label={visible ? "پنهان کردن رمز" : "نمایش رمز"}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy ? "در حال بررسی…" : "ورود به پنل"}
            <ArrowLeft />
          </button>
          <Link href="/">بازگشت به فروشگاه</Link>
        </form>
      </div>
    );
  function open(p: AdminProduct) {
    go("products");
    setEditor(p);
  }
  const { products, categories, orders } = data;
  const { me } = data;
  const allowed = (Object.keys(sections) as Section[]).filter((k) =>
    k === "users" ? me.owner : me.permissions[k] !== "none",
  );
  const tab = allowed.includes(currentTab) ? currentTab : allowed[0];
  const editProduct = me.permissions.products === "write";
  const editAll = editProduct && me.permissions.prices === "write";
  const canCreate =
    editAll && (categories.length > 0 || me.permissions.categories === "write");
  const editOrder = me.permissions.orders === "write";
  const newButton = canCreate && (
    <button
      className="primary"
      onClick={() =>
        open({
          title: "",
          description: "",
          category: categories[0]?.id ?? "",
          slug: "",
          active: true,
          variants: [],
        })
      }
    >
      <Plus />
      افزودن محصول
    </button>
  );
  const pending = orders.filter((o) => o.status === "pending").length;
  return (
    <div className="admin admin-app">
      <aside>
        {brand}
        <div className="account">
          <UserRound />
          <div>
            {me.name}
            <small>
              <bdi>{me.username}</bdi>
            </small>
          </div>
        </div>
        <nav>
          {allowed.map((k) => {
            const [label, Icon] = sections[k];
            return (
              <button
                key={k}
                aria-current={tab === k ? "page" : undefined}
                onClick={() => go(k)}
                disabled={busy}
              >
                <Icon />
                {label}
              </button>
            );
          })}
        </nav>
        <div className="aside-bottom">
          <Link href="/">
            <ArrowUpLeft />
            فروشگاه
          </Link>
          <button onClick={() => request({ action: "logout" })} disabled={busy}>
            <LogOut />
            خروج
          </button>
        </div>
      </aside>
      <main>
        <div className="admin-head">
          <h1>
            {editor
              ? editor.revision === undefined
                ? "محصول جدید"
                : editProduct
                  ? "ویرایش محصول"
                  : "مشاهده محصول"
              : tab
                ? sections[tab][0]
                : "حساب من"}
          </h1>
          {!editor && (
            <button className="plain" disabled={busy} onClick={() => request()}>
              <RefreshCw />
              به‌روزرسانی
            </button>
          )}
        </div>
        {(error || notice) && (
          <div className="feedback" role={error ? "alert" : "status"}>
            {error || notice}
            <button
              onClick={() => {
                setError("");
                setNotice("");
              }}
            >
              بستن
            </button>
          </div>
        )}
        <fieldset disabled={busy}>
          {!tab && (
            <p className="panel">
              دسترسی به بخش‌های پنل برای شما فعال نیست. با مدیر اصلی تماس
              بگیرید.
            </p>
          )}
          {tab === "users" && me.owner && (
            <Users users={data.users} save={request} />
          )}
          {tab === "prices" && (
            <Prices
              products={products}
              write={me.permissions.prices === "write"}
              save={request}
            />
          )}
          {tab === "dashboard" && (
            <>
              {allowed.length === 1 ? (
                <p className="panel">
                  برای مشاهده اطلاعات فروشگاه، از مدیر اصلی دسترسی بخش‌های مورد
                  نیازتان را بخواهید.
                </p>
              ) : (
                <div className="metrics">
                  {allowed.includes("orders") && (
                    <>
                      <button onClick={() => go("orders", "pending")}>
                        <span>در انتظار بررسی</span>
                        <strong>{fa(pending)}</strong>
                        <ClipboardList />
                      </button>
                      <button onClick={() => go("orders")}>
                        <span>کل سفارش‌ها</span>
                        <strong>{fa(orders.length)}</strong>
                        <ChevronLeft />
                      </button>
                    </>
                  )}
                  {allowed.includes("products") && (
                    <button onClick={() => go("products")}>
                      <span>محصولات فعال</span>
                      <strong>
                        {fa(products.filter((p) => p.active).length)}
                      </strong>
                      <ChevronLeft />
                    </button>
                  )}
                  {!allowed.includes("products") &&
                    allowed.includes("prices") && (
                      <button onClick={() => go("prices")}>
                        <span>قیمت محصولات</span>
                        <strong>{fa(products.length)}</strong>
                        <ChevronLeft />
                      </button>
                    )}
                  {allowed.includes("categories") && (
                    <button onClick={() => go("categories")}>
                      <span>دسته‌بندی‌ها</span>
                      <strong>{fa(categories.length)}</strong>
                      <ChevronLeft />
                    </button>
                  )}
                </div>
              )}
              {allowed.includes("orders") && (
                <div className="panel">
                  <div className="bar">
                    <h2>تازه‌ترین سفارش‌ها</h2>
                    <button className="plain" onClick={() => go("orders")}>
                      همه سفارش‌ها
                      <ChevronLeft />
                    </button>
                  </div>
                  <Orders
                    writable={editOrder}
                    orders={orders.slice(0, 5)}
                    save={request}
                    compact
                  />
                </div>
              )}
              {allowed.includes("products") && (
                <div className="panel">
                  <div className="bar">
                    <h2>فهرست محصولات</h2>
                    {newButton}
                  </div>
                  <ProductList data={data} open={open} save={request} compact />
                </div>
              )}
            </>
          )}
          {tab === "categories" && <Categories data={data} save={request} />}
          {tab === "products" &&
            (editor ? (
              <ProductForm
                mode={editAll ? "all" : editProduct ? "metadata" : "view"}
                showPrice={me.permissions.prices !== "none"}
                initial={editor}
                categories={categories}
                onBack={() => go("products")}
                addCategory={() => go("categories")}
                onSave={async (product) => {
                  if (await request({ action: "saveProduct", product })) {
                    setEditor(null);
                    window.scrollTo(0, 0);
                  }
                }}
              />
            ) : (
              <div className="panel">
                <div className="bar">
                  <h2>{fa(products.length)} محصول</h2>
                  {newButton}
                </div>
                <ProductList data={data} open={open} save={request} />
              </div>
            ))}
          {tab === "orders" && (
            <div className="panel">
              <Orders
                writable={editOrder}
                orders={orders}
                save={request}
                initial={filter}
              />
            </div>
          )}
        </fieldset>
      </main>
    </div>
  );
}

function Categories({ data, save }: { data: AdminData; save: Save }) {
  const writable = data.me.permissions.categories === "write";
  const empty = { id: "", title: "" };
  const [current, edit] = useState<Category>(empty);
  return (
    <div className="panel">
      {writable && (
        <form
          className="bar"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await save({
                action: "saveCategory",
                id: current.id || undefined,
                title: current.title.trim(),
              })
            )
              edit(empty);
          }}
        >
          <label>
            نام دسته‌بندی
            <input
              value={current.title}
              required
              onChange={(e) => edit({ ...current, title: e.target.value })}
            />
          </label>
          <button className="primary">
            {current.id ? "ذخیره تغییرات" : "افزودن دسته‌بندی"}
          </button>
          {current.id && (
            <button type="button" onClick={() => edit(empty)}>
              انصراف
            </button>
          )}
        </form>
      )}
      {data.categories.map((c) => {
        const count = data.categoryCounts[c.id] ?? 0;
        return (
          <div key={c.id} className="row">
            <strong>{c.title}</strong>
            <span>{fa(count)} محصول</span>
            {writable && (
              <>
                <button
                  className="plain"
                  onClick={() => {
                    edit(c);
                    window.scrollTo(0, 0);
                  }}
                >
                  <Pencil />
                  ویرایش
                </button>
                <button
                  aria-label={"حذف " + c.title}
                  title={
                    count ? "ابتدا محصولات را به دستهٔ دیگری منتقل کنید" : "حذف"
                  }
                  disabled={count > 0}
                  onClick={async () => {
                    if (
                      confirm("دستهٔ «" + c.title + "» حذف شود؟") &&
                      (await save({ action: "deleteCategory", id: c.id })) &&
                      current.id === c.id
                    )
                      edit(empty);
                  }}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        );
      })}
      {!data.categories.length && (
        <p className="empty">دسته‌بندی‌ای ثبت نشده است.</p>
      )}
    </div>
  );
}

function Query({
  q,
  set,
  hint,
}: {
  q: string;
  set: (s: string) => void;
  hint: string;
}) {
  return (
    <label className="query">
      <Search />
      <input
        aria-label={hint}
        placeholder={hint}
        value={q}
        type="search"
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s‌]/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
function ProductList({
  data,
  save,
  open,
  compact,
}: {
  data: AdminData;
  save: Save;
  open: (p: AdminProduct) => void;
  compact?: boolean;
}) {
  const [q, set] = useState("");
  const writable = data.me.permissions.products === "write";
  const prices = data.me.permissions.prices !== "none";
  const category = (p: AdminProduct) =>
    data.categories.find((c) => c.id === p.category)?.title;
  const list = data.products.filter((p) =>
    normalize([p.slug, p.title, category(p)].join(" ")).includes(normalize(q)),
  );
  return (
    <>
      {!compact && <Query q={q} set={set} hint="جست‌وجوی محصول یا دسته‌بندی" />}
      {!list.length ? (
        <p className="empty">محصولی یافت نشد.</p>
      ) : (
        <div className="scroll">
          <table className="products-table">
            <thead>
              <tr>
                <th>محصول</th>
                <th>دسته‌بندی</th>
                <th>ترکیب‌های فعال</th>
                {prices && <th>حداقل قیمت</th>}
                <th>نمایش</th>
                <th>عملیات</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const active = p.variants.filter((v) => v.active !== false);
                return (
                  <tr key={p.slug}>
                    <td>
                      <button className="name" onClick={() => open(p)}>
                        {p.title}
                      </button>
                      <small>{p.slug}</small>
                    </td>
                    <td>{category(p)}</td>
                    <td>{fa(active.length)}</td>
                    {prices && (
                      <td className={active.length ? "minimum" : undefined}>
                        {active.length
                          ? money(Math.min(...active.map((v) => v.price)))
                          : "—"}
                      </td>
                    )}
                    <td>
                      {writable ? (
                        <button
                          className="pill"
                          aria-pressed={p.active}
                          title="تغییر وضعیت نمایش"
                          onClick={() => {
                            if (
                              !p.active ||
                              confirm("این محصول در فروشگاه مخفی شود؟")
                            )
                              save({
                                action: "saveProduct",
                                product: { ...p, active: !p.active },
                              });
                          }}
                        >
                          {p.active ? "فعال" : "مخفی"}
                        </button>
                      ) : (
                        <span className="pill">
                          {p.active ? "فعال" : "مخفی"}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="actions">
                        <button
                          aria-label={
                            (writable ? "ویرایش " : "مشاهده ") + p.title
                          }
                          onClick={() => open(p)}
                        >
                          {writable ? (
                            <>
                              <Pencil />
                              ویرایش
                            </>
                          ) : (
                            <>
                              <Eye />
                              مشاهده
                            </>
                          )}
                        </button>
                        {writable &&
                          data.me.permissions.prices === "write" &&
                          !compact && (
                            <button
                              aria-label={"حذف " + p.title}
                              onClick={() => {
                                if (confirm("محصول «" + p.title + "» حذف شود؟"))
                                  save({
                                    action: "deleteProduct",
                                    slug: p.slug,
                                    revision: p.revision,
                                  });
                              }}
                            >
                              <Trash2 />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Orders({
  writable,
  orders,
  save,
  compact,
  initial = "",
}: {
  writable: boolean;
  orders: AdminData["orders"];
  save: Save;
  compact?: boolean;
  initial?: string;
}) {
  const [q, set] = useState("");
  const [status, filter] = useState(initial);
  const list = orders.filter(
    (o) =>
      (!status || o.status === status) &&
      normalize(
        [o.number, o.customer.name, o.customer.phone].join(" "),
      ).includes(normalize(q)),
  );
  return (
    <>
      {!compact && (
        <div className="bar">
          <Query q={q} set={set} hint="شماره سفارش، نام یا تلفن" />
          <select
            aria-label="فیلتر وضعیت"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">همه وضعیت‌ها</option>
            <Options />
          </select>
        </div>
      )}
      {!list.length && (
        <div className="empty">
          <ClipboardList />
          {status || q
            ? "سفارشی با این مشخصات پیدا نشد."
            : "هنوز سفارشی ثبت نشده است."}
        </div>
      )}
      {list.map((o) => (
        <details key={o.number}>
          <summary>
            <bdi>{o.number}</bdi>
            <strong>{o.customer.name}</strong>
            <span>{new Date(o.submittedAt).toLocaleDateString("fa-IR")}</span>
            <b>{money(o.total)}</b>
            <span className="pill">{statuses[o.status]}</span>
            <ChevronLeft />
          </summary>
          <div className="order-detail">
            <div className="bar">
              <a dir="ltr" href={"tel:" + o.customer.phone}>
                {o.customer.phone}
              </a>
              {writable && (
                <form
                  key={o.revision}
                  className="actions"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const next = new FormData(e.currentTarget).get("next");
                    if (next === o.status) return;
                    if (next !== "cancelled" || confirm("سفارش لغو شود؟"))
                      save({
                        action: "order",
                        number: o.number,
                        revision: o.revision,
                        status: next,
                      });
                  }}
                >
                  <select
                    name="next"
                    aria-label="وضعیت جدید"
                    defaultValue={o.status}
                  >
                    <Options />
                  </select>
                  <button className="primary">ثبت وضعیت</button>
                </form>
              )}
            </div>
            {o.items.map((i) => (
              <div className="row" key={i.sku}>
                <b>{i.title}</b>
                <span>
                  {Object.entries(i.options)
                    .map(([k, v]) => k + " " + v)
                    .join("، ")}{" "}
                  · {fa(i.days)} روز کاری
                </span>
                <b>{money(i.price)}</b>
              </div>
            ))}
          </div>
        </details>
      ))}
    </>
  );
}
function Options() {
  return Object.entries(statuses).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
}
