"use client";
import { TaskBoard } from "./tasks";
import { OrderJourney } from "@/components/order-journey";
import { TurnNotices } from "@/components/turn-notices";
import { productionBlocked, needsAction } from "@/lib/journey";
import { HeroEditor } from "./hero-editor";
import { ImageIcon } from "lucide-react";
import { ProductionBoard } from "./production";
import { Factory } from "lucide-react";
import { SellerEditor } from "./seller-editor";
import { FileText } from "lucide-react";
import { AdminInvoice } from "./invoice";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CreditCard,
  Truck,
  Route,
  Layers,
  Menu,
  X,
  CalendarDays,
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
  panelSections,
  statuses,
  type AdminData,
  type AdminProduct,
  type Category,
} from "@/lib/admin-types";
import { fa, money, message } from "@/components/store";
import { ProductForm } from "./product-form";
import { Users } from "./users";
import { Prices } from "./prices";
import { addressText, FileLink } from "@/app/account/shared";
import { ShippingEditor } from "./shipping-editor";
import { Commerce } from "./commerce";
import { deliveryName, deliveryTime, deliveryCost } from "@/lib/delivery";
import { Dashboard } from "./dashboard";
import "./admin.css";
import "./dashboard.css";

const sections = {
  tasks: ["کارتابل تیم", Layers],
  dashboard: ["پیشخوان", LayoutDashboard],
  products: ["محصولات", Package],
  categories: ["دسته‌بندی‌ها", Shapes],
  prices: ["قیمت‌ها", Tags],
  orders: ["سفارش‌ها", ClipboardList],
  payments: ["پرداخت‌ها", CreditCard],
  shipments: ["ارسال‌ها", Truck],
  shipping: ["روش‌های ارسال", Route],
  hero: ["اسلایدر صفحه اصلی", ImageIcon],
  production: ["تولید", Factory],
  seller: ["تنظیمات فاکتور", FileText],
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [menu, showMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") showMenu(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [menu]);
  const [currentTab, setTab] = useState<Section>("dashboard");
  const [editor, setEditor] = useState<AdminProduct | null>(null);
  const [editorStart, setEditorStart] = useState<"main" | "runs" | "fixed">(
    "main",
  );
  const [visible, setVisible] = useState(false);
  const [turnKey, bump] = useState(0);
  const [filter, setFilter] = useState("");
  function go(to: Section, status = "") {
    setEditor(null);
    showMenu(false);
    setTab(to);
    setError("");
    setNotice("");
    setFilter(status);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const pollingTasks =
    !!data &&
    !busy &&
    (currentTab === "tasks" ||
      (currentTab === "dashboard" && panelSections(data.me)[0] === "tasks"));
  useEffect(() => {
    if (!pollingTasks) return;
    const controller = new AbortController();
    let pending = false;
    async function sync() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const response = await fetch("/api/admin/tasks", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          setData(null);
          return;
        }
        if (!response.ok) return;
        const tasks = await response.json();
        if (!controller.signal.aborted && Array.isArray(tasks))
          setData((prev) => (prev ? { ...prev, tasks } : prev));
      } catch {
      } finally {
        pending = false;
      }
    }
    const timer = setInterval(sync, 15000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [pollingTasks]);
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
      setLoading(false);
      setBusy(false);
    }
  }
  useEffect(() => {
    void request();
  }, []);
  if (!data && loading)
    return (
      <div className="status" role="status">
        در حال بررسی دسترسی…
      </div>
    );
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
          <label htmlFor="username">نام کاربری یا موبایل</label>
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
  function open(p: AdminProduct, start: "main" | "runs" | "fixed" = "main") {
    setEditorStart(start);
    go("products");
    setEditor(p);
  }
  const { products, categories, orders } = data;
  const { me } = data;
  const allowed: Section[] = panelSections(me);

  const tab = allowed.includes(currentTab) ? currentTab : allowed[0];
  const editProduct = me.permissions.products === "write";
  const editAll = editProduct && me.permissions.prices === "write";
  const canCreate =
    editAll && (categories.length > 0 || me.permissions.categories === "write");
  const editOrder = me.permissions.orders === "write";
  const newButton = canCreate && (
    <button
      className="primary"
      aria-label="افزودن محصول"
      title="افزودن محصول"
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
    <div className={"admin admin-app" + (menu ? " drawer-open" : "")}>
      {menu && (
        <button
          className="drawer-mask"
          aria-label="بستن فهرست"
          onClick={() => showMenu(false)}
        />
      )}
      <aside id="panel-nav">
        <button
          className="drawer-close"
          aria-label="بستن منو"
          onClick={() => showMenu(false)}
        >
          <X />
        </button>
        {brand}
        <div className="account">
          <UserRound />
          <div>
            {me.name}
            <small>
              {me.roleName} · <bdi>{me.username}</bdi>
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
                {k === "tasks" && !!data.tasks?.length && (
                  <b className="desk-badge">{fa(data.tasks.length)}</b>
                )}
                {k === "orders" && pending > 0 && (
                  <b className="desk-badge">{fa(pending)}</b>
                )}
              </button>
            );
          })}
        </nav>
        <div className="aside-bottom">
          {me.username.startsWith("09") && (
            <Link href="/account?view=shop">
              <UserRound />
              حساب شخصی
            </Link>
          )}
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
          <button
            className="drawer-trigger"
            aria-label="منوی مدیریت"
            aria-expanded={menu}
            aria-controls="panel-nav"
            onClick={() => showMenu(true)}
          >
            <Menu />
          </button>
          <div className="desk-heading">
            <h1>
              {editor
                ? editor.revision === undefined
                  ? "محصول جدید"
                  : editProduct
                    ? "ویرایش محصول"
                    : "مشاهده محصول"
                : tab
                  ? tab === "dashboard"
                    ? "پیشخوان " + me.roleName
                    : sections[tab][0]
                  : "حساب من"}
            </h1>
            {tab === "dashboard" && (
              <span>
                <CalendarDays />
                {new Date().toLocaleDateString("fa-IR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "Asia/Tehran",
                })}
              </span>
            )}
          </div>
          {tab === "dashboard" && newButton}
          {!editor && (
            <button
              className="plain desk-refresh"
              aria-label="به‌روزرسانی"
              title="به‌روزرسانی"
              disabled={busy}
              onClick={() => request()}
            >
              <RefreshCw />
            </button>
          )}
        </div>
        {editOrder && !editor && (
          <TurnNotices
            me={me}
            actor="admin"
            orders={orders}
            open={async () => {
              if (await request()) {
                go("orders");
                bump((k) => k + 1);
              }
            }}
          />
        )}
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
          {tab === "tasks" && <TaskBoard data={data} refresh={request} />}
          {tab === "hero" && (
            <fieldset disabled={me.permissions.hero !== "write"}>
              <HeroEditor />
            </fieldset>
          )}
          {tab === "seller" && (
            <fieldset disabled={me.permissions.seller !== "write"}>
              <SellerEditor />
            </fieldset>
          )}
          {tab === "users" && me.owner && (
            <Users roles={data.roles} users={data.users} save={request} />
          )}
          {tab === "prices" && (
            <Prices
              editRuns={
                editAll
                  ? (product, band) => open(product, band ? "runs" : "fixed")
                  : undefined
              }
              products={products}
              write={me.permissions.prices === "write"}
              save={request}
            />
          )}
          {tab === "dashboard" && (
            <Dashboard
              data={data}
              go={go}
              open={open}
              recent={
                <Orders
                  me={me}
                  roles={data.stepRoles}
                  writable={editOrder}
                  ship={me.permissions.shipments === "write"}
                  orders={orders.slice(0, 4)}
                  save={request}
                  compact
                />
              }
            />
          )}
          {tab === "categories" && <Categories data={data} save={request} />}
          {tab === "products" &&
            (editor ? (
              <ProductForm
                roles={data.stepRoles}
                mode={editAll ? "all" : editProduct ? "metadata" : "view"}
                showPrice={me.permissions.prices !== "none"}
                initialTab={editorStart}
                initial={editor}
                aiReady={data.aiReady}
                paymentReady={data.paymentReady}
                smsReady={!!data.journeySmsReady}
                categories={categories}
                onBack={() => go("products")}
                addCategory={() => go("categories")}
                onSave={async (product) => {
                  if (
                    await request({
                      action: "saveProduct",
                      product,
                      originalSlug:
                        editor.revision === undefined ? undefined : editor.slug,
                    })
                  ) {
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
          {tab === "shipping" && data.shipping && (
            <ShippingEditor
              key={data.shipping.revision}
              config={data.shipping}
              write={me.permissions.shipping === "write"}
              save={request}
            />
          )}
          {(tab === "payments" || tab === "shipments") && (
            <Commerce
              key={tab}
              tab={tab}
              data={data}
              save={request}
              initial={filter}
            />
          )}
          {tab === "production" && (
            <ProductionBoard
              orders={data.productionOrders ?? []}
              me={me}
              roles={data.stepRoles}
              writable={me.permissions.production === "write"}
              refresh={request}
            />
          )}
          {tab === "orders" && (
            <div className="panel">
              <Orders
                me={me}
                roles={data.stepRoles}
                key={turnKey}
                writable={editOrder}
                ship={me.permissions.shipments === "write"}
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
  me,
  roles,
  ship,
  writable,
  orders,
  save,
  compact,
  initial = "",
}: {
  writable: boolean;
  ship: boolean;
  me: AdminData["me"];
  roles: AdminData["stepRoles"];
  orders: AdminData["orders"];
  save: (payload?: object) => Promise<boolean>;
  compact?: boolean;
  initial?: string;
}) {
  const [q, set] = useState("");
  const [status, filter] = useState(initial);
  const list = orders.filter(
    (o) =>
      (status === "journey"
        ? o.status !== "cancelled" && needsAction(o.journeys, "admin")
        : status === "invoice"
          ? o.billing?.official &&
            !o.invoiceIssuedAt &&
            o.status !== "cancelled"
          : !status || o.status === status) &&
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
            <option value="journey">مراحل در انتظار مدیر</option>
            <option value="invoice">فاکتورهای در انتظار صدور</option>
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
            <span className="pill">
              {statuses[o.status]}
              {o.status !== "cancelled" &&
                needsAction(o.journeys, "admin") &&
                " · نوبت مدیر"}
            </span>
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
                    const form = new FormData(e.currentTarget);
                    const next = form.get("next");
                    if (next !== "cancelled" || confirm("سفارش لغو شود؟"))
                      save({
                        action: "order",
                        number: o.number,
                        revision: o.revision,
                        status: next,
                        tracking: ship ? form.get("tracking") : undefined,
                        review: form.get("review"),
                      });
                  }}
                >
                  <select
                    name="next"
                    aria-label="وضعیت جدید"
                    defaultValue={o.status}
                  >
                    {ship ? (
                      <Options blocked={productionBlocked(o.journeys)} />
                    ) : (
                      Object.entries(statuses)
                        .filter(
                          ([k]) =>
                            k === o.status ||
                            (!(
                              productionBlocked(o.journeys) &&
                              ["printing", "ready"].includes(k)
                            ) &&
                              !o.tracking &&
                              ![o.status, k].some(
                                (s) => s === "shipped" || s === "delivered",
                              )),
                        )
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))
                    )}
                  </select>
                  <input
                    name="review"
                    aria-label="نتیجه بررسی فایل برای مشتری"
                    placeholder="نتیجه بررسی فایل برای مشتری"
                    defaultValue={o.review}
                    maxLength={300}
                  />
                  {ship && (
                    <input
                      name="tracking"
                      aria-label="کد رهگیری ارسال"
                      placeholder="کد رهگیری ارسال"
                      defaultValue={o.tracking}
                      maxLength={64}
                    />
                  )}
                  {!ship && o.tracking && <bdi>{o.tracking}</bdi>}
                  <button className="primary">ثبت وضعیت</button>
                </form>
              )}
            </div>
            {o.paidRef && (
              <p>
                پرداخت شد · شماره مرجع <bdi>{o.paidRef}</bdi>
              </p>
            )}
            {!writable && (
              <p>
                {o.review} {o.tracking}
              </p>
            )}
            <AdminInvoice order={o} edit={writable} refresh={save} />
            {o.delivery && (
              <p>
                {deliveryName(o.delivery)} · {deliveryCost(o.delivery)} ·{" "}
                {deliveryTime(o.delivery)}
              </p>
            )}
            {o.address && (
              <div className="row">
                <strong>نشانی</strong>
                <span>{addressText(o.address)}</span>
              </div>
            )}
            {o.journeys?.map((j) => (
              <OrderJourney
                me={me}
                roles={roles}
                key={j.sku}
                number={o.number}
                journey={j}
                actor="admin"
                disabled={!writable}
                cancelled={o.status === "cancelled"}
                refresh={save}
              />
            ))}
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
                {writable &&
                  i.files?.map((file) => (
                    <div key={file.id}>
                      <FileLink file={file} admin />
                      <small>{file.specs}</small>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </details>
      ))}
    </>
  );
}
function Options({ blocked = false }: { blocked?: boolean }) {
  return Object.entries(statuses).map(([k, v]) => (
    <option
      disabled={
        blocked && ["printing", "ready", "shipped", "delivered"].includes(k)
      }
      key={k}
      value={k}
    >
      {v}
    </option>
  ));
}
