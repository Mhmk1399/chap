import {
  paymentJobSku,
  paymentStage,
  roleName,
  type Journey,
} from "@/lib/journey";
import { OrderJourney } from "@/components/order-journey";
import { BillingForm } from "./billing";
import { BillingInfo, InvoiceLink } from "@/components/billing";
import type { Billing } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Store, Truck, Package, CheckCircle2 } from "lucide-react";
import { api, fa, money, message } from "@/components/store";
import { addressText, digits } from "@/app/account/shared";
import { deliveryCost, deliveryName, deliveryTime } from "@/lib/delivery";
import type { Cart, Address, Account, Delivery } from "@/lib/types";
import s from "./checkout.module.css";

type Invoice = Cart & {
  journeys?: Journey[];
  billing: Billing;
  address?: Address;
  customer: { name: string; phone: string };
  delivery: Delivery;
  subtotal: number;
  fingerprint: string;
};
type Config = { payment: boolean; methods: (Delivery & { id: string })[] };
type Receipt = {
  journeys?: Journey[];
  official?: boolean;
  invoiceIssuedAt?: string;
  cancelled?: boolean;
  number: string;
  paid: boolean;
  payment: boolean;
  total: number;
};
export function Steps({ step }: { step: number }) {
  return (
    <ol className={s.steps}>
      {["سبد خرید", "نشانی و تحویل", "پیش‌فاکتور", "پرداخت"].map((label, i) => (
        <li
          key={label}
          aria-current={step === i ? "step" : undefined}
          data-done={step > i}
        >
          <b>{step > i ? "✓" : fa(i + 1)}</b>
          {label}
        </li>
      ))}
    </ol>
  );
}
async function pay(number: string) {
  const { url } = await api<{ url: string }>("payment", "POST", { number });
  location.assign(url);
}
export function Result({
  number,
  account,
}: {
  number: string;
  account: Account | null;
}) {
  const [result, set] = useState<Receipt>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    api<Receipt>("orders?number=" + encodeURIComponent(number))
      .then(set)
      .catch((e) => fail(message(e)));
  }, [number]);
  const stage = paymentStage(result?.journeys);
  const payButton = (
    <button
      className="action"
      disabled={busy}
      onClick={async () => {
        wait(true);
        fail("");
        try {
          await pay(number);
        } catch (e) {
          fail(message(e));
          wait(false);
        }
      }}
    >
      پرداخت {result && money(result.total)}
    </button>
  );
  return (
    <>
      <Steps step={3} />
      <section className={s.result}>
        {result ? (
          <>
            <CheckCircle2 size={40} />
            <h1>{result.paid ? "پرداخت موفق" : "سفارش ثبت شد"}</h1>
            <p>
              شماره سفارش · <bdi>{result.number}</bdi>
            </p>
            <strong>{money(result.total)}</strong>
            {result.official && (
              <>
                <InvoiceLink
                  number={result.number}
                  issued={result.invoiceIssuedAt}
                  cancelled={result.cancelled}
                />
                {!account && !result.invoiceIssuedAt && !result.cancelled && (
                  <p>
                    برای دریافت فاکتور مهمان، لینک این صفحه را نگه دارید و با
                    همین مرورگر و نشست مراجعه کنید.
                  </p>
                )}
              </>
            )}
            {!result.paid && stage === "none" && (
              <p>
                {result.payment
                  ? "پرداخت هنوز تأیید نشده است. می‌توانید دوباره اقدام کنید."
                  : "پرداخت آنلاین در حال حاضر برای این سفارش در دسترس نیست. شماره سفارش را نگه دارید."}
              </p>
            )}
            {result.payment && stage === "none" && payButton}
          </>
        ) : (
          !error && "در حال بررسی سفارش…"
        )}
        {error && <p role="alert">{error}</p>}
        {!!result?.journeys?.length && !account && (
          <p>برای ادامه مراحل، لینک این صفحه را در همین مرورگر نگه دارید.</p>
        )}
        {result?.journeys?.map((j) => (
          <OrderJourney
            key={j.sku}
            paymentAction={
              stage === "waiting" ? (
                <p>ابتدا مراحل قبلی سایر اقلام را تکمیل کنید.</p>
              ) : result.payment ? (
                paymentJobSku(result.journeys) === j.sku ? (
                  payButton
                ) : (
                  <p>پرداخت مشترک با سایر اقلام این سفارش</p>
                )
              ) : (
                <p>درگاه پرداخت در دسترس نیست.</p>
              )
            }
            number={number}
            journey={j}
            actor="customer"
            cancelled={result.cancelled}
            refresh={async () =>
              set(
                await api<Receipt>(
                  "orders?number=" + encodeURIComponent(number),
                ),
              )
            }
          />
        ))}
        {account && <Link href="/account?view=shop">مشاهده سفارش‌های من</Link>}
        <Link href="/#catalog">بازگشت به فروشگاه</Link>
      </section>
    </>
  );
}
export function Checkout({
  cart,
  account,
  back,
}: {
  cart: Cart;
  account: Account | null;
  back: () => void;
}) {
  const [config, configure] = useState<Config>();
  const [method, choose] = useState("");
  const [saved, pick] = useState(account?.addresses.length ? 0 : -1);
  const [address, change] = useState<Address>({
    title: "نشانی سفارش",
    city: "",
    street: "",
    postalCode: "",
  });
  const [billing, setBilling] = useState<Billing>({
    kind: "individual",
    official: false,
    name: "",
  });
  const [name, setName] = useState(account?.name ?? "");
  const [phone, setPhone] = useState(account?.phone ?? "");
  const [invoice, preview] = useState<Invoice>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    api<Config>("orders")
      .then((c) => {
        configure(c);
        choose(c.methods[0]?.id ?? "");
      })
      .catch((e) => fail(message(e)));
  }, []);
  const delivery =
    invoice?.delivery ?? config?.methods.find((m) => m.id === method);
  const destination =
    delivery?.method === "pickup"
      ? undefined
      : saved < 0
        ? address
        : account?.addresses[saved];
  const attached = cart.items.some((i) => i.files?.length);
  function previous() {
    fail("");
    if (invoice) preview(undefined);
    else back();
    window.scrollTo(0, 0);
  }
  async function submit() {
    if (lock.current || !config) return;
    lock.current = true;
    wait(true);
    fail("");
    const body = {
      method,
      address: destination,
      billing,
      name,
      phone: digits(phone),
      total: cart.total,
      revision: cart.revision,
      confirmFiles: attached,
    };
    try {
      if (!invoice) {
        const next = await api<Invoice>("orders", "POST", {
          ...body,
          action: "preview",
        });
        preview(next);
        window.scrollTo(0, 0);
      } else {
        const { number } = await api<{ number: string }>("orders", "POST", {
          ...body,
          action: "submit",
          fingerprint: invoice.fingerprint,
        });
        const receipt = "/cart?order=" + encodeURIComponent(number);
        window.history.replaceState(null, "", receipt);

        if (config.payment && paymentStage(invoice.journeys) === "none") {
          try {
            await pay(number);
            return;
          } catch {
            /* The order already exists. Retry it from its receipt. */
          }
        }
        location.replace(receipt);
        return;
      }
    } catch (e) {
      fail(message(e));
    }
    lock.current = false;
    wait(false);
  }
  return (
    <>
      <Steps step={invoice ? 2 : 1} />
      <form
        className={s.checkout}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy} className={s.panel}>
          <button type="button" className={s.back} onClick={previous}>
            <ArrowRight size={17} />
            {invoice ? "ویرایش نشانی و نحوه تحویل" : "بازگشت به سبد"}
          </button>
          {!invoice ? (
            <>
              <h1>نشانی و نحوه تحویل</h1>
              <h2>گیرنده</h2>
              {account ? (
                <p>
                  {account.name} · <bdi>{account.phone}</bdi>
                </p>
              ) : (
                <div className={s.pair}>
                  <label>
                    نام و نام خانوادگی
                    <input
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={70}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    شماره موبایل
                    <input
                      autoComplete="tel"
                      type="tel"
                      dir="ltr"
                      required
                      maxLength={11}
                      placeholder="09123456789"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </label>
                </div>
              )}
              <h2>روش تحویل</h2>
              {config?.methods.map((m) => {
                const Icon = { post: Package, courier: Truck, pickup: Store }[
                  m.method
                ];
                return (
                  <label key={m.id} className={s.choice}>
                    <input
                      type="radio"
                      name="delivery"
                      checked={method === m.id}
                      onChange={() => choose(m.id)}
                    />
                    <Icon size={20} />
                    <span>
                      <b>{deliveryName(m)}</b>
                      <small>
                        {deliveryCost(m)} · {deliveryTime(m)}
                      </small>
                    </span>
                  </label>
                );
              })}
              {delivery?.method === "pickup" ? (
                <p>محل تحویل با گیرنده هماهنگ می‌شود.</p>
              ) : (
                <>
                  <h2>نشانی گیرنده</h2>
                  {account?.addresses.map((a, i) => (
                    <label className={s.choice} key={i}>
                      <input
                        type="radio"
                        name="address"
                        checked={saved === i}
                        onChange={() => pick(i)}
                      />
                      {addressText(a)}
                    </label>
                  ))}
                  {!!account?.addresses.length && (
                    <label className={s.choice}>
                      <input
                        type="radio"
                        name="address"
                        checked={saved === -1}
                        onChange={() => pick(-1)}
                      />
                      نشانی جدید برای این سفارش
                    </label>
                  )}
                  {saved === -1 && (
                    <>
                      <div className={s.pair}>
                        <label>
                          شهر
                          <input
                            required
                            maxLength={100}
                            autoComplete="address-level2"
                            value={address.city}
                            onChange={(e) =>
                              change({ ...address, city: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          کد پستی
                          <input
                            required
                            dir="ltr"
                            inputMode="numeric"
                            minLength={10}
                            maxLength={10}
                            autoComplete="postal-code"
                            value={address.postalCode}
                            onChange={(e) =>
                              change({
                                ...address,
                                postalCode: digits(e.target.value),
                              })
                            }
                          />
                        </label>
                      </div>
                      <label>
                        نشانی کامل، پلاک و واحد
                        <textarea
                          required
                          rows={3}
                          maxLength={600}
                          autoComplete="street-address"
                          value={address.street}
                          onChange={(e) =>
                            change({ ...address, street: e.target.value })
                          }
                        />
                      </label>
                    </>
                  )}
                </>
              )}
              <BillingForm
                value={billing}
                set={setBilling}
                contact={name}
                destination={destination}
              />
            </>
          ) : (
            <>
              <h1>پیش‌فاکتور</h1>
              <h2>مشخصات تحویل</h2>
              <p>
                {invoice.customer.name} · <bdi>{invoice.customer.phone}</bdi>
              </p>
              <p>
                {deliveryName(invoice.delivery)}{" "}
                {invoice.address && " · " + addressText(invoice.address)}
              </p>
              <h2>
                {invoice.billing.official ? "درخواست فاکتور رسمی" : "خریدار"}
              </h2>
              <BillingInfo value={invoice.billing} />
              <h2>اقلام سفارش</h2>
              {invoice.items.map((item) => (
                <div key={item.sku} className={s.item}>
                  <div>
                    <b>{item.title}</b>
                    <strong>{money(item.price)}</strong>
                  </div>
                  {item.quantity && (
                    <small>هر عدد {money(item.price / item.quantity)}</small>
                  )}
                  <p>
                    {Object.entries(item.options)
                      .map(([k, v]) => k + " " + v)
                      .join(" · ")}
                  </p>
                  <small>{fa(item.days)} روز کاری برای چاپ</small>
                  {invoice.journeys
                    ?.filter((j) => j.sku === item.sku)
                    .map((j) => (
                      <section key={j.sku}>
                        <b>مراحل بعد از ثبت سفارش</b>
                        <ol>
                          {j.steps.map((step, i) => (
                            <li key={i}>
                              {step.title} · {roleName[step.actor]}
                              {step.artwork && (
                                <p>
                                  فایل آماده بدون هزینه اضافه · بهبود کیفیت{" "}
                                  {money(step.artwork.aiFee)} · طراحی{" "}
                                  {money(step.artwork.designFee)}. خدمات انتخابی
                                  پس از آماده شدن به مبلغ زیر اضافه می‌شود.
                                </p>
                              )}
                              {step.action === "payment"
                                ? " با تأیید خودکار درگاه"
                                : step.actor === "customer"
                                  ? " با تأیید مدیر"
                                  : step.customerApproval
                                    ? " با تأیید مشتری"
                                    : ""}
                            </li>
                          ))}
                        </ol>
                      </section>
                    ))}
                  {item.files?.map((f) => (
                    <p key={f.id}>
                      {f.side === "front" ? "روی کار" : "پشت کار"} · {f.name}
                    </p>
                  ))}
                </div>
              ))}
            </>
          )}
        </fieldset>
        <aside className={s.panel}>
          <h2>خلاصه خرید</h2>
          <div>
            جمع چاپ <b>{money(invoice?.subtotal ?? cart.total)}</b>
          </div>
          {delivery && (
            <div>
              {deliveryName(delivery)}
              <b>
                {delivery.fee === null ? "پس‌کرایه" : deliveryCost(delivery)}
              </b>
            </div>
          )}
          {delivery && (
            <p>
              {deliveryTime(delivery)}
              {delivery.days != null && (
                <>
                  {" "}
                  · زمان تقریبی چاپ و تحویل از تأیید چاپ تا دریافت سفارش{" "}
                  {fa(
                    Math.max(...cart.items.map((i) => i.days)) + delivery.days,
                  )}{" "}
                  روز کاری
                </>
              )}
            </p>
          )}
          <div className={s.total}>
            مبلغ قابل پرداخت
            <strong>
              {money(invoice?.total ?? cart.total + (delivery?.fee ?? 0))}
            </strong>
          </div>
          {delivery?.fee === null && (
            <p>
              کرایه در مبلغ بالا محاسبه نشده و هنگام تحویل جداگانه پرداخت
              می‌شود.
            </p>
          )}
          {invoice && (
            <p>
              {paymentStage(invoice.journeys) !== "none"
                ? config?.payment
                  ? "مبلغ کل در مرحله پرداخت سفارش دریافت می‌شود."
                  : "درگاه غیرفعال است. برای ادامه از مرحله پرداخت، فعال شدن درگاه لازم است."
                : config?.payment
                  ? "پس از پرداخت، سفارش در صف بررسی چاپ قرار می‌گیرد."
                  : "درگاه آنلاین فعال نیست. سفارش بدون پرداخت و در انتظار بررسی ثبت می‌شود."}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy || !delivery} className="action">
            {busy
              ? "در حال پردازش…"
              : !invoice
                ? "مشاهده پیش‌فاکتور"
                : paymentStage(invoice.journeys) !== "none"
                  ? "ثبت سفارش و ادامه مراحل"
                  : config?.payment
                    ? "ثبت سفارش و پرداخت"
                    : "ثبت سفارش بدون پرداخت"}
          </button>
        </aside>
      </form>
    </>
  );
}
