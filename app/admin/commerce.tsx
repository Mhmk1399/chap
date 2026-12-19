import { PostTracking } from "@/components/post-tracking";
import { useState } from "react";
import { CreditCard, Truck } from "lucide-react";
import { statuses, type AdminData } from "@/lib/admin-types";
import { fa, money } from "@/components/store";
import { deliveryName, deliveryTime, deliveryCost } from "@/lib/delivery";
import { addressText } from "@/app/account/shared";

const paymentLabels = {
  pending: "در انتظار پرداخت",
  paid: "پرداخت موفق",
  expired: "منقضی",
};
const date = (v: string) =>
  new Date(v).toLocaleString("fa-IR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const normalize = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776));
export function Commerce({
  tab,
  data,
  save,
  initial,
}: {
  tab: "payments" | "shipments";
  data: AdminData;
  save: (body: object) => Promise<boolean>;
  initial: string;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(initial);
  const pay = tab === "payments";
  const write = data.me.permissions[tab] === "write";
  const Icon = pay ? CreditCard : Truck;
  const labels = pay ? paymentLabels : statuses;
  const rows = data[tab].filter(
    (row) =>
      (!status || status === row.status) &&
      normalize(
        [
          row.number,
          row.customer?.name,
          row.customer?.phone,
          "amount" in row ? row.paidRef : row.tracking,
        ].join(" "),
      ).includes(normalize(query)),
  );
  return (
    <section className="panel commerce">
      <div className="bar">
        <h2>
          <Icon /> {pay ? "پرداخت‌ها" : "ارسال‌ها"} · {fa(rows.length)}
        </h2>
        {pay && (
          <strong>
            جمع پرداخت‌های موفق در فهرست{" "}
            {money(
              rows.reduce(
                (sum, r) =>
                  sum + ("amount" in r && r.status === "paid" ? r.amount : 0),
                0,
              ),
            )}
          </strong>
        )}
      </div>
      <div className="commerce-filters">
        <input
          type="search"
          aria-label="جستجو در فهرست"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            "شماره سفارش، نام، موبایل یا " + (pay ? "شماره مرجع" : "کد رهگیری")
          }
        />
        <select
          aria-label="فیلتر وضعیت"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">همه وضعیت‌ها</option>
          {Object.entries(labels)
            .filter(
              ([k]) =>
                pay ||
                ["ready", "shipped", "delivered", "cancelled"].includes(k) ||
                data.shipments.some((r) => r.status === k),
            )
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
        {(status || query) && (
          <button
            type="button"
            onClick={() => {
              setStatus("");
              setQuery("");
            }}
          >
            حذف فیلترها
          </button>
        )}
      </div>
      {!rows.length && (
        <div className="commerce-empty">
          <Icon size={34} />
          <p>
            {status || query
              ? "موردی با این مشخصات پیدا نشد."
              : pay
                ? "هنوز تراکنشی ثبت نشده است."
                : "سفارش‌های آماده تحویل اینجا نمایش داده می‌شوند."}
          </p>
        </div>
      )}
      {rows.map((r) => (
        <article key={"amount" in r ? r.id : r.number + r.revision}>
          <div>
            <bdi>{r.number}</bdi>
            <strong>{r.customer?.name}</strong>
            <bdi>{r.customer?.phone}</bdi>
          </div>
          {"amount" in r ? (
            <>
              <div>
                <strong>{money(r.amount)}</strong>
                <span>درخواست {date(r.requestedAt)}</span>
                {r.paidAt && <span>پرداخت {date(r.paidAt)}</span>}
              </div>
              <div>
                <span className="pill">{paymentLabels[r.status]}</span>
                {r.paidRef && (
                  <span>
                    شماره مرجع <bdi>{r.paidRef}</bdi>
                  </span>
                )}
                {write && r.canVerify && (
                  <button
                    className="primary"
                    onClick={() => save({ action: "verifyPayment", id: r.id })}
                  >
                    استعلام از درگاه
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <span className="pill">{statuses[r.status]}</span>
                <span>
                  {r.delivery && (
                    <b>
                      {deliveryName(r.delivery)} · {deliveryCost(r.delivery)} ·{" "}
                      {deliveryTime(r.delivery)}
                    </b>
                  )}{" "}
                  {r.address
                    ? addressText(r.address)
                    : r.delivery?.method === "pickup"
                      ? ""
                      : "نشانی ثبت نشده"}
                </span>
                {write &&
                  (r.status === "ready" || r.status === "shipped") &&
                  r.tracking && (
                    <PostTracking key={r.tracking} code={r.tracking} />
                  )}
                {r.shippedAt && <span>ارسال {date(r.shippedAt)}</span>}
                {r.deliveredAt && <span>تحویل {date(r.deliveredAt)}</span>}
              </div>
              {write && (r.status === "ready" || r.status === "shipped") ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const next = f.get("status");
                    if (
                      next === "delivered" &&
                      !confirm("تحویل مرسوله به مشتری ثبت شود؟")
                    )
                      return;
                    void save({
                      action: "shipment",
                      number: r.number,
                      revision: r.revision,
                      tracking: f.get("tracking") ?? "",
                      status: next,
                    });
                  }}
                >
                  {r.delivery?.method !== "pickup" && (
                    <input
                      dir="ltr"
                      name="tracking"
                      aria-label="کد رهگیری"
                      placeholder="کد رهگیری"
                      maxLength={64}
                      required={r.delivery?.method !== "courier"}
                      defaultValue={r.tracking}
                    />
                  )}
                  <select
                    name="status"
                    aria-label="وضعیت ارسال"
                    defaultValue={r.status}
                  >
                    <option value={r.status}>{statuses[r.status]}</option>
                    {r.status === "ready" && r.delivery?.method !== "pickup" ? (
                      <option value="shipped">ارسال شده</option>
                    ) : (
                      <option value="delivered">تحویل شده</option>
                    )}
                  </select>
                  <button className="primary">ثبت تغییرات</button>
                </form>
              ) : (
                <div>
                  {r.tracking ? (
                    <PostTracking key={r.tracking} code={r.tracking} />
                  ) : r.delivery?.method === "pickup" ? (
                    "تحویل حضوری"
                  ) : (
                    "کد رهگیری ثبت نشده"
                  )}
                </div>
              )}
            </>
          )}
        </article>
      ))}
    </section>
  );
}
