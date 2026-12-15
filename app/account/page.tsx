"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Eye,
  EyeOff,
  UserRound,
  LogOut,
  Plus,
  Trash2,
  Package,
  ChevronDown,
  MapPin,
  ShoppingBag,
  ArrowLeft,
} from "lucide-react";
import { useShop, api, fa, money, message, Status } from "@/components/store";
import type { Account, AccountData, Address, CustomerOrder } from "@/lib/types";
import { statuses } from "@/lib/admin-types";
import { useAccount, FileLink, digits, addressText } from "./shared";
import s from "./account.module.css";

export default function AccountPage() {
  const { data, setData, error } = useAccount();
  const { management } = useShop();
  const [personal, setPersonal] = useState<boolean | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setPersonal(
      params.get("view") === "shop" ||
        params.has("payment") ||
        params.get("next") === "cart",
    );
  }, []);
  const redirect = personal === false && (management || data?.management);
  useEffect(() => {
    if (redirect) location.replace("/admin");
  }, [redirect]);
  const [cart, setCart] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState("");
  const [profile, setProfile] = useState(false);
  useEffect(() => {
    const back = new URLSearchParams(location.search).get("next") === "cart";
    setCart(back);
    setProfile(back);
  }, []);
  async function submit(action: string, body: object = {}) {
    if (busy) return;
    setBusy(true);
    setNote("");
    setFailure("");
    try {
      const updated = await api<AccountData>("account", "POST", {
        action,
        ...body,
      });
      if (action !== "profile") {
        location.replace(
          action === "logout"
            ? "/account"
            : cart
              ? "/cart"
              : updated.management
                ? "/admin"
                : "/account",
        );
        return;
      }
      setData(updated);
      if (action === "profile") setNote("اطلاعات و نشانی‌ها ذخیره شدند.");
    } catch (e) {
      setFailure(message(e));
    }
    setBusy(false);
  }
  if (
    !data ||
    personal === null ||
    (!personal && (management === null || redirect))
  )
    return <Status error={error} />;
  const { account, orders } = data;
  if (!account)
    return (
      <Login
        sms={!!data.sms}
        busy={busy}
        submit={submit}
        failure={failure}
        clear={() => setFailure("")}
        cart={cart}
      />
    );
  return (
    <div className={s.workspace}>
      <aside className={s.sidebar}>
        <div className={s.identity}>
          <UserRound size={32} />
          <div>
            <h1>{account.name}</h1>
            <bdi>{account.phone}</bdi>
          </div>
        </div>
        <nav>
          {data.management && (
            <Link className={s.return} href="/admin">
              <ArrowLeft size={18} />
              پنل مدیریت
            </Link>
          )}
          <button
            aria-pressed={!profile}
            disabled={busy}
            onClick={() => {
              setProfile(false);
              setNote("");
              setFailure("");
            }}
          >
            <Package />
            سفارش‌های من <b>{fa(orders.length)}</b>
          </button>
          <button
            aria-pressed={profile}
            disabled={busy}
            onClick={() => setProfile(true)}
          >
            <MapPin />
            مشخصات و نشانی‌ها
          </button>
          <button disabled={busy} onClick={() => submit("logout")}>
            <LogOut />
            خروج از حساب
          </button>
        </nav>
      </aside>
      <section className={s.content}>
        {failure && <p role="alert">{failure}</p>}
        {cart && (
          <Link className={s.return} href="/cart">
            <ShoppingBag size={18} />
            بازگشت به سبد خرید
            <ArrowLeft size={16} />
          </Link>
        )}
        <div hidden={!profile}>
          <Profile
            busy={busy}
            account={account}
            note={note}
            clear={() => setNote("")}
            save={(body) => submit("profile", body)}
          />
        </div>
        {!profile && <History payment={!!data.payment} orders={orders} />}
      </section>
    </div>
  );
}

type LoginProps = {
  sms: boolean;
  busy: boolean;
  failure: string;
  cart: boolean;
  clear: () => void;
  submit: (action: string, body: object) => Promise<void>;
};
function Login({ sms, busy, failure, submit, clear, cart }: LoginProps) {
  const [otp, setOtp] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [register, toggle] = useState(false);
  const [visible, reveal] = useState(false);
  return (
    <section className={s.login}>
      <div className={s.intro}>
        <UserRound size={34} />
        <h1>حساب کاربری چاپینو</h1>
        <p>
          {cart
            ? "برای پیوست فایل چاپ و انتخاب نشانی وارد شوید."
            : "سفارش‌های چاپ را دنبال کنید و فایل‌ها و نشانی‌هایتان را یک‌جا ببینید."}
        </p>
      </div>
      <div className={s.auth}>
        <div className={s.tabs}>
          {[false, true].map((mode) => (
            <button
              key={String(mode)}
              disabled={busy}
              aria-pressed={mode === register}
              onClick={() => {
                clear();
                toggle(mode);
                setOtp(false);
                setNotice("");
                reveal(false);
              }}
            >
              {mode ? "ثبت‌نام" : "ورود"}
            </button>
          ))}
        </div>
        <form
          key={String(register)}
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            submit(register ? "register" : otp ? "otp" : "login", {
              code: d.get("code"),
              ...(register ? { name: String(d.get("name")).trim() } : {}),
              phone: digits(String(d.get("phone"))),
              password: d.get("password"),
            });
          }}
        >
          {register && (
            <label>
              نام و نام خانوادگی
              <input
                name="name"
                required
                minLength={2}
                maxLength={70}
                autoComplete="name"
              />
            </label>
          )}
          <label>
            شماره موبایل
            <input
              name="phone"
              type="tel"
              dir="ltr"
              required
              placeholder="09123456789"
              maxLength={11}
              autoComplete="tel"
            />
          </label>
          {sms && !register && (
            <button
              className={s.return}
              type="button"
              onClick={() => {
                setOtp(!otp);
                clear();
                setNotice("");
              }}
            >
              {otp ? "ورود با رمز عبور" : "ورود با کد پیامکی"}
            </button>
          )}
          {sms && (register || otp) && (
            <>
              <button
                type="button"
                className={s.return}
                disabled={sending || busy}
                onClick={async (e) => {
                  const phone = digits(
                    String(new FormData(e.currentTarget.form!).get("phone")),
                  );
                  setSending(true);
                  clear();
                  try {
                    await api("account", "POST", { action: "sendCode", phone });
                    setNotice("کد ارسال شد و دو دقیقه اعتبار دارد.");
                  } catch (err) {
                    setNotice(message(err));
                  } finally {
                    setSending(false);
                  }
                }}
              >
                {sending ? "در حال ارسال…" : "ارسال کد تأیید"}
              </button>
              <small role="status">{notice}</small>
              <label>
                کد شش رقمی
                <input
                  required
                  name="code"
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="one-time-code"
                  minLength={6}
                  maxLength={6}
                />
              </label>
            </>
          )}
          {otp && (
            <details>
              <summary>اولین ورود پیامکی به حساب قدیمی</summary>
              <label>
                رمز قبلی برای تأیید مالکیت حساب
                <input
                  type="password"
                  autoComplete="current-password"
                  name="password"
                  maxLength={128}
                />
              </label>
            </details>
          )}
          {!otp && (
            <>
              <label htmlFor="customer-password">رمز عبور</label>
              <div className={s.secret}>
                <input
                  name="password"
                  id="customer-password"
                  type={visible ? "text" : "password"}
                  dir="ltr"
                  required
                  minLength={register ? 10 : undefined}
                  maxLength={128}
                  autoComplete={register ? "new-password" : "current-password"}
                />
                <button
                  type="button"
                  aria-label={visible ? "پنهان کردن رمز" : "نمایش رمز"}
                  onClick={() => reveal(!visible)}
                >
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </>
          )}{" "}
          {register && <small>رمز عبور بین ۱۰ تا ۱۲۸ کاراکتر باشد.</small>}
          {failure && <p role="alert">{failure}</p>}
          <button disabled={busy} className="action">
            {busy ? "در حال بررسی…" : register ? "ساخت حساب" : "ورود به حساب"}
            <ArrowLeft size={18} />
          </button>
        </form>
        {cart && (
          <Link className={s.return} href="/cart">
            ادامه به‌عنوان مهمان
          </Link>
        )}
      </div>
    </section>
  );
}

function Profile({
  account,
  busy,
  note,
  clear,
  save,
}: {
  account: Account;
  busy: boolean;
  note: string;
  clear: () => void;
  save: (data: object) => Promise<void>;
}) {
  const [addresses, setAddresses] = useState(account.addresses);
  function change(list: Address[]) {
    clear();
    setAddresses(list);
  }
  return (
    <form
      className={s.profile}
      onChange={clear}
      onSubmit={(e) => {
        e.preventDefault();
        save({
          name: String(new FormData(e.currentTarget).get("name")).trim(),
          addresses: addresses.map((a) => ({
            title: a.title.trim(),
            street: a.street.trim(),
            city: a.city.trim(),
            postalCode: digits(a.postalCode),
          })),
        });
      }}
    >
      <h2>مشخصات من</h2>
      <fieldset disabled={busy}>
        <div className={s.pair}>
          <label>
            نام و نام خانوادگی
            <input
              name="name"
              required
              minLength={2}
              maxLength={70}
              defaultValue={account.name}
            />
          </label>
          <label>
            شماره موبایل
            <input type="tel" dir="ltr" value={account.phone} readOnly />
          </label>
        </div>
        <h2>نشانی‌های من</h2>
        {!addresses.length && <p>هنوز نشانی‌ای ذخیره نکرده‌اید.</p>}
        {addresses.map((a, i) => (
          <div className={s.address} key={i}>
            <div className={s.bar}>
              <strong>نشانی {fa(i + 1)}</strong>
              <button
                type="button"
                aria-label={"حذف نشانی " + fa(i + 1)}
                onClick={() => {
                  if (confirm("این نشانی از فهرست حذف شود؟"))
                    change(addresses.filter((_, j) => j !== i));
                }}
              >
                <Trash2 size={17} />
                حذف
              </button>
            </div>
            <div className={s.pair}>
              {(["title", "city", "street", "postalCode"] as const).map((k) => (
                <label key={k}>
                  {
                    {
                      title: "عنوان نشانی",
                      city: "شهر",
                      street: "نشانی کامل",
                      postalCode: "کد پستی ۱۰ رقمی",
                    }[k]
                  }
                  <input
                    name={k + "-" + i}
                    value={a[k]}
                    dir={k === "postalCode" ? "ltr" : "rtl"}
                    maxLength={
                      k === "postalCode" ? 10 : k === "street" ? 350 : 60
                    }
                    required
                    inputMode={k === "postalCode" ? "numeric" : "text"}
                    onChange={(e) =>
                      change(
                        addresses.map((item, j) =>
                          j === i ? { ...item, [k]: e.target.value } : item,
                        ),
                      )
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className={s.bar}>
          {addresses.length < 10 && (
            <button
              type="button"
              onClick={() =>
                change([
                  ...addresses,
                  { title: "", city: "", street: "", postalCode: "" },
                ])
              }
            >
              <Plus size={18} />
              افزودن نشانی
            </button>
          )}
          <button className="action">
            {busy ? "در حال ذخیره…" : "ذخیره تغییرات"}
          </button>
        </div>
        {note && <p role="status">{note}</p>}
      </fieldset>
    </form>
  );
}

function History({
  orders,
  payment,
}: {
  orders: CustomerOrder[];
  payment: boolean;
}) {
  const [paying, pay] = useState("");
  const [warning, warn] = useState("");
  useEffect(() => {
    const result = new URLSearchParams(location.search).get("payment");
    if (result === "failed")
      warn("پرداخت تأیید نشد. وضعیت سفارش را بررسی کنید.");
    if (result === "unknown")
      warn(
        "نتیجه پرداخت مشخص نیست. برای استعلام دوباره روی دکمه پرداخت بزنید.",
      );
  }, []);
  return (
    <>
      <h2>سفارش‌های من</h2>
      {!orders.length && (
        <div className={s.empty}>
          <Package size={38} />
          <p>هنوز سفارشی با این حساب ثبت نکرده‌اید.</p>
          <Link className="action" href="/#catalog">
            انتخاب محصول
          </Link>
        </div>
      )}
      {warning && <p role="alert">{warning}</p>}
      {orders.map((o) => (
        <details key={o.number} className={s.order}>
          <summary>
            <bdi>{o.number}</bdi>
            <span>{new Date(o.submittedAt).toLocaleDateString("fa-IR")}</span>
            <b>{money(o.total)}</b>
            <strong>{statuses[o.status]}</strong>
            <ChevronDown size={18} />
          </summary>
          {(o.review ||
            o.tracking ||
            o.paidRef ||
            (payment && o.status === "confirmed")) && (
            <div className={s.item}>
              {o.review && <p>بررسی چاپ · {o.review}</p>}
              {o.tracking && (
                <p>
                  کد رهگیری ارسال · <bdi>{o.tracking}</bdi>
                </p>
              )}
              {o.paidRef ? (
                <b>
                  پرداخت شد · شماره مرجع <bdi>{o.paidRef}</bdi>
                </b>
              ) : (
                payment &&
                o.status === "confirmed" && (
                  <button
                    className="action"
                    disabled={!!paying}
                    onClick={async () => {
                      pay(o.number);
                      warn("");
                      try {
                        const result = await api<{ url: string }>(
                          "payment",
                          "POST",
                          { number: o.number },
                        );
                        location.assign(result.url);
                      } catch (e) {
                        warn(message(e));
                        pay("");
                      }
                    }}
                  >
                    {paying === o.number
                      ? "در حال اتصال…"
                      : "پرداخت " + money(o.total)}
                  </button>
                )
              )}
            </div>
          )}
          {o.items.map((i) => (
            <div key={i.sku} className={s.item}>
              <div className={s.bar}>
                <b>{i.title}</b>
                <b>{money(i.price)}</b>
              </div>
              <p>{Object.values(i.options).join("، ")}</p>
              {i.files?.map((file) => (
                <FileLink key={file.id} file={file} />
              ))}
            </div>
          ))}
          {o.address && (
            <p className={s.destination}>
              <MapPin size={18} />
              {addressText(o.address)}
            </p>
          )}
        </details>
      ))}
    </>
  );
}
